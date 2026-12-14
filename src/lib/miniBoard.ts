// Mini scoreboard: a small always-on-top view of one game, or a day's games,
// for picture-in-picture. Two renderers share one data shape: HTML for a
// Document Picture-in-Picture or pop-up window, and a canvas for browsers
// that only allow video picture-in-picture (Safari, Firefox, phones).
import type { FeedItem, Game, TeamBox } from '../api/types';
import { isClose } from './closeGame';
import { currentRun, teamFouls } from './liveGame';

export interface MiniTeam {
  abbr: string;
  score?: number;
  /** Team colour ("#007ac1" or "007ac1"), for the stripe beside the name. */
  color?: string;
  /** Points in each period so far. */
  linescores?: number[];
  /** Top scorer so far: "S. Gilgeous-Alexander 28 pts, 6 reb, 5 ast". */
  leader?: string;
  /** Team fouls this period, and whether the team is shooting free throws on every foul (the other side has 5+). */
  fouls?: number;
  bonus?: boolean;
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
  /** The last few plays, newest first (a followed live game). */
  plays?: string[];
  /** A scoring run still going: "OKC 10-2 run". */
  run?: string;
}

export interface MiniData {
  title: string;
  games: MiniGame[];
  updated: Date;
}

const team = (c: Game['home']): MiniTeam => ({ abbr: c.team.abbr, score: c.score, color: c.team.color, linescores: c.linescores?.length ? c.linescores : undefined });

/** A team's top scorer from its box score. */
function leaderOf(box: TeamBox | undefined): string | undefined {
  if (!box) return undefined;
  const col = (l: string) => box.labels.indexOf(l);
  const [pts, reb, ast] = [col('PTS'), col('REB'), col('AST')];
  if (pts < 0) return undefined;
  const top = box.players.filter((p) => !p.dnp).sort((a, b) => (Number(b.stats[pts]) || 0) - (Number(a.stats[pts]) || 0))[0];
  if (!top || !Number(top.stats[pts])) return undefined;
  const extra = [reb >= 0 ? `${top.stats[reb]} reb` : '', ast >= 0 ? `${top.stats[ast]} ast` : ''].filter(Boolean).join(', ');
  return `${top.shortName ?? top.name} ${top.stats[pts]} pts${extra ? `, ${extra}` : ''}`;
}

/** One game for the mini scoreboard. Pass the play-by-play and box scores for a single followed game's detail. */
export function fromGame(g: Game, feed: FeedItem[] = [], boxes: TeamBox[] = []): MiniGame {
  const live = g.state === 'in';
  const plays = feed.filter((f) => f.text && !f.sub);
  const wp = [...feed].reverse().find((f) => f.wp != null)?.wp;
  const away = team(g.away);
  const home = team(g.home);
  const box = (id: string) => boxes.find((b) => b.team.id === id);
  away.leader = leaderOf(box(g.away.team.id));
  home.leader = leaderOf(box(g.home.team.id));
  let run: string | undefined;
  if (live && feed.length) {
    const period = feed[feed.length - 1].period;
    const fouls = teamFouls(feed, period);
    away.fouls = fouls.get(g.away.team.id) ?? 0;
    home.fouls = fouls.get(g.home.team.id) ?? 0;
    away.bonus = home.fouls >= 5;
    home.bonus = away.fouls >= 5;
    const r = currentRun(feed, g.home.team.id, g.away.team.id);
    if (r && r.for - r.against >= 6) run = `${r.teamId === g.home.team.id ? home.abbr : away.abbr} on a ${r.for}-${r.against} run`;
  }
  return {
    id: g.id,
    away,
    home,
    status: g.statusDetail || (g.state === 'post' ? 'Final' : g.state === 'pre' ? new Date(g.date).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : ''),
    live,
    lastPlay: live ? plays[plays.length - 1]?.text : undefined,
    plays: live ? plays.slice(-3).reverse().map((f) => f.text) : undefined,
    homeWin: live ? wp : undefined,
    run,
  };
}

