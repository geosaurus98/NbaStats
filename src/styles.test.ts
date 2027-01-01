// @ts-expect-error: the app's types leave out Node, which only the tests run on
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { franchiseOf, teamColor } from './lib/franchises';

const css: string = readFileSync('src/styles.css', 'utf8');

describe('text sizes', () => {
  it('come from the type scale', () => {
    const sizes = [...css.matchAll(/font-size:\s*([^;}]+)/g)].map((m) => m[1].trim());
    // Besides the scale: the base size, sizes relative to their own heading, print, and marks drawn in tiny fixed boxes.
    const other = sizes.filter((s) => !s.startsWith('var(--fs-') && !/^\.\d+em$/.test(s) && !['15px', '11px', '9px'].includes(s));
    expect(sizes.length).toBeGreaterThan(50);
    expect(other).toEqual([]);
  });
});

describe('team colours on rows', () => {
  it("know ESPN's own team codes", () => {
    for (const code of ['ATL', 'BOS', 'BKN', 'CHA', 'CHI', 'CLE', 'DAL', 'DEN', 'DET', 'GS', 'HOU', 'IND', 'LAC', 'LAL', 'MEM', 'MIA', 'MIL', 'MIN', 'NO', 'NY', 'OKC', 'ORL', 'PHI', 'PHX', 'POR', 'SA', 'SAC', 'TOR', 'UTAH', 'WSH']) {
      expect(franchiseOf(code)?.espnId, code).toBeTruthy();
      expect(teamColor({ abbr: code }), code).not.toBe('#7c8494');
    }
  });
});
