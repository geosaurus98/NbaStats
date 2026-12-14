// A game on the Scores page as a score row: each team's colour stripe,
// abbreviation and score, with the status beside them (the clock on a small
// piece of the board while it's live).
import { Link } from 'react-router-dom';
import type { Competitor, Game } from '../api/types';
import { formatTime } from '../lib/dates';
import { teamColor } from '../lib/franchises';

function Team({ c, game, favourite }: { c: Competitor; game: Game; favourite: boolean }) {
  const lost = game.state === 'post' && c.winner === false;
  return (
    <div className={`sr-team${lost ? ' lost' : ''}`}>
      <span className="sr-stripe" style={{ background: teamColor(c.team) }} aria-hidden />
      <span className="sr-abbr">
        {favourite && <span className="sr-fav" aria-label="Your team">★</span>}
        {c.team.abbr}
      </span>
      <span className="sr-name">
        {c.team.shortName}
        {c.record ? ` ${c.record}` : ''}
      </span>
      {game.state !== 'pre' && <span className="sr-score">{c.score ?? '–'}</span>}
    </div>
  );
}

export function GameCard({ game, favourite, favouriteId }: { game: Game; favourite?: boolean; favouriteId?: string }) {
  const top = (c: Competitor) => c.leaders.find((l) => /^(pts|points)$/i.test(l.category));
  const leader = [game.away, game.home]
    .map((c) => ({ c, l: top(c) }))
    .filter((x) => x.l)
    .sort((a, b) => Number(b.l!.value) - Number(a.l!.value))[0];
  const label = `${game.away.team.name} ${game.state === 'pre' ? 'at' : `${game.away.score ?? ''} at`} ${game.home.team.name}${game.state === 'pre' ? '' : ` ${game.home.score ?? ''}`}`;
  return (
    <Link to={`/game/${game.id}`} className={`sr state-${game.state}`} aria-label={`${label}, ${game.state === 'pre' ? formatTime(game.date) : game.statusDetail || 'Final'}`}>
      <div>
        <Team c={game.away} game={game} favourite={!!favourite && game.away.team.id === favouriteId} />
        <Team c={game.home} game={game} favourite={!!favourite && game.home.team.id === favouriteId} />
      </div>
      <div className="sr-status">
        {game.state === 'in' ? (
          <span className="on-board"><span className="live-dot" aria-hidden />{game.statusDetail}</span>
        ) : (
          <b>{game.state === 'pre' ? formatTime(game.date) : game.statusDetail || 'Final'}</b>
        )}
        {game.note && <span>{game.note}</span>}
        {game.state !== 'pre' && leader ? (
          <span>
            {leader.l!.athlete} {leader.l!.value}
          </span>
        ) : (
          game.broadcasts.length > 0 && <span>{game.broadcasts.slice(0, 2).join(', ')}</span>
        )}
      </div>
    </Link>
  );
}
