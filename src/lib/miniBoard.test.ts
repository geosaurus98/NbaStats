import { describe, expect, it } from 'vitest';
import type { Game } from '../api/types';
import { fromGame, hex, miniHtml } from './miniBoard';

const game = (state: Game['state'], hs?: number, as?: number) =>
  ({
    id: '1',
    date: '2026-12-13T00:00Z',
    state,
    statusDetail: state === 'in' ? 'Q3 4:12' : 'Final',
    home: { team: { id: 'H', abbr: 'OKC', color: '007ac1' }, score: hs, homeAway: 'home', linescores: [], leaders: [] },
    away: { team: { id: 'A', abbr: 'DEN', color: '0e2240' }, score: as, homeAway: 'away', linescores: [], leaders: [] },
    broadcasts: [],
  }) as unknown as Game;

const box = (id: string, abbr: string, players: [string, string, string, string][]) =>
  ({ team: { id, abbr }, labels: ['MIN', 'PTS', 'REB', 'AST'], players: players.map(([n, pts, reb, ast]) => ({ id: n, name: n, shortName: n, starter: true, dnp: false, stats: ['30', pts, reb, ast] })), totals: [], teamStats: [] }) as never;

describe('mini scoreboard', () => {
  it('builds the full board for a followed game', () => {
    const g = { ...game('in', 80, 76), statusDetail: '4:12 - 3rd' } as Game;
    (g.home as { linescores: number[] }).linescores = [30, 28, 22];
    (g.away as { linescores: number[] }).linescores = [25, 29, 22];
    const play = (t: number, home: number, away: number, text: string, teamId = '') => ({ id: String(t), period: 3, clock: '', t, ids: [], sub: false, text, teamId, home, away, scoring: true });
    const feed = [
      play(1, 70, 76, 'Jokic makes layup'),
      play(2, 70, 76, 'Murray shooting foul', 'A'),
      play(3, 70, 76, 'Gordon personal foul', 'A'),
      play(4, 70, 76, 'Porter personal foul', 'A'),
      play(5, 70, 76, 'Braun personal foul', 'A'),
      play(6, 70, 76, 'Jokic loose ball foul', 'A'),
      play(7, 74, 76, 'Gilgeous-Alexander makes 18-foot jumper'),
      play(8, 77, 76, 'Dort makes three point jumper'),
      play(9, 80, 76, 'Holmgren makes 3-foot dunk'),
    ];
    const m = fromGame(g, feed as never, [box('H', 'OKC', [['S. Gilgeous-Alexander', '28', '6', '5'], ['C. Holmgren', '14', '9', '1']]), box('A', 'DEN', [['N. Jokic', '24', '11', '8']])]);
    expect(m.home).toMatchObject({ linescores: [30, 28, 22], leader: 'S. Gilgeous-Alexander 28 pts, 6 reb, 5 ast', fouls: 0, bonus: true });
    expect(m.away).toMatchObject({ fouls: 5, bonus: false, leader: 'N. Jokic 24 pts, 11 reb, 8 ast' });
    expect(m.run).toBe('OKC on a 10-0 run');
    expect(m.plays).toEqual(['Holmgren makes 3-foot dunk', 'Dort makes three point jumper', 'Gilgeous-Alexander makes 18-foot jumper']);
    const html = miniHtml({ title: 'DEN @ OKC', games: [m], updated: new Date() });
    expect(html).toContain('<th>3</th>');
    expect(html).toContain('BONUS');
    expect(html).toContain('OKC on a 10-0 run');
    expect(html).toContain('Team fouls this period: DEN 5 · OKC 0');
  });
  it('shows the latest play and win chance for a live game', () => {
    const g = fromGame(game('in', 80, 76), [
      { text: 'Jokic makes 3-foot shot', wp: 0.4 },
      { text: 'Gilgeous-Alexander makes 18-foot jumper <and one>', wp: 0.62 },
    ] as never);
    expect(g).toMatchObject({ live: true, status: 'Q3 4:12', homeWin: 0.62, lastPlay: 'Gilgeous-Alexander makes 18-foot jumper <and one>' });
    const html = miniHtml({ title: 'DEN @ OKC', games: [g], updated: new Date() });
    expect(html).toContain('OKC 62% to win');
    expect(html).toContain('&lt;and one&gt;');
    expect(html).not.toContain('<and one>');
  });
  it('leaves out the play and odds once the game is over', () => {
    const g = fromGame(game('post', 110, 102), [{ text: 'End of game', wp: 1 }] as never);
    expect(g.lastPlay).toBeUndefined();
    expect(g.homeWin).toBeUndefined();
    expect(fromGame({ ...game('pre'), statusDetail: '' } as Game).status).toMatch(/\d/);
    expect(miniHtml({ title: 'Scores', games: [], updated: new Date() })).toContain('No games.');
    expect(hex('#007ac1')).toBe('#007ac1');
    expect(hex('007ac1')).toBe('#007ac1');
    expect(hex(undefined)).toBe('#888888');
  });
});
