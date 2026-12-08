// The editor: one document, one page at a time (a notebook flips pages; the infinite
// notebook and the canvas are one long / endless page). World units are millimetres.

import * as db from './db.js';
import { PENS, DASHES, makeStroke, polylineStroke, drawStroke, drawLive, hitsStroke, translated, displayColor } from './ink.js';
import { A4_W, A4_H, PAPERS, colors, drawPattern } from './paper.js';
import { SHAPES, buildShape, scribbleVictims, pointInPolygon } from './geom.js';
import { ICON, shapeIcon, settings, saveSettings, applyTheme, el, toast, menu, popover, closeAll, confirmDialog, textDialog, dialog, saveFile } from './ui.js';

const INK_TOOLS = ['pen', 'flow', 'brush', 'hl'];
const MARGIN = 14;           // px around the page at 100 %
const PALM_MS = 700;         // fingers are ignored this long after the pen
const MAX_UNDO = 100;

/** Is #RRGGBB a light colour (a dark check mark reads better on it)? */
const light = c => { const n = parseInt(c.slice(1, 7), 16); return ((n >> 16 & 255) * 299 + (n >> 8 & 255) * 587 + (n & 255) * 114) / 1000 > 150; };

export class Editor {
  constructor(onExit) {
    this.onExit = onExit;
    this.stage = document.getElementById('stage');
    this.ink = document.getElementById('ink');
    this.live = document.getElementById('live');
    this.bar = document.getElementById('bar');
    this.selbar = document.getElementById('selbar');
    this.zoomchip = document.getElementById('zoomchip');
    this.ictx = this.ink.getContext('2d');
    this.lctx = this.live.getContext('2d');
    this.tool = 'pen';
    this.lastInk = 'pen';
    this.pointers = new Map();
    this.lastPen = 0;
    this.fling = null;
    this.frame = 0; this.needBase = false; this.needLive = false;
    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(this.stage);
    window.addEventListener('pagehide', () => this.flush());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(); });
    window.addEventListener('keydown', e => this.key(e));
  }

  // ================================================================ open / close

  async open(doc) {
    this.doc = doc;
    doc.opened = Date.now();
    await db.putDoc(doc);
    this.sel = []; this.drag = null; this.gesture = null;
    this.buildBar();
    this.view = null;
    await this.loadPage(doc.view && doc.type !== 'notebook' ? 0 : (doc.lastPage || 0), doc.view);
  }

  async loadPage(i, view) {
    await this.flush();
    this.pageIndex = Math.max(0, Math.min(i, this.doc.pages.length - 1));
    this.page = await db.getPage(this.doc.pages[this.pageIndex]);
    this.undo = []; this.redo = [];
    this.sel = []; this.hideSelbar();
    this.lowest = null;
    this.size();
    if (view && view.fit) {
      this.scale = this.fitScale() * view.zoom;
      this.tx = this.vw / 2 - view.cx * this.scale; this.ty = -view.y * this.scale;
      this.clamp();
    } else this.resetView();
    this.updateBar();
    this.requestRender(true);
  }

  async close() {
    closeAll();
    await this.flush();
    this.doc.view = this.doc.type === 'notebook' ? null : this.viewState();
    this.doc.lastPage = this.pageIndex;
    this.doc.thumb = await this.thumbnail();
    await db.putDoc(this.doc);
    this.doc = null;
  }

  viewState() {
    return { fit: 1, zoom: this.scale / this.fitScale(), cx: (this.vw / 2 - this.tx) / this.scale, y: -this.ty / this.scale };
  }

  // ================================================================ surface and viewport

  get bounded() { return this.doc.type !== 'canvas'; }

  /** Page height (the infinite notebook grows with the ink: always one empty page below). */
  pageH() {
    if (this.doc.type === 'notebook') return A4_H;
    if (this.doc.type === 'canvas') return Infinity;
    if (this.lowest == null) this.lowest = this.page.items.reduce((m, s) => Math.max(m, s.bbox[3]), 0);
    return Math.max(2 * A4_H, this.lowest + A4_H);
  }

  size() {
    const r = this.stage.getBoundingClientRect();
    this.vw = r.width; this.vh = r.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    for (const c of [this.ink, this.live]) {
      const w = Math.round(this.vw * this.dpr), h = Math.round(this.vh * this.dpr);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    }
  }

  fitScale() { return Math.max(0.5, (this.vw - 2 * MARGIN) / A4_W); }

  resetView() {
    this.scale = this.fitScale();
    this.tx = MARGIN; this.ty = MARGIN;
    this.clamp();
  }

  resize() {
    if (!this.doc) return;
    const before = this.vw ? this.viewState() : null;
    this.size();
    if (before && this.vw) {
      this.scale = this.fitScale() * before.zoom;
      this.tx = this.vw / 2 - before.cx * this.scale; this.ty = -before.y * this.scale;
      this.clamp();
    }
    this.requestRender(true);
  }

  clamp() {
    if (!this.bounded) return;
    const cw = A4_W * this.scale, ch = this.pageH() * this.scale;
    if (cw + 2 * MARGIN <= this.vw) this.tx = (this.vw - cw) / 2;
    else this.tx = Math.min(MARGIN, Math.max(this.vw - cw - MARGIN, this.tx));
    if (ch + 2 * MARGIN <= this.vh) this.ty = (this.vh - ch) / 2;
    else this.ty = Math.min(MARGIN, Math.max(this.vh - ch - MARGIN, this.ty));
  }

  zoomAt(px, py, newScale) {
    const fit = this.fitScale();
    newScale = Math.max(fit * 0.3, Math.min(fit * 8, newScale));
    const wx = (px - this.tx) / this.scale, wy = (py - this.ty) / this.scale;
    this.scale = newScale;
    this.tx = px - wx * newScale; this.ty = py - wy * newScale;
    this.clamp();
    this.showZoom();
    this.requestRender(true);
  }

  showZoom() {
    const z = Math.round(this.scale / this.fitScale() * 100);
    this.zoomchip.textContent = z + ' %';
    this.zoomchip.classList.remove('hidden');
    clearTimeout(this.zoomTimer);
    this.zoomTimer = setTimeout(() => this.zoomchip.classList.add('hidden'), 900);
  }

  toWorld(e) {
    const r = this.live.getBoundingClientRect();
    return { x: (e.clientX - r.left - this.tx) / this.scale, y: (e.clientY - r.top - this.ty) / this.scale };
  }

  visible() {
    return [-this.tx / this.scale, -this.ty / this.scale, (this.vw - this.tx) / this.scale, (this.vh - this.ty) / this.scale];
  }

  // ================================================================ rendering

  requestRender(base = false) {
    if (base) this.needBase = true;
    this.needLive = true;
    if (!this.frame) this.frame = requestAnimationFrame(() => this.draw());
  }

  draw() {
    this.frame = 0;
    if (!this.doc) return;
    if (this.fling) this.stepFling();
    if (this.needBase) { this.needBase = false; this.drawBase(); }
    if (this.needLive) { this.needLive = false; this.drawOverlay(); }
  }

  drawBase() {
    const ctx = this.ictx, dark = settings.dark, c = colors(dark);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = c.desk;
    ctx.fillRect(0, 0, this.ink.width, this.ink.height);
    const k = this.dpr * this.scale;
    ctx.setTransform(k, 0, 0, k, this.dpr * this.tx, this.dpr * this.ty);
    let area = this.visible();
    ctx.save();
    if (this.bounded) {
      const h = Math.min(this.pageH(), area[3] + 10);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.18)'; ctx.shadowBlur = 8 * this.dpr; ctx.shadowOffsetY = 1.5 * this.dpr;
      ctx.fillStyle = c.paper;
      ctx.fillRect(0, 0, A4_W, h);
      ctx.restore();
      ctx.beginPath(); ctx.rect(0, 0, A4_W, h); ctx.clip();
      area = [Math.max(0, area[0]), Math.max(0, area[1]), Math.min(A4_W, area[2]), Math.min(h, area[3])];
    } else {
      ctx.fillStyle = c.paper;
      ctx.fillRect(area[0], area[1], area[2] - area[0], area[3] - area[1]);
    }
    drawPattern(ctx, this.doc.bg, area, this.scale, dark, this.doc.type === 'notebook' ? 24 : 0);
    const hide = this.drag && this.drag.moved ? new Set(this.sel) : null;
    for (const s of this.page.items) {
      if (hide && hide.has(s)) continue;
      const b = s.bbox;
      if (b[2] < area[0] || b[0] > area[2] || b[3] < area[1] || b[1] > area[3]) continue;
      drawStroke(ctx, s, dark);
    }
    ctx.restore();
  }

  drawOverlay() {
    const ctx = this.lctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.live.width, this.live.height);
    const k = this.dpr * this.scale;
    ctx.setTransform(k, 0, 0, k, this.dpr * this.tx, this.dpr * this.ty);
    const g = this.gesture, dark = settings.dark;
    if (g && g.kind === 'ink') {
      const p = settings.pens[g.tool];
      drawLive(ctx, g.pts, g.tool, p.width, p.color, dark, p.dash || 0);
    }
    if (g && g.kind === 'shape' && g.result) {
      const p = settings.pens[this.lastInk];
      for (const l of g.result.lines) drawStroke(ctx, polylineStroke(l, this.lastInk, p.width, p.color, p.dash || 0), dark);
      this.label(ctx, g.result.label + (g.result.equal ? '  ✓' : ''), g.bx, g.by);
    }
    if (g && g.kind === 'lasso' && g.pts.length > 1) {
      ctx.save();
      ctx.lineWidth = 1.5 / this.scale; ctx.setLineDash([5 / this.scale, 4 / this.scale]);
      ctx.strokeStyle = dark ? '#8AB4F8' : '#2F6BEB';
      ctx.fillStyle = dark ? 'rgba(138,180,248,.08)' : 'rgba(47,107,235,.06)';
      ctx.beginPath(); ctx.moveTo(g.pts[0], g.pts[1]);
      for (let i = 2; i < g.pts.length; i += 2) ctx.lineTo(g.pts[i], g.pts[i + 1]);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    if (g && g.kind === 'erase') {
      ctx.save();
      ctx.lineWidth = 1.2 / this.scale; ctx.strokeStyle = dark ? '#aaa' : '#777';
      ctx.beginPath(); ctx.arc(g.x, g.y, this.eraserR(), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (g && g.kind === 'recolor') {
      // a ring in the colour the ink will get
      ctx.save();
      ctx.beginPath(); ctx.arc(g.x, g.y, this.recolorR(), 0, Math.PI * 2);
      ctx.lineWidth = 3.5 / this.scale; ctx.strokeStyle = dark ? 'rgba(255,255,255,.7)' : 'rgba(0,0,0,.45)'; ctx.stroke();
      ctx.lineWidth = 2 / this.scale; ctx.strokeStyle = displayColor(g.color, dark); ctx.stroke();
      ctx.restore();
    }
    if (this.sel.length) {
      const d = this.drag && this.drag.moved ? this.drag : { dx: 0, dy: 0 };
      if (d.dx || d.dy) {
        ctx.save(); ctx.translate(d.dx, d.dy);
        for (const s of this.sel) drawStroke(ctx, s, dark);
        ctx.restore();
      }
      const b = this.selBox();
      ctx.save();
      ctx.lineWidth = 1.3 / this.scale; ctx.setLineDash([5 / this.scale, 4 / this.scale]);
      ctx.strokeStyle = dark ? '#8AB4F8' : '#2F6BEB';
      ctx.strokeRect(b[0] + d.dx, b[1] + d.dy, b[2] - b[0], b[3] - b[1]);
      ctx.restore();
      this.placeSelbar(b, d);
    }
  }

  label(ctx, text, x, y) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const sx = (x * this.scale + this.tx) * this.dpr, sy = (y * this.scale + this.ty) * this.dpr;
    ctx.font = `600 ${13 * this.dpr}px -apple-system, sans-serif`;
    const w = ctx.measureText(text).width + 20 * this.dpr, h = 28 * this.dpr;
    const lx = sx + 18 * this.dpr, ly = sy - h - 14 * this.dpr;
    ctx.fillStyle = 'rgba(30,32,36,.85)';
    ctx.beginPath(); ctx.roundRect(lx, ly, w, h, h / 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    ctx.fillText(text, lx + 10 * this.dpr, ly + h / 2);
    ctx.restore();
  }

  // ================================================================ editing

  commit(items, { keepSel = false } = {}) {
    this.undo.push(this.page.items);
    if (this.undo.length > MAX_UNDO) this.undo.shift();
    this.redo = [];
    this.page.items = items;
    this.lowest = null;
    if (!keepSel) { this.sel = []; this.hideSelbar(); }
    this.changed();
  }

  changed() {
    this.dirty = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 600);
    this.clamp();
    this.updateBar();
    this.requestRender(true);
  }

  async flush() {
    clearTimeout(this.saveTimer);
    if (!this.dirty || !this.page) return;
    this.dirty = false;
    try { await db.putPage(this.page); } catch (e) { toast('Could not save: ' + e.message); }
  }

  doUndo() {
    if (!this.undo.length) return;
    this.redo.push(this.page.items);
    this.page.items = this.undo.pop();
    this.lowest = null; this.sel = []; this.hideSelbar();
    this.changed();
  }

  doRedo() {
    if (!this.redo.length) return;
    this.undo.push(this.page.items);
    this.page.items = this.redo.pop();
    this.lowest = null; this.sel = []; this.hideSelbar();
    this.changed();
  }

  eraserR() { return Math.max(1.2, 9 / this.scale); }
  /** Recolour brush radius: Fine / Medium / Broad (screen px, so it feels the same at any zoom). */
  recolorR() { return [4.5, 9, 18][settings.recolor.size ?? 1] / this.scale; }

  // ================================================================ input

  bindInput() {
    const c = this.live;
    c.addEventListener('pointerdown', e => this.down(e));
    c.addEventListener('pointermove', e => this.move(e));
    c.addEventListener('pointerup', e => this.up(e));
    c.addEventListener('pointercancel', e => this.up(e, true));
    c.addEventListener('wheel', e => this.wheel(e), { passive: false });
    // Safari's own page zoom
    document.addEventListener('gesturestart', e => e.preventDefault());
    c.addEventListener('contextmenu', e => e.preventDefault());
  }

  /** Is this pointer drawing (pen, mouse, or a finger when finger drawing is on)? */
  draws(e) {
    if (e.pointerType === 'pen' || e.pointerType === 'mouse') return !(e.pointerType === 'mouse' && e.button !== 0);
    return settings.fingerDraw && this.pointers.size === 0 && performance.now() - this.lastPen > PALM_MS;
  }

  down(e) {
    closeAll();
    this.stopFling();
    if (e.pointerType === 'pen') this.lastPen = performance.now();
    if (e.pointerType === 'touch' && (this.penDown || performance.now() - this.lastPen < PALM_MS)) return; // palm
    if (this.gesture && this.gesture.kind !== 'pan' && this.gesture.kind !== 'pinch') return; // already drawing
    try { this.live.setPointerCapture(e.pointerId); } catch (err) { /* not capturable (synthetic) */ }
    if (this.draws(e) && !(this.gesture && e.pointerType === 'touch')) {
      if (e.pointerType === 'pen') this.penDown = true;
      this.tap = null;
      if (this.gesture) this.endPan(); // pen beats a finger pan
      this.startTool(e);
      return;
    }
    // fingers (or the middle mouse button): pan / pinch
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // two- / three-finger tap (undo / redo): judged by how far each finger itself moves
    if (e.pointerType === 'touch') {
      if (this.pointers.size === 1) this.tap = { t0: performance.now(), max: 1, moved: false, starts: new Map(), view: [this.scale, this.tx, this.ty] };
      if (this.tap) { this.tap.starts.set(e.pointerId, [e.clientX, e.clientY]); this.tap.max = Math.max(this.tap.max, this.pointers.size); }
    }
    if (this.pointers.size === 1) {
      this.gesture = { kind: 'pan', id: e.pointerId, lx: e.clientX, ly: e.clientY, vx: 0, vy: 0, lt: performance.now() };
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const r = this.live.getBoundingClientRect();
      this.gesture = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: this.scale,
        wx: ((a.x + b.x) / 2 - r.left - this.tx) / this.scale, wy: ((a.y + b.y) / 2 - r.top - this.ty) / this.scale };
    }
  }

  move(e) {
    const g = this.gesture;
    if (!g) return;
    if (g.kind === 'pan' || g.kind === 'pinch') {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const st = this.tap && this.tap.starts.get(e.pointerId);
      if (st && Math.hypot(e.clientX - st[0], e.clientY - st[1]) > 14) this.tap.moved = true;
      if (g.kind === 'pan') {
        const now = performance.now(), dt = Math.max(1, now - g.lt);
        const dx = e.clientX - g.lx, dy = e.clientY - g.ly;
        g.vx = 0.7 * (dx / dt) + 0.3 * g.vx; g.vy = 0.7 * (dy / dt) + 0.3 * g.vy;
        g.lx = e.clientX; g.ly = e.clientY; g.lt = now;
        this.panBy(dx, dy);
      } else if (this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const r = this.live.getBoundingClientRect();
        const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
        const fit = this.fitScale();
        this.scale = Math.max(fit * 0.3, Math.min(fit * 8, g.s0 * Math.hypot(a.x - b.x, a.y - b.y) / g.d0));
        this.tx = cx - g.wx * this.scale; this.ty = cy - g.wy * this.scale;
        this.clamp(); this.showZoom();
        this.requestRender(true);
      }
      return;
    }
    if (e.pointerId !== g.id) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of (evs.length ? evs : [e])) this.toolMove(ev);
    this.requestRender(g.kind === 'erase' || g.kind === 'recolor');
  }

  up(e, cancelled = false) {
    if (e.pointerType === 'pen') { this.penDown = false; this.lastPen = performance.now(); }
    const g = this.gesture;
    if (this.pointers.has(e.pointerId)) {
      this.pointers.delete(e.pointerId);
      const tap = this.tap;
      if (this.pointers.size === 0) this.tap = null;
      if (tap && this.pointers.size === 0 && !cancelled && !tap.moved && tap.max >= 2 && tap.max <= 3 && performance.now() - tap.t0 < 500) {
        // a tap, not a pinch: put back any tiny zoom the fingers made, then undo / redo
        this.gesture = null; this.stopFling();
        [this.scale, this.tx, this.ty] = tap.view; this.clamp(); this.requestRender(true);
        if (tap.max === 2) this.doUndo(); else this.doRedo();
        return;
      }
      if (g && g.kind === 'pan' && this.pointers.size === 0) {
        if (!cancelled && performance.now() - g.lt < 60 && Math.hypot(g.vx, g.vy) > 0.25) this.startFling(g.vx, g.vy);
        this.gesture = null;
      } else if (g && g.kind === 'pinch' && this.pointers.size < 2) {
        // continue panning with the remaining finger
        const [id, p] = [...this.pointers.entries()][0] || [];
        this.gesture = id != null ? { kind: 'pan', id, lx: p.x, ly: p.y, vx: 0, vy: 0, lt: performance.now() } : null;
        if (this.scale / this.fitScale() > 0.95 && this.scale / this.fitScale() < 1.05) { this.scale = this.fitScale(); this.clamp(); this.requestRender(true); }
      }
      return;
    }
    if (!g || e.pointerId !== g.id) return;
    this.gesture = null;
    if (cancelled) { this.requestRender(true); return; }
    this.toolEnd(g, e);
  }

  endPan() { this.pointers.clear(); this.gesture = null; }

  panBy(dx, dy) {
    this.tx += dx; this.ty += dy;
    this.clamp();
    this.requestRender(true);
  }

  startFling(vx, vy) { this.fling = { vx: vx * 16, vy: vy * 16, t: performance.now() }; this.requestRender(true); }
  stopFling() { this.fling = null; }

  stepFling() {
    const f = this.fling, now = performance.now();
    const steps = Math.max(1, (now - f.t) / 16.7); f.t = now;
    const tx = this.tx, ty = this.ty;
    this.panBy(f.vx * steps, f.vy * steps);
    // stop at the edges, per axis
    if (this.tx === tx) f.vx = 0;
    if (this.ty === ty) f.vy = 0;
    const decay = Math.pow(0.95, steps);
    f.vx *= decay; f.vy *= decay;
    if (Math.hypot(f.vx, f.vy) < 0.3) this.fling = null;
    else this.requestRender(true);
  }

  wheel(e) {
    e.preventDefault();
    this.stopFling();
    const r = this.live.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) this.zoomAt(e.clientX - r.left, e.clientY - r.top, this.scale * Math.exp(-e.deltaY * 0.01));
    else {
      const k = e.deltaMode === 1 ? 32 : 1;
      this.panBy(-e.deltaX * k, -e.deltaY * k);
    }
  }

  key(e) {
    if (!this.doc || document.getElementById('editor').classList.contains('hidden')) return;
    if (e.target && e.target.tagName === 'INPUT') return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? this.doRedo() : this.doUndo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); this.doRedo(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel.length) this.deleteSel();
    else if (e.key === 'Escape') { if (this.sel.length) { this.sel = []; this.hideSelbar(); this.requestRender(); } else if (this.tool === 'shape') this.setTool(this.lastInk); }
  }

  // ================================================================ tools

  sample(e, p) {
    const w = this.toWorld(e);
    return { x: w.x, y: w.y, p: e.pointerType === 'pen' ? e.pressure : (e.pointerType === 'touch' ? 0.5 : 0.5), t: e.timeStamp };
  }

  startTool(e) {
    const w = this.toWorld(e);
    const t = this.tool;
    if (INK_TOOLS.includes(t)) {
      if (this.sel.length) { this.sel = []; this.hideSelbar(); }
      this.gesture = { kind: 'ink', id: e.pointerId, tool: t, pts: [this.sample(e)] };
    } else if (t === 'eraser') {
      this.gesture = { kind: 'erase', id: e.pointerId, x: w.x, y: w.y, before: this.page.items, gone: new Set() };
      this.eraseAt(w.x, w.y);
    } else if (t === 'recolor') {
      this.gesture = { kind: 'recolor', id: e.pointerId, x: w.x, y: w.y, before: this.page.items, map: new Map(),
        color: settings.recolor.color, hl: !!settings.recolor.hl };
      this.recolorAt(w.x, w.y);
    } else if (t === 'lasso') {
      const b = this.sel.length ? this.selBox() : null;
      if (b && w.x >= b[0] && w.x <= b[2] && w.y >= b[1] && w.y <= b[3]) {
        this.drag = { x0: w.x, y0: w.y, dx: 0, dy: 0, moved: false };
        this.gesture = { kind: 'move', id: e.pointerId };
        this.hideSelbar();
      } else {
        this.sel = []; this.hideSelbar();
        this.gesture = { kind: 'lasso', id: e.pointerId, pts: [w.x, w.y] };
      }
    } else if (t === 'shape') {
      this.gesture = { kind: 'shape', id: e.pointerId, ax: w.x, ay: w.y, bx: w.x, by: w.y, result: null };
    }
    this.requestRender();
  }

  toolMove(e) {
    const g = this.gesture, w = this.toWorld(e);
    switch (g.kind) {
      case 'ink': g.pts.push(this.sample(e)); break;
      case 'erase': g.x = w.x; g.y = w.y; this.eraseAt(w.x, w.y); break;
      case 'recolor': g.x = w.x; g.y = w.y; this.recolorAt(w.x, w.y); break;
      case 'lasso': {
        const n = g.pts.length;
        if (Math.hypot(w.x - g.pts[n - 2], w.y - g.pts[n - 1]) * this.scale > 3) g.pts.push(w.x, w.y);
        break;
      }
      case 'move': {
        const d = this.drag;
        d.dx = w.x - d.x0; d.dy = w.y - d.y0;
        if (!d.moved && Math.hypot(d.dx, d.dy) * this.scale > 4) { d.moved = true; this.requestRender(true); }
        break;
      }
      case 'shape': {
        g.bx = w.x; g.by = w.y;
        g.result = buildShape(settings.shapeKind, g.ax, g.ay, g.bx, g.by, settings.pens[this.lastInk].width);
        break;
      }
    }
  }

  toolEnd(g, e) {
    switch (g.kind) {
      case 'ink': {
        g.pts.push(this.sample(e));
        const p = settings.pens[g.tool];
        const s = makeStroke(g.pts, g.tool, p.width, p.color, p.dash || 0);
        if (settings.scribble && g.tool !== 'hl') {
          const gone = scribbleVictims(s.x, s.y, this.page.items);
          if (gone.length) {
            const set = new Set(gone);
            this.commit(this.page.items.filter(it => !set.has(it)));
            toast('Scribbled out · Undo brings it back');
            if (navigator.vibrate) navigator.vibrate(12);
            return;
          }
        }
        this.commit([...this.page.items, s]);
        return;
      }
      case 'erase': {
        if (g.gone.size) {
          this.page.items = g.before; // so undo goes back to before the whole erase
          this.commit(g.before.filter(it => !g.gone.has(it)));
        } else this.requestRender(true);
        return;
      }
      case 'recolor': {
        if (g.map.size) {
          this.page.items = g.before; // one undo step for the whole pass
          this.commit(g.before.map(it => g.map.get(it) || it));
        } else this.requestRender(true);
        return;
      }
      case 'lasso': {
        const poly = g.pts;
        if (poly.length >= 6) {
          this.sel = this.page.items.filter(s => {
            let inside = 0;
            for (let i = 0; i < s.x.length; i++) if (pointInPolygon(poly, s.x[i], s.y[i])) inside++;
            return inside > 0 && inside >= 0.5 * s.x.length;
          });
        }
        this.requestRender(true);
        if (this.sel.length) this.showSelbar();
        return;
      }
      case 'move': {
        const d = this.drag; this.drag = null;
        if (d.moved && (d.dx || d.dy)) this.moveSel(d.dx, d.dy);
        else { this.requestRender(true); this.showSelbar(); }
        return;
      }
      case 'shape': {
        const r = g.result;
        if (r) {
          const p = settings.pens[this.lastInk];
          this.commit([...this.page.items, ...r.lines.map(l => polylineStroke(l, this.lastInk, p.width, p.color, p.dash || 0))]);
          this.setTool(this.lastInk);
        } else this.requestRender();
        return;
      }
    }
  }

  eraseAt(x, y) {
    const g = this.gesture, r = this.eraserR();
    let hit = false;
    for (const s of this.page.items) {
      if (!g.gone.has(s) && hitsStroke(s, x, y, r)) { g.gone.add(s); hit = true; }
    }
    if (hit) {
      this.page.items = g.before.filter(it => !g.gone.has(it));
      this.requestRender(true);
    }
  }

  /** Recolour brush: ink it passes over takes the brush's own colour (writing and text, or highlights only). */
  recolorAt(x, y) {
    const g = this.gesture, r = this.recolorR();
    let hit = false;
    for (const s of g.before) {
      if (g.map.has(s) || (s.k === 'hl') !== g.hl || s.c.toUpperCase() === g.color.toUpperCase()) continue;
      if (hitsStroke(s, x, y, r)) { g.map.set(s, Object.assign(translated(s, 0, 0), { c: g.color })); hit = true; }
    }
    if (hit) {
      this.page.items = g.before.map(it => g.map.get(it) || it);
      this.requestRender(true);
    }
  }

  // ================================================================ selection

  selBox() {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const s of this.sel) { b[0] = Math.min(b[0], s.bbox[0]); b[1] = Math.min(b[1], s.bbox[1]); b[2] = Math.max(b[2], s.bbox[2]); b[3] = Math.max(b[3], s.bbox[3]); }
    return b;
  }

  replaceSel(map) {
    const items = this.page.items.map(it => map.get(it) || it);
    const next = this.sel.map(s => map.get(s) || s);
    this.commit(items, { keepSel: true });
    this.sel = next;
    this.requestRender(true); this.showSelbar();
  }

  moveSel(dx, dy) {
    const map = new Map(this.sel.map(s => [s, translated(s, dx, dy)]));
    this.replaceSel(map);
  }

  deleteSel() {
    const set = new Set(this.sel);
    this.commit(this.page.items.filter(it => !set.has(it)));
  }

  /** Copies the selection right below itself (to rework a solution underneath). */
  copyBelow(offset) {
    const b = this.selBox(), gap = 6;
    let dx = 0, dy = b[3] - b[1] + gap, where = '';
    if (offset) { dx = 6; dy = 6; }
    else if (this.doc.type === 'notebook' && b[3] + gap + (b[3] - b[1]) > A4_H) {
      if (b[2] + gap + (b[2] - b[0]) <= A4_W) { dx = b[2] - b[0] + gap; dy = 0; where = 'next to it (no room below)'; }
      else { dx = 6; dy = 6; where = 'on top, slightly moved (no room on this page)'; }
    }
    const copies = this.sel.map(s => translated(s, dx, dy));
    this.commit([...this.page.items, ...copies], { keepSel: true });
    this.sel = copies;
    // bring it into view
    const nb = this.selBox();
    if (nb[3] * this.scale + this.ty > this.vh - 20) { this.ty = this.vh - 80 - nb[3] * this.scale; this.clamp(); }
    this.requestRender(true); this.showSelbar();
    if (where) toast('Copied ' + where);
  }

  recolorSel(color) {
    this.replaceSel(new Map(this.sel.map(s => [s, Object.assign(translated(s, 0, 0), { c: color })])));
  }

  showSelbar() {
    const bar = this.selbar;
    bar.innerHTML = '';
    const btn = (icon, title, fn, cls = '') => bar.append(el('button', { class: 'tb ' + cls, title, 'aria-label': title, html: icon, onclick: fn }));
    btn(ICON.copyBelow, 'Copy below', () => this.copyBelow(false));
    btn(ICON.duplicate, 'Duplicate', () => this.copyBelow(true));
    btn(ICON.palette, 'Colour', ev => this.colorPopover(ev.currentTarget, c => this.recolorSel(c)));
    btn(ICON.trash, 'Delete', () => this.deleteSel(), 'danger');
    bar.classList.remove('hidden');
    this.requestRender();
  }

  hideSelbar() { this.selbar.classList.add('hidden'); }

  placeSelbar(b, d) {
    if (this.selbar.classList.contains('hidden')) return;
    const w = this.selbar.offsetWidth || 190, h = this.selbar.offsetHeight || 50;
    let x = ((b[0] + b[2]) / 2 + d.dx) * this.scale + this.tx - w / 2;
    let y = (b[1] + d.dy) * this.scale + this.ty - h - 12;
    if (y < 8) y = (b[3] + d.dy) * this.scale + this.ty + 12;
    x = Math.max(8, Math.min(this.vw - w - 8, x)); y = Math.max(8, Math.min(this.vh - h - 8, y));
    this.selbar.style.left = x + 'px'; this.selbar.style.top = y + 'px';
  }

  // ================================================================ toolbar

  buildBar() {
    const b = this.bar;
    b.innerHTML = '';
    const tb = (icon, title, fn, extra = {}) => el('button', { class: 'tb', title, 'aria-label': title, html: icon, onclick: fn, ...extra });
    b.append(tb(ICON.back, 'Back to the library', () => this.onExit()));
    this.titleEl = el('button', { class: 'title', title: 'Rename', onclick: () => this.rename() }, this.doc.name);
    b.append(this.titleEl);
    b.append(el('div', { class: 'spacer' }));
    const tools = el('div', { class: 'group tools' });
    this.toolBtns = {};
    const add = (t, icon, title) => {
      const x = tb(icon, title, ev => {
        if (this.tool === t && INK_TOOLS.includes(t)) this.widthPopover(ev.currentTarget, t);
        else if (t === 'shape') this.shapePopover(ev.currentTarget);
        else if (t === 'recolor') {
          if (this.tool === 'recolor') this.recolorPopover(ev.currentTarget);
          else { this.setTool(t); toast('Pass the pen over ink to repaint it · tap again for colours'); }
        } else this.setTool(t);
      });
      this.toolBtns[t] = x; tools.append(x);
    };
    add('pen', ICON.pen, 'Pen (tap again for size)');
    add('flow', ICON.flow, 'Flow pen');
    add('brush', ICON.brush, 'Brush');
    add('hl', ICON.hl, 'Highlighter');
    add('eraser', ICON.eraser, 'Eraser');
    add('recolor', ICON.recolor, 'Recolour brush');
    add('lasso', ICON.lasso, 'Select (lasso)');
    add('shape', ICON.shape, 'Shapes');
    // while recolouring, the colour button shows and opens the brush's own colour, never a pen's
    this.colorBtn = tb('', 'Colour', ev => this.tool === 'recolor' ? this.recolorPopover(this.toolBtns.recolor) : this.colorPopover(ev.currentTarget, c => this.setColor(c)));
    this.colorRing = el('span', { class: 'swatch-ring' });
    this.colorBtn.append(this.colorRing);
    tools.append(this.colorBtn);
    b.append(tools);
    const ur = el('div', { class: 'group' });
    this.undoBtn = tb(ICON.undo, 'Undo', () => this.doUndo());
    this.redoBtn = tb(ICON.redo, 'Redo', () => this.doRedo());
    ur.append(this.undoBtn, this.redoBtn);
    b.append(ur);
    this.pageGroup = el('div', { class: 'group' });
    this.prevBtn = tb(ICON.left, 'Previous page', () => this.loadPage(this.pageIndex - 1));
    this.pageNo = el('span', { class: 'pageno' });
    this.nextBtn = tb(ICON.right, 'Next page', () => this.nextPage());
    this.pageGroup.append(this.prevBtn, this.pageNo, this.nextBtn);
    b.append(this.pageGroup);
    b.append(el('div', { class: 'spacer' }));
    b.append(tb(ICON.more, 'More', ev => this.moreMenu(ev.currentTarget)));
    this.setTool(INK_TOOLS.includes(this.tool) ? this.tool : this.lastInk);
  }

  updateBar() {
    if (!this.doc) return;
    this.undoBtn.disabled = !this.undo.length;
    this.redoBtn.disabled = !this.redo.length;
    const nb = this.doc.type === 'notebook';
    this.pageGroup.classList.toggle('hidden', !nb);
    if (nb) {
      const n = this.doc.pages.length;
      this.pageNo.textContent = `${this.pageIndex + 1} / ${n}`;
      this.prevBtn.disabled = this.pageIndex === 0;
      const last = this.pageIndex === n - 1;
      this.nextBtn.innerHTML = last ? ICON.plus : ICON.right;
      this.nextBtn.title = last ? 'New page' : 'Next page';
      this.nextBtn.disabled = last && !this.page.items.length;
    }
  }

  setTool(t) {
    if (this.tool === 'lasso' && t !== 'lasso') { this.sel = []; this.hideSelbar(); this.requestRender(); }
    this.tool = t;
    if (INK_TOOLS.includes(t)) this.lastInk = t;
    for (const [k, b] of Object.entries(this.toolBtns)) b.classList.toggle('on', k === t);
    for (const k of INK_TOOLS) this.toolBtns[k].dataset.dash = settings.pens[k].dash || 0;
    this.colorRing.style.background = displayColor(t === 'recolor' ? settings.recolor.color : settings.pens[this.lastInk].color, settings.dark);
    this.toolBtns.recolor.style.setProperty('--rc', displayColor(settings.recolor.color, settings.dark));
    if (t === 'shape') this.toolBtns.shape.innerHTML = shapeIcon(settings.shapeKind);
    else this.toolBtns.shape.innerHTML = ICON.shape;
  }

  setColor(c) {
    settings.pens[this.lastInk].color = c;
    saveSettings();
    this.colorRing.style.background = displayColor(c, settings.dark);
    if (!INK_TOOLS.includes(this.tool) && this.tool !== 'shape') this.setTool(this.lastInk);
  }

  async nextPage() {
    if (this.pageIndex < this.doc.pages.length - 1) return this.loadPage(this.pageIndex + 1);
    await this.flush();
    this.doc.pages.push(db.newId());
    await db.putDoc(this.doc);
    await this.loadPage(this.doc.pages.length - 1);
    toast('New page');
  }

  rename() {
    textDialog('Rename', this.doc.name, 'Rename', async name => {
      this.doc.name = name; this.titleEl.textContent = name;
      await db.putDoc(this.doc);
    });
  }

  // ================================================================ popovers

  colorPopover(anchor, onPick) {
    const box = el('div');
    const current = settings.pens[this.lastInk].color.toUpperCase();
    const grid = el('div', { class: 'swatches' });
    const render = () => {
      grid.innerHTML = '';
      for (const c of settings.favourites) {
        const s = el('button', { class: 'sw' + (c.toUpperCase() === current ? ' on' : ''), style: `background:${displayColor(c, settings.dark)}`, title: c });
        let t = 0, long = false;
        s.addEventListener('pointerdown', () => { long = false; t = setTimeout(() => {
          long = true;
          if (settings.favourites.length > 1) { settings.favourites = settings.favourites.filter(x => x !== c); saveSettings(); render(); toast('Removed from favourites'); }
        }, 600); });
        s.addEventListener('pointerup', () => clearTimeout(t));
        s.addEventListener('pointerleave', () => clearTimeout(t));
        s.onclick = () => { if (!long) { closeAll(); onPick(c); } };
        grid.append(s);
      }
      const add = el('label', { class: 'sw add', title: 'Any colour', html: ICON.plus });
      const input = el('input', { type: 'color', value: current.length === 7 ? current : '#111111', style: 'position:absolute;opacity:0;width:0;height:0' });
      input.addEventListener('change', () => {
        const c = input.value.toUpperCase();
        if (!settings.favourites.map(x => x.toUpperCase()).includes(c)) { settings.favourites.push(c); if (settings.favourites.length > 17) settings.favourites.shift(); saveSettings(); }
        closeAll(); onPick(c);
      });
      add.append(input);
      grid.append(add);
    };
    render();
    box.append(el('h4', {}, 'Colours'), grid, el('div', { class: 'hint' }, '+ picks any colour and keeps it here. Hold a colour to remove it.'));
    popover(anchor, box, { width: 316 });
  }

  widthPopover(anchor, kind) {
    const pen = PENS[kind], p = settings.pens[kind];
    const box = el('div');
    const val = el('span', { style: 'width:62px;text-align:right;font-variant-numeric:tabular-nums;font-size:14px' }, p.width.toFixed(2) + ' mm');
    const prev = el('canvas', { width: 560, height: 90, style: 'width:280px;height:45px;display:block;margin:4px auto 0' });
    const paint = () => {
      const ctx = prev.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, 560, 90);
      const k = 4; ctx.setTransform(k, 0, 0, k, 0, 0);
      const pts = []; for (let i = 0; i <= 60; i++) pts.push({ x: 8 + i * 2, y: 11 + 5 * Math.sin(i / 9), p: 0.5, t: i * 8 });
      drawLive(ctx, pts, kind, p.width, p.color, settings.dark, p.dash || 0);
    };
    const seg = el('div', { class: 'seg' });
    const segs = DASHES.map(([d, label]) => {
      const b = el('button', { class: (p.dash || 0) === d ? 'on' : '', onclick: () => {
        p.dash = d; saveSettings();
        for (const x of segs) x.classList.toggle('on', x === b);
        this.toolBtns[kind].dataset.dash = d;
        paint();
      } }, label);
      return b;
    });
    seg.append(...segs);
    const range = el('input', { type: 'range', min: Math.log(pen.min), max: Math.log(pen.max), step: 0.01, value: Math.log(p.width) });
    range.oninput = () => { p.width = Math.round(Math.exp(+range.value) * 100) / 100; val.textContent = p.width.toFixed(2) + ' mm'; paint(); saveSettings(); };
    box.append(el('h4', {}, pen.label), prev, el('div', { class: 'row' }, el('span', { html: ICON.width, style: 'width:22px;color:var(--icon)' }), range, val), el('h4', {}, 'Line'), seg);
    popover(anchor, box, { width: 320 });
    paint();
  }

  recolorPopover(anchor) {
    const rc = settings.recolor;
    const box = el('div', { class: 'rcp' });
    const badge = el('div', { class: 'rc-badge', html: ICON.recolor });
    const preview = el('canvas', { class: 'rc-prev' });
    const apply = () => {
      const shown = displayColor(rc.color, settings.dark);
      badge.style.setProperty('--rc', shown);
      this.colorRing.style.background = shown;
      this.toolBtns.recolor.style.setProperty('--rc', shown);
      saveSettings();
    };
    // ---- what it repaints: segmented control with a sliding thumb
    const seg = el('div', { class: 'rc-seg' }, el('i'));
    ['Writing & text', 'Highlights'].forEach((label, i) => seg.append(el('button', { type: 'button', onclick: () => { rc.hl = i === 1; segSync(); apply(); } }, label)));
    const segSync = () => { seg.dataset.i = rc.hl ? 1 : 0; [...seg.querySelectorAll('button')].forEach((b, i) => b.classList.toggle('on', (i === 1) === !!rc.hl)); };
    // ---- colour
    const dots = el('div', { class: 'rc-dots' });
    const renderDots = () => {
      dots.innerHTML = '';
      const cur = rc.color.toUpperCase();
      const list = settings.favourites.map(c => c.toUpperCase());
      if (!list.includes(cur)) list.unshift(cur);
      for (const c of list.slice(0, 14)) {
        dots.append(el('button', { type: 'button', class: 'rc-dot' + (c === cur ? ' on' : ''), title: c, 'aria-label': 'Colour ' + c,
          style: `--c:${displayColor(c, settings.dark)};--k:${light(c) ? '#1B1C1F' : '#fff'}`,
          onclick: () => { rc.color = c; renderDots(); apply(); } }));
      }
    };
    const any = el('label', { class: 'rc-pill', html: ICON.palette + '<span>Any colour</span>' });
    const input = el('input', { type: 'color', value: rc.color.length === 7 ? rc.color : '#D32F2F', style: 'position:absolute;opacity:0;width:0;height:0' });
    input.addEventListener('input', () => { rc.color = input.value.toUpperCase(); renderDots(); apply(); });
    input.addEventListener('change', () => {
      const c = input.value.toUpperCase();
      if (!settings.favourites.map(x => x.toUpperCase()).includes(c)) { settings.favourites.push(c); if (settings.favourites.length > 17) settings.favourites.shift(); }
      rc.color = c; renderDots(); apply();
    });
    any.append(input);
    // ---- size
    const sizes = el('div', { class: 'rc-sizes' });
    ['Fine', 'Medium', 'Broad'].forEach((label, i) => sizes.append(el('button', { type: 'button', class: 'rc-size' + ((rc.size ?? 1) === i ? ' on' : ''),
      onclick: ev => { rc.size = i; sizes.querySelectorAll('.rc-size').forEach((b, k) => b.classList.toggle('on', k === i)); apply(); } },
      el('i', { style: `--d:${[10, 18, 30][i]}px` }), el('span', {}, label))));

    box.append(
      el('div', { class: 'rc-head' }, badge, el('div', {}, el('b', {}, 'Recolour brush'), el('span', {}, 'Pass the pen over ink to repaint it'))),
      preview,
      el('h4', {}, 'Repaints'), seg,
      el('h4', {}, 'Colour'), dots, el('div', { class: 'rc-tools' }, any),
      el('h4', {}, 'Size'), sizes);
    segSync(); renderDots(); apply();
    popover(anchor, box, { width: 360 });
    this.animatePreview(preview);
  }

  /** The recolour panel's sample: handwriting repainted as the brush ring sweeps over it, on a loop. */
  animatePreview(cv) {
    const dpr = window.devicePixelRatio || 1;
    const W = 328, H = 88;
    cv.width = W * dpr; cv.height = H * dpr;
    const ctx = cv.getContext('2d');
    const path = new Path2D();
    const loops = 7, n = 220, left = W * 0.08, right = W * 0.92, mid = H * 0.56;
    const a = (right - left) / (loops * 2 * Math.PI), bb = H * 0.17;
    for (let i = 0; i <= n; i++) {
      const u = i / n * loops * 2 * Math.PI + Math.PI;
      const x = left + a * (u - Math.PI) - a * 1.35 * Math.sin(u);
      const y = mid - bb * 0.55 * Math.cos(u) - bb * 0.25 * Math.sin(u * 0.5);
      i ? path.lineTo(x, y) : path.moveTo(x, y);
    }
    const t0 = performance.now();
    const frame = now => {
      if (!cv.isConnected) return;
      const rc = settings.recolor, dark = settings.dark;
      const shown = displayColor(rc.color, dark);
      const oldInk = dark ? '#BFC3CA' : '#3A3D44';
      const t = ((now - t0) / 2800) % 1;
      const m = Math.min(1, t / 0.65), e = m * m * (3 - 2 * m);
      const sx = -20 + (W + 40) * e;
      const fade = t > 0.9 ? (t - 0.9) / 0.1 : 0;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const painted of [false, true]) {
        ctx.save();
        ctx.beginPath(); painted ? ctx.rect(0, 0, sx, H) : ctx.rect(sx, 0, W, H); ctx.clip();
        if (rc.hl) {
          ctx.globalAlpha = dark ? 0.42 : 0.34;
          ctx.fillStyle = painted ? shown : '#FFD600';
          ctx.beginPath(); ctx.roundRect(W * 0.06, H * 0.36, W * 0.88, H * 0.42, 6); ctx.fill();
          ctx.globalAlpha = 1; ctx.strokeStyle = oldInk;
        } else ctx.strokeStyle = painted ? shown : oldInk;
        ctx.lineWidth = 2.6;
        if (painted && fade && !rc.hl) { ctx.globalAlpha = 1 - fade; ctx.stroke(path); ctx.strokeStyle = oldInk; ctx.globalAlpha = fade; }
        ctx.stroke(path);
        ctx.restore();
      }
      if (t < 0.72 && sx > 0 && sx < W) {
        const r = 15, cy = H * 0.56;
        // a hollow ring with a soft shadow: the ink under it stays visible
        ctx.strokeStyle = dark ? 'rgba(0,0,0,.4)' : 'rgba(0,0,0,.18)'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(sx, cy + 1.5, r, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(sx, cy, r, 0, Math.PI * 2);
        ctx.lineWidth = 5; ctx.strokeStyle = dark ? '#2A2C31' : '#fff'; ctx.stroke();
        ctx.lineWidth = 2.6; ctx.strokeStyle = shown; ctx.stroke();
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  shapePopover(anchor) {
    const box = el('div');
    const grid = el('div', { class: 'shapes' });
    for (const [k, label] of SHAPES) {
      grid.append(el('button', { class: 'shape' + (k === settings.shapeKind && this.tool === 'shape' ? ' on' : ''), title: label, 'aria-label': label, html: shapeIcon(k),
        onclick: () => { settings.shapeKind = k; saveSettings(); closeAll(); this.setTool('shape'); } }));
    }
    box.append(el('h4', {}, 'Shapes'), grid, el('div', { class: 'hint' }, 'Drag to draw. Nearly square becomes square, lines snap to 15°.'));
    popover(anchor, box, { width: 300 });
  }

  moreMenu(anchor) {
    const d = this.doc;
    const entries = [{ header: 'Paper' }];
    for (const [k, label] of PAPERS) entries.push({ label, icon: ICON.paper, selected: d.bg === k, action: async () => { d.bg = k; await db.putDoc(d); this.requestRender(true); } });
    entries.push('sep');
    entries.push({ label: 'Zoom to fit', icon: ICON.fit, action: () => { this.resetView(); this.showZoom(); this.requestRender(true); } });
    entries.push({ label: 'Save this page as an image', icon: ICON.image, action: () => this.exportPng() });
    if (d.type === 'notebook' && d.pages.length > 1) entries.push({ label: 'Delete this page', icon: ICON.trash, danger: true, action: () => this.deletePage() });
    entries.push({ label: 'Clear this page', icon: ICON.close, danger: true, action: () => { if (this.page.items.length) { this.commit([]); toast('Cleared · Undo brings it back'); } } });
    entries.push('sep', { header: 'Settings' });
    entries.push({ toggle: true, label: 'Scribble to erase', icon: ICON.scribble, get: () => settings.scribble, set: v => { settings.scribble = v; saveSettings(); } });
    entries.push({ toggle: true, label: 'Draw with finger', icon: ICON.finger, get: () => settings.fingerDraw, set: v => { settings.fingerDraw = v; saveSettings(); } });
    entries.push({ toggle: true, label: 'Dark mode', icon: ICON.moon, get: () => settings.dark, set: v => { settings.dark = v; saveSettings(); applyTheme(); this.setTool(this.tool); this.requestRender(true); } });
    entries.push('sep', { label: 'Help', icon: ICON.help, action: () => showHelp() });
    menu(anchor, entries, 290);
  }

  deletePage() {
    confirmDialog('Delete this page?', 'The page and everything on it is deleted. This cannot be undone.', 'Delete page', async () => {
      const id = this.doc.pages[this.pageIndex];
      this.dirty = false;
      this.doc.pages.splice(this.pageIndex, 1);
      await db.putDoc(this.doc);
      await db.deletePages([id]);
      this.page = null;
      await this.loadPage(Math.min(this.pageIndex, this.doc.pages.length - 1));
    });
  }

  // ================================================================ images

  /** Area worth showing: the page (notebook), the ink (infinite notebook / canvas). */
  contentArea(items, full) {
    if (this.doc.type === 'notebook') return [0, 0, A4_W, A4_H];
    let b = [0, 0, A4_W, A4_H];
    if (!full) return b;
    for (const s of items) { b = [Math.min(b[0], s.bbox[0]), Math.min(b[1], s.bbox[1]), Math.max(b[2], s.bbox[2]), Math.max(b[3], s.bbox[3])]; }
    if (this.doc.type === 'scroll') b = [0, 0, A4_W, Math.max(A4_H, b[3] + 10)];
    else b = [b[0] - 10, b[1] - 10, b[2] + 10, b[3] + 10];
    return b;
  }

  renderImage(items, area, pxPerMm, dark) {
    const w = Math.round((area[2] - area[0]) * pxPerMm), h = Math.round((area[3] - area[1]) * pxPerMm);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = colors(dark).paper; ctx.fillRect(0, 0, w, h);
    ctx.setTransform(pxPerMm, 0, 0, pxPerMm, -area[0] * pxPerMm, -area[1] * pxPerMm);
    drawPattern(ctx, this.doc.bg, area, pxPerMm, dark, this.doc.type === 'notebook' ? 24 : 0);
    for (const s of items) drawStroke(ctx, s, dark);
    return cv;
  }

  async exportPng() {
    const area = this.contentArea(this.page.items, true);
    const k = Math.min(8, 6000 / Math.max(area[2] - area[0], area[3] - area[1]));
    const cv = this.renderImage(this.page.items, area, k, false);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const name = this.doc.name.replace(/[\\/:*?"<>|]/g, '_') + (this.doc.type === 'notebook' ? ` - page ${this.pageIndex + 1}` : '') + '.png';
    await saveFile(blob, name);
  }

  async thumbnail() {
    const first = this.pageIndex === 0 ? this.page : await db.getPage(this.doc.pages[0]);
    const area = this.contentArea(first.items, false);
    const cv = this.renderImage(first.items, [area[0], area[1], area[2], area[1] + (area[2] - area[0]) * 250 / 210], 300 / (area[2] - area[0]), settings.dark);
    return cv.toDataURL('image/jpeg', 0.75);
  }
}

export function showHelp() {
  const body = el('div', { class: 'help', html: `
<p><b>Writing.</b> Write with the Apple Pencil (or a mouse). One finger scrolls, two fingers zoom. Your palm is ignored while you write.</p>
<p><b>Undo with your fingers.</b> Tap with two fingers to undo, with three fingers to redo.</p>
<p><b>Pens.</b> Tap the pen you are using again to change its size. The coloured dot picks the colour; <b>+</b> adds any colour to your favourites.</p>
<p><b>Scribble to erase.</b> Scribble quickly over a word to delete it. Shading inside a shape stays. Turn it off in ⋯ if you prefer.</p>
<p><b>Dotted and dashed lines.</b> Tap the pen you are using again and pick <b>Line: Dashed</b> or <b>Dotted</b>. It works with shapes too.</p>
<p><b>Recolour brush.</b> Pick the brush next to the eraser and pass the pen over writing to repaint it. It has its own colour, so your pens keep theirs: tap the brush again (or the colour button while it is on) to choose its colour, whether it repaints writing or highlights, and its size.</p>
<p><b>Select.</b> Circle things with the lasso, then drag them, change their colour, or <b>Copy below</b> to rework a solution underneath.</p>
<p><b>Shapes.</b> Pick a shape, then drag. Nearly square boxes become square; lines snap to 15°.</p>
<p><b>Your notes stay on this device</b>, in this browser. On iPad, use Share → <b>Add to Home Screen</b> so Safari keeps them, and use <b>Backup</b> in the library now and then.</p>
<p style="color:var(--subtext)">This is the web test version of Pen Notes. The Android app has more (PDFs, audio, text, handwriting search).</p>` });
  dialog('Pen Notes on the web', body, [{ label: 'OK', kind: 'fill' }]);
}
