// Christmas Day: this season's December 25 games with the model's pick and a
// link to each preview (referees appear there once named), and past
// Christmases from the bundled seasons: results and the best performances.
import { Link } from 'react-router-dom';
import { fetchLeagueGames, seasonSnapshot } from '../api/espn';
import { loadSnapshot } from '../api/snapshotStore';
import { linesYears, loadLines } from '../api/linesStore';
import type { Game } from '../api/types';
import { Empty, Loading } from '../components/Status';
import { TeamLogo } from '../components/TeamLogo';
import { useAsync } from '../hooks/useAsync';
import { bestLines, christmasGames, type ChristmasLine } from '../lib/christmas';
import { formatTime } from '../lib/dates';
import { carryOver, ELO_MEAN, runElo, winProb } from '../lib/projections';
import { DEFAULT_SEASON } from '../lib/seasons';

const label = (y: number) => `${y - 1}-${String(y).slice(2)}`;

export function Christmas() {
  const season = DEFAULT_SEASON;
  const data = useAsync(async () => {
    const [now, prev] = await Promise.all([fetchLeagueGames(season, 2), fetchLeagueGames(season - 1, 2).catch(() => undefined)]);
    const ratings = runElo(now.games, prev ? carryOver(runElo(prev.games).ratings) : new Map()).ratings;
    const past = await Promise.all(
      linesYears()
        .filter((y) => y < season)
        .map(async (y) => {
          const [snap, lines, league] = await Promise.all([loadSnapshot(y), loadLines(y), fetchLeagueGames(y, 2)]);
          const games = christmasGames(league.games);
          return { year: y, games, best: lines ? bestLines(lines, new Set(games.map((g) => g.id))) : [], names: snap?.players ?? {} };
        }),
    );
    return { games: christmasGames(now.games), ratings, past };
  }, [season]);
  const snap = seasonSnapshot(season);
  if (data.loading) return <Loading />;
  const d = data.data;
  const records = new Map((snap?.standings ?? []).flatMap((c) => c.rows.map((r) => [r.team.id, `${r.wins}-${r.losses}`])));
  const christmas = d?.games[0] ? new Date(d.games[0].date) : undefined;
  const days = christmas ? Math.ceil((christmas.getTime() - Date.now()) / 864e5) : 0;

  const team = (c: Game['home'], rec?: string) => (
    <Link to={`/team/${c.team.id}`} className="team-cell">
      <TeamLogo team={c.team} size={24} />
      <b>{c.team.abbr}</b>
      {rec && <span className="muted small">{rec}</span>}
    </Link>
  );
  const performances = (best: ChristmasLine[], names: Record<string, string>, teams: Map<string, { abbr: string }>) => (
    <ol className="review-list">
      {best.map((b) => (
        <li key={`${b.gameId}-${b.playerId}`}>
          <Link to={`/player/${b.playerId}`}>{names[b.playerId] ?? b.playerId}</Link> <span className="muted small">{teams.get(b.teamId)?.abbr}</span>: {b.pts} pts, {b.reb} reb, {b.ast} ast{' '}
          <Link to={`/game/${b.gameId}`} className="small">game →</Link>
        </li>
      ))}
    </ol>
  );

  return (
    <section>
      <h1>🎄 Christmas Day</h1>
      <h2 className="sr-only">This season’s Christmas games</h2>
      {!d?.games.length ? (
        <Empty>No Christmas games in this season’s schedule.</Empty>
      ) : (
        <>
          <p className="muted">
            {days > 1 ? `${days} days to go. ` : days === 1 ? 'Tomorrow. ' : ''}
            The {label(season)} Christmas slate, with the model’s pick (Elo ratings with home court). Open a game for its preview, projected box score and, once they’re named on the day, the referees.
          </p>
          <div className="xmas-games">
            {d.games.map((g) => {
              const p = winProb(d.ratings.get(g.home.team.id) ?? ELO_MEAN, d.ratings.get(g.away.team.id) ?? ELO_MEAN);
              const fav = p >= 0.5 ? g.home : g.away;
              const done = g.state === 'post' && g.home.score != null;
              return (
                <div key={g.id} className="card xmas-game">
                  <div className="muted small">{formatTime(g.date)}{g.broadcasts.length ? ` · ${g.broadcasts.join(', ')}` : ''}</div>
                  <div className="xmas-teams">
                    {team(g.away, records.get(g.away.team.id))}
                    <span className="muted">@</span>
                    {team(g.home, records.get(g.home.team.id))}
                  </div>
                  {done ? (
                    <p><b>Final: {g.away.team.abbr} {g.away.score}, {g.home.team.abbr} {g.home.score}</b></p>
                  ) : (
                    <p>Model pick: <b>{fav.team.abbr}</b> {Math.round(Math.max(p, 1 - p) * 100)}%</p>
                  )}
                  <Link to={`/game/${g.id}`} className="small">{done ? 'Box score →' : 'Preview →'}</Link>
                </div>
              );
            })}
          </div>
        </>
      )}
      {d?.past.filter((p) => p.games.length).map((p) => {
        const teams = new Map((seasonSnapshot(p.year)?.teams ?? []).map((t) => [t.id, t]));
        return (
          <div key={p.year} className="two-col">
            <div className="card">
              <h2>Christmas {p.year - 1}: results</h2>
              <ul className="review-list">
                {p.games.map((g) => (
                  <li key={g.id}>
                    <Link to={`/game/${g.id}`}>
                      {g.away.team.abbr} {g.away.score} @ {g.home.team.abbr} {g.home.score}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="card">
              <h2>Christmas {p.year - 1}: best performances</h2>
              {performances(p.best, p.names, teams)}
            </div>
          </div>
        );
      })}
    </section>
  );
}
