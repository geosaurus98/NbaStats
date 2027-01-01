// A two-level tab bar for pages with many views: section buttons, then the
// views in the chosen section. On narrow screens it becomes one grouped
// dropdown so nothing hides off the edge. `aside` (the season-type switch) sits
// on the same row as the sections or the dropdown.
import { useEffect, useState, type ReactNode } from 'react';

export interface TabGroup<T extends string> {
  label: string;
  tabs: { id: T; label: string }[];
}

function useNarrow(px = 640) {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth <= px);
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth <= px);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [px]);
  return narrow;
}

export function GroupedTabs<T extends string>({ groups, active, onChange, aside }: { groups: TabGroup<T>[]; active: T; onChange: (id: T) => void; aside?: ReactNode }) {
  const narrow = useNarrow();
  const current = groups.find((g) => g.tabs.some((t) => t.id === active)) ?? groups[0];
  if (narrow) {
    return (
      <div className="tab-select">
        <label>
          <span className="sr-only">View</span>
          <select value={active} onChange={(e) => onChange(e.target.value as T)}>
            {groups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.tabs.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {aside}
      </div>
    );
  }
  return (
    <div className="grouped-tabs">
      <div className="tab-groups">
        <div role="group" aria-label="Sections">
        {groups.map((g) => (
          <button key={g.label} className={g === current ? 'active' : ''} aria-pressed={g === current} onClick={() => g !== current && onChange(g.tabs[0].id)}>{g.label}</button>
        ))}
        </div>
        {aside}
      </div>
      <div className="tabs">
        {current.tabs.map((t) => (
          <button key={t.id} className={t.id === active ? 'active' : ''} aria-pressed={t.id === active} onClick={() => onChange(t.id)}>{t.label}</button>
        ))}
      </div>
    </div>
  );
}
