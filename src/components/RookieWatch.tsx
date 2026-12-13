// Awards → Rookie watch: this season's rookies, how they rank against the
// last rookie classes at the same point of the season, and the rookie season
// since 1980 each one most resembles.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { loadSnapshot, seasonSnapshot } from '../api/espn';
import { linesYears, loadLines } from '../api/linesStore';
import { useAsync } from '../hooks/useAsync';
import { loadCareers } from '../lib/careers';
import { closestRookie, firstSeasons, percentile, rookiesThrough, type RookieLine } from '../lib/rookieWatch';
import { loadTeammateGraph } from '../lib/teammateStore';
import { Empty, Loading } from './Status';
import { TeamLogo } from './TeamLogo';

const label = (y: number) => `${y - 1}-${String(y).slice(2)}`;
const f1 = (v: number) => v.toFixed(1);

export function RookieWatch({ season }: { season: number }) {
  const snap = seasonSnapshot(season);
  const data = useAsync(async () => {
    const box = snap?.box?.['2'];
    const lines = await loadLines(season);
    if (!box || !lines || !snap) return undefined;
    const teamGames = Math.max(1, Math.round(box.teams.reduce((a, t) => a + t[1], 0) / (box.teams.length || 1)));
    const now = rookiesThrough(lines, new Set(box.rookies ?? []), teamGames, snap.players ?? {}).filter((r) => r.g >= Math.min(5, teamGames) && r.mpg >= 10);
    const past = await Promise.all(
      linesYears()
        .filter((y) => y < season)
        .map(async (y) => {
          const [s, l] = await Promise.all([loadSnapshot(y), loadLines(y)]);
          const rookies = s?.box?.['2']?.rookies;
          return { year: y, rows: s && l && rookies ? rookiesThrough(l, new Set(rookies), teamGames, s.players ?? {}).filter((r) => r.g >= Math.min(5, teamGames) && r.mpg >= 10) : [] };
        }),
    );
    const [careers, graph] = await Promise.all([loadCareers(), loadTeammateGraph()]);
    const pool = firstSeasons(careers, 1980, season);
    return { teamGames, now, past: past.filter((p) => p.rows.length), pool, name: (p: number) => graph.data.players[p]?.[0] ?? '' };
  }, [season]);
  const ranked = useMemo(() => [...(data.data?.now ?? [])].sort((a, b) => b.gmsc - a.gmsc).slice(0, 20), [data.data]);
  if (data.loading) return <Loading label="Loading every rookie season since 1980…" />;
  const d = data.data;
  if (!d || !snap) return <Empty>Needs this season’s box scores.</Empty>;
  if (!ranked.length) return <Empty>No rookie has played enough yet.</Empty>;
  const teams = new Map(snap.teams.map((t) => [t.id, t]));
  const pastGs = d.past.flatMap((p) => p.rows.map((r) => r.gmsc));
  const classes = d.past.map((p) => label(p.year)).join(' and ');
  const top = (rows: RookieLine[]) => [...rows].sort((a, b) => b.gmsc - a.gmsc).slice(0, 3);
  return (
    <>
      <p className="muted">
        This season’s rookies through their team’s first {d.teamGames} games, ranked by Game Score per game (a one-number box-score rating), against the {classes} rookie classes over the same stretch, and the
        rookie season since 1980 each one is most like (by minutes, points, rebounds and assists).
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="left">Rookie</th>
              <th>G</th>
              <th>MIN</th>
              <th>PTS</th>
              <th className="hide-sm">REB</th>
              <th className="hide-sm">AST</th>
              <th title="Game Score per game">GmSc</th>
              <th title={`Percentile among the ${classes} rookies at the same point`}>vs past classes</th>
              <th className="left">Most like</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((r) => {
              const t = teams.get(r.teamId);
              const like = closestRookie(r, d.pool);
              const p = percentile(r.gmsc, pastGs);
              return (
                <tr key={r.id}>
                  <td className="left nowrap">
                    {t && <TeamLogo team={t} size={16} />} <Link to={`/player/${r.id}`}>{r.name}</Link> <span className="muted small">{t?.abbr}</span>
                  </td>
                  <td>{r.g}</td>
                  <td>{f1(r.mpg)}</td>
                  <td>{f1(r.ppg)}</td>
                  <td className="hide-sm">{f1(r.rpg)}</td>
                  <td className="hide-sm">{f1(r.apg)}</td>
                  <td><b>{f1(r.gmsc)}</b></td>
                  <td className={p >= 90 ? 'win' : undefined}>{pastGs.length ? `top ${Math.max(1, 100 - p)}%` : '–'}</td>
                  <td className="left small">
                    {like ? (
                      <>
                        {d.name(like.player)} <span className="muted">{label(like.season)}: {f1(like.ppg)}/{f1(like.rpg)}/{f1(like.apg)}</span>
                      </>
                    ) : (
                      '–'
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {d.past.length > 0 && (
        <p className="small">
          <b>At this point before:</b>{' '}
          {d.past.map((p, i) => (
            <span key={p.year}>
              {i > 0 && ' · '}
              {label(p.year)}: {top(p.rows).map((r) => `${r.name} ${f1(r.gmsc)}`).join(', ')}
            </span>
          ))}
        </p>
      )}
      <p className="muted small">Rookies need 10+ minutes a game. “Most like” compares per-game minutes, points, rebounds and assists with every first season since 1980-81 (20+ games), so a hot start can match a star’s full rookie year.</p>
    </>
  );
}
