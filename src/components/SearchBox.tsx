// Site-wide search: teams, every player in history and pages. Opens from the
// header button or the "/" key; arrow keys + Enter to pick.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { allSnapshotPlayers } from '../api/espn';
import { FRANCHISES } from '../lib/franchises';
import { loadTeammateGraph } from '../lib/teammateStore';
import { normName } from '../lib/teammates';

interface Result {
  kind: 'Team' | 'Player' | 'Page';
  label: string;
  detail: string;
  to: string;
  score: number;
}

const PAGES = [
  { label: 'Home dashboard', to: '/', words: 'home dashboard today overview' },
  { label: 'My team', to: '/myteam', words: 'my team favourite favorite hub' },
  { label: 'Scores & fixtures', to: '/scores', words: 'scores fixtures results today games schedule' },
  { label: 'Standings', to: '/standings', words: 'standings table conference race' },
  { label: 'Playoffs bracket', to: '/playoffs', words: 'playoffs bracket finals champion' },
  { label: 'Player leaders & season highs', to: '/leaders', words: 'leaders stats points rebounds assists highs' },
  { label: 'Playoff odds & projections', to: '/projections', words: 'projections odds playoff chances elo power ratings predictions' },
  { label: 'Power ratings', to: '/projections?tab=ratings', words: 'power ratings elo rankings upsets' },
  { label: 'All-time leaders', to: '/history?tab=leaders', words: 'all time leaders career records' },
  { label: 'Awards & MVP voting', to: '/awards?award=history', words: 'awards mvp dpoy rookie all star voting' },
  { label: 'Team vs team across eras', to: '/history?tab=teams', words: 'compare team seasons eras greatest bulls warriors matchup' },
  { label: 'Greatest teams of all time', to: '/history?tab=greatest', words: 'greatest best teams ever all time srs dynasty' },
  { label: 'Similar players (any era)', to: '/history?tab=similar', words: 'similar players comparison comps era like' },
  { label: 'Standings what if', to: '/projections?tab=whatif', words: 'what if picks standings scenarios seeding' },
  { label: 'Draft lottery odds', to: '/draft', words: 'draft lottery tankathon odds pick tank' },
  { label: 'Draft history', to: '/draft?tab=classes', words: 'draft picks history steals busts number one' },
  { label: 'Guess the player game', to: '/games?tab=guess', words: 'games guess player wordle' },
  { label: 'Who am I? stat-line game', to: '/games?tab=statline', words: 'games who am i stat line guess season puzzle' },
  { label: 'Trivia quiz', to: '/games?tab=trivia', words: 'trivia quiz questions daily' },
  { label: 'Higher or lower game', to: '/games?tab=higher', words: 'games higher lower streak' },
  { label: 'Awards race (MVP, DPOY, ROY)', to: '/awards', words: 'awards race mvp dpoy roy rookie defensive ladder model' },
  { label: 'Milestone watch', to: '/leaders?tab=milestones', words: 'milestones career records passing all time watch' },
  { label: 'Shooting zones', to: '/insights?tab=zones', words: 'shooting zones corner three mid range rim' },
  { label: 'Salaries & payrolls', to: '/salaries', words: 'salaries salary payroll cap tax apron contracts money' },
  { label: 'SRS & title DNA', to: '/rankings?tab=srs', words: 'srs simple rating system strength of schedule champion similar title dna' },
  { label: 'Scoring runs', to: '/rankings?tab=runs', words: 'scoring runs momentum unanswered 10-0' },
  { label: 'Rest & travel', to: '/rankings?tab=rest', words: 'rest back to back b2b travel miles time zones road trip fatigue' },
  { label: 'Games lost to injury', to: '/rankings?tab=injuries', words: 'injuries injured games missed lost win shares health availability' },
  { label: 'Roster continuity', to: '/rankings?tab=continuity', words: 'roster continuity returning minutes turnover new players departed' },
  { label: 'Model report card', to: '/projections?tab=report', words: 'model accuracy report card brier predictions against the model beat expectations' },
  { label: 'Your power poll', to: '/projections?tab=poll', words: 'power poll my rankings rank teams drag order' },
  { label: 'Players on back-to-backs', to: '/rankings?tab=rest&view=players', words: 'rest fatigue back to back b2b tired players drop' },
  { label: 'Sixth Man of the Year race', to: '/awards?award=sixth', words: 'sixth man 6moy bench award' },
  { label: 'Most Improved Player race', to: '/awards?award=mip', words: 'most improved mip award breakout' },
  { label: 'Clutch Player of the Year race', to: '/awards?award=clutch', words: 'clutch player award late game' },
  { label: 'Coach of the Year race', to: '/awards?award=coy', words: 'coach of the year coy award' },
  { label: 'Your awards ballot', to: '/awards?award=ballot', words: 'ballot vote my awards pick mvp' },
  { label: "Pick'em (pick winners against the model)", to: '/projections?tab=pickem', words: 'pickem pick em picks predictions winners tonight game against the model' },
  { label: 'Timeouts (do they stop runs?)', to: '/rankings?tab=timeouts', words: 'timeouts timeout runs momentum coaching' },
  { label: 'Referees', to: '/insights?tab=refs', words: 'referees refs officials umpires fouls crew' },
  { label: 'Player development', to: '/insights?tab=dev', words: 'development improvement improved growth role change since last season' },
  { label: 'Starting lineups', to: '/rankings?tab=starters', words: 'starting lineups starters five changes rotation' },
  { label: 'Career reveal (puzzle)', to: '/games?tab=reveal', words: 'career reveal puzzle guess player season by season' },
  { label: 'Guess the team (puzzle)', to: '/games?tab=team', words: 'guess the team puzzle team season quiz' },
  { label: 'Halfway report', to: '/halfway', words: 'halfway midseason mid-season report pace preseason projection surprise' },
  { label: 'Rookie watch', to: '/awards?award=roy&view=watch', words: 'rookies rookie watch first year class comparison' },
  { label: 'Christmas Day games', to: '/christmas', words: 'christmas xmas december 25 holiday games' },
  { label: 'Trade grades', to: '/transactions?view=grades', words: 'trade grades winners losers who won the trade front office executives' },
  { label: 'Close-game alerts', to: '/scores', words: 'alerts notification close game clutch late notify' },
  { label: 'Mini scoreboard (picture-in-picture)', to: '/scores', words: 'mini scoreboard picture in picture pip floating overlay always on top window popout' },
  { label: 'Trades & signings', to: '/transactions', words: 'trades trade signings signed waived transactions moves free agents extension deals' },
  { label: 'All-Star race', to: '/awards?award=allstar', words: 'all-star all star game starters reserves vote ballot' },
  { label: 'Perfect Season (82-0 draft game)', to: '/games?tab=perfect', words: '82-0 82 0 perfect season roll team era draft starting five simulate undefeated game' },
  { label: 'Clutch shots (game-tying and go-ahead)', to: '/insights?tab=clutch&view=shots', words: 'clutch shots game winner buzzer beater go ahead tying last minute' },
  { label: 'Season review', to: '/review', words: 'season review wrap up recap year in review champion summary' },
  { label: 'Contract-year watch', to: '/salaries#contract-year', words: 'contract year expiring free agent option deal' },
  { label: 'Win probability added', to: '/leaders?tab=wpa', words: 'wpa win probability added clutch impact' },
  { label: 'Streaks', to: '/leaders?tab=streaks', words: 'streak consecutive games 20 points double double' },
  { label: 'Fantasy hub', to: '/fantasy', words: 'fantasy points espn yahoo draftkings nine category 9-cat pickups waiver streamers schedule' },
  { label: 'This week in the NBA (weekly recap)', to: '/recap', words: 'week weekly recap round up review best performances upsets movers' },
  { label: 'Lottery race (No. 1 pick odds by week)', to: '/draft?tab=order&view=weeks', words: 'lottery race tank relegation odds week 3-2-1 worst' },
  { label: 'Play-in odds', to: '/playoffs', words: 'play-in play in tournament 7th 8th 9th 10th seed odds' },
  { label: 'All-NBA, All-Defensive and All-Rookie teams', to: '/awards?award=teams', words: 'all-nba all nba all-defensive all defense all-rookie teams first second third' },
  { label: 'Injury what-if', to: '/projections?tab=injury', words: 'injury what if sit player out return odds title playoffs' },
  { label: 'Game notifications', to: '/alerts', words: 'notifications notify alert tip off final close game browser' },
  { label: 'Coaches & front offices', to: '/coaches', words: 'coach coaches head coach gm general manager front office executive president records' },
  { label: 'Draft hub', to: '/draft', words: 'draft hub order lottery picks grades class steals busts prospects' },
  { label: 'Draft class grades', to: '/draft?tab=classes&view=grades', words: 'draft grades class steals busts best drafting teams' },
  { label: 'Trade machine', to: '/trade', words: 'trade machine salary matching deal swap aprons' },
  { label: 'Data health', to: '/status', words: 'data health status freshness updated refreshed stale job snapshot' },
  { label: 'NBA Cup', to: '/standings?view=cup', words: 'nba cup in season tournament group stage knockout wildcard' },
  { label: 'Alerts', to: '/alerts', words: 'alerts notifications follow my team since last visit injuries' },
  { label: "What's on this site (guide)", to: '/guide', words: 'guide help glossary explain per srs wpa what does mean' },
  { label: 'Shot situations (shot clock, second chances)', to: '/insights?tab=situations', words: 'shot clock transition late clock second chance after timeout situation' },
  { label: 'Players across eras', to: '/history?tab=eras', words: 'era adjusted pace compare wilt jordan generations' },
  { label: 'Hall of Fame odds', to: '/history?tab=hof', words: 'hall of fame hof odds probability legacy' },
  { label: 'Draft lottery history', to: '/draft?tab=lotteries', words: 'lottery history jump draft first pick' },
  { label: 'On this date', to: '/history?tab=thisdate', words: 'on this date today history anniversary' },
  { label: 'Hot hand test', to: '/insights?tab=hothand', words: 'hot hand streak shooting after make miss heat check' },
  { label: 'Player archetypes', to: '/insights?tab=archetypes', words: 'archetype role style shooter slasher rim protector playmaker' },
  { label: 'Four factors', to: '/rankings?tab=factors', words: 'four factors efg turnover rebound free throw rate offence defence net rating dean oliver' },
  { label: 'Luck meter (expected wins)', to: '/rankings?tab=luck', words: 'luck pythagorean expected wins close games opponent shooting' },
  { label: 'Quarter splits', to: '/rankings?tab=quarters', words: 'quarter first third fourth half time lead blown comeback' },
  { label: 'Garbage time', to: '/rankings?tab=garbage', words: 'garbage time blowout net rating padding' },
  { label: 'Advanced stats (PER, Win Shares)', to: '/leaders?tab=advanced', words: 'per win shares ws48 offensive defensive rating advanced' },
  { label: 'Build your own ranking', to: '/leaders?tab=build', words: 'custom metric weights sliders ranking build' },
  { label: 'On/off leaders', to: '/leaders?tab=onoff', words: 'on off impact plus minus swing' },
  { label: 'Shot quality vs shot making', to: '/leaders?tab=quality', words: 'shot quality making expected efg shot diet' },
  { label: 'Shot types (dunks, layups, step-backs)', to: '/insights?tab=shots', words: 'shot type dunk layup floater hook fadeaway pullup stepback assisted unassisted self created quarter' },
  { label: 'Points by source', to: '/rankings?tab=sources', words: 'paint fast break three free throw midrange points source' },
  { label: 'Usage vs efficiency', to: '/insights?tab=usage', words: 'usage efficiency true shooting scatter load' },
  { label: 'Team styles (pace & threes)', to: '/rankings?tab=styles', words: 'pace three point rate style era scatter' },
  { label: 'Team rankings', to: '/rankings', words: 'rankings team stats strength schedule sos' },
  { label: 'Head-to-head', to: '/h2h', words: 'h2h head to head compare teams' },
  { label: 'Compare players', to: '/compare', words: 'compare players side by side' },
  { label: '6 Degrees (teammate graph)', to: '/degrees', words: 'six degrees kevin bacon teammates graph' },
  { label: 'Most exciting games', to: '/insights?tab=drama', words: 'exciting drama comebacks clutch insights' },
  { label: 'Passing duos', to: '/insights?tab=duos', words: 'passing duos assists insights' },
  { label: 'Player movement map', to: '/history?tab=movement', words: 'history movement trades chord' },
  { label: 'Career journeys & journeymen', to: '/history?tab=careers', words: 'history careers journeymen' },
  { label: 'Roster continuity', to: '/history?tab=continuity', words: 'history continuity roster heatmap' },
  { label: 'Played-for-both grid game', to: '/games?tab=grid', words: 'games grid puzzle immaculate' },
  { label: 'Connect the players game', to: '/games?tab=connect', words: 'games connect puzzle chain' },
];

