// Halfway report: every team against its preseason projection, its biggest
// surprise player, and the schedule it has left.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchLeagueGames, seasonSnapshot } from '../api/espn';
import { loadSnapshot } from '../api/snapshotStore';
import { Empty, Loading } from '../components/Status';
import { TeamLogo } from '../components/TeamLogo';
import { useAsync } from '../hooks/useAsync';
import { candidates } from '../lib/awards';
import { formatShortDate } from '../lib/dates';
import { halfwayReport, type TeamReport } from '../lib/halfway';
import { useSeason } from '../SeasonContext';

type Sort = 'diff' | 'pace' | 'sos';
const pct = (v: number) => v.toFixed(3).replace(/^0/, '');
const sgn = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;

export function Halfway() {
  const { season } = useSeason();
  const [sort, setSort] = useState<Sort>('diff');
  const data = useAsync(async () => {
    const [now, prev, prevSnap] = await Promise.all([
      fetchLeagueGames(season.year, 2),
      fetchLeagueGames(season.year - 1, 2).catch(() => undefined),
      loadSnapshot(season.year - 1).catch(() => undefined),
    ]);
    return { games: now.games, prevGames: prev?.games, prevSnap };
  }, [season.year]);
  const snap = seasonSnapshot(season.year);
  const rows = useMemo(() => {
    if (!data.data || !snap) return undefined;
    return halfwayReport(data.data.games, data.data.prevGames, candidates(snap).list, data.data.prevSnap ? candidates(data.data.prevSnap).list : []);
  }, [data.data, snap]);
  if (data.loading) return <Loading />;
  if (!rows?.length || !snap) return <section><h1>Halfway report</h1><Empty>No games in this season’s data yet.</Empty></section>;
  const teams = new Map(snap.teams.map((t) => [t.id, t]));
  const played = Math.round(rows.reduce((a, r) => a + r.wins + r.losses, 0) / rows.length);
  const key = (r: TeamReport) => (sort === 'diff' ? r.pace - r.preseason : sort === 'pace' ? r.pace : r.remainingSos);
  const sorted = [...rows].sort((a, b) => key(b) - key(a));
  const head = (k: Sort, label: string, title: string) => (
    <th className={`sortable${sort === k ? ' sorted' : ''}`} aria-sort={sort === k ? 'descending' : 'none'} title={title}>
      <button className="link" onClick={() => setSort(k)}>{label}</button>
    </th>
  );
  const best = [...rows].sort((a, b) => b.pace - b.preseason - (a.pace - a.preseason));
  return (
    <section>
      <h1>{season.label} halfway report</h1>
      <h2 className="sr-only">Every team so far</h2>
      <p className="muted">
        {played >= 41 ? `Past the halfway mark (${played} games a team on average).` : `${played} games a team on average, ${41 - played} to the halfway mark.`} Each team’s pace against what its rating going into the
        season predicted, the player doing most beyond last season, and the schedule left.
      </p>
      <div className="stat-tiles">
        {best.slice(0, 2).map((r) => (
          <div key={r.teamId} className="tile">
            <div className="tile-value win">{sgn(r.pace - r.preseason)}</div>
            <div className="tile-label">{teams.get(r.teamId)?.name}: on pace for {r.pace.toFixed(0)} wins, projected {r.preseason.toFixed(0)}</div>
          </div>
        ))}
        {best.slice(-2).reverse().map((r) => (
          <div key={r.teamId} className="tile">
            <div className="tile-value loss">{sgn(r.pace - r.preseason)}</div>
            <div className="tile-label">{teams.get(r.teamId)?.name}: on pace for {r.pace.toFixed(0)} wins, projected {r.preseason.toFixed(0)}</div>
          </div>
        ))}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="left">Team</th>
              <th>W-L</th>
              {head('pace', 'On pace for', 'Wins over 82 games at this win %')}
              <th title="Wins its rating going into the season predicted for the whole schedule">Preseason</th>
              {head('diff', 'Difference', 'On-pace wins minus the preseason projection')}
              <th className="left">Surprise player</th>
              {head('sos', 'Schedule left', 'Average win % of the opponents still to play')}
              <th className="left hide-sm" title="The ten games left with the strongest opponents">Toughest 10-game stretch</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const t = teams.get(r.teamId);
              const d = r.pace - r.preseason;
              return (
                <tr key={r.teamId}>
                  <td className="left">{t ? <Link to={`/team/${t.id}`} className="team-cell"><TeamLogo team={t} size={18} />{t.abbr}</Link> : r.teamId}</td>
                  <td>{r.wins}-{r.losses}</td>
                  <td>{r.pace.toFixed(0)}</td>
                  <td className="muted">{r.preseason.toFixed(0)}</td>
                  <td className={d >= 3 ? 'win' : d <= -3 ? 'loss' : undefined}>{sgn(d)}</td>
                  <td className="left small">
                    {r.surprise ? (
                      <>
                        <Link to={`/player/${r.surprise.c.id}`}>{r.surprise.c.name}</Link>{' '}
                        <span className="muted">{r.surprise.before ? `${sgn(r.surprise.change)} Game Score a game` : `new · ${r.surprise.c.gmsc.toFixed(1)} Game Score a game`}</span>
                      </>
                    ) : (
                      '–'
                    )}
                  </td>
                  <td>{pct(r.remainingSos)}</td>
                  <td className="left small hide-sm">{r.toughest ? <>{formatShortDate(r.toughest.from)} – {formatShortDate(r.toughest.to)} <span className="muted">({pct(r.toughest.sos)})</span></> : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        Preseason: last season’s Elo ratings pulled a quarter of the way back to average, played over this season’s whole schedule. Surprise player: the biggest rise in Game Score per game from last season
        (10+ games this season, 20+ last), or the best newcomer. Schedule strength uses opponents’ current records.
      </p>
    </section>
  );
}
