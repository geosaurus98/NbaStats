// Data health: when each bundled dataset was last refreshed, how complete it
// is, and how the daily data job has been doing, so stale data is obvious.
// The counts are made when the site is built (src/lib/health.ts).
import { Link } from 'react-router-dom';
import { Loading } from '../components/Status';
import { useAsync } from '../hooks/useAsync';
import { DEFAULT_SEASON, seasonInfo } from '../lib/seasons';
import type { SeasonHealth } from '../lib/health';

/** The GitHub repository the site is published from (for the daily job's history). */
function repo(): string {
  if (typeof location !== 'undefined' && /\.github\.io$/.test(location.hostname)) {
    const owner = location.hostname.split('.')[0];
    const name = location.pathname.split('/').filter(Boolean)[0];
    if (owner && name) return `${owner}/${name}`;
  }
  return 'geosaurus98/NbaStats';
}

const hoursAgo = (iso: string) => (Date.now() - Date.parse(iso)) / 3600e3;
const ago = (iso: string) => {
  const h = hoursAgo(iso);
  return h < 1 ? 'under an hour ago' : h < 48 ? `${Math.round(h)} hours ago` : `${Math.round(h / 24)} days ago`;
};

interface Check {
  label: string;
  value: string;
  ok: boolean | undefined;
  note?: string;
}

export function Status() {
  const data = useAsync(async () => (await import('virtual:health')).default, []);
  const runs = useAsync(async () => {
    const res = await fetch(`https://api.github.com/repos/${repo()}/actions/workflows/snapshot.yml/runs?per_page=8`);
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    const j = (await res.json()) as { workflow_runs: { id: number; status: string; conclusion: string | null; event: string; created_at: string; html_url: string; head_branch: string }[] };
    return j.workflow_runs;
  }, []);
  if (data.loading || !data.data) return <Loading label="Checking every dataset…" />;
  const { seasons, careers, franchises, hof, coaches, graph } = data.data;
  const checks = (s: SeasonHealth): Check[] => [
    { label: 'Last refreshed', value: `${new Date(s.generatedAt).toLocaleString()} (${ago(s.generatedAt)})`, ok: s.inProgress ? hoursAgo(s.generatedAt) < 36 : true, note: s.inProgress ? 'Refreshed every day while the season is on.' : 'Season finished: no more refreshes needed.' },
    { label: 'Regular-season games', value: `${s.played} played of ${s.scheduled}`, ok: s.scheduled >= 1200 },
    { label: 'Box scores (player lines)', value: `${s.lines} of ${s.played} games`, ok: s.played === 0 ? undefined : s.lines >= s.played - 2 },
    { label: 'Play-by-play', value: `${s.pbp} of ${s.played} games`, ok: s.played === 0 ? undefined : s.pbp >= s.played * 0.97, note: 'Lineups, clutch, shot charts and win probability come from this.' },
    { label: 'Win probability', value: `${s.wpa} players`, ok: s.played === 0 ? undefined : s.wpa > 100 },
    ...(s.inProgress
      ? [
          { label: 'Injury report', value: `${s.injuries} players`, ok: s.injuries > 0 },
          { label: 'Payrolls', value: `${s.payrolls} of 30 teams`, ok: s.payrolls >= 28 },
        ]
      : []),
  ];
  const history: Check[] = [
    { label: 'Career stats', value: `through ${seasonInfo(careers).label}`, ok: careers >= DEFAULT_SEASON - 1, note: 'Basketball-Reference adds a season once it has finished.' },
    { label: 'Franchise seasons and drafts', value: `through ${seasonInfo(franchises).label}`, ok: franchises >= DEFAULT_SEASON - 1 },
    { label: 'Coaches & front offices', value: coaches.generatedAt ? `${coaches.count} coaches, built ${ago(coaches.generatedAt)}` : 'not fetched yet', ok: !!coaches.generatedAt && hoursAgo(coaches.generatedAt) < 9 * 24, note: 'Refreshed every Monday from Basketball-Reference.' },
    { label: 'Teammate graph (6 Degrees)', value: `${graph.players.toLocaleString()} players, built ${ago(graph.generatedAt)}`, ok: hoursAgo(graph.generatedAt) < 72 },
    { label: 'Hall of Fame list', value: `${hof} players`, ok: hof > 100 },
  ];
  const icon = (ok: boolean | undefined) => (ok === undefined ? <span className="muted">–</span> : ok ? <span className="win" aria-label="OK">✔</span> : <span className="loss" aria-label="Needs attention">⚠</span>);
  const problems = [...seasons.flatMap(checks), ...history].filter((c) => c.ok === false).length;
  return (
    <section>
      <h1>Data health</h1>
      <h2 className="sr-only">Checks</h2>
      <p className={problems ? 'loss' : 'win'}><b>{problems ? `${problems} thing${problems === 1 ? '' : 's'} need${problems === 1 ? 's' : ''} attention.` : 'Everything is up to date.'}</b></p>
      <p className="muted">The site bundles a daily snapshot of each season, built by a GitHub Action from ESPN and Basketball-Reference. Live scores, box scores and player pages always come straight from ESPN.</p>
      <div className="two-col">
        {seasons.map((s) => (
          <div key={s.year} className="table-wrap">
            <h3 className="table-title">{seasonInfo(s.year).label}{s.inProgress ? ' (in progress)' : ''}</h3>
            <table>
              <tbody>
                {checks(s).map((c) => (
                  <tr key={c.label} title={c.note}>
                    <td className="left">{c.label}</td>
                    <td className="left">{c.value}</td>
                    <td>{icon(c.ok)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        <div className="table-wrap">
          <h3 className="table-title">History</h3>
          <table>
            <tbody>
              {history.map((c) => (
                <tr key={c.label} title={c.note}>
                  <td className="left">{c.label}</td>
                  <td className="left">{c.value}</td>
                  <td>{icon(c.ok)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="table-wrap job-runs">
        <h3 className="table-title">Daily data job (latest runs)</h3>
        {runs.loading && <p className="small muted">Asking GitHub…</p>}
        {runs.error && <p className="small muted">Couldn't reach GitHub ({runs.error.message}); the checks above still apply.</p>}
        {runs.data && (
          <table>
            <tbody>
              {runs.data.map((r) => (
                <tr key={r.id}>
                  <td className="left">{new Date(r.created_at).toLocaleString()}</td>
                  <td className="left muted">{r.event === 'schedule' ? 'daily' : r.event === 'workflow_dispatch' ? 'manual' : 'code change'}, {r.head_branch}</td>
                  <td className={r.conclusion === 'success' ? 'win' : r.conclusion ? 'loss' : 'muted'}>{r.conclusion ?? r.status}</td>
                  <td><a href={r.html_url}>log</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="small"><Link to="/guide">What's on this site</Link></p>
    </section>
  );
}
