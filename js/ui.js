// Small UI kit: icons, menus, popovers, dialogs, toasts and saved settings.

import { buildShape } from './geom.js';

// ------------------------------------------------------------------ icons (24x24, stroked)

const S = (body, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;

export const ICON = {
  recolor: S('<path d="M20.5 3.5l-7.2 7.2"/><path d="M12.6 9.4l2 2-2.9 3.1a2 2 0 01-2.9 0l-.3-.3a2 2 0 010-2.9z"/><path d="M3 20.5c2.6-.6 4.7-2.3 5.7-4.9"/><path d="M3 20.5h8" stroke-dasharray="1.6 2.4"/>'),
  back: S('<path d="M15 5l-7 7 7 7"/>'),
  pen: S('<path d="M4 20l1.2-4.6L15.8 4.8a1.8 1.8 0 012.6 0l.8.8a1.8 1.8 0 010 2.6L8.6 18.8z"/><path d="M14 6.6l3.4 3.4"/>'),
  flow: S('<path d="M5 19c3-1 4.5-3.5 6-6l5.5-8.2a1.6 1.6 0 012.6 1.8L13.6 15c-2 2.6-4.6 4-8.6 4z"/><path d="M4 21h5"/>'),
  brush: S('<path d="M9.5 14.5l9-9.4a1.7 1.7 0 012.4 2.4l-9.4 9"/><path d="M9.6 14.4c-2-.4-4 .8-4.4 3-.3 1.6-1.2 2.4-2.2 2.6 3.6 1 7.6-.4 8.1-3.1"/>'),
  hl: S('<path d="M9 15l-2.5 2.5v2.5h4L13 17.5"/><path d="M8.8 15.2l7.6-10.4a1.7 1.7 0 012.5-.3l.6.6a1.7 1.7 0 01-.3 2.5L8.8 15.2z" /><path d="M8.8 15.2l4.2 2.3"/>'),
  eraser: S('<path d="M8.5 20H20"/><path d="M4.6 15.4l9.8-9.8a2 2 0 012.8 0l2.2 2.2a2 2 0 010 2.8L11 19H8.2z"/><path d="M9 11l5 5"/>'),
  lasso: S('<path d="M7.2 16.6C4.6 15.5 3 13.6 3 11.5 3 7.4 7 4.5 12 4.5s9 2.9 9 7-4 7-9 7c-.9 0-1.7-.1-2.5-.3" stroke-dasharray="2.4 2.4"/><path d="M9.5 18.2c0 1.6-1 2.8-2.6 2.8"/><circle cx="8.3" cy="16.9" r="1.4"/>'),
  shape: S('<rect x="3.5" y="10.5" width="9" height="9" rx="1"/><circle cx="15.5" cy="8.5" r="5"/>'),
  undo: S('<path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.5h9.5a5 5 0 010 10H12"/>'),
  redo: S('<path d="M15 7l4.5 4.5L15 16"/><path d="M19 11.5H9.5a5 5 0 000 10H12"/>'),
  more: S('<circle cx="5.5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18.5" cy="12" r="1.3" fill="currentColor"/>'),
  plus: S('<path d="M12 5v14M5 12h14"/>'),
  left: S('<path d="M14.5 6l-6 6 6 6"/>'),
  right: S('<path d="M9.5 6l6 6-6 6"/>'),
  trash: S('<path d="M4.5 7h15"/><path d="M9.5 7V5h5v2"/><path d="M6.5 7l1 12.5h9l1-12.5"/><path d="M10.2 10.5v6M13.8 10.5v6"/>'),
  copyBelow: S('<rect x="5" y="3" width="14" height="7" rx="2"/><rect x="5" y="14" width="14" height="7" rx="2" stroke-dasharray="2 1.6"/><path d="M12 10.5V13"/>'),
  duplicate: S('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>'),
  palette: S('<path d="M12 3.5a8.5 8.5 0 100 17c1.3 0 1.8-.9 1.4-1.9-.5-1.2.2-2.4 1.6-2.4h1.6a3.9 3.9 0 003.9-3.9C20.5 7.3 16.7 3.5 12 3.5z"/><circle cx="7.6" cy="11" r="1.1" fill="currentColor"/><circle cx="10.5" cy="7.4" r="1.1" fill="currentColor"/><circle cx="15" cy="7.6" r="1.1" fill="currentColor"/>'),
  close: S('<path d="M6 6l12 12M18 6L6 18"/>'),
  check: S('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  moon: S('<path d="M19.5 14.5A8 8 0 019.5 4.5a8 8 0 1010 10z"/>'),
  backup: S('<path d="M7 18.5a4.5 4.5 0 01-.6-9 6 6 0 0111.4 1.2A3.9 3.9 0 0117.5 18.5"/><path d="M12 12v8M9 15l3-3 3 3"/>'),
  restore: S('<path d="M4 12a8 8 0 102.4-5.7"/><path d="M4 4v4.5h4.5"/>'),
  rename: S('<path d="M4 20h4L19 9a2.1 2.1 0 00-3-3L5 17z"/><path d="M14 8l2 2"/>'),
  sheet: S('<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4"/>'),
  scroll: S('<path d="M6 3.5h12v17H6z"/><path d="M8.5 7.5h7M8.5 11h7M8.5 14.5h7M8.5 18h7"/><path d="M12 20.5v2" stroke-dasharray="1 1.4"/>'),
  canvas: S('<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M7 15c2-4 4 0 6-3s3-2 4-2"/>'),
  image: S('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-9 8.5"/>'),
  help: S('<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.5a2.4 2.4 0 014.6.8c0 1.6-2.3 2-2.3 3.4"/><circle cx="12" cy="16.8" r=".9" fill="currentColor"/>'),
  scribble: S('<path d="M4 15l3-6 2 8 3-9 2 8 3-7 2 6"/>'),
  finger: S('<path d="M9 11V5.5a1.5 1.5 0 013 0V11"/><path d="M12 10.5V9a1.5 1.5 0 013 0v2.5M15 10.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-.6a6 6 0 01-4.7-2.3L4.5 15.8a1.5 1.5 0 012.3-1.9L9 16"/>'),
  paper: S('<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M5 8.5h14M5 13h14M5 17.5h14M9.5 3.5v17M14.5 3.5v17" stroke-width="1"/>'),
  fit: S('<path d="M4 9V5.5A1.5 1.5 0 015.5 4H9M15 4h3.5A1.5 1.5 0 0120 5.5V9M20 15v3.5a1.5 1.5 0 01-1.5 1.5H15M9 20H5.5A1.5 1.5 0 014 18.5V15"/>'),
  folder: S('<path d="M3.5 7.5a2 2 0 012-2h4l2 2.2h7a2 2 0 012 2v7.8a2 2 0 01-2 2h-13a2 2 0 01-2-2z"/>'),
  width: S('<path d="M4 6h16" stroke-width="1"/><path d="M4 11h16" stroke-width="2.2"/><path d="M4 17.5h16" stroke-width="4"/>'),
};

/** A shape of the shape tool as a small SVG icon. */
export function shapeIcon(kind) {
  const line = kind === 'line' || kind === 'arrow' || kind === 'darrow';
  const r = line ? buildShape(kind, 4, 20, 20, 4, 0.1, false) : buildShape(kind, 3.5, 4, 20.5, 20, 0.1, false);
  const d = r.lines.map(l => {
    let p = '';
    for (let i = 0; i < l.length; i += 2) p += (i ? 'L' : 'M') + l[i].toFixed(2) + ',' + l[i + 1].toFixed(2);
    return p;
  }).join('');
  return S(`<path d="${d}"/>`, 'stroke-width="1.6"');
}

// ------------------------------------------------------------------ settings (this browser only)

const KEY = 'pennotes.settings';
const DEFAULTS = {
  dark: false, scribble: true, fingerDraw: false, shapeKind: 'rect',
  pens: { pen: { width: 0.6, color: '#111111' }, flow: { width: 0.8, color: '#1E4FC2' }, brush: { width: 2.4, color: '#2E7D32' }, hl: { width: 6, color: '#FFD600' } },
  favourites: ['#111111', '#1E4FC2', '#D32F2F', '#2E7D32', '#7B1FA2', '#EF6C00', '#00838F', '#FFD600'],
  hideInstallTip: false,
  // the recolour brush's own colour, what it repaints and its size (never shared with the pens)
  recolor: { color: '#D32F2F', hl: false, size: 1 },
};
export const settings = (() => {
  let s;
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { s = {}; }
  const merged = { ...structuredClone(DEFAULTS), ...s };
  merged.pens = { ...structuredClone(DEFAULTS.pens), ...(s.pens || {}) };
  merged.recolor = { ...structuredClone(DEFAULTS.recolor), ...(s.recolor || {}) };
  return merged;
})();
export function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* private mode */ } }

