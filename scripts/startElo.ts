// Works out each bundled season's starting ratings again from the season before
// it (both already in src/data), for after a change to the Elo constants in
// src/lib/projections.ts. The daily job does the same for the season it builds.
//   npx tsx scripts/startElo.ts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { carriedElo, type SeasonSnapshot } from '../src/api/snapshot';

const read = (file: string) => JSON.parse(readFileSync(`src/data/${file}`, 'utf8')) as SeasonSnapshot;
const files = readdirSync('src/data').filter((f) => /^season-\d+\.json$/.test(f)).sort();
for (const file of files) {
  const prev = `season-${Number(file.slice(7, 11)) - 1}.json`;
  if (!files.includes(prev)) continue;
  const snap = read(file);
  const before = snap.startElo ?? {};
  snap.startElo = carriedElo(read(prev));
  const moved = Math.max(...Object.entries(snap.startElo).map(([id, r]) => Math.abs(r - (before[id] ?? r))));
  writeFileSync(`src/data/${file}`, JSON.stringify(snap));
  console.log(`${file}: ${Object.keys(snap.startElo).length} starting ratings, moved by up to ${moved.toFixed(1)}`);
}
