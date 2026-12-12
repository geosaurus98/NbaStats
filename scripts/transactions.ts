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

const moves: Move[] = [];
for (let page = 1; page <= 20; page++) {
  const raw = (await get(`${SITE}/transactions?season=${season}&limit=200&page=${page}`)) as Record<string, unknown> | undefined;
  if (!raw) break;
  if (page === 1) {
    const list = (raw.transactions ?? raw.items) as unknown[] | undefined;
    console.log(`  keys: ${Object.keys(raw).join(', ')}; first item: ${JSON.stringify(list?.[0]).slice(0, 600)}; pageCount: ${JSON.stringify(raw.pageCount ?? raw.pageIndex ?? null)}`);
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
