// "Can I afford it?": what a purchase would do to the budget, worked out by
// the same function as the Budget card (monthFigures), by adding the
// purchase as if it were spent now. Nothing is saved.

import { monthFigures, toCents } from "./monthSummary";
import { moneyDigits } from "../utils/money";
import type { GoalSource } from "./savingsPlan";

export type AffordAnswer =
  | {
      /** It fits in what is left for today. */
      kind: "today";
      /** Left for today afterwards. */
      leftToday: number;
    }
  | {
      /** It fits if the coming days get a little less each. */
      kind: "spread";
      /** Tomorrow's amount without it, and with it. */
      before: number;
      after: number;
    }
  | {
      /** It does not fit before the money runs out or pay arrives. */
      kind: "no";
      /** The most that would fit now (0 when nothing does). */
      most: number;
    };


/** The purchase as an entry, made now. */
const purchase = (amount: number, now: Date) => ({
  id: "afford-check",
  type: "expense",
  amount,
  description: "",
  category: "",
  date: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime(),
  createdAt: now.getTime(),
});

/**
 * What spending `price` now would do. Null when there is nothing to work
 * from (no income this month, or nothing left: the card already says so).
 */
export const affordCheck = (
  transactions: any[],
  recurringTransactions: any[],
  goal: GoalSource,
  now: Date,
  price: number,
  /** Money from earlier months, as the card counts it (see cashInHand). */
  carried = 0
): AffordAnswer | null => {
  const amount = toCents(price);
  if (!(amount > 0)) return null;
  const before = monthFigures(transactions, recurringTransactions, goal, now, carried);
  if (!before.today) return null;

  const verdict = (cost: number): AffordAnswer => {
    if (toCents(before.today!.left - cost) >= 0) {
      return { kind: "today", leftToday: toCents(before.today!.left - cost) };
    }
    // Spread over the days after today, which must stay in this month and,
    // while pay is on its way, must not leave anything short before it.
    const tomorrow = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      9
    );
    if (tomorrow.getMonth() !== now.getMonth()) return { kind: "no", most: 0 };
    const withIt = [...transactions, purchase(cost, now)];
    // Not if buying it today leaves anything short before the next pay
    // arrives, however good the days after payday look.
    const nowAfter = monthFigures(withIt, recurringTransactions, goal, now, carried).today;
    if (!nowAfter || (nowAfter.waiting && nowAfter.waiting.short > 0)) {
      return { kind: "no", most: 0 };
    }
    const after = monthFigures(withIt, recurringTransactions, goal, tomorrow, carried).today;
    const plain = monthFigures(transactions, recurringTransactions, goal, tomorrow, carried)
      .today;
    if (
      after &&
      plain &&
      after.perDay >= 0.01 &&
      !(after.waiting && after.waiting.short > 0)
    ) {
      return {
        kind: "spread",
        before: toCents(plain.perDay),
        after: toCents(after.perDay),
      };
    }
    return { kind: "no", most: 0 };
  };

  const answer = verdict(amount);
  if (answer.kind !== "no") return answer;

  // The most that still fits, to the cent: the answer only gets worse as
  // the price goes up, so halve the gap until it closes.
  // In the currency's smallest units: cents, whole yen, or a thousandth.
  const unit = 10 ** moneyDigits();
  let low = 0;
  let high = Math.round(amount * unit);
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (verdict(middle / unit).kind === "no") high = middle;
    else low = middle;
  }
  return { kind: "no", most: low / unit };
};

