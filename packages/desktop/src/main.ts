import { render, standaloneHtml, type RenderResult } from '@mdview/core';
import { buildFrontmatterTable, buildToc, currentTheme, enhance, prepareForExport, rerenderMermaid, setTheme } from '@mdview/core/client';
import coreCss from '@mdview/core/styles.css?inline';
import '@mdview/core/styles.css';
import 'katex/dist/katex.min.css';
import './app.css';

import { Finder } from './find.js';
import { createHost, type Host } from './host.js';
import { classifyLink } from './links.js';
import { basename, dirname, fromFileUrl, toFileUrl } from './paths.js';
import { Recent } from './recent.js';
import { shortcutAction } from './shortcuts.js';
import { samePath, Tabs } from './tabs.js';
import { buildTree, renderTree } from './tree.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const els = {
  tabs: $('tabs'),
  toc: $('toc'),
  scroller: $('scroller'),
  content: $('content'),
  empty: $('empty'),
  banner: $('banner'),
  recent: $('recent'),
  findbar: $('findbar'),
  findInput: $<HTMLInputElement>('find-input'),
  findCount: $('find-count'),
  filesSection: $('files-section'),
  folderName: $('folder-name'),
  tree: $('tree'),
};

const host: Host = await createHost();
const tabs = new Tabs();
const recent = new Recent(localStorage);
const finder = new Finder(els.content);
let lastResult: RenderResult | undefined;
/** Bumped on every render so a slow, outdated render never overwrites a newer one. */
let renderSeq = 0;

// ---------- theme ----------
const savedTheme = localStorage.getItem('mdview.theme');
if (savedTheme === 'light' || savedTheme === 'dark') setTheme(savedTheme);

async function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  setTheme(next);
  localStorage.setItem('mdview.theme', next);
  await rerenderMermaid(els.content);
}

// ---------- rendering ----------
async function renderActive({ keepScroll = false } = {}) {
  const tab = tabs.current;
  const seq = ++renderSeq;
  renderTabs();
  if (!tab) {
    showEmpty();
    return;
  }
  document.body.classList.remove('empty-state');
  els.empty.hidden = true;
  els.content.hidden = false;
  els.banner.hidden = true;

  const scrollTop = keepScroll ? els.scroller.scrollTop : tab.scrollTop;
  try {
    const file = await host.read(tab.path);
    const baseUri = toFileUrl(file.path);
    const result = await render(file.content, {
      baseUri,
      resolveUrl: (url, kind) =>
        kind === 'image' ? host.assetUrl(fromFileUrl(new URL(url, baseUri).href, host.windows)) : undefined,
    });
    if (seq !== renderSeq) return;

    const findQuery = els.findbar.hidden ? '' : els.findInput.value;
    finder.clear();
    els.content.innerHTML = result.html;
    if (result.frontmatter && Object.keys(result.frontmatter).length) {
      els.content.prepend(buildFrontmatterTable(result.frontmatter));
    }
    els.toc.replaceChildren(buildToc(result.toc));
    lastResult = result;
    updateTreeSelection();
    tab.stale = false;
    renderTabs();

    const title = typeof result.frontmatter?.title === 'string' ? result.frontmatter.title : tab.title;
    host.setTitle(`${title} — mdview`);
    els.scroller.scrollTop = scrollTop;

    await enhance(els.content, { labels: { copy: 'Kopyala', copied: 'Kopyalandı' } });
    if (seq !== renderSeq) return;
    // Mermaid changes heights: restore the position once more.
    els.scroller.scrollTop = scrollTop;
    if (findQuery) runFind(findQuery, false);
    updateActiveHeading();
  } catch (err) {
    if (seq !== renderSeq) return;
    els.content.replaceChildren();
    showBanner(`Dosya açılamadı: ${String(err)}`);
  }
}

function showBanner(text: string) {
  els.banner.textContent = text;
  els.banner.hidden = false;
}

