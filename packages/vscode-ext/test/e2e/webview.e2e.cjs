// Drives the built webview (dist/webview) in Chromium through the real CSP,
// faking what VS Code provides: acquireVsCodeApi, theme classes and CSS variables.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
// Usage: pnpm test:e2e  (needs Playwright with Chromium installed)
const root = path.resolve(__dirname, '../..'), out = path.join(__dirname, 'out');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.ttf': 'font/ttf', '.woff': 'font/woff' };
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') u = '/test/e2e/out/index.html';
  const p = path.join(root, u);
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); r.end(d); });
}).listen(4319, async () => {
  const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1300, height: 820 } });
  const errs = []; pg.on('pageerror', e => errs.push(String(e))); pg.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await pg.goto('http://localhost:4319/');
  await pg.waitForFunction(() => window.__sent.some(m => m.type === 'ready'));
  ok(true, 'webview sends "ready" under the strict CSP');
  const text = fs.readFileSync(path.join(root, 'test/e2e/fixture/doc.md'), 'utf8');
  const base = 'http://localhost:4319/test/e2e/fixture/doc.md';
  await pg.evaluate(([text, base]) => window.__host({ type: 'update', text, documentUri: 'file:///ws/notes/doc.md', resourceBase: base, version: 1 }), [text, base]);
  await pg.waitForSelector('body[data-rendered="1"]');
  await pg.waitForSelector('pre.mermaid svg');
  ok(await pg.$$eval('pre.shiki', n => n.length) === 2, 'Shiki highlighted 2 blocks (lazy chunk loaded)');
  ok(await pg.$$eval('.katex', n => n.length) >= 2, 'KaTeX rendered');
  ok(await pg.$eval('img[alt="logo"]', i => i.complete && i.naturalWidth > 0), 'relative image loaded via resourceBase');
  ok(await pg.$eval('a[href*="setup.md"]', a => a.getAttribute('href')) === 'file:///ws/notes/docs/setup.md#adimlar', 'links resolve against the document URI');
  ok(await pg.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'follows VS Code dark theme');
  ok(await pg.isVisible('#sidebar'), 'TOC sidebar visible on wide panel');
  await pg.screenshot({ path: `${out}/vscode-dark.png` });

  // link click → message to host; anchor click → local scroll
  await pg.click('a[href*="setup.md"]');
  ok((await pg.evaluate(() => window.__sent.at(-1))).href === 'file:///ws/notes/docs/setup.md#adimlar', 'link click posts {type:"link"}');
  await pg.click('#toc a[href="#form%C3%BCl"]');
  await pg.waitForTimeout(100);
  ok(await pg.evaluate(() => window.scrollY) > 500, 'TOC click scrolls');
  ok(await pg.evaluate(() => window.__sent.at(-1).type) === 'link', 'anchor click is not sent to host');
  await pg.waitForTimeout(200);
  ok((await pg.evaluate(() => window.__state)).scrollY > 500, 'scroll position saved with setState');

  // live update keeps scroll
  const y = await pg.evaluate(() => window.scrollY);
  await pg.evaluate(([text, base]) => window.__host({ type: 'update', text: text.replace('Satır içi', 'Güncellendi: satır içi'), documentUri: 'file:///ws/notes/doc.md', resourceBase: base, version: 2 }), [text, base]);
  await pg.waitForSelector('body[data-rendered="2"]');
  ok(await pg.isVisible('text=Güncellendi'), 'update re-renders');
  ok(Math.abs(await pg.evaluate(() => window.scrollY) - y) < 5, 'update keeps scroll position');

  // host scrollTo
  await pg.evaluate(() => window.__host({ type: 'scrollTo', id: 'tablo' }));
  ok(Math.abs(await pg.$eval('#tablo', h => h.getBoundingClientRect().top - 16)) < 3, 'scrollTo message scrolls to heading');

  // dblclick on prose → openSource
  await pg.dblclick('#tablo + .table-wrapper', { position: { x: 600, y: 5 } }).catch(() => {});
  await pg.evaluate(() => window.getSelection().removeAllRanges());
  await pg.mouse.dblclick(1250, 400);
  ok(await pg.evaluate(() => window.__sent.some(m => m.type === 'openSource')), 'double-click on empty space asks for the source');

  // theme switch in VS Code (body class) and setting override
  await pg.evaluate(() => { const st = document.documentElement.style; st.setProperty('--vscode-editor-background', '#ffffff'); st.setProperty('--vscode-editor-foreground', '#3b3b3b'); st.setProperty('--vscode-textLink-foreground', '#005fb8'); document.body.className = 'vscode-light'; });
  await pg.waitForTimeout(100);
  ok(await pg.evaluate(() => document.documentElement.dataset.theme) === 'light', 'follows VS Code switching to light');
  await pg.evaluate(() => window.__host({ type: 'config', config: { theme: 'dark', maxWidth: 700, showToc: false } }));
  await pg.waitForTimeout(100);
  ok(await pg.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'mdview.theme=dark overrides VS Code');
  ok(!(await pg.isVisible('#sidebar')), 'mdview.showToc=false hides TOC');
  ok(Math.round(await pg.$eval('.markdown-body', e => e.getBoundingClientRect().width)) === 700, 'mdview.maxWidth applied');
  await pg.evaluate(() => window.__host({ type: 'config', config: { theme: 'vscode', maxWidth: 920, showToc: true } }));
  await pg.evaluate(() => window.scrollTo(0, 0));
  await pg.waitForTimeout(200);
  await pg.screenshot({ path: `${out}/vscode-light.png` });

  // export: host asks, webview answers with the prepared HTML
  await pg.evaluate(() => window.__host({ type: 'requestExport' }));
  const exp = await pg.evaluate(() => window.__sent.at(-1));
  ok(exp.type === 'export' && exp.title === 'Agent Raporu' && exp.hasMath === true, 'requestExport → export message with title and math flag');
  ok(exp.body.includes('<svg') && !exp.body.includes('class="mdv-copy"') && exp.body.includes('mdv-frontmatter'), 'exported body: diagram kept, copy buttons removed, frontmatter table');

  ok(errs.length === 0, 'no console / CSP errors: ' + JSON.stringify(errs));
  await b.close(); srv.close(); process.exit();
});
