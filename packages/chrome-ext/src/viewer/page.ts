// Extension page viewer: chrome-extension://<id>/viewer.html?url=<markdown URL>.
// Used when a site's CSP blocks the document's images (see content.ts).
import { mount } from './main.js';

const url = new URLSearchParams(location.search).get('url');
const status = document.getElementById('status')!;

async function main() {
  if (!url || !/^https?:/.test(url)) throw new Error('Geçersiz adres');
  const res = await fetch(url, { credentials: 'omit' }); // host permission → no CORS issue
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  const pre = document.createElement('pre');
  pre.textContent = await res.text();
  document.body.append(pre);
  status.remove();
  // Relative links/images keep pointing at the original site.
  const base = document.createElement('base');
  base.href = url;
  document.head.append(base);
  await mount(pre, { baseUri: url });
}

main().catch((err) => {
  status.textContent = `mdview: ${url ?? ''} açılamadı (${String(err)})`;
});
