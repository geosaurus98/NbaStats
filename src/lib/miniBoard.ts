// Mini scoreboard: a small always-on-top view of one game, or a day's games,
// for picture-in-picture. Two renderers share one data shape: HTML for a
// Document Picture-in-Picture or pop-up window, and a canvas for browsers
// that only allow video picture-in-picture (Safari, Firefox, phones).
import type { FeedItem, Game } from '../api/types';
import { isClose } from './closeGame';

export interface MiniTeam {
  abbr: string;
  score?: number;
  /** Team colour ("#007ac1" or "007ac1"), for the stripe beside the name. */
  color?: string;
}

export interface MiniGame {
  id: string;
  away: MiniTeam;
  home: MiniTeam;
  /** "Q3 4:12", "Final", "7:30 PM"… */
  status: string;
  live: boolean;
  /** The latest play, for a single followed game. */
  lastPlay?: string;
  /** The home team's chance to win (0-1), when ESPN gives one. */
  homeWin?: number;
}

export interface MiniData {
  title: string;
  games: MiniGame[];
  updated: Date;
}

const team = (c: Game['home']): MiniTeam => ({ abbr: c.team.abbr, score: c.score, color: c.team.color });

export function fromGame(g: Game, feed: FeedItem[] = []): MiniGame {
  const last = [...feed].reverse().find((f) => f.text);
  const wp = [...feed].reverse().find((f) => f.wp != null)?.wp;
  return {
    id: g.id,
    away: team(g.away),
    home: team(g.home),
    status: g.statusDetail || (g.state === 'post' ? 'Final' : g.state === 'pre' ? new Date(g.date).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : ''),
    live: g.state === 'in',
    lastPlay: g.state === 'in' ? last?.text : undefined,
    homeWin: g.state === 'in' ? wp : undefined,
  };
}

/** A team colour as #rrggbb, grey when there isn't one. */
export const hex = (c?: string) => (c && /^#?[0-9a-f]{6}$/i.test(c) ? `#${c.replace('#', '')}` : '#888888');

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const swatch = (t: MiniTeam) => `<span class="sw" style="background:${hex(t.color)}"></span>`;

/** The window's own stylesheet: it doesn't load the site's CSS. */
export const MINI_CSS = `
:root { color-scheme: dark; }
body { margin: 0; font: 14px/1.3 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #111418; color: #eef0f3; }
.wrap { padding: 8px 10px; }
.title { font-size: 11px; color: #9aa3ad; display: flex; justify-content: space-between; margin-bottom: 4px; }
.game { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; padding: 6px 0; border-top: 1px solid #262b33; }
.game:first-of-type { border-top: 0; }
.row { display: flex; align-items: center; gap: 6px; font-weight: 600; }
.score { text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
.lead { color: #fff; }
.trail { color: #9aa3ad; }
.sw { width: 4px; height: 14px; border-radius: 2px; display: inline-block; }
.status { grid-column: 1 / -1; font-size: 12px; color: #9aa3ad; }
.status.live { color: #ff6b5e; }
.close { color: #111418; background: #ffcf4d; border-radius: 4px; padding: 0 4px; }
.play { grid-column: 1 / -1; font-size: 12px; color: #c9ced5; }
.wp { grid-column: 1 / -1; height: 4px; background: #333a44; border-radius: 2px; overflow: hidden; }
.wp > span { display: block; height: 100%; background: #4f8fe6; }
.big .row { font-size: 20px; }
.big .score { font-size: 24px; }
`;

/** HTML for the mini window's body. */
export function miniHtml(d: MiniData): string {
  const big = d.games.length === 1;
  const rows = d.games
    .map((g) => {
      const a = g.away.score ?? 0;
      const h = g.home.score ?? 0;
      const cls = (mine: number, theirs: number) => (g.away.score == null ? '' : mine >= theirs ? 'lead' : 'trail');
      return `<div class="game">
  <div class="row ${cls(a, h)}">${swatch(g.away)}${esc(g.away.abbr)}</div><div class="score ${cls(a, h)}">${g.away.score ?? ''}</div>
  <div class="row ${cls(h, a)}">${swatch(g.home)}${esc(g.home.abbr)}</div><div class="score ${cls(h, a)}">${g.home.score ?? ''}</div>
  <div class="status${g.live ? ' live' : ''}">${isClose(g) ? '<b class="close">Close game!</b> ' : ''}${esc(g.status)}${g.homeWin != null ? ` · ${esc(g.home.abbr)} ${Math.round(g.homeWin * 100)}% to win` : ''}</div>
  ${g.homeWin != null ? `<div class="wp" aria-hidden="true"><span style="width:${Math.round((1 - g.homeWin) * 100)}%"></span></div>` : ''}
  ${g.lastPlay ? `<div class="play">${esc(g.lastPlay)}</div>` : ''}
</div>`;
    })
    .join('');
  const time = d.updated.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `<div class="wrap${big ? ' big' : ''}"><div class="title"><span>${esc(d.title)}</span><span>${time}</span></div>${rows || '<div class="status">No games.</div>'}</div>`;
}

/** Draws the same view on a canvas (for video picture-in-picture). Shows up to four games. */
export function drawMini(ctx: CanvasRenderingContext2D, d: MiniData) {
  const { width: w, height: h } = ctx.canvas;
  ctx.fillStyle = '#111418';
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = 'middle';
  const font = (px: number, weight = 600) => (ctx.font = `${weight} ${px}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`);
  font(18, 400);
  ctx.fillStyle = '#9aa3ad';
  ctx.fillText(d.title, 20, 24);
  const time = d.updated.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  ctx.fillText(time, w - 20 - ctx.measureText(time).width, 24);
  const games = d.games.slice(0, 4);
  if (!games.length) {
    ctx.fillText('No games.', 20, 70);
    return;
  }
  const single = games.length === 1;
  const slot = (h - 44) / games.length;
  games.forEach((g, i) => {
    const y = 44 + i * slot;
    const line = single ? 64 : slot / 3.2;
    const px = single ? 44 : Math.min(30, line * 0.8);
    const teams: [MiniTeam, MiniTeam][] = [[g.away, g.home], [g.home, g.away]];
    teams.forEach(([t, o], k) => {
      const ty = y + (single ? 40 : line * 0.75) + k * line;
      ctx.fillStyle = hex(t.color);
      ctx.fillRect(20, ty - px * 0.4, 8, px * 0.8);
      const lead = t.score != null && (t.score ?? 0) >= (o.score ?? 0);
      ctx.fillStyle = lead ? '#ffffff' : '#9aa3ad';
      font(px, 700);
      ctx.fillText(t.abbr, 40, ty);
      if (t.score != null) {
        const s = String(t.score);
        ctx.fillText(s, w - 20 - ctx.measureText(s).width, ty);
      }
    });
    font(single ? 26 : Math.max(14, px * 0.55), 500);
    ctx.fillStyle = g.live ? '#ff6b5e' : '#9aa3ad';
    const sy = y + (single ? 40 : line * 0.75) + 2 * line - (single ? 8 : line * 0.2);
    const status = `${isClose(g) ? 'CLOSE · ' : ''}${g.status}${g.homeWin != null ? ` · ${g.home.abbr} ${Math.round(g.homeWin * 100)}%` : ''}`;
    ctx.fillText(status, 20, sy);
    if (single && g.lastPlay) {
      font(22, 400);
      ctx.fillStyle = '#c9ced5';
      const text = g.lastPlay.length > 52 ? `${g.lastPlay.slice(0, 51)}…` : g.lastPlay;
      ctx.fillText(text, 20, sy + 40);
    }
  });
}
