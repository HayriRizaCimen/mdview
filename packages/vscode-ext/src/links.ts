/**
 * What a click on a rendered link does. Pure (no `vscode` import) so it is unit-testable.
 * `href` was resolved against the document URI by `render({ baseUri })`.
 */
export type LinkAction =
  | { kind: 'markdown'; uri: string; id?: string }
  | { kind: 'open'; uri: string }
  | { kind: 'external'; url: string }
  | { kind: 'ignore' };

const MD_EXT_RE = /\.(md|markdown|mdown|mkdn?|mdx)$/i;
const EXTERNAL = new Set(['http:', 'https:', 'mailto:']);

export function classifyLink(href: string, documentUri: string): LinkAction {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { kind: 'ignore' };
  }
  if (EXTERNAL.has(url.protocol)) return { kind: 'external', url: url.href };

  const doc = new URL(documentUri);
  // Only follow links that stay on the document's own scheme/host (file:, vscode-remote:, …).
  // Anything else (command:, vscode:, javascript: …) is ignored.
  if (url.protocol !== doc.protocol || url.host !== doc.host) return { kind: 'ignore' };

  const id = url.hash ? decodeURIComponent(url.hash.slice(1)) : undefined;
  url.hash = '';
  if (MD_EXT_RE.test(decodeURIComponent(url.pathname))) {
    return id ? { kind: 'markdown', uri: url.href, id } : { kind: 'markdown', uri: url.href };
  }
  // Opened inside the editor (text, image, hex …): never executed.
  return { kind: 'open', uri: url.href };
}
