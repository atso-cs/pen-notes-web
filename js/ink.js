// Ink: turns pen samples into strokes and draws them (original code: the same width model
// as the Android app's own Freehand pens). Units: millimetres.

export const PENS = {
  pen:   { label: 'Pen',         width: 0.6, min: 0.15, max: 4,  pressure: 0.2,  tip: 0,   stability: 0.35 },
  flow:  { label: 'Flow pen',    width: 0.8, min: 0.15, max: 5,  pressure: 0.55, tip: 0.6, stability: 0.5 },
  brush: { label: 'Brush',       width: 2.4, min: 0.4,  max: 12, pressure: 0.8,  tip: 0.8, stability: 0.5 },
  hl:    { label: 'Highlighter', width: 6,   min: 2,    max: 16 },
};
const FREEHAND_W = 1.2;

const curve = p => Math.pow(Math.max(0, Math.min(1, p)), 0.6);
const ease = t => { const c = Math.max(0, Math.min(1, t)); return c * (2 - c); };

/**
 * Samples {x, y, p, t} (mm, pressure 0-1, ms) -> {x, y, w} with w = width factor.
 * 1. stability: time-based low-pass filter (removes jitter, independent of the sample rate);
 * 2. width from pressure, or from speed when the device has no real pressure (fast = thin);
 * 3. tapered tips (the end taper only once the pen has lifted).
 */
export function simulate(pts, kind, width, complete) {
  const pen = PENS[kind];
  const n = pts.length;
  if (!n) return { x: [], y: [], w: [] };
  const p0 = pts[0].p;
  const real = !((p0 <= 0 || p0 >= 1 || p0 === 0.5) && pts.every(q => q.p === p0));
  const xs = [], ys = [], ps = [];
  const tau = pen.stability * 30;
  let fx = pts[0].x, fy = pts[0].y;
  let pf = real ? curve(p0) : 0.62;
  xs.push(fx); ys.push(fy); ps.push(pf);
  for (let i = 1; i < n; i++) {
    const q = pts[i];
    const dt = Math.max(1, q.t - pts[i - 1].t);
    const a = tau <= 0.5 ? 1 : 1 - Math.exp(-dt / tau);
    const nx = fx + (q.x - fx) * a, ny = fy + (q.y - fy) * a;
    const d = Math.hypot(nx - fx, ny - fy);
    if (real) pf += (curve(q.p) - pf) * 0.5;
    else {
      const v = d / dt;
      const target = 0.75 - 0.5 * Math.min(1, v / 0.45);
      pf += (target - pf) * Math.min(1, dt / 40);
    }
    fx = nx; fy = ny;
    const m = xs.length;
    if (Math.hypot(fx - xs[m - 1], fy - ys[m - 1]) < 0.04 && i < n - 1) { ps[m - 1] = pf; continue; }
    xs.push(fx); ys.push(fy); ps.push(pf);
  }
  const last = pts[n - 1];
  if (n > 1 && Math.hypot(last.x - xs[xs.length - 1], last.y - ys[ys.length - 1]) > 0.04) {
    xs.push(last.x); ys.push(last.y); ps.push(ps[ps.length - 1]);
  }
  const m = xs.length;
  const w = ps.map(p => Math.max(0.06, 1 + pen.pressure * (2 * p - 1)));
  if (pen.tip > 0 && m > 1) {
    const cum = [0];
    for (let i = 1; i < m; i++) cum.push(cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
    const total = cum[m - 1];
    if (total > 0.6) {
      const [k0, k1] = kind === 'brush' ? [3, 2.2] : [2, 2.5];
      const ts = Math.min(pen.tip * (k0 + k1 * width), total * 0.45);
      const te = Math.min(pen.tip * (k0 * 1.4 + k1 * 1.3 * width), total * 0.45);
      for (let i = 0; i < m; i++) {
        let f = 1;
        if (ts > 0 && cum[i] < ts) f = Math.min(f, ease(cum[i] / ts));
        if (complete && te > 0 && total - cum[i] < te) f = Math.min(f, ease((total - cum[i]) / te));
        w[i] *= Math.max(0.1, f);
      }
    }
  }
  for (let i = 0; i < m; i++) w[i] *= FREEHAND_W;
  return { x: xs, y: ys, w };
}

/** Line styles: 0 solid, 1 dashed, 2 dotted (stored as the stroke's `d`, left out when solid). */
export const DASHES = [[0, 'Solid'], [1, 'Dashed'], [2, 'Dotted']];
const withDash = (s, dash) => { if (dash) s.d = dash; return s; };

/** A stroke item from finished samples. */
export function makeStroke(pts, kind, width, color, dash = 0) {
  if (kind === 'hl') {
    // highlighter: light smoothing, constant width
    const s = simulate(pts, 'pen', width, true);
    return finish(withDash({ t: 's', k: 'hl', c: color, sw: width, x: s.x, y: s.y, w: s.x.map(() => 1) }, dash));
  }
  const s = simulate(pts, kind, width, true);
  return finish(withDash({ t: 's', k: kind, c: color, sw: width, x: s.x, y: s.y, w: s.w }, dash));
}

/** Straight polylines (shape tool) become strokes of uniform width. */
export function polylineStroke(flat, kind, width, color, dash = 0) {
  const x = [], y = [];
  for (let i = 0; i < flat.length; i += 2) { x.push(flat[i]); y.push(flat[i + 1]); }
  return finish(withDash({ t: 's', k: kind === 'hl' ? 'hl' : 'pen', c: color, sw: width, x, y, w: x.map(() => FREEHAND_W) }, dash));
}

/** [dash length along the centre line, period] in mm for a line of width mm (round ends add half the width each side). */
export function dashPattern(dash, width) {
  if (dash === 1) { const on = Math.max(2.2, 3 * width), gap = Math.max(1.5, 1.8 * width); return [on, on + width + gap]; }
  if (dash === 2) return [0, width + Math.max(0.9, 1.3 * width)];
  return null;
}

/** Cuts samples into the pieces of a dashed / dotted line: [{x, y, w}] (a dot is one sample). */
export function dashPieces(x, y, w, dash, width) {
  const pat = dashPattern(dash, width), n = x.length;
  if (!pat || n < 2) return [{ x, y, w }];
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
  const total = cum[n - 1];
  if (total < 0.05) return [{ x: [x[0]], y: [y[0]], w: [w[0]] }];
  const seg = s => { let lo = 0, hi = n - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cum[m] <= s) lo = m; else hi = m - 1; } return lo; };
  const at = s => {
    const i = seg(s), d = cum[i + 1] - cum[i], t = d > 0 ? Math.min(1, Math.max(0, (s - cum[i]) / d)) : 0;
    return [x[i] + (x[i + 1] - x[i]) * t, y[i] + (y[i + 1] - y[i]) * t, w[i] + (w[i + 1] - w[i]) * t, i];
  };
  const [on, period] = pat, out = [];
  for (let s = 0; s <= total; s += period) {
    const a = s, b = Math.min(total, s + on);
    const [ax, ay, aw, ia] = at(a);
    if (b - a < 0.02) { out.push({ x: [ax], y: [ay], w: [aw] }); continue; }
    const px = [ax], py = [ay], pw = [aw];
    for (let k = ia + 1; k < n && cum[k] < b - 1e-4; k++) if (cum[k] > a + 1e-4) { px.push(x[k]); py.push(y[k]); pw.push(w[k]); }
    const [bx, by, bw] = at(b);
    px.push(bx); py.push(by); pw.push(bw);
    out.push({ x: px, y: py, w: pw });
  }
  return out;
}

