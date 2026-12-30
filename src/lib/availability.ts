// Who's missing, and what that does to a single game's odds. A team's Elo
// already reflects the line-ups it has been using, so only the difference
// between tonight's expected line-up and its usual one counts: a star who went
// down yesterday matters, one who has been out for two months hardly does.
// Tested in scripts/modelcheck.ts (see "How the model is tested" in the README).
import type { SeasonSnapshot } from '../api/snapshot';
import type { Game, Injury } from '../api/types';
import { gameScore, L, P, type GameLines, type PlayerTotalsRow, type SeasonLines } from './boxTotals';
import { usDay } from './gameLines';

/** Elo points for each point of player value missing (or back). The completed seasons pick 6 and 7 on their own. */
export const VALUE_ELO = 6;
/** Injuries count only for games this close: older news stopped helping in the tests. */
export const NEWS_HOURS = 48;
/** How often a day-to-day player plays, and one listed out whose return date has come (2026-27 reports against box scores). */
export const DAY_TO_DAY = 0.56;
export const DUE_BACK = 0.53;
/** How much the usual line-up remembers from one game to the next. */
const MEMORY = 0.98;
/** Game Score a minute from a typical replacement. */
const REPLACEMENT = 0.25;
/** Team games before a team has a usual line-up. */
const MIN_GAMES = 5;
/** Missing this many team games in a row without being on the injury report means out of the rotation. */
export const GONE_AFTER = 10;

/** Game Score a game above a replacement playing the same minutes, for rotation players (15+ minutes); shrunk while the sample is small. */
export function playerValue(games: number, minutes: number, score: number): number {
  return games && minutes / games >= 15 ? Math.max(0, (score - REPLACEMENT * minutes) / (games + 3)) : 0;
}

/** The same from a player's season totals, whose stats are in the same order as a game line's. */
const totalsValue = (r: PlayerTotalsRow) => playerValue(r[P.gp] as number, r[P.min] as number, gameScore(r.slice(P.min - L.min) as number[]));

export interface Availability {
  /** Team id -> the combined value of its usual line-up. */
  usual: Record<string, number>;
  /** Rotation players no longer in their team's plans (long unlisted absence, or off its roster). */
  gone: string[];
}

/** Follows a season game by game: each player's value and each team's usual line-up. */
export class LineupTracker {
  private totals = new Map<string, [number, number, number]>();
  private lineups = new Map<string, Set<string>[]>();
  readonly teamOf = new Map<string, string>();

  constructor(private ids: string[]) {}

  add([, , , homeId, awayId, , lines]: GameLines) {
    for (const [side, team] of [[1, homeId], [0, awayId]] as const) {
      const on = lines.filter((l) => l[L.home] === side && l[L.min] > 0);
      if (!on.length) continue;
      this.lineups.set(team, [...this.games(team), new Set(on.map((l) => this.ids[l[L.p]]))]);
      for (const l of on) {
        const id = this.ids[l[L.p]];
        const [g, min, gs] = this.totals.get(id) ?? [0, 0, 0];
        this.totals.set(id, [g + 1, min + l[L.min], gs + gameScore(l)]);
        this.teamOf.set(id, team);
      }
    }
  }

  games(team: string): Set<string>[] {
    return this.lineups.get(team) ?? [];
  }

  value(id: string): number {
    return playerValue(...(this.totals.get(id) ?? [0, 0, 0]));
  }

  /** Average value on the floor per game, recent games counting a little more. */
  usual(team: string): number | undefined {
    const games = this.games(team);
    if (games.length < MIN_GAMES) return undefined;
    let sum = 0;
    let weight = 0;
    for (const g of games) {
      sum = sum * MEMORY + [...g].reduce((a, id) => a + this.value(id), 0);
      weight = weight * MEMORY + 1;
    }
    return sum / weight;
  }

  /** Whether a player has played in one of his team's last ten games. */
  inRotation(id: string): boolean {
    return this.games(this.teamOf.get(id) ?? '').slice(-GONE_AFTER).some((g) => g.has(id));
  }

  get players(): string[] {
    return [...this.totals.keys()];
  }
}

/** What the daily job saves for the season in progress. `rosters`: team id -> athlete ids, for the teams it could load. */
export function availability(lines: SeasonLines, rosters: Record<string, string[]> = {}): Availability {
  const t = new LineupTracker(lines.ids);
  for (const g of lines.games.filter((x) => x[2] === 2).sort((a, b) => a[1].localeCompare(b[1]))) t.add(g);
  const offRoster = (id: string) => {
    const roster = rosters[t.teamOf.get(id)!];
    return !!roster?.length && !roster.includes(id);
  };
  return {
    usual: Object.fromEntries([...new Set(t.teamOf.values())].flatMap((id) => (t.usual(id) == null ? [] : [[id, Math.round(t.usual(id)! * 100) / 100]]))),
    gone: t.players.filter((id) => t.value(id) > 0 && (!t.inRotation(id) || offRoster(id))),
  };
}

/** The chance a player on the injury report plays in a game tipping off at a given time (ISO). */
export function chanceToPlay(injury: Pick<Injury, 'status' | 'returnDate'>, tipOff: string): number {
  if (!/^(out|suspen)/i.test(injury.status)) return DAY_TO_DAY;
  return injury.returnDate && injury.returnDate.slice(0, 10) <= usDay(tipOff) ? DUE_BACK : 0;
}

/**
 * Rating points a team gains or loses on a day from who is expected to play,
 * next to its usual line-up. Undefined when the season has no usual line-ups yet.
 */
export function lineupShift(snap: Pick<SeasonSnapshot, 'box' | 'availability'> | undefined, injuries: Injury[], teamId: string, tipOff: string): number | undefined {
  const usual = snap?.availability?.usual[teamId];
  const players = snap?.box?.['2']?.players;
  if (usual == null || !players) return undefined;
  const gone = new Set(snap!.availability!.gone);
  const listed = new Map(injuries.filter((i) => i.teamId === teamId).map((i) => [i.athleteId, i]));
  let expected = 0;
  for (const r of players) {
    if (r[1] !== teamId) continue;
    const injury = listed.get(r[0]);
    if (injury) expected += totalsValue(r) * chanceToPlay(injury, tipOff);
    else if (!gone.has(r[0])) expected += totalsValue(r);
  }
  return (expected - usual) * VALUE_ELO;
}

/** Whether a game is close enough for the injury report to count. */
export function injuriesCount(game: Pick<Game, 'date' | 'state'>, now = Date.now()): boolean {
  return game.state !== 'post' && Date.parse(game.date) - now <= NEWS_HOURS * 36e5;
}
