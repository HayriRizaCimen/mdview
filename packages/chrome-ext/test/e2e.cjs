// Loads dist/ as an unpacked extension into Chromium (headed; use Xvfb on Linux)
// and checks it on a local file, on a server that mimics raw.githubusercontent.com
// (strict CSP + sandbox) and on pages it must leave alone.
// Usage: pnpm test:e2e   (needs Playwright + Chromium, and a display)
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');

const ext = path.resolve(__dirname, '../dist');
const fixture = path.join(__dirname, 'fixture');
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const md = fs.readFileSync(path.join(fixture, 'doc.md'), 'utf8');
const RAW_GITHUB_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0];
  if (u === '/strict/guide.md') { r.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'content-security-policy': RAW_GITHUB_CSP }); return r.end(md); }
  if (u === '/page.md') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<h1>HTML page about README.md</h1>'); }
  if (u === '/notes.txt') { r.writeHead(200, { 'content-type': 'text/plain' }); return r.end('# not markdown'); }
  if (u === '/strict/img/logo.png') { r.writeHead(200, { 'content-type': 'image/png' }); return r.end(fs.readFileSync(path.join(fixture, 'img/logo.png'))); }
  if (u === '/favicon.ico') { r.writeHead(204); return r.end(); }
  r.writeHead(404); r.end();
}).listen(4320, run);

const results = [];
const ok = (c, m) => { results.push(c); console.log((c ? 'PASS ' : 'FAIL ') + m); };