interface Index {
  players: { name: string; n: string; from: number; to: number; espnId?: string }[];
}

let indexPromise: Promise<Index> | undefined;

/** Built on first search: every player since 1946-47, with ESPN ids for current-era players. */
function loadIndex(): Promise<Index> {
  indexPromise ??= Promise.all([loadTeammateGraph(), allSnapshotPlayers()]).then(([graph, directory]) => {
    const espn = new Map<string, string>();
    for (const [id, name] of Object.entries(directory)) espn.set(normName(name), id);
    return { players: graph.data.players.map(([name, from, to]) => ({ name, n: normName(name), from, to, espnId: espn.get(normName(name)) })) };
  });
  return indexPromise;
}

function search(index: Index | undefined, query: string): Result[] {
  const q = normName(query);
  if (!q) return [];
  const out: Result[] = [];
  const rank = (text: string) => {
    const t = normName(text);
    if (t === q) return 100;
    if (t.startsWith(q)) return 80;
    if (t.split(' ').some((w) => w.startsWith(q))) return 60;
    if (t.includes(q)) return 30;
    return 0;
  };
  for (const f of FRANCHISES) {
    const byId = rank(f.id);
    const s = Math.max(rank(f.name), byId ? byId + 5 : 0);
    if (s) {
      out.push({ kind: 'Team', label: f.name, detail: f.id, to: `/team/${f.espnId}`, score: s + 15 });
      out.push({ kind: 'Page', label: `${f.name} history`, detail: 'Franchise', to: `/franchise/${f.id}`, score: s + 14 });
    }
  }
  for (const p of index?.players ?? []) {
    const s = rank(p.name);
    if (!s) continue;
    // Prefer recent, long careers among equal matches.
    const bonus = (p.to - 1940) / 20 + Math.min(10, p.to - p.from) / 2;
    out.push({
      kind: 'Player',
      label: p.name,
      detail: `${p.from - 1}–${p.to}${p.espnId ? '' : ', career'}`,
      to: p.espnId ? `/player/${p.espnId}` : `/history?tab=careers&p=${encodeURIComponent(p.name)}`,
      score: s + bonus,
    });
  }
  for (const pg of PAGES) {
    const s = Math.max(rank(pg.label), ...pg.words.split(' ').map((w) => (w.startsWith(q) ? 50 : 0)));
    if (s) out.push({ kind: 'Page', label: pg.label, detail: 'Page', to: pg.to, score: s });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 10);
}