function showEmpty() {
  document.body.classList.add('empty-state');
  els.content.hidden = true;
  els.banner.hidden = true;
  els.empty.hidden = false;
  els.toc.replaceChildren();
  host.setTitle('mdview');
  const items = recent.list();
  els.recent.replaceChildren();
  if (!items.length) return;
  const h = document.createElement('h2');
  h.textContent = 'Son açılanlar';
  els.recent.append(h);
  for (const path of items) {
    const b = document.createElement('button');
    b.textContent = basename(path);
    const d = document.createElement('span');
    d.className = 'dir';
    d.textContent = dirname(path);
    b.append(d);
    b.title = path;
    b.onclick = () => openFiles([path]);
    els.recent.append(b);
  }
}

function renderTabs() {
  els.tabs.replaceChildren(
    ...tabs.items.map((t, i) => {
      const el = document.createElement('div');
      el.className = 'tab';
      el.role = 'tab';
      el.title = t.path;
      el.setAttribute('aria-selected', String(i === tabs.active));
      el.dataset.stale = String(t.stale);
      const title = document.createElement('span');
      title.className = 'title';
      title.textContent = t.title;
      const close = document.createElement('button');
      close.className = 'close';
      close.textContent = '×';
      close.title = 'Kapat (Ctrl+W)';
      close.onclick = (e) => {
        e.stopPropagation();
        closeTab(i);
      };
      el.append(title, close);
      el.onclick = () => switchTo(i);
      el.onauxclick = (e) => e.button === 1 && closeTab(i);
      return el;
    }),
  );
  els.tabs.querySelector('[aria-selected="true"]')?.scrollIntoView({ inline: 'nearest' });
}

// ---------- tabs ----------
function rememberScroll() {
  const t = tabs.current;
  if (t) t.scrollTop = els.scroller.scrollTop;
}

async function openFiles(paths: string[], scrollToId?: string) {
  if (!paths.length) return;
  rememberScroll();
  for (const p of paths) {
    if (tabs.open(p)) void host.watch(p).catch(() => {});
    recent.add(p);
  }
  await renderActive();
  if (scrollToId) scrollToHeading(scrollToId);
}

function switchTo(i: number) {
  if (i === tabs.active) return;
  rememberScroll();
  tabs.activate(i);
  void renderActive();
}

function closeTab(i = tabs.active) {
  rememberScroll();
  const removed = tabs.close(i);
  if (removed && tabs.indexOf(removed.path) < 0) void host.unwatch(removed.path);
  void renderActive();
}

// ---------- live reload ----------
host.onFileChanged(({ path, removed }) => {
  const i = tabs.indexOf(path);
  if (i < 0) return;
  if (i !== tabs.active) {
    tabs.items[i]!.stale = true;
    renderTabs();
    return;
  }
  if (removed) {
    showBanner('Dosya diskten silindi veya taşındı. Son içerik gösteriliyor.');
    return;
  }
  void renderActive({ keepScroll: true });
});

// ---------- links ----------
els.content.addEventListener('click', (e) => {
  const a = (e.target as Element).closest('a');
  if (!a || !tabs.current) return;
  e.preventDefault();
  const action = classifyLink(a.getAttribute('href'), tabs.current.path);
  switch (action.kind) {
    case 'anchor':
      scrollToHeading(action.id);
      break;
    case 'markdown':
      void openFiles([action.path], action.id);
      break;
    case 'local':
      void host.reveal(action.path);
      break;
    case 'external':
      void host.openExternal(action.url);
      break;
  }
});

function scrollToHeading(id: string) {
  const target = document.getElementById(id) ?? els.content.querySelector(`[name="${CSS.escape(id)}"]`);
  target?.scrollIntoView({ block: 'start' });
}

els.toc.addEventListener('click', (e) => {
  const a = (e.target as Element).closest('a');
  if (!a) return;
  e.preventDefault();
  scrollToHeading(decodeURIComponent(a.hash.slice(1)));
});

