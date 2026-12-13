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

describe('mini scoreboard', () => {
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
