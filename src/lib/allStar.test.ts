import { describe, expect, it } from 'vitest';
import type { SeasonSnapshot } from '../api/snapshot';
import careers from '../data/careers.json';
import s2026 from '../data/season-2026.json';
import teammates from '../data/teammates.json';
import { pickTeam } from './allStar';
import { candidates } from './awards';
import { buildGraph, findPlayer, type TeammateData } from './teammates';
import type { CareerData } from './careers';

const snap = s2026 as unknown as SeasonSnapshot;
const graph = buildGraph(teammates as unknown as TeammateData);
const pos = (careers as unknown as CareerData).pos ?? [];
const posOf = (id: string) => {
  const i = graph.data.espn?.[id] ?? findPlayer(graph.data, snap.players?.[id] ?? '');
  return i != null ? pos[i] ?? '' : '';
};

describe('All-Star race (2025-26)', () => {
  it('picks two guards and three bigs to start, and seven reserves', () => {
    const list = candidates(snap).list;
    const west = new Set(snap.standings.find((c) => /west/i.test(c.name))!.rows.map((r) => r.team.id));
    const { picks, next } = pickTeam(list.filter((c) => west.has(c.teamId)), posOf);
    const starters = picks.filter((p) => p.role === 'starter');
    expect(starters.filter((p) => p.court === 'G')).toHaveLength(2);
    expect(starters.filter((p) => p.court === 'FC')).toHaveLength(3);
    expect(picks.filter((p) => p.role === 'reserve')).toHaveLength(7);
    expect(new Set(picks.map((p) => p.c.id)).size).toBe(12);
    expect(next).toHaveLength(5);
    const names = picks.map((p) => p.c.name);
    expect(names).toContain('Shai Gilgeous-Alexander');
    expect(names).toContain('Nikola Jokic');
    console.log(starters.map((p) => p.c.name));
  });
});
