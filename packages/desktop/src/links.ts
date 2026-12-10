import { fromFileUrl, isMarkdownPath, isWindowsPath } from './paths.js';

export type LinkAction =
  | { kind: 'anchor'; id: string }
  | { kind: 'markdown'; path: string; id?: string }
  | { kind: 'local'; path: string }
  | { kind: 'external'; url: string }
  | { kind: 'ignore' };

/**
 * Decides what a click on a rendered link should do. `href` is the attribute
 * value as rendered (relative links were already resolved against the
 * document's file:// URL by `render({ baseUri })`).
 *
 * - `#x`                 → scroll inside the document
 * - `file:///…/b.md#x`   → open in a new tab (scroll to `x`)
 * - `file:///…/a.pdf`    → reveal in Explorer/Finder (never executed)
 * - `http(s):`, `mailto:` → system browser / mail client
 */
export function classifyLink(href: string | null, currentPath: string): LinkAction {
  if (!href) return { kind: 'ignore' };
  if (href.startsWith('#')) {
    return href.length > 1 ? { kind: 'anchor', id: decodeURIComponent(href.slice(1)) } : { kind: 'ignore' };
  }
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { kind: 'ignore' };
  }
  if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:') {
    return { kind: 'external', url: url.href };
  }
  if (url.protocol === 'file:') {
    const id = url.hash ? decodeURIComponent(url.hash.slice(1)) : undefined;
    url.hash = '';
    const path = fromFileUrl(url.href, isWindowsPath(currentPath));
    if (path === currentPath) return id ? { kind: 'anchor', id } : { kind: 'ignore' };
    if (isMarkdownPath(path)) return id ? { kind: 'markdown', path, id } : { kind: 'markdown', path };
    return { kind: 'local', path };
  }
  return { kind: 'ignore' };
}
