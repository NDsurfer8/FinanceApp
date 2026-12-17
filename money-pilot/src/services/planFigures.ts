// The Plan screen's figures and the saving screen's limit, from the
// engine's own functions (README §3, §4.1). No React here, so they can be
// tested.
import { billsStillDue, monthFigures, toCents } from "./monthSummary";
import type { Carried } from "./monthSummary";
import type { GoalSource } from "./savingsPlan";

/**
 * Plan's "Still to pay" with the card owed on top (MR-61): Due (README §3:
 * bills not paid, overdue included, and spending entered for a later day)
 * plus what is owed on the card, never a card credit.
 */
export const planStillToPay = (expenses: any[], now: Date, cardOwed: number) =>
  toCents(billsStillDue(expenses, now) + Math.max(Number(cardOwed) || 0, 0));

/**
 * Plan's "Still to pay": Due plus the Credit card row listed under it, when
 * that row is shown (the card in use), so the total is the sum of the rows
 * (MR-43, MR-61).
 */
export const stillToPay = (expenses: any[], now: Date, card: { owed: number; inUse: boolean }) =>
  planStillToPay(expenses, now, card.inUse ? card.owed : 0);

/**
 * L (README §4.1) before this month's saving is kept back: what the month
 * has left for spending and saving together, Behind (or rollover) from
 * earlier months included, to the currency's unit (MR-63). The saving
 * screen says a saving above it is "more than this month has left". `goal`
 * is the saving in place now; it is added back, so the figure is the same
 * whatever it is.
 */
export const leftBeforeSaving = (
  transactions: any[],
  recurringTransactions: any[],
  /** The month (the one `now` is in). */
  _month: Date,
  now: Date,
  carried: Carried = 0,
  goal: GoalSource = 0
) => {
  const figures = monthFigures(transactions, recurringTransactions, goal, now, carried);
  return toCents(figures.left + figures.saving);
};
