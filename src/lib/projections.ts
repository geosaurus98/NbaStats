// Elo power ratings and Monte Carlo season projections.
import type { Game } from '../api/types';
import { countsInStandings, isFinal, isPlayIn } from './league';

export const ELO_MEAN = 1505;
const K = 20;
/**
 * Rating points the home team gets. Tuned on 2024-25 and 2025-26 and checked on
 * games it wasn't tuned on (see "How the model is tested" in the README).
 */
export const HOME_ADV = 40;
/** Roughly how many Elo points one point of margin is worth (FiveThirtyEight). */
export const ELO_PER_POINT = 28;
/**
 * How far off a rating can be, in rating points (one standard deviation): a team's
 * true level isn't known exactly, and it changes with injuries and trades. Each
 * simulated season shifts every team by its own random amount of this size.
 */
export const RATING_NOISE = 80;
const CARRY = 0.75; // keep 75% of last season's distance from the mean

export function winProb(homeElo: number, awayElo: number, homeAdv = HOME_ADV): number {
  return 1 / (1 + 10 ** (-(homeElo + homeAdv - awayElo) / 400));
}

export interface EloPoint {
  t: number; // ms timestamp
  rating: number;
}

export interface EloRun {
  ratings: Map<string, number>;
  history: Map<string, EloPoint[]>;
  /** Pre-game home win probability for each finished game. */
  predictions: { game: Game; pHome: number }[];
}

/** Next season's starting ratings: pulled a quarter of the way back to the mean. */
export function carryOver(ratings: Map<string, number>): Map<string, number> {
  return new Map([...ratings].map(([id, r]) => [id, ELO_MEAN + (r - ELO_MEAN) * CARRY]));
}

/** Runs Elo over finished games in date order (FiveThirtyEight-style margin multiplier). */
export function runElo(games: Game[], initial = new Map<string, number>(), homeAdv = HOME_ADV): EloRun {
  const ratings = new Map(initial);
  const history = new Map<string, EloPoint[]>();
  const predictions: EloRun['predictions'] = [];
  const get = (id: string) => ratings.get(id) ?? ELO_MEAN;
  const sorted = games.filter(isFinal).sort((a, b) => a.date.localeCompare(b.date));
  const t0 = sorted.length ? Date.parse(sorted[0].date) - 864e5 : 0;
  for (const id of new Set(sorted.flatMap((g) => [g.home.team.id, g.away.team.id]))) history.set(id, [{ t: t0, rating: get(id) }]);

  for (const g of sorted) {
    const h = g.home.team.id;
    const a = g.away.team.id;
    const rh = get(h);
    const ra = get(a);
    const p = winProb(rh, ra, homeAdv);
    predictions.push({ game: g, pHome: p });
    const margin = (g.home.score ?? 0) - (g.away.score ?? 0);
    const homeWon = margin > 0;
    const winnerDiff = homeWon ? rh + homeAdv - ra : ra - rh - homeAdv;
    const mult = (Math.abs(margin) + 3) ** 0.8 / (7.5 + 0.006 * winnerDiff);
    const shift = K * mult * ((homeWon ? 1 : 0) - p);
    ratings.set(h, rh + shift);
    ratings.set(a, ra - shift);
    const t = Date.parse(g.date);
    history.get(h)!.push({ t, rating: rh + shift });
    history.get(a)!.push({ t, rating: ra - shift });
  }
  return { ratings, history, predictions };
}

/** Rating of each team as of time `t` (ms), from an Elo history. */
export function ratingsAt(run: EloRun, t: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const [id, pts] of run.history) {
    let r = pts[0].rating;
    for (const p of pts) {
      if (p.t > t) break;
      r = p.rating;
    }
    out.set(id, r);
  }
  return out;
}

export interface TeamOdds {
  teamId: string;
  avgWins: number;
  top6: number;
  playIn: number;
  playoffs: number;
  round2: number;
  confFinals: number;
  finals: number;
  champion: number;
}

/** Games the team with home court plays at home in a 2-2-1-1-1 best-of-seven. */
export const HOME_GAMES = [true, true, false, false, true, false, true];

export interface SimulateOptions {
  /** Only games tipped off this long (ms) or more before this time keep their real results. */
  asOf?: number;
  /** Rating uncertainty (one standard deviation, in rating points). */
  noise?: number;
  /** Final regular-season seeds, used once every regular-season game is played. */
  seeds?: Map<string, number>;
  /** Play-in and playoff games: finished ones keep their real results. */
  postseason?: Game[];
}

/** A game that started less than this long ago counts as unfinished when odds are worked out for a past moment. */
export const GAME_LENGTH = 3 * 36e5;

interface Real {
  /** The team that hosted game 1 (it has home court). */
  host: number;
  wins: Map<number, number>;
}

