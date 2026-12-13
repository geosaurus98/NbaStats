import { describe, expect, it } from 'vitest';
import type { SeasonSnapshot } from '../api/snapshot';
import lines2027 from '../data/lines-2027.json';
import s2027 from '../data/season-2027.json';
import transactions from '../data/transactions.json';
import type { SeasonLines } from './boxTotals';
import { nameKey } from './boxTotals';
import { assets, gradeTrade, pairTrades, teamByName, tradeParts } from './tradeGrades';
import type { TransactionsData } from './transactions';

const snap = s2027 as unknown as SeasonSnapshot;
const teams = snap.teams;
const abbr = (id?: string) => teams.find((t) => t.id === id)?.abbr;

describe('trade grades', () => {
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
