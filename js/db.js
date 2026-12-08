// Storage in the browser (IndexedDB). Two stores: "docs" (one record per file, without ink)
// and "pages" (the items of one page). Everything stays on this device.

import { withBox, translated } from './ink.js';
import { A4_H } from './paper.js';

const DB = 'pennotes', VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('pages')) db.createObjectStore('pages', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

async function tx(stores, mode, fn) {
  const db = await open();
  const t = db.transaction(stores, mode);
  const out = await fn(t);
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  return out;
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Asks the browser not to clear our data when space runs low (Safari may still need "Add to Home Screen"). */
export async function persist() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* ignore */ }
  return false;
}

export function listDocs() { return tx(['docs'], 'readonly', t => req(t.objectStore('docs').getAll())); }
export function getDoc(id) { return tx(['docs'], 'readonly', t => req(t.objectStore('docs').get(id))); }
export function putDoc(d) { return tx(['docs'], 'readwrite', t => req(t.objectStore('docs').put(d))); }

export async function getPage(id) {
  const p = await tx(['pages'], 'readonly', t => req(t.objectStore('pages').get(id)));
  if (!p) return { id, items: [] };
  p.items.forEach(withBox);
  return p;
}
export function putPage(p) {
  return tx(['pages'], 'readwrite', t => req(t.objectStore('pages').put({ id: p.id, items: p.items })));
}
export function deletePages(ids) {
  return tx(['pages'], 'readwrite', t => { const s = t.objectStore('pages'); ids.forEach(id => s.delete(id)); });
}

export async function createDoc(name, type, bg) {
  const now = Date.now();
  const d = { id: newId(), name, type, bg, created: now, opened: now, trashed: 0, pages: [newId()], thumb: '', view: null };
  await putDoc(d);
  return d;
}

export async function duplicateDoc(d, name) {
  const copy = { ...d, id: newId(), name, created: Date.now(), opened: Date.now(), trashed: 0, view: null, pages: [] };
  for (const pid of d.pages) {
    const p = await getPage(pid);
    const np = { id: newId(), items: p.items };
    await putPage(np);
    copy.pages.push(np.id);
  }
  await putDoc(copy);
  return copy;
}

/** Distance (mm) after which each paper's pattern repeats from top to bottom (0 = no pattern). */
const PERIOD = { lined: 8, grid: 5, dots: 5, blank: 0 };

/**
 * Makes a new infinite notebook from a notebook: every page's ink one after another, top to bottom,
 * in page order. Each page starts on a line of the paper, so the writing still sits on the lines.
 * The notebook itself is not changed.
 */
export async function makeInfiniteCopy(d, name) {
  const per = PERIOD[d.bg] || 0;
  const roundUp = v => Math.max(0, per ? Math.ceil(v / per - 1e-4) * per : v);
  const items = [];
  let cursor = 0;
  for (const pid of d.pages) {
    const p = await getPage(pid);
    let top = 0, bottom = A4_H; // ink may reach past the page edges
    for (const s of p.items) { top = Math.min(top, s.bbox[1]); bottom = Math.max(bottom, s.bbox[3]); }
    const y = roundUp(cursor - top);
    for (const s of p.items) items.push(y ? translated(s, 0, y) : s);
    cursor = y + bottom;
  }
  const now = Date.now();
  const page = { id: newId(), items };
  const copy = { ...d, id: newId(), name, type: 'scroll', created: now, opened: now, trashed: 0, view: null, pages: [page.id] };
  // one transaction: either the whole copy is saved or nothing is
  await tx(['docs', 'pages'], 'readwrite', t => {
    t.objectStore('pages').put({ id: page.id, items: page.items });
    t.objectStore('docs').put(copy);
  });
  return copy;
}

export async function deleteForever(d) {
  await deletePages(d.pages);
  await tx(['docs'], 'readwrite', t => req(t.objectStore('docs').delete(d.id)));
}

// ------------------------------------------------------------------ backup file

export async function exportAll() {
  const docs = await listDocs();
  const pages = {};
  for (const d of docs) for (const pid of d.pages) pages[pid] = (await getPage(pid)).items;
  return JSON.stringify({ app: 'pen-notes-web', version: 1, docs, pages });
}

/** Adds the files of a backup (never overwrites: every file gets new ids). Returns how many. */
export async function importAll(text) {
  const data = JSON.parse(text);
  if (data.app !== 'pen-notes-web' || !Array.isArray(data.docs)) throw new Error('not a backup');
  let n = 0;
  for (const d of data.docs) {
    const nd = { ...d, id: newId(), pages: [] };
    for (const pid of d.pages) {
      const np = { id: newId(), items: data.pages[pid] || [] };
      await putPage(np);
      nd.pages.push(np.id);
    }
    await putDoc(nd);
    n++;
  }
  return n;
}
