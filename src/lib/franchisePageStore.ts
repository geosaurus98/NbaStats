// Loads a franchise's history page data on demand (see franchisePage.ts).
import type { FranchisePage } from './franchisePage';

const loaders = import.meta.glob<FranchisePage>('../data/franchise/*.json', { import: 'default' });
const cache = new Map<string, Promise<FranchisePage>>();

/** One franchise's history page data (franchise id such as "LAL"). */
export function loadFranchisePage(id: string): Promise<FranchisePage> {
  let p = cache.get(id);
  if (!p) {
    const load = loaders[`../data/franchise/${id}.json`];
    p = load ? load() : Promise.reject(new Error(`No history for franchise ${id}`));
    cache.set(id, p);
  }
  return p;
}
