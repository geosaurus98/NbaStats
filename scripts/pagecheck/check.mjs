// Page checks: opens every page of the built site (dist/) in Chromium, on a
// desktop in light mode and on a phone in dark mode, and fails if any page
//   - has an accessibility problem axe-core can find (contrast, labels, headings…),
//   - scrolls sideways,
//   - throws a JavaScript error,
//   - downloads more than its size budget (compressed, from a cold start): see budgets.json.
// ESPN is never called: the live game page gets a saved game in progress, and
// every other ESPN request fails, so the pages fall back to the bundled data
// the way they do on a network that blocks ESPN.
//
//   npm run build && npm run check:pages
//   npm run check:pages -- player/3112335 game/401900001   (just these pages)
//   UPDATE_BUDGETS=1 npm run check:pages   (set each page's size budget to what it downloads now, plus room to grow)
//
// Screenshots of failing pages go to test-results/pages/.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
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
  'transactions', 'recap', 'review', 'teams', 'team/25', 'team/25/report', 'player/3112335', 'compare', 'compare?p=3112335,4278073', 'h2h',
  'degrees', 'history', 'franchise/OKC', 'draft', 'trade', 'fantasy', 'christmas', 'salaries', 'salaries?tab=contracts', 'salaries?tab=value', 'salaries?tab=expiring', 'coaches',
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

/** ESPN mocked, a favourite team (so My team and the home page's team card have something to show) and the early-read guard on. */
async function prepare(ctx) {
  await ctx.route((url) => !url.href.startsWith(BASE), (route) =>
    /\/summary\?event=401900001/.test(route.request().url())
      ? route.fulfill({ contentType: 'application/json', body: LIVE_GAME })
      : route.fulfill({ status: 404, body: '' }),
  );
  await ctx.addInitScript(() => {
    // Makes the app report any bundled data section read before it was loaded.
    window.__snapshotGuard = true;
    try { if (!localStorage.getItem('nba-hub-favourite')) localStorage.setItem('nba-hub-favourite', '25'); } catch { /* private mode */ }
  });
}

for (const { name, ...options } of VIEWS) {
  const view = { name };
  const ctx = await browser.newContext({ ...options, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await prepare(ctx);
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

// Download size: what each page fetches from a cold start (nothing cached), gzipped the way the host serves it.
const BUDGETS_FILE = new URL('./budgets.json', import.meta.url);
const budgets = existsSync(BUDGETS_FILE) ? JSON.parse(readFileSync(BUDGETS_FILE, 'utf8')) : {};
const DEFAULT_BUDGET_KB = 1000;
const newest = Math.max(...readdirSync(join(DIST, 'assets')).flatMap((f) => /^season-(\d+)-/.exec(f)?.[1] ?? []).map(Number));
const LIVE_DATA = new RegExp(`/(season|lines)-${newest}(-\\w+)?-[\\w-]+\\.js$`);
const update = Boolean(process.env.UPDATE_BUDGETS);
const measured = {};
const heavy = [];
for (const path of pages) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await prepare(ctx);
  const page = await ctx.newPage();
  const files = new Map();
  const reading = [];
  page.on('response', (r) => {
    if (!r.url().startsWith(BASE)) return;
    reading.push(r.body().then((buf) => files.set(new URL(r.url()).pathname, gzipSync(buf).length), () => undefined));
  });
  await page.goto(`${BASE}#/${path}`);
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(800);
  await Promise.all(reading);
  await ctx.close();
  const kb = [...files.values()].reduce((a, b) => a + b, 0) / 1024;
  // The season in progress grows every day, so its data files get room to double; everything else gets 15%.
  const growing = [...files].filter(([f]) => LIVE_DATA.test(f)).reduce((a, [, n]) => a + n, 0) / 1024;
  measured[path] = Math.ceil(((kb - growing) * 1.15 + growing * 2) / 10) * 10;
  const budget = budgets[path] ?? DEFAULT_BUDGET_KB;
  const label = `size  /${path}`;
  if (!update && kb > budget) {
    const top = [...files].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f, n]) => `${f.split('/').pop()} ${(n / 1024).toFixed(0)} KB`).join(', ');
    heavy.push({ label, problem: `downloads ${kb.toFixed(0)} KB (budget ${budget} KB); biggest: ${top}` });
    console.log(`✗ ${label}\n    ${heavy.at(-1).problem}`);
  } else {
    console.log(`✓ ${label}  ${kb.toFixed(0)} KB of ${budget} KB${budgets[path] == null && !update ? ' (no budget set: add one)' : ''}`);
  }
}
if (update) {
  if (only.length) Object.assign(budgets, measured);
  writeFileSync(BUDGETS_FILE, `${JSON.stringify(only.length ? budgets : measured, null, 1)}\n`);
  console.log(`\nWrote size budgets to scripts/pagecheck/budgets.json.`);
}

await browser.close();
server.close();
const total = pages.length * VIEWS.length;
if (failures.length || heavy.length) {
  if (failures.length) console.log(`\n${failures.length} of ${total} page checks failed. Screenshots are in test-results/pages/.`);
  if (heavy.length) console.log(`\n${heavy.length} of ${pages.length} pages are over their size budget. If the growth is intended, run: UPDATE_BUDGETS=1 npm run check:pages`);
  process.exit(1);
}
console.log(`\nAll ${total} page checks and ${pages.length} size checks passed.`);
