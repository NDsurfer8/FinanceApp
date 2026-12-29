// "Can I afford it?": what a purchase would do to the budget, worked out by
// the same function as the Budget card (monthFigures), by adding the
// purchase as if it were spent now. Nothing is saved.

import { monthFigures, toCents } from "./monthSummary";
import type { Carried } from "./monthSummary";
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
      /** Tomorrow's amount without it, and with it (null when tomorrow is in a new month). */
      before: number | null;
      after: number | null;
    }
  | {
      /** It does not fit in what is left (README §6). */
      kind: "no";
      /** The most that fits now, max(0, min(L, A)) (0 when nothing does). */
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
 * What spending `price` now would do (README §6), from the same figures as
 * Today (monthFigures):
 *   most = max(0, min(L, A)), exactly, in the currency's minor units;
 *   "Yes" when the price fits in what is left today (never above most);
 *   "Yes, if you go easier" when it fits in most;
 *   "Not right now" otherwise, with most (0: nothing fits until more money
 *   comes in).
 * Null only for a price that is not above zero.
 */
export const affordCheck = (
  transactions: any[],
  recurringTransactions: any[],
  goal: GoalSource,
  now: Date,
  price: number,
  /** Money from earlier months, as the card counts it (see cashInHand). */
  carried: Carried = 0
): AffordAnswer | null => {
  const unit = 10 ** moneyDigits();
  const units = (value: number) => Math.round(toCents(value) * unit);
  const cost = units(price);
  if (!(cost > 0)) return null;
  const before = monthFigures(transactions, recurringTransactions, goal, now, carried);
  const most = Math.max(units(before.most), 0);
  const leftToday = before.today ? Math.min(Math.max(units(before.today.left), 0), most) : 0;
  if (cost <= leftToday) return { kind: "today", leftToday: toCents((leftToday - cost) / unit) };
  if (cost > most) return { kind: "no", most: toCents(most / unit) };
  // It fits if the coming days get a little less each: tomorrow's amount
  // without it, and with it (as if it were spent now). Tomorrow in a new
  // month has figures of its own (money carried from this one): not shown.
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9);
  if (tomorrow.getMonth() !== now.getMonth()) return { kind: "spread", before: null, after: null };
  const withIt = [...transactions, purchase(toCents(cost / unit), now)];
  const plain = monthFigures(transactions, recurringTransactions, goal, tomorrow, carried).today;
  const after = monthFigures(withIt, recurringTransactions, goal, tomorrow, carried).today;
  return {
    kind: "spread",
    before: toCents(Math.max(plain?.perDay ?? 0, 0)),
    after: toCents(Math.max(after?.perDay ?? 0, 0)),
  };
};
