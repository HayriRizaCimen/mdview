import MarkdownItCtor, { type MarkdownIt, type Token } from 'markdown-it';
import anchor from 'markdown-it-anchor';
import footnote from 'markdown-it-footnote';
import taskLists from 'markdown-it-task-lists';
import alerts from 'markdown-it-github-alerts';
import type { HighlighterCore } from '@shikijs/core';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PluginWithOptions = (md: MarkdownIt, options?: any) => void;

import { extractFrontmatter } from './frontmatter.js';
import { highlightCode, loadHighlighter } from './highlight.js';
import { sanitize } from './sanitize.js';
import { slugify } from './slug.js';
import { createUrlRewriter } from './url.js';
import type { RenderOptions, RenderResult, TocEntry } from './types.js';

const MERMAID_FENCE_RE = /^[ \t]*(```|~~~)[ \t]*mermaid\b/im;
const CODE_FENCE_RE = /^[ \t]*(```|~~~)[ \t]*[\w#+-]+/m;
// Rough check: false positives only cost a KaTeX load.
const MATH_RE = /\$\$[\s\S]+?\$\$|(?:^|[^\\$\w])\$[^\s$](?:[^$\n]*[^\s$])?\$(?!\w)/m;

let katexPluginPromise: Promise<PluginWithOptions> | undefined;
function loadKatexPlugin(): Promise<PluginWithOptions> {
  katexPluginPromise ??= import('@vscode/markdown-it-katex').then((m) => {
    // CJS module: default may be wrapped once more depending on the bundler.
    const mod = m as unknown as { default: PluginWithOptions | { default: PluginWithOptions } };
    return typeof mod.default === 'function' ? mod.default : mod.default.default;
  });
  return katexPluginPromise;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

interface Features {
  highlighter?: HighlighterCore;
  katex?: PluginWithOptions;
}

interface Instance {
  md: MarkdownIt;
  /** Filled by markdown-it-anchor during the (synchronous) render call. */
  toc: TocEntry[];
}

const instances = new Map<string, Instance>();

function getInstance(features: Features): Instance {
  const key = `${features.highlighter ? 'h' : ''}${features.katex ? 'k' : ''}`;
  let inst = instances.get(key);
  if (!inst) {
    inst = { md: undefined as unknown as MarkdownIt, toc: [] };
    inst.md = createMarkdownIt(features, inst);
    instances.set(key, inst);
  }
  return inst;
}

function createMarkdownIt(features: Features, sink: { toc: TocEntry[] }): MarkdownIt {
  const md: MarkdownIt = new MarkdownItCtor({
    html: true, // raw HTML is allowed, then sanitized by DOMPurify
    linkify: true,
    typographer: false,
    highlight(code: string, lang: string) {
      const id = (lang || '').trim().split(/\s+/)[0] ?? '';
      if (id === 'mermaid') {
        return `<pre class="mermaid">${escapeHtml(code)}</pre>`;
      }
      if (features.highlighter && id) {
        const html = highlightCode(features.highlighter, code, id);
        if (html) return html;
      }
      const cls = id ? ` class="language-${escapeHtml(id)}"` : '';
      return `<pre><code${cls}>${escapeHtml(code)}</code></pre>`;
    },
  });

  md.use(anchor, {
    slugify,
    level: [1, 2, 3, 4, 5, 6],
    tabIndex: false,
    permalink: anchor.permalink.linkInsideHeader({
      symbol: '#',
      placement: 'before',
      class: 'header-anchor',
      ariaHidden: true,
    }),
    callback(token: Token, { slug, title }: { slug: string; title: string }) {
      sink.toc.push({ level: Number(token.tag.slice(1)), title, slug });
    },
  });
  md.use(footnote);
  md.use(taskLists, { enabled: false, label: true });
  md.use(alerts);
  if (features.katex) {
    md.use(features.katex, { throwOnError: false, enableFencedBlocks: true });
  }

  // GitHub-like defaults for tables: wrap them so wide tables scroll horizontally.
  md.renderer.rules.table_open = () => '<div class="table-wrapper"><table>\n';
  md.renderer.rules.table_close = () => '</table></div>\n';

  return md;
}

/**
 * Renders markdown to sanitized HTML.
 *
 * Shiki and KaTeX are imported lazily on first need and cached afterwards,
 * so documents without code/math never pay for them.
 */
export async function render(markdown: string, options: RenderOptions = {}): Promise<RenderResult> {
  const { highlight = true, math = true } = options;
  const { body, frontmatter } = extractFrontmatter(markdown);

  const hasMermaid = MERMAID_FENCE_RE.test(body);
  const hasMath = math && MATH_RE.test(body);
  const needsHighlighter = highlight && CODE_FENCE_RE.test(body);

  const [highlighter, katex] = await Promise.all([
    needsHighlighter ? loadHighlighter() : undefined,
    hasMath ? loadKatexPlugin() : undefined,
  ]);

  const inst = getInstance({ highlighter, katex });
  inst.toc = [];
  const raw = inst.md.render(body);
  const toc = inst.toc;
  const html = sanitize(raw, createUrlRewriter(options));

  return { html, toc, frontmatter, hasMermaid, hasMath };
}