/** Real play-in and playoff results, looked up by pair of teams. */
function realResults(postseason: Game[], index: Map<string, number>, over: (g: Game) => boolean) {
  const n = index.size;
  const key = (a: number, b: number) => (a < b ? a * n + b : b * n + a);
  const series = new Map<number, Real>();
  const playIn = new Map<number, number>();
  const openers: [number, number][] = [];
  for (const g of [...postseason].sort((a, b) => a.date.localeCompare(b.date))) {
    const h = index.get(g.home.team.id);
    const a = index.get(g.away.team.id);
    if (h == null || a == null) continue;
    const winner = over(g) ? ((g.home.score ?? 0) > (g.away.score ?? 0) ? h : a) : undefined;
    if (isPlayIn(g)) {
      if (!openers.some((o) => o.includes(h) || o.includes(a))) openers.push([h, a]);
      if (winner != null) playIn.set(key(h, a), winner);
      continue;
    }
    const s = series.get(key(h, a)) ?? { host: h, wins: new Map([[h, 0], [a, 0]]) };
    if (winner != null && s.wins.get(winner)! < 4) s.wins.set(winner, s.wins.get(winner)! + 1);
    series.set(key(h, a), s);
  }
  return { key, series, playIn, openers };
}

/**
 * Simulates the rest of the regular season, the play-in and the playoffs.
 * Finished games keep their real results; the rest are simulated with the given
 * ratings, each shifted by a random amount per simulated season (`noise`). Ties
 * in the standings break at random until the final seeds are known.
 */
