// Renders its children once the selected season's bundled snapshot (if any)
// has loaded, so pages can read it synchronously. `needs` are the big sections
// (see SNAPSHOT_PARTS) the page reads at its top level; they load alongside.
import { useEffect, useState, type ReactNode } from 'react';
import { loadParts, loadSnapshot } from '../api/espn';
import type { SnapshotPart } from '../api/snapshot';
import { Loading } from './Status';

export function SnapshotGate({ season, needs = [], children }: { season: number; needs?: [number, SnapshotPart[]][]; children: ReactNode }) {
  const key = `${season}|${JSON.stringify(needs)}`;
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([loadSnapshot(season), ...needs.map(([y, parts]) => loadParts(y, parts))])
      .catch(() => undefined)
      .then(() => live && setReady(key));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return ready === key ? <>{children}</> : <Loading label="Loading season…" />;
}
