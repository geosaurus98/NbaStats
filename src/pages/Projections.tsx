import { useState } from 'react';
import { GroupedTabs, type TabGroup } from '../components/GroupedTabs';
import { ModelReportCard, PowerPoll } from '../components/SeasonExtras';
import { PickEm } from '../components/PickEm';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import type { Game } from '../api/types';
import { buildModel, SIMS, type Model } from '../lib/projectionModel';
import { gamePicker, type GamePick } from '../lib/teamContext';
import { LineChart } from '../components/Charts';
import { WhatIf } from '../components/WhatIf';
import { InjuryWhatIf } from '../components/InjuryWhatIf';
import { PreseasonVsNow } from '../components/PreseasonVsNow';
import { ErrorBox, Loading } from '../components/Status';
import { TeamLogo } from '../components/TeamLogo';
import { useAsync } from '../hooks/useAsync';
import { formatShortDate, formatTime } from '../lib/dates';
import { seededRandom } from '../lib/games';
import { isFinal } from '../lib/league';
import { ELO_MEAN, GAME_LENGTH, HOME_ADV, RATING_NOISE, ratingsAt, simulate, type TeamOdds } from '../lib/projections';
import { useSeason } from '../SeasonContext';
import { oddsPct } from '../lib/format';

const HISTORY_SIMS = 1000;
const SLOT_COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)'];
const WEEK = 7 * 864e5;

type ProjectionTab = 'odds' | 'ratings' | 'whatif' | 'injury' | 'preseason' | 'report' | 'poll' | 'pickem';
/** The page's views, in three sections so the tab bar fits. */
const PROJECTION_GROUPS: TabGroup<ProjectionTab>[] = [
  { label: 'Odds', tabs: [{ id: 'odds', label: 'Playoff odds' }, { id: 'whatif', label: 'What if' }, { id: 'injury', label: 'Injury what-if' }] },
  { label: 'Model', tabs: [{ id: 'ratings', label: 'Power ratings' }, { id: 'preseason', label: 'Preseason vs now' }, { id: 'report', label: 'Model report card' }] },
  { label: 'Play', tabs: [{ id: 'pickem', label: "Pick'em" }, { id: 'poll', label: 'Your power poll' }] },
];

export function Projections() {
  const { season } = useSeason();
  const [params, setParams] = useSearchParams();
  const tab = (['ratings', 'whatif', 'injury', 'preseason', 'report', 'poll', 'pickem'] as const).find((t) => t === params.get('tab')) ?? 'odds';
  const { data, error, loading } = useAsync(() => buildModel(season.year), [season.year]);
  // Upcoming games' chances, injuries included: only the views that show single games wait for them.
  const { data: chances } = useAsync(async () => gamePicker(season.year, (await buildModel(season.year)).elo.ratings), [season.year]);
  // The draft lottery moved to the Draft hub.
  if (params.get('tab') === 'lottery') return <Navigate to="/draft" replace />;

  return (
    <section>
      <h1>{season.label} projections</h1>
      <h2 className="sr-only">Projections</h2>
      <GroupedTabs groups={PROJECTION_GROUPS} active={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} />
      {loading && <Loading label="Rating every team and simulating the season…" />}
      {error && <ErrorBox error={error} />}
      {data && tab === 'odds' && <Odds model={data} />}
      {data && !chances && (tab === 'ratings' || tab === 'whatif' || tab === 'pickem') && <Loading />}
      {data && chances && tab === 'ratings' && <Ratings model={data} chances={chances} />}
      {data && chances && tab === 'whatif' && <WhatIf model={data} season={season.year} chances={chances} />}
      {data && tab === 'injury' && <InjuryWhatIf model={data} season={season.year} />}
      {data && tab === 'preseason' && <PreseasonVsNow model={data} season={season.year} />}
      {data && tab === 'report' && <ModelReportCard model={data} />}
      {data && tab === 'poll' && <PowerPoll model={data} season={season.year} />}
      {data && chances && tab === 'pickem' && <PickEm model={data} season={season.year} chances={chances} />}
      <p className="muted small">
        Every projection here is an estimate. Elo ratings (FiveThirtyEight-style: margin of victory, {HOME_ADV}-point home edge, last season
        carried over at 75%). Odds come from simulating the remaining regular season, the play-in and every playoff series{' '}
        {SIMS.toLocaleString()} times, moving each team's rating up or down at random each time (typically by up to {RATING_NOISE} points),
        because no rating is exact. Single games in the next two days also count who's injured; the season odds don't, because
        that didn't make them more accurate in tests. Ties in the standings break at random until the season ends, so seeding is approximate.
      </p>
    </section>
  );
}


