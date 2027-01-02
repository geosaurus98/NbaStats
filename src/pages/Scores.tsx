import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { formatShortDate } from '../lib/dates';
import { CloseAlertToggle, MiniScoreboardButton, useCloseAlerts } from '../components/MiniScoreboard';
import { fromGame } from '../lib/miniBoard';
import { fetchScoreboard } from '../api/espn';
import { GameCard } from '../components/GameCard';
import { MyTeamCard } from '../components/MyTeamCard';
import { TonightProjections } from '../components/ProjectedBox';
import { Empty, ErrorBox, Loading } from '../components/Status';
import { useAsync } from '../hooks/useAsync';
import { addDays, slateLabel } from '../lib/dates';
import { defaultDate } from '../lib/seasons';
import { useFavourite } from '../FavouriteContext';
import { useSeason } from '../SeasonContext';
import type { Game } from '../api/types';

export function Scores() {
  const { season } = useSeason();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? defaultDate(season);
  const setDate = (d: string) => setParams({ date: d });

  const { data, error, loading } = useAsync(
    (fresh) => fetchScoreboard(date, fresh),
    [date],
    (games) => (games.some((g) => g.state === 'in') ? 30_000 : undefined),
  );

  const miniGames = useMemo(() => data?.map((g) => fromGame(g)), [data]);
  useCloseAlerts(miniGames);
  const { favouriteId } = useFavourite();
  const isFav = (g: Game) => !!favouriteId && (g.home.team.id === favouriteId || g.away.team.id === favouriteId);
  // Favourite team's game first within each group.
  const group = (state: Game['state']) =>
    (data ?? []).filter((g) => g.state === state).sort((a, b) => Number(isFav(b)) - Number(isFav(a)));
  const results = group('post');
  const live = group('in');
  const fixtures = group('pre');

  return (
    <section>
      <div className="page-head">
        <h1>Scores &amp; fixtures</h1>
        <div className="date-nav">
          <button onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">‹</button>
          <input type="date" aria-label="Date (US game day)" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          <button onClick={() => setDate(addDays(date, 1))} aria-label="Next day">›</button>
        </div>
      </div>
      <p className="muted">{slateLabel(date, (data ?? []).map((g) => g.date))}{(date < season.start || date > season.end) && `, outside the ${season.label} season`}</p>

      {loading && !data && <Loading />}
      {error && <ErrorBox error={error} />}
      {data && data.length === 0 && <Empty>No games on this date. Use the arrows above to find another day.</Empty>}
      {data && data.length > 0 && (
        <div className="scoreboard">
          <GameGroup title={live.length === 1 ? '1 live now' : `${live.length} live now`} games={live} isFav={isFav} favouriteId={favouriteId} />
          <GameGroup title="Upcoming" games={fixtures} isFav={isFav} favouriteId={favouriteId} />
          <GameGroup title="Results" games={results} isFav={isFav} favouriteId={favouriteId} />
        </div>
      )}

      {data && data.some((g) => g.state !== 'post') && (
        <p className="mini-row">
          <CloseAlertToggle />{' '}
          <MiniScoreboardButton
            label="Mini scoreboard (all games)"
            games={Math.min(6, data.length)}
            live={data.some((g) => g.state === 'in')}
            load={async () => {
              const games = await fetchScoreboard(date, true);
              // Live games first, then the favourite team's, then by tip-off.
              const order = (g: Game) => (g.state === 'in' ? 0 : g.state === 'pre' ? 1 : 2) - (isFav(g) ? 0.5 : 0);
              const sorted = [...games].sort((a, b) => order(a) - order(b) || a.date.localeCompare(b.date));
              return { title: `Games, ${formatShortDate(`${date}T12:00Z`)}`, games: sorted.map((g) => fromGame(g)), updated: new Date() };
            }}
          />
        </p>
      )}

      <MyTeamCard season={season.year} />

      {fixtures.length > 0 && <TonightProjections games={fixtures} season={season.year} />}
      <p className="muted links">
        <span>Jump to</span>
        <button className="link" onClick={() => setDate(season.start)}>Opening night</button>
        <button className="link" onClick={() => setDate(season.regularEnd)}>Final regular-season day</button>
      </p>
    </section>
  );
}

function GameGroup({ title, games, isFav, favouriteId }: { title: string; games: Game[]; isFav: (g: Game) => boolean; favouriteId?: string }) {
  if (!games.length) return null;
  return (
    <>
      <h2>{title}</h2>
      <div className="sr-list">
        {games.map((g) => (
          <GameCard key={g.id} game={g} favourite={isFav(g)} favouriteId={favouriteId} />
        ))}
      </div>
    </>
  );
}
