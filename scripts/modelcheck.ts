// Tests the prediction model on games it wasn't tuned on, from the bundled
// seasons (no downloads, writes nothing). Run it before and after changing
// anything in src/lib/projections.ts, and keep a change only if it scores
// better on the season it wasn't tuned on.
//   npx tsx scripts/modelcheck.ts
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expandGame, type SeasonSnapshot } from '../src/api/snapshot';
import type { Game, Injury } from '../src/api/types';
import { chanceToPlay, DAY_TO_DAY, DUE_BACK, GONE_AFTER, LineupTracker, VALUE_ELO } from '../src/lib/availability';
import { L, type SeasonLines } from '../src/lib/boxTotals';
import { seededRandom } from '../src/lib/games';
import { countsInStandings, isFinal } from '../src/lib/league';
import { carryOver, ELO_MEAN, GAME_LENGTH, HOME_ADV, RATING_NOISE, ratingsAt, runElo, simulate } from '../src/lib/projections';

const HOMES = Array.from({ length: 25 }, (_, i) => i * 5);
const NOISES = [0, 20, 40, 60, 80, 100, 120, 140];
const CHECKPOINTS = [1 / 8, 1 / 4, 3 / 8, 1 / 2, 5 / 8, 3 / 4, 7 / 8];
const SIMS = 2000;

interface Season {
  year: number;
  games: Game[];
  playoffs: Game[];
  conferences: Map<string, string>;
  seeds: Map<string, number>;
  complete: boolean;
}
const seasons: Season[] = readdirSync('src/data')
  .filter((f) => /^season-\d+\.json$/.test(f))
  .sort()
  .map((f) => {
    const s = JSON.parse(readFileSync(`src/data/${f}`, 'utf8')) as SeasonSnapshot;
    const teams = new Map(s.teams.map((t) => [t.id, t]));
    const games = (type: string) => (s.games[type] ?? []).filter((c) => !(c[4] === 0 && c[5] === 0)).map((c) => expandGame(c, teams));
    const rows = s.standings.flatMap((c) => c.rows.map((r) => [r.team.id, c.name, r.seed ?? 99] as const));
    return { year: s.year, games: games('2'), playoffs: games('3'), conferences: new Map(rows.map((r) => [r[0], r[1]])), seeds: new Map(rows.map((r) => [r[0], r[2]])), complete: s.complete !== false };
  });
const done = seasons.filter((s) => s.complete);
const label = (s: Season) => `${s.year - 1}-${String(s.year).slice(2)}`;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

const start = (s: Season, home: number) => {
  const prev = seasons.find((x) => x.year === s.year - 1);
  return prev ? carryOver(runElo(prev.games, new Map(), home).ratings) : new Map<string, number>();
};

// 1. Single games: Brier score (0 is perfect, 0.25 a coin flip) and log loss of the pre-game chances.
type Pred = { p: number; y: number };
const homeWon = (g: Game) => ((g.home.score ?? 0) > (g.away.score ?? 0) ? 1 : 0);
const preds = (s: Season, home: number): Pred[] => runElo(s.games, start(s, home), home).predictions.map((x) => ({ p: x.pHome, y: homeWon(x.game) }));
const playoffPreds = (s: Season, home: number): Pred[] => runElo([...s.games, ...s.playoffs], start(s, home), home).predictions.slice(-s.playoffs.filter(isFinal).length).map((x) => ({ p: x.pHome, y: homeWon(x.game) }));
const brier = (x: Pred[]) => mean(x.map((r) => (r.p - r.y) ** 2));
const logLoss = (x: Pred[]) => -mean(x.map((r) => Math.log(r.y ? r.p : 1 - r.p)));
const bestHome = (ss: Season[]) => HOMES.map((h) => [h, brier(ss.flatMap((s) => preds(s, h)))]).sort((a, b) => a[1] - b[1])[0][0];
/** Average gain per game, with the range 95% of resamples fall in. */
function gain(a: Pred[], b: Pred[]) {
  const d = a.map((r, i) => (r.p - r.y) ** 2 - (b[i].p - b[i].y) ** 2);
  const rand = seededRandom(1);
  const ms = Array.from({ length: 2000 }, () => mean(d.map(() => d[Math.floor(rand() * d.length)]))).sort((x, y) => x - y);
  return `${mean(d).toFixed(4)} (${ms[50].toFixed(4)} to ${ms[1949].toFixed(4)})`;
}
const compare = (what: string, a: Pred[], b: Pred[], from: number, to: number) =>
  console.log(`  ${what}: ${a.length} games, Brier ${brier(a).toFixed(4)} at ${from} → ${brier(b).toFixed(4)} at ${to}, gain ${gain(a, b)}, log loss ${logLoss(a).toFixed(4)} → ${logLoss(b).toFixed(4)}`);

