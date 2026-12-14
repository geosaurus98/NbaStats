// Page checks: opens every page of the built site (dist/) in Chromium, on a
// desktop in light mode and on a phone in dark mode, and fails if any page
//   - has an accessibility problem axe-core can find (contrast, labels, headings…),
//   - scrolls sideways,
//   - throws a JavaScript error.
// ESPN is never called: the live game page gets a saved game in progress, and
// every other ESPN request fails, so the pages fall back to the bundled data
// the way they do on a network that blocks ESPN.
//
//   npm run build && npm run check:pages
//   npm run check:pages -- player/3112335 game/401900001   (just these pages)
//
// Screenshots of failing pages go to test-results/pages/.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const ROOT = new URL('../../', import.meta.url).pathname;
const DIST = join(ROOT, 'dist');
const OUT = join(ROOT, 'test-results/pages');
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const LIVE_GAME = readFileSync(new URL('./summary-live.json', import.meta.url), 'utf8');

const PAGES = [
  '', 'scores?date=2026-12-12', 'game/401900001', 'game/401900001?tab=box', 'game/401900001?tab=plays',
  'myteam', 'standings', 'playoffs', 'projections', 'leaders', 'awards', 'rankings', 'insights', 'halfway',
  'transactions', 'recap', 'review', 'teams', 'team/25', 'team/25/report', 'player/3112335', 'compare', 'h2h',
  'degrees', 'history', 'franchise/OKC', 'draft', 'trade', 'fantasy', 'christmas', 'salaries', 'coaches',
  'games', 'guide', 'alerts', 'status', 'no-such-page',
];
const VIEWS = [
  { name: 'desktop-light', viewport: { width: 1280, height: 900 }, colorScheme: 'light' },
  { name: 'phone-dark', viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true },
];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('No dist/index.html: run `npm run build` first.');
  process.exit(2);
}

// A plain static server for dist/.
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(DIST, path);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const only = process.argv.slice(2);
const pages = only.length ? only : PAGES;
const failures = [];
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

for (const { name, ...options } of VIEWS) {
  const view = { name };
  const ctx = await browser.newContext({ ...options, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await ctx.route((url) => !url.href.startsWith(BASE), (route) =>
    /\/summary\?event=401900001/.test(route.request().url())
      ? route.fulfill({ contentType: 'application/json', body: LIVE_GAME })
      : route.fulfill({ status: 404, body: '' }),
  );
  // A favourite team, so My team and the home page's team card have something to show.
  await ctx.addInitScript(() => {
    // Makes the app report any bundled data section read before it was loaded.
    window.__snapshotGuard = true;
    try { if (!localStorage.getItem('nba-hub-favourite')) localStorage.setItem('nba-hub-favourite', '25'); } catch { /* private mode */ }
  });
  const page = await ctx.newPage();
  let errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && /^\[snapshot\]/.test(m.text()) && errors.push(m.text()));

  for (const path of pages) {
    errors = [];
    const problems = [];
    await page.goto(`${BASE}#/${path}`);
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await page.waitForTimeout(800);
    await page.addScriptTag({ content: AXE });
    const violations = await page.evaluate(async () =>
      (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((v) =>
        `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')}${n.failureSummary ? ` — ${n.failureSummary.split('\n').slice(1).join(' ').trim()}` : ''}`).join('; ')}`,
      ),
    );
    problems.push(...violations.map((v) => `accessibility: ${v}`));
    // Compare with the screen width, not innerWidth: a phone zooms out to fit a page that's too wide.
    const wide = (await page.evaluate(() => document.documentElement.scrollWidth)) - options.viewport.width;
    if (wide > 1) problems.push(`scrolls sideways by ${wide}px`);
    problems.push(...errors.map((e) => `script error: ${e}`));
    // PAGECHECK_DUMP=dir saves each page's text, to compare two builds.
    if (process.env.PAGECHECK_DUMP) {
      mkdirSync(process.env.PAGECHECK_DUMP, { recursive: true });
      const text = await page.evaluate(() => document.querySelector('main')?.innerText ?? '');
      writeFileSync(join(process.env.PAGECHECK_DUMP, `${view.name}-${(path || 'home').replace(/\W+/g, '_')}.txt`), text);
    }

    const label = `${view.name}  /${path || ''}`;
    if (problems.length) {
      mkdirSync(OUT, { recursive: true });
      const shot = join(OUT, `${view.name}-${(path || 'home').replace(/\W+/g, '_')}.png`);
      await page.screenshot({ path: shot, fullPage: true });
      failures.push({ label, problems, shot });
      console.log(`✗ ${label}`);
      for (const p of problems) console.log(`    ${p}`);
    } else {
      console.log(`✓ ${label}`);
    }
  }
  await ctx.close();
}

await browser.close();
server.close();
const total = pages.length * VIEWS.length;
if (failures.length) {
  console.log(`\n${failures.length} of ${total} page checks failed. Screenshots are in test-results/pages/.`);
  process.exit(1);
}
console.log(`\nAll ${total} page checks passed.`);