export function SearchBox() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState(0);
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [index, setIndex] = useState<Index | undefined>();
  useEffect(() => {
    if (open && !index) loadIndex().then(setIndex);
  }, [open, index]);
  const results = useMemo(() => search(index, query), [index, query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 0);
    else setQuery('');
  }, [open]);
  useEffect(() => setSel(0), [query]);

  const go = (r: Result | undefined) => {
    if (!r) return;
    navigate(r.to);
    setOpen(false);
  };

  return (
    <>
      <button className="search-button" aria-label="Search (press /)" title="Search (press /)" onClick={() => setOpen(true)}>
        🔍<span className="search-hint">Search players, teams, pages…</span>
        <kbd className="search-key">/</kbd>
      </button>
      {open && (
        <div className="search-overlay" onClick={() => setOpen(false)}>
          <div className="search-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Search">
            <input
              ref={input}
              value={query}
              placeholder="Search players (any era), teams or pages…"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setSel((s) => Math.min(results.length - 1, s + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setSel((s) => Math.max(0, s - 1));
                } else if (e.key === 'Enter') go(results[sel]);
              }}
            />
            <ul className="search-results">
              {results.map((r, i) => (
                <li key={`${r.kind}${r.to}`}>
                  <button className={i === sel ? 'active' : ''} aria-pressed={i === sel} onMouseEnter={() => setSel(i)} onClick={() => go(r)}>
                    <span className="search-kind">{r.kind}</span>
                    <b>{r.label}</b>
                    <span className="muted small">{r.detail}</span>
                  </button>
                </li>
              ))}
              {query && !index && <li className="muted small pad">Loading players…</li>}
              {query && index && results.length === 0 && <li className="muted small pad">No matches.</li>}
              {!query && <li className="muted small pad">Try "Durant", "Celtics", "Mikan", "grid"…</li>}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
