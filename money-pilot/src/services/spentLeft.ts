// The one "Left to spend" (README D4, D5): the smaller of A, what is in
// hand until payday after every bill and saving up to the horizon (§4.2),
// and L, the month's plan (§4.1). Labelled "until <P>" when A is the
// smaller, "this month" otherwise. Spent, How Today and the widget show
// this same number under the same words. No React here, so it can be
// tested.
import { monthFigures } from "./monthSummary";
import type { Carried } from "./monthSummary";
import type { GoalSource } from "./savingsPlan";

export type Headline = {
  /** min(A, L), signed: below 0 it is short (A) or over (L). */
  amount: number;
  /** P when A is the smaller ("until <P>"), else null ("this month"). */
  until: number | null;
  /** A and L, as they were compared. */
  available: number;
  left: number;
};

/**
 * The headline from monthFigures' result (so a screen that already has it
 * does not work it out twice). With repeating pay, A and P are Today's
 * (`today.waiting`); with none, P is the 1st of next month and A is what
 * is in hand less everything still to go out this month (README §4.2).
 */
export const headlineOf = (figures: ReturnType<typeof monthFigures>, now: Date): Headline => {
  const left = figures.left;
  const waiting = figures.today?.waiting;
  // A (README §4.2, D23): the same figure as Today and "Can I afford it?",
  // over the same window (with no repeating pay too), never a shorter one.
  const available = waiting ? waiting.available : figures.available;
  // P (README §4.2): the next payday, or with no regular pay the end of the
  // planning period (P-5), the same day How Today, the widget and Today say
  // (the user's decision of 2026-12-27). The 1st of next month only if no
  // planning period was worked out.
  const payday = waiting
    ? waiting.until
    : figures.planning?.until ?? new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  return available < left
    ? { amount: available, until: payday, available, left }
    : { amount: left, until: null, available, left };
};

/** The headline for the month `now` is in (see headlineOf). */
export const leftToSpendHeadline = (
  transactions: any[],
  recurringTransactions: any[],
  goal: GoalSource,
  now: Date,
  carried: Carried = 0
): Headline => headlineOf(monthFigures(transactions, recurringTransactions, goal, now, carried), now);
