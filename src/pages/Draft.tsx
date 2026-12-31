// Draft hub: this year's projected order and lottery odds, every team's
// draft classes graded against what their picks usually produce, and which
// franchises draft best.
import { useMemo } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { DraftLottery } from '../components/DraftLottery';
import { LotteryRace } from '../components/LotteryRace';
import { useCareers } from '../components/CareerStats';
import { ErrorBox, Loading } from '../components/Status';
import { TeamLogo } from '../components/TeamLogo';
import { GradeNote, logoTeam, thousands } from '../components/ClassGrades';
import { usePageView, ViewSwitch } from '../components/ViewSwitch';
import { movedLink } from '../lib/oldLinks';
import { useAsync } from '../hooks/useAsync';
import { draftPicksFrom, gradePicks, teamDrafting } from '../lib/draftGrades';
import { loadFranchiseData } from '../lib/franchiseData';
import { franchiseById } from '../lib/franchises';
import { useSeason } from '../SeasonContext';
import { buildModel } from '../lib/projectionModel';
import { DraftHistory } from '../components/DraftHistory';
import { LotteryHistory } from '../components/HistoryExtras';

const TABS = [
  { id: 'order', label: 'Lottery & order' },
  { id: 'classes', label: 'Draft classes' },
  { id: 'teams', label: 'Best drafting teams' },
  { id: 'lotteries', label: 'Lottery history' },
] as const;

const ORDER_VIEWS = [
  { id: 'now', label: 'Order and odds' },
  { id: 'weeks', label: 'Odds by week' },
] as const;

export function Draft() {
  const { season } = useSeason();
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.id === params.get('tab'))?.id ?? 'order';
  const set = (next: Record<string, string>) => setParams({ ...Object.fromEntries(params), ...next }, { replace: true });
  const orderView = usePageView(ORDER_VIEWS);
  const moved = movedLink('draft', params);
  if (moved) return <Navigate to={moved} replace />;
  return (
    <section>
      <h1>Draft hub</h1>
      <h2 className="sr-only">Draft</h2>
      <div className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} aria-pressed={tab === t.id} onClick={() => setParams({ tab: t.id }, { replace: true })}>{t.label}</button>
        ))}
      </div>
      {tab === 'order' && (
        <>
          <ViewSwitch views={ORDER_VIEWS} label="Lottery view" />
          {orderView === 'weeks' ? <LotteryRace season={season.year} /> : <Order season={season.year} />}
        </>
      )}
      {tab === 'teams' && <DraftingTeams params={params} set={set} />}
      {tab === 'classes' && <DraftHistory />}
      {tab === 'lotteries' && <LotteryHistory />}
    </section>
  );
}

function Order({ season }: { season: number }) {
  const model = useAsync(() => buildModel(season), [season]);
  if (model.error) return <ErrorBox error={model.error} />;
  if (!model.data) return <Loading label="Simulating the season…" />;
  return (
    <>
      <DraftLottery model={model.data} season={season} />
      <p className="small links"><Link to="/draft?tab=lotteries">Every lottery since 1985</Link> <Link to="/draft?tab=classes">Every draft class</Link></p>
    </>
  );
}

function DraftingTeams({ params, set }: { params: URLSearchParams; set: (n: Record<string, string>) => void }) {
  const careers = useCareers();
  const fd = useAsync(() => loadFranchiseData(), []);
  const graded = useMemo(() => (careers.data && fd.data ? gradePicks(draftPicksFrom(fd.data, careers.data)) : undefined), [careers.data, fd.data]);
  if (careers.error || fd.error) return <ErrorBox error={(careers.error ?? fd.error)!} />;
  if (!graded) return <Loading label="Grading every draft since 1990…" />;
  const latest = Math.max(...graded.map((p) => p.season));
  const from = Number(params.get('from')) || 2005;
  const rows = teamDrafting(graded, from, latest - 2);
  return (
    <>
      <p>
        Value above the usual for every pick from{' '}
        <select value={from} onChange={(e) => set({ from: e.target.value })} aria-label="First draft">
          {[1990, 2000, 2005, 2010, 2015].map((y) => <option key={y} value={y}>{y}</option>)}
        </select>{' '}
        to {latest - 2}.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th className="left">Team</th>
              <th>Picks</th>
              <th title="Picks that beat their slot by a lot">Hits</th>
              <th>Value above the usual</th>
              <th className="left">Best pick</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const best = graded.filter((p) => p.team === r.team && p.season >= from && p.season <= latest - 2).sort((a, b) => b.surplus - a.surplus)[0];
              return (
                <tr key={r.team}>
                  <td>{i + 1}</td>
                  <td className="left"><span className="team-cell"><TeamLogo team={logoTeam(r.team)} size={20} />{franchiseById(r.team)?.name ?? r.team}</span></td>
                  <td>{r.picks}</td>
                  <td>{r.hits}</td>
                  <td className={r.surplus >= 0 ? 'win' : 'loss'}>{thousands(r.surplus)}</td>
                  <td className="left small">{best && <>{best.name} <span className="muted">({best.season}, No. {best.pick})</span></>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <GradeNote />
    </>
  );
}
