// "Set savings to an amount" (README D18) as it counts when read.
//
// D18 sets the savings TOTAL to what the person typed. The app saves it as
// the difference to the total it showed then: a move in (`toSavings`) or a
// take-out (`fromSavings`), marked `savingsSet`. A fixed difference goes
// wrong when a move or take-out dated before it is later deleted, added or
// changed (README D22: an earlier entry never changes a figure the person
// confirmed): deleting a $165 move made before "set savings to $0" left
// the $165 take-out standing, so $165 that never existed became money to
// spend (MR-34, final validation P10, 2026-12-21).
//
// So a set entry made by this version also keeps the net of the jar's moves
// before it when it was saved (`savingsJarBefore`; moves in less take-outs,
// earlier sets as they count, from `savingsJarFrom` on when given). When
// read, its difference is moved by what has changed among them since, and
// the total right after it stays the amount typed. The entry read carries
// the new net, so reading it again (or saving it back) changes nothing.
// Entries without `savingsJarBefore` (older versions) count as saved.
import { roundMoney } from "./money";

const isAnchoredSet = (tx: any) =>
  tx?.savingsSet === true &&
  typeof tx?.savingsJarBefore === "number" &&
  Number.isFinite(tx.savingsJarBefore) &&
  ((tx?.type === "expense" && tx?.toSavings === true) || (tx?.type === "income" && tx?.fromSavings === true));

/** A jar entry's effect on the savings total: a move in +, a take-out −, anything else 0. */
const jarSigned = (tx: any) =>
  tx?.type === "expense" && tx?.toSavings === true
    ? Number(tx.amount) || 0
    : tx?.type === "income" && tx?.fromSavings === true
    ? -(Number(tx.amount) || 0)
    : 0;

const madeAt = (tx: any) => Number(tx?.createdAt) || Number(tx?.date) || 0;

/** Whether `tx` comes before `set` (by its day and time, then by when it was made). */
const isBefore = (tx: any, set: any) => {
  const a = Number(tx?.date) || 0;
  const b = Number(set?.date) || 0;
  return a < b || (a === b && madeAt(tx) < madeAt(set));
};

/**
 * The net of the jar's moves before `at` (moves in less take-outs), from
 * `from` on: what a set entry made at `at` keeps as `savingsJarBefore`.
 * `transactions` as read (anchoredSavingsSets already applied).
 */
export const jarNetBefore = (transactions: any[], at: { date: number; createdAt?: number }, from?: number) =>
  roundMoney(
    (transactions || [])
      .filter((tx) => jarSigned(tx) !== 0 && !(from !== undefined && Number(tx?.date) < from) && isBefore(tx, at))
      .reduce((sum, tx) => sum + jarSigned(tx), 0)
  );

/** Every "set savings" entry as it counts now (see the header). The same list when none changes. */
export const anchoredSavingsSets = <T>(list: T[]): T[] => {
  if (!Array.isArray(list) || !list.some(isAnchoredSet)) return list;
  const sets = (list as any[]).filter(isAnchoredSet).sort((a, b) => (Number(a.date) || 0) - (Number(b.date) || 0) || madeAt(a) - madeAt(b));
  const read = new Map<any, any>();
  const effect = (tx: any) => (read.has(tx) ? jarSigned(read.get(tx)) : jarSigned(tx));
  for (const set of sets) {
    const from = typeof set.savingsJarFrom === "number" && Number.isFinite(set.savingsJarFrom) ? set.savingsJarFrom : undefined;
    const now = roundMoney(
      (list as any[])
        .filter((tx) => tx !== set && jarSigned(tx) !== 0 && !(from !== undefined && Number(tx?.date) < from) && isBefore(tx, set))
        .reduce((sum, tx) => sum + effect(tx), 0)
    );
    const shift = roundMoney(now - set.savingsJarBefore);
    if (shift === 0) continue;
    const change = roundMoney(jarSigned(set) - shift);
    const { toSavings: _in, fromSavings: _out, ...rest } = set;
    read.set(set, {
      ...rest,
      type: change < 0 ? "income" : "expense",
      amount: Math.abs(change),
      ...(change < 0 ? { fromSavings: true } : { toSavings: true }),
      savingsJarBefore: now,
    });
  }
  return read.size ? ((list as any[]).map((tx) => read.get(tx) ?? tx) as T[]) : list;
};