export function applyTheme() {
  document.documentElement.classList.toggle('dark', settings.dark);
  document.querySelector('meta[name=theme-color]').content = settings.dark ? '#1C1D21' : '#F4F5F8';
}

// ------------------------------------------------------------------ elements

export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v;
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}

// ------------------------------------------------------------------ toast

let toastTimer = 0;
export function toast(msg, ms = 2200) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// ------------------------------------------------------------------ popovers and menus

const layer = () => document.getElementById('layer');
let closers = [];

export function closeAll() { const c = closers; closers = []; c.forEach(f => f()); }

/** Shows [content] in a card under [anchor] (right-aligned when it would not fit). Returns close(). */
export function popover(anchor, content, { width = 300 } = {}) {
  closeAll();
  const scrim = el('div', { class: 'scrim' });
  const card = el('div', { class: 'pop', style: `width:${width}px` }, content);
  scrim.append(card);
  layer().append(scrim);
  const r = anchor.getBoundingClientRect();
  const vw = window.innerWidth, vh = window.innerHeight;
  let left = Math.min(r.left, vw - width - 8);
  left = Math.max(8, left);
  card.style.left = left + 'px';
  const below = r.bottom + 6;
  card.style.top = below + 'px';
  requestAnimationFrame(() => {
    const h = card.offsetHeight;
    if (below + h > vh - 8) card.style.top = Math.max(8, Math.min(r.top - h - 6, vh - h - 8)) + 'px';
  });
  const close = () => { scrim.remove(); closers = closers.filter(f => f !== close); };
  scrim.addEventListener('pointerdown', e => { if (e.target === scrim) { e.preventDefault(); close(); } });
  closers.push(close);
  return close;
}

