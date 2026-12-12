// Loads this season's moves (src/data/transactions.json) on demand.
import { classify, type Move, type TransactionsData } from './transactions';

let pending: Promise<TransactionsData | undefined> | undefined;

export function loadTransactions(): Promise<TransactionsData | undefined> {
  pending ??= import('../data/transactions.json')
    .then((m) => (m.default ?? m) as unknown as TransactionsData)
    // Re-sort with today's rules, so a fix to them doesn't wait for the next data refresh.
    .then((d) => ({ ...d, moves: d.moves.map((x): Move => [x[0], x[1], classify(x[3]), x[3]]) }))
    .catch(() => undefined);
  return pending;
}