const r2 = v => Math.round(v * 100) / 100;

/** Rounds the numbers (small files) and adds the bounding box. */
export function finish(s) {
  s.x = s.x.map(r2); s.y = s.y.map(r2); s.w = s.w.map(v => Math.round(v * 1000) / 1000);
  return withBox(s);
}

export function withBox(s) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < s.x.length; i++) { x0 = Math.min(x0, s.x[i]); x1 = Math.max(x1, s.x[i]); y0 = Math.min(y0, s.y[i]); y1 = Math.max(y1, s.y[i]); }
  const pad = s.sw * 1.5 / 2 + 0.2;
  Object.defineProperty(s, 'bbox', { value: [x0 - pad, y0 - pad, x1 + pad, y1 + pad], writable: true, configurable: true, enumerable: false });
  Object.defineProperty(s, 'path', { value: null, writable: true, configurable: true, enumerable: false });
  return s;
}

export function translated(s, dx, dy) {
  return withBox({ ...s, x: s.x.map(v => r2(v + dx)), y: s.y.map(v => r2(v + dy)) });
}

// ------------------------------------------------------------------ drawing

/**
 * Variable-width outline. The stroke is cut at sharp corners (over 30°) into smooth runs; each
 * run is one polygon (offsets left and right of the centre line) and every cut and end gets a
 * round disc. Everything is filled with the nonzero rule, so overlaps and folds stay solid.
 * This is a few shapes per stroke instead of one per sample, which keeps scrolling fast.
 */
