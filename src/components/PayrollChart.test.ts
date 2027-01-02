import { describe, expect, it } from 'vitest';
import { labelRows } from './PayrollChart';

describe('labelRows', () => {
  it('keeps labels with room on one row', () => {
    expect(labelRows([{ x: 200, width: 80 }, { x: 400, width: 80 }, { x: 600, width: 80 }])).toEqual([0, 0, 0]);
  });
  it('steps a label up past each line it would cover', () => {
    // Tax, first and second apron on a phone: 9 and 13 pixels apart.
    expect(labelRows([{ x: 200, width: 60 }, { x: 209, width: 90 }, { x: 222, width: 90 }])).toEqual([0, 1, 2]);
  });
  it('comes back down once it is clear', () => {
    expect(labelRows([{ x: 200, width: 60 }, { x: 209, width: 90 }, { x: 400, width: 90 }])).toEqual([0, 1, 0]);
  });
});
