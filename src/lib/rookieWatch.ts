// Rookie watch: this season's rookies against past rookie classes at the same
// point of their first season, and each one's closest rookie season since 1980.
import { gameScore, L, type SeasonLines } from './boxTotals';
import { COL, type CareerData } from './careers';

export interface RookieLine {
  id: string;
  name: string;
  teamId: string;
  g: number;
  mpg: number;
  ppg: number;
  rpg: number;
  apg: number;
  /** Game Score per game. */
  gmsc: number;
}

/** Rookies' numbers over their team's first `teamGames` regular-season games. */
export function rookiesThrough(lines: SeasonLines, rookies: Set<string>, teamGames: number, names: Record<string, string>): RookieLine[] {
  const seen = new Map<string, number>();
  const sums = new Map<string, { teamId: string; g: number; min: number; pts: number; reb: number; ast: number; gs: number }>();
  for (const g of [...lines.games].filter((x) => x[2] === 2).sort((a, b) => a[1].localeCompare(b[1]))) {
    const n = { [g[3]]: (seen.get(g[3]) ?? 0) + 1, [g[4]]: (seen.get(g[4]) ?? 0) + 1 };
    seen.set(g[3], n[g[3]]);
    seen.set(g[4], n[g[4]]);
    for (const l of g[6]) {
      const id = lines.ids[l[L.p]];
      const team = l[L.home] ? g[3] : g[4];
      if (!rookies.has(id) || l[L.min] <= 0 || n[team] > teamGames) continue;
      const s = sums.get(id) ?? { teamId: team, g: 0, min: 0, pts: 0, reb: 0, ast: 0, gs: 0 };
      s.teamId = team;
      s.g++;
      s.min += l[L.min];
      s.pts += l[L.pts];
      s.reb += l[L.oreb] + l[L.dreb];
      s.ast += l[L.ast];
      s.gs += gameScore(l);
      sums.set(id, s);
    }
  }
  return [...sums].map(([id, s]) => ({ id, name: names[id] ?? id, teamId: s.teamId, g: s.g, mpg: s.min / s.g, ppg: s.pts / s.g, rpg: s.reb / s.g, apg: s.ast / s.g, gmsc: s.gs / s.g }));
}

/** Where a value ranks among others: 0 (lowest) to 100 (highest). */
export const percentile = (v: number, among: number[]) => (among.length ? Math.round((among.filter((x) => x < v).length / among.length) * 100) : 50);

export interface RookieSeason {
  player: number;
  season: number;
  g: number;
  mpg: number;
  ppg: number;
  rpg: number;
  apg: number;
}

/** Every NBA player's first season since `from` (20+ games), per game. */
export function firstSeasons(careers: CareerData, from = 1980, before = Infinity): RookieSeason[] {
  const out: RookieSeason[] = [];
  careers.seasons.forEach((rows, player) => {
    const nba = rows.filter((r) => r[COL.lg] === 0).sort((a, b) => a[COL.season] - b[COL.season]);
    const first = nba[0];
    if (!first || first[COL.season] < from || first[COL.season] >= before) return;
    // A traded rookie has a row per team and a total: take the season's biggest row.
    const r = nba.filter((x) => x[COL.season] === first[COL.season]).sort((a, b) => b[COL.g] - a[COL.g])[0];
    if (r[COL.g] < 20 || r[COL.mp] <= 0) return;
    const g = r[COL.g];
    out.push({ player, season: r[COL.season], g, mpg: r[COL.mp] / g, ppg: r[COL.pts] / g, rpg: Math.max(0, r[COL.trb]) / g, apg: Math.max(0, r[COL.ast]) / g });
  });
  return out;
}

/** The rookie season closest in minutes, points, rebounds and assists per game (each scaled by its spread). */
export function closestRookie(r: Pick<RookieLine, 'mpg' | 'ppg' | 'rpg' | 'apg'>, pool: RookieSeason[]): RookieSeason | undefined {
  const keys = ['mpg', 'ppg', 'rpg', 'apg'] as const;
  const sd = Object.fromEntries(
    keys.map((k) => {
      const m = pool.reduce((a, p) => a + p[k], 0) / (pool.length || 1);
      return [k, Math.sqrt(pool.reduce((a, p) => a + (p[k] - m) ** 2, 0) / (pool.length || 1)) || 1];
    }),
  ) as Record<(typeof keys)[number], number>;
  let best: RookieSeason | undefined;
  let bestD = Infinity;
  for (const p of pool) {
    const d = keys.reduce((a, k) => a + ((p[k] - r[k]) / sd[k]) ** 2, 0);
    if (d < bestD) [best, bestD] = [p, d];
  }
  return best;
}