/**
 * A menu from entries: {label, icon, detail, danger, action} | {toggle, label, icon, get, set}
 * | {header} | 'sep'. Toggles stay open; actions close the menu.
 */
export function menu(anchor, entries, width = 280) {
  const box = el('div');
  let close = () => {};
  for (const e of entries) {
    if (e === 'sep') { box.append(el('div', { class: 'sep' })); continue; }
    if (e.header) { box.append(el('h4', {}, e.header)); continue; }
    const lbl = el('span', { class: 'lbl' }, e.label, e.detail ? el('span', { class: 'det' }, e.detail) : null);
    const b = el('button', { class: 'mi' + (e.danger ? ' danger' : '') + (e.selected ? ' sel' : ''), html: e.icon || '' });
    b.append(lbl);
    if (e.toggle) {
      const sw = el('span', { class: 'switch' + (e.get() ? ' on' : '') });
      b.append(sw);
      b.onclick = () => { const v = !e.get(); e.set(v); sw.classList.toggle('on', v); };
    } else {
      if (e.selected) b.append(el('span', { html: ICON.check, style: 'color:var(--accent);width:22px' }));
      b.onclick = () => { close(); e.action(); };
    }
    box.append(b);
  }
  close = popover(anchor, box, { width });
  return close;
}

/** Modal dialog. buttons: [{label, kind:'fill'|'red'|'', action, keep}] */
export function dialog(title, body, buttons) {
  closeAll();
  const scrim = el('div', { class: 'scrim dim' });
  const box = el('div', { class: 'dialog' }, el('h3', {}, title));
  if (typeof body === 'string') box.append(el('p', {}, body)); else if (body) box.append(body);
  const close = () => { scrim.remove(); closers = closers.filter(f => f !== close); };
  const acts = el('div', { class: 'actions' });
  for (const b of buttons) {
    acts.append(el('button', { class: 'btn ' + (b.kind || ''), onclick: () => { if (!b.keep) close(); b.action && b.action(); } }, b.label));
  }
  box.append(acts);
  scrim.append(box);
  scrim.addEventListener('pointerdown', e => { if (e.target === scrim) close(); });
  layer().append(scrim);
  closers.push(close);
  return close;
}

export function textDialog(title, value, okLabel, onOk) {
  const input = el('input', { type: 'text', value, maxlength: 80 });
  const ok = () => { const v = input.value.trim(); if (v) onOk(v); };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { closeAll(); ok(); } });
  dialog(title, input, [{ label: 'Cancel' }, { label: okLabel, kind: 'fill', action: ok }]);
  setTimeout(() => { input.focus(); input.select(); }, 50);
}

export function confirmDialog(title, text, okLabel, onOk, danger = true) {
  dialog(title, text, [{ label: 'Cancel' }, { label: okLabel, kind: danger ? 'red' : 'fill', action: onOk }]);
}

/** Saves a file: the share sheet where it exists (iPad), otherwise a download. */
export async function saveFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPad|iPhone|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export function pickFile(accept) {
  return new Promise(res => {
    const i = el('input', { type: 'file', accept, style: 'display:none' });
    i.onchange = () => { res(i.files[0] || null); i.remove(); };
    document.body.append(i); i.click();
  });
}

export function dateText(t) {
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
