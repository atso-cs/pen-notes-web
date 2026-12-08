// Geometry shared by the tools: simplification, distances, convex hull, the shape tool and
// scribble-to-erase. Ported from the Android app (ShapeTool.kt, Scribble.kt). Units: mm.

export function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Ramer-Douglas-Peucker: returns a flat [x0,y0,x1,y1,...] array. */
export function rdp(xs, ys, eps) {
  const n = xs.length;
  if (n < 3) { const o = []; for (let i = 0; i < n; i++) o.push(xs[i], ys[i]); return o; }
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = distToSegment(xs[i], ys[i], xs[a], ys[a], xs[b], ys[b]);
      if (d > best) { best = d; bi = i; }
    }
    if (best > eps) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  const o = [];
  for (let i = 0; i < n; i++) if (keep[i]) o.push(xs[i], ys[i]);
  return o;
}

// ------------------------------------------------------------------ shape tool

export const SHAPES = [
  ['rect', 'Rectangle'], ['round', 'Rounded'], ['ellipse', 'Circle'], ['tri', 'Triangle'],
  ['rtri', 'Right triangle'], ['diamond', 'Diamond'], ['para', 'Parallelogram'], ['hex', 'Hexagon'],
  ['line', 'Line'], ['arrow', 'Arrow'], ['darrow', 'Double arrow'], ['axes', 'Axes'],
  ['cube', 'Cube'], ['cyl', 'Cylinder'], ['cone', 'Cone'], ['sphere', 'Sphere'],
];
const LINE_KINDS = new Set(['line', 'arrow', 'darrow']);

function closed(...p) { return [...p, p[0], p[1]]; }

function arc(cx, cy, rx, ry, a0, a1) {
  const perim = Math.PI * (rx + ry) * Math.abs(a1 - a0) / (2 * Math.PI);
  const n = Math.max(24, Math.min(240, Math.floor(perim / 1.2)));
  const o = [];
  for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; o.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a)); }
  return o;
}

function roundRect(x0, y0, x1, y1, r) {
  const o = [];
  const corner = (cx, cy, from) => { for (let k = 0; k <= 8; k++) { const a = from + Math.PI / 2 * k / 8; o.push(cx + r * Math.cos(a), cy + r * Math.sin(a)); } };
  corner(x1 - r, y0 + r, -Math.PI / 2); corner(x1 - r, y1 - r, 0); corner(x0 + r, y1 - r, Math.PI / 2); corner(x0 + r, y0 + r, Math.PI);
  o.push(o[0], o[1]);
  return o;
}

function head(ax, ay, bx, by, penW) {
  const len = Math.hypot(bx - ax, by - ay);
  const h = Math.min(len * 0.35, Math.max(3, 2.5 + 2.5 * penW));
  const ang = Math.atan2(by - ay, bx - ax);
  const a1 = ang + Math.PI * 5 / 6, a2 = ang - Math.PI * 5 / 6;
  return [bx + h * Math.cos(a1), by + h * Math.sin(a1), bx, by, bx + h * Math.cos(a2), by + h * Math.sin(a2)];
}

/**
 * Polylines for a shape dragged from A to B. Nearly square boxes become square, lines snap to
 * 15° steps. Returns {lines, equal, label} or null for a tap.
 */
