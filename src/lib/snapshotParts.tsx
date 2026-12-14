// Pages read a season's big data sections (shots, lineups, payrolls…) straight
// off the snapshot. Those sections load separately, so a component that reads
// one is wrapped in withParts: it renders once they've arrived.
import { useEffect, useState, type ComponentType } from 'react';
import { loadParts } from '../api/espn';
import type { SnapshotPart } from '../api/snapshot';

/** True once the parts of a season's snapshot (or of several) are loaded (and starts loading them). */
export function useSnapshotParts(seasons: number | number[], parts: readonly SnapshotPart[]): boolean {
  const list = [seasons].flat();
  const key = `${list.join()}:${parts.join()}`;
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all(list.map((y) => loadParts(y, parts)))
      .catch(() => undefined)
      .then(() => live && setReady(key));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return ready === key;
}

/** Renders the component only when the parts of its season's snapshot are loaded. `seasonOf` says which season that is. */
export function withParts<P extends object>(Body: ComponentType<P>, parts: readonly SnapshotPart[], seasonOf: (props: P) => number | number[]): ComponentType<P> {
  function WithParts(props: P) {
    const ready = useSnapshotParts(seasonOf(props), parts);
    return ready ? <Body {...props} /> : null;
  }
  WithParts.displayName = `withParts(${Body.displayName ?? Body.name})`;
  return WithParts;
}
