// Builds src/data/transactions.json: this season's trades, signings, waivers
// and other moves from ESPN's transactions feed (G League shuffles left out),
// from the July offseason before the season on.
//   npx tsx scripts/transactions.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { assertNoShrink } from './keepGood';
import { seasonYearFor } from '../src/lib/seasons';
import { parseMoves, type Move, type TransactionsData } from '../src/lib/transactions';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const FILE = 'src/data/transactions.json';
const today = new Date().toISOString().slice(0, 10);
const season = seasonYearFor(today);

async function get(url: string): Promise<unknown> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url).catch(() => undefined);
    const body = res?.ok ? await res.json().catch(() => undefined) : undefined;
    if (body) return body;
    console.log(`  ${url}: ${res?.status ?? 'failed'} (try ${attempt})`);
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
  return undefined;
}

// The feed is by calendar year; a season's moves run from the July offseason before it into the next year.
const from = `${season - 1}-07-01`;
const moves: Move[] = [];
for (const year of [season - 1, season]) {
  for (let page = 1; page <= 30; page++) {
    const raw = (await get(`${SITE}/transactions?season=${year}&limit=100&page=${page}`)) as Record<string, unknown> | undefined;
    if (!raw) {
      // Next year's feed may not exist yet; any other gap would save a partial list.
      if (page === 1 && `${year}` > today.slice(0, 4)) break;
      throw new Error(`Page ${page} of the ${year} moves didn't arrive; keeping the last good list`);
    }
    const got = parseMoves(raw).filter((m) => m[0] >= from);
    moves.push(...got);
    if (page >= Number(raw.pageCount ?? 1)) break;
  }
}
// Newest first, without exact repeats.
const seen = new Set<string>();
const unique = moves.filter((m) => {
  const k = m.join('|');
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
});
unique.sort((a, b) => b[0].localeCompare(a[0]));
const counts = unique.reduce<Record<string, number>>((a, m) => ((a[m[2]] = (a[m[2]] ?? 0) + 1), a), {});
console.log(`season ${season}: ${unique.length} moves ${JSON.stringify(counts)}; newest ${JSON.stringify(unique[0])}`);
const saved = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as TransactionsData) : undefined;
assertNoShrink(FILE, { moves: unique.length }, saved?.season === season ? { moves: saved.moves.length } : { moves: 1 }, 0.9);
const data: TransactionsData = { generatedAt: new Date().toISOString(), season, moves: unique };
writeFileSync(FILE, JSON.stringify(data));
console.log(`wrote ${FILE}`);
