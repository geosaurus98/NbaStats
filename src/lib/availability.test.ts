import { describe, expect, it } from 'vitest';
import season from '../data/season-2026.json';
import lines2026 from '../data/lines-2026.json';
import type { SeasonSnapshot } from '../api/snapshot';
import type { Injury } from '../api/types';
import { availability, chanceToPlay, DAY_TO_DAY, DUE_BACK, GONE_AFTER, injuriesCount, LineupTracker, lineupShift, playerValue, VALUE_ELO } from './availability';
import type { SeasonLines } from './boxTotals';

const lines = lines2026 as unknown as SeasonLines;
const saved = availability(lines);
const snap = { ...(season as unknown as SeasonSnapshot), availability: saved };
const OKC = '25';
const SGA = '4278073';
const out = (athleteId: string, status = 'Out', returnDate?: string): Injury => ({ teamId: OKC, athleteId, name: '', status, returnDate });

describe('availability', () => {
  it('values rotation players only, above a replacement', () => {
    expect(playerValue(40, 40 * 14, 800)).toBe(0);
    expect(playerValue(40, 40 * 30, 40 * 7)).toBe(0);
    expect(playerValue(40, 40 * 30, 40 * 20)).toBeGreaterThan(playerValue(40, 40 * 30, 40 * 15));
    expect(playerValue(0, 0, 0)).toBe(0);
  });

  it('gives every team a usual line-up and lists who dropped out of the rotation', () => {
    expect(Object.keys(saved.usual)).toHaveLength(30);
    const t = new LineupTracker(lines.ids);
    for (const g of lines.games.filter((x) => x[2] === 2)) t.add(g);
    for (const id of saved.gone) expect(t.games(t.teamOf.get(id)!).slice(-GONE_AFTER).some((g) => g.has(id))).toBe(false);
  });

  it('drops players who left the roster', () => {
    const roster = { [OKC]: ['1'] };
    expect(availability(lines, roster).gone).toContain(SGA);
    expect(availability(lines, { [OKC]: [] }).gone).not.toContain(SGA);
  });

  it('takes a star out by his whole value, and a day-to-day one by part of it', () => {
    const day = '2026-04-20T00:00Z';
    const full = lineupShift(snap, [], OKC, day)!;
    const without = lineupShift(snap, [out(SGA)], OKC, day)!;
    const doubtful = lineupShift(snap, [out(SGA, 'Day-To-Day')], OKC, day)!;
    expect(full - without).toBeGreaterThan(10 * VALUE_ELO);
    expect((full - doubtful) / (full - without)).toBeCloseTo(1 - DAY_TO_DAY);
    // Another team's injuries don't matter.
    expect(lineupShift(snap, [{ ...out(SGA), teamId: '2' }], OKC, day)).toBe(full);
  });

  it('says nothing for a season without saved line-ups', () => {
    expect(lineupShift({ box: snap.box }, [], OKC, '2026-04-20')).toBeUndefined();
    expect(lineupShift(undefined, [], OKC, '2026-04-20')).toBeUndefined();
  });

  it('reads the report', () => {
    expect(chanceToPlay({ status: 'Out' }, '2027-01-05T00:00Z')).toBe(0);
    expect(chanceToPlay({ status: 'Suspension' }, '2027-01-05T00:00Z')).toBe(0);
    expect(chanceToPlay({ status: 'Out', returnDate: '2027-01-06' }, '2027-01-06T00:30Z')).toBe(0);
    expect(chanceToPlay({ status: 'Out', returnDate: '2027-01-05' }, '2027-01-06T00:30Z')).toBe(DUE_BACK);
    expect(chanceToPlay({ status: 'Day-To-Day' }, '2027-01-05T00:00Z')).toBe(DAY_TO_DAY);
  });

  it('counts injuries only for games in the next two days', () => {
    const now = Date.parse('2027-01-05T12:00Z');
    expect(injuriesCount({ date: '2027-01-07T00:00Z', state: 'pre' }, now)).toBe(true);
    expect(injuriesCount({ date: '2027-01-08T00:00Z', state: 'pre' }, now)).toBe(false);
    expect(injuriesCount({ date: '2027-01-05T00:00Z', state: 'post' }, now)).toBe(false);
  });
});
