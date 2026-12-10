// Classic content script (MV3 content scripts can't be modules): small and
// cheap on every matched page. The viewer is imported only for markdown pages.
import { shouldRender } from './detect.js';

/**
 * Strict pages (raw.githubusercontent.com: `default-src 'none'`) block the
 * document's images. If that happens, show the same document in the
 * extension's own viewer page, whose CSP allows images.
 */
function fallBackOnBlockedImages() {
  document.addEventListener('securitypolicyviolation', (e) => {
    if (e.effectiveDirective !== 'img-src' && e.effectiveDirective !== 'default-src') return;
    const viewer = new URL(chrome.runtime.getURL('viewer.html'));
    viewer.searchParams.set('url', location.href);
    location.replace(viewer.href);
  }, { once: true });
}

async function main() {
  if (!shouldRender(location.href, document.contentType)) return;
  const pre = document.querySelector<HTMLPreElement>('body > pre');
  if (!pre) return;
  fallBackOnBlockedImages();
  // CSS is inserted by the service worker: unlike a <link>, it is not blocked
  // by strict page CSPs.
  await chrome.runtime.sendMessage({ type: 'mdview:inject-css' });
  const viewer: typeof import('./viewer/main.js') = await import(chrome.runtime.getURL('viewer/main.js'));
  await viewer.mount(pre);
}

main().catch((err) => console.error('[mdview]', err));
