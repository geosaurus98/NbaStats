// Builds the franchise history pages' data: src/data/franchise/<ID>.json (see
// src/lib/franchisePage.ts) and src/data/champions.json (the champion
// profiles the team pages compare against), from careers.json, franchises.json
// and teammates.json.
//   npx tsx scripts/franchisePages.ts   (after scripts/teammates.ts, careers.ts and franchises.ts)
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { assertNoShrink } from './keepGood';
import type { CareerData } from '../src/lib/careers';
import { buildFranchisePage, gradeLeague } from '../src/lib/franchisePage';
import type { FranchiseData } from '../src/lib/franchiseData';
import { FRANCHISES } from '../src/lib/franchises';
import { championDna } from '../src/lib/teamExtras';
import type { Graph } from '../src/lib/teammates';

const read = <T>(f: string) => JSON.parse(readFileSync(`src/data/${f}`, 'utf8')) as T;
const fd = read<FranchiseData>('franchises.json');
const careers = read<CareerData>('careers.json');
const graph = { data: read('teammates.json') } as unknown as Graph;

const league = gradeLeague(fd, careers);
mkdirSync('src/data/franchise', { recursive: true });
// Everything is worked out before the old files go, so a failure leaves them in place.
const pages = FRANCHISES.map((f) => [f.id, JSON.stringify(buildFranchisePage(fd, careers, graph, f.id, league))]);
const dna = championDna(fd);
assertNoShrink('src/data/champions.json', { champions: Object.keys(dna).length }, { champions: 1 });
const champs = JSON.stringify(dna);
for (const f of readdirSync('src/data/franchise')) rmSync(`src/data/franchise/${f}`);
let total = 0;
for (const [id, json] of pages) {
  writeFileSync(`src/data/franchise/${id}.json`, json);
  total += json.length;
}
writeFileSync('src/data/champions.json', champs);
console.log(`${FRANCHISES.length} franchise pages, ${(total / 1024).toFixed(0)} KB, champions ${(champs.length / 1024).toFixed(0)} KB`);
