import { describe, expect, it } from 'vitest';
import careers from '../data/careers.json';
import champions from '../data/champions.json';
import franchises from '../data/franchises.json';
import teammates from '../data/teammates.json';
import type { CareerData } from './careers';
import type { FranchiseData } from './franchiseData';
import { allTimeFive, franchiseDraft, franchiseLeaders, franchiseSeasons, franchiseTotals } from './franchiseHistory';
import { buildFranchisePage, gradeLeague, LEADER_STATS, pageFive, pageTotals } from './franchisePage';
import { FRANCHISES } from './franchises';
import { championDna } from './teamExtras';
import type { Graph } from './teammates';

const fd = franchises as unknown as FranchiseData;
const cd = careers as unknown as CareerData;
const graph = { data: teammates } as unknown as Graph;
const league = gradeLeague(fd, cd);

describe('franchise page data', () => {
  it('shows the same leaders, all-time five, seasons and draft as the full data does', () => {
    for (const f of FRANCHISES) {
      const page = buildFranchisePage(fd, cd, graph, f.id, league);
      const full = franchiseTotals(graph, cd, f.id);
      const slim = pageTotals(page);
      for (const k of LEADER_STATS) expect(franchiseLeaders(slim, k, 10), `${f.id} ${k}`).toEqual(franchiseLeaders(full, k, 10));
      expect(pageFive(page), f.id).toEqual(allTimeFive(full, cd.pos ?? []));
      expect(page.seasons).toEqual(franchiseSeasons(fd, f.id));
      expect(page.draft).toEqual(franchiseDraft(fd, f.id));
      expect(page.graded.every((p) => p.team === f.id)).toBe(true);
    }
  });

  it('is much smaller than the full totals', () => {
    const page = buildFranchisePage(fd, cd, graph, 'LAL', league);
    expect(page.totals.length).toBeLessThan(120);
    expect(franchiseTotals(graph, cd, 'LAL').size).toBeGreaterThan(300);
  });

  it('keeps the champion profiles the team pages compare against', () => {
    expect(champions.length).toBeGreaterThan(30);
    expect(champions).toEqual(JSON.parse(JSON.stringify(championDna(fd))));
  });
});
