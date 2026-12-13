import { describe, expect, it } from 'vitest';
import type { SeasonSnapshot } from '../api/snapshot';
import { expandGame } from '../api/snapshot';
import lines2026 from '../data/lines-2026.json';
import s2026 from '../data/season-2026.json';
import s2027 from '../data/season-2027.json';
import type { SeasonLines } from './boxTotals';
import { bestLines, christmasGames } from './christmas';

const games = (s: SeasonSnapshot) => s.games['2'].map((g) => expandGame(g, new Map(s.teams.map((t) => [t.id, t]))));

describe('Christmas Day', () => {
  it('finds the five Christmas games, including the late ones that tip after midnight UTC', () => {
    const now = christmasGames(games(s2027 as unknown as SeasonSnapshot));
    expect(now).toHaveLength(5);
    expect(now[4].date).toBe('2026-12-26T03:30Z');
  });
  it('ranks last Christmas’s best lines', () => {
    const last = christmasGames(games(s2026 as unknown as SeasonSnapshot));
    const best = bestLines(lines2026 as unknown as SeasonLines, new Set(last.map((g) => g.id)));
    expect(best).toHaveLength(5);
    expect(best[0].gmsc).toBeGreaterThanOrEqual(best[4].gmsc);
    expect(best[0].pts).toBeGreaterThan(25);
  });
});
