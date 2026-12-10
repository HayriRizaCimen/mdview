// Browser entry of the preview page: a minimal "host" like the desktop app will be.
import { buildToc, enhance, rerenderMermaid, setTheme, currentTheme } from '../../src/client.js';
import type { RenderResult } from '../../src/types.js';

declare global {
  interface Window { __MDV__: RenderResult }
}

const result = window.__MDV__;
const content = document.getElementById('content')!;
document.getElementById('toc')!.append(buildToc(result.toc));

const btn = document.getElementById('theme')!;
const label = () => (btn.textContent = currentTheme() === 'dark' ? '☀ Açık tema' : '☾ Koyu tema');
label();
btn.addEventListener('click', async () => {
  setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  label();
  await rerenderMermaid(content);
});

await enhance(content, { labels: { copy: 'Kopyala', copied: 'Kopyalandı' } });
document.body.dataset.ready = 'true';
