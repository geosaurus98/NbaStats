import { describe, expect, it } from 'vitest';
import careers from '../data/careers.json';
import teammates from '../data/teammates.json';
import type { BoxTotals } from './boxTotals';
import { recentCareers, type CareerData } from './careers';
import { milestones } from './milestones';
import { buildGraph, type TeammateData } from './teammates';

describe('milestones', () => {
  const graph = buildGraph(teammates as unknown as TeammateData);
  const lebronEspn = Object.entries(graph.data.espn ?? {}).find(([, p]) => graph.data.players[p][0] === 'LeBron James')?.[0] ?? '1966';
  const lebron = graph.data.players.findIndex((p) => p[0] === 'LeBron James');
  // A one-game season for LeBron: 25 points, 8 rebounds, 7 assists.
  const box: BoxTotals = { players: [[lebronEspn, '20', 1, 1, 35, 25, 10, 20, 2, 6, 3, 4, 1, 7, 7, 1, 1, 3, 2, 5]], teams: [] };
  const graphWithLink = { ...graph, data: { ...graph.data, espn: { ...graph.data.espn, [lebronEspn]: lebron } } };
  const ms = milestones(careers as unknown as CareerData, graphWithLink, box, 200);

  it('adds this season to the career total', () => {
    const pts = ms.find((m) => m.stat === 'pts')!;
    const career = (careers as unknown as CareerData).seasons[lebron].reduce((a, r) => a + r[5], 0);
    expect(pts.total).toBe(career + 25);
    expect(pts.target).toBeGreaterThan(pts.total);
  });

  it('is sorted soonest first and only looks ahead', () => {
    expect(ms.length).toBeGreaterThan(0);
    expect(ms.map((m) => m.gamesAway)).toEqual([...ms.map((m) => m.gamesAway)].sort((a, b) => a - b));
    expect(ms.every((m) => m.remaining > 0 && m.gamesAway >= 1)).toBe(true);
  });
});

describe('recent career data', () => {
  const graph = buildGraph(teammates as unknown as TeammateData);
  const full = careers as unknown as CareerData;
  const recent = recentCareers(full);

  it('gives the same milestones as the full data, for the whole league', async () => {
    const snap = (await import('../data/season-2027.json')).default as unknown as { box: Record<string, BoxTotals>; players: Record<string, string> };
    const box = snap.box['2'];
    // Link this season's ESPN ids to the history by name (the data doesn't carry the link right now).
    const byName = new Map<string, number>();
    graph.data.players.forEach((p, i) => p[2] >= 2026 && byName.set(p[0], i));
    const espn = Object.fromEntries(Object.entries(snap.players).flatMap(([id, name]) => (byName.has(name) ? [[id, byName.get(name)!]] : [])));
    const linked = { ...graph, data: { ...graph.data, espn } };
    const a = milestones(full, linked, box, 400);
    const b = milestones(recent, linked, box, 400);
    expect(a.length).toBeGreaterThan(5);
    expect(b).toEqual(a);
  });

  it('is much smaller and keeps awards and current players', () => {
    expect(JSON.stringify(recent).length).toBeLessThan(JSON.stringify(full).length * 0.5);
    expect(recent.awards).toEqual(full.awards);
    const lebron = graph.data.players.findIndex((p) => p[0] === 'LeBron James');
    expect(recent.seasons[lebron]).toEqual(full.seasons[lebron]);
  });
});
