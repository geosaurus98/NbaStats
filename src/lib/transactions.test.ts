import { describe, expect, it } from 'vitest';
import { classify, isRoutine, parseMoves } from './transactions';

describe('transactions', () => {
  it('sorts moves into kinds', () => {
    expect(classify('Acquired G Jordan Poole from the Washington Wizards in exchange for F Kyle Kuzma.')).toBe('trade');
    expect(classify('Signed G Chris Paul to a one-year contract.')).toBe('signing');
    expect(classify('Signed F Jayson Tatum to a five-year contract extension.')).toBe('extension');
    expect(classify('Waived C Bismack Biyombo.')).toBe('waived');
    expect(classify('Fired head coach Doug Christie.')).toBe('coach');
    expect(classify('Signed F John Ukomadu to a two-way contract. Waived G Reece Beekman.')).toBe('signing');
    expect(classify('Guaranteed SG Mario Hezonja\'s full contract salary.')).toBe('other');
  });
  it('drops G League shuffles and reads the feed', () => {
    expect(isRoutine('Assigned G Jared Rhoden to the Motor City Cruise of the G League.')).toBe(true);
    expect(isRoutine('Recalled F Ousmane Dieng from the Oklahoma City Blue of the G League.')).toBe(true);
    const moves = parseMoves({
      transactions: [
        { date: '2026-12-15T08:00Z', description: 'Acquired F A from the X in exchange for G B.', team: { id: 13 } },
        { date: '2026-12-15T08:00Z', description: 'Assigned G C to the South Bay Lakers of the G League.', team: { id: 13 } },
      ],
    });
    expect(moves).toEqual([['2026-12-15', '13', 'trade', 'Acquired F A from the X in exchange for G B.']]);
  });
});
