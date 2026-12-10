import { randomBytes } from 'node:crypto';
import type { ViewConfig } from './protocol.js';

export interface HtmlParts {
  /** `webview.cspSource` */
  cspSource: string;
  /** Webview URIs of the bundled assets. */
  scriptUri: string;
  styleUri: string;
  nonce: string;
  config: ViewConfig;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Webview HTML. Strict CSP: scripts only from the extension's own bundle
 * (the entry needs the nonce; lazy chunks like Shiki/Mermaid come from cspSource).
 * Inline styles are allowed because Mermaid and Shiki emit them.
 */
export function buildHtml(p: HtmlParts): string {
  const csp = [
    `default-src 'none'`,
    `script-src 'nonce-${p.nonce}' ${p.cspSource}`,
    `style-src ${p.cspSource} 'unsafe-inline'`,
    `img-src ${p.cspSource} https: data: blob:`,
    `font-src ${p.cspSource} data:`,
  ].join('; ');
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${esc(p.styleUri)}">
</head>
<body data-config="${esc(JSON.stringify(p.config))}">
<div class="layout">
  <aside class="sidebar" id="sidebar" hidden><div class="sidebar-title">İçindekiler</div><div id="toc"></div></aside>
  <main><article class="markdown-body" id="content"><p class="loading">Yükleniyor…</p></article></main>
</div>
<script type="module" nonce="${p.nonce}" src="${esc(p.scriptUri)}"></script>
</body>
</html>`;
}

export function createNonce(): string {
  return randomBytes(18).toString('base64url');
}