export function simulate(
  games: Game[],
  conferences: Map<string, string>,
  ratings: Map<string, number>,
  sims: number,
  rand: () => number,
  { asOf = Infinity, noise = RATING_NOISE, seeds, postseason = [] }: SimulateOptions = {},
): Map<string, TeamOdds> {
  const teams = [...conferences.keys()];
  const n = teams.length;
  const index = new Map(teams.map((id, i) => [id, i]));
  const over = (g: Game) => isFinal(g) && (asOf === Infinity || Date.parse(g.date) + GAME_LENGTH <= asOf);
  const base = new Float64Array(n);
  const left: number[] = []; // home, away, home, away…
  for (const g of games) {
    const h = index.get(g.home.team.id);
    const a = index.get(g.away.team.id);
    if (h == null || a == null || !countsInStandings(g)) continue;
    if (over(g)) base[(g.home.score ?? 0) > (g.away.score ?? 0) ? h : a]++;
    else left.push(h, a);
  }
  const confs = [...new Set(conferences.values())].map((c) => teams.flatMap((id, i) => (conferences.get(id) === c ? [i] : [])));

  // Once the regular season is over the seeds and the bracket so far are facts.
  const known = left.length === 0 && games.length > 0;
  const real = realResults(known ? postseason : [], index, over);
  const seedOf = (i: number) => (known ? seeds?.get(teams[i]) : undefined);
  const fixed = confs.map((members) => {
    if (!known || !members.every((i) => seedOf(i) != null)) return undefined;
    const order = [...members].sort((x, y) => seedOf(x)! - seedOf(y)!);
    // The play-in's own pairings say who was 7th to 10th (seeds move once it's played).
    const mine = real.openers.filter(([h]) => members.includes(h));
    if (order.length >= 10 && mine.length === 2) {
      mine.sort((x, y) => Math.max(base[y[0]], base[y[1]]) - Math.max(base[x[0]], base[x[1]]) || Math.min(...x.map((i) => seedOf(i)!)) - Math.min(...y.map((i) => seedOf(i)!)));
      order.splice(6, 4, ...mine[0], ...mine[1]);
    }
    // Every first-round series known: that is the bracket (1-8, 4-5, 3-6, 2-7).
    const lowSeed = order.slice(0, 4).map((hi) => {
      const s = [...real.series].filter(([, r]) => r.wins.has(hi) && [...r.wins.keys()].every((i) => members.includes(i)));
      const opp = s.length ? [...s[0][1].wins.keys()].find((i) => i !== hi) : undefined;
      return opp;
    });
    const [o1, o2, o3, o4] = lowSeed;
    const bracket = o1 != null && o2 != null && o3 != null && o4 != null && new Set([...order.slice(0, 4), ...lowSeed]).size === 8 ? [order[0], order[1], order[2], order[3], o4, o3, o2, o1] : undefined;
    return { order, bracket };
  });

  const tally = { avgWins: new Float64Array(n), top6: new Float64Array(n), playIn: new Float64Array(n), playoffs: new Float64Array(n), round2: new Float64Array(n), confFinals: new Float64Array(n), finals: new Float64Array(n), champion: new Float64Array(n) };
  const rating = teams.map((id) => ratings.get(id) ?? ELO_MEAN);
  // Strength on a scale where P(home wins) = s(home)·edge / (s(home)·edge + s(away)): the same as winProb.
  const strength = new Float64Array(n);
  const edge = 10 ** (HOME_ADV / 400);
  const wins = new Float64Array(n);
  const jitter = new Float64Array(n);
  const place = new Int32Array(n);
  const homeWins = (h: number, a: number) => rand() * (strength[h] * edge + strength[a]) < strength[h] * edge;
  const playGame = (h: number, a: number) => (real.playIn.get(real.key(h, a)) ?? (homeWins(h, a) ? h : a));
  /** Best-of-seven, carrying on from the real score if the series has started. */
  const playSeries = (high: number, low: number) => {
    const r = real.series.get(real.key(high, low));
    const [hi, lo] = r && r.host === low ? [low, high] : [high, low];
    let w = r?.wins.get(hi) ?? 0;
    let l = r?.wins.get(lo) ?? 0;
    while (w < 4 && l < 4) {
      if (HOME_GAMES[w + l] ? homeWins(hi, lo) : !homeWins(lo, hi)) w++;
      else l++;
    }
    return w === 4 ? hi : lo;
  };

  for (let s = 0; s < sims; s++) {
    for (let i = 0; i < n; i++) {
      strength[i] = 10 ** ((rating[i] + (noise ? noise * gaussian(rand) : 0)) / 400);
      wins[i] = base[i];
      jitter[i] = rand();
    }
    for (let k = 0; k < left.length; k += 2) wins[homeWins(left[k], left[k + 1]) ? left[k] : left[k + 1]]++;
    const champs: number[] = [];
    confs.forEach((members, c) => {
      const seeded = fixed[c]?.order ?? [...members].sort((x, y) => wins[y] - wins[x] || jitter[y] - jitter[x]);
      seeded.forEach((i, k) => {
        if (k < 6) tally.top6[i]++;
        else if (k < 10) tally.playIn[i]++;
      });
      if (seeded.length < 10) return;
      let bracket = fixed[c]?.bracket;
      if (!bracket) {
        // Play-in: 7v8 winner is the 7 seed; loser hosts the 9v10 winner for the 8 seed.
        const [s7, s8, s9, s10] = seeded.slice(6, 10);
        const seed7 = playGame(s7, s8);
        const seed8 = playGame(seed7 === s7 ? s8 : s7, playGame(s9, s10));
        bracket = [...seeded.slice(0, 6), seed7, seed8];
      }
      bracket.forEach((i, k) => {
        tally.playoffs[i]++;
        place[i] = k;
      });
      const b = bracket;
      const play = (x: number, y: number) => (place[x] < place[y] ? playSeries(x, y) : playSeries(y, x));
      const r1 = [play(b[0], b[7]), play(b[3], b[4]), play(b[2], b[5]), play(b[1], b[6])];
      for (const i of r1) tally.round2[i]++;
      const r2 = [play(r1[0], r1[1]), play(r1[2], r1[3])];
      for (const i of r2) tally.confFinals[i]++;
      const champ = play(r2[0], r2[1]);
      tally.finals[champ]++;
      champs.push(champ);
    });
    if (champs.length === 2) {
      const [x, y] = champs;
      tally.champion[wins[x] > wins[y] || (wins[x] === wins[y] && jitter[x] >= jitter[y]) ? playSeries(x, y) : playSeries(y, x)]++;
    }
    for (let i = 0; i < n; i++) tally.avgWins[i] += wins[i];
  }
  return new Map(
    teams.map((id, i) => {
      const o = { teamId: id } as TeamOdds;
      for (const k of Object.keys(tally) as (keyof typeof tally)[]) o[k] = tally[k][i] / sims;
      return [id, o];
    }),
  );
}

/** A random draw from the standard normal distribution (Box-Muller). */
const gaussian = (rand: () => number) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

/**
 * The Elo change that adds `wins` over `games` games. Near an even matchup one
 * Elo point is worth about 0.144% of win chance (ln 10 / 1600), so a player
 * worth 0.1 wins a game is about 70 points. Capped at ±250.
 */
export function eloForWins(wins: number, games: number): number {
  if (games <= 0) return 0;
  const d = wins / games / (Math.LN10 / 1600);
  return Math.max(-250, Math.min(250, d));
}

/** Regular-season games each team still has to play. */
export function gamesLeft(games: Game[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const g of games) {
    if (isFinal(g) || !countsInStandings(g)) continue;
    for (const id of [g.home.team.id, g.away.team.id]) out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

/**
 * A player's Win Shares per game, shrunk towards zero while the sample is
 * small (× games / (games + 10)), so a hot first week doesn't swing the odds.
 */
export const steadyWsPerGame = (ws: number, games: number) => (games > 0 ? (ws / games) * (games / (games + 10)) : 0);
