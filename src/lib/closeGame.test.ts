import { describe, expect, it } from 'vitest';
import { isClose, parseStatus } from './closeGame';

describe('close games', () => {
  it('reads ESPN status text', () => {
    expect(parseStatus('3:12 - 4th')).toEqual({ period: 4, secondsLeft: 192 });
    expect(parseStatus('4:12 - 3rd Quarter')).toEqual({ period: 3, secondsLeft: 252 });
    expect(parseStatus('Q4 3:12')).toEqual({ period: 4, secondsLeft: 192 });
    expect(parseStatus('1:05 - OT')).toEqual({ period: 5, secondsLeft: 65 });
    expect(parseStatus('0:45 - 2OT')).toEqual({ period: 6, secondsLeft: 45 });
    expect(parseStatus('24.6 - 4th')).toEqual({ period: 4, secondsLeft: 24.6 });
    expect(parseStatus('End of 4th')).toEqual({ period: 4, secondsLeft: 0 });
    expect(parseStatus('Halftime')).toEqual({ period: 2, secondsLeft: 0 });
  });
  it('flags late, close games only', () => {
    const g = (status: string, a: number, h: number, live = true) => ({ live, status, away: { score: a }, home: { score: h } });
    expect(isClose(g('3:12 - 4th', 100, 104))).toBe(true);
    expect(isClose(g('3:12 - 4th', 100, 106))).toBe(false);
    expect(isClose(g('6:00 - 4th', 100, 101))).toBe(false);
    expect(isClose(g('1:00 - 3rd', 100, 101))).toBe(false);
    expect(isClose(g('1:05 - OT', 110, 110))).toBe(true);
    expect(isClose(g('Final', 110, 108, false))).toBe(false);
  });
});
