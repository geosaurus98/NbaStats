// Trades & signings: every move this season, newest first, by team and kind.
// Data: src/data/transactions.json (daily from ESPN's transactions feed).
import { useMemo, useState } from 'react';
import { TradeGrades } from '../components/TradeGrades';
import { Link, useSearchParams } from 'react-router-dom';
import { seasonSnapshot } from '../api/espn';
import { Empty, Loading } from '../components/Status';
import { TeamLogo } from '../components/TeamLogo';
import { useAsync } from '../hooks/useAsync';
import { formatShortDate } from '../lib/dates';
import { DEFAULT_SEASON } from '../lib/seasons';
import type { MoveKind } from '../lib/transactions';
import { loadTransactions } from '../lib/transactionsStore';

export const KIND_LABEL: Record<MoveKind, string> = { trade: 'Trade', signing: 'Signing', extension: 'Extension', waived: 'Waived', coach: 'Coaching', other: 'Other' };
const KINDS: (MoveKind | 'all')[] = ['all', 'trade', 'signing', 'extension', 'waived', 'coach', 'other'];

export function Transactions() {
  const data = useAsync(() => loadTransactions(), []);
  const [params, setParams] = useSearchParams();
  const kind = (KINDS.find((k) => k === params.get('kind')) ?? 'all') as MoveKind | 'all';
  const team = params.get('team') ?? '';
  const grades = params.get('view') === 'grades';
  const [shown, setShown] = useState(60);
  const teams = useMemo(() => [...(seasonSnapshot(DEFAULT_SEASON)?.teams ?? [])].sort((a, b) => a.name.localeCompare(b.name)), []);
  const byId = new Map(teams.map((t) => [t.id, t]));
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v && v !== 'all') next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
    setShown(60);
  };
  if (data.loading) return <Loading />;
  const d = data.data;
  const moves = (d?.moves ?? []).filter((m) => (kind === 'all' || m[2] === kind) && (!team || m[1] === team));
  const count = (k: MoveKind) => (d?.moves ?? []).filter((m) => m[2] === k && (!team || m[1] === team)).length;
  const label = d ? `${d.season - 1}-${String(d.season).slice(2)}` : '';
  return (
    <section>
      <h1>Trades &amp; signings</h1>
      <h2 className="sr-only">Every move this season</h2>
      <div className="tabs">
        <button className={!grades ? 'active' : ''} aria-pressed={!grades} onClick={() => setParams({}, { replace: true })}>All moves</button>
        <button className={grades ? 'active' : ''} aria-pressed={grades} onClick={() => setParams({ view: 'grades' }, { replace: true })}>Trade grades</button>
      </div>
      {grades ? (
        <TradeGrades />
      ) : !d ? (
        <Empty>Transactions haven’t been fetched yet. They’re refreshed daily.</Empty>
      ) : (
        <>
          <p className="muted">Every trade, signing, extension and waiver since the {label} offseason began, newest first. G League assignments are left out.</p>
          <div className="actions">
            <select aria-label="Team" value={team} onChange={(e) => set('team', e.target.value)}>
              <option value="">All teams</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
          <div className="chips" role="group" aria-label="Kind of move">
            {KINDS.map((k) => (
              <button key={k} className={`chip${kind === k ? ' active' : ''}`} aria-pressed={kind === k} onClick={() => set('kind', k)}>
                {k === 'all' ? 'All' : `${KIND_LABEL[k]} (${count(k)})`}
              </button>
            ))}
          </div>
          {moves.length === 0 ? (
            <Empty>No moves match.</Empty>
          ) : (
            <ul className="moves">
              {moves.slice(0, shown).map((m, i) => {
                const t = byId.get(m[1]);
                return (
                  <li key={`${m[0]}-${m[1]}-${i}`} className="move">
                    <span className="muted small move-date">{formatShortDate(`${m[0]}T12:00Z`)}</span>
                    <span className="move-team">{t ? <Link to={`/team/${t.id}`} className="team-cell"><TeamLogo team={t} size={18} />{t.abbr}</Link> : null}</span>
                    <span className={`move-kind kind-${m[2]}`}>{KIND_LABEL[m[2]]}</span>
                    <span className="move-text">{m[3]}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {moves.length > shown && <button className="chip" onClick={() => setShown(shown + 100)}>Show more ({moves.length - shown} left)</button>}
          <p className="muted small">From ESPN, refreshed daily{d.generatedAt ? ` (last ${new Date(d.generatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })})` : ''}. A trade appears once for each team in it.</p>
        </>
      )}
    </section>
  );
}

/** Team page: the team's latest moves. */
export function TeamMoves({ teamId }: { teamId: string }) {
  const data = useAsync(() => loadTransactions(), []);
  const moves = (data.data?.moves ?? []).filter((m) => m[1] === teamId && m[2] !== 'other').slice(0, 6);
  if (!moves.length) return null;
  return (
    <div className="card">
      <h3>Latest moves</h3>
      <ul className="moves compact">
        {moves.map((m, i) => (
          <li key={i} className="move">
            <span className="muted small move-date">{formatShortDate(`${m[0]}T12:00Z`)}</span>
            <span className={`move-kind kind-${m[2]}`}>{KIND_LABEL[m[2]]}</span>
            <span className="move-text small">{m[3]}</span>
          </li>
        ))}
      </ul>
      <p className="muted small"><Link to={`/transactions?team=${teamId}`}>Every move this season →</Link></p>
    </div>
  );
}
