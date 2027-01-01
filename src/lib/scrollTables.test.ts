import { describe, expect, it } from 'vitest';
import { pinnedColumns } from './scrollTables';

const rank = { left: false, width: 35 };
const name = (width: number) => ({ left: true, width });

describe('pinnedColumns', () => {
  it('keeps the rank and the name in place', () => {
    expect(pinnedColumns(rank, name(130), 358)).toBe(2);
  });
  it('keeps just the name when it comes first', () => {
    expect(pinnedColumns(name(90), { left: false, width: 50 }, 358)).toBe(1);
  });
  it('leaves room to scroll when the name is very wide', () => {
    expect(pinnedColumns(rank, name(260), 358)).toBe(1);
    expect(pinnedColumns(name(300), undefined, 358)).toBe(0);
  });
});
