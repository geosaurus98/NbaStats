// Halfway report: each team against its preseason projection, its biggest
// surprise player, and what's left on its schedule.
import type { Game } from '../api/types';
import type { Candidate } from './awards';
import { countsInStandings, isFinal } from './league';
import { carryOver, ELO_MEAN, runElo, winProb } from './projections';

export interface TeamReport {
  teamId: string;
  wins: number;
  losses: number;
  /** Wins its preseason rating predicted for the whole schedule. */
  preseason: number;
  /** Wins at this pace over 82 games. */
  pace: number;
  /** Average current win % of the opponents still to play. */
  remainingSos: number;
  /** The hardest run of ten games left: average opponent win %, and its first and last dates. */
  toughest?: { sos: number; from: string; to: string };
  surprise?: { c: Candidate; before?: Candidate; change: number };
}

const WINDOW = 10;

export function halfwayReport(games: Game[], prevGames: Game[] | undefined, now: Candidate[], prev: Candidate[]): TeamReport[] {
  const counted = games.filter(countsInStandings);
  const start = prevGames ? carryOver(runElo(prevGames).ratings) : new Map<string, number>();
  const rec = new Map<string, [number, number]>();
  const preseason = new Map<string, number>();
  for (const g of counted) {
    const p = winProb(start.get(g.home.team.id) ?? ELO_MEAN, start.get(g.away.team.id) ?? ELO_MEAN);
    preseason.set(g.home.team.id, (preseason.get(g.home.team.id) ?? 0) + p);
    preseason.set(g.away.team.id, (preseason.get(g.away.team.id) ?? 0) + 1 - p);
    if (!isFinal(g) || g.home.score == null || g.away.score == null) continue;
    for (const [t, won] of [[g.home.team.id, g.home.score > g.away.score], [g.away.team.id, g.away.score > g.home.score]] as const) {
      const r = rec.get(t) ?? [0, 0];
      r[won ? 0 : 1]++;
      rec.set(t, r);
    }
  }
  const pct = (t: string) => {
    const [w, l] = rec.get(t) ?? [0, 0];
    return w + l ? w / (w + l) : 0.5;
  };
  const before = new Map(prev.map((c) => [c.id, c]));
  return [...preseason.keys()].map((teamId) => {
    const [wins, losses] = rec.get(teamId) ?? [0, 0];
    const left = counted.filter((g) => !isFinal(g) && (g.home.team.id === teamId || g.away.team.id === teamId)).sort((a, b) => a.date.localeCompare(b.date));
    const opp = left.map((g) => pct(g.home.team.id === teamId ? g.away.team.id : g.home.team.id));
    let toughest: TeamReport['toughest'];
    for (let i = 0; i + WINDOW <= left.length; i++) {
      const sos = opp.slice(i, i + WINDOW).reduce((a, b) => a + b, 0) / WINDOW;
      if (!toughest || sos > toughest.sos) toughest = { sos, from: left[i].date, to: left[i + WINDOW - 1].date };
    }
    // Biggest jump in Game Score per game from last season (10+ games now, 20+ then); else the best newcomer.
    const mine = now.filter((c) => c.teamId === teamId && c.gp >= Math.min(10, Math.max(1, Math.floor((wins + losses) / 2))) && c.mpg >= 15);
    let surprise: TeamReport['surprise'];
    for (const c of mine) {
      const b = before.get(c.id);
      const change = b && b.gp >= 20 ? c.gmsc - b.gmsc : undefined;
      if (change !== undefined && (!surprise || change > surprise.change)) surprise = { c, before: b, change };
    }
    if (!surprise || surprise.change < 1) {
      const rookie = mine.filter((c) => !before.has(c.id) || (before.get(c.id)?.gp ?? 0) < 20).sort((a, b) => b.gmsc - a.gmsc)[0];
      if (rookie && rookie.gmsc > (surprise?.change ?? 0) + 5) surprise = { c: rookie, change: rookie.gmsc };
    }
    return {
      teamId,
      wins,
      losses,
      preseason: preseason.get(teamId) ?? 41,
      pace: wins + losses ? (wins / (wins + losses)) * 82 : 41,
      remainingSos: opp.length ? opp.reduce((a, b) => a + b, 0) / opp.length : 0.5,
      toughest,
      surprise,
    };
  });
}
