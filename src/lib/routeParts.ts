// Pages that read a big snapshot section (see SNAPSHOT_PARTS) at the top of the
// page, rather than inside a component wrapped in withParts. The gate loads
// these along with the season, so the page opens with them in place.
import { matchPath } from 'react-router-dom';
import type { SnapshotPart } from '../api/snapshot';
import { DEFAULT_SEASON } from './seasons';

type Need = { season: 'selected' | 'default'; parts: SnapshotPart[]; /** The page opens without it and the section appears when it arrives (see useSnapshotParts). */ later?: true };
const ROUTES: [string, Need[]][] = [
  ['/player/:id', [{ season: 'selected', parts: ['shots', 'assists'], later: true }]],
  ['/team/:id', [{ season: 'selected', parts: ['shots'], later: true }]],
  ['/team/:id/report', [{ season: 'selected', parts: ['lineupDetail'] }, { season: 'default', parts: ['payroll'] }]],
  ['/compare', [{ season: 'selected', parts: ['shots'], later: true }]],
  ['/salaries', [{ season: 'default', parts: ['payroll'] }]],
  ['/status', [{ season: 'default', parts: ['payroll'] }]],
  ['/trade', [{ season: 'default', parts: ['payroll'] }]],
];

/** The [season, parts] to load before showing the page at this path (or, with `all`, also those that can arrive after it opens). */
export function routeParts(pathname: string, selected: number, all = false): [number, SnapshotPart[]][] {
  const hit = ROUTES.find(([pattern]) => matchPath({ path: pattern, end: true }, pathname));
  return (hit?.[1] ?? []).filter((n) => all || !n.later).map((n) => [n.season === 'default' ? DEFAULT_SEASON : selected, n.parts]);
}
