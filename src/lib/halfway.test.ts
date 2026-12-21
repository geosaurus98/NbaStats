import { describe, expect, it } from 'vitest';
import type { SeasonSnapshot } from '../api/snapshot';
import { expandGame } from '../api/snapshot';
import s2026 from '../data/season-2026.json';
import s2027 from '../data/season-2027.json';
import { candidates } from './awards';
import { halfwayReport } from './halfway';
import { carryOver, runElo } from './projections';

const games = (s: SeasonSnapshot) => s.games['2'].map((g) => expandGame(g, new Map(s.teams.map((t) => [t.id, t]))));

describe('halfway report', () => {
  it('reports every team against its preseason projection', () => {
    const now = s2027 as unknown as SeasonSnapshot;
    const prev = s2026 as unknown as SeasonSnapshot;
    const r = halfwayReport(games(now), carryOver(runElo(games(prev)).ratings), candidates(now).list, candidates(prev).list);
    expect(r).toHaveLength(30);
    // Preseason projections add up to a league of 82-game seasons.
    expect(r.reduce((a, t) => a + t.preseason, 0)).toBeCloseTo(30 * 41, 0);
    expect(r.every((t) => t.remainingSos > 0.3 && t.remainingSos < 0.7)).toBe(true);
    expect(r.filter((t) => t.toughest).length).toBe(30);
    expect(r.filter((t) => t.surprise).length).toBeGreaterThan(25);
    const sa = r.find((t) => now.teams.find((x) => x.id === t.teamId)?.abbr === 'SA')!;
    console.log('SA', sa.wins, sa.losses, sa.preseason.toFixed(1), sa.surprise?.c.name, sa.surprise?.change.toFixed(1));
  });
});
