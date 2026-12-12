// Trades, signings and other moves this season (src/data/transactions.json,
// refreshed daily from ESPN's transactions feed).

export type MoveKind = 'trade' | 'signing' | 'extension' | 'waived' | 'coach' | 'other';

/** [ISO date, ESPN team id, kind, description] */
export type Move = [string, string, MoveKind, string];

export interface TransactionsData {
  generatedAt: string;
  season: number;
  moves: Move[];
}

/** What kind of move a line from ESPN's feed describes. */
export function classify(text: string): MoveKind {
  // A line can hold several moves ("Signed X. Waived Y."): the first one names it.
  const t = (text.split(/(?<=\.)\s+(?=[A-Z])/)[0] ?? text).toLowerCase();
  if (/\bcoach\b|general manager|president of basketball/.test(t)) return 'coach';
  if (/\btrad(e|ed|ing)\b|\bacquired\b|in exchange for|\bsent\b/.test(t)) return 'trade';
  if (/extension|\bextended\b/.test(t)) return 'extension';
  if (/\bwaived\b|\breleased\b|\bbought out\b|buyout/.test(t)) return 'waived';
  if (/\bsigned\b|\bre-signed\b|\bclaimed\b|\bconverted\b|two-way|10-day/.test(t)) return 'signing';
  return 'other';
}

/** G League assignments and recalls: shuffled daily, not worth listing. */
export const isRoutine = (text: string) => /\b(assigned|recalled)\b.*\b(g league|g-league|nba g league)\b|\bg league\b.*\b(assigned|recalled)\b/i.test(text);

type Raw = Record<string, unknown> & { date?: string; description?: string; team?: { id?: string | number } };

/** Moves from one page of ESPN's feed (`transactions` or `items`), routine G League shuffles left out. */
export function parseMoves(raw: unknown): Move[] {
  const r = raw as { transactions?: Raw[]; items?: Raw[] } | undefined;
  const rows = r?.transactions ?? r?.items ?? [];
  return rows
    .filter((x) => x.description && x.date && !isRoutine(String(x.description)))
    .map((x) => [String(x.date).slice(0, 10), String(x.team?.id ?? ''), classify(String(x.description)), String(x.description).trim()] as Move);
}
