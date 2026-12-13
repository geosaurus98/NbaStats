import { describe, expect, it } from 'vitest';
import type { SeasonSnapshot } from '../api/snapshot';
import careers from '../data/careers.json';
import lines2026 from '../data/lines-2026.json';
import s2026 from '../data/season-2026.json';
import teammates from '../data/teammates.json';
import type { SeasonLines } from './boxTotals';
import type { CareerData } from './careers';
import { closestRookie, firstSeasons, percentile, rookiesThrough } from './rookieWatch';

describe('rookie watch', () => {
  const snap = s2026 as unknown as SeasonSnapshot;
  it('totals rookies over their team’s first games', () => {
    const rookies = new Set(snap.box!['2'].rookies ?? []);
    const r = rookiesThrough(lines2026 as unknown as SeasonLines, rookies, 25, snap.players ?? {});
    expect(r.length).toBeGreaterThan(30);
    expect(r.every((x) => x.g <= 25)).toBe(true);
    const flagg = r.find((x) => x.name === 'Cooper Flagg')!;
    expect(flagg.ppg).toBeGreaterThan(12);
    expect(percentile(flagg.gmsc, r.map((x) => x.gmsc))).toBeGreaterThan(85);
  });
  it('finds a similar rookie season from history', () => {
    const pool = firstSeasons(careers as unknown as CareerData, 1980, 2026);
    expect(pool.length).toBeGreaterThan(1500);
    const m = closestRookie({ mpg: 38, ppg: 28, rpg: 6.5, apg: 7.5 }, pool)!;
    const name = (teammates as unknown as { players: [string, number, number][] }).players[m.player][0];
    console.log('28/6.5/7.5 rookie most like', name, m.season);
    expect(m.ppg).toBeGreaterThan(20);
  });
});