// Highlight the heading currently at the top in the TOC.
function updateActiveHeading() {
  if (!lastResult) return;
  const top = els.scroller.getBoundingClientRect().top + 24;
  let current: string | undefined;
  for (const h of els.content.querySelectorAll<HTMLElement>('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]')) {
    if (h.getBoundingClientRect().top <= top) current = h.id;
    else break;
  }
  for (const a of els.toc.querySelectorAll('a')) {
    a.setAttribute('aria-current', String(decodeURIComponent(a.hash.slice(1)) === current));
  }
}
let scrollRaf = 0;
els.scroller.addEventListener('scroll', () => {
  cancelAnimationFrame(scrollRaf);
  scrollRaf = requestAnimationFrame(updateActiveHeading);
});

// ---------- find ----------
function runFind(q: string, reset = true) {
  if (reset) finder.clear();
  const n = finder.search(q);
  els.findCount.textContent = q ? (n ? `${finder.position}/${n}` : 'Sonuç yok') : '';
}
function updateFindCount() {
  els.findCount.textContent = finder.count ? `${finder.position}/${finder.count}` : els.findCount.textContent;
}
function openFind() {
  els.findbar.hidden = false;
  els.findInput.select();
  els.findInput.focus();
  if (els.findInput.value) runFind(els.findInput.value);
}
function closeFind() {
  els.findbar.hidden = true;
  finder.clear();
  els.findCount.textContent = '';
}
els.findInput.addEventListener('input', () => runFind(els.findInput.value));
els.findInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (e.shiftKey) finder.prev();
    else finder.next();
    updateFindCount();
  } else if (e.key === 'Escape') {
    closeFind();
  }
});
$('find-next').onclick = () => (finder.next(), updateFindCount());
$('find-prev').onclick = () => (finder.prev(), updateFindCount());
$('find-close').onclick = closeFind;

// ---------- toolbar & shortcuts ----------
const pickAndOpen = async () => openFiles(await host.pickFiles());
$('btn-open').onclick = pickAndOpen;
$('empty-open').onclick = pickAndOpen;
$('btn-find').onclick = openFind;
$('btn-theme').onclick = toggleTheme;
const toggleSidebar = () => {
  document.body.classList.toggle('no-sidebar');
  localStorage.setItem('mdview.sidebar', document.body.classList.contains('no-sidebar') ? 'off' : 'on');
};
$('btn-sidebar').onclick = toggleSidebar;
if (localStorage.getItem('mdview.sidebar') === 'off') document.body.classList.add('no-sidebar');

// ---------- folder mode ----------
let folder: { root: string; files: string[] } | undefined;

async function openFolder(root: string) {
  try {
    const files = await host.listMarkdown(root);
    folder = { root, files };
    localStorage.setItem('mdview.folder', root);
    els.folderName.textContent = buildTree(root, []).name || root;
    els.folderName.title = `${root} (${files.length} dosya)`;
    els.filesSection.hidden = false;
    document.body.classList.add('has-folder');
    document.body.classList.remove('no-sidebar');
    drawTree();
    if (!tabs.current && files.length) {
      const readme = files.find((f) => /[\\/]readme\.md$/i.test(f) && dirname(f) === root.replace(/[\\/]+$/, ''));
      await openFiles([readme ?? files[0]!]);
    }
  } catch (err) {
    showBanner(`Klasör açılamadı: ${String(err)}`);
  }
}

function closeFolder() {
  folder = undefined;
  localStorage.removeItem('mdview.folder');
  els.filesSection.hidden = true;
  els.tree.replaceChildren();
  document.body.classList.remove('has-folder');
}

function drawTree() {
  if (!folder) return;
  els.tree.replaceChildren(renderTree(buildTree(folder.root, folder.files), tabs.current?.path));
}

