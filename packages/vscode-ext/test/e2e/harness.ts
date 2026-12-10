/**
 * Builds test/e2e/out/index.html: the real webview HTML (buildHtml + strict CSP)
 * plus a fake `acquireVsCodeApi`, so dist/webview can be driven by Playwright
 * like VS Code would. Usage: tsx test/e2e/harness.ts http://localhost:PORT
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildHtml } from '../../src/html.js';

const origin = process.argv[2] ?? 'http://localhost:4319';
const nonce = 'testnonce1234567890abcdef';
let html = buildHtml({
  cspSource: origin,
  scriptUri: `${origin}/dist/webview/main.js`,
  styleUri: `${origin}/dist/webview/main.css`,
  nonce,
  config: { theme: 'vscode', maxWidth: 920, showToc: true },
});

// What VS Code injects into every webview: theme class + CSS variables + the API.
const fakeApi = `<script nonce="${nonce}">
  window.__sent = [];
  window.__state = undefined;
  window.acquireVsCodeApi = () => ({
    postMessage: (m) => window.__sent.push(m),
    getState: () => window.__state,
    setState: (s) => { window.__state = s; },
  });
  window.__host = (m) => window.postMessage(m, '*');
</script>`;
html = html
  .replace('<html lang="tr">', '<html lang="tr" style="--vscode-editor-background:#1f1f1f;--vscode-editor-foreground:#cccccc;--vscode-textLink-foreground:#4daafc">')
  .replace('<body ', '<body class="vscode-dark" ')
  .replace('<script type="module"', `${fakeApi}\n<script type="module"`);

mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
writeFileSync(new URL('./out/index.html', import.meta.url), html);