function OddsBar({ v, settled }: { v: number; settled: boolean }) {
  return (
    <span className="odds-cell">
      <span className="odds-bar" style={{ width: `${v * 100}%` }} />
      <span className="odds-text">{oddsPct(v, settled)}</span>
    </span>
  );
}

function Odds({ model }: { model: Model }) {
  const team = new Map(model.teams.map((t) => [t.id, t]));
  const live = model.stage === 'playoffs';
  const played = model.games.filter(isFinal).length;
  const left = model.games.length - played;
  const record = (id: string) => {
    const row = model.standings.flatMap((c) => c.rows).find((r) => r.team.id === id);
    return row ? `${row.wins}-${row.losses}` : '';
  };

  return (
    <>
      <p className="muted">
        {model.stage === 'season'
          ? `${played} games played, ${left} to go. The odds are estimates, ranked by projected wins.`
          : model.stage === 'playoffs'
            ? 'Regular season complete. The odds are estimates using the playoff results so far, so a team that is out shows 0%.'
            : `Season complete${model.champion ? `: ${model.champion.name} won the title` : ''}. These are the estimated odds from before the playoffs.`}
      </p>
      <div className="two-col">
        {model.standings.map((conf) => {
          const rows = conf.rows.map((r) => model.odds.get(r.team.id)!).filter(Boolean).sort((a, b) => b.avgWins - a.avgWins);
          return (
            <div key={conf.name} className="table-wrap">
              <h3 className="table-title">{conf.name}</h3>
              <table className="odds-table">
                <thead>
                  <tr>
                    <th className="left">Team</th>
                    <th>{model.stage === 'season' ? 'Proj. W' : 'Wins'}</th>
                    <th>Playoffs</th>
                    <th>Conf. finals</th>
                    <th>Finals</th>
                    <th>Title</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((o) => (
                    <tr key={o.teamId}>
                      <td className="left nowrap">
                        <Link to={`/team/${o.teamId}`} className="team-cell">
                          {team.get(o.teamId) && <TeamLogo team={team.get(o.teamId)!} size={18} />}
                          {team.get(o.teamId)?.abbr}
                        </Link>{' '}
                        <span className="muted small">{record(o.teamId)}</span>
                      </td>
                      <td>{o.avgWins.toFixed(model.stage === 'season' ? 1 : 0)}</td>
                      <td title={`Top 6: ${oddsPct(o.top6)}, via the play-in: ${oddsPct(o.playoffs - o.top6)}`}><OddsBar v={o.playoffs} settled={live} /></td>
                      <td><OddsBar v={o.confFinals} settled={live} /></td>
                      <td><OddsBar v={o.finals} settled={live} /></td>
                      <td><OddsBar v={o.champion} settled={live} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
      <OddsOverTime model={model} />
    </>
  );
}

/** Odds re-run from each week's standings and ratings. */
function OddsOverTime({ model }: { model: Model }) {
  const [metric, setMetric] = useState<'playoffs' | 'champion'>('champion');
  const finals = [...model.games, ...model.postseason].filter(isFinal).sort((a, b) => a.date.localeCompare(b.date));
  const { data, loading } = useAsync(async () => {
    if (finals.length < 30) return undefined;
    const first = Date.parse(finals[0].date) + 2 * WEEK;
    const last = Date.parse(finals[finals.length - 1].date);
    const points: { t: number; odds: Map<string, TeamOdds> }[] = [];
    for (let t = first; t < last; t += WEEK) {
      // Ratings count a game from tip-off; leave out any still being played at that moment.
      const odds = simulate(model.games, model.conferences, ratingsAt(model.elo, t - GAME_LENGTH), HISTORY_SIMS, seededRandom(model.season + t), { asOf: t, seeds: model.seeds, postseason: model.postseason });
      points.push({ t, odds });
      await new Promise((r) => setTimeout(r)); // keep the page responsive
    }
    // The line ends on the odds in the tables above.
    points.push({ t: last, odds: model.odds });
    return points;
  }, [model]);
  const ranked = [...model.odds.values()].sort((a, b) => b[metric] - a[metric]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const ids = picked ?? ranked.slice(0, 3).map((o) => o.teamId);
  const abbr = (id: string) => model.teams.find((t) => t.id === id)?.abbr ?? id;
  if (finals.length < 30) return null;

  const toggle = (id: string) => {
    const cur = picked ?? ids;
    setPicked(cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < 3 ? [...cur, id] : cur);
  };

  return (
    <div className="card">
      <div className="page-head">
        <h3>How the odds moved</h3>
        <div className="segmented">
          <button className={metric === 'champion' ? 'active' : ''} aria-pressed={metric === 'champion'} onClick={() => setMetric('champion')}>Title</button>
          <button className={metric === 'playoffs' ? 'active' : ''} aria-pressed={metric === 'playoffs'} onClick={() => setMetric('playoffs')}>Make playoffs</button>
        </div>
      </div>
      <div className="chips tight">
        {ranked.map((o) => {
          const slot = ids.indexOf(o.teamId);
          return (
            <button key={o.teamId} className={slot >= 0 ? 'chip picked' : 'chip'} disabled={slot < 0 && ids.length >= 3} onClick={() => toggle(o.teamId)}>
              {slot >= 0 && <i className="key-line" style={{ background: SLOT_COLORS[slot] }} />}
              {abbr(o.teamId)}
            </button>
          );
        })}
      </div>
      {loading && <Loading label="Re-running the odds for every week of the season…" />}
      {data && (
        <LineChart
          ariaLabel={`Weekly ${metric === 'champion' ? 'title' : 'playoff'} odds for selected teams`}
          series={[
            ...model.teams.filter((t) => !ids.includes(t.id)).map((t) => ({ id: t.id, label: t.abbr, values: data.map((p) => p.odds.get(t.id)?.[metric] ?? 0) })),
            ...ids.map((id, i) => ({ id, label: abbr(id), color: SLOT_COLORS[i], values: data.map((p) => p.odds.get(id)?.[metric] ?? 0) })),
          ]}
          xLabel={(i) => `Week of ${formatShortDate(new Date(data[i].t).toISOString())}`}
          xTick={(i) => formatShortDate(new Date(data[i].t).toISOString())}
          yFormat={(v) => `${Math.round(v * 100)}%`}
          yDomain={[0, metric === 'champion' ? Math.max(0.2, ...data.flatMap((p) => ids.map((id) => p.odds.get(id)?.champion ?? 0))) : 1]}
          height={300}
        />
      )}
      <p className="muted small">Each point: the estimated odds using only the games finished by that week. Pick up to three teams; others in grey.</p>
    </div>
  );
}

function Ratings({ model, chances }: { model: Model; chances: (g: Game) => GamePick }) {
  const team = new Map(model.teams.map((t) => [t.id, t]));
  const ranked = [...model.elo.ratings].sort((a, b) => b[1] - a[1]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const ids = picked ?? ranked.slice(0, 3).map(([id]) => id);
  const preds = model.elo.predictions;
  const correct = preds.filter((p) => (p.pHome >= 0.5) === ((p.game.home.score ?? 0) > (p.game.away.score ?? 0))).length;
  const upsets = preds
    .map((p) => ({ ...p, pWinner: (p.game.home.score ?? 0) > (p.game.away.score ?? 0) ? p.pHome : 1 - p.pHome }))
    .sort((a, b) => a.pWinner - b.pWinner)
    .slice(0, 8);
  const upcoming = model.games.filter((g) => !isFinal(g) && Date.parse(g.date) > Date.now() - 864e5).slice(0, 12);
  const lastGame = preds.length ? Date.parse(preds[preds.length - 1].game.date) : Date.now();
  const twoWeeksAgo = ratingsAt(model.elo, Math.min(Date.now(), lastGame) - 2 * WEEK);

  // Weekly rating lines.
  const allPts = [...model.elo.history.values()].flat();
  const weeks: number[] = [];
  if (allPts.length) {
    const t0 = Math.min(...allPts.map((p) => p.t));
    const t1 = Math.max(...allPts.map((p) => p.t));
    for (let t = t0; t <= t1 + WEEK; t += WEEK) weeks.push(Math.min(t, t1));
  }
  const line = (id: string) => weeks.map((t) => Math.round(ratingsAt(model.elo, t).get(id) ?? ELO_MEAN));
  const toggle = (id: string) => {
    const cur = picked ?? ids;
    setPicked(cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < 3 ? [...cur, id] : cur);
  };

  return (
    <>
      <div className="degrees-main">
        <div className="card">
          <h3>Ratings through the season</h3>
          <div className="chips tight">
            {ranked.map(([id]) => {
              const slot = ids.indexOf(id);
              return (
                <button key={id} className={slot >= 0 ? 'chip picked' : 'chip'} disabled={slot < 0 && ids.length >= 3} onClick={() => toggle(id)}>
                  {slot >= 0 && <i className="key-line" style={{ background: SLOT_COLORS[slot] }} />}
                  {team.get(id)?.abbr}
                </button>
              );
            })}
          </div>
          {weeks.length > 1 && (
            <LineChart
              ariaLabel="Elo rating by week"
              series={[
                ...ranked.filter(([id]) => !ids.includes(id)).map(([id]) => ({ id, label: team.get(id)?.abbr ?? id, values: line(id) })),
                ...ids.map((id, i) => ({ id, label: team.get(id)?.abbr ?? id, color: SLOT_COLORS[i], values: line(id) })),
              ]}
              xLabel={(i) => `Week of ${formatShortDate(new Date(weeks[i]).toISOString())}`}
              xTick={(i) => formatShortDate(new Date(weeks[i]).toISOString())}
              height={320}
            />
          )}
          <p className="muted small">1505 = average. Roughly, 100 points of difference ≈ a 64% chance to win on a neutral court.</p>
        </div>
        <div className="card chain-card">
          <h3>Power ranking</h3>
          <table>
            <tbody>
              {ranked.map(([id, r], i) => {
                const change = r - (twoWeeksAgo.get(id) ?? r);
                return (
                  <tr key={id}>
                    <td>{i + 1}</td>
                    <td className="left">
                      <Link to={`/team/${id}`} className="team-cell">
                        {team.get(id) && <TeamLogo team={team.get(id)!} size={16} />} {team.get(id)?.shortName}
                      </Link>
                    </td>
                    <td className="sorted">{Math.round(r)}</td>
                    <td className={change > 0 ? 'win small' : change < 0 ? 'loss small' : 'muted small'}>
                      {Math.abs(change) < 0.5 ? '–' : `${change > 0 ? '▲' : '▼'}${Math.abs(Math.round(change))}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted small">Arrows: change over the last two weeks of games.</p>
        </div>
      </div>

      <div className="two-col">
        {upcoming.length > 0 && (
          <div className="card">
            <h3>Upcoming games: model's pick</h3>
            <table>
              <tbody>
                {upcoming.map((g) => {
                  const p = chances(g).homeWin;
                  const fav = p >= 0.5 ? g.home.team : g.away.team;
                  return (
                    <tr key={g.id}>
                      <td className="left nowrap muted small">{formatShortDate(g.date)} {formatTime(g.date)}</td>
                      <td className="left">{g.away.team.abbr} @ {g.home.team.abbr}</td>
                      <td className="left"><b>{fav.abbr}</b> {Math.round(Math.max(p, 1 - p) * 100)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="card">
          <h3>How good is the model?</h3>
          <p>
            The pre-game favourite won <b>{preds.length ? Math.round((correct / preds.length) * 100) : 0}%</b> of {preds.length} games this
            season, going by ratings alone (before injuries).
          </p>
          <h3>Biggest upsets</h3>
          <table>
            <tbody>
              {upsets.map((u) => {
                const g = u.game;
                const homeWon = (g.home.score ?? 0) > (g.away.score ?? 0);
                return (
                  <tr key={g.id}>
                    <td className="left nowrap muted small">{formatShortDate(g.date)}</td>
                    <td className="left">
                      <Link to={`/game/${g.id}`}>
                        <b>{homeWon ? g.home.team.abbr : g.away.team.abbr}</b> beat {homeWon ? g.away.team.abbr : g.home.team.abbr} {Math.max(g.home.score!, g.away.score!)}-
                        {Math.min(g.home.score!, g.away.score!)}
                      </Link>
                    </td>
                    <td className="muted small">{Math.round(u.pWinner * 100)}% chance</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
