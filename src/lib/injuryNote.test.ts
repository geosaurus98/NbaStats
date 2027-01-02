import { describe, expect, it } from 'vitest';
import { injuryReason } from './injuryNote';

describe('injuryReason', () => {
  it('reads the reason in brackets', () => {
    expect(injuryReason("Holmgren (knee) is out for Thursday's game against the Heat.")).toBe('knee');
    expect(injuryReason('Smith (left Achilles tendinitis) is questionable.')).toBe('left Achilles tendinitis');
  });
  it('ignores stat lines and notes without one', () => {
    expect(injuryReason('Jones had 12 points (2-3 FG, 8-10 FT) on Monday.')).toBeUndefined();
    expect(injuryReason('Mitchell suffered a torn ACL.')).toBeUndefined();
    expect(injuryReason(undefined)).toBeUndefined();
  });
});