const OLD = 100; // FiveThirtyEight's bonus, which the site used until December 2026
console.log(`Home bonus (the site uses ${HOME_ADV})`);
for (const test of done) {
  const tuned = bestHome(done.filter((s) => s !== test));
  compare(`tuned on the other season, tested on ${label(test)}`, preds(test, OLD), preds(test, tuned), OLD, tuned);
}
const both = bestHome(done);
for (const s of seasons.filter((x) => !x.complete && x.games.some(isFinal))) compare(`tuned on completed seasons, tested on ${label(s)}`, preds(s, OLD), preds(s, both), OLD, both);
compare('tuned on completed seasons, tested on playoff games', done.flatMap((s) => playoffPreds(s, OLD)), done.flatMap((s) => playoffPreds(s, both)), OLD, both);
for (const s of seasons) {
  const p = preds(s, HOME_ADV);
  if (p.length) console.log(`  ${label(s)}: home teams given ${(mean(p.map((r) => r.p)) * 100).toFixed(1)}% on average, won ${(mean(p.map((r) => r.y)) * 100).toFixed(1)}%`);
}

// 2. Season simulations from seven points in each completed season.
console.log(`\nRating uncertainty (the site uses ${RATING_NOISE})`);
for (const s of done) {
  const elo = runElo(s.games, start(s, HOME_ADV));
  const finals = s.games.filter(isFinal);
  const made = new Set(s.playoffs.flatMap((g) => [g.home.team.id, g.away.team.id]));
  const ids = [...s.conferences.keys()];
  const at = new Map(ids.map((id, i) => [id, i]));
  console.log(`  ${label(s)} (lower CRPS and Brier are better; 80% of win totals should land inside the 80% range)`);
  for (const noise of NOISES) {
    const crps: number[] = [];
    const inside: number[] = [];
    const odds: number[] = [];
    for (const q of CHECKPOINTS) {
      const t = Date.parse(finals[Math.floor(q * finals.length)].date) - GAME_LENGTH;
      const ratings = ratingsAt(elo, t - GAME_LENGTH);
      const o = simulate(s.games, s.conferences, ratings, SIMS, seededRandom(7), { asOf: t, noise });
      for (const id of ids) odds.push((o.get(id)!.playoffs - (made.has(id) ? 1 : 0)) ** 2, (o.get(id)!.top6 - (s.seeds.get(id)! <= 6 ? 1 : 0)) ** 2);
      // Each team's spread of final win totals against the real one.
      const base = new Float64Array(ids.length);
      const real = new Float64Array(ids.length);
      const left: number[] = [];
      for (const g of finals.filter(countsInStandings)) {
        const [h, a] = [at.get(g.home.team.id)!, at.get(g.away.team.id)!];
        real[homeWon(g) ? h : a]++;
        if (Date.parse(g.date) + GAME_LENGTH <= t) base[homeWon(g) ? h : a]++;
        else left.push(h, a);
      }
      const rand = seededRandom(11);
      const counts = ids.map(() => new Float64Array(83));
      for (let k = 0; k < SIMS; k++) {
        const level = ids.map((id) => 10 ** (((ratings.get(id) ?? ELO_MEAN) + noise * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand())) / 400));
        const wins = base.slice();
        for (let j = 0; j < left.length; j += 2) {
          const x = level[left[j]] * 10 ** (HOME_ADV / 400);
          wins[rand() * (x + level[left[j + 1]]) < x ? left[j] : left[j + 1]]++;
        }
        wins.forEach((w, i) => counts[i][w]++);
      }
      counts.forEach((c, i) => {
        let cdf = 0;
        let score = 0;
        let below = 0;
        c.forEach((n, w) => {
          cdf += n / SIMS;
          score += (cdf - (w >= real[i] ? 1 : 0)) ** 2;
          if (w <= real[i]) below += (w < real[i] ? 1 : 0.5) * (n / SIMS);
        });
        crps.push(score);
        inside.push(below >= 0.1 && below <= 0.9 ? 1 : 0);
      });
    }
    console.log(`    ${String(noise).padStart(3)} points: win totals CRPS ${mean(crps).toFixed(3)}, ${Math.round(mean(inside) * 100)}% inside the 80% range; playoff and top-six Brier ${mean(odds).toFixed(4)}`);
  }
}

