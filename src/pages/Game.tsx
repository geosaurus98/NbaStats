import { useMemo } from 'react';
import { teamColor } from '../lib/franchises';
import { CloseAlertToggle, MiniScoreboardButton, useCloseAlerts } from '../components/MiniScoreboard';
import { fromGame } from '../lib/miniBoard';
import { RefCrew } from '../components/Officiating';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { fetchSummary } from '../api/espn';
import { aggregateAssists } from '../api/normalize';
import type { Competitor, TeamBox } from '../api/types';
import { AssistNetwork } from '../components/AssistNetwork';
import { GameFlow, ShotChart } from '../components/GameCharts';
import { PlayFeed } from '../components/PlayFeed';
import { GamePreview } from '../components/TeamBits';
import { GameFactors } from '../components/TeamAnalytics';
import { LiveCentre } from '../components/LiveCentre';
import { ProjectedBox } from '../components/ProjectedBox';
import { MatchupNumbers } from '../components/MatchupNumbers';
import { RecapCard } from '../components/RecapCard';
import { ErrorBox, Loading } from '../components/Status';
import { TeamLogo } from '../components/TeamLogo';
import { useAsync } from '../hooks/useAsync';
import { fouledOut } from '../lib/liveGame';
import { formatDay, formatTime, toISODate, usDate } from '../lib/dates';

/** ESPN names a season by the year it ends: games from August on belong to the next one. */
const seasonOf = (iso: string) => {
  const d = new Date(iso);
  return d.getUTCFullYear() + (d.getUTCMonth() >= 7 ? 1 : 0);
};

const GAME_TABS = [
  { id: 'live', label: 'Live centre' },
  { id: 'box', label: 'Box score' },
  { id: 'charts', label: 'Charts' },
  { id: 'plays', label: 'Play-by-play' },
  { id: 'recap', label: 'Recap card' },
] as const;
type GameTab = (typeof GAME_TABS)[number]['id'];

