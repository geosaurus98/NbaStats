// Views that were merged into another one. Old links and bookmarks still open
// the right thing: a page asks here first and redirects if its view moved.
const MOVED: Record<string, string> = {
  'insights:clutchshots': '/insights?tab=clutch&view=shots',
  'insights:rest': '/rankings?tab=rest&view=players',
  'insights:sources': '/rankings?tab=sources',
  'insights:styles': '/rankings?tab=styles',
  'insights:schedule': '/rankings?tab=schedule',
  'draft:race': '/draft?tab=order&view=weeks',
  'draft:grades': '/draft?tab=classes&view=grades',
  'awards:rookies': '/awards?award=roy&view=watch',
};

/** Where an old link now lives, keeping its other settings (a draft year, a team…); undefined if it hasn't moved. */
export function movedLink(page: 'insights' | 'draft' | 'awards', params: URLSearchParams): string | undefined {
  const key = page === 'awards' ? 'award' : 'tab';
  const to = MOVED[`${page}:${params.get(key)}`];
  if (!to) return undefined;
  const [path, query] = to.split('?');
  const next = new URLSearchParams(query);
  for (const [k, v] of params) if (k !== key && !next.has(k)) next.set(k, v);
  return `${path}?${next}`;
}
