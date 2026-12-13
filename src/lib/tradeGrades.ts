// Trade grades: this season's trades from the transactions feed, paired up
// (each team reports its own side), and what every player has done for their
// new team since. ESPN's lines are prose, so each sentence is read on its own:
//   "Acquired F A, G B and draft consideration from Brooklyn in exchange for F C."
//   "Acquired G D from Phoenix Suns for G E and a future second-round pick."
//   "Traded G F to the Oklahoma City Thunder."
// Three-team trades are listed but not graded.
import type { TeamRef } from '../api/types';
import { gameScore, L, nameKey, type SeasonLines } from './boxTotals';
import type { Move } from './transactions';

export interface Asset {
  kind: 'player' | 'pick';
  /** Player name, or the pick/cash wording. */
  name: string;
}

export interface TradePart {
  date: string;
  teamId: string;
  /** The other team, when its name could be matched. */
  partnerId?: string;
  partnerName: string;
  got: Asset[];
  gave: Asset[];
}

/** Sentences of a feed line. Splits only after a lowercase letter or digit, so "the L.A. Clippers" stays whole. */
const sentences = (text: string) => text.split(/(?<=[a-z0-9)]\.)\s+(?=[A-Z])/).map((s) => s.trim().replace(/\.$/, ''));

/** "F A, G B and draft consideration" → assets. Position prefixes (G, F, C, PG, Gs, Fs…) are dropped. */
export function assets(list: string | undefined): Asset[] {
  if (!list) return [];
  return list
    .split(/,\s*(?:and\s+)?|\s+and\s+/)
    .map((s) => s.trim().replace(/^(?:a|an|the)\s+/i, ''))
    .filter(Boolean)
    .map((s) => (/pick|consideration|cash|rights|exception|swap/i.test(s) ? { kind: 'pick' as const, name: s } : { kind: 'player' as const, name: s.replace(/^(?:[PS]?[GFC](?:-[GFC])?s?)\s+/, '') }));
}

/** Matches "Brooklyn", "Phoenix Suns", "the L.A. Clippers", "Oklahoma City" to a team. */
export function teamByName(name: string, teams: TeamRef[]): TeamRef | undefined {
  const n = name.toLowerCase().replace(/^the\s+/, '').replace(/^l\.a\.\s+/, 'la ').trim();
  return (
    teams.find((t) => t.name.toLowerCase() === n) ??
    teams.find((t) => t.name.toLowerCase().startsWith(n)) ??
    teams.find((t) => n.endsWith(` ${t.shortName.toLowerCase()}`)) ??
    teams.find((t) => n.startsWith(t.name.toLowerCase().split(' ').slice(0, -1).join(' ')) && n.length > 3)
  );
}

/** Every two-team trade sentence in the feed, as parts (one team's view). */
export function tradeParts(moves: Move[], teams: TeamRef[]): { parts: TradePart[]; threeTeam: Move[] } {
  const parts: TradePart[] = [];
  const threeTeam: Move[] = [];
  for (const m of moves) {
    for (const s of sentences(m[3])) {
      if (/three-team|four-team/i.test(s)) {
        threeTeam.push(m);
        continue;
      }
      const acq = /^Acquired (.+?) from (.+?)(?: (?:in exchange for|for) (.+))?$/.exec(s);
      const sent = /^Traded (.+?) to (.+?)(?: (?:in exchange for|for) (.+))?$/.exec(s);
      const [got, partner, gave] = acq ? [acq[1], acq[2], acq[3]] : sent ? [sent[3], sent[2], sent[1]] : [];
      if (!partner) continue;
      parts.push({ date: m[0], teamId: m[1], partnerName: partner, partnerId: teamByName(partner, teams)?.id, got: assets(got), gave: assets(gave) });
    }
  }
  return { parts, threeTeam };
}

export interface Trade {
  date: string;
  /** Two sides: what each team got. */
  sides: { teamId: string; got: Asset[] }[];
}

/** Pairs each team's report of the same trade (same day, each other as partner) into one trade. */
export function pairTrades(parts: TradePart[]): Trade[] {
  const used = new Set<number>();
  const out: Trade[] = [];
  parts.forEach((p, i) => {
    if (used.has(i) || !p.partnerId) return;
    used.add(i);
    const j = parts.findIndex((q, k) => !used.has(k) && q.date === p.date && q.teamId === p.partnerId && q.partnerId === p.teamId);
    if (j >= 0) used.add(j);
    const other = j >= 0 ? parts[j] : undefined;
    // Each side's haul: what it says it got, or else what the other side says it gave.
    const mine = p.got.length ? p.got : other?.gave ?? [];
    const theirs = other?.got.length ? other.got : p.gave;
    out.push({ date: p.date, sides: [{ teamId: p.teamId, got: mine }, { teamId: p.partnerId, got: theirs }] });
  });
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export interface PlayerSince {
  id?: string;
  name: string;
  games: number;
  pts: number;
  /** Game Score summed over those games. */
  gmsc: number;
  salary?: number;
}

export interface GradedSide {
  teamId: string;
  got: (Asset & { since?: PlayerSince })[];
  /** Game Score from the players received, since the trade. */
  value: number;
  salaryIn: number;
}

/** What each received player has done for the team that got them, since the trade. */
export function gradeTrade(t: Trade, lines: SeasonLines, idByName: Map<string, string>, salaryOf: (id: string) => number | undefined): GradedSide[] {
  return t.sides.map((side) => {
    const got = side.got.map((a) => {
      if (a.kind !== 'player') return a;
      const id = idByName.get(nameKey(a.name));
      const p = id ? lines.ids.indexOf(id) : -1;
      const since: PlayerSince = { id, name: a.name, games: 0, pts: 0, gmsc: 0, salary: id ? salaryOf(id) : undefined };
      if (p >= 0) {
        for (const g of lines.games) {
          if (g[1].slice(0, 10) <= t.date || g[2] !== 2) continue;
          const l = g[6].find((x) => x[L.p] === p && x[L.min] > 0);
          if (!l || (l[L.home] ? g[3] : g[4]) !== side.teamId) continue;
          since.games++;
          since.pts += l[L.pts];
          since.gmsc += gameScore(l);
        }
      }
      return { ...a, since };
    });
    return {
      teamId: side.teamId,
      got,
      value: got.reduce((s, a) => s + ('since' in a && a.since ? a.since.gmsc : 0), 0),
      salaryIn: got.reduce((s, a) => s + ('since' in a && a.since?.salary ? a.since.salary : 0), 0),
    };
  });
}
