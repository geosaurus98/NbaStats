// Builds src/data/careers.json: every player's season-by-season totals since
// 1946-47, award voting and All-Star selections, keyed by the same player
// index as teammates.json. Source: Basketball-Reference via
// sumitrodatta/bball-reference-datasets.
//   npx tsx scripts/careers.ts   (after scripts/teammates.ts)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseCSV } from './csv';
import { assertNoShrink, sizes } from './keepGood';
import { recentCareers, type CareerData, type OnThisDay } from '../src/lib/careers';
import { CHAMPIONS } from '../src/lib/franchiseData';
import { mergeAwardsExtra } from './awardsExtra';

const BASE = 'https://raw.githubusercontent.com/sumitrodatta/bball-reference-datasets/master/Data/';
const LEAGUES = ['NBA', 'ABA', 'BAA'];

async function table(file: string) {
  const res = await fetch(BASE + encodeURIComponent(file));
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  const [header, ...rows] = parseCSV(await res.text());
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])) as Record<string, string>);
}

const teammates = JSON.parse(readFileSync('src/data/teammates.json', 'utf8'));
const indexOf = new Map<string, number>((teammates.ids as string[]).map((id, i) => [id, i]));
const num = (v: string | undefined) => (v == null || v === 'NA' || v === '' ? -1 : Math.round(Number(v)));

// Season totals: a traded player has per-team rows plus a combined "2TM" row; use the combined one.
const totals = await table('Player Totals.csv');
const multi = new Set(totals.filter((r) => /^\dTM$/.test(r.team)).map((r) => `${r.player_id}|${r.season}|${r.lg}`));
const seasons: CareerData['seasons'] = teammates.players.map(() => []);
let missing = 0;
for (const r of totals) {
  const key = `${r.player_id}|${r.season}|${r.lg}`;
  if (multi.has(key) && !/^\dTM$/.test(r.team)) continue;
  const p = indexOf.get(r.player_id);
  if (p == null) {
    missing++;
    continue;
  }
  seasons[p].push([
    Number(r.season),
    LEAGUES.indexOf(r.lg),
    num(r.age),
    num(r.g),
    num(r.mp),
    num(r.pts),
    num(r.trb),
    num(r.ast),
    num(r.stl),
    num(r.blk),
    num(r.fg),
    num(r.fga),
    num(r.x3p),
    num(r.x3pa),
    num(r.ft),
    num(r.fta),
  ]);
}
for (const s of seasons) s.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

// Per-team rows for traded players' seasons (for franchise leaderboards).
const splits: CareerData['splits'] = [];
for (const r of totals) {
  if (!multi.has(`${r.player_id}|${r.season}|${r.lg}`) || /^\dTM$/.test(r.team)) continue;
  const p = indexOf.get(r.player_id);
  if (p != null) splits.push([p, Number(r.season), LEAGUES.indexOf(r.lg), r.team, num(r.g), num(r.pts), num(r.trb), num(r.ast), num(r.stl), num(r.blk), num(r.mp)]);
}

