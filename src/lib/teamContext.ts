// Shared bits for team-focused pages (game previews, the team hub): current
// Elo ratings, recent form, head-to-head and team leaders.
import { fetchInjuries, fetchLeagueGames, loadSnapshot, seasonSnapshot } from '../api/espn';
import type { Game } from '../api/types';
import { injuriesCount, lineupShift } from './availability';
import { P } from './boxTotals';
import { countsInStandings, isFinal } from './league';
import { carryOver, ELO_MEAN, ELO_PER_POINT, HOME_ADV, runElo, winProb } from './projections';
import { SEASONS } from './seasons';

const eloCache = new Map<number, Promise<Map<string, number>>>();

/**
 * Each team's Elo going into a season: last season's final ratings carried over at 75%.
 * The snapshot has them worked out already, so last season's games needn't load.
 */
export async function startingElo(season: number): Promise<Map<string, number>> {
  await loadSnapshot(season);
  const baked = seasonSnapshot(season)?.startElo;
  if (baked) return new Map(Object.entries(baked));
  if (!SEASONS.some((s) => s.year === season - 1)) return new Map();
  const prev = await fetchLeagueGames(season - 1, 2).catch(() => undefined);
  return prev ? carryOver(runElo(prev.games).ratings) : new Map();
}

/** Each team's current Elo, playoff games included once they start. */
export function seasonElo(season: number): Promise<Map<string, number>> {
  if (!eloCache.has(season)) {
    eloCache.set(
      season,
      (async () => {
        const [{ games }, playoffs, start] = await Promise.all([fetchLeagueGames(season, 2), fetchLeagueGames(season, 3).catch(() => ({ games: [] })), startingElo(season)]);
        return runElo([...games, ...playoffs.games], start).ratings;
      })(),
    );
  }
  return eloCache.get(season)!;
}

export interface Prediction {
  homeWin: number;
  /** Expected home margin in points (negative = away favoured). */
  margin: number;
}

export function predict(ratings: Map<string, number>, homeId: string, awayId: string): Prediction {
  const h = ratings.get(homeId) ?? ELO_MEAN;
  const a = ratings.get(awayId) ?? ELO_MEAN;
  return { homeWin: winProb(h, a), margin: (h + HOME_ADV - a) / ELO_PER_POINT };
}

export interface GamePick extends Prediction {
  /** Close regular-season games: rating points each side gains or loses from who's missing, and the pick without that. */
  injuries?: { home: number; away: number; before: Prediction };
}

/**
 * The model's pick for upcoming games, one source for every page: the teams'
 * ratings, plus the injury report for regular-season games in the next two days.
 */
export async function gamePicker(season: number, ratings: Map<string, number>): Promise<(g: Game) => GamePick> {
  const snap = await loadSnapshot(season);
  if (!snap?.availability) return (g) => predict(ratings, g.home.team.id, g.away.team.id);
  const [report, { games }] = await Promise.all([fetchInjuries().catch(() => []), fetchLeagueGames(season, 2)]);
  const regular = new Set(games.map((g) => g.id));
  return (g) => {
    const [h, a] = [g.home.team.id, g.away.team.id];
    const before = predict(ratings, h, a);
    if (!report.length || !regular.has(g.id) || !injuriesCount(g)) return before;
    const [home, away] = [h, a].map((id) => lineupShift(snap, report, id, g.date));
    if (home == null || away == null) return before;
    const shifted = new Map(ratings).set(h, (ratings.get(h) ?? ELO_MEAN) + home).set(a, (ratings.get(a) ?? ELO_MEAN) + away);
    return { ...predict(shifted, h, a), injuries: { home, away, before } };
  };
}

const played = (games: Game[]) => games.filter((g) => isFinal(g) && countsInStandings(g) && !(g.home.score === 0 && g.away.score === 0));

/** A team's finished games, oldest first. */
export function teamGames(games: Game[], teamId: string): Game[] {
  return played(games)
    .filter((g) => g.home.team.id === teamId || g.away.team.id === teamId)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface Result {
  game: Game;
  won: boolean;
  us: number;
  them: number;
  oppId: string;
  home: boolean;
}

export function results(games: Game[], teamId: string): Result[] {
  return teamGames(games, teamId).map((g) => {
    const home = g.home.team.id === teamId;
    const us = (home ? g.home.score : g.away.score) ?? 0;
    const them = (home ? g.away.score : g.home.score) ?? 0;
    return { game: g, won: us > them, us, them, oppId: home ? g.away.team.id : g.home.team.id, home };
  });
}

/** This season's meetings between two teams, oldest first. */
export function headToHead(games: Game[], a: string, b: string): Game[] {
  return teamGames(games, a).filter((g) => g.home.team.id === b || g.away.team.id === b);
}

export interface TeamLeader {
  id: string;
  name: string;
  gp: number;
  ppg: number;
  rpg: number;
  apg: number;
}

/** A team's players by points per game this season (from the daily box-score totals). */
export function teamLeaders(season: number, teamId: string, top = 5): TeamLeader[] {
  const snap = seasonSnapshot(season);
  const rows = snap?.box?.['2']?.players.filter((r) => r[1] === teamId && (r[P.gp] as number) > 0) ?? [];
  return rows
    .map((r) => {
      const g = r[P.gp] as number;
      const v = (k: keyof typeof P) => (r[P[k]] as number) / g;
      return { id: r[0], name: snap?.players?.[r[0]] ?? r[0], gp: g, ppg: v('pts'), rpg: v('oreb') + v('dreb'), apg: v('ast') };
    })
    .sort((a, b) => b.ppg * Math.min(1, b.gp / 3) - a.ppg * Math.min(1, a.gp / 3))
    .slice(0, top);
}
