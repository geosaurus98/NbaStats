// What's on this site: a short tour of every page and a plain-English
// glossary of the stats it uses.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { InstallButton } from '../components/AppStatus';
import { MENUS } from '../components/NavMenus';

/** What each page holds. Pages are listed in the menu's own groups and order; one with no entry here uses its line from the menu. */
const ABOUT: Record<string, string> = {
  '/': "Today's games, your team, last night in brief, standings, title odds, the awards race and on this day.",
  '/scores': 'Any day\'s games. Open one for the box score, charts and play-by-play, or a preview with projected box scores before tip-off. Also a floating mini scoreboard and close-game alerts.',
  '/alerts': 'What happened to your team and the players you follow since your last visit, plus optional game notifications.',
  '/standings': 'Conference tables, the race chart, seed by week and the NBA Cup.',
  '/recap': 'Team and player of the week, best performances, season highs, standings movers and upsets.',
  '/halfway': 'Every team against its preseason projection, its surprise player and the schedule it has left.',
  '/christmas': 'The Christmas games with the model’s picks, and past Christmases’ results and best performances.',
  '/review': 'Any season on one page: champion and its path, records, awards, best games, upsets and leaders.',
  '/playoffs': 'The bracket with series odds after every game, series leaders and a bracket challenge. Before the playoffs, the projected first round.',
  '/projections': 'Estimated playoff and title odds from 2,000 simulated seasons, power ratings, what-if standings and injuries, the model’s report card and a pick’em against it.',
  '/awards': 'Races and win odds for every award, All-NBA and other team predictions, your own ballot, the rookie ladder and every past winner.',
  '/draft': 'Projected order and lottery odds, draft classes graded against their slots, and every draft since 1947 and lottery since 1985.',
  '/leaders': 'Averages and highs, streaks, milestones, advanced stats, win probability added, on/off, shot quality and a build-your-own ranking.',
  '/rankings': 'Every team ranked: ratings, four factors, luck, scoring runs, rest and travel, injuries, styles, lineups and the schedule ahead.',
  '/insights': 'Exciting games, player of the night, hot and cold, clutch, shooting, duos, player types and referees.',
  '/fantasy': 'Fantasy points in ESPN, Yahoo and DraftKings scoring or nine-category value, pickups and games per week.',
  '/teams': 'Each team in tabs: overview, schedule, lineups, shooting and payroll, plus a printable season report.',
  '/myteam': 'Everything about the team you star: next game, form, odds, injuries and payroll.',
  '/compare': 'Up to three current players side by side, with shot maps and how they have done against each other.',
  '/h2h': 'Two teams: their meetings, and how their numbers compare.',
  '/salaries': 'Payrolls against the cap, tax and aprons, the biggest contracts, value for money and a contract-year watch.',
  '/trade': 'Trade players and picks between two or three teams: whether the salaries work, and what it does to payrolls and title odds.',
  '/transactions': 'Every trade, signing, extension and waiver this season, and who has got more from each trade so far.',
  '/coaches': "Every team's head coach and front office. Franchise pages have the full coaching history and each executive's draft record.",
  '/history': 'Every season since 1946-47: careers, comparisons across eras, Hall of Fame odds, all-time leaders and greatest teams.',
  '/degrees': 'How any two players connect through teammates.',
  '/games': 'Daily puzzles, quizzes and Perfect Season (draft a team and try to go 82-0), all-time or since 2000.',
  '/status': 'When each season was last refreshed and how complete it is.',
};

const GROUPS = [
  { label: 'Always at the top', links: [{ to: '/', label: 'Home', what: '' }, { to: '/scores', label: 'Scores', what: '' }, { to: '/alerts', label: 'Alerts (🔔)', what: '' }] },
  ...MENUS.map((m) => ({ label: m.label, links: m.links.filter((l) => l.to !== '/guide') })),
];