// Main position: the one listed for most of a player's games (first of "SG-SF").
const posGames: Map<string, number>[] = teammates.players.map(() => new Map());
for (const r of totals) {
  const p = indexOf.get(r.player_id);
  const pos = (r.pos ?? '').split('-')[0];
  if (p == null || !/^(PG|SG|SF|PF|C|G|F)$/.test(pos) || /^\dTM$/.test(r.team)) continue;
  posGames[p].set(pos, (posGames[p].get(pos) ?? 0) + (Number(r.g) || 0));
}
const pos = posGames.map((m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '');

const awards: CareerData['awards'] = {};
for (const r of await table('Player Award Shares.csv')) {
  const p = indexOf.get(r.player_id);
  if (p == null) continue;
  (awards[r.award] ??= []).push([Number(r.season), p, Number(r.share), r.winner === 'TRUE' ? 1 : 0, num(r.first)]);
}

const allStars: CareerData['allStars'] = [];
for (const r of await table('All-Star Selections.csv')) {
  const p = indexOf.get(r.player_id);
  if (p != null) allStars.push([Number(r.season), p]);
}

// All-NBA selections (first, second, third team), for the Hall of Fame model.
const allNba: NonNullable<CareerData['allNba']> = [];
try {
  for (const r of await table('End of Season Teams.csv')) {
    const p = indexOf.get(r.player_id);
    const team = Number(String(r.number_tm ?? '').replace(/\D/g, ''));
    if (p != null && /^All-(NBA|ABA)$/i.test(r.type ?? '') && team >= 1 && team <= 3) allNba.push([Number(r.season), p, team]);
  }
} catch (e) {
  console.log(`All-NBA teams: ${e}`);
}

// Championship rings: a season on the title team (per-team rows for traded players).
const rings: NonNullable<CareerData['rings']> = [];
for (const r of totals) {
  if (/^\dTM$/.test(r.team) || CHAMPIONS[Number(r.season)] !== r.team || r.lg === 'ABA') continue;
  const p = indexOf.get(r.player_id);
  if (p != null && Number(r.g) > 0) rings.push([Number(r.season), p]);
}

const data: CareerData = {
  source: 'Basketball-Reference via github.com/sumitrodatta/bball-reference-datasets',
  seasons,
  awards,
  allStars,
  splits,
  allNba,
  rings,
  pos,
};

// Award seasons the source doesn't have yet (official results kept in scripts/awards-extra.json).
console.log('Awards filled in:', mergeAwardsExtra(data, teammates.players).join(', ') || 'none');
const json = JSON.stringify(data);
// Checked before anything is written; Hall of Famers are added and checked further down.
const saved = existsSync('src/data/careers.json') ? sizes(JSON.parse(readFileSync('src/data/careers.json', 'utf8'))) : undefined;
const seasonRows = (s: CareerData['seasons']) => s.reduce((n, x) => n + x.length, 0);

// "On this day": for each calendar day, the most notable players born or making
// their debut on it (by career production, Hall of Famers first), so the home
// page loads a small file instead of every career.
const born: string[] = [];
const debut: string[] = [];
const hof = new Set<number>();
for (const r of await table('Player Career Info.csv')) {
  const p = indexOf.get(r.player_id);
  if (p == null) continue;
  if (/^\d{4}-\d{2}-\d{2}/.test(r.birth_date ?? '')) born[p] = r.birth_date.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}/.test(r.debut ?? '')) debut[p] = r.debut.slice(0, 10);
  if (r.hof === 'TRUE') hof.add(p);
}
const stars = new Map<number, number>();
for (const [, p] of allStars) stars.set(p, (stars.get(p) ?? 0) + 1);
const value = (p: number) => (hof.has(p) ? 1e7 : 0) + (stars.get(p) ?? 0) * 3000 + seasons[p].reduce((a, r) => a + Math.max(0, r[5]) + Math.max(0, r[6]) + 1.5 * Math.max(0, r[7]), 0);
const days: OnThisDay = {};
const add = (date: string | undefined, p: number, kind: 'born' | 'debut') => {
  if (!date) return;
  const md = date.slice(5);
  (days[md] ??= { born: [], debut: [] })[kind].push([teammates.players[p][0], Number(date.slice(0, 4)), p, hof.has(p) ? 1 : 0]);
};
teammates.players.forEach((_: unknown, p: number) => {
  add(born[p], p, 'born');
  add(debut[p], p, 'debut');
});
for (const d of Object.values(days)) {
  d.born = d.born.sort((a, b) => value(b[2]) - value(a[2])).slice(0, 8);
  d.debut = d.debut.sort((a, b) => value(b[2]) - value(a[2])).slice(0, 4);
}
// Hall of Famers (inducted as players), known only after reading career info.
data.hof = [...hof].sort((a, b) => a - b);
assertNoShrink('src/data/careers.json', { ...sizes(data), days: Object.keys(days).length, rows: seasonRows(data.seasons) }, { ...saved, days: 360, rows: 25_000 });
writeFileSync('src/data/onthisday.json', JSON.stringify(days));
writeFileSync('src/data/careers.json', JSON.stringify(data));
const recent = JSON.stringify(recentCareers(data));
writeFileSync('src/data/careers-recent.json', recent);
console.log(`recent careers: ${(recent.length / 1024).toFixed(0)} KB`);
console.log(`on this day: ${Object.keys(days).length} days, ${hof.size} Hall of Famers, ${allNba.length} All-NBA selections, ${rings.length} rings`);
console.log(`${splits.length} traded-season splits, ${seasons.filter((s) => s.length).length} players with stats, ${missing} unmatched rows, ${Object.keys(awards).length} awards, ${allStars.length} All-Star selections, ${(json.length / 1024).toFixed(0)} KB`);
