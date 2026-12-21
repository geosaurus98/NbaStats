// The projection model: Elo ratings from the season's games (seeded from last
// season's final ratings) and thousands of simulated finishes. Kept apart from
// the Projections page so the pages that only need the numbers don't load it.
// Every page shares one model per season, so they all show the same odds.
import { fetchLeagueGames, fetchPlayIn, fetchStandings } from '../api/espn';
import type { Conference, Game, TeamRef } from '../api/types';
import { seededRandom } from './games';
import { buildBracket, countsInStandings, isFinal } from './league';
import { runElo, simulate, type EloRun, type TeamOdds } from './projections';
import { startingElo } from './teamContext';

export const SIMS = 2000;

export interface Model {
  season: number;
  teams: TeamRef[];
  standings: Conference[];
  conferences: Map<string, string>;
  /** Regular-season games. */
  games: Game[];
  /** Play-in and playoff games to count as they stand, only while the playoffs are on. */
  postseason: Game[];
  /** Final regular-season seeds, only while the playoffs are on. */
  seeds?: Map<string, number>;
  elo: EloRun;
  odds: Map<string, TeamOdds>;
  /** Ratings going into the season (last season's, pulled towards the mean). */
  start: Map<string, number>;
  /**
   * `season`: regular season still going. `playoffs`: it's over, and the odds use
   * the real playoff results so far. `done`: there's a champion, and the odds are
   * the ones from before the playoffs.
   */
  stage: 'season' | 'playoffs' | 'done';
  champion?: TeamRef;
}

const models = new Map<number, Promise<Model>>();

/** The model for a season, worked out once and shared by every page. */
export function buildModel(season: number): Promise<Model> {
  let model = models.get(season);
  if (!model) {
    model = build(season);
    models.set(season, model);
    model.catch(() => models.delete(season));
  }
  return model;
}

/** Season odds with other ratings (a trade, an injury), run the same way as the model's own so the two compare. */
export function oddsWith(model: Model, ratings: Map<string, number>): Map<string, TeamOdds> {
  return simulate(model.games, model.conferences, ratings, SIMS, seededRandom(model.season), { seeds: model.seeds, postseason: model.postseason });
}

/** Seeds and conferences by team id, from the standings. */
export function standingsLookups(standings: Conference[]) {
  const seeds = new Map<string, number>();
  const conferences = new Map<string, string>();
  for (const c of standings) {
    c.rows.forEach((r, i) => {
      seeds.set(r.team.id, r.seed ?? i + 1);
      conferences.set(r.team.id, c.name);
    });
  }
  return { seeds, conferences };
}

async function build(season: number): Promise<Model> {
  const [league, standings, start] = await Promise.all([fetchLeagueGames(season, 2), fetchStandings(season), startingElo(season)]);
  const { seeds, conferences } = standingsLookups(standings);
  const { stage, champion, postseason } = await playoffState(season, league.games, seeds, conferences);
  // Let the page paint before the heavy work (ratings, then thousands of simulated seasons).
  await new Promise((r) => setTimeout(r, 0));
  const live = stage === 'playoffs';
  const elo = runElo(live ? [...league.games, ...postseason] : league.games, start);
  await new Promise((r) => setTimeout(r, 0));
  const model = { season, teams: league.teams, standings, conferences, games: league.games, postseason: live ? postseason : [], seeds: live ? seeds : undefined, elo, start, stage, champion };
  return { ...model, odds: oddsWith(model as unknown as Model, elo.ratings) };
}

/** Where the season is, and the play-in and playoff games so far. */
async function playoffState(season: number, games: Game[], seeds: Map<string, number>, conferences: Map<string, string>): Promise<Pick<Model, 'stage' | 'champion' | 'postseason'>> {
  const counted = games.filter(countsInStandings);
  if (!counted.length || !counted.every(isFinal)) return { stage: 'season', postseason: [] };
  const playoffs = (await fetchLeagueGames(season, 3).catch(() => ({ games: [] as Game[] }))).games;
  const bracket = buildBracket(playoffs, seeds, conferences);
  const champion = bracket.find((s) => s.round === 4)?.winner;
  if (champion) return { stage: 'done', champion, postseason: playoffs };
  // Until every first-round series is set, the play-in results say who is still in.
  const last = counted.reduce((d, g) => (g.date > d ? g.date : d), '');
  const playIn = bracket.filter((s) => s.round === 1).length < 8 ? await fetchPlayIn(last, new Set(playoffs.map((g) => g.id))) : [];
  return { stage: 'playoffs', postseason: [...playIn, ...playoffs] };
}
