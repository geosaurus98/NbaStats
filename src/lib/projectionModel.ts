// The projection model: Elo ratings from the season's games (seeded from last
// season's final ratings) and thousands of simulated finishes. Kept apart from
// the Projections page so the pages that only need the numbers don't load it.
import { fetchLeagueGames, fetchStandings } from '../api/espn';
import type { Conference, Game, TeamRef } from '../api/types';
import { seededRandom } from './games';
import { runElo, simulate, type EloRun, type TeamOdds } from './projections';
import { startingElo } from './teamContext';

export const SIMS = 2000;

export interface Model {
  teams: TeamRef[];
  standings: Conference[];
  conferences: Map<string, string>;
  games: Game[];
  elo: EloRun;
  odds: Map<string, TeamOdds>;
  /** Ratings going into the season (last season's, pulled towards the mean). */
  start: Map<string, number>;
}

/** Elo for a season, seeded from the previous season's final ratings when we have it. */
export async function buildModel(season: number, sims = SIMS): Promise<Model> {
  const [league, standings, start] = await Promise.all([fetchLeagueGames(season, 2), fetchStandings(season), startingElo(season)]);
  // Let the page paint before the heavy work (ratings, then thousands of simulated seasons).
  await new Promise((r) => setTimeout(r, 0));
  const elo = runElo(league.games, start);
  const conferences = new Map<string, string>();
  for (const c of standings) for (const r of c.rows) conferences.set(r.team.id, c.name);
  await new Promise((r) => setTimeout(r, 0));
  const odds = simulate(league.games, conferences, elo.ratings, sims, seededRandom(season));
  return { teams: league.teams, standings, conferences, games: league.games, elo, odds, start };
}

