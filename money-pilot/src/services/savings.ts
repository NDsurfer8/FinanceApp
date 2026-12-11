// What earlier months left over. No React here, so it can be tested.
import { summarizeMonth, toCents } from "./monthSummary";

// A safety limit only (50 years); savings never drop out of the total.
const MAX_MONTHS = 600;

/**
 * What earlier months left over (or overspent, as a negative amount) by the
 * time the month numbered `target` (year * 12 + month) begins. Zero when
 * carry-over is off.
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