const GLOSSARY: { term: string; what: string }[] = [
  { term: 'eFG% (effective field-goal %)', what: 'Field-goal percentage with threes counted as 1.5 makes, since they are worth 50% more.' },
  { term: 'TS% (true shooting)', what: 'Scoring efficiency including free throws: points ÷ (2 × (FGA + 0.44 × FTA)).' },
  { term: 'Usage (USG%)', what: 'Share of a team\'s plays a player finishes (shot, free throws or turnover) while on court. 20% is average for five players.' },
  { term: 'Offensive / defensive rating (ORtg, DRtg)', what: 'Points scored / allowed per 100 possessions. Net rating is the difference.' },
  { term: 'Pace', what: 'Possessions per 48 minutes.' },
  { term: 'Four factors', what: "Dean Oliver's four things that decide games: shooting (eFG%), turnovers (TOV%), offensive rebounding (ORB%) and getting to the line (FT rate), roughly weighted 40/25/20/15." },
  { term: 'SRS (Simple Rating System)', what: 'Average margin of victory adjusted for the strength of the opponents played. 0 is an average team.' },
  { term: 'MOV / SOS', what: 'Margin of victory (average points ahead) and strength of schedule (the average SRS of opponents).' },
  { term: 'Pythagorean wins / luck', what: 'The record a team "should" have from its points scored and allowed. Wins above that usually come from close games and opponents missing shots, which rarely lasts.' },
  { term: 'Elo', what: 'A rating that goes up when a team wins and down when it loses, more for surprising results. Used for game predictions and the season simulations, which are estimates: home court counts for 40 points, and each simulated season moves every rating a little, because no rating is exact. For regular-season games in the next two days, the prediction also counts who is injured, next to each team’s usual line-up.' },
  { term: 'Game Score', what: "John Hollinger's one-number rating of a single game: points plus weighted rebounds, assists, steals and blocks, minus misses, turnovers and fouls. 10 is an average game, 40 a monster one." },
  { term: 'PER (Player Efficiency Rating)', what: "Hollinger's per-minute box-score production, adjusted for pace and scaled so the league average is 15." },
  { term: 'Win Shares (WS, WS/48)', what: "Basketball-Reference's estimate of the wins a player's offence and defence produced. WS/48 is per 48 minutes; .100 is average." },
  { term: 'On/off', what: "How a team's point margin changes with a player on the floor versus on the bench. Captures things the box score misses, but also who they play alongside." },
  { term: 'Win probability added (WPA)', what: "Each play moves ESPN's chance of winning; the players involved get the credit or blame. Totals are in wins." },
  { term: 'Clutch time', what: 'The last five minutes of the fourth quarter or overtime with the score within five points.' },
  { term: 'Garbage time', what: "Cleaning the Glass's rule: the fourth quarter once a game is out of reach (25+ points with 9+ minutes left, 20+ with 6-9, 10+ in the last 6) and no more than two starters on the floor." },
  { term: 'Shot quality', what: 'The eFG% an average shooter would get from a player\'s shot locations. Shot making is how far above or below that they actually shoot.' },
  { term: 'Hot hand', what: 'Shooting right after a make against right after a miss, allowing for tougher shots taken after makes.' },
  { term: 'Archetypes', what: 'Eight playing styles (shot creator, playmaker, slasher, shooter, 3-and-D wing, stretch big, rim-running big, rim protector) assigned from each player\'s statistical profile.' },
  { term: 'Era adjustment', what: 'Per-game numbers rescaled to another season\'s pace (and, for points, scoring efficiency) so different eras compare fairly.' },
  { term: 'Fantasy 9-category', what: 'The usual head-to-head categories (points, rebounds, assists, steals, blocks, threes, FG%, FT%, turnovers), each scored against the league and added up.' },
];

export function Guide() {
  const [q, setQ] = useState('');
  const match = (s: string) => s.toLowerCase().includes(q.toLowerCase());
  const glossary = GLOSSARY.filter((g) => !q || match(g.term) || match(g.what));
  return (
    <section className="guide">
      <h1>What's on this site</h1>
      <h2 className="sr-only">Pages</h2>
      <p className="muted">A quick tour of every page and what the numbers mean. Data comes from ESPN (live) and Basketball-Reference (history and salaries), refreshed every day. Search (top of the page, or press /) finds any player, team or page.</p>
      <div className="guide-pages">
        {GROUPS.map((g) => (
          <section key={g.label}>
            <h3>{g.label}</h3>
            <ul>
              {g.links.map((l) => (
                <li key={l.to}>
                  <Link to={l.to}>{l.label}</Link>
                  <span className="muted small">{ABOUT[l.to] ?? l.what}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <h2>Stats explained</h2>
      <input className="guide-search" type="search" placeholder="Filter terms…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter the glossary" />
      <dl className="glossary">
        {glossary.map((g) => (
          <div key={g.term}>
            <dt>{g.term}</dt>
            <dd>{g.what}</dd>
          </div>
        ))}
      </dl>
      <h2>Using it on your phone</h2>
      <p className="small">Open the site in your phone's browser and choose <b>Add to Home Screen</b> (Safari: the share button; Chrome: the ⋮ menu). It then opens like an app and keeps the last data it loaded for when you're offline.</p>
      <InstallButton />
      <h2>Is the data up to date?</h2>
      <p className="small">The <Link to="/status">data health</Link> page shows when each season was last refreshed, how complete it is and how the daily data job has been doing.</p>
    </section>
  );
}