export function buildShape(kind, ax, ay, bx, by, penW, snap = true) {
  if (Math.hypot(bx - ax, by - ay) < 1.5) return null;
  if (LINE_KINDS.has(kind)) {
    const len = Math.hypot(bx - ax, by - ay);
    let a = Math.atan2(by - ay, bx - ax) * 180 / Math.PI;
    let equal = false;
    if (snap) {
      const n15 = Math.round(a / 15) * 15;
      if (Math.abs(a - n15) < 3) { a = n15; equal = true; }
      const r = a * Math.PI / 180;
      bx = ax + len * Math.cos(r); by = ay + len * Math.sin(r);
    }
    let deg = -a; if (deg < 0) deg += 360; if (deg >= 359.5) deg = 0;
    const label = `${(len / 10).toFixed(1)} cm · ${deg.toFixed(0)}°`;
    const lines = [[ax, ay, bx, by]];
    if (kind !== 'line') lines.push(head(ax, ay, bx, by, penW));
    if (kind === 'darrow') lines.push(head(bx, by, ax, ay, penW));
    return { lines, equal, label };
  }
  let w = bx - ax, h = by - ay, equal = false;
  if (snap && Math.abs(Math.abs(w) - Math.abs(h)) < 0.08 * Math.max(Math.abs(w), Math.abs(h))) {
    const s = Math.max(Math.abs(w), Math.abs(h));
    w = w < 0 ? -s : s; h = h < 0 ? -s : s; equal = true;
  }
  if ((Math.abs(w) < 0.3 || Math.abs(h) < 0.3) && kind !== 'axes') return null;
  bx = ax + w; by = ay + h;
  const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, bw = x1 - x0, bh = y1 - y0;
  const apexTop = by >= ay;
  const label = `${(bw / 10).toFixed(1)} × ${(bh / 10).toFixed(1)} cm`;
  let lines;
  switch (kind) {
    case 'rect': lines = [closed(x0, y0, x1, y0, x1, y1, x0, y1)]; break;
    case 'round': lines = [roundRect(x0, y0, x1, y1, Math.min(Math.min(bw, bh) * 0.2, 12))]; break;
    case 'ellipse': lines = [arc(cx, cy, bw / 2, bh / 2, 0, 2 * Math.PI)]; break;
    case 'tri': lines = [apexTop ? closed(cx, y0, x1, y1, x0, y1) : closed(cx, y1, x0, y0, x1, y0)]; break;
    case 'rtri': lines = [closed(ax, ay, ax, by, bx, by)]; break;
    case 'diamond': lines = [closed(cx, y0, x1, cy, cx, y1, x0, cy)]; break;
    case 'para': { const s = bw * 0.25; lines = [closed(x0 + s, y0, x1, y0, x1 - s, y1, x0, y1)]; break; }
    case 'hex': { const q = bw * 0.25; lines = [closed(x0 + q, y0, x1 - q, y0, x1, cy, x1 - q, y1, x0 + q, y1, x0, cy)]; break; }
    case 'axes': lines = [[x0, cy, x1, cy], head(x0, cy, x1, cy, penW), [cx, y1, cx, y0], head(cx, y1, cx, y0, penW)]; break;
    case 'cube': {
      const d = Math.min(bw, bh) * 0.3;
      lines = [closed(x0, y0 + d, x1 - d, y0 + d, x1 - d, y1, x0, y1), [x0, y0 + d, x0 + d, y0, x1, y0, x1 - d, y0 + d], [x1, y0, x1, y1 - d, x1 - d, y1]];
      break;
    }
    case 'cyl': {
      const ry = Math.min(bw * 0.15, bh * 0.2);
      lines = [arc(cx, y0 + ry, bw / 2, ry, 0, 2 * Math.PI), [x0, y0 + ry, x0, y1 - ry], [x1, y0 + ry, x1, y1 - ry], arc(cx, y1 - ry, bw / 2, ry, 0, Math.PI)];
      break;
    }
    case 'cone': {
      const ry = Math.min(bw * 0.15, bh * 0.2);
      lines = apexTop
        ? [[x0, y1 - ry, cx, y0, x1, y1 - ry], arc(cx, y1 - ry, bw / 2, ry, 0, Math.PI)]
        : [[x0, y0 + ry, cx, y1, x1, y0 + ry], arc(cx, y0 + ry, bw / 2, ry, 0, 2 * Math.PI)];
      break;
    }
    case 'sphere': lines = [arc(cx, cy, bw / 2, bh / 2, 0, 2 * Math.PI), arc(cx, cy, bw / 2, bh * 0.14, 0, Math.PI)]; break;
    default: lines = [];
  }
  return { lines, equal, label };
}

// ------------------------------------------------------------------ scribble to erase

/** A quick back-and-forth scribble: at least 4 sharp reversals and a long path for its size. */
export function isScribble(xs, ys) {
  const n = xs.length;
  if (n < 8) return false;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) { minX = Math.min(minX, xs[i]); maxX = Math.max(maxX, xs[i]); minY = Math.min(minY, ys[i]); maxY = Math.max(maxY, ys[i]); }
  const diag = Math.hypot(maxX - minX, maxY - minY);
  if (diag < 2.5) return false;
  const p = rdp(xs, ys, Math.max(0.35, diag * 0.04));
  const k = p.length / 2;
  if (k < 6) return false;
  let length = 0;
  for (let i = 1; i < k; i++) length += Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
  if (length < 2.5 * diag) return false;
  let rev = 0;
  const minSeg = diag * 0.12;
  for (let i = 1; i < k - 1; i++) {
    const ax = p[2 * i] - p[2 * i - 2], ay = p[2 * i + 1] - p[2 * i - 1];
    const bx = p[2 * i + 2] - p[2 * i], by = p[2 * i + 3] - p[2 * i + 1];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    if (la < minSeg || lb < minSeg) continue;
    if ((ax * bx + ay * by) / (la * lb) < -0.5) rev++;
  }
  return rev >= 4;
}

