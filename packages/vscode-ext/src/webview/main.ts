import { render } from '@mdview/core';
import { buildFrontmatterTable, buildToc, enhance, prepareForExport, rerenderMermaid, setTheme } from '@mdview/core/client';
import '@mdview/core/styles.css';
import 'katex/dist/katex.min.css';
import './webview.css';
import type { HostMessage, ViewConfig, WebviewMessage } from '../protocol.js';

interface VsCodeApi {
  postMessage(msg: WebviewMessage): void;
  getState(): unknown;
  setState(state: unknown): void;
}
declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();
const content = document.getElementById('content')!;
const toc = document.getElementById('toc')!;
const sidebar = document.getElementById('sidebar')!;

let config: ViewConfig = JSON.parse(document.body.dataset.config ?? '{}');
let lastVersion = -1;
let renderSeq = 0;
let firstRender = true;
let hasToc = false;
let lastTitle = 'mdview';
let lastHasMath = false;

// ---------- theme ----------
/** VS Code marks the body with vscode-light / vscode-dark / vscode-high-contrast(-light). */
function vscodeIsDark(): boolean {
  const c = document.body.classList;
  return c.contains('vscode-dark') || (c.contains('vscode-high-contrast') && !c.contains('vscode-high-contrast-light'));
}

function applyConfig() {
  const dark = config.theme === 'vscode' ? vscodeIsDark() : config.theme === 'dark';
  setTheme(dark ? 'dark' : 'light');
  document.body.classList.toggle('follow-vscode', config.theme === 'vscode');
  document.documentElement.style.setProperty('--mdv-width', `${config.maxWidth}px`);
  sidebar.hidden = !(config.showToc && hasToc);
}

let lastDark: boolean | undefined;
new MutationObserver(() => {
  applyConfig();
  const dark = document.documentElement.dataset.theme === 'dark';
  if (dark !== lastDark) {
    lastDark = dark;
    void rerenderMermaid(content);
  }
}).observe(document.body, { attributes: true, attributeFilter: ['class'] });

// ---------- rendering ----------
async function update(msg: Extract<HostMessage, { type: 'update' }>) {
  if (msg.version === lastVersion && !firstRender) return;
  const seq = ++renderSeq;
  const result = await render(msg.text, {
    baseUri: msg.documentUri,
    resolveUrl: (url, kind) => (kind === 'image' ? new URL(url, msg.resourceBase).href : undefined),
  });
  if (seq !== renderSeq) return; // a newer update arrived while rendering

  const scrollY = firstRender ? ((vscode.getState() as { scrollY?: number } | undefined)?.scrollY ?? 0) : window.scrollY;
  content.innerHTML = result.html;
  if (result.frontmatter && Object.keys(result.frontmatter).length) {
    content.prepend(buildFrontmatterTable(result.frontmatter));
  }
  hasToc = result.toc.length > 1;
  lastHasMath = result.hasMath;
  lastTitle =
    (typeof result.frontmatter?.title === 'string' && result.frontmatter.title) ||
    result.toc[0]?.title ||
    decodeURIComponent(msg.documentUri.split('/').pop() ?? 'mdview').replace(/\.[^.]+$/, '');
  toc.replaceChildren(buildToc(result.toc));
  applyConfig();
  lastVersion = msg.version;
  window.scrollTo(0, scrollY);
  await enhance(content, { labels: { copy: 'Kopyala', copied: 'Kopyalandı' } });
  if (seq === renderSeq) window.scrollTo(0, scrollY); // Mermaid changed heights
  firstRender = false;
  document.body.dataset.rendered = String(msg.version);
}

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ block: 'start' });
}

window.addEventListener('message', (e: MessageEvent<HostMessage>) => {
  const msg = e.data;
  if (msg.type === 'update') void update(msg);
  else if (msg.type === 'config') {
    config = msg.config;
    applyConfig();
  } else if (msg.type === 'scrollTo') scrollToId(msg.id);
  else if (msg.type === 'requestExport') {
    vscode.postMessage({
      type: 'export',
      title: lastTitle,
      body: prepareForExport(content),
      hasMath: lastHasMath,
      // In "follow VS Code" mode export the effective light/dark choice.
      theme: (document.documentElement.dataset.theme as 'light' | 'dark' | undefined) ?? 'auto',
    });
  }
});

// ---------- links ----------
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest('a');
  if (!a) return;
  const href = a.getAttribute('href');
  if (!href) return;
  e.preventDefault();
  if (href.startsWith('#')) {
    scrollToId(decodeURIComponent(href.slice(1)));
    return;
  }
  vscode.postMessage({ type: 'link', href });
});

// Double-click on empty space (margins, not text) → source. Double-clicking
// text keeps its normal meaning: select a word.
document.addEventListener('dblclick', (e) => {
  const t = e.target as Element;
  const empty = t === document.body || t === content || t.matches('main, .layout');
  if (!empty) return;
  window.getSelection()?.removeAllRanges(); // Chromium selects the nearest word
  vscode.postMessage({ type: 'openSource' });
});

// Remember scroll position (also survives VS Code restarts).
let scrollTimer: ReturnType<typeof setTimeout> | undefined;
window.addEventListener('scroll', () => {
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => vscode.setState({ scrollY: window.scrollY }), 100);
  highlightToc();
});

function highlightToc() {
  let current: string | undefined;
  for (const h of content.querySelectorAll<HTMLElement>('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]')) {
    if (h.getBoundingClientRect().top <= 24) current = h.id;
    else break;
  }
  for (const a of toc.querySelectorAll('a')) {
    a.setAttribute('aria-current', String(decodeURIComponent(a.hash.slice(1)) === current));
  }
}

applyConfig();
lastDark = document.documentElement.dataset.theme === 'dark';
vscode.postMessage({ type: 'ready' });
