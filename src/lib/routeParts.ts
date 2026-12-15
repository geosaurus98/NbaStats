// Pages that read a big snapshot section (see SNAPSHOT_PARTS) at the top of the
// page, rather than inside a component wrapped in withParts. The gate loads
// these along with the season, so the page opens with them in place.
import { matchPath } from 'react-router-dom';
import type { SnapshotPart } from '../api/snapshot';
import { DEFAULT_SEASON } from './seasons';

type Need = { season: 'selected' | 'default'; parts: SnapshotPart[] };
const ROUTES: [string, Need[]][] = [
  ['/player/:id', [{ season: 'selected', parts: ['shots', 'assists'] }]],
  ['/team/:id', [{ season: 'selected', parts: ['shots'] }]],
  ['/team/:id/report', [{ season: 'selected', parts: ['lineupDetail'] }, { season: 'default', parts: ['payroll'] }]],
  ['/compare', [{ season: 'selected', parts: ['shots'] }]],
  ['/salaries', [{ season: 'default', parts: ['payroll'] }]],
  ['/status', [{ season: 'default', parts: ['payroll'] }]],
  ['/trade', [{ season: 'default', parts: ['payroll'] }]],
];

/** The [season, parts] to load before showing the page at this path. */
export function routeParts(pathname: string, selected: number): [number, SnapshotPart[]][] {
  const hit = ROUTES.find(([pattern]) => matchPath({ path: pattern, end: true }, pathname));
  return (hit?.[1] ?? []).map((n) => [n.season === 'default' ? DEFAULT_SEASON : selected, n.parts]);
}