export function Game() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { data, error, loading } = useAsync(
    (fresh) => fetchSummary(id, fresh),
    [id],
    (s) => (s.game.state === 'in' ? 30_000 : undefined),
  );
  const updated = useMemo(() => new Date(), [data]);
  const miniGames = useMemo(() => (data ? [fromGame(data.game)] : undefined), [data]);
  useCloseAlerts(miniGames);

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorBox error={error} />;
  if (!data) return null;

  const { game, teams, pbp } = data;
  const assists = aggregateAssists(pbp.assists, pbp.names);
  const periods = Math.max(game.home.linescores.length, game.away.linescores.length);
  const day = game.date ? usDate(new Date(game.date)) : '';
  // While a game is on, the live centre comes first; afterwards the box score does.
  const home: GameTab = game.state === 'in' ? 'live' : 'box';
  const asked = GAME_TABS.find((t) => t.id === params.get('tab'))?.id ?? home;
  const tab: GameTab = (asked === 'recap' && game.state !== 'post') || (asked === 'live' && game.state !== 'in') ? 'box' : asked;

  return (
    <section>
      <p className="muted links">
        <Link to={day ? `/scores?date=${day}` : '/scores'}>← {day ? formatDay(toISODate(new Date(game.date))) : 'Scores'}</Link>
        {game.venue && <span>{game.venue}</span>}
        {game.note && <span>{game.note}</span>}
        {data.officials?.length ? <span><Link to="/insights?tab=refs">Officials</Link>: {data.officials.join(', ')}</span> : null}
      </p>
      <h1 className="sr-only">{game.away.team.name} at {game.home.team.name}</h1>
      <h2 className="sr-only">Score and game details</h2>
      <div className="board">
        <BugTeam c={game.away} showScore={game.state !== 'pre'} />
        <div className={`bug-status ${game.state === 'in' ? 'live' : game.state === 'pre' ? 'pre' : 'final'}`}>
          <span className="bug-clock">
            {game.state === 'in' && <span className="live-dot" aria-hidden />}
            {game.state === 'pre' ? formatTime(game.date) : game.statusDetail || 'Final'}
          </span>
          {game.state === 'in' && <span className="updated">Updated {updated.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' })}, every 30 seconds</span>}
        </div>
        <BugTeam c={game.home} showScore={game.state !== 'pre'} home />
      </div>
      {periods > 0 && (
        <div className="board-lines">
          <table>
            <caption className="sr-only">Points by quarter</caption>
            <thead>
              <tr>
                <th className="left" scope="col">Team</th>
                {Array.from({ length: periods }, (_, i) => (
                  <th key={i} scope="col">{i < 4 ? `Q${i + 1}` : `OT${i > 4 ? i - 3 : ''}`}</th>
                ))}
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {[game.away, game.home].map((c) => (
                <tr key={c.team.id}>
                  <th className="left" scope="row"><i style={{ background: teamColor(c.team) }} aria-hidden />{c.team.abbr}</th>
                  {Array.from({ length: periods }, (_, i) => (
                    <td key={i}>{c.linescores[i] ?? '-'}</td>
                  ))}
                  <td className="total">{c.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {game.state !== 'post' && (
        <p className="mini-row">
          <CloseAlertToggle />{' '}
          <MiniScoreboardButton
            live={game.state === 'in'}
            load={async () => {
              const s = await fetchSummary(id, true);
              return { title: `${s.game.away.team.abbr} @ ${s.game.home.team.abbr}`, games: [fromGame(s.game, s.pbp.feed, s.teams)], updated: new Date() };
            }}
          />
        </p>
      )}


      {game.state === 'pre' ? (
        <>
          <GamePreview game={game} season={seasonOf(game.date)} />
          <MatchupNumbers game={game} season={seasonOf(game.date)} />
          <ProjectedBox game={game} season={seasonOf(game.date)} />
          {data.officials?.length ? <RefCrew officials={data.officials} season={seasonOf(game.date)} /> : <p className="muted small">The referees are usually named on the morning of the game.</p>}
          <p className="muted">Box score will appear once the game tips off.</p>
        </>
      ) : (
        <>
          <div className="tabs game-tabs">
            {GAME_TABS.filter((t) => (t.id !== 'recap' || game.state === 'post') && (t.id !== 'live' || game.state === 'in')).map((t) => (
              <button key={t.id} className={tab === t.id ? 'active' : ''} aria-pressed={tab === t.id} onClick={() => setParams(t.id === home ? {} : { tab: t.id }, { replace: true })}>{t.label}</button>
            ))}
          </div>
          {tab === 'live' && <LiveCentre summary={data} />}
          {tab === 'box' && (
            <>
              {teams.map((t) => (
                <BoxScore key={t.team.id} box={t} />
              ))}
              {teams.length === 2 && teams[0].teamStats.length > 0 && <TeamComparison a={teams[0]} b={teams[1]} />}
              {data.officials?.length ? <RefCrew officials={data.officials} season={seasonOf(game.date)} /> : null}
            </>
          )}
          {tab === 'charts' && (
            <>
              <GameFlow game={game} pbp={pbp} />
              {game.state === 'post' && <GameFactors season={seasonOf(game.date)} gameId={game.id} />}
              <ShotChart game={game} pbp={pbp} />
              {Object.keys(assists).length > 0 && (
                <>
                  <h2>Who assisted whom</h2>
                  <div className="two-col">
                    {[game.away.team, game.home.team].map((t) =>
                      assists[t.id] ? (
                        <div key={t.id} className="card">
                          <AssistNetwork data={assists[t.id]} title={t.name} />
                        </div>
                      ) : null,
                    )}
                  </div>
                </>
              )}
            </>
          )}
          {tab === 'plays' && <PlayFeed game={game} feed={pbp.feed} />}
          {tab === 'recap' && game.state === 'post' && <RecapCard summary={data} />}
        </>
      )}
    </section>
  );
}

function BugTeam({ c, showScore, home = false }: { c: Competitor; showScore: boolean; home?: boolean }) {
  return (
    <Link to={`/team/${c.team.id}`} className={`bug-team${home ? ' home' : ''}${c.winner === false ? ' lost' : ''}`} style={{ '--team': teamColor(c.team) } as React.CSSProperties}>
      <TeamLogo team={c.team} size={48} />
      <div>
        <div className="bug-name">{c.team.shortName}</div>
        {c.record && <div className="bug-rec">{c.record}</div>}
      </div>
      {showScore && <div className="bug-score">{c.score ?? '–'}</div>}
    </Link>
  );
}

const COMPARE = ['FG', 'Field Goal %', '3PT', 'Three Point %', 'FT', 'Free Throw %', 'Rebounds', 'Assists', 'Steals', 'Blocks', 'Turnovers', 'Points in Paint', 'Fast Break Points', 'Largest Lead'];

function TeamComparison({ a, b }: { a: TeamBox; b: TeamBox }) {
  const bMap = new Map(b.teamStats.map((s) => [s.label, s.value]));
  const rows = a.teamStats.filter((s) => COMPARE.includes(s.label) && bMap.has(s.label));
  if (rows.length === 0) return null;
  return (
    <>
      <h2>Team stats</h2>
      <div className="table-wrap narrow">
        <table>
          <thead>
            <tr>
              <th>{a.team.abbr}</th>
              <td />
              <th>{b.team.abbr}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.label}>
                <td>{s.value}</td>
                <td className="muted">{s.label}</td>
                <td>{bMap.get(s.label)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function BoxScore({ box }: { box: TeamBox }) {
  const played = box.players.filter((p) => !p.dnp);
  const dnp = box.players.filter((p) => p.dnp);
  const pf = box.labels.indexOf('PF');
  return (
    <>
      <h2 className="team-title has-team" style={{ '--team': teamColor(box.team) } as React.CSSProperties}>
        <TeamLogo team={box.team} size={24} /> {box.team.name}
      </h2>
      <div className="table-wrap">
        <table className="box">
          <thead>
            <tr>
              <th className="left">Player</th>
              {box.labels.map((l) => (
                <th key={l}>{l}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {played.map((p, i) => (
              <tr key={p.id || p.name} className={p.starter && !played[i + 1]?.starter ? 'cut' : undefined}>
                <td className="left nowrap">
                  {p.id ? <Link to={`/player/${p.id}`}>{p.name}</Link> : p.name}{' '}
                  {p.position && <span className="muted small">{p.position}</span>}
                  {pf >= 0 && fouledOut(Number(p.stats[pf]) || 0) && <span className="loss small"> · fouled out</span>}
                </td>
                {p.stats.map((s, j) => (
                  <td key={j} className={box.labels[j] === 'PTS' ? 'sorted' : undefined}>{s}</td>
                ))}
              </tr>
            ))}
            {box.totals.length > 0 && (
              <tr className="totals">
                <td className="left">Totals</td>
                {box.totals.map((s, j) => (
                  <td key={j}>{s}</td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {dnp.length > 0 && (
        <p className="muted small">
          DNP: {dnp.map((p) => `${p.name}${p.reason ? ` (${p.reason.toLowerCase()})` : ''}`).join(', ')}
        </p>
      )}
    </>
  );
}
