// Starts the downloads a page will need as soon as the app starts, instead of
// when it first renders: the season's data, any big sections the page reads
// and the page's own code. Without this each waits for the one before.
import { matchPath } from 'react-router-dom';
import { loadParts, loadSnapshot } from '../api/espn';
import { routeParts } from './routeParts';
import { DEFAULT_SEASON, getSeason } from './seasons';

const PAGES: [string, () => Promise<unknown>][] = [
  ['/awards', () => import('../pages/Awards')],
  ['/compare', () => import('../pages/Compare')],
  ['/degrees', () => import('../pages/Degrees')],
  ['/franchise/:id', () => import('../pages/Franchise')],
  ['/game/:id', () => import('../pages/Game')],
  ['/games', () => import('../pages/Games')],
  ['/h2h', () => import('../pages/HeadToHead')],
  ['/history', () => import('../pages/History')],
  ['/insights', () => import('../pages/Insights')],
  ['/myteam', () => import('../pages/MyTeam')],
  ['/leaders', () => import('../pages/Leaders')],
  ['/player/:id', () => import('../pages/Player')],
  ['/playoffs', () => import('../pages/Playoffs')],
  ['/projections', () => import('../pages/Projections')],
  ['/rankings', () => import('../pages/Rankings')],
  ['/salaries', () => import('../pages/Salaries')],
  ['/standings', () => import('../pages/Standings')],
  ['/team/:id', () => import('../pages/Team')],
  ['/team/:id/report', () => import('../pages/TeamReport')],
  ['/teams', () => import('../pages/Teams')],
  ['/fantasy', () => import('../pages/Fantasy')],
  ['/guide', () => import('../pages/Guide')],
  ['/alerts', () => import('../pages/Alerts')],
  ['/draft', () => import('../pages/Draft')],
  ['/coaches', () => import('../pages/Coaches')],
  ['/halfway', () => import('../pages/Halfway')],
  ['/christmas', () => import('../pages/Christmas')],
  ['/transactions', () => import('../pages/Transactions')],
  ['/review', () => import('../pages/SeasonReview')],
  ['/recap', () => import('../pages/Recap')],
  ['/trade', () => import('../pages/Trade')],
  ['/status', () => import('../pages/Status')],
];

function savedSeason(): number {
  try {
    const stored = Number(localStorage.getItem('nba-hub-season-v2'));
    if (stored) return getSeason(stored).year;
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_SEASON;
}

/** Kicks off the downloads for the page in the address bar. Errors are left for the page to report. */
export function preloadCurrentPage(): void {
  const path = location.hash.replace(/^#/, '').split('?')[0] || '/';
  const season = savedSeason();
  loadSnapshot(season).catch(() => undefined);
  for (const [y, parts] of routeParts(path, season, true)) loadParts(y, parts).catch(() => undefined);
  const page = PAGES.find(([pattern]) => matchPath({ path: pattern, end: true }, path));
  page?.[1]().catch(() => undefined);
}
