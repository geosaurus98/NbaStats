// Awards → All-Star race: each conference's twelve if they were picked today.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { seasonSnapshot } from '../api/espn';
import { useAsync } from '../hooks/useAsync';
import { pickTeam, type AllStar } from '../lib/allStar';
import { candidates } from '../lib/awards';
import { loadCareers } from '../lib/careers';
import { findPlayer } from '../lib/teammates';
import { loadTeammateGraph } from '../lib/teammateStore';
import { Empty, Loading } from './Status';
import { TeamLogo } from './TeamLogo';

export function AllStarRace({ season, done }: { season: number; done: boolean }) {
  const snap = seasonSnapshot(season);
  // Positions come from the all-time data (by ESPN id, or by name for past seasons).
  const pos = useAsync(async () => {
    const [careers, graph] = await Promise.all([loadCareers(), loadTeammateGraph()]);
    return (id: string) => {
      const i = graph.data.espn?.[id] ?? findPlayer(graph.data, snap?.players?.[id] ?? '');
      return i != null ? careers.pos?.[i] ?? '' : '';
    };
  }, [season]);
  const conferences = useMemo(() => {
    if (!snap || !pos.data) return undefined;
    const list = candidates(snap).list;
    return snap.standings.map((c) => {
      const ids = new Set(c.rows.map((r) => r.team.id));
      return { name: c.name, ...pickTeam(list.filter((x) => ids.has(x.teamId)), pos.data!) };
    });
  }, [snap, pos.data]);
  if (!snap?.box?.['2']) return <Empty>No box-score totals for this season yet. Pick an earlier season from the menu at the top.</Empty>;
  if (!conferences) return <Loading />;
  const teams = new Map(snap.teams.map((t) => [t.id, t]));
  const row = (p: AllStar) => {
    const t = teams.get(p.c.teamId);
    return (
      <li key={p.c.id}>
        {t && <TeamLogo team={t} size={16} />} <Link to={`/player/${p.c.id}`}>{p.c.name}</Link>{' '}
        <span className="muted small">{p.court === 'G' ? 'G' : 'F/C'} · {t?.abbr} · {p.c.ppg.toFixed(1)}/{p.c.rpg.toFixed(1)}/{p.c.apg.toFixed(1)}</span>
      </li>
    );
  };
  return (
    <>
      <p className="muted">
        {done ? 'Who the model would have picked.' : 'If the All-Star teams were picked today.'} Each conference gets five starters (two guards, three frontcourt players) and seven reserves
        (two guards, three frontcourt, two wild cards), ranked by box-score production per game with a little for team record. Fan, player and media votes pick the real starters, so popularity can change things.
      </p>
      <div className="two-col">
        {conferences.map((c) => (
          <div key={c.name} className="card">
            <h3>{c.name}</h3>
            <h4>Starters</h4>
            <ol>{c.picks.filter((p) => p.role === 'starter').map(row)}</ol>
            <h4>Reserves</h4>
            <ol start={6}>{c.picks.filter((p) => p.role === 'reserve').map(row)}</ol>
            {c.next.length > 0 && <p className="muted small">Next in line: {c.next.map((p) => p.c.name).join(', ')}</p>}
          </div>
        ))}
      </div>
      <p className="muted small">Numbers are points/rebounds/assists per game. Players need 20+ minutes a game and to have played half their team’s games (up to 10).</p>
    </>
  );
}
