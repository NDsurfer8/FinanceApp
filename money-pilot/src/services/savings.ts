// What earlier months left over. No React here, so it can be tested.
import { isFromSavings, isSavingsMove, summarizeMonth, toCents } from "./monthSummary";
export { isFromSavings, isSavingsMove };

// A safety limit only (50 years); savings never drop out of the total.
const MAX_MONTHS = 600;

/**
 * What earlier months left over (or overspent, as a negative amount) by the
 * time the month numbered `target` (year * 12 + month) begins, counting
 * from the month `carryStart` (see carryStartOf). Zero with no start.
 *
 * Only months that have ended count. The month in progress is a plan, not a
 * result: pay that has not arrived and bills not yet paid are not savings,
 * so its leftover is added only once it is over. Looking at a month ahead
 * therefore shows the savings there really are, not a forecast.
 *
 * A month's leftover is its income less its expenses. The monthly saving is
 * part of that leftover (it was kept back, not spent), so it is counted
 * once, here, and nowhere else. A bill left unpaid in a past month still
 * counts as an expense: money owed is not money saved. In the same way,
 * repeating income that was waiting to be confirmed and never was is not
 * counted: pay that did not arrive is not savings.
 */
export const carryInto = (
  transactions: any[],
  recurringTransactions: any[],
  carryStart: number | null,
  target: number,
  now: Date = new Date()
): number => {
  if (carryStart === null || target <= carryStart) return 0;
  let total = 0;
  const thisMonth = now.getFullYear() * 12 + now.getMonth();
  const end = Math.min(target, thisMonth);
  const first = Math.max(carryStart, end - MAX_MONTHS);
  for (let value = first; value < end; value++) {
    const { income, expenses, totalIncome, totalExpenses } = summarizeMonth(
      transactions,
      recurringTransactions,
      Math.floor(value / 12),
      value % 12
    );
    // A past month in which nothing was ever entered or ticked was not
    // being tracked. Its repeating income and bills are only expectations,
    // so it adds nothing: savings are never made up from guesses.
    const tracked = [...income, ...expenses].some((tx) => !tx.isProjected);
    if (!tracked) continue;
    const neverCame = income
      .filter((tx) => tx.isProjected && tx.awaitsConfirming)
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    total += totalIncome - neverCame - totalExpenses;
  }
  return toCents(total);
};

/** One line of the jar's history (see savingsJar). */
export type JarEntry =
  /** Money moved in from Today. */
  | { kind: "move"; id: string; date: number; amount: number }
  /** Money taken back out (a negative amount). */
  | { kind: "take"; id: string; date: number; amount: number }
  /** What a month that ended left over (below zero: it overspent). */
  | { kind: "month"; month: number; amount: number }
  /** The month in progress: its saving kept back so far. */
  | { kind: "now"; month: number; amount: number };

/**
 * The savings jar: one jar that keeps filling up. In it is every amount
 * moved in from Today, what each month left over once it ended (the
 * monthly saving is part of that, so it goes in on its own; an overspent
 * month takes some out), and this month's saving kept back so far
 * (`keptSoFar`). A month's leftover already has what was moved out of it
 * taken off (a move is money out, like spending), so the moves and the
 * leftovers add up without counting anything twice. Money taken back out
 * comes off the jar and into the month (shared over its days left, like
 * any money that comes in); whatever of it is not spent comes back with
 * the month's leftover. Months before `carryStart` (a reset of the
 * jar) count for nothing. Newest first.
 */
export const savingsJar = (
  transactions: any[],
  recurringTransactions: any[],
  carryStart: number | null,
  keptSoFar: number,
  now: Date = new Date()
) => {
  const thisMonth = now.getFullYear() * 12 + now.getMonth();
  const entries: JarEntry[] = transactions
    .filter((tx) => (isSavingsMove(tx) || isFromSavings(tx)) && Number(tx.date) <= now.getTime())
    .map((tx) =>
      isSavingsMove(tx)
        ? { kind: "move" as const, id: String(tx.id), date: Number(tx.date), amount: Number(tx.amount) || 0 }
        : { kind: "take" as const, id: String(tx.id), date: Number(tx.date), amount: -(Number(tx.amount) || 0) }
    );
  if (carryStart !== null) {
    for (let value = Math.max(carryStart, thisMonth - MAX_MONTHS); value < thisMonth; value++) {
      const { income, expenses, totalIncome, totalExpenses } = summarizeMonth(
        transactions,
        recurringTransactions,
        Math.floor(value / 12),
        value % 12
      );
      // Not tracked that month: it adds nothing (see carryInto).
      if (![...income, ...expenses].some((tx) => !tx.isProjected)) continue;
      const neverCame = income
        .filter((tx) => tx.isProjected && tx.awaitsConfirming)
        .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
      const left = toCents(totalIncome - neverCame - totalExpenses);
      if (left !== 0) entries.push({ kind: "month", month: value, amount: left });
    }
  }
  if (keptSoFar !== 0) entries.push({ kind: "now", month: thisMonth, amount: toCents(keptSoFar) });
  const when = (entry: JarEntry) =>
    entry.kind === "move" || entry.kind === "take" ? entry.date : new Date(Math.floor(entry.month / 12), (entry.month % 12) + 1, 0).getTime();
  entries.sort((a, b) => when(b) - when(a));
  const total = toCents(entries.reduce((sum, entry) => sum + entry.amount, 0));
  return { entries, total };
};
