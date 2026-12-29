// What a month really did, as a record: money received, money spent, and
// the month's result (README §3 result(m), D12). One place, so the Year
// screen, the export, search and Spent read the same figures. No React
// here, so it can be tested.
//
//   received  pay and one-off income that arrived: pay that never came and
//             income entered ahead and never confirmed are left out, as
//             are corrections, refunds and money taken out of savings
//   spent     spending, bills paid (ticked or by autopay) and card
//             purchases, less refunds. Not a bill left unpaid (it stays
//             owed, D8), not a move into savings, not an older card
//             balance paid (D15), not a correction
//   olderCard an older card balance paid, or set (creditCard.ts): money
//             gone (it lowers the result) that is not spending
//   result    received − spent − olderCard
//
// Sums are added in whole minor units, each entry rounded first (MR-37):
// the figures are the sum of the rows as shown.
import {
  isCorrection,
  isFromSavings,
  isRefund,
  isSavingsMove,
  summarizeMonth,
} from "./monthSummary";
import { isOlderCardBalance } from "./creditCard";
import { isHeldDue, isInQuestion } from "./balanceMoment";
import { firstRolloverMonth } from "./savingsPlan";
import { isAutoPaid, isExpectedIncome, isOccurrence } from "./recurring";
import { moneyDigits, roundMoney } from "../utils/money";

/** An amount in whole minor units (cents, yen, fils), rounded once. */
export const unitsOf = (amount: number) =>
  Math.round(roundMoney(Number(amount) || 0) * 10 ** moneyDigits());
/** Whole minor units back to the amount the app stores. Never -0. */
export const fromUnits = (units: number) => units / 10 ** moneyDigits() + 0;
const sumUnits = (items: any[]) => items.reduce((total, tx) => total + unitsOf(tx.amount), 0);