async function run() {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'mdv-')), {
    headless: false,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
    viewport: { width: 1280, height: 860 },
    acceptDownloads: true,
  });
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker');
  const extId = new URL(sw.url()).host;
  ok(!!extId, 'extension loaded: ' + extId);

  const errors = [];
  const watch = (pg) => { pg.on('response', (r) => r.status() >= 400 && console.log('HTTP', r.status(), r.url())); pg.on('pageerror', (e) => errors.push(String(e))); pg.on('console', (m) => m.type() === 'error' && errors.push(m.text())); };

  // 1. local file
  const pg = await ctx.newPage(); watch(pg);
  await pg.goto('file://' + path.join(fixture, 'doc.md'));
  const fileOk = await pg.waitForSelector('body[data-mdview="ready"]', { timeout: 15000 }).then(() => true, () => false);
  ok(fileOk, 'file:// .md rendered (needs "Allow access to file URLs")');
  if (fileOk) {
    await pg.waitForSelector('pre.mermaid svg');
    ok(await pg.title() === 'Agent Raporu', 'tab title from frontmatter');
    ok(await pg.$$eval('pre.shiki', (n) => n.length) === 2, 'Shiki highlighting');
    ok(await pg.$$eval('.katex', (n) => n.length) >= 2, 'KaTeX');
    ok(await pg.$eval('img[alt="logo"]', (i) => i.complete && i.naturalWidth > 0), 'relative image loads');
    ok(await pg.$$eval('.mdv-frontmatter tr', (n) => n.length) === 3, 'frontmatter table');
    ok(await pg.isVisible('.mdv-sidebar'), 'TOC sidebar');
    await pg.screenshot({ path: path.join(out, 'chrome-file-light.png') });

    await pg.click('#mdv-raw-btn');
    ok(await pg.isVisible('body > pre') && !(await pg.isVisible('.markdown-body')), 'Raw toggle shows the original text');
    await pg.click('#mdv-raw-btn');
    ok(await pg.isVisible('.markdown-body'), 'Raw toggle back');

    await pg.click('#mdv-theme-btn'); // auto → light
    await pg.click('#mdv-theme-btn'); // light → dark
    await pg.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    ok(true, 'theme button cycles to dark (saved in chrome.storage)');
    await pg.waitForTimeout(300);
    await pg.screenshot({ path: path.join(out, 'chrome-file-dark.png') });

    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#mdv-export-btn')]);
    const exported = fs.readFileSync(await dl.path(), 'utf8');
    ok(dl.suggestedFilename() === 'Agent Raporu.html', 'export file name: ' + dl.suggestedFilename());
    ok(exported.includes('<svg') && exported.includes('class="markdown-body"'), 'exported HTML contains the diagram SVG');
    ok(!exported.includes('class="mdv-copy"'), 'exported HTML has no copy buttons');
    ok(exported.includes('data-theme="dark"'), 'exported HTML keeps the theme');

    await pg.click('#mdv-theme-btn'); // dark → auto (reset)
  }

  // 2. raw.githubusercontent-like: strict CSP + sandbox
  const pg2 = await ctx.newPage(); watch(pg2);
  await pg2.goto('http://localhost:4320/strict/guide.md');
  const strictOk = await pg2.waitForSelector('body[data-mdview="ready"]', { timeout: 15000 }).then(() => true, () => false);
  ok(strictOk, 'renders under raw.githubusercontent.com CSP (default-src none + sandbox)');
  ok(pg2.url() === 'http://localhost:4320/strict/guide.md', 'stays on the original URL (Chrome applies the extension CSP to content-script loads)');
  if (strictOk) ok(await pg2.$eval('img[alt="logo"]', (i) => i.complete && i.naturalWidth > 0), 'relative image loads under strict CSP');
  if (strictOk) {
    await pg2.waitForSelector('pre.mermaid svg', { timeout: 10000 }).catch(() => {});
    ok(await pg2.$$eval('pre.mermaid svg', (n) => n.length) === 1, 'Mermaid under strict CSP');
    ok(await pg2.$$eval('pre.shiki', (n) => n.length) === 2, 'Shiki under strict CSP');
    ok(await pg2.$eval('.markdown-body', (e) => getComputedStyle(e).maxWidth) === '920px', 'injected CSS applied under strict CSP');
    await pg2.screenshot({ path: path.join(out, 'chrome-strict.png') });
  }

  // 2b. fallback viewer page (used if a browser does block the images)
  const pv = await ctx.newPage(); watch(pv);
  await pv.goto(`chrome-extension://${extId}/viewer.html?url=${encodeURIComponent('http://localhost:4320/strict/guide.md')}`);
  const pvOk = await pv.waitForSelector('body[data-mdview="ready"]', { timeout: 15000 }).then(() => true, () => false);
  ok(pvOk, 'extension viewer page renders a remote .md');
  if (pvOk) {
    ok(await pv.$eval('img[alt="logo"]', (i) => i.complete && i.naturalWidth > 0), 'viewer page: relative image resolves against the original URL');
    ok(await pv.title() === 'Agent Raporu', 'viewer page: title');
  }
  await pv.close();

  // 3. pages to leave alone
  for (const [url, what] of [['http://localhost:4320/page.md', 'HTML page with .md URL'], ['http://localhost:4320/notes.txt', 'plain .txt']]) {
    const p = await ctx.newPage();
    await p.goto(url);
    await p.waitForTimeout(800);
    ok(!(await p.$('#mdview-root')), `${what} is left untouched`);
  }

  // 4. popup
  const pop = await ctx.newPage(); watch(pop);
  await pop.goto(`chrome-extension://${extId}/popup.html`);
  await pop.waitForSelector('#theme');
  await pop.selectOption('#theme', 'dark');
  await pop.waitForTimeout(300);
  ok(await pg2.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'popup setting applies live to open tabs');
  ok(await pop.isVisible('#file-ok') || await pop.isVisible('#file-access'), 'popup shows file-access status');
  await pop.screenshot({ path: path.join(out, 'chrome-popup.png') });

    // "Blocked script execution … sandboxed" comes from Playwright's own page-focus
  // helper when switching tabs on the sandboxed page; it does not occur when the
  // page is left alone (checked separately), so it is not the extension's doing.
  const relevant = errors.filter((e) => !e.includes('favicon') && !e.includes("frame is sandboxed and the 'allow-scripts'"));
  ok(relevant.length === 0, 'no page errors: ' + JSON.stringify(relevant));
  await ctx.close(); srv.close();
  const failed = results.filter((r) => !r).length;
  console.log(failed ? `${failed} FAILED` : `all ${results.length} passed`);
  process.exit(failed ? 1 : 0);
}
