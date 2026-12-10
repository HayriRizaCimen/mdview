/**
 * Loaded (dynamic import from the content script) only on markdown pages.
 * Replaces the browser's plain-text view with the rendered document; the
 * original <pre> is kept for the "Raw" toggle.
 */
import { render, standaloneHtml } from '@mdview/core';
import {
  buildFrontmatterTable,
  buildToc,
  currentTheme,
  enhance,
  prepareForExport,
  rerenderMermaid,
  setTheme,
} from '@mdview/core/client';
import '@mdview/core/styles.css';
import 'katex/dist/katex.min.css';
import './viewer.css';
import { loadSettings, normalize, type Settings } from '../settings.js';

const KATEX_VERSION = '0.16';

const ICONS = {
  toc: 'M2 3.5h12M2 8h12M2 12.5h12',
  raw: 'M5.5 4 1.5 8l4 4M10.5 4l4 4-4 4',
  theme: '',
  download: 'M8 2v8.5M4.5 7 8 10.5 11.5 7M2.5 13.5h11',
  print: 'M4 6V2.5h8V6M4 11.5H2.5v-5h11v5H12M4.5 9.5h7v4h-7z',
};

function icon(d: string, extra = ''): string {
  return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">${d ? `<path d="${d}"/>` : ''}${extra}</svg>`;
}

function button(id: string, title: string, svg: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.id = id;
  b.className = 'mdv-btn';
  b.title = title;
  b.setAttribute('aria-label', title);
  b.innerHTML = svg; // static, trusted markup
  return b;
}

export interface MountOptions {
  /** URL of the markdown document (default: the page itself). */
  baseUri?: string;
}

export async function mount(pre: HTMLPreElement, opts: MountOptions = {}): Promise<void> {
  const source = pre.textContent ?? '';
  const baseUri = opts.baseUri ?? location.href;
  let settings: Settings = await loadSettings();

  // ---------- DOM ----------
  const root = document.createElement('div');
  root.id = 'mdview-root';
  const toolbar = document.createElement('div');
  toolbar.className = 'mdv-toolbar';
  const btnToc = button('mdv-toc-btn', 'İçindekiler', icon(ICONS.toc));
  const btnRaw = button('mdv-raw-btn', 'Ham metni göster', icon(ICONS.raw));
  const btnTheme = button(
    'mdv-theme-btn',
    'Tema: otomatik / açık / koyu',
    icon('', '<circle cx="8" cy="8" r="5.75"/><path class="fill" d="M8 2.25a5.75 5.75 0 0 1 0 11.5z"/>'),
  );
  const btnExport = button('mdv-export-btn', 'HTML olarak indir', icon(ICONS.download));
  const btnPrint = button('mdv-print-btn', 'Yazdır / PDF', icon(ICONS.print));
  toolbar.append(btnToc, btnRaw, btnTheme, btnExport, btnPrint);

  const layout = document.createElement('div');
  layout.className = 'mdv-layout';
  const aside = document.createElement('aside');
  aside.className = 'mdv-sidebar';
  const article = document.createElement('article');
  article.className = 'markdown-body';
  const main = document.createElement('main');
  main.append(article);
  layout.append(aside, main);
  root.append(toolbar, layout);

  // ---------- render ----------
  const result = await render(source, { baseUri });
  article.innerHTML = result.html;
  if (result.frontmatter && Object.keys(result.frontmatter).length) {
    article.prepend(buildFrontmatterTable(result.frontmatter));
  }
  const title =
    (typeof result.frontmatter?.title === 'string' && result.frontmatter.title) ||
    result.toc[0]?.title ||
    decodeURIComponent(new URL(baseUri).pathname.split('/').pop() || 'mdview');
  if (result.toc.length) {
    const h = document.createElement('div');
    h.className = 'mdv-sidebar-title';
    h.textContent = 'İçindekiler';
    aside.append(h, buildToc(result.toc));
  }

  pre.hidden = true;
  document.body.append(root);
  document.body.classList.add('mdview');
  document.title = title;

  // ---------- settings ----------
  const apply = () => {
    setTheme(settings.theme);
    document.documentElement.style.setProperty('--mdv-width', `${settings.maxWidth}px`);
    root.classList.toggle('no-toc', !settings.showToc || result.toc.length < 2);
    btnToc.setAttribute('aria-pressed', String(settings.showToc));
  };
  apply();
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'sync') return;
    const before = currentTheme();
    settings = normalize({ ...settings, ...Object.fromEntries(Object.entries(changes).map(([k, c]) => [k, c.newValue])) });
    apply();
    if (currentTheme() !== before) await rerenderMermaid(article);
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => void rerenderMermaid(article));

  // ---------- toolbar ----------
  btnToc.onclick = () => void chrome.storage.sync.set({ showToc: !settings.showToc });
  btnTheme.onclick = () => {
    const order: Settings['theme'][] = ['auto', 'light', 'dark'];
    void chrome.storage.sync.set({ theme: order[(order.indexOf(settings.theme) + 1) % order.length] });
  };
  btnRaw.onclick = () => {
    const showRaw = !pre.hidden;
    pre.hidden = showRaw;
    layout.hidden = !showRaw;
    btnRaw.setAttribute('aria-pressed', String(!showRaw));
    btnRaw.title = showRaw ? 'Ham metni göster' : 'Görünüme dön';
  };
  btnPrint.onclick = () => print();
  btnExport.onclick = async () => {
    const css = await (await fetch(chrome.runtime.getURL('viewer/main.css'))).text();
    const html = standaloneHtml({
      title,
      body: prepareForExport(article),
      css,
      theme: settings.theme,
      math: result.hasMath,
      katexVersion: KATEX_VERSION,
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.download = `${title.replace(/[\\/:*?"<>|]+/g, '_')}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };

  // In-page anchors: keep the URL hash in sync without a reload.
  root.addEventListener('click', (e) => {
    const a = (e.target as Element).closest('a');
    const href = a?.getAttribute('href');
    if (!href?.startsWith('#')) return;
    e.preventDefault();
    const id = decodeURIComponent(href.slice(1));
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
    history.replaceState(null, '', `#${encodeURIComponent(id)}`);
  });

  await enhance(article, { labels: { copy: 'Kopyala', copied: 'Kopyalandı' } });
  if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  document.body.dataset.mdview = 'ready';
}
