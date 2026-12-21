import { describe, expect, it } from 'vitest';
import type { CompactGame, SeasonSnapshot } from '../src/api/snapshot';
import { assertNoShrink, keepGood, sizes } from './keepGood';

const table = (n: number) => ({ columns: [], rows: Array.from({ length: n }, () => ({})) }) as unknown as SeasonSnapshot['leaders'][string];
const game = (i: number, done = true) => [String(i), '2026-12-01T00:00Z', '1', '2', done ? 100 : null, done ? 90 : null, null, null] as unknown as CompactGame;
const snap = (over: Partial<SeasonSnapshot> = {}) =>
  ({
    year: 2027,
    complete: false,
    games: { 2: Array.from({ length: 100 }, (_, i) => game(i)), 3: [] },
    leaders: { '2:pts': table(50) },
    teamStats: { 2: table(30) },
    highs: { 2: { poolSize: 100 } },
    injuries: [{ athleteId: '1' }],
    payroll: { 1: [{ bref: 'a' }], 2: [{ bref: 'b' }] },
    salaryHistory: { 1: [[2026, 1]], 2: [[2026, 1]] },
    ...over,
  }) as unknown as SeasonSnapshot;

describe('keeping good data when a download fails', () => {
  it('fills failed sections from the last saved snapshot', () => {
    const next = snap({ leaders: { '2:pts': table(0) }, teamStats: { 2: null }, highs: { 2: null }, injuries: undefined, payroll: undefined, salaryHistory: {} });
    const kept = keepGood(next, snap());
    expect(kept).toHaveLength(6);
    expect(next.leaders['2:pts'].rows).toHaveLength(50);
    expect(next.teamStats[2]).toBeTruthy();
    expect(next.highs[2]).toBeTruthy();
    expect(next.injuries).toHaveLength(1);
    expect(Object.keys(next.payroll!)).toEqual(['1', '2']);
    expect(Object.keys(next.salaryHistory!)).toEqual(['1', '2']);
  });
  it('fills in only the teams whose payroll is missing', () => {
    const next = snap({ payroll: { 1: [{ bref: 'new' }] } as unknown as SeasonSnapshot['payroll'] });
    expect(keepGood(next, snap())).toEqual(['payrolls for 1 teams']);
    expect(next.payroll![1][0].bref).toBe('new');
    expect(next.payroll![2][0].bref).toBe('b');
  });
  it('leaves good data alone, and accepts an empty injury list', () => {
    const next = snap({ injuries: [] });
    expect(keepGood(next, snap())).toEqual([]);
    expect(next.injuries).toEqual([]);
    expect(keepGood(snap(), undefined)).toEqual([]);
  });
  it('stops when finished games have gone missing', () => {
    const next = snap({ games: { 2: Array.from({ length: 100 }, (_, i) => game(i, i < 60)), 3: [] } });
    expect(() => keepGood(next, snap())).toThrow(/60 finished games/);
  });
  it('stops when a history file would shrink', () => {
    const saved = sizes({ source: 'x', players: Array(100), espn: { a: 1, b: 2 } });
    expect(saved).toEqual({ players: 100, espn: 2 });
    expect(() => assertNoShrink('teammates.json', { players: 101, espn: 0 }, saved)).toThrow(/espn 0 \(was 2\)/);
    expect(() => assertNoShrink('teammates.json', { players: 101, espn: 2 }, saved)).not.toThrow();
    expect(() => assertNoShrink('teammates.json', { players: 1 }, undefined)).not.toThrow();
  });
});
