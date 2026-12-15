// What the franchise history page needs for one franchise, worked out when the
// data is built (scripts/franchisePages.ts) so the page doesn't have to load
// every player's career and every team's history to show one team. Each
// franchise is a file of its own in src/data/franchise/.
import type { CareerData, StatKey } from './careers';
import { totals as careerTotals } from './careers';
import { gradePicks, draftPicksFrom, type GradedPick } from './draftGrades';
import type { FranchiseData } from './franchiseData';
import { allTimeFive, franchiseDraft, franchiseSeasons, franchiseTotals, franchiseValue } from './franchiseHistory';
import type { Graph } from './teammates';

export type Totals1 = Record<StatKey, number> & { from: number; to: number };
export type FranchiseTotals = Map<number, Totals1>;

export interface FranchisePage {
  seasons: FranchiseData['teamSeasons'];
  draft: FranchiseData['draft'];
  /** Career points (anywhere) of each player this franchise drafted. */
  draftPts: Record<number, number>;
  /** Totals with the franchise for the players the page can show: each stat's top ten and the best 70 by value. */
  totals: [number, Totals1][];
  /** Main position of each player in totals. */
  pos: Record<number, string>;
  /** This franchise's draft picks since 1990, graded against the whole league's. */
  graded: GradedPick[];
}

/** The stats the page ranks leaders by. */
export const LEADER_STATS: StatKey[] = ['pts', 'trb', 'ast', 'stl', 'blk', 'g'];
const BEST_BY_VALUE = 70;

/** `league` is every pick from draftPicksFrom + gradePicks, graded once for all franchises. */
export function buildFranchisePage(fd: FranchiseData, careers: CareerData, graph: Graph, id: string, league: GradedPick[]): FranchisePage {
  const all = franchiseTotals(graph, careers, id);
  const keep = new Set<number>();
  for (const k of LEADER_STATS) {
    [...all]
      .filter(([, t]) => t[k] > 0)
      .sort((a, b) => b[1][k] - a[1][k])
      .slice(0, 10)
      .forEach(([p]) => keep.add(p));
  }
  [...all]
    .sort((a, b) => franchiseValue(b[1]) - franchiseValue(a[1]))
    .slice(0, BEST_BY_VALUE)
    .forEach(([p]) => keep.add(p));
  // Keep the original order so ties rank the same as they would from the full data.
  const totals = [...all].filter(([p]) => keep.has(p));
  const draft = franchiseDraft(fd, id);
  const draftPts: Record<number, number> = {};
  for (const d of draft) if (d[5] >= 0) draftPts[d[5]] = careerTotals(careers.seasons[d[5]] ?? []).values.pts;
  const pos: Record<number, string> = {};
  for (const [p] of totals) pos[p] = careers.pos?.[p] ?? '';
  return { seasons: franchiseSeasons(fd, id), draft, draftPts, totals, pos, graded: league.filter((p) => p.team === id) };
}

export const gradeLeague = (fd: FranchiseData, careers: CareerData) => gradePicks(draftPicksFrom(fd, careers));

export const pageTotals = (p: FranchisePage): FranchiseTotals => new Map(p.totals);
export const pageFive = (p: FranchisePage) => allTimeFive(pageTotals(p), p.pos);
