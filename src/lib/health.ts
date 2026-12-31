// Data health: what each bundled dataset holds, counted once when the site is
// built (see vite.config.ts), so the page doesn't download every dataset to
// count it again.
import type { SeasonSnapshot } from '../api/snapshot';
import type { SeasonLines } from './boxTotals';

export interface SeasonHealth {
  year: number;
  generatedAt: string;
  inProgress: boolean;
  /** Regular-season games scheduled and played. */
  scheduled: number;
  played: number;
  /** Played games we have player lines and play-by-play for. */
  lines: number;
  pbp: number;
  /** Players with win probability added. */
  wpa: number;
  injuries: number;
  /** Teams with a payroll. */
  payrolls: number;
}

export interface Health {
  /** Newest first. */
  seasons: SeasonHealth[];
  /** Last season covered. */
  careers: number;
  franchises: number;
  hof: number;
  coaches: { count: number; generatedAt?: string };
  graph: { players: number; generatedAt: string };
}

export function seasonHealth(snap: SeasonSnapshot, lines: SeasonLines | undefined): SeasonHealth {
  const regular = snap.games['2'] ?? [];
  return {
    year: snap.year,
    generatedAt: snap.generatedAt,
    inProgress: snap.complete === false,
    scheduled: regular.length,
    played: regular.filter((g) => g[4] != null).length,
    lines: lines?.games.filter((g) => g[2] === 2).length ?? 0,
    pbp: snap.drama?.['2']?.length ?? 0,
    wpa: snap.wpa?.['2']?.players.length ?? 0,
    injuries: snap.injuries?.length ?? 0,
    payrolls: Object.keys(snap.payroll ?? {}).length,
  };
}
