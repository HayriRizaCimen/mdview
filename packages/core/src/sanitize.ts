import DOMPurify from 'isomorphic-dompurify';

export type UrlRewriter = (url: string, kind: 'image' | 'link') => string;

const URL_ATTRS: Array<[selector: string, attr: string, kind: 'image' | 'link']> = [
  ['img', 'src', 'image'],
  ['source', 'src', 'image'],
  ['video', 'src', 'image'],
  ['video', 'poster', 'image'],
  ['audio', 'src', 'image'],
  ['a', 'href', 'link'],
];

/**
 * Sanitizes rendered HTML (raw HTML inside markdown is untrusted) and rewrites
 * relative URLs — for both markdown links/images and inline `<img>`/`<a>` tags.
 */
export function sanitize(html: string, rewrite?: UrlRewriter): string {
  if (rewrite) {
    DOMPurify.addHook('afterSanitizeAttributes', (node) => {
      const el = node as Element;
      const tag = el.nodeName?.toLowerCase();
      for (const [sel, attr, kind] of URL_ATTRS) {
        if (tag !== sel) continue;
        const v = el.getAttribute(attr);
        if (v) el.setAttribute(attr, rewrite(v, kind));
      }
    });
  }
  try {
    return DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true, svg: true, mathMl: true },
      // KaTeX MathML + Shiki/Mermaid/alert markup
      ADD_TAGS: ['semantics', 'annotation'],
      ADD_ATTR: ['encoding', 'aria-hidden', 'tabindex'],
      // Never allow these, even inside SVG/MathML
      FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'base', 'meta', 'link'],
      FORBID_ATTR: ['srcdoc', 'formaction'],
    });
  } finally {
    if (rewrite) DOMPurify.removeHook('afterSanitizeAttributes');
  }
}
