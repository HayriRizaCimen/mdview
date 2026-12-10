/**
 * Browser-side viewer behaviour, shared by desktop / VS Code / Chrome hosts.
 * Runs on the HTML produced by `render()`; no Node APIs.
 */
import type { TocEntry } from './types.js';

type MermaidApi = {
  initialize(config: Record<string, unknown>): void;
  run(opts: { nodes: ArrayLike<HTMLElement> }): Promise<void>;
};

export interface EnhanceOptions {
  /** Add "Copy" buttons to code blocks. Default: true. */
  copyButtons?: boolean;
  /**
   * How to load Mermaid. Default: `import('mermaid')` (bundled by the host).
   * Only called when the document has mermaid blocks.
   */
  loadMermaid?: () => Promise<{ default: MermaidApi } | MermaidApi>;
  /** Labels, for localisation. */
  labels?: { copy?: string; copied?: string };
}

export type Theme = 'light' | 'dark';

/** Current effective theme: explicit `data-theme` on <html>, else the OS setting. */
export function currentTheme(doc: Document = document): Theme {
  const explicit = doc.documentElement.dataset.theme;
  if (explicit === 'light' || explicit === 'dark') return explicit;
  return doc.defaultView?.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Force a theme, or pass `'auto'` to follow the OS. */
export function setTheme(theme: Theme | 'auto', doc: Document = document): void {
  if (theme === 'auto') delete doc.documentElement.dataset.theme;
  else doc.documentElement.dataset.theme = theme;
}

/** Builds a nested TOC list (`<nav class="mdv-toc">`) from `RenderResult.toc`. */
export function buildToc(toc: TocEntry[], doc: Document = document): HTMLElement {
  const nav = doc.createElement('nav');
  nav.className = 'mdv-toc';
  const minLevel = Math.min(...toc.map((t) => t.level), 6);
  const root = doc.createElement('ul');
  nav.append(root);
  const stack: Array<{ level: number; list: HTMLUListElement }> = [{ level: minLevel, list: root }];

  for (const entry of toc) {
    while (stack.length > 1 && entry.level < stack[stack.length - 1]!.level) stack.pop();
    let top = stack[stack.length - 1]!;
    if (entry.level > top.level) {
      const parentLi = top.list.lastElementChild ?? top.list.appendChild(doc.createElement('li'));
      const sub = doc.createElement('ul');
      parentLi.append(sub);
      top = { level: entry.level, list: sub };
      stack.push(top);
    }
    const li = doc.createElement('li');
    const a = doc.createElement('a');
    a.href = `#${encodeURIComponent(entry.slug)}`;
    a.textContent = entry.title;
    a.dataset.level = String(entry.level);
    li.append(a);
    top.list.append(li);
  }
  return nav;
}

function formatValue(v: unknown): string {
  if (Array.isArray(v)) return v.map(formatValue).join(', ');
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (v && typeof v === 'object') return JSON.stringify(v);
  return String(v ?? '');
}

/** Renders `RenderResult.frontmatter` as a small key/value table (text only, no HTML). */
export function buildFrontmatterTable(fm: Record<string, unknown>, doc: Document = document): HTMLElement {
  const wrap = doc.createElement('div');
  wrap.className = 'table-wrapper mdv-frontmatter';
  const table = doc.createElement('table');
  const tbody = doc.createElement('tbody');
  for (const [k, v] of Object.entries(fm)) {
    const tr = doc.createElement('tr');
    const th = doc.createElement('th');
    th.scope = 'row';
    th.textContent = k;
    const td = doc.createElement('td');
    td.textContent = formatValue(v);
    tr.append(th, td);
    tbody.append(tr);
  }
  table.append(tbody);
  wrap.append(table);
  return wrap;
}

function addCopyButtons(root: ParentNode, labels: Required<NonNullable<EnhanceOptions['labels']>>) {
  for (const pre of root.querySelectorAll<HTMLPreElement>('pre:not(.mermaid)')) {
    if (pre.parentElement?.classList.contains('mdv-code')) continue;
    const wrap = pre.ownerDocument.createElement('div');
    wrap.className = 'mdv-code';
    pre.replaceWith(wrap);
    wrap.append(pre);

    const btn = pre.ownerDocument.createElement('button');
    btn.type = 'button';
    btn.className = 'mdv-copy';
    btn.textContent = labels.copy;
    btn.addEventListener('click', async () => {
      const text = pre.querySelector('code')?.textContent ?? pre.textContent ?? '';
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = labels.copied;
        btn.dataset.state = 'copied';
        setTimeout(() => {
          btn.textContent = labels.copy;
          delete btn.dataset.state;
        }, 1500);
      } catch {
        /* clipboard unavailable (e.g. insecure context) */
      }
    });
    wrap.append(btn);
  }
}

let mermaidPromise: Promise<MermaidApi> | undefined;

async function renderMermaid(root: ParentNode, load: NonNullable<EnhanceOptions['loadMermaid']>) {
  const nodes = [...root.querySelectorAll<HTMLElement>('pre.mermaid:not([data-processed])')];
  if (nodes.length === 0) return;
  // Keep the source so the diagram can be re-rendered on theme change.
  for (const n of nodes) n.dataset.source ??= n.textContent ?? '';
  mermaidPromise ??= load().then((m) => ('default' in m ? m.default : m));
  const mermaid = await mermaidPromise;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: currentTheme(root instanceof Document ? root : (root as Element).ownerDocument) === 'dark' ? 'dark' : 'default',
  });
  await mermaid.run({ nodes });
}

/**
 * HTML of a rendered document, ready for `standaloneHtml`: viewer-only UI
 * (copy buttons, find highlights) is removed; Mermaid SVGs are kept as rendered.
 */
export function prepareForExport(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.mdv-copy').forEach((b) => b.remove());
  clone.querySelectorAll('mark.mdv-find').forEach((m) => m.replaceWith(...m.childNodes));
  clone.querySelectorAll('pre.mermaid').forEach((p) => p.removeAttribute('data-source'));
  return clone.innerHTML;
}

/**
 * Enhances rendered markdown inside `root`: copy buttons, Mermaid diagrams.
 * Safe to call again after replacing `root.innerHTML` (live reload).
 */
export async function enhance(root: HTMLElement, options: EnhanceOptions = {}): Promise<void> {
  const labels = { copy: 'Copy', copied: 'Copied!', ...options.labels };
  if (options.copyButtons !== false) addCopyButtons(root, labels);
  await renderMermaid(root, options.loadMermaid ?? (() => import('mermaid') as never));
}

/** Re-renders Mermaid diagrams after a theme change. */
export async function rerenderMermaid(root: HTMLElement, options: EnhanceOptions = {}): Promise<void> {
  for (const n of root.querySelectorAll<HTMLElement>('pre.mermaid[data-processed]')) {
    n.removeAttribute('data-processed');
    n.textContent = n.dataset.source ?? '';
  }
  await renderMermaid(root, options.loadMermaid ?? (() => import('mermaid') as never));
}
