import type { RenderOptions } from './types.js';

/** Absolute URL, protocol-relative URL, in-page anchor or data/blob URI. */
const ABSOLUTE_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

export function isRelative(url: string): boolean {
  return url.length > 0 && !ABSOLUTE_RE.test(url);
}

export function createUrlRewriter(opts: RenderOptions) {
  const { baseUri, resolveUrl } = opts;
  if (!baseUri && !resolveUrl) return undefined;
  return (url: string, kind: 'image' | 'link'): string => {
    if (!isRelative(url)) return url;
    const custom = resolveUrl?.(url, kind);
    if (custom !== undefined) return custom;
    if (!baseUri) return url;
    try {
      return new URL(url, baseUri).href;
    } catch {
      return url;
    }
  };
}
