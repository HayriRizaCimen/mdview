// UI test of the desktop frontend in "browser host" mode (no Rust): vite preview
// + Playwright. Usage: pnpm test:e2e   (needs Playwright with Chromium)
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs');
const dir = path.resolve(__dirname, '..'), out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const srv = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4318', '--strictPort'], { cwd: dir });
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
setTimeout(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' });
  const errs = []; pg.on('pageerror', e => errs.push(String(e))); pg.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await pg.goto('http://localhost:4318/?demo');
  await pg.waitForSelector('body[data-ready="true"]');
  await pg.waitForSelector('pre.mermaid svg');
  ok(await pg.$$eval('.tab', t => t.length) === 1, 'demo file opened in a tab');
  ok((await pg.title()) === 'Agent Raporu — mdview', 'window title from frontmatter: ' + await pg.title());
  ok(await pg.$$eval('#toc a', a => a.length) === 8, 'TOC has 8 entries');
  ok(await pg.$$eval('.mdv-frontmatter tr', a => a.length) === 3, 'frontmatter table');
  await pg.screenshot({ path: `${out}/desktop-light.png` });

  // TOC click scrolls
  await pg.click('#toc a[href="#diyagram"]');
  await pg.waitForTimeout(150);
  ok(await pg.$eval('#scroller', s => s.scrollTop) > 300, 'TOC click scrolls');
  ok(await pg.$eval('#toc a[aria-current="true"]', a => a.textContent) === 'Diyagram', 'active heading tracked');

  // Find
  await pg.keyboard.press('Control+f');
  await pg.keyboard.type('paket');
  const cnt = await pg.textContent('#find-count');
  ok(/^1\/\d+$/.test(cnt) && await pg.$$eval('mark.mdv-find', m => m.length) >= 2, 'find highlights: ' + cnt);
  await pg.keyboard.press('Enter');
  ok((await pg.textContent('#find-count')).startsWith('2/'), 'Enter goes to next match');
  await pg.screenshot({ path: `${out}/desktop-find.png` });
  await pg.keyboard.press('Escape');
  ok(await pg.$$eval('mark.mdv-find', m => m.length) === 0 && await pg.isHidden('#findbar'), 'Esc closes find and clears marks');

  // Live reload keeps scroll position
  const before = await pg.$eval('#scroller', s => s.scrollTop);
  await pg.evaluate(() => window.__mdvWrite('/demo/kitchen-sink.md', '---\ntitle: Agent Raporu\n---\n# Agent Raporu\n\n## Yeni bölüm\n\nAgent bunu ekledi.\n\n' + 'x\n\n'.repeat(5) + '## Diyagram\n\n' + 'satır\n\n'.repeat(200)));
  await pg.waitForSelector('#yeni-bölüm');
  ok(await pg.$$eval('#toc a', a => a.length) === 3, 'live reload re-renders and rebuilds TOC');
  ok(Math.abs(await pg.$eval('#scroller', s => s.scrollTop) - before) < 5, 'live reload keeps scroll position');

  // Markdown link opens in a new tab and jumps to anchor
  await pg.evaluate(() => window.__mdvWrite('/demo/kitchen-sink.md', '# A\n\n[ikinci](./second.md)\n'));
  await pg.waitForSelector('a[href$="second.md"]');
  await pg.click('a[href$="second.md"]');
  await pg.waitForSelector('#i̇kinci-dosya, h1:has-text("İkinci dosya")');
  ok(await pg.$$eval('.tab', t => t.length) === 2, 'relative .md link opened a second tab');
  await pg.keyboard.press('Control+w');
  await pg.waitForFunction(() => document.querySelectorAll('.tab').length === 1);
  ok(true, 'Ctrl+W closes tab');

  // Theme toggle (dark) + empty state
  await pg.keyboard.press('Control+Shift+L');
  ok(await pg.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'theme toggled to dark');
  await pg.keyboard.press('Control+w');
  await pg.waitForSelector('#empty:not([hidden])');
  ok(await pg.$$eval('#recent button', b => b.length) === 2, 'empty state lists recent files');
  await pg.screenshot({ path: `${out}/desktop-empty-dark.png` });

  const pg2 = await b.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
  await pg2.goto('http://localhost:4318/?demo');
  await pg2.waitForSelector('pre.mermaid svg');
  await pg2.click('#toc a[href="#kod"]');
  await pg2.waitForTimeout(150);
  await pg2.screenshot({ path: `${out}/desktop-dark.png` });

  // ---- Faz 6: folder mode, export, print ----
  const pg3 = await b.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: 'light', acceptDownloads: true });
  pg3.on('pageerror', e => errs.push(String(e)));
  await pg3.goto('http://localhost:4318/?demo');
  await pg3.waitForSelector('pre.mermaid svg');
  await pg3.keyboard.press('Control+Shift+O');
  await pg3.waitForSelector('#files-section:not([hidden]) a.file');
  const files = await pg3.$$eval('#tree a.file', (a) => a.map((x) => x.textContent));
  ok(JSON.stringify(files) === JSON.stringify(['guide.md', 'kitchen-sink.md', 'second.md']), 'folder tree lists files, folders first: ' + files);
  ok(await pg3.$eval('#tree a[aria-current="true"]', (a) => a.textContent) === 'kitchen-sink.md', 'active file highlighted in tree');
  await pg3.click('#tree summary');            // collapse docs/ … it starts open at depth 0
  await pg3.click('#tree summary');            // and open again
  await pg3.click('#tree a.file >> text=guide.md');
  await pg3.waitForSelector('h1:has-text("Rehber")');
  ok(await pg3.$$eval('.tab', (t) => t.length) === 2, 'clicking a tree file opens a tab');
  ok(await pg3.$eval('#tree a[aria-current="true"]', (a) => a.textContent) === 'guide.md', 'tree selection follows the active tab');
  await pg3.screenshot({ path: `${out}/desktop-folder.png` });

  await pg3.keyboard.press('Control+1');
  await pg3.waitForSelector('pre.mermaid svg');
  const [dl] = await Promise.all([pg3.waitForEvent('download'), pg3.keyboard.press('Control+Shift+E')]);
  const html = fs.readFileSync(await dl.path(), 'utf8');
  ok(dl.suggestedFilename() === 'Agent Raporu.html', 'export file name: ' + dl.suggestedFilename());
  ok(html.includes('<svg') && html.includes('--mdv-bg') && !html.includes('class="mdv-copy"') && html.includes('katex.min.css'),
    'export is standalone: inlined CSS, diagram SVG, KaTeX link, no copy buttons');

  await pg3.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await pg3.keyboard.press('Control+p');
  ok(await pg3.evaluate(() => window.__printed) === 1, 'Ctrl+P prints');
  ok(await pg3.evaluate(() => [...document.styleSheets].flatMap((x) => [...x.cssRules]).some((r) => r.media && r.media.mediaText === 'print' && r.cssText.includes('.toolbar'))), 'print stylesheet hides the app chrome');

  await pg3.reload();
  await pg3.waitForSelector('body[data-ready="true"]');
  ok(await pg3.isVisible('#files-section'), 'last folder is restored on start');
  await pg3.click('#folder-close');
  ok(await pg3.isHidden('#files-section'), 'folder can be closed');

  ok(errs.length === 0, 'no console errors: ' + JSON.stringify(errs));
  await b.close(); srv.kill(); process.exit(process.exitCode ?? 0);
}, 2500);