function updateTreeSelection() {
  if (!folder) return;
  const active = tabs.current?.path;
  for (const a of els.tree.querySelectorAll<HTMLAnchorElement>('a.file')) {
    const on = !!active && samePath(a.dataset.path!, active);
    a.setAttribute('aria-current', String(on));
    if (on) {
      for (let d = a.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
      a.scrollIntoView({ block: 'nearest' });
    }
  }
}

els.tree.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a.file');
  if (!a) return;
  e.preventDefault();
  void openFiles([a.dataset.path!]);
});
$('folder-refresh').onclick = () => folder && void openFolder(folder.root);
$('folder-close').onclick = closeFolder;
const pickAndOpenFolder = async () => {
  const dir = await host.pickFolder();
  if (dir) await openFolder(dir);
};
$('empty-open-folder').onclick = pickAndOpenFolder;
host.onOpenFolder((dir) => void openFolder(dir));

// ---------- export & print ----------
async function exportHtml() {
  const tab = tabs.current;
  if (!tab || !lastResult) return;
  const title = typeof lastResult.frontmatter?.title === 'string' ? lastResult.frontmatter.title : tab.title.replace(/\.[^.]+$/, '');
  const html = standaloneHtml({
    title,
    body: prepareForExport(els.content),
    css: coreCss,
    theme: (localStorage.getItem('mdview.theme') as 'light' | 'dark' | null) ?? 'auto',
    math: lastResult.hasMath,
  });
  try {
    await host.saveHtml(`${title.replace(/[\\/:*?"<>|]+/g, '_')}.html`, html);
  } catch (err) {
    showBanner(`Dışa aktarılamadı: ${String(err)}`);
  }
}

/** Actions shared by keyboard shortcuts and the macOS menu (ids match menu.rs). */
const actions: Record<string, () => void> = {
  open: () => void pickAndOpen(),
  'open-folder': () => void pickAndOpenFolder(),
  'export-html': () => void exportHtml(),
  print: () => void host.print(),
  'close-tab': () => tabs.current && closeTab(),
  find: openFind,
  reload: () => void renderActive({ keepScroll: true }),
  'toggle-sidebar': toggleSidebar,
  'toggle-theme': () => void toggleTheme(),
  'next-tab': () => (rememberScroll(), tabs.cycle(1), void renderActive()),
  'prev-tab': () => (rememberScroll(), tabs.cycle(-1), void renderActive()),
};
host.onMenu((id) => actions[id]?.());

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.findbar.hidden) return closeFind();
  const mod = e.ctrlKey || e.metaKey;
  if (mod && /^[1-9]$/.test(e.key)) {
    e.preventDefault();
    return switchTo(e.key === '9' ? tabs.items.length - 1 : Number(e.key) - 1);
  }
  const id = shortcutAction(e);
  if (id && actions[id]) {
    e.preventDefault();
    actions[id]();
  }
});

// Drag & drop: highlight while dragging over the window, open on drop.
let dragDepth = 0;
addEventListener('dragenter', () => document.body.classList.toggle('drop-target', ++dragDepth > 0));
addEventListener('dragleave', () => document.body.classList.toggle('drop-target', --dragDepth > 0));
addEventListener('drop', () => ((dragDepth = 0), document.body.classList.remove('drop-target')));
host.onDropFiles(async (paths) => {
  dragDepth = 0;
  document.body.classList.remove('drop-target');
  const { files, dirs } = await host.classifyPaths(paths);
  if (dirs[0]) await openFolder(dirs[0]);
  await openFiles(files);
});

// Files from a second launch (single instance) or macOS "Open With".
host.onOpenFiles((paths) => void openFiles(paths));

// ---------- start ----------
const initial = await host.takePendingFiles();
const initialFolder = (await host.takePendingFolder()) ?? localStorage.getItem('mdview.folder') ?? undefined;
if (initialFolder) await openFolder(initialFolder);
if (initial.length) await openFiles(initial);
else if (!tabs.current) showEmpty();

// Test hooks (used by the e2e screenshot script; harmless in production).
Object.assign(window, { __mdv: { tabs, samePath, ready: true } });
document.body.dataset.ready = 'true';
