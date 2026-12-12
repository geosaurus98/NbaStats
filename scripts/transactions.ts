// Builds src/data/transactions.json: this season's trades, signings, waivers
// and other moves from ESPN's transactions feed (G League shuffles left out).
//   npx tsx scripts/transactions.ts
import { writeFileSync } from 'node:fs';
import { seasonYearFor } from '../src/lib/seasons';
import { parseMoves, type Move, type TransactionsData } from '../src/lib/transactions';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const season = seasonYearFor(new Date().toISOString().slice(0, 10));

async function get(url: string): Promise<unknown> {
  const res = await fetch(url).catch(() => undefined);
  if (!res?.ok) {
    console.log(`  ${url}: ${res?.status ?? 'failed'}`);
    return undefined;
  }
  return res.json();
}

// Which query the feed answers: log a few so the layout is easy to check.
for (const q of ['', `?season=${season - 1}`, `?season=${season}`, `?limit=100`]) {
  const r = (await get(`${SITE}/transactions${q}`)) as Record<string, unknown> | undefined;
  console.log(`  probe ${q || '(none)'}: count ${JSON.stringify(r?.count)}, pages ${JSON.stringify(r?.pageCount)}, start ${JSON.stringify(r).slice(0, 900)}`);
}

const moves: Move[] = [];
for (let page = 1; page <= 20; page++) {
  const raw = (await get(`${SITE}/transactions?season=${season}&limit=200&page=${page}`)) as Record<string, unknown> | undefined;
  if (!raw) break;
  if (page === 1) {
    console.log(`  keys: ${Object.keys(raw).join(', ')}; start of response: ${JSON.stringify(raw).slice(0, 1500)}`);
  }
  const got = parseMoves(raw);
  moves.push(...got);
  const pages = Number(raw.pageCount ?? 1);
  if (!got.length || page >= pages) break;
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
if (unique.length) {
  const data: TransactionsData = { generatedAt: new Date().toISOString(), season, moves: unique };
  writeFileSync('src/data/transactions.json', JSON.stringify(data));
  console.log('wrote src/data/transactions.json');
}