function outlinePath(x, y, r, path = new Path2D()) {
  const n = x.length;
  const disc = i => { path.moveTo(x[i] + r[i], y[i]); path.arc(x[i], y[i], r[i], 0, Math.PI * 2); };
  if (n === 1) { disc(0); return path; }
  // unit directions of the segments (skipping zero-length ones)
  const ux = new Float64Array(n), uy = new Float64Array(n); // ux[i]: segment i-1 -> i
  for (let i = 1; i < n; i++) {
    const dx = x[i] - x[i - 1], dy = y[i] - y[i - 1], d = Math.hypot(dx, dy);
    if (d > 1e-6) { ux[i] = dx / d; uy[i] = dy / d; } else { ux[i] = ux[i - 1]; uy[i] = uy[i - 1]; }
  }
  if (!ux[1] && !uy[1]) { for (let i = 2; i < n; i++) if (ux[i] || uy[i]) { ux[1] = ux[i]; uy[1] = uy[i]; break; } }
  const COS_SHARP = Math.cos(30 * Math.PI / 180);
  let start = 0;
  const run = (a, b) => {
    // polygon over points a..b: one side forward, the other back
    const lx = [], ly = [], rx = [], ry = [];
    for (let i = a; i <= b; i++) {
      let tx, ty;
      if (i === a) { tx = ux[i + 1]; ty = uy[i + 1]; }
      else if (i === b) { tx = ux[i]; ty = uy[i]; }
      else { tx = ux[i] + ux[i + 1]; ty = uy[i] + uy[i + 1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; }
      let k = r[i];
      if (i !== a && i !== b) k /= Math.max(0.7, tx * ux[i + 1] + ty * uy[i + 1]); // keep the width through bends
      lx.push(x[i] - ty * k); ly.push(y[i] + tx * k);
      rx.push(x[i] + ty * k); ry.push(y[i] - tx * k);
    }
    // same turning direction as the discs (clockwise on screen), or overlaps would cancel out
    path.moveTo(rx[0], ry[0]);
    for (let i = 1; i < rx.length; i++) path.lineTo(rx[i], ry[i]);
    for (let i = lx.length - 1; i >= 0; i--) path.lineTo(lx[i], ly[i]);
    path.closePath();
  };
  disc(0);
  for (let i = 1; i < n - 1; i++) {
    if (ux[i] * ux[i + 1] + uy[i] * uy[i + 1] < COS_SHARP) { run(start, i); disc(i); start = i; }
  }
  run(start, n - 1);
  disc(n - 1);
  return path;
}

function strokePath(s) {
  if (s.path) return s.path;
  if (s.k === 'hl') {
    const p = new Path2D();
    p.moveTo(s.x[0], s.y[0]);
    for (let i = 1; i < s.x.length; i++) p.lineTo(s.x[i], s.y[i]);
    if (s.x.length === 1) p.lineTo(s.x[0] + 0.01, s.y[0]);
    s.path = p;
  } else {
    s.path = inkPath(s.x, s.y, s.w, s.sw, s.d);
  }
  return s.path;
}

/** Filled outline of a (possibly dashed) variable-width line. */
function inkPath(x, y, w, width, dash) {
  const rad = ws => ws.map(f => Math.max(0.04, width * f / 2));
  if (!dash) return outlinePath(x, y, rad(w));
  const path = new Path2D();
  for (const p of dashPieces(x, y, w, dash, width)) outlinePath(p.x, p.y, rad(p.w), path);
  return path;
}

/** Dashed / dotted highlighter: the same pattern, drawn with round caps. */
function hlDash(ctx, dash, width) {
  const pat = dashPattern(dash, width);
  if (pat) ctx.setLineDash(dash === 2 ? [0.001, pat[1]] : [pat[0] + width, pat[1] - pat[0] - width]);
}

/** Draws a stroke (ctx already in mm). */
export function drawStroke(ctx, s, dark) {
  const color = displayColor(s.c, dark);
  if (s.k === 'hl') {
    ctx.save();
    ctx.globalAlpha = dark ? 0.45 : 0.38;
    ctx.globalCompositeOperation = dark ? 'screen' : 'multiply';
    ctx.strokeStyle = color; ctx.lineWidth = s.sw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (s.d) hlDash(ctx, s.d, s.sw);
    ctx.stroke(strokePath(s));
    ctx.restore();
    return;
  }
  ctx.fillStyle = color;
  ctx.fill(strokePath(s), 'nonzero');
}

/** Live preview of the stroke being drawn (not cached). */
export function drawLive(ctx, pts, kind, width, color, dark, dash = 0) {
  if (!pts.length) return;
  if (kind === 'hl') {
    const s = simulate(pts, 'pen', width, false);
    drawStroke(ctx, withBox(withDash({ t: 's', k: 'hl', c: color, sw: width, x: s.x, y: s.y, w: [] }, dash)), dark);
    return;
  }
  const s = simulate(pts, kind, width, false);
  ctx.fillStyle = displayColor(color, dark);
  ctx.fill(inkPath(s.x, s.y, s.w, width, dash), 'nonzero');
}

/** Black ink shows as white on dark paper (and back), other colours stay. */
export function displayColor(c, dark) {
  if (!dark) return c;
  const v = c.toLowerCase();
  if (v === '#111111' || v === '#000000' || v === '#202124') return '#ECEDEF';
  return c;
}

/** Distance from a point to a stroke (for the eraser). */
export function hitsStroke(s, px, py, radius) {
  const b = s.bbox;
  if (px < b[0] - radius || px > b[2] + radius || py < b[1] - radius || py > b[3] + radius) return false;
  const n = s.x.length;
  const half = i => (s.k === 'hl' ? s.sw : s.sw * (s.w[i] || 1)) / 2;
  if (n === 1) return Math.hypot(px - s.x[0], py - s.y[0]) <= radius + half(0);
  for (let i = 1; i < n; i++) {
    const ax = s.x[i - 1], ay = s.y[i - 1], dx = s.x[i] - ax, dy = s.y[i] - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    if (Math.hypot(px - ax - t * dx, py - ay - t * dy) <= radius + half(i)) return true;
  }
  return false;
}
