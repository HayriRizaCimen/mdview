/** Rewrites relative url(...) references in CSS to absolute ones under `base`. */
export function absolutizeCssUrls(css: string, base: string): string {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, quote: string, url: string) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url)) return whole; // already absolute, data: or fragment
    return `url(${quote}${new URL(url, base).href}${quote})`;
  });
}
