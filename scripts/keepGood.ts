// Guards for the data jobs: a failed or half-finished download must never
// replace good data. Either the last good section is kept (with a warning in
// the job's log), or the job stops before anything is saved.
import type { SeasonSnapshot } from '../src/api/snapshot';

/** Shows up as a warning on the job's page in GitHub Actions. */
export const warn = (text: string) => console.log(`::warning::${text}`);

/**
 * Stops the job when any count has shrunk by more than `share` allows since the
 * last saved file. History only grows, so a drop means part of it didn't arrive.
 */
export function assertNoShrink(file: string, next: Record<string, number>, before: Record<string, number> | undefined, share = 0.98) {
  const short = Object.entries(before ?? {}).filter(([k, n]) => (next[k] ?? 0) < n * share);
  if (short.length) throw new Error(`${file} looks incomplete, not saving it: ${short.map(([k, n]) => `${k} ${next[k] ?? 0} (was ${n})`).join(', ')}`);
}

/** How many entries each list or table of a data file has. */
export const sizes = (data: object): Record<string, number> =>
  Object.fromEntries(Object.entries(data).flatMap(([k, v]) => (v && typeof v === 'object' ? [[k, Array.isArray(v) ? v.length : Object.keys(v).length]] : [])));

const finals = (snap: SeasonSnapshot, type: string) => (snap.games[type] ?? []).filter((g) => g[4] != null && g[5] != null).length;

/**
 * Fills sections ESPN or Basketball-Reference didn't return from the season's
 * last saved snapshot. Returns what was kept. Changes `next`.
 */
export function keepGood(next: SeasonSnapshot, prev: SeasonSnapshot | undefined): string[] {
  if (!prev) return [];
  const kept: string[] = [];
  for (const type of ['2', '3']) {
    // A couple of games can be struck from the schedule; more than that is a bad download.
    if (finals(next, type) < finals(prev, type) - 2) throw new Error(`Snapshot ${next.year} has ${finals(next, type)} finished games of type ${type} (was ${finals(prev, type)}), not saving it`);
    if (!next.teamStats[type] && prev.teamStats[type]) {
      next.teamStats[type] = prev.teamStats[type];
      kept.push(`team stats (${type})`);
    }
    if (!next.highs[type] && prev.highs[type]) {
      next.highs[type] = prev.highs[type];
      kept.push(`season highs (${type})`);
    }
  }
  for (const [key, table] of Object.entries(prev.leaders)) {
    if ((next.leaders[key]?.rows.length ?? 0) >= table.rows.length / 2) continue;
    next.leaders[key] = table;
    kept.push(`leaders ${key}`);
  }
  if (prev.rookieDraft) next.rookieDraft = { ...prev.rookieDraft, ...next.rookieDraft };
  if (next.complete === false) {
    if (!next.injuries && prev.injuries) {
      next.injuries = prev.injuries;
      kept.push('injuries');
    }
    if (prev.salaryHistory && Object.keys(next.salaryHistory ?? {}).length < Object.keys(prev.salaryHistory).length * 0.9) {
      next.salaryHistory = { ...prev.salaryHistory, ...next.salaryHistory };
      kept.push('salary history');
    }
    const missing = Object.keys(prev.payroll ?? {}).filter((id) => !next.payroll?.[id]?.length);
    if (missing.length) {
      next.payroll = { ...next.payroll, ...Object.fromEntries(missing.map((id) => [id, prev.payroll![id]])) };
      kept.push(`payrolls for ${missing.length} teams`);
    }
  }
  return kept;
}
