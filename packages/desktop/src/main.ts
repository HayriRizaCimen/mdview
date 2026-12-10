import { render, type RenderResult } from '@mdview/core';
import { buildToc, currentTheme, enhance, rerenderMermaid, setTheme } from '@mdview/core/client';
import '@mdview/core/styles.css';
import 'katex/dist/katex.min.css';
import './app.css';

import { Finder } from './find.js';
import { createHost, type Host } from './host.js';
import { classifyLink } from './links.js';
import { basename, dirname, fromFileUrl, toFileUrl } from './paths.js';
import { Recent } from './recent.js';
import { samePath, Tabs } from './tabs.js';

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
function frontmatterTable(fm: Record<string, unknown>): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'table-wrapper mdv-frontmatter';
  const table = document.createElement('table');
  for (const [k, v] of Object.entries(fm)) {
    const tr = table.insertRow();
    const th = document.createElement('th');
    th.textContent = k;
    const td = tr.insertCell();
    td.textContent = Array.isArray(v) ? v.join(', ') : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'object' && v ? JSON.stringify(v) : String(v);
    tr.prepend(th);
  }
  wrap.append(table);
  return wrap;
}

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
      els.content.prepend(frontmatterTable(result.frontmatter));
    }
    els.toc.replaceChildren(buildToc(result.toc));
    lastResult = result;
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

addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Escape' && !els.findbar.hidden) return closeFind();
  if (e.key === 'F5') return e.preventDefault(), void renderActive({ keepScroll: true });
  if (!mod) return;
  const k = e.key.toLowerCase();
  const handled = (() => {
    if (k === 'o') return void pickAndOpen(), true;
    if (k === 'f') return openFind(), true;
    if (k === 'w') return tabs.current && closeTab(), true;
    if (k === 'b') return toggleSidebar(), true;
    if (k === 'r') return void renderActive({ keepScroll: true }), true;
    if (k === 'l' && e.shiftKey) return void toggleTheme(), true;
    if (e.key === 'Tab') return rememberScroll(), tabs.cycle(e.shiftKey ? -1 : 1), void renderActive(), true;
    if (/^[1-9]$/.test(e.key)) return switchTo(e.key === '9' ? tabs.items.length - 1 : Number(e.key) - 1), true;
    return false;
  })();
  if (handled) e.preventDefault();
});

// Drag & drop: highlight while dragging over the window, open on drop.
let dragDepth = 0;
addEventListener('dragenter', () => document.body.classList.toggle('drop-target', ++dragDepth > 0));
addEventListener('dragleave', () => document.body.classList.toggle('drop-target', --dragDepth > 0));
addEventListener('drop', () => ((dragDepth = 0), document.body.classList.remove('drop-target')));
host.onDropFiles((paths) => {
  dragDepth = 0;
  document.body.classList.remove('drop-target');
  void openFiles(paths);
});

// Files from a second launch (single instance) or macOS "Open With".
host.onOpenFiles((paths) => void openFiles(paths));

// ---------- start ----------
const initial = await host.takePendingFiles();
if (initial.length) await openFiles(initial);
else showEmpty();

// Test hooks (used by the e2e screenshot script; harmless in production).
Object.assign(window, { __mdv: { tabs, samePath, ready: true } });
document.body.dataset.ready = 'true';
