// All-Star race: who would make each conference's team if it were picked
// today. Starters are two guards and three frontcourt players; reserves are
// two guards, three frontcourt players and two wild cards, as the NBA picks
// them. Players are ranked by box-score production with a little for team
// record, from the award model's season numbers.
import type { Candidate } from './awards';

export type Court = 'G' | 'FC';

export interface AllStar {
  c: Candidate;
  court: Court;
  score: number;
  role: 'starter' | 'reserve';
}

/** Guards (PG, SG, G) play the backcourt; everyone else the frontcourt. */
export const courtOf = (pos: string): Court => (/^(PG|SG|G)$/.test(pos) ? 'G' : 'FC');

/** Production per game (Game Score), scaled down for missed games, plus a little for winning. */
export const allStarScore = (c: Candidate) => c.gmsc * Math.min(1, c.gp / Math.max(1, 0.85 * c.teamGames)) + 8 * (c.winPct - 0.5);

/** The twelve picks for one conference, plus the next five in line. */
export function pickTeam(list: Candidate[], posOf: (id: string) => string): { picks: AllStar[]; next: AllStar[] } {
  const ranked = list
    .filter((c) => c.mpg >= 20 && c.gp >= Math.min(10, Math.ceil(0.5 * c.teamGames)))
    .map((c) => ({ c, court: courtOf(posOf(c.id)), score: allStarScore(c) }))
    .sort((a, b) => b.score - a.score);
  const picks: AllStar[] = [];
  const take = (court: Court | undefined, n: number, role: AllStar['role']) => {
    let taken = 0;
    for (const r of ranked) {
      if (taken >= n) break;
      if (picks.some((p) => p.c.id === r.c.id) || (court && r.court !== court)) continue;
      picks.push({ ...r, role });
      taken++;
    }
  };
  take('G', 2, 'starter');
  take('FC', 3, 'starter');
  take('G', 2, 'reserve');
  take('FC', 3, 'reserve');
  // Two wild cards: the best two left, any position.
  take(undefined, 2, 'reserve');
  const next = ranked.filter((r) => !picks.some((p) => p.c.id === r.c.id)).slice(0, 5).map((r) => ({ ...r, role: 'reserve' as const }));
  return { picks, next };
}