// 3. Missing players: each game's chances shifted by the expected line-up's value next to the usual one.
const VALUES = [0, 2, 3, 4, 5, 6, 7, 8, 10];
/** The daily job's injury reports, oldest first, from this file's git history (a shallow clone has only the latest). */
function savedReports(year: number): { at: string; injuries: Injury[] }[] {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
  const file = `src/data/season-${year}.json`;
  try {
    const out = git('log', '--format=%H', '--', file).trim().split('\n').flatMap((h) => {
      const s = JSON.parse(git('show', `${h}:${file}`)) as SeasonSnapshot;
      return s.injuries?.length && s.generatedAt ? [{ at: s.generatedAt, injuries: s.injuries }] : [];
    });
    return out.sort((a, b) => a.at.localeCompare(b.at));
  } catch {
    return [];
  }
}
/** Seen in 2026-27: how the report (out, day-to-day, not listed) looks for players who do and don't end up playing. */
const LISTED = { played: { last: [0, 0.022], missed: [0, 0.4] }, absent: { last: [0.335, 0.59], missed: [0.86, 0.94] } };
interface LinePred extends Pred {
  /** Value of the line-up next to the usual one, home minus away: who really played, and what a report would have said. */
  actual: number;
  report: number;
}
function lineupPreds(s: Season, { reports, seed = 1 }: { reports?: { at: string; injuries: Injury[] }[]; seed?: number } = {}) {
  const lines = JSON.parse(readFileSync(`src/data/lines-${s.year}.json`, 'utf8')) as SeasonLines;
  const before = new Map(runElo(s.games, start(s, HOME_ADV)).predictions.map((x) => [x.game.id, x]));
  const t = new LineupTracker(lines.ids);
  const rand = seededRandom(seed);
  const out: LinePred[] = [];
  const seen = { 'day-to-day': [0, 0], 'out, due back': [0, 0], out: [0, 0] };
  for (const g of lines.games.filter((x) => x[2] === 2).sort((a, b) => a[1].localeCompare(b[1]))) {
    const injuries = reports?.filter((r) => r.at <= new Date(g[1]).toISOString()).at(-1)?.injuries;
    const side = (home: number, team: string) => {
      const on = new Set(g[6].filter((l) => l[L.home] === home && l[L.min] > 0).map((l) => lines.ids[l[L.p]]));
      const usual = t.usual(team);
      if (usual == null) return { actual: 0, report: 0, known: false };
      const last = t.games(team).at(-1)!;
      const listed = new Map((injuries ?? []).filter((i) => i.teamId === team).map((i) => [i.athleteId, i]));
      const mine = new Set([...t.games(team).slice(-GONE_AFTER).flatMap((x) => [...x]), ...listed.keys()].filter((id) => t.teamOf.get(id) === team));
      let actual = 0;
      let report = 0;
      for (const id of new Set([...mine, ...on])) {
        const v = t.value(id);
        if (!v) continue;
        if (on.has(id)) actual += v;
        const i = listed.get(id);
        if (reports) {
          const p = i ? chanceToPlay(i, g[1]) : 1;
          if (mine.has(id)) report += v * p;
          if (i) {
            const row = seen[p === DAY_TO_DAY ? 'day-to-day' : p === DUE_BACK ? 'out, due back' : 'out'];
            row[0]++;
            if (on.has(id)) row[1]++;
          }
        } else {
          const [isOut, isDoubt] = LISTED[on.has(id) ? 'played' : 'absent'][last.has(id) ? 'last' : 'missed'];
          const r = rand();
          report += v * (r < isOut ? 0 : r < isDoubt ? DAY_TO_DAY : 1);
        }
      }
      return { actual: actual - usual, report: report - usual, known: true };
    };
    const [h, a] = [side(1, g[3]), side(0, g[4])];
    const p = before.get(g[0]);
    if (p && h.known && a.known && (!reports || injuries)) out.push({ p: p.pHome, y: homeWon(p.game), actual: h.actual - a.actual, report: h.report - a.report });
    t.add(g);
  }
  return { preds: out, seen };
}
const shifted = (x: LinePred[], by: 'actual' | 'report', elo: number): Pred[] => x.map((r) => ({ p: 1 / (1 + (1 / r.p - 1) * 10 ** ((-elo * r[by]) / 400)), y: r.y }));
const bestValue = (draws: LinePred[][], by: 'actual' | 'report') => VALUES.map((v) => [v, mean(draws.map((x) => brier(shifted(x, by, v))))]).sort((a, b) => a[1] - b[1])[0][0];
/** One prediction set per draw of the made-up reports, scored as the average of the draws so luck in the drawing evens out. */
const DRAWS = 8;
const averaged = (draws: Pred[][]): Pred[] => draws[0].map((r, i) => ({ p: Math.abs(r.y - Math.sqrt(mean(draws.map((x) => (x[i].p - x[i].y) ** 2)))), y: r.y }));
console.log(`\nMissing players (the site uses ${VALUE_ELO} rating points for each point of player value)`);
const full = done.filter((s) => existsSync(`src/data/lines-${s.year}.json`)).map((s) => ({ s, draws: Array.from({ length: DRAWS }, (_, i) => lineupPreds(s, { seed: i + 1 }).preds) }));
for (const [by, what] of [['actual', 'knowing exactly who plays'], ['report', 'knowing what an injury report would']] as const) {
  for (const test of full) {
    const tuned = bestValue(full.filter((o) => o !== test).flatMap((o) => o.draws), by);
    compare(`${what}, tuned on the other season, tested on ${label(test.s)}`, test.draws[0], averaged(test.draws.map((x) => shifted(x, by, tuned))), 0, tuned);
  }
}
for (const s of seasons.filter((x) => !x.complete)) {
  const reports = savedReports(s.year);
  if (reports.length < 10) {
    console.log(`  ${label(s)}: only ${reports.length} saved injury reports here; run git fetch --unshallow to test on all of them`);
    continue;
  }
  const { preds: x, seen } = lineupPreds(s, { reports });
  compare(`with ${label(s)}'s real pre-game injury reports`, x, shifted(x, 'report', VALUE_ELO), 0, VALUE_ELO);
  console.log(`  on those reports, how many played: ${Object.entries(seen).map(([k, [n, p]]) => `${k} ${p} of ${n} (${Math.round((p / n) * 100)}%)`).join(', ')}`);
}
