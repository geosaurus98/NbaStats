// Draft hub → Draft classes → Grades: each team's class graded against what
// its picks usually produce, with the class's biggest steals and misses.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { CareerData } from '../lib/careers';
import { classGrades, draftPicksFrom, gradePicks, type GradedPick } from '../lib/draftGrades';
import type { FranchiseData } from '../lib/franchiseData';
import { franchiseById } from '../lib/franchises';
import { Empty } from './Status';
import { TeamLogo } from './TeamLogo';

export const logoTeam = (id: string) => {
  const f = franchiseById(id);
  return { id: f?.espnId ?? id, abbr: id, name: f?.name ?? id, shortName: f?.name ?? id };
};
export const thousands = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v / 100) / 10).toFixed(1)}k`;

export function GradeNote() {
  return (
    <p className="muted small">
      Career value is points + rebounds + 1.5 × assists + 2 × (steals + blocks), plus 2,000 for each All-Star selection. Each pick is measured against what that slot has usually produced since 1990, scaled to how far its class's careers have got, so recent classes are graded on the same footing (but can still change a lot).
    </p>
  );
}

const pickName = (p: GradedPick) => (p.player >= 0 ? <Link to={`/history?tab=careers&p=${encodeURIComponent(p.name)}`}>{p.name}</Link> : <span className="muted">{p.name}</span>);

function PickList({ title, picks }: { title: string; picks: GradedPick[] }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      <ol className="small">{picks.map((p) => <li key={`${p.pick}-${p.name}`}>{pickName(p)} <span className="muted">No. {p.pick}, {p.team}, {thousands(p.surplus)}</span></li>)}</ol>
    </div>
  );
}

export function ClassGrades({ careers, franchises, year, team }: { careers: CareerData; franchises: FranchiseData; year: number; team: string }) {
  const graded = useMemo(() => gradePicks(draftPicksFrom(franchises, careers)), [careers, franchises]);
  const latest = Math.max(...graded.map((p) => p.season));
  const cls = graded.filter((p) => p.season === year);
  if (!cls.length) return <Empty>Grades cover the drafts from 1990 to {latest}. Pick one of those years.</Empty>;
  const classes = classGrades(graded, year).filter((c) => !team || c.team === team);
  return (
    <>
      {year > latest - 4 && <p className="muted small">Careers are only a few seasons in, so these grades will move.</p>}
      <div className="two-col">
        <PickList title={`Biggest steals of ${year}`} picks={[...cls].sort((a, b) => b.surplus - a.surplus).slice(0, 5)} />
        <PickList title={`Lottery disappointments of ${year}`} picks={cls.filter((p) => p.pick <= 14).sort((a, b) => a.surplus - b.surplus).slice(0, 5)} />
      </div>
      {!classes.length ? (
        <p className="muted">{franchiseById(team)?.name ?? team} made no picks in {year}.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th className="left">Team</th>
                <th>Grade</th>
                <th className="left">Picks (value against the usual for the slot)</th>
              </tr>
            </thead>
            <tbody>
              {classes.map((c) => (
                <tr key={c.team}>
                  <td className="left"><span className="team-cell"><TeamLogo team={logoTeam(c.team)} size={20} />{c.team}</span></td>
                  <td><b className={c.grade.startsWith('A') ? 'win' : c.grade === 'D' || c.grade === 'F' ? 'loss' : undefined}>{c.grade}</b></td>
                  <td className="left small">
                    {c.picks.map((p, i) => (
                      <span key={p.pick}>{i > 0 && ', '}No. {p.pick} {pickName(p)} <span className={p.surplus >= 0 ? 'win' : 'loss'}>{thousands(p.surplus)}</span></span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <GradeNote />
    </>
  );
}
