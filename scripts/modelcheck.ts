// Tests the prediction model on games it wasn't tuned on, from the bundled
// seasons (no downloads, writes nothing). Run it before and after changing
// anything in src/lib/projections.ts, and keep a change only if it scores
// better on the season it wasn't tuned on.
//   npx tsx scripts/modelcheck.ts
import { readdirSync, readFileSync } from 'node:fs';
import { expandGame, type SeasonSnapshot } from '../src/api/snapshot';
import type { Game } from '../src/api/types';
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