const startOfDay = (time: number) => {
  const day = new Date(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
};
const monthStart = (year: number, monthIndex: number) => new Date(year, monthIndex, 1).getTime();

/** A saved entry the person made: not a repeating item worked out, not a card setting. */
const isEntered = (tx: any) =>
  !isOccurrence(tx) &&
  (tx?.type === "income" || tx?.type === "expense" || (tx?.type === "card" && tx?.cardAction !== "due"));

/**
 * The first day the budget was used: the earliest moment anything was
 * entered or a repeating item set up (when its setting-up time is known).
 * Repeating occurrences dated before it are history (README §3 rulings):
 * the opening balance already holds them. null when nothing says.
 */
export const firstDayOfUse = (transactions: any[], recurringTransactions: any[]): number | null => {
  let first = Infinity;
  for (const tx of transactions) {
    if (!isEntered(tx)) continue;
    const made = Number(tx.createdAt) || Number(tx.date);
    if (made > 0) first = Math.min(first, made, Number(tx.date) || Infinity);
  }
  for (const template of recurringTransactions) {
    const made = Number(template?.createdAt);
    if (made > 0) first = Math.min(first, made);
  }
  return Number.isFinite(first) ? startOfDay(first) : null;
};

/** An occurrence dated before the budget's first day of use: history, not a record. */
const isHistory = (tx: any, firstUse: number | null) =>
  isOccurrence(tx) && firstUse !== null && Number(tx.date) < firstUse && !isLegacyDay(Number(tx.date));

/** A day of a legacy month (README §10.3): the first-day-of-use ruling does not apply. */
const isLegacyDay = (time: number) => {
  const first = firstRolloverMonth();
  if (first === null) return false;
  const date = new Date(time);
  return first === Infinity || date.getFullYear() * 12 + date.getMonth() < first;
};

/**
 * Whether a month is counted (README §3): it has an entry the person made
 * or confirmed, or its only rows are automatic (direct deposit, autopay)
 * and a balance given after it ended reconciled them (D14). A month
 * nothing was entered in (before the budget existed, or while it was put
 * away) is not: Year, the export and search leave it out (D12).
 */
export const monthIsTracked = (
  transactions: any[],
  recurringTransactions: any[],
  year: number,
  monthIndex: number
): boolean => {
  const from = monthStart(year, monthIndex);
  const until = monthStart(year, monthIndex + 1);
  const inMonth = (tx: any) => Number(tx?.date) >= from && Number(tx?.date) < until;
  if (transactions.some((tx) => isEntered(tx) && inMonth(tx))) return true;
  // Automatic only: counted once a later balance has been given.
  const lastBalance = Math.max(
    0,
    ...transactions.filter(isCorrection).map((tx) => Number(tx.createdAt) || Number(tx.date) || 0)
  );
  if (lastBalance < until) return false;
  const firstUse = firstDayOfUse(transactions, recurringTransactions);
  const { income, expenses } = summarizeMonth(transactions, recurringTransactions, year, monthIndex, {
    carriedDue: false,
  });
  return [...income, ...expenses].some(
    (tx) => isOccurrence(tx) && tx.autoPay && !isHistory(tx, firstUse) && (tx.type === "income" || isAutoPaid(tx, until - 1))
  );
};

export type MonthMoney = {
  /** Income received (see the top of this file). */
  received: number;
  /** Money spent, less refunds. */
  spent: number;
  /** Older card balance paid or set (D15): not spending, but money gone. */
  olderCard: number;
  /** received − spent − olderCard: README §3 result(m). */
  result: number;
  /** The rows behind `spent` (refunds included, as negative spending). */
  spentRows: any[];
  /** The rows behind `received`. */
  receivedRows: any[];
};

/**
 * A month's money as it stood at the end of the day `at` is in (the
 * month's last moment for one that has ended). Only rows whose day has
 * come count: spending entered for a later day is still to pay, pay dated
 * later is still to come.
 */
export const monthMoney = (
  transactions: any[],
  recurringTransactions: any[],
  year: number,
  monthIndex: number,
  at: Date
): MonthMoney => {
  const { income, expenses } = summarizeMonth(transactions, recurringTransactions, year, monthIndex, {
    carriedDue: false,
  });
  const firstUse = firstDayOfUse(transactions, recurringTransactions);
  const end = startOfDay(new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1).getTime());
  const counts = (tx: any) => Number(tx.date) < end && !isHistory(tx, firstUse) && !isCorrection(tx);
  const receivedRows = income.filter(
    // Pay in question (README D19) has not been shown to have arrived.
    (tx) => counts(tx) && !isRefund(tx) && !isFromSavings(tx) && !isExpectedIncome(tx, at) && !isInQuestion(tx)
  );
  const refunds = income.filter((tx) => counts(tx) && isRefund(tx));
  // Paid: entered, or taken by autopay. A bill nobody paid stays owed (D8),
  // and so does spending held as still due until its D19 question is
  // answered (README D19 point 4, balanceMoment.isHeldDue).
  const paid = expenses.filter(
    (tx) => counts(tx) && !isSavingsMove(tx) && !isHeldDue(tx, at.getTime()) && (!isOccurrence(tx) || isAutoPaid(tx, at.getTime()))
  );
  const older = paid.filter(isOlderCardBalance);
  const spending = paid.filter((tx) => !isOlderCardBalance(tx));
  const received = sumUnits(receivedRows);
  const spent = sumUnits(spending) - sumUnits(refunds);
  const olderCard = sumUnits(older);
  return {
    received: fromUnits(received),
    spent: fromUnits(spent),
    olderCard: fromUnits(olderCard),
    result: fromUnits(received - spent - olderCard),
    spentRows: [...spending, ...refunds],
    receivedRows,
  };
};

/** The last moment of a month. */
export const monthEndOf = (year: number, monthIndex: number) => new Date(monthStart(year, monthIndex + 1) - 1);

/**
 * A finished month's result (README §3 result(m), D12): income received
 * less what was spent and paid in it. Pay that never came is not income;
 * a bill left unpaid is not an expense of the month (it stays owed);
 * moves into and out of savings and corrections are not part of it.
 */
export const pastMonthResult = (
  transactions: any[],
  recurringTransactions: any[],
  year: number,
  monthIndex: number
): number => monthMoney(transactions, recurringTransactions, year, monthIndex, monthEndOf(year, monthIndex)).result;