/** Period headers: 1-4, then OT, 2OT… */
export const periodLabel = (i: number) => (i < 4 ? String(i + 1) : i === 4 ? 'OT' : `${i - 3}OT`);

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
.game.detail { display: block; }
.board td:empty { min-width: 18px; }
.board { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; margin: 2px 0 6px; }
.board th { font-size: 11px; font-weight: 500; color: #9aa3ad; text-align: right; padding: 0 4px; }
.board th:first-child { text-align: left; }
.board td { text-align: right; padding: 2px 4px; color: #c9ced5; font-size: 13px; }
.board td.t { font-size: 22px; font-weight: 700; color: #fff; }
.board td.t.trail { color: #9aa3ad; }
.board td.name { text-align: left; font-size: 18px; font-weight: 700; color: #fff; white-space: nowrap; }
.tag { font-size: 10px; font-weight: 700; color: #111418; background: #9aa3ad; border-radius: 3px; padding: 0 3px; margin-left: 4px; vertical-align: middle; }
.runline { font-size: 12px; color: #ffcf4d; margin-top: 4px; }
.leaders { font-size: 12px; color: #c9ced5; margin-top: 6px; }
.leaders b { color: #eef0f3; }
.plays { margin: 6px 0 0; padding: 0; list-style: none; font-size: 12px; color: #c9ced5; }
.plays li { padding: 2px 0; border-top: 1px solid #262b33; }
.plays li:first-child { color: #eef0f3; }
`;

/** The full board for one followed game: periods, total, leaders, fouls, run and recent plays. */
function detailHtml(g: MiniGame): string {
  const periods = Math.max(g.away.linescores?.length ?? 0, g.home.linescores?.length ?? 0, 4);
  const a = g.away.score ?? 0;
  const h = g.home.score ?? 0;
  const row = (t: MiniTeam, lead: boolean) =>
    `<tr><td class="name">${swatch(t)} ${esc(t.abbr)}${t.bonus ? '<span class="tag" title="In the bonus">BONUS</span>' : ''}</td>${Array.from({ length: periods }, (_, i) => `<td>${t.linescores?.[i] ?? ''}</td>`).join('')}<td class="t${lead ? '' : ' trail'}">${t.score ?? ''}</td></tr>`;
  const head = `<tr><th></th>${Array.from({ length: periods }, (_, i) => `<th>${periodLabel(i)}</th>`).join('')}<th>T</th></tr>`;
  const leaders = [g.away, g.home].filter((t) => t.leader).map((t) => `<div><b>${esc(t.abbr)}</b> ${esc(t.leader!)}</div>`).join('');
  const fouls = g.away.fouls != null ? `<div>Team fouls this period: ${esc(g.away.abbr)} ${g.away.fouls} · ${esc(g.home.abbr)} ${g.home.fouls}</div>` : '';
  return `<div class="game detail">
  <table class="board" aria-label="Score by period">${head}${row(g.away, g.away.score == null || a >= h)}${row(g.home, g.home.score == null || h >= a)}</table>
  <div class="status${g.live ? ' live' : ''}">${isClose(g) ? '<b class="close">Close game!</b> ' : ''}${esc(g.status)}${g.homeWin != null ? ` · ${esc(g.home.abbr)} ${Math.round(g.homeWin * 100)}% to win` : ''}</div>
  ${g.homeWin != null ? `<div class="wp" aria-hidden="true"><span style="width:${Math.round((1 - g.homeWin) * 100)}%"></span></div>` : ''}
  ${g.run ? `<div class="runline">🔥 ${esc(g.run)}</div>` : ''}
  ${leaders || fouls ? `<div class="leaders">${leaders}${fouls}</div>` : ''}
  ${g.plays?.length ? `<ul class="plays">${g.plays.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
</div>`;
}

/** HTML for the mini window's body. */
export function miniHtml(d: MiniData): string {
  const big = d.games.length === 1;
  const rows = d.games
    .map((g) => {
      if (big && (g.away.linescores || g.plays?.length || g.away.leader)) return detailHtml(g);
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
  if (single && (games[0].away.linescores || games[0].away.leader)) {
    drawDetail(ctx, games[0], font);
    return;
  }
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
    const status = `${isClose(g) ? 'Close game. ' : ''}${g.status}${g.homeWin != null ? ` · ${g.home.abbr} ${Math.round(g.homeWin * 100)}%` : ''}`;
    ctx.fillText(status, 20, sy);
    if (single && g.lastPlay) {
      font(22, 400);
      ctx.fillStyle = '#c9ced5';
      const text = g.lastPlay.length > 52 ? `${g.lastPlay.slice(0, 51)}…` : g.lastPlay;
      ctx.fillText(text, 20, sy + 40);
    }
  });
}

/** The full board on a canvas (640 × 400): periods, total, status, win chance, run, leaders and the last play. */
function drawDetail(ctx: CanvasRenderingContext2D, g: MiniGame, font: (px: number, weight?: number) => string) {
  const { width: w } = ctx.canvas;
  const periods = Math.max(g.away.linescores?.length ?? 0, g.home.linescores?.length ?? 0, 4);
  const colW = Math.min(52, (w - 280) / periods);
  const right = (text: string, x: number, y: number) => ctx.fillText(text, x - ctx.measureText(text).width, y);
  // Period headers.
  font(16, 500);
  ctx.fillStyle = '#9aa3ad';
  for (let i = 0; i < periods; i++) right(periodLabel(i), 150 + (i + 1) * colW, 62);
  right('T', w - 20, 62);
  const a = g.away.score ?? 0;
  const h = g.home.score ?? 0;
  [g.away, g.home].forEach((t, k) => {
    const y = 100 + k * 50;
    ctx.fillStyle = hex(t.color);
    ctx.fillRect(20, y - 16, 8, 32);
    font(34, 700);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(t.abbr, 38, y);
    if (t.bonus) {
      font(12, 700);
      ctx.fillStyle = '#9aa3ad';
      ctx.fillText('BONUS', 38 + 92, y + 18);
    }
    font(22, 500);
    ctx.fillStyle = '#c9ced5';
    for (let i = 0; i < periods; i++) {
      const v = t.linescores?.[i];
      if (v != null) right(String(v), 150 + (i + 1) * colW, y);
    }
    font(40, 700);
    const lead = t.score == null || (k === 0 ? a >= h : h >= a);
    ctx.fillStyle = lead ? '#ffffff' : '#9aa3ad';
    if (t.score != null) right(String(t.score), w - 20, y);
  });
  font(22, 600);
  ctx.fillStyle = g.live ? '#ff6b5e' : '#9aa3ad';
  ctx.fillText(`${isClose(g) ? 'Close game. ' : ''}${g.status}${g.homeWin != null ? ` · ${g.home.abbr} ${Math.round(g.homeWin * 100)}% to win` : ''}`, 20, 196);
  if (g.homeWin != null) {
    ctx.fillStyle = '#333a44';
    ctx.fillRect(20, 214, w - 40, 6);
    ctx.fillStyle = '#4f8fe6';
    ctx.fillRect(20, 214, (w - 40) * (1 - g.homeWin), 6);
  }
  let y = 246;
  const fit = (text: string, max: number) => {
    let t = text;
    while (ctx.measureText(t).width > max && t.length > 4) t = `${t.slice(0, -2)}…`;
    return t;
  };
  font(19, 500);
  if (g.run) {
    ctx.fillStyle = '#ffcf4d';
    ctx.fillText(fit(`🔥 ${g.run}`, w - 40), 20, y);
    y += 30;
  }
  for (const t of [g.away, g.home]) {
    if (!t.leader) continue;
    ctx.fillStyle = '#c9ced5';
    ctx.fillText(fit(`${t.abbr}  ${t.leader}`, w - 40), 20, y);
    y += 28;
  }
  if (g.away.fouls != null) {
    ctx.fillStyle = '#9aa3ad';
    ctx.fillText(`Team fouls: ${g.away.abbr} ${g.away.fouls} · ${g.home.abbr} ${g.home.fouls}`, 20, y);
    y += 28;
  }
  if (g.lastPlay && y < 390) {
    font(18, 400);
    ctx.fillStyle = '#eef0f3';
    ctx.fillText(fit(g.lastPlay, w - 40), 20, Math.min(y + 4, 382));
  }
}
