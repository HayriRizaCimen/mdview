/** Decides whether a page is a raw markdown file we should render. Pure, unit-tested. */

const MD_PATH_RE = /\.(md|markdown|mdown|mkdn?|mdx)$/i;
const MARKDOWN_TYPES = new Set(['text/markdown', 'text/x-markdown']);
const PLAIN_TYPES = new Set(['text/plain', ...MARKDOWN_TYPES]);

export function hasMarkdownPath(url: string): boolean {
  try {
    return MD_PATH_RE.test(decodeURIComponent(new URL(url).pathname));
  } catch {
    return false;
  }
}

/**
 * Only plain-text documents are touched: a GitHub "blob" page for README.md is
 * HTML and must be left alone, even though its URL ends in .md.
 */
export function shouldRender(url: string, contentType: string): boolean {
  if (!PLAIN_TYPES.has(contentType)) return false;
  return MARKDOWN_TYPES.has(contentType) || hasMarkdownPath(url);
}
