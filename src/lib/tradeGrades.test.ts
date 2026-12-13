import { describe, expect, it } from 'vitest';
import type { SeasonSnapshot } from '../api/snapshot';
import lines2027 from '../data/lines-2027.json';
import s2027 from '../data/season-2027.json';
import transactions from '../data/transactions.json';
import type { SeasonLines } from './boxTotals';
import { nameKey } from './boxTotals';
import careers from '../data/careers.json';
import franchises from '../data/franchises.json';
import { COL, type CareerData } from './careers';
import type { FranchiseData } from './franchiseData';
import { assets, gradeTrade, PICK_SEASON, pickValue, pairTrades, teamByName, tradeParts } from './tradeGrades';
import type { TransactionsData } from './transactions';

const snap = s2027 as unknown as SeasonSnapshot;
const teams = snap.teams;
const abbr = (id?: string) => teams.find((t) => t.id === id)?.abbr;

describe('trade grades', () => {
  it('values picks', () => {
    expect(pickValue('a future second-round pick')).toBe(PICK_SEASON.second / 2);
    expect(pickValue('three second-round picks')).toBe((3 * PICK_SEASON.second) / 2);
    expect(pickValue('a 2028 first-round pick')).toBe(PICK_SEASON.first / 2);
    expect(pickValue('second-round pick swap')).toBe(PICK_SEASON.second / 8);
    expect(pickValue('draft considerations')).toBe(0);
    expect(pickValue('cash considerations')).toBe(0);
  });
  it('bases pick values on what drafted players produced', () => {
    const fd = franchises as unknown as FranchiseData;
    const c = careers as unknown as CareerData;
    const gs = (r: number[]) => {
      const v = (k: keyof typeof COL) => Math.max(0, r[COL[k]]);
      return v('pts') + 0.4 * v('fg') - 0.7 * v('fga') - 0.4 * (v('fta') - v('ft')) + 0.4 * v('trb') + v('stl') + 0.7 * v('ast') + 0.7 * v('blk') - 0.1 * (v('fga') + 0.44 * v('fta')) - 0.15 * v('ast');
    };
    const perSeason = (lo: number, hi: number) => {
      let total = 0;
      let n = 0;
      for (const d of fd.draft) {
        if (d[1] === 1 || d[0] < 1995 || d[0] > 2019 || d[2] < lo || d[2] > hi) continue;
        n++;
        if (d[5] < 0) continue;
        const best = new Map<number, number[]>();
        for (const r of c.seasons[d[5]] ?? []) if (r[COL.lg] === 0 && r[0] > d[0] && r[0] <= d[0] + 4 && (best.get(r[0])?.[COL.g] ?? -1) < r[COL.g]) best.set(r[0], r);
        for (const r of best.values()) total += gs(r);
      }
      return total / n / 4;
    };
    expect(Math.abs(perSeason(1, 30) / PICK_SEASON.first - 1)).toBeLessThan(0.1);
    expect(Math.abs(perSeason(31, 60) / PICK_SEASON.second - 1)).toBeLessThan(0.1);
  });
  it('reads asset lists and team names', () => {
    expect(assets('F Michael Porter Jr., G Terance Mann and draft consideration')).toEqual([
      { kind: 'player', name: 'Michael Porter Jr.' },
      { kind: 'player', name: 'Terance Mann' },
      { kind: 'pick', name: 'draft consideration' },
    ]);
    expect(assets('Gs Tyler Herro, Jaime Jaquez Jr. and Kasparas Jakucionis, C Kel\'el Ware and draft considerations').map((a) => a.name)).toEqual(['Tyler Herro', 'Jaime Jaquez Jr.', 'Kasparas Jakucionis', "Kel'el Ware", 'draft considerations']);
    expect(abbr(teamByName('Brooklyn', teams)?.id)).toBe('BKN');
    expect(abbr(teamByName('Phoenix Suns', teams)?.id)).toBe('PHX');
    expect(abbr(teamByName('the Oklahoma City Thunder', teams)?.id)).toBe('OKC');
    expect(abbr(teamByName('the L.A. Clippers', teams)?.id)).toBe('LAC');
    expect(abbr(teamByName('Los Angeles Lakers', teams)?.id)).toBe('LAL');
  });
  it('pairs both teams’ reports of a trade and values what each got', () => {
    const { parts } = tradeParts((transactions as unknown as TransactionsData).moves, teams);
    const trades = pairTrades(parts);
    const green = trades.find((t) => t.sides.some((s) => s.got.some((a) => a.name === 'Jalen Green')))!;
    expect(green.sides.map((s) => abbr(s.teamId)).sort()).toEqual(['NO', 'PHX']);
    const no = green.sides.find((s) => abbr(s.teamId) === 'NO')!;
    expect(no.got.map((a) => a.name)).toEqual(['Jalen Green']);
    const phx = green.sides.find((s) => abbr(s.teamId) === 'PHX')!;
    expect(phx.got.map((a) => a.name)).toContain('Dejounte Murray');
    // Each trade appears once, not once per team.
    expect(trades.filter((t) => t === green || (t.date === green.date && t.sides.some((s) => s.got.some((a) => a.name === 'Jalen Green'))))).toHaveLength(1);
    const ids = new Map(Object.entries(snap.players ?? {}).map(([id, n]) => [nameKey(n), id]));
    const graded = gradeTrade(green, lines2027 as unknown as SeasonLines, ids, () => undefined);
    const greenSince = graded.find((s) => abbr(s.teamId) === 'NO')!.got[0];
    expect('since' in greenSince && greenSince.since?.id).toBeTruthy();
    console.log(trades.length, 'trades;', graded.map((s) => `${abbr(s.teamId)} ${s.value.toFixed(1)}`));
  });
});
