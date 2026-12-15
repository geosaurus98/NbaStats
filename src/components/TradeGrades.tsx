// Trades & signings → Trade grades: every two-team trade this season, what each
// side got, and what those players have done for their new team since (Game
// Score, a one-number box-score rating). Plus each front office's net so far.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { seasonSnapshot } from '../api/espn';
import { loadLines } from '../api/linesStore';
import { useAsync } from '../hooks/useAsync';
import { nameKey } from '../lib/boxTotals';
import { formatShortDate } from '../lib/dates';
import { FRANCHISES } from '../lib/franchises';
import { DEFAULT_SEASON } from '../lib/seasons';
import { gradeTrade, pairTrades, PICK_SEASON, pickValue, tradeParts, type GradedSide } from '../lib/tradeGrades';
import { loadTransactions } from '../lib/transactionsStore';
import { useStaff } from './Staff';
import { Empty, Loading } from './Status';
import { TeamLogo } from './TeamLogo';
import { withParts } from '../lib/snapshotParts';

const money = (v: number) => `$${(v / 1e6).toFixed(1)}M`;
const sgn = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(0)}`;
/** A lead smaller than this (Game Score) isn't called. */
const CALL = 15;

function TradeGradesBody() {
  const season = DEFAULT_SEASON;
  const snap = seasonSnapshot(season);
  const staff = useStaff();
  const data = useAsync(async () => Promise.all([loadTransactions(), loadLines(season)]), [season]);
  const graded = useMemo(() => {
    const [tx, lines] = data.data ?? [];
    if (!tx || !lines || !snap) return undefined;
    const { parts, threeTeam } = tradeParts(tx.moves, snap.teams);
    const ids = new Map(Object.entries(snap.players ?? {}).map(([id, n]) => [nameKey(n), id]));
    const salary = new Map(Object.values(snap.payroll ?? {}).flat().filter((p) => p.espn).map((p) => [p.espn!, p.salaries[0] ?? 0]));
    const trades = pairTrades(parts).map((t) => ({ t, sides: gradeTrade(t, lines, ids, (id) => salary.get(id)) }));
    return { trades, threeTeam };
  }, [data.data, snap]);
  if (data.loading) return <Loading />;
  if (!graded || !snap) return <Empty>Needs this season’s transactions and box scores.</Empty>;
  const teams = new Map(snap.teams.map((t) => [t.id, t]));
  // Each team's net: Game Score from players it got minus Game Score from players it sent (for their new teams).
  const net = new Map<string, { trades: number; net: number }>();
  for (const { sides } of graded.trades) {
    for (const s of sides) {
      const other = sides.find((o) => o !== s)!;
      const r = net.get(s.teamId) ?? { trades: 0, net: 0 };
      r.trades++;
      r.net += s.value - other.value;
      net.set(s.teamId, r);
    }
  }
  const execs = (teamId: string) => {
    const f = FRANCHISES.find((x) => x.espnId === teamId);
    const code = f?.codes[f.codes.length - 1];
    return code ? (staff.data?.executives[code] ?? []).filter((e) => e.end === 'present' || !e.end).map((e) => e.name) : [];
  };
  const side = (s: GradedSide, lead: number) => {
    const t = teams.get(s.teamId);
    return (
      <div className={`tg-side${lead >= CALL ? ' ahead' : ''}`}>
        <div className="tg-team">
          {t && <TeamLogo team={t} size={20} />} <b>{t?.abbr ?? s.teamId}</b> got
          {lead >= CALL && <span className="win small">, ahead so far</span>}
        </div>
        <ul>
          {s.got.length === 0 && <li className="muted small">Not listed</li>}
          {s.got.map((a, i) => (
            <li key={i}>
              {'since' in a && a.since?.id ? <Link to={`/player/${a.since.id}`}>{a.name}</Link> : a.name}
              {'since' in a && a.since ? (
                <span className="muted small">
                  , {a.since.games ? `${a.since.games} g, ${(a.since.pts / a.since.games).toFixed(1)} pts, Game Score ${a.since.gmsc.toFixed(0)}` : 'no games for them yet'}
                  {a.since.salary ? `, ${money(a.since.salary)}` : ''}
                </span>
              ) : a.kind === 'pick' && pickValue(a.name) > 0 ? (
                <span className="muted small">, worth about {pickValue(a.name).toFixed(0)}</span>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="small">
          Value: <b>{s.value.toFixed(0)}</b>
          {s.picks > 0 ? ` (${(s.value - s.picks).toFixed(0)} Game Score so far + ${s.picks.toFixed(0)} in picks)` : ' Game Score so far'}
          {s.salaryIn ? `, ${money(s.salaryIn)} this season` : ''}
        </div>
      </div>
    );
  };
  const table = [...net].sort((a, b) => b[1].net - a[1].net);
  return (
    <>
      <p className="muted">
        Every two-team trade this season, and what each side has got from it so far: the Game Score (a one-number box-score rating) of the players it received, in their games for it since the trade. A draft pick counts as
        one season of what a typical pick in its round produces (about {Math.round(PICK_SEASON.first)} Game Score for a first-rounder, {PICK_SEASON.second} for a second), halved because it’s in the future;
        a swap counts a quarter, and cash and “draft considerations” nothing. Three-team trades are listed under All moves but not graded.
      </p>
      <div className="tg-trades">
        {graded.trades.map(({ t, sides }, i) => {
          const [a, b] = sides;
          return (
            <div key={i} className="card tg-trade">
              <div className="muted small">{formatShortDate(`${t.date}T12:00Z`)}</div>
              <div className="tg-sides">
                {side(a, a.value - b.value)}
                {side(b, b.value - a.value)}
              </div>
            </div>
          );
        })}
      </div>
      <h2>Front offices</h2>
      <p className="muted">Each team’s net from its trades this season: the value it got (players’ Game Score since, plus picks) minus the value it gave up.</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="left">Team</th>
              <th>Trades</th>
              <th>Net Game Score</th>
              <th className="left">Front office</th>
            </tr>
          </thead>
          <tbody>
            {table.map(([id, r]) => {
              const t = teams.get(id);
              return (
                <tr key={id}>
                  <td className="left">{t ? <Link to={`/team/${t.id}`} className="team-cell"><TeamLogo team={t} size={18} />{t.abbr}</Link> : id}</td>
                  <td>{r.trades}</td>
                  <td className={r.net >= CALL ? 'win' : r.net <= -CALL ? 'loss' : undefined}>{sgn(r.net)}</td>
                  <td className="left small">{execs(id).join(', ') || '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small">Players are matched by name to this season’s box scores; a trade line ESPN worded unusually may show a side as “Not listed”.</p>
    </>
  );
}

export const TradeGrades = withParts(TradeGradesBody, ['payroll'], () => DEFAULT_SEASON);
