import { describe, expect, it } from 'vitest';
import type { SeasonSnapshot } from '../api/snapshot';
import lines2026 from '../data/lines-2026.json';
import s2026 from '../data/season-2026.json';
import health from 'virtual:health';
import type { SeasonLines } from './boxTotals';
import { seasonHealth } from './health';

describe('data health', () => {
  it('counts what a finished season holds', () => {
    const h = seasonHealth(s2026 as unknown as SeasonSnapshot, lines2026 as unknown as SeasonLines);
    expect(h.inProgress).toBe(false);
    expect(h.played).toBe(h.scheduled);
    expect(h.lines).toBeGreaterThanOrEqual(h.played - 2);
    expect(h.wpa).toBeGreaterThan(100);
  });
  it('copes with a season that has no lines yet', () => {
    const h = seasonHealth({ ...(s2026 as unknown as SeasonSnapshot), games: {}, drama: undefined, wpa: undefined }, undefined);
    expect([h.scheduled, h.played, h.lines, h.pbp, h.wpa]).toEqual([0, 0, 0, 0, 0]);
  });
  it('is built from every dataset, newest season first', () => {
    expect(health.seasons.map((s) => s.year)).toEqual([...health.seasons.map((s) => s.year)].sort((a, b) => b - a));
    expect(health.seasons.length).toBeGreaterThanOrEqual(3);
    expect(health.seasons[0].payrolls).toBeGreaterThanOrEqual(28);
    expect(health.graph.players).toBeGreaterThan(5000);
    expect(health.hof).toBeGreaterThan(100);
  });
});