function convexHull(xs, ys) {
  const idx = [...xs.keys()].sort((a, b) => xs[a] - xs[b] || ys[a] - ys[b]);
  const cross = (o, a, b) => (xs[a] - xs[o]) * (ys[b] - ys[o]) - (ys[a] - ys[o]) * (xs[b] - xs[o]);
  const h = [];
  for (const i of idx) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], i) <= 0) h.pop(); h.push(i); }
  const lower = h.length + 1;
  for (let j = idx.length - 1; j >= 0; j--) { const i = idx[j]; while (h.length >= lower && cross(h[h.length - 2], h[h.length - 1], i) <= 0) h.pop(); h.push(i); }
  h.pop();
  const o = []; for (const i of h) o.push(xs[i], ys[i]);
  return o;
}

function inHull(h, x, y, tol) {
  const m = h.length / 2;
  let inside = true;
  for (let i = 0; i < m; i++) {
    const ax = h[2 * i], ay = h[2 * i + 1], bx = h[(2 * i + 2) % h.length], by = h[(2 * i + 3) % h.length];
    if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) < 0) { inside = false; break; }
  }
  if (inside) return true;
  for (let i = 0; i < m; i++) {
    if (distToSegment(x, y, h[2 * i], h[2 * i + 1], h[(2 * i + 2) % h.length], h[(2 * i + 3) % h.length]) < tol) return true;
  }
  return false;
}

/**
 * Strokes a scribble erases (same rules as the app): covered for 60 % by the scribble, the
 * scribble is not inside the stroke's own box (shading inside a frame keeps the frame), and the
 * stroke is not a scribble itself (a second layer of shading keeps the first).
 */
export function scribbleVictims(xs, ys, strokes) {
  if (!isScribble(xs, ys)) return [];
  const hull = convexHull(xs, ys);
  if (hull.length < 6) return [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < xs.length; i++) { x0 = Math.min(x0, xs[i]); x1 = Math.max(x1, xs[i]); y0 = Math.min(y0, ys[i]); y1 = Math.max(y1, ys[i]); }
  const iw = (x1 - x0) * 0.06, ih = (y1 - y0) * 0.06;
  const inner = [x0 + iw, y0 + ih, x1 - iw, y1 - ih];
  const deep = 0.15 * Math.min(x1 - x0, y1 - y0);
  // people scribble roughly: ink up to 10 % of the scribble's size outside it still counts (0.3-2 mm)
  const tol = Math.max(0.3, Math.min(2, 0.1 * Math.min(x1 - x0, y1 - y0)));
  const out = [];
  for (const s of strokes) {
    const b = s.bbox;
    if (b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) continue;
    const n = s.x.length;
    if (b[0] - 0.6 <= inner[0] && b[1] - 0.6 <= inner[1] && b[2] + 0.6 >= inner[2] && b[3] + 0.6 >= inner[3]
        && !deepInside(hull, s.x, s.y, deep)) continue;
    let inside = 0;
    for (let i = 0; i < n; i++) if (inHull(hull, s.x[i], s.y[i], tol)) inside++;
    if (inside < 0.6 * n) continue;
    if (isScribble(s.x, s.y)) continue;
    out.push(s);
  }
  return out;
}

/**
 * True when at least 10 % of the stroke lies well inside the scribbled area (a digit or a word
 * scribbled exactly over its own size). A frame around shading only touches the area's edge.
 */
function deepInside(h, xs, ys, deep) {
  const m = h.length / 2;
  let count = 0;
  for (let i = 0; i < xs.length; i++) {
    let inside = true;
    for (let j = 0; j < m; j++) {
      const ax = h[2 * j], ay = h[2 * j + 1], bx = h[(2 * j + 2) % h.length], by = h[(2 * j + 3) % h.length];
      if ((bx - ax) * (ys[i] - ay) - (by - ay) * (xs[i] - ax) < 0) { inside = false; break; }
    }
    if (!inside) continue;
    let d = Infinity;
    for (let j = 0; j < m; j++) d = Math.min(d, distToSegment(xs[i], ys[i], h[2 * j], h[2 * j + 1], h[(2 * j + 2) % h.length], h[(2 * j + 3) % h.length]));
    if (d > deep) count++;
  }
  return count >= Math.max(2, 0.1 * xs.length);
}

export function pointInPolygon(poly, x, y) {
  let inside = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[2 * i], yi = poly[2 * i + 1], xj = poly[2 * j], yj = poly[2 * j + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
