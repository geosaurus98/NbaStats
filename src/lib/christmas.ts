// Christmas Day: the season's December 25 games (by the US date) and the best
// individual lines from past Christmases.
import { expandGame, type SeasonSnapshot } from '../api/snapshot';
import type { Game } from '../api/types';
import { gameScore, L, type SeasonLines } from './boxTotals';
import { usDate } from './dates';

/** Games played on December 25 (US Eastern date), in tip-off order. */
export const christmasGames = (games: Game[]) => games.filter((g) => usDate(new Date(g.date)).slice(5) === '12-25').sort((a, b) => a.date.localeCompare(b.date));

export interface ChristmasLine {
  gameId: string;
  playerId: string;
  teamId: string;
  pts: number;
  reb: number;
  ast: number;
  gmsc: number;
}

/** The best lines (by Game Score) in the given games. */
export function bestLines(lines: SeasonLines, gameIds: Set<string>, n = 5): ChristmasLine[] {
  const out: ChristmasLine[] = [];
  for (const g of lines.games) {
    if (!gameIds.has(g[0])) continue;
    for (const l of g[6]) {
      if (l[L.min] <= 0) continue;
      out.push({ gameId: g[0], playerId: lines.ids[l[L.p]], teamId: l[L.home] ? g[3] : g[4], pts: l[L.pts], reb: l[L.oreb] + l[L.dreb], ast: l[L.ast], gmsc: gameScore(l) });
    }
  }
  return out.sort((a, b) => b.gmsc - a.gmsc).slice(0, n);
}

/** A past Christmas with everything the page shows. Worked out when the site is built (vite.config.ts), so the page needn't download whole seasons. */
export interface PastChristmas {
  year: number;
  /** [game id, "BOS 110 @ NYK 104"] */
  games: [string, string][];
  best: (ChristmasLine & { name: string; team: string })[];
}

export function pastChristmas(snap: SeasonSnapshot, lines: SeasonLines | undefined): PastChristmas {
  const teams = new Map(snap.teams.map((t) => [t.id, t]));
  const games = christmasGames((snap.games['2'] ?? []).map((g) => expandGame(g, teams))).filter((g) => g.home.score != null);
  return {
    year: snap.year,
    games: games.map((g) => [g.id, `${g.away.team.abbr} ${g.away.score} @ ${g.home.team.abbr} ${g.home.score}`]),
    best: (lines ? bestLines(lines, new Set(games.map((g) => g.id))) : []).map((b) => ({ ...b, name: snap.players?.[b.playerId] ?? b.playerId, team: teams.get(b.teamId)?.abbr ?? '' })),
  };
}
