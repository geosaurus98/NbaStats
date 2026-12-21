import { describe, expect, it } from 'vitest';
import type { Conference, Game } from '../api/types';
import { expandGame, type SeasonSnapshot } from '../api/snapshot';
import s2026 from '../data/season-2026.json';
import { seededRandom } from './games';
import { buildBracket } from './league';
import { standingsLookups } from './projectionModel';
import { runElo, simulate, type SimulateOptions } from './projections';
import { seriesProb } from './playoffMode';

import { eloForWins } from './projections';
describe('Elo for wins', () => {
  it('turns wins into rating points', () => {
    expect(eloForWins(0, 10)).toBe(0);
    expect(eloForWins(5, 50)).toBeCloseTo(69.5, 0);
    expect(eloForWins(-40, 40)).toBe(-250);
    expect(eloForWins(3, 0)).toBe(0);
  });
});

const snap = s2026 as unknown as SeasonSnapshot;
const teams = new Map(snap.teams.map((t) => [t.id, t]));
const id = (abbr: string) => snap.teams.find((t) => t.abbr === abbr)!.id;
const all = (type: string) => snap.games[type].filter((c) => !(c[4] === 0 && c[5] === 0)).map((c) => expandGame(c, teams));
const regular = all('2');
const playoffs = all('3');
const { seeds, conferences } = standingsLookups(snap.standings as Conference[]);
const elo = runElo(regular);
const run = (opts: SimulateOptions, sims = 400) => simulate(regular, conferences, elo.ratings, sims, seededRandom(1), opts);
const until = (day: string) => playoffs.filter((g) => g.date < day);
const sum = (odds: ReturnType<typeof run>, k: 'playoffs' | 'round2' | 'confFinals' | 'finals' | 'champion') => [...odds.values()].reduce((a, o) => a + o[k], 0);

describe('season simulation', () => {
  it('hands out exactly 16 playoff places and one title', () => {
    const odds = simulate(regular, conferences, elo.ratings, 200, seededRandom(1), { asOf: Date.parse(regular[600].date) });
    expect(sum(odds, 'playoffs')).toBeCloseTo(16, 6);
    expect(sum(odds, 'round2')).toBeCloseTo(8, 6);
    expect(sum(odds, 'confFinals')).toBeCloseTo(4, 6);
    expect(sum(odds, 'finals')).toBeCloseTo(2, 6);
    expect(sum(odds, 'champion')).toBeCloseTo(1, 6);
  });

  it('spreads the odds when ratings are uncertain', () => {
    const at = Date.parse(regular[600].date);
    const best = (noise: number) => Math.max(...[...simulate(regular, conferences, elo.ratings, 1000, seededRandom(1), { asOf: at, noise }).values()].map((o) => o.champion));
    expect(best(80)).toBeLessThan(best(0));
  });

  it('ignores games that had not finished at the time asked about', () => {
    const g = regular[600];
    const tip = Date.parse(g.date);
    const flipped = regular.map((x) => (x === g ? { ...x, home: { ...x.home, score: x.away.score }, away: { ...x.away, score: x.home.score } } : x));
    const odds = (games: Game[], asOf: number) => simulate(games, conferences, new Map(), 50, seededRandom(1), { asOf }).get(g.home.team.id)!.avgWins;
    expect(odds(flipped, tip + 36e5)).toBe(odds(regular, tip + 36e5));
    expect(Math.abs(odds(flipped, tip + 4 * 36e5) - odds(regular, tip + 4 * 36e5))).toBeGreaterThan(0);
  });
});

describe('odds during the playoffs', () => {
  it('uses the real first-round pairings', () => {
    const odds = run({ seeds, postseason: playoffs.map((g) => ({ ...g, home: { ...g.home, score: undefined }, away: { ...g.away, score: undefined }, state: 'pre' as const })) });
    const field = new Set(playoffs.flatMap((g) => [g.home.team.id, g.away.team.id]));
    for (const [t, o] of odds) expect(o.playoffs).toBe(field.has(t) ? 1 : 0);
  });

  it('gives knocked-out teams no chance and matches the series odds', () => {
    const finals = playoffs.filter((g) => conferences.get(g.home.team.id) !== conferences.get(g.away.team.id)).sort((a, b) => a.date.localeCompare(b.date));
    const played = until(finals[2].date); // two games into the Finals
    const odds = run({ seeds, postseason: played }, 6000);
    const [ny, sa] = [id('NY'), id('SA')];
    expect(odds.get(ny)!.finals).toBe(1);
    expect(odds.get(sa)!.finals).toBe(1);
    expect(odds.get(ny)!.champion + odds.get(sa)!.champion).toBeCloseTo(1, 6);
    for (const [t, o] of odds) if (t !== ny && t !== sa) expect(o.champion).toBe(0);
    const s = buildBracket(played, seeds, conferences).find((x) => x.round === 4)!;
    const nyFirst = s.teams[0].id === ny;
    const wins = nyFirst ? s.wins : [s.wins[1], s.wins[0]];
    const p = seriesProb(elo.ratings.get(ny)!, elo.ratings.get(sa)!, finals[0].home.team.id === ny, wins[0], wins[1]);
    expect(Math.abs(odds.get(ny)!.champion - p)).toBeLessThan(0.03);
  });

  it('crowns the real champion once the Finals are over', () => {
    const odds = run({ seeds, postseason: playoffs });
    expect(odds.get(id('NY'))!.champion).toBe(1);
    expect(sum(odds, 'champion')).toBeCloseTo(1, 6);
  });

  it('follows the play-in results, even after the seeds have been updated', () => {
    // Final East seeds: 7 PHI, 8 ORL, 9 CHA, 10 MIA. Say PHI beat ORL, MIA beat CHA and MIA then beat ORL.
    const at = (n: number, home: string, away: string, hs?: number, as?: number) =>
      ({ id: `p${n}`, date: `2026-04-1${3 + n}T23:00Z`, state: hs == null ? 'pre' : 'post', note: 'Play-In', broadcasts: [], home: { team: teams.get(id(home))!, score: hs }, away: { team: teams.get(id(away))!, score: as } }) as unknown as Game;
    const games = [at(1, 'PHI', 'ORL', 110, 100), at(1, 'CHA', 'MIA', 99, 101), at(3, 'ORL', 'MIA', 90, 100)];
    const field = (postseason: Game[], s = seeds) => run({ seeds: s, postseason }, 200);
    const two = field(games.slice(0, 2));
    expect(two.get(id('PHI'))!.playoffs).toBe(1);
    expect(two.get(id('CHA'))!.playoffs).toBe(0);
    expect(two.get(id('ORL'))!.playoffs + two.get(id('MIA'))!.playoffs).toBeCloseTo(1, 6);
    const moved = new Map(seeds).set(id('MIA'), 8).set(id('ORL'), 9).set(id('CHA'), 10);
    for (const s of [seeds, moved]) {
      const done = field(games, s);
      expect(done.get(id('MIA'))!.playoffs).toBe(1);
      expect(done.get(id('ORL'))!.playoffs).toBe(0);
    }
  });
});
