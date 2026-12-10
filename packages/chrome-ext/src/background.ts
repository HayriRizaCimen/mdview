import { absolutizeCssUrls } from './css-urls.js';

let cssPromise: Promise<string> | undefined;

/**
 * The viewer CSS with url(assets/…) made absolute. Injected CSS resolves
 * relative URLs against the *page*, not the extension, so KaTeX fonts would
 * otherwise 404 on file:// pages and be CSP-blocked on raw.githubusercontent.com.
 */
function viewerCss(): Promise<string> {
  cssPromise ??= fetch(chrome.runtime.getURL('viewer/main.css'))
    .then((r) => r.text())
    .then((css) => absolutizeCssUrls(css, chrome.runtime.getURL('viewer/')));
  return cssPromise;
}

chrome.runtime.onMessage.addListener((msg: { type?: string }, sender, sendResponse) => {
  if (msg?.type !== 'mdview:inject-css' || !sender.tab?.id) return false;
  viewerCss()
    .then((css) => chrome.scripting.insertCSS({ target: { tabId: sender.tab!.id!, frameIds: [sender.frameId ?? 0] }, css }))
    .then(() => sendResponse({ ok: true }))
    .catch((err: unknown) => sendResponse({ ok: false, error: String(err) }));
  return true; // async response
});
