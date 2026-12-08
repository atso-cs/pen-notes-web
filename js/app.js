// Library screen and navigation (#/ = library, #/doc/<id> = editor).

import * as db from './db.js';
import { Editor, showHelp } from './editor.js';
import { PAPERS } from './paper.js';
import { ICON, settings, saveSettings, applyTheme, el, toast, menu, dialog, textDialog, confirmDialog, closeAll, saveFile, pickFile, dateText } from './ui.js';

const lib = document.getElementById('library');
const edScreen = document.getElementById('editor');
let editor = null;
let view = 'all'; // 'all' | 'trash'
let docs = [];

const TYPES = {
  notebook: { label: 'Notebook', hint: 'A4 pages', icon: ICON.sheet },
  scroll: { label: 'Infinite notebook', hint: 'A4 width, no page breaks', icon: ICON.scroll },
  canvas: { label: 'Canvas', hint: 'Endless in every direction', icon: ICON.canvas },
};

function defaultName() {
  return 'Untitled – ' + new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

// ------------------------------------------------------------------ library

async function showLibrary() {
  edScreen.classList.add('hidden');
  lib.classList.remove('hidden');
  docs = await db.listDocs();
  renderLibrary();
}

function renderLibrary() {
  lib.innerHTML = '';
  const head = el('div', { class: 'lib-head' }, el('h1', {}, 'Pen Notes'));
  const tools = el('div', { class: 'pill-group' },
    el('button', { class: 'icon-btn', title: 'Dark mode', html: ICON.moon, onclick: () => { settings.dark = !settings.dark; saveSettings(); applyTheme(); renderLibrary(); } }),
    el('button', { class: 'icon-btn', title: 'Backup', html: ICON.backup, onclick: ev => backupMenu(ev.currentTarget) }),
    el('button', { class: 'icon-btn', title: 'Help', html: ICON.help, onclick: () => showHelp() }),
  );
  head.append(tools, el('button', { class: 'primary', html: ICON.plus + 'New', onclick: () => newDialog() }));
  lib.append(head);

  if (isIosBrowser() && !settings.hideInstallTip) {
    lib.append(el('div', { class: 'banner' },
      el('span', { html: '<b>Tip:</b> tap Share → <b>Add to Home Screen</b>. It then opens full screen and Safari keeps your notes safe.' }),
      el('button', { onclick: () => { settings.hideInstallTip = true; saveSettings(); renderLibrary(); } }, 'OK')));
  }

  const live = docs.filter(d => !d.trashed), trashed = docs.filter(d => d.trashed);
  const chips = el('div', { class: 'chips' });
  chips.append(el('button', { class: 'chip' + (view === 'all' ? ' on' : ''), onclick: () => { view = 'all'; renderLibrary(); } }, 'All files'));
  chips.append(el('button', { class: 'chip' + (view === 'trash' ? ' on' : ''), onclick: () => { view = 'trash'; renderLibrary(); } }, trashed.length ? `Trash  ${trashed.length}` : 'Trash'));
  if (view === 'trash' && trashed.length) chips.append(el('button', { class: 'chip', onclick: () => emptyTrash(trashed) }, 'Empty the Trash'));
  lib.append(chips);

  const grid = el('div', { class: 'grid' });
  const shown = view === 'trash' ? trashed.sort((a, b) => b.trashed - a.trashed) : live.sort((a, b) => b.opened - a.opened);
  if (!shown.length) {
    grid.append(el('div', { class: 'empty' }, view === 'trash'
      ? 'The Trash is empty.\nDeleted files wait here until you delete them for good.'
      : 'No notes yet.\nTap “+ New” to start writing.'));
  }
  for (const d of shown) grid.append(card(d));
  lib.append(grid);
}

function card(d) {
  const t = TYPES[d.type];
  const pages = d.type === 'notebook' ? ` · ${d.pages.length} ${d.pages.length === 1 ? 'page' : 'pages'}` : '';
  const sub = d.trashed ? `${t.label} · deleted ${dateText(d.trashed)}` : `${t.label}${pages} · ${dateText(d.opened)}`;
  const c = el('div', { class: 'card' },
    el('div', { class: 'thumb', style: d.thumb ? `background-image:url(${d.thumb})` : '' }),
    el('div', { class: 'card-name' }, d.name),
    el('div', { class: 'card-sub' }, sub));
  const more = el('button', { class: 'icon-btn card-more', title: 'More', html: ICON.more });
  more.onclick = ev => { ev.stopPropagation(); cardMenu(d, more); };
  c.append(more);
  c.onclick = () => d.trashed ? cardMenu(d, more) : openDoc(d);
  c.addEventListener('contextmenu', ev => { ev.preventDefault(); cardMenu(d, more); });
  return c;
}

function cardMenu(d, anchor) {
  if (d.trashed) {
    menu(anchor, [
      { header: d.name },
      { label: 'Restore', icon: ICON.restore, detail: 'Put it back in the library', action: async () => { d.trashed = 0; await db.putDoc(d); toast('Restored'); renderLibrary(); } },
      { label: 'Delete forever', icon: ICON.trash, danger: true, action: () => confirmDialog(`Delete “${d.name}” forever?`, 'This cannot be undone.', 'Delete forever', async () => { await db.deleteForever(d); await showLibrary(); }) },
    ], 260);
    return;
  }
  menu(anchor, [
    { header: d.name },
    { label: 'Open', icon: ICON.sheet, action: () => openDoc(d) },
    { label: 'Rename', icon: ICON.rename, action: () => textDialog('Rename', d.name, 'Rename', async n => { d.name = n; await db.putDoc(d); renderLibrary(); }) },
    { label: 'Duplicate', icon: ICON.duplicate, action: async () => { await db.duplicateDoc(d, d.name + ' (copy)'); await showLibrary(); } },
    ...(d.type === 'notebook' ? [{ label: 'Make infinite copy', icon: ICON.scroll, detail: 'All pages one after another', action: () => infiniteCopyDialog(d) }] : []),
    'sep',
    { label: 'Delete', icon: ICON.trash, danger: true, detail: 'Moves it to the Trash', action: async () => { d.trashed = Date.now(); await db.putDoc(d); toast('Moved to the Trash'); renderLibrary(); } },
  ], 260);
}

function infiniteCopyDialog(d) {
  const n = d.pages.length;
  const text = `A new infinite notebook will be made with ${n === 1 ? 'the page' : `all ${n} pages, one after another`}. “${d.name}” stays exactly as it is.`;
  confirmDialog('Make an infinite copy?', text, 'Make copy', async () => {
    try {
      const copy = await db.makeInfiniteCopy(d, d.name + ' (infinite)');
      toast(`Made “${copy.name}”`);
      await showLibrary();
    } catch (e) {
      dialog('Could not make an infinite copy', 'Nothing was changed. ' + (e && e.message ? e.message : ''), [{ label: 'OK', kind: 'fill' }]);
    }
  }, false);
}

function emptyTrash(list) {
  confirmDialog('Empty the Trash?', `${list.length} ${list.length === 1 ? 'file' : 'files'} will be deleted forever. This cannot be undone.`, 'Empty the Trash', async () => {
    for (const d of list) await db.deleteForever(d);
    await showLibrary();
  });
}

function newDialog() {
  let type = 'notebook', bg = 'lined';
  const name = el('input', { type: 'text', value: defaultName(), maxlength: 80 });
  const types = el('div', { class: 'types' });
  const papers = el('div', { class: 'dlg-chips' });
  const render = () => {
    types.innerHTML = ''; papers.innerHTML = '';
    for (const [k, t] of Object.entries(TYPES)) {
      types.append(el('button', { class: 'type' + (k === type ? ' on' : ''), html: t.icon, onclick: () => { type = k; if (k === 'canvas' && bg === 'lined') bg = 'grid'; render(); } },
        t.label, el('small', {}, t.hint)));
    }
    for (const [k, label] of PAPERS) {
      if (type === 'canvas' && k === 'lined') continue;
      papers.append(el('button', { class: 'chip' + (k === bg ? ' on' : ''), onclick: () => { bg = k; render(); } }, label));
    }
  };
  render();
  const body = el('div', {}, name, types, papers);
  dialog('New', body, [
    { label: 'Cancel' },
    { label: 'Create', kind: 'fill', action: async () => { const d = await db.createDoc(name.value.trim() || defaultName(), type, bg); openDoc(d); } },
  ]);
}

function backupMenu(anchor) {
  menu(anchor, [
    { header: 'Back up & restore' },
    { label: 'Save a backup file', icon: ICON.backup, detail: 'All your notes in one file', action: async () => {
      const text = await db.exportAll();
      const stamp = new Date().toISOString().slice(0, 10);
      await saveFile(new Blob([text], { type: 'application/json' }), `PenNotes-web-backup-${stamp}.json`);
    } },
    { label: 'Restore from a backup', icon: ICON.restore, detail: 'Adds files; never overwrites', action: async () => {
      const f = await pickFile('.json,application/json');
      if (!f) return;
      try { const n = await db.importAll(await f.text()); toast(`${n} ${n === 1 ? 'file' : 'files'} restored`); await showLibrary(); }
      catch (e) { dialog('Could not restore', 'This file is not a Pen Notes web backup.', [{ label: 'OK', kind: 'fill' }]); }
    } },
  ], 290);
}

function isIosBrowser() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios && !window.navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
}

// ------------------------------------------------------------------ navigation

function openDoc(d) { location.hash = '#/doc/' + d.id; }

let routing = Promise.resolve();
function route() { routing = routing.then(doRoute).catch(e => { console.error(e); toast('Something went wrong: ' + e.message); }); }

async function doRoute() {
  closeAll();
  const m = location.hash.match(/^#\/doc\/(.+)$/);
  if (editor && editor.doc && (!m || m[1] !== editor.doc.id)) await editor.close();
  if (m) {
    const d = await db.getDoc(m[1]);
    if (!d || d.trashed) { location.replace('#/'); return; }
    lib.classList.add('hidden');
    edScreen.classList.remove('hidden');
    if (!editor) editor = new Editor(() => { history.length > 1 && location.hash.startsWith('#/doc/') ? history.back() : location.replace('#/'); });
    if (!editor.doc) await editor.open(d);
  } else {
    await showLibrary();
  }
}

applyTheme();
db.persist();
window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
