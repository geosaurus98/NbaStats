import { Link, useSearchParams } from 'react-router-dom';
import { CupTable } from '../components/CupTable';
import { PictureByDate } from '../components/PictureByDate';
import { fetchStandings } from '../api/espn';
import { RaceChart } from '../components/RaceChart';
import { ErrorBox, Loading } from '../components/Status';
import { TeamLogo } from '../components/TeamLogo';
import { useAsync } from '../hooks/useAsync';
import { useSeason } from '../SeasonContext';
import { useTeamRow } from '../hooks/useTeamRow';
import { TeamName } from '../components/TeamName';

export function Standings() {
  const { season } = useSeason();
  const teamRow = useTeamRow();
  const { data, error, loading } = useAsync(() => fetchStandings(season.year), [season.year]);
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'cup' ? 'cup' : params.get('view') === 'date' ? 'date' : 'table';

  return (
    <section>
      <div className="page-head">
        <h1>{season.label} {view === 'cup' ? 'NBA Cup' : view === 'date' ? 'standings on any date' : 'standings'}</h1>
      <h2 className="sr-only">Tables</h2>
        <div className="segmented">
          <button className={view === 'table' ? 'active' : ''} aria-pressed={view === 'table'} onClick={() => setParams({}, { replace: true })}>Standings</button>
          <button className={view === 'date' ? 'active' : ''} aria-pressed={view === 'date'} onClick={() => setParams({ view: 'date' }, { replace: true })}>On any date</button>
          <button className={view === 'cup' ? 'active' : ''} aria-pressed={view === 'cup'} onClick={() => setParams({ view: 'cup' }, { replace: true })}>NBA Cup</button>
        </div>
      </div>
      {loading && <Loading />}
      {view === 'cup' && data && <CupTable season={season.year} conferences={data} />}
      {view === 'date' && data && <PictureByDate season={season.year} conferences={data} />}
      {view === 'table' && (
      <>
      {error && <ErrorBox error={error} />}
      <div className="two-col">
        {data?.map((conf) => (
          <div key={conf.name} className="table-wrap">
            <h2>{conf.name}</h2>
            <table className="standings-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th className="left">Team</th>
                  <th>W</th>
                  <th>L</th>
                  <th>PCT</th>
                  <th>GB</th>
                  <th>Home</th>
                  <th>Road</th>
                  <th>L10</th>
                  <th>Strk</th>
                  <th>PPG</th>
                  <th>OPP</th>
                </tr>
              </thead>
              <tbody>
                {conf.rows.map((r, i) => (
                  <tr key={r.team.id} {...teamRow(r.team, i === 5 ? 'cut playoff' : i === 9 ? 'cut playin' : undefined)}>
                    <td>{r.seed ?? i + 1}</td>
                    <td className="left">
                      <Link to={`/team/${r.team.id}`} className="team-cell">
                        <TeamLogo team={r.team} size={20} />
                        <TeamName team={r.team} />
                      </Link>
                    </td>
                    <td>{r.wins}</td>
                    <td>{r.losses}</td>
                    <td>{r.pct.toFixed(3).replace(/^0/, '')}</td>
                    <td>{r.gb}</td>
                    <td>{r.home}</td>
                    <td>{r.road}</td>
                    <td>{r.last10}</td>
                    <td>{r.streak}</td>
                    <td>{r.ppg?.toFixed(1) ?? '-'}</td>
                    <td>{r.oppPpg?.toFixed(1) ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <p className="muted small">Line after 6th: guaranteed playoff spots. Line after 10th: play-in cut-off.</p>
      {data && data.length > 0 && <RaceChart season={season.year} conferences={data} />}
      </>
      )}
    </section>
  );
}
