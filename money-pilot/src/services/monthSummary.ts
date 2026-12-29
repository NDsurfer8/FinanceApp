// The one place a month's money is added up. Screens and notifications both
// use this, so they can never disagree. No React here: it must be usable
// from background services.
import { countedEntries } from "./duplicates";
import {
  dayKeyOf,
  enteredAhead,
  isAutoPaid,
  isExpectedIncome,
  isOverdueIncome,
  incomeConfirmedFrom,
  isOccurrence,
  occurrencesForMonth,
  oneTickPerOccurrence,
  paidForOf,
  withPlannedGap,
  withSettledLower,
  withStandingYes,
} from "./recurring";
import { countedBalances, heldDueEntries, legacyRestsOwed, isHeldDue, isInQuestion, isWithdrawnAhead, lateTicksOnDueDays, sameDayBalancesOf, sameDayReading, withDerivedBalances, withdrawnAheadTicks, withoutReplacedSameDayTicks } from "./balanceMoment";
import { cardOwed, isOlderCardBalance, olderCardEntries } from "./creditCard";
import { expectedIncomeOn, firstRolloverMonth, goalIn, monthIndexOf } from "./savingsPlan";
// Used only inside functions (savings.ts imports this module too).
import { carryFromHistory } from "./savings";
import type { GoalSource } from "./savingsPlan";
import { moneyDigits, roundMoney } from "../utils/money";
import { onTheirDays } from "../utils/dateUtils";
import { anchoredSavingsSets } from "../utils/savingsSetAnchor";
// Plan's "Still to pay" and the saving screen's limit (MR-61, MR-63). A
// cycle used only inside functions, as with savings.ts.
export { planStillToPay, leftBeforeSaving } from "./planFigures";

/** Rounds a money amount to whole cents. */
// Rounded to the currency's smallest unit, the way money is written (see
// utils/money.roundMoney): cents for most, whole yen, thousandths of a
// dinar. The name is kept from when every currency used cents.
/**
 * The monthly saving a month keeps back: none without income, and never
 * more than the month's income (no more can be put aside than came in, so
 * a saving set too high reads as "everything is being saved", not as
 * money spent out of savings).
 */
export const keptBack = (goal: number, totalIncome: number) =>
  goal > 0 && totalIncome > 0 ? roundMoney(Math.min(goal, totalIncome)) : 0;

export const toCents = (value: number) => roundMoney(value);

// Newest day first; entries of the same day in the order they were made.
const byNewest = (a: any, b: any) =>
  (b.date || 0) - (a.date || 0) || (b.createdAt || 0) - (a.createdAt || 0);

/**
 * A tick saved in another month than the occurrence it was ticked for (last
 * month's rent answered "paid" on Update balance today, MR-24) pays that
 * occurrence: its due day is kept as `scheduledFor`. Read as naming it
 * (`paidFor`), for matching occurrences only; the entry itself is unchanged.
 */
const namingItsDue = (tx: any) => {
  const due = Number(tx?.scheduledFor);
  if (!tx?.recurringTransactionId || !(due > 0) || paidForOf(tx)) return tx;
  const dueDate = new Date(due);
  const date = new Date(Number(tx.date));
  if (dueDate.getFullYear() === date.getFullYear() && dueDate.getMonth() === date.getMonth()) return tx;
  return { ...tx, paidFor: dayKeyOf(due) };
};

/** An unpaid bill of an ended month, carried into a later one as still owed (D8). */
export const isCarriedDue = (tx: any) => tx?.carriedDue === true;

/**
 * Spending entered already for a day in a later month, listed in this
 * month as still to pay (README §3 Due: "spending entered for a later
 * day"). Like a carried bill it is not this month's spending; it is its
 * own month's, on its day.
 */
export const isAheadDue = (tx: any) => tx?.aheadDue === true;

/** Everyday spending entered by hand (not a bill or pay, not a balance, a savings move or a card setting). */
const isEverydaySpend = (tx: any) =>
  tx?.type === "expense" &&
  !tx.recurringTransactionId &&
  !isOccurrence(tx) &&
  !isCorrection(tx) &&
  !isSavingsMove(tx) &&
  !isOlderCardBalance(tx) &&
  !isCarriedDue(tx);

/**
 * The budget's first day of use (start of that day): the earliest moment
 * anything was entered. Occurrences dated before it, of an item set up
 * after them, are history (README §3 rulings): the opening balance holds
 * them. Null when nothing was entered yet.
 */
const firstUseCache = new WeakMap<any[], WeakMap<any[], number | null>>();
const firstUseOf = (transactions: any[], recurringTransactions: any[]): number | null => {
  const byTemplates = firstUseCache.get(transactions);
  if (byTemplates?.has(recurringTransactions)) return byTemplates.get(recurringTransactions)!;
  // From what was entered (the balance given at setup, the first entry):
  // repeating items alone do not say the budget was in use, since one set
  // up today may belong to a budget kept long before (MR-50).
  let first = Infinity;
  for (const tx of transactions) {
    if (!tx || isOccurrence(tx) || tx.type === "card") continue;
    const made = Number(tx.createdAt) || Number(tx.date);
    if (made > 0) first = Math.min(first, made, Number(tx.date) || Infinity);
  }
  const value = Number.isFinite(first) ? startOfDay(new Date(first)) : null;
  const map = byTemplates ?? new WeakMap<any[], number | null>();
  map.set(recurringTransactions, value);
  if (!byTemplates) firstUseCache.set(transactions, map);
  return value;
};

/** How many ended months hand on their unpaid bills (a safety limit). */
const DUE_MONTHS = 12;
const dueCache = new WeakMap<any[], Map<string, { length: number; templates: any[]; rows: any[] }>>();

/**
 * Bills of months that have ended, not paid by anyone (not ticked, not on
 * autopay): still owed in the month numbered year * 12 + monthIndex (README
 * D8). They are not an expense of their own month (savings.carryOf leaves
 * them out of its result); here they are Due, as an overdue bill is, and
 * Update balance asks about them (correction.overdueOf). Dated their own
 * day. Only months that follow the D3 rule hand them on (legacy months
 * counted them as spent, §10), from the item's setting up on (earlier days
 * are history), and none on autopay (the bank paid those).
 */
const dueFromEarlier = (
  transactions: any[],
  recurringTransactions: any[],
  year: number,
  monthIndex: number,
  now?: Date
): any[] => {
  const target = year * 12 + monthIndex;
  const firstD3 = firstRolloverMonth();
  if (firstD3 === Infinity || recurringTransactions.length === 0) return [];
  const last = Math.min(target, now ? monthIndexOf(now) : target) - 1;
  const first = Math.max(target - DUE_MONTHS, firstD3 ?? -Infinity);
  // README §8.5 P-12: the unpaid rest of a part-paid bill on a version-1
  // balance's day in a legacy month is owed on until it is paid.
  const legacyRows = legacyRestsOwed(transactions, recurringTransactions)
    .filter((item) => item.owed > 0 && item.month <= last)
    .map((item) => ({ ...item.row, carriedDue: true, legacyRest: true }));
  if (last < first) return legacyRows;
  const key = `${target}|${first}|${last}`;
  const cached = dueCache.get(transactions)?.get(key);
  if (cached && cached.length === transactions.length && cached.templates === recurringTransactions) {
    return cached.rows;
  }
  const from = new Date(Math.floor(first / 12), first % 12, 1).getTime();
  // Payments name the occurrence they pay, whenever they were made. A
  // balance's "already in it" tick counts only while a balance of its day
  // still holds that answer (a balance deleted takes its answers with it,
  // README D19 point 3), as the month itself reads it (countedBalances).
  const payments = withoutReplacedSameDayTicks(transactions)
    .filter(
      (tx) =>
        tx?.recurringTransactionId &&
        Number(new Date(tx.date)) >= new Date(Math.floor(first / 12), (first % 12) - 1, 1).getTime()
    )
    .map(namingItsDue);
  // Only bills from the budget's first day of use on: earlier ones are
  // history, held by the opening balance (README §3 rulings).
  let firstUse = Infinity;
  for (const tx of transactions) {
    if (isOccurrence(tx)) continue;
    firstUse = Math.min(firstUse, Number(tx?.createdAt) || Number(tx?.date) || Infinity, Number(tx?.date) || Infinity);
  }
  const useFrom = Number.isFinite(firstUse) ? startOfDay(new Date(firstUse)) : Infinity;
  const rows: any[] = [...legacyRows];
  // README D19 point 4: an autopay due on a balance's day and left without
  // an answer is still due (not paid until answered or ticked): owed on
  // after its month ends too, like any unpaid bill.
  const sameDay = sameDayBalancesOf(transactions);
  // Every month from the first day of use on: a month nothing was entered
  // in still leaves its unpaid bills owed (README D8).
  for (let value = first; value <= last; value++) {
    const y = Math.floor(value / 12);
    const m = value % 12;
    for (const raw of occurrencesForMonth(recurringTransactions, payments, y, m)) {
      const tx = sameDay.size ? sameDayReading(raw, sameDay) : raw;
      const autoStillDue = tx.autoPay && tx.sameDayPaid === null;
      // README D19 point 2: a bill answered "Yes, already in this balance"
      // was paid on its day, inside the balance, with its amount even when
      // no tick exists (the screen's tick deleted, or the answer given
      // later, point 4): not owed on after its month (as its own month
      // reads it, sameDayReading).
      const paidByAnswer = tx.sameDayPaid !== undefined && tx.sameDayPaid !== null;
      if (tx.type !== "expense" || paidByAnswer || (tx.autoPay && !autoStillDue) || Number(tx.date) < from || Number(tx.date) < useFrom) continue;
      const setUp = Number(tx.setUpAt);
      if (setUp > 0 && Number(tx.date) < startOfDay(new Date(setUp))) continue;
      rows.push({ ...tx, carriedDue: true });
    }
  }
  const byKey = dueCache.get(transactions) ?? new Map();
  byKey.set(key, { length: transactions.length, templates: recurringTransactions, rows });
  dueCache.set(transactions, byKey);
  return rows;
};

/**
 * One month's income and expenses: what was entered, plus the repeating
 * bills and income that apply to that month.
 */
export const summarizeMonth = (
  entries: any[],
  recurringTransactions: any[],
  year: number,
  monthIndex: number,
  options: {
    /**
     * When it is read: only months ended by then hand on their unpaid
     * bills (D8). Without it, every month before this one does.
     */
    now?: Date;
    /** False leaves out earlier months' unpaid bills (see dueFromEarlier). */
    carriedDue?: boolean;
    /**
     * When overdue income is judged (round 4 decision 2); `now` when it is
     * given. Update balance's preview reads the month without `now` but
     * must leave overdue income out exactly as the card does.
     */
    overdueAt?: Date;
    /**
     * When one-off income is judged overdue, if not as `overdueAt`. The
     * graph (monthOnDays) assumes repeating pay arrives on its day but never
     * one-off income: that counts only once it is received (the user's
     * decision of 2026-12-26), so it is judged as of the day read.
     */
    overdueOneOffAt?: Date;
  } = {}
) => {
  // Each entry on the local day it was made for, in any time zone
  // (README §2.2, MR-59); a late tick a balance holds, on its due day (D7).
  const transactions = lateTicksOnDueDays(countedEntries(onTheirDays(entries)));
  // README §8.5 P-13: a skip never erases a standing "Yes, already in this
  // balance" (only the explicit reversal does).
  recurringTransactions = withStandingYes(recurringTransactions, transactions);
  // The month and the months either side of it: a payment names the
  // occurrence it pays (`paidFor`), which may be in a neighbouring month
  // (December's rent paid on Jan 3, January's paid on Dec 28: MR-07, MR-30).
  // Each entry still counts on its own day, in its own month.
  const from = new Date(year, monthIndex - 1, 1).getTime();
  const until = new Date(year, monthIndex + 2, 1).getTime();
  const monthStart = new Date(year, monthIndex, 1).getTime();
  const monthEnd = new Date(year, monthIndex + 1, 1).getTime();
  // As the entries count (README D7, D11): only the newest balance of each
  // month, absorbing what it was told it holds; and partners' ticks of one
  // occurrence once.
  const counted = withPlannedGap(
    withSettledLower(
      oneTickPerOccurrence(
        countedBalances(
          transactions.filter((tx) => {
            const date = Number(new Date(tx.date));
            return date >= from && date < until;
          })
        ),
        recurringTransactions
      ),
      recurringTransactions
    ),
    recurringTransactions,
    // Grouped as occurrencesForMonth below sees each payment (it11 review, defect 3).
    namingItsDue
  );
  // Setup's ticks of what was due before the first day of use settle those
  // occurrences, but are history (README §3 rulings): not rows of the month.
  // Refunds and money taken out of savings dated a later day count nowhere
  // until their day (README §2.3): read as of `now`, they wait.
  const tomorrow = options.now
    ? new Date(options.now.getFullYear(), options.now.getMonth(), options.now.getDate() + 1).getTime()
    : Infinity;
  const waitsForItsDay = (tx: any) =>
    tx.type === "income" && (isRefund(tx) || isFromSavings(tx)) && !isCorrection(tx) && Number(tx.date) >= tomorrow;
  const entered = counted.filter((tx) => {
    const date = Number(new Date(tx.date));
    return date >= monthStart && date < monthEnd && tx.history !== true && !waitsForItsDay(tx);
  });
  // Pay and bills dated before the first day of use, of items set up
  // after them, are history (README §3 rulings): not expected, not due.
  const firstUse = firstUseOf(entries, recurringTransactions);
  const firstD3 = firstRolloverMonth();
  const legacyMonth = firstD3 === Infinity || (firstD3 !== null && year * 12 + monthIndex < firstD3);
  const sameDay = sameDayBalancesOf(transactions);
  let repeating = occurrencesForMonth(
    recurringTransactions,
    counted.map(namingItsDue),
    year,
    monthIndex
  ).filter((row: any) => {
    if (firstUse === null || !isOccurrence(row) || !(Number(row.date) < firstUse)) return true;
    // A legacy month keeps the released app's reading (README §10.3: the
    // first-day-of-use ruling does not apply to legacy months).
    if (legacyMonth) return true;
    const template = recurringTransactions.find((item) => item?.id === row.recurringTransactionId);
    return !(Number(template?.createdAt) > Number(row.date));
  }).map((row: any) => sameDayReading(row, sameDay)); // D19: as answered on a balance of its day
  // README §8.5 P-10: a direct deposit whose early tick the newest balance
  // held was deleted is in question from its day: not received, not still
  // to come, nothing in the bank (that balance's correction holds it, D22).
  // Kept apart, so Plan can still show it to tick or skip.
  // In the month's income as a row of nothing: it moves no money and is in
  // no total, but its amount (`questionAmount`) counts for the month's
  // saving and its share is held, as for pay in question (D19 point 4).
  const withdrawn = withdrawnAheadTicks(transactions);
  const questionAhead = withdrawn.size ? repeating.filter((row: any) => isWithdrawnAhead(row, withdrawn, options.now)) : [];
  if (questionAhead.length)
    repeating = repeating.map((row: any) =>
      questionAhead.includes(row)
        ? { ...row, amount: 0, questionAmount: row.amount, questionAhead: true, inQuestion: true, awaitsConfirming: false }
        : row
    );
  // Card debt the app learns of from a payment above what it knew was owed,
  // or a "set" above it (D15): money gone, not spending (see creditCard).
  // A card payment dated a later day moves no money until its day (README
  // §2.3: only later-dated spending is counted ahead, in Due).
  const olderCard = olderCardEntries(transactions, recurringTransactions, year, monthIndex).filter(
    (tx: any) => !(Number(tx.date) >= tomorrow)
  );

  // Bills of ended months still unpaid: owed now, not spent then (D8).
  const earlierDue =
    options.carriedDue === false
      ? []
      : dueFromEarlier(transactions, recurringTransactions, year, monthIndex, options.now);

  // Spending entered ahead for a balance's day of an ended month and still
  // without an answer: held as still due, owed on like an unpaid bill
  // (README D19 point 4, D8). Its own month's result leaves it out
  // (savings.carryOf).
  const heldBefore =
    options.carriedDue === false
      ? []
      : heldDueEntries(transactions)
          .filter((tx) => {
            const date = Number(tx.date);
            const limit = options.now ? Math.min(monthStart, new Date(options.now.getFullYear(), options.now.getMonth(), 1).getTime()) : monthStart;
            return date < limit;
          })
          .map((tx) => ({ ...tx, carriedDue: true }));

  // Spending entered already for a day in a later month: still to pay now
  // (README §3 Due), only in the month being lived (`now` in it).
  const nowMs = options.now ? options.now.getTime() : NaN;
  // So is a payment entered already for a later month that names an
  // occurrence of this month or before (the rest of a bill paid ahead): it
  // already lowers that occurrence's rest (occurrencesForMonth), and its
  // money moves only on its own day (README §3 rulings: "a payment of the
  // rest moves money on its own date"), so until then it is still to pay.
  const namesEarlier = (tx: any) => {
    if (tx?.type !== "expense" || !tx.recurringTransactionId || isOccurrence(tx) || isCorrection(tx)) return false;
    const named = paidForOf(tx);
    return !!named && new Date(Number(named.slice(0, 4)), Number(named.slice(5, 7)) - 1, Number(named.slice(8, 10))).getTime() < monthEnd;
  };
  const aheadDue =
    options.carriedDue === false || !(nowMs >= monthStart && nowMs < monthEnd)
      ? []
      : transactions
          .filter((tx) => (isEverydaySpend(tx) || namesEarlier(tx)) && Number(tx.date) >= monthEnd && Number(tx.createdAt) <= nowMs)
          .map((tx) => ({ ...tx, carriedDue: true, aheadDue: true }));

  // D22: each balance kept with its typed figure, its correction worked out now.
  const all = [...withDerivedBalances(entered, repeating, transactions), ...repeating, ...olderCard, ...earlierDue, ...heldBefore, ...aheadDue];
  const income = all.filter((tx) => tx.type === "income").sort(byNewest);
  const expenses = all.filter((tx) => tx.type === "expense").sort(byNewest);
  // Each row is added in whole minor units, rounded first, so a total is
  // the sum of the rows as shown (README §2.1, MR-37).
  const unit = 10 ** moneyDigits();
  const sum = (items: any[]) =>
    items.reduce((total, tx) => total + Math.round(roundMoney(Number(tx.amount) || 0) * unit), 0) / unit;

  // Corrections ("I really have this much left") are kept as entries, so
  // the totals above include them and what is left comes out right. They
  // are not money earned or money spent, though, so they are also given
  // on their own for anything that reports income or spending.
  // A balance that matched the entries is kept as a correction of nothing
  // (see correction.ts, pin): not listed.
  const adjustments = all
    .filter((tx) => isCorrection(tx) && Number(tx.amount) !== 0)
    .sort(byNewest);
  const adjustment = toCents(correctionOf(income, expenses));

  // Whether the budget was already being kept before this month began:
  // something entered for an earlier month, or a repeating item set up
  // before it. Decides where the month's day-to-day count starts.
  const usedBefore =
    transactions.some((tx) => Number(tx.date) < monthStart) ||
    recurringTransactions.some(
      (item) => Number(item.createdAt) > 0 && Number(item.createdAt) < monthStart
    );

  // Round 4 decision 2 (the user's, 2026-12-24): income of this month due
  // before today and not received (not in question) is overdue. It stays a
  // row (Plan lists it to tick or skip), but it is in no total: not in L,
  // not in the month's saving, not still to come. Read as of `now` only, in
  // the month being lived; an ended month follows D12.
  const nowDate = options.overdueAt ?? options.now;
  const oneOffDate = options.overdueOneOffAt ?? nowDate;
  const isOverdue = (tx: any) => {
    const at = tx?.recurringTransactionId || isOccurrence(tx) ? nowDate : oneOffDate;
    return !!at && isOverdueIncome(tx, at);
  };
  const overdue = income.filter(isOverdue);
  const counting = overdue.length ? income.filter((tx) => !overdue.includes(tx)) : income;

  // Totals are rounded to cents so that adding decimals never leaves a
  // sliver such as -0.00000000001 that would read as "over".
  return {
    income,
    expenses,
    /** Round 4 decision 2: overdue income rows (listed, in no total). */
    overdue,
    /** Their total: "Pay not received yet". */
    overdueIncome: toCents(sum(overdue)),
    /** P-10: direct deposits in question (README §8.5), in no total. */
    questionAhead,
    usedBefore,
    totalIncome: toCents(sum(counting)),
    totalExpenses: toCents(sum(expenses)),
    /** The month's corrections, newest first (normally none or one). */
    adjustments,
    /** Their net effect on what is left: more (+) or less (−). */
    adjustment,
    /** Income without corrections, and without refunds (they give money
     * back that was spent; they are not money earned). */
    earned: toCents(
      sum(counting.filter((tx) => !isCorrection(tx) && !isRefund(tx) && !isFromSavings(tx) && !isInQuestion(tx)))
    ),
    /** Expenses without corrections, less refunds: what was really spent.
     * Money moved into savings is not spent, nor is an older card balance
     * paid (D15). */
    spent: toCents(
      sum(
        expenses.filter(
          (tx) => !isCorrection(tx) && !isSavingsMove(tx) && !isOlderCardBalance(tx) && !isCarriedDue(tx)
        )
      ) -
        sum(income.filter((tx) => isRefund(tx) && !isCorrection(tx)))
    ),
    /** Refunds: money back for something bought (see isRefund). */
    refunds: toCents(sum(income.filter((tx) => isRefund(tx) && !isCorrection(tx)))),
    /**
     * The income the monthly saving can be kept back from (see keptBack):
     * pay and one-off income only (README §3, SaveM). Not money taken out
     * of the savings jar (taken out to be spent, not to be saved again),
     * refunds (spending given back) or balances given (D9).
     */
    savingBase: toCents(
      sum(counting.filter((tx) => !isFromSavings(tx) && !isRefund(tx) && !isCorrection(tx)).map(withShareAmount))
    ),
  };
};

const sumOfNumbers = (values: number[]) => values.reduce((total, value) => total + value, 0);

const sumOf = (items: any[]) =>
  items.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/**
 * A refund: money back for something bought, saved as income marked
 * `refund` (to the card it was bought on, or to the bank). It adds to what
 * is left like any income, but in what was earned and spent it counts as
 * spending reversed, never as money earned.
 */
export const isRefund = (tx: any) => tx?.type === "income" && tx?.refund === true;

/** A correction entry: not income earned, not money spent. */
export const isCorrection = (tx: any) => !!tx?.isAdjustment;

/** A direct deposit in question under P-10 (README §8.5): a row of nothing whose amount counts for the saving only. */
export const isQuestionAhead = (tx: any) => tx?.questionAhead === true;
/** The row as the month's saving counts it (P-10: its own amount). */
const withShareAmount = (tx: any) => (isQuestionAhead(tx) ? { ...tx, amount: tx.questionAmount } : tx);

/**
 * Money moved into the savings jar (out of what can be spent, like
 * spending), and money taken back out of it (into what can be spent, like
 * income that came in that day). Neither is money earned or spent: see
 * services/savings.
 */
export const isSavingsMove = (tx: any) => tx?.type === "expense" && tx?.toSavings === true;
export const isFromSavings = (tx: any) => tx?.type === "income" && tx?.fromSavings === true;

/**
 * Money in the savings jar that is still in the bank: what was moved in,
 * less what was taken back out, up to `now`, in every month. The jar is a
 * label, not an account, so this money never left the bank; but each move
 * was counted as leaving what can be spent. A bank balance is compared
 * with the app's figures only once this is added back (see correction.ts),
 * or the jar's money would come back as money to spend.
 */
export const jarHeld = (transactions: any[], now: Date) => {
  // To the end of today, as the month counts its entries (MR-51): a move
  // stamped minutes ahead (a partner's fast clock) is in the jar already.
  const until = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  let held = 0;
  // "Set savings" entries as they count now (README D18 with D22).
  for (const tx of anchoredSavingsSets(transactions)) {
    if (!(Number(tx?.date) < until)) continue;
    if (isSavingsMove(tx)) held += Number(tx.amount) || 0;
    else if (isFromSavings(tx)) held -= Number(tx.amount) || 0;
  }
  return toCents(held);
};

/** The part of jarHeld from months before `monthStart` (ms). */
export const jarHeldBefore = (transactions: any[], monthStart: number) => {
  let held = 0;
  for (const tx of anchoredSavingsSets(transactions)) {
    if (!(Number(tx?.date) < monthStart)) continue;
    if (isSavingsMove(tx)) held += Number(tx.amount) || 0;
    else if (isFromSavings(tx)) held -= Number(tx.amount) || 0;
  }
  return toCents(held);
};

/**
 * The jar money from earlier months a balance was checked against, kept
 * with the balance as the leftover from earlier months is (see carriedOf):
 * a move from an earlier month changed afterwards moves both that month's
 * leftover and the jar, and with both kept as they were, the balance still
 * says what it said. `live` is taken while no balance has kept one.
 */
export const heldPastOf = (income: any[], expenses: any[], live: number) => {
  const pinned = [...income, ...expenses]
    .filter((tx) => isCorrection(tx) && Number.isFinite(Number(tx.heldPastAt)) && tx.heldPastAt !== null && tx.heldPastAt !== undefined)
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))[0];
  return toCents(pinned ? Number(pinned.heldPastAt) : live);
};

/**
 * The jar money in the bank, as a balance given this month sees it: the
 * earlier months' part as kept with that balance, this month's moves live.
 */
export const jarHeldNow = (transactions: any[], income: any[], expenses: any[], now: Date, carried?: Carried) => {
  // With the split known, earlier months' moves changed since the balance
  // are put back into what earlier months left (carriedOf): the jar is
  // read as it is now.
  if (isCarry(carried)) return jarHeld(transactions, now);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const past = jarHeldBefore(transactions, monthStart);
  return toCents(heldPastOf(income, expenses, past) + jarHeld(transactions, now) - past);
};

/**
 * A balance given, as the steps it was made in, each with when it was
 * given (`at`) and what it changed (more +, less −). There is one balance
 * entry a month: a new one replaces the last, and keeps the earlier steps
 * (`balanceSteps`, "at:change;at:change"), so each stays on its own day and
 * only what is new falls on the day of the latest. The last step is the
 * entry's own: its whole amount less the earlier ones.
 */
export const balanceStepsOf = (tx: any): { at: number; change: number; anchor?: number }[] => {
  const total = (tx?.type === "income" ? 1 : -1) * (Number(tx?.amount) || 0);
  // README §11: a step is "at:change:anchor"; the anchor (the typed figure
  // of the balance given then) is kept when there is one, so writing the
  // steps again (a newer balance of the month, writeBalanceSteps) never
  // drops it (big-runs BR-2).
  const anchorOf = (value: unknown) =>
    value !== undefined && value !== null && value !== "" && Number.isFinite(Number(value)) ? { anchor: Number(value) } : {};
  const earlier = String(tx?.balanceSteps || "")
    .split(";")
    .map((part) => part.split(":"))
    .map(([at, change, anchor]) => ({ at: Number(at), change: Number(change), ...anchorOf(anchor) }))
    .filter((step) => step.at > 0 && Number.isFinite(step.change));
  const own = toCents(total - earlier.reduce((sum, step) => sum + step.change, 0));
  return [...earlier, { at: Number(tx?.createdAt) || Number(tx?.date) || 0, change: own, ...anchorOf(tx?.balanceAnchor) }];
};

/** Writes steps for `balanceSteps` (see balanceStepsOf), oldest first. */
export const writeBalanceSteps = (steps: { at: number; change: number; anchor?: number }[]) => {
  // A step that changed less than one minor unit changed nothing.
  const kept = steps.filter((step) => step.at > 0 && toCents(step.change) !== 0);
  // Each day keeps its own step, so past days never move (MR-48). Only
  // balances given on the same day are merged, the oldest first, and only
  // when a month has more steps than days: one a day always fits.
  while (kept.length > MAX_BALANCE_STEPS) {
    const index = kept.findIndex(
      (step, k) => k + 1 < kept.length && startOfDay(new Date(step.at)) === startOfDay(new Date(kept[k + 1].at))
    );
    if (index < 0) break;
    const [a, b] = kept.splice(index, 2);
    // The merged step is the later balance of that day: its anchor.
    kept.splice(index, 0, { at: b.at, change: toCents(a.change + b.change), ...(b.anchor !== undefined ? { anchor: b.anchor } : {}) });
  }
  return kept
    .map((step) => `${step.at}:${toCents(step.change)}${step.anchor !== undefined && Number.isFinite(step.anchor) ? `:${toCents(step.anchor)}` : ""}`)
    .join(";");
};

/** Steps kept in one balance entry: one for every day of the longest month. */
const MAX_BALANCE_STEPS = 31;

/** The net effect of the corrections among these entries. */
export const correctionOf = (income: any[], expenses: any[]) =>
  toCents(
    sumOf(income.filter(isCorrection)) - sumOf(expenses.filter(isCorrection))
  );

/**
 * When an entry reached the budget: made on another phone and synced later
 * (a partner's entry, one sent from the outbox), it was not inside a balance
 * given in between (README D7), so its arrival (`savedAt`, server time)
 * counts. A minute's grace for clocks.
 */
export const arrivedAt = (tx: any) => {
  const made = Number(tx?.createdAt) || Number(tx?.date) || 0;
  const saved = Number(tx?.savedAt) || 0;
  return saved > made + 60_000 ? saved : made;
};

/**
 * Everyday spending that counts against today's amount.
 *
 * A balance given today is measured after what had been entered by then,
 * so that spending is already inside it (see `rolling`, `early`): only what
 * is entered after the balance is held against what is left of today.
 */
export const spentTodayOf = (income: any[], expenses: any[], now: Date) => {
  const today = startOfDay(now);
  const isToday = (tx: any) => startOfDay(new Date(tx.date)) === today;
  const madeAt = arrivedAt;
  // A balance that changed nothing today (one that matched) is as if it
  // had not been given.
  const since = Math.max(
    0,
    ...[...income, ...expenses]
      .filter(isCorrection)
      .flatMap(balanceStepsOf)
      .filter((step) => step.change !== 0 && startOfDay(new Date(step.at)) === today)
      .map((step) => step.at)
  );
  // Older card debt (a set above what the app knew, or an extra confirmed
  // as owed: D21) is not spending (README §3 ruling): it is less money on
  // its day, as a balance below the entries is (see adjustEachDay; CUST-1).
  const counts = (tx: any) =>
    !tx.recurringTransactionId &&
    !isCorrection(tx) &&
    !isOlderCardBalance(tx) &&
    isToday(tx) &&
    madeAt(tx) > since;
  // Money back today for something bought gives back today's spending
  // (never below nothing: a larger refund goes to the rest of the month).
  return Math.max(
    toCents(sumOf(expenses.filter(counts)) - sumOf(income.filter((tx) => isRefund(tx) && counts(tx)))),
    0
  );
};

/**
 * What the month's entries say the balance is: income that has arrived,
 * less everything entered as spent or paid, less bills on autopay whose day
 * has come (the bank has taken those), plus any correction. Money carried
 * in from earlier months is not known to the app, which is one reason the
 * real balance can differ and a correction is needed.
 */
export const balanceByEntries = (income: any[], expenses: any[], now: Date) => {
  const tomorrow = startOfDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  );
  const toCome = income.filter((tx) => isExpectedIncome(tx, now));
  const received = sumOf(
    income.filter((tx) => !toCome.includes(tx) && !isCorrection(tx))
  );
  // Only what has left the bank by today: something entered for a later
  // day (rent entered ahead for the 28th) is still in the balance.
  // Spending held as still due (README D19 point 4) has not left it either.
  const paid = sumOf(
    expenses.filter(
      (tx) => !isOccurrence(tx) && !isCorrection(tx) && !isHeldDue(tx, now.getTime()) && tx.date < tomorrow
    )
  );
  const takenByBank = sumOf(
    expenses.filter((tx) => isAutoPaid(tx, now.getTime()))
  );
  return toCents(
    received - paid - takenByBank + correctionOf(income, expenses)
  );
};

/**
 * Money still to come out of the bank: bills not yet paid by anyone (not
 * ticked, not taken by autopay), and anything entered with a date still to
 * come (rent entered ahead for the 28th has not left the bank yet).
 */
export const billsStillDue = (expenses: any[], now: Date, before = Infinity) => {
  const tomorrow = startOfDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  );
  return toCents(
    sumOf(
      expenses.filter(
        (tx) =>
          tx.date < before &&
          (isOccurrence(tx)
            ? !isAutoPaid(tx, now.getTime())
            : !isCorrection(tx) && (tx.date >= tomorrow || isHeldDue(tx, now.getTime())))
      )
    )
  );
};

/**
 * What finished months hand on to a month, split the way README §3 and D3
 * keep it (see savings.carryOf, which works it out):
 *
 *   total       what they left, as carryInto gives it: rollover R plus
 *               the savings they kept (`saved`); never U
 *   saved       savings from finished months other than moves: each one's
 *               kept saving, the legacy months' savings (§10), and any
 *               negative savings a month ended with, moved into R
 *   movedBefore net moves into savings before the month (all of them)
 *   unconfirmed U: what automatic-only months no balance has confirmed yet
 *               left over (D14): in the bank, neither spendable nor savings
 *   bridge      LB of the first §10 proposal, retired by D20 (point 4):
 *               always 0 from savings.carryOf, since legacy savings are
 *               protected savings, never cash. Kept so callers still read
 *               the same shape
 *
 * So R = total − saved, and S = saved + movedBefore + this month's moves.
 * It also reads as `total` where a number is expected (older callers).
 */
export type Carry = {
  total: number;
  saved: number;
  movedBefore: number;
  unconfirmed: number;
  bridge: number;
  /** What reached the budget after this month's balance for earlier months,
   * not held by it (D7): on top of the balance's pin (see carriedOf). */
  afterPin?: number;
  /** How far what was owed on cards at the month's start has moved since
   * this month's balance pinned it (creditCard.cardPastShiftOf, D22): what
   * earlier months left, as the balance reads it, moves the other way. */
  cardShift?: number;
  valueOf(): number;
};

/** Money from earlier months as a caller has it: carryInto's total alone (older callers), or the split. */
export type Carried = number | Carry;

export const isCarry = (value: unknown): value is Carry =>
  typeof value === "object" && value !== null && "saved" in value && "total" in value;

export const makeCarry = (parts: Omit<Carry, "valueOf">): Carry => ({
  total: toCents(parts.total),
  saved: toCents(parts.saved),
  movedBefore: toCents(parts.movedBefore),
  unconfirmed: toCents(parts.unconfirmed),
  bridge: toCents(parts.bridge),
  ...(parts.afterPin ? { afterPin: toCents(parts.afterPin) } : {}),
  ...(parts.cardShift ? { cardShift: toCents(parts.cardShift) } : {}),
  valueOf: carryValue,
});

function carryValue(this: { total: number }) {
  return this.total;
}

/**
 * Money from earlier months as this month counts it (the total, R plus
 * savings kept). A balance given this month was worked out against the
 * figure of that moment (see correction.ts, carriedAt): later changes to
 * earlier months (last month's pay ticked late) do not change what was in
 * the bank then, so that figure is used, not today's.
 */
export const carriedOf = (income: any[], expenses: any[], carried: Carried) => {
  const pinned = pinnedBalanceOf(income, expenses);
  // Entries for earlier months that reached the budget after this
  // balance, not held by it (D7), come on top of what it pinned.
  const after = isCarry(carried) ? Number(carried.afterPin) || 0 : 0;
  // Moves into savings (and take-outs) of earlier months changed since the
  // balance pinned them: a move does not change the bank (README §2.3), so
  // what the move took out of earlier months' money comes back to it (and
  // the jar is read as it is now, jarHeldNow): savings and rollover move,
  // the bank does not (D22).
  const moved =
    pinned && isCarry(carried) && Number.isFinite(Number(pinned.heldPastAt)) && pinned.heldPastAt !== null
      ? Number(pinned.heldPastAt) - carried.movedBefore
      : 0;
  // Card entries of earlier months edited or deleted since the balance: no
  // bank effect, so what the card moved by comes off what earlier months
  // left as the balance reads it (README D22 point 3; big-runs BR-4).
  const card = pinned && isCarry(carried) ? Number(carried.cardShift) || 0 : 0;
  return toCents(pinned ? Number(pinned.carriedAt) + after + moved - card : Number(isCarry(carried) ? carried.total : carried) || 0);
};

/**
 * README D22: what earlier months left now, less what this month's balance
 * pinned (carriedOf). An entry of an earlier month added, edited or deleted
 * after the balance changes that month's result and so R; the balance's
 * correction takes the opposite amount, so B and L do not move. The pin
 * keeps B and L as they were; this is how far R as shown has moved from it.
 */
const pinShiftOf = (income: any[], expenses: any[], carried: Carried) =>
  pinnedBalanceOf(income, expenses) && isCarry(carried)
    ? // The pin holds U too (correction.inBankFromBefore).
      toCents(carried.total + carried.unconfirmed - carriedOf(income, expenses, carried))
    : 0;

/** The newest of a month's balances that pinned what earlier months left (correction.ts, carriedAt). */
const pinnedBalanceOf = (income: any[], expenses: any[]) =>
  [...income, ...expenses]
    .filter(
      (tx) =>
        isCorrection(tx) &&
        tx.carriedAt !== null &&
        tx.carriedAt !== undefined &&
        Number.isFinite(Number(tx.carriedAt))
    )
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))[0];

/** Net "Set savings to an amount" moves (D18) among a month's entries up to the end of the day `now` is in. */
const setMovesThrough = (income: any[], expenses: any[], now: Date) => {
  const until = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  return toCents(
    sumOf(expenses.filter((tx) => tx.savingsSet === true && isSavingsMove(tx) && Number(tx.date) < until)) -
      sumOf(income.filter((tx) => tx.savingsSet === true && isFromSavings(tx) && Number(tx.date) < until))
  );
};

/** Net moves into savings among a month's entries up to the end of the day `now` is in. */
const movesThrough = (income: any[], expenses: any[], now?: Date) => {
  const until = now
    ? startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
    : Infinity;
  return toCents(
    sumOf(expenses.filter((tx) => isSavingsMove(tx) && Number(tx.date) < until)) -
      sumOf(income.filter((tx) => isFromSavings(tx) && Number(tx.date) < until))
  );
};

/**
 * The parts of a month's money that come from earlier months (README §3):
 * R (`rollover`, inside L, below zero when Behind), S (`savings`, now),
 * U, LB (`bridge`), and `known`: what of it is cash in hand,
 * R + LB + min(S, 0), so that cash(t) = B − max(S, 0) − U + LB.
 *
 * Given carryInto's total alone (older callers), the rule the app had
 * before D3: a positive total is savings counted as cash, a negative one
 * is Behind.
 */
export const carryParts = (income: any[], expenses: any[], carried: Carried, now?: Date) => {
  const total = carriedOf(income, expenses, carried);
  if (!isCarry(carried)) {
    const kept = Math.max(total, 0);
    return { total, rollover: Math.min(total, 0), savings: kept, unconfirmed: 0, bridge: kept, known: total, lowS: 0, rolloverShown: Math.min(total, 0) };
  }
  const rollover = toCents(total - carried.saved);
  const savings = toCents(carried.saved + carried.movedBefore + movesThrough(income, expenses, now));
  const bridge = toCents(Math.min(carried.bridge, Math.max(savings, 0)));
  const lowS = Math.min(savings, 0);
  return {
    total,
    rollover,
    savings,
    unconfirmed: carried.unconfirmed,
    bridge,
    known: toCents(rollover + bridge + lowS),
    lowS,
    /** R as shown: rollover from what earlier months left now (pinShiftOf, README D22). */
    rolloverShown: toCents(rollover + pinShiftOf(income, expenses, carried)),
  };
};

/**
 * What earlier months add to this month's plan L (README §4.1, the R
 * term): rollover, below zero when earlier months overspent (Behind) and
 * this month must make it up. Leftover kept as saving is not in it.
 */
export const behindOf = (income: any[], expenses: any[], carried: Carried) =>
  carryParts(income, expenses, carried).rollover;

/**
 * The months after the one `now` is in, for looking past month end (README
 * §4.2, D2: protection runs to the horizon H). See laterMonthsOf.
 */
export type LaterMonth = {
  year: number;
  monthIndex: number;
  /** As summarizeMonth gives them, less occurrences already settled. */
  income: any[];
  expenses: any[];
  /** That month's saving goal (its SaveM is worked out from it). */
  goal: number;
};

/**
 * The repeating bills of the month before the one `now` is in, as
 * summarizeMonth gives them (paid or not), carried on the list
 * laterMonthsOf returns. A paycheck of last month ticked late this month
 * has its pay period start last month: its saving share is never more than
 * what that period's bills leave of it (README §3 SaveNow, "its day → the
 * day before the next scheduled repeating payday, across month end"), and
 * those bills are last month's. Read only for pay periods (cashInHand).
 */
type WithEarlierBills = LaterMonth[] & { earlierMonth?: number; earlierBills?: any[]; earlierPay?: any[] };

/**
 * The `count` months after the one `now` is in (LATER_MONTHS reach the D23
 * cap, README §4.2), as summarizeMonth gives them. An occurrence already settled
 * by an entry saved in another month (pay ticked early, a bill paid ahead)
 * is not still to come.
 */
export const laterMonthsOf = (
  transactions: any[],
  recurringTransactions: any[],
  goalOf: (date: Date) => number,
  now: Date,
  count = LATER_MONTHS
): LaterMonth[] => {
  const settled = new Set<string>();
  for (const tx of transactions) {
    if (!tx?.recurringTransactionId) continue;
    if (tx.occurrenceKey) settled.add(`${tx.recurringTransactionId}|${tx.occurrenceKey}`);
    const due = Number(tx.scheduledFor);
    if (due > 0) {
      const day = new Date(due);
      settled.add(`${tx.recurringTransactionId}|${day.getFullYear()}-${day.getMonth()}`);
    }
  }
  const months: LaterMonth[] = [];
  for (let k = 1; k <= count; k++) {
    const first = new Date(now.getFullYear(), now.getMonth() + k, 1);
    const year = first.getFullYear();
    const monthIndex = first.getMonth();
    // Bills still owed from this month are this month's, not again later.
    const month = summarizeMonth(transactions, recurringTransactions, year, monthIndex, { carriedDue: false });
    const open = (tx: any) =>
      !isOccurrence(tx) ||
      !settled.has(
        tx.occurrenceKey
          ? `${tx.recurringTransactionId}|${tx.occurrenceKey}`
          : `${tx.recurringTransactionId}|${year}-${monthIndex}`
      );
    months.push({
      year,
      monthIndex,
      income: month.income.filter(open),
      expenses: month.expenses.filter(open),
      goal: Math.max(Number(goalOf(first)) || 0, 0),
    });
  }
  const before = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const earlier = summarizeMonth(transactions, recurringTransactions, before.getFullYear(), before.getMonth(), { carriedDue: false });
  (months as WithEarlierBills).earlierMonth = before.getFullYear() * 12 + before.getMonth();
  (months as WithEarlierBills).earlierBills = earlier.expenses.filter(
    (tx: any) => (!!tx.recurringTransactionId || isOccurrence(tx)) && !isCorrection(tx) && !isCarriedDue(tx)
  );
  // And its scheduled paydays, where such a pay period ends.
  (months as WithEarlierBills).earlierPay = earlier.income.filter(
    (tx: any) => (!!tx.recurringTransactionId || isOccurrence(tx)) && !isCorrection(tx) && !isRefund(tx)
  );
  return months;
};

/** num ÷ den rounded half away from zero, exactly (num ≥ 0, den > 0). */
const roundDiv = (num: bigint, den: bigint) => Number((num * 2n + den) / (den * 2n));

/** The start of the local day `days` after the one `day` starts. */
const dayAfter = (day: number, days = 1) => {
  const date = new Date(day);
  return startOfDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days));
};

/** day ⊕ n months (README §2.2): the same day number, or the month's last day when it is shorter. */
const plusMonths = (day: number, months: number) => {
  const date = new Date(day);
  const last = new Date(date.getFullYear(), date.getMonth() + months + 1, 0).getDate();
  return startOfDay(new Date(date.getFullYear(), date.getMonth() + months, Math.min(date.getDate(), last)));
};

/**
 * How many months after this one laterMonthsOf gives by default: enough to
 * reach the D23 cap, (today ⊕ 13 months) − 1 day, and P ⊕ 1 month for pay
 * as rare as once a year (P is at most 12 months on), plus one month so the
 * last paycheck before the cap sees the bills of its whole pay period ("its
 * day → the day before the next scheduled repeating payday, across month
 * end", README §3 SaveNow): its saving share, and so cash(t) and H near the
 * cap, are not worked out from a pay period cut short. The cap itself is
 * unchanged (windowOf).
 */
export const LATER_MONTHS = 14;

/**
 * The window protection checks (README §4.2, D23), in minor units:
 *   E_min = P ⊕ 1 month
 *   Cap   = max(E_min, (today ⊕ 13 months) − 1 day)
 *   d*    = the latest day in [today, Cap] where cash(t) is lowest
 *   H     = max(E_min, d*) + 1 day
 * `net` is what each day from today on adds to cash(t) (repeating pay to
 * come, net of its saving share, less bills and spending entered for that
 * day); `overdue` what is owed from before today. `run` is cash(t) less what
 * is in hand (the same for every day), for every day from today to H − 1.
 * Ahead is how far the days from P on dip below cash(P − 1). `known` is the
 * last day whose bills and pay were given (the end of the last month
 * passed): nothing past it is seen, so the window never runs past it (an
 * empty stretch there would only look like a month with no bills).
 */
const windowOf = (today: number, payday: number, net: Map<number, number>, overdue: number, known: number) => {
  const eMin = Math.min(plusMonths(payday, 1), known);
  const cap = Math.min(Math.max(eMin, dayAfter(plusMonths(today, 13), -1)), Math.max(known, today));
  // cash(t) changes only on days with something on them: the lowest value
  // lasts from such a day to the day before the next one (or to the cap),
  // and d* is the last day of the last stretch at the lowest value.
  const changes = [...net.keys()].filter((day) => day > today && day <= cap).sort((a, b) => a - b);
  let total = -overdue + (net.get(today) ?? 0);
  let lowest = Infinity;
  let lowestDay = today;
  for (const day of changes) {
    if (total <= lowest) {
      lowest = total;
      lowestDay = dayAfter(day, -1);
    }
    total += net.get(day)!;
  }
  if (total <= lowest) lowestDay = cap;
  const horizon = dayAfter(Math.max(eMin, lowestDay));
  return { horizon, cap, ...runOf(today, horizon, payday, net, overdue) };
};

/**
 * cash(t) less what is in hand, for every day from today to `horizon` − 1,
 * and Ahead: how far the days from P (`payday`) on dip below cash(P − 1).
 */
const runOf = (today: number, horizon: number, payday: number, net: Map<number, number>, overdue: number) => {
  const run: { day: number; amount: number }[] = [];
  const first = new Date(today);
  const [year, month, date] = [first.getFullYear(), first.getMonth(), first.getDate()];
  let running = -overdue;
  let fromPayday = 0;
  let dip = 0;
  // (A local day built from its year, month and number is its own start.)
  for (let step = 0, day = today; day < horizon; step++, day = new Date(year, month, date + step).getTime()) {
    const change = net.get(day) ?? 0;
    running += change;
    run.push({ day, amount: running });
    if (day < payday) continue;
    fromPayday += change;
    dip = Math.min(dip, fromPayday);
  }
  return { run, ahead: 0 - dip };
};

/**
 * P-5 (round 3, README §8.5, the user's decision of 2026-12-21): with no
 * repeating pay, the planning period Π runs from today to
 *   planEnd = max(expected income day, today ⊕ 1 month)
 * never past the D23 cap, (today ⊕ 13 months) − 1 day. The expected day is
 * a date only: it can lengthen the period, never shorten it, and an
 * expected day before today ⊕ 1 month changes nothing (so one that has
 * passed is simply ignored). Without one, one month.
 */
export const planningPeriodEnd = (today: number, expected: number | null | undefined) => {
  const month = plusMonths(today, 1);
  const cap = dayAfter(plusMonths(today, 13), -1);
  const wanted = typeof expected === "number" && expected > 0 ? Math.max(startOfDay(new Date(expected)), month) : month;
  return Math.min(wanted, cap);
};

/**
 * Money in hand until the next payday (README §4.2), or null when no
 * repeating pay is waiting at all (none to come, none late): then the
 * month's plan decides.
 *
 * The one place P, H, cash(t), DueBeforeP, Ahead, A, Short and the run-out
 * day are worked out; every screen reads them from here.
 *
 * - P (`payday`): the first day after today with repeating pay that is not
 *   received. Pay that is late, or due today and not ticked, never sets P
 *   and is not counted until ticked (D1). Only repeating pay sets P: income
 *   entered for a later day is not payday. With none left this month, next
 *   month's first payday (D2); with none known, the 1st of next month.
 * - H (`horizon`, D23): one day after the later of P ⊕ 1 month and the
 *   last day cash(t) is lowest, looking up to 13 months ahead (see windowOf).
 *   Never past the last month given in `later`.
 * - cash(t), for every day t from today to H − 1: what is in hand, less the
 *   saving held now, plus repeating pay to come dated up to t (each net of
 *   its saving share), less bills not yet paid and spending entered for a
 *   later day dated up to t (overdue included). A bill on a payday is in
 *   the same cash(t) as that pay.
 * - A (`available`) = the lowest cash(t). Equal to what is in hand less
 *   DueBeforeP, Ahead and the saving held now.
 * - The saving held now (SaveNow, README §3): each income received this
 *   month carries its share of the month's saving, SaveM × income ÷
 *   (received + repeating pay still expected), rounded cumulatively so the
 *   shares add up to SaveM exactly. A paycheck's share is never more than
 *   what its own pay period's bills leave of it (bills come before saving).
 *   Expected one-off income funds none until it arrives. Capped so it is
 *   never counted after it was spent (SaveM + min(L, 0)) and never makes
 *   anyone short (what is in hand after DueBeforeP and Ahead); never below 0.
 *
 * Everything is worked in the currency's minor units, so it is exact.
 */
export const cashInHand = (
  income: any[],
  expenses: any[],
  now: Date,
  /**
   * Money from earlier months, as the budget's own history records it
   * (what tracked months left over, or overspent: see savings.carryOf).
   * Nothing else from before this month is ever assumed to exist. Of it,
   * only rollover is cash: protected savings never are (D3), apart from
   * the legacy bridge LB (§10). See carryParts.
   */
  carried: Carried = 0,
  options: {
    /** This month's saving, SaveM (see keptBack). Without it, none is held. */
    saving?: number;
    /** Left to spend this month, L: the saving is never held past it. */
    left?: number;
    /** The months after this one (see laterMonthsOf). Without them nothing
     * past month end is seen, and protection stops at the month's end. */
    later?: LaterMonth[];
    /**
     * What is owed on the card now, C (creditCard.cardOwed; below zero a
     * credit). The month's entries already take card spending off (B − C);
     * a credit is never cash for bank bills (README §4.2, MR-69), so only
     * max(C, 0) is held.
     */
    card?: number;
  } = {}
) => {
  const factor = 10 ** moneyDigits();
  const minor = (value: number) => Math.round(roundMoney(Number(value) || 0) * factor);
  const major = (value: number) => roundMoney(value / factor);
  const amounts = new Map<any, number>();
  /** An item's amount in minor units, worked out once. */
  const amountOf = (tx: any) => {
    let amount = amounts.get(tx);
    if (amount === undefined) {
      amount = minor(tx.amount);
      amounts.set(tx, amount);
    }
    return amount;
  };
  const minorSum = (items: any[]) => items.reduce((total, tx) => total + amountOf(tx), 0);
  const today = startOfDay(now);
  const tomorrow = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const nextMonth = startOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 1));
  const later = options.later ?? [];
  // Each item's day, worked out once (the window reaches over a year of them).
  const days = new Map<any, number>();
  const dueDays = new Map<any, number>();
  const dayOf = (tx: any) => {
    let day = days.get(tx);
    if (day === undefined) {
      day = startOfDay(new Date(Number(tx.date)));
      days.set(tx, day);
    }
    return day;
  };
  const isRepeating = (tx: any) => (!!tx.recurringTransactionId || isOccurrence(tx)) && !isHeldDue(tx);
  /**
   * The day a repeating item was due: a tick keeps it as scheduledFor; a
   * payment typed and linked to its occurrence (D10: Quick add, a payment
   * of the rest) names it in paidFor. So a late payment of an earlier bill
   * is a bill of its own due day's pay period, not of the day it was paid
   * (README §3: "the bills of its own pay period", by due day).
   */
  const dueDayOf = (tx: any) => {
    let day = dueDays.get(tx);
    if (day === undefined) {
      const named = isOccurrence(tx) ? undefined : paidForOf(tx);
      day =
        !isOccurrence(tx) && Number(tx.scheduledFor) > 0
          ? startOfDay(new Date(Number(tx.scheduledFor)))
          : named
            ? startOfDay(new Date(Number(named.slice(0, 4)), Number(named.slice(5, 7)) - 1, Number(named.slice(8, 10))))
            : dayOf(tx);
      dueDays.set(tx, day);
    }
    return day;
  };
  /**
   * Repeating pay: an occurrence still to come, or a saved tick of one.
   * A tick dated after today is pay still on its way (as readingOn sees a
   * day before the pay arrived); one ticked early is dated the day it came,
   * so it never sets P.
   */
  const isPayOccurrence = (tx: any) =>
    tx.type === "income" && isRepeating(tx) && !isCorrection(tx) && !isRefund(tx) && !isFromSavings(tx);

  // This month: what has come in, what has gone out.
  const expected = income.filter((tx) => isExpectedIncome(tx, now));
  const arrived = income.filter((tx) => !expected.includes(tx) && !isCorrection(tx));
  const received = sumOf(arrived);
  const correction = correctionOf(income, expenses);
  // What is in hand is what is known: money from earlier months that the
  // budget's history records, a balance given this month (a correction),
  // and income received this month. Nothing else is assumed, so bills
  // that come before the first pay with no history and no balance given
  // show as short until payday, which is honest: updating the balance
  // says what is really there.
  // R + LB + min(S, 0): with this month's entries, cash is
  // B − max(S, 0) − U + LB (README §4.2).
  const parts = carryParts(income, expenses, carried, now);
  const known = parts.known;
  const corrected = [...income, ...expenses].some(isCorrection);
  // Spending entered for a later month is in that month's list, on its day.
  expenses = expenses.filter((tx) => !isAheadDue(tx));
  const saved = (tx: any) => !isOccurrence(tx) && !isCorrection(tx);
  // Gone out by today: everything entered for today or earlier, and bills
  // the bank has taken by autopay (paid, not still due: MR-70).
  const paid = sumOf(
    expenses.filter((tx) => (saved(tx) && !isHeldDue(tx, now.getTime()) && tx.date < tomorrow) || isAutoPaid(tx, now.getTime()))
  );
  // Still to go out: bills not paid (overdue included), anything entered
  // for a later day (rent entered ahead for the 28th), and spending held as
  // still due until its D19 question is answered (README D19 point 4).
  const owing = (tx: any) =>
    isOccurrence(tx) ? !isAutoPaid(tx, now.getTime()) : saved(tx) && (tx.date >= tomorrow || isHeldDue(tx, now.getTime()));

  const allIncome = [...income, ...later.flatMap((month) => month.income)];
  const allExpenses = [...expenses, ...later.flatMap((month) => month.expenses)];
  // Repeating pay not received yet. Pay late, or due today and not ticked,
  // is not counted until it is ticked and never sets P (D1).
  const comingPay = allIncome
    .filter((tx) => isPayOccurrence(tx) && isExpectedIncome(tx, now) && dayOf(tx) > today)
    .sort((a, b) => a.date - b.date);
  const latePay = expected
    .filter((tx) => isPayOccurrence(tx) && dayOf(tx) <= today)
    .sort((a, b) => a.date - b.date);
  if (comingPay.length === 0 && latePay.length === 0) return null;

  // P (README §4.2); H comes from the window below (D23).
  const payDays = [...new Set(comingPay.map(dayOf))].sort((a, b) => a - b);
  const payday = payDays[0] ?? nextMonth;
  const afterPayday = payDays.find((day) => day > payday);

  // Last month's bills and paydays (laterMonthsOf), when `later` was read
  // for this month.
  const earlierOf = (list: LaterMonth[]) => {
    const withEarlier = list as WithEarlierBills;
    return withEarlier.earlierMonth === now.getFullYear() * 12 + now.getMonth() - 1 ? withEarlier : undefined;
  };
  // Saving shares (README §3, D9), by month, in minor units.
  const scheduledPay = [
    ...new Set(
      [...allIncome, ...(earlierOf(later)?.earlierPay ?? [])]
        .filter((tx) => tx.type === "income" && isRepeating(tx) && !isCorrection(tx) && !isRefund(tx))
        .map(dueDayOf)
    ),
  ].sort((a, b) => a - b);
  // Repeating bills by due day, with running totals, so a period's bills
  // are two lookups.
  // With last month's bills (laterMonthsOf), a paycheck of last month
  // ticked late sees its whole pay period; last month's unpaid bills are in
  // them already, so their carried rows here are left out (once each).
  const earlierBills = earlierOf(later)?.earlierBills;
  const thisMonthStart = startOfDay(new Date(now.getFullYear(), now.getMonth(), 1));
  const lastMonthStart = startOfDay(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const billDays = [
    ...allExpenses.filter(
      (tx) => !(earlierBills && isCarriedDue(tx) && dueDayOf(tx) >= lastMonthStart && dueDayOf(tx) < thisMonthStart)
    ),
    ...(earlierBills ?? []),
  ]
    .filter((tx) => isRepeating(tx) && !isCorrection(tx))
    // A bill whose amount does not vary at its scheduled amount (README §3,
    // Q4; recurring.withPlannedGap).
    .map((tx) => ({ day: dueDayOf(tx), amount: amountOf(tx) + minor(Number(tx.plannedGap) || 0) }))
    .sort((a, b) => a.day - b.day);
  const billTotals = [0];
  for (const bill of billDays) billTotals.push(billTotals[billTotals.length - 1] + bill.amount);
  /** The first index in a sorted list whose day is at or after `day` (after it when `strict`). */
  const firstFrom = (list: number[], day: number, strict = false) => {
    let low = 0;
    let high = list.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (strict ? list[mid] > day : list[mid] >= day) high = mid;
      else low = mid + 1;
    }
    return low;
  };
  const billDayList = billDays.map((bill) => bill.day);
  /** The bills of a paycheck's own pay period: its day to the day before the next scheduled payday. */
  const billsOfPeriod = (day: number) => {
    const next = firstFrom(scheduledPay, day, true);
    const to = next < scheduledPay.length ? firstFrom(billDayList, scheduledPay[next]) : billDayList.length;
    const from = firstFrom(billDayList, day);
    return to > from ? billTotals[to] - billTotals[from] : 0;
  };
  const shares = new Map<any, number>();
  const counts = (tx: any) => !isCorrection(tx) && !isRefund(tx) && !isFromSavings(tx);
  /** Shares the month's saving out over its income received and repeating pay expected. */
  const shareOut = (monthIncome: any[], saveM: number) => {
    // Overdue pay (round 4 decision 2) is out of SaveM, so it has no share.
    const items = monthIncome
      .filter((tx) => counts(tx) && (!isExpectedIncome(tx, now) || isPayOccurrence(tx)) && !isOverdueIncome(tx, now))
      .map((tx) => {
        const repeating = isRepeating(tx);
        const day = repeating ? dueDayOf(tx) : dayOf(tx);
        const amount = isQuestionAhead(tx) ? minor(tx.questionAmount) : amountOf(tx);
        // README §3 (the user's ruling of 2026-12-24 on gap #6328): money in
        // the bank or held comes first, in the order it got there (pay in
        // question from the start of its day), pay still expected last.
        const expected = isExpectedIncome(tx, now) && !isInQuestion(tx);
        // A direct deposit (an occurrence received on its day) and pay
        // answered "Yes, already in this balance" are there from the start
        // of their day, as pay in question is held from it.
        // A pay the graph takes as ticked on its day (daysAhead's
        // graphTickAt) is a tick, not a deposit: it counts from the tick,
        // the start of its day, so after a direct deposit of that day, as
        // Today will have it then.
        const tickAt = Number(tx.graphTickAt) || 0;
        const fromDayStart = !tickAt && (isInQuestion(tx) || isOccurrence(tx) || tx.sameDayTick === true);
        const moment = expected ? Infinity : tickAt || (fromDayStart ? day : Number(tx.createdAt) || Number(tx.date) || day);
        return {
          tx,
          day,
          rank: repeating ? 0 : 1,
          moment,
          entered: tickAt || Number(tx.createdAt) || 0,
          amount,
          // Never more than the income itself (SaveM can count one-off
          // income still expected, which is not in the divisor), and for
          // repeating pay never more than its own period's bills leave.
          cap: Math.max(repeating ? amount - billsOfPeriod(day) : amount, 0),
        };
      })
      .sort(
        (a, b) =>
          a.day - b.day ||
          a.rank - b.rank ||
          (a.moment === b.moment ? 0 : a.moment < b.moment ? -1 : 1) ||
          a.entered - b.entered ||
          String(a.tx.id).localeCompare(String(b.tx.id))
      );
    const den = items.reduce((total, item) => total + item.amount, 0);
    if (!(den > 0) || !(saveM > 0)) return;
    let sum = 0n;
    let before = 0;
    for (const item of items) {
      sum += BigInt(saveM) * BigInt(Math.max(item.amount, 0));
      const upTo = roundDiv(sum, BigInt(den));
      shares.set(item.tx, Math.max(Math.min(upTo - before, item.cap), 0));
      before = upTo;
    }
  };
  const saveM = Math.max(minor(options.saving ?? 0), 0);
  shareOut(income, saveM);
  for (const month of later) {
    const base = month.income.filter(counts);
    shareOut(month.income, Math.min(minor(month.goal), minorSum(base)));
  }
  const sharesReceived = arrived.reduce((total, tx) => total + (shares.get(tx) ?? 0), 0);

  // Deadlines: bills not paid (overdue included) and spending entered for
  // a later day; pay to come, net of its saving share.
  const dues = allExpenses
    .filter(owing)
    .map((tx) => ({ day: dayOf(tx), amount: amountOf(tx), name: String(tx.description || tx.name || "") }));
  const comingNet = comingPay.map((tx) => ({ day: dayOf(tx), amount: amountOf(tx) - (shares.get(tx) ?? 0) }));
  // The window (README §4.2, D23): every day from today to the cap, and H
  // just after the later of P ⊕ 1 month and the last lowest day.
  const net = new Map<number, number>();
  let overdue = 0;
  for (const item of dues) {
    if (item.day < today) overdue += item.amount;
    else net.set(item.day, (net.get(item.day) ?? 0) - item.amount);
  }
  for (const item of comingNet) net.set(item.day, (net.get(item.day) ?? 0) + item.amount);
  const lastKnown = startOfDay(new Date(now.getFullYear(), now.getMonth() + later.length + 1, 0));
  const window = windowOf(today, payday, net, overdue, lastKnown);
  const horizon = window.horizon;
  const pays = comingNet.filter((item) => item.day < horizon);
  const dueBefore = (day: number) =>
    dues.filter((item) => item.day < day).reduce((total, item) => total + item.amount, 0);
  /** How far pay less bills, walked from `from` to H − 1, dips below 0. */
  const dipFrom = (from: number) => {
    const net = new Map<number, number>();
    for (const item of pays) if (item.day >= from) net.set(item.day, (net.get(item.day) ?? 0) + item.amount);
    for (const item of dues)
      if (item.day >= from && item.day < horizon) net.set(item.day, (net.get(item.day) ?? 0) - item.amount);
    let running = 0;
    let lowest = 0;
    for (const day of [...net.keys()].sort((a, b) => a - b)) {
      running += net.get(day)!;
      lowest = Math.min(lowest, running);
    }
    return -lowest;
  };
  // A credit on the card is not cash (MR-69): the entries counted the
  // refund or overpayment that made it as money in hand.
  const cardCredit = Math.max(-minor(options.card ?? 0), 0);
  const inHand = minor(known) + minor(received) + minor(correction) - minor(paid) - cardCredit;
  const dueFirst = dueBefore(payday);
  const ahead = dipFrom(payday);

  // The saving held now (SaveNow): never after it was spent, never making
  // anyone short.
  const left = options.left === undefined ? 0 : Math.min(minor(options.left), 0);
  const savingNow = Math.max(
    Math.min(sharesReceived, saveM + left, Math.max(inHand - dueFirst - ahead, 0)),
    0
  );
  // SaveHeld (README §3): a take-out beyond protected savings comes out of
  // this month's saving first (S below zero).
  const lowS = minor(parts.lowS);
  const savingHeld = Math.max(savingNow + lowS, 0);
  // Round 4 decision 3 (the user's, 2026-12-24): the saving is never let go
  // because of overspending. The shares of income received that the caps
  // could not fund (savingBehind, unfunded) stay held in A, as in L; only
  // the funded part (SaveHeld) can be taken out.
  const behind = Math.max(sharesReceived - savingNow, 0);
  // Once the pay on P is in too: its share as well.
  const savingAfter = Math.min(
    Math.max(
      savingNow,
      sharesReceived +
        comingPay.filter((tx) => dayOf(tx) === payday).reduce((total, tx) => total + (shares.get(tx) ?? 0), 0)
    ),
    saveM
  );

  // cash(t) for every day from today to H − 1, and A, its lowest.
  const cash: { day: number; amount: number }[] = [];
  // "Already overdrawn" is the bank below 0 (README §4.2: B < 0), not cash
  // after what is held: B = in hand + the card owed + protected savings + U − LB.
  const bankNow =
    inHand +
    Math.max(minor(options.card ?? 0), 0) +
    minor(Math.max(parts.savings, 0)) +
    minor(parts.unconfirmed) -
    minor(parts.bridge);
  let runsOut: { date: number; overdrawn: boolean; name: string | null } | null =
    bankNow < 0 ? { date: today, overdrawn: true, name: null } : null;
  // cash(t) = in hand − SaveHeld + pay to come by t − what is owed by t.
  // The window always holds today, so A is always a cash(t).
  let available = Infinity;
  for (const point of window.run) {
    const amount = inHand - savingHeld - behind + point.amount;
    // A whole number of minor units: dividing is exact as it is written.
    cash.push({ day: point.day, amount: amount / factor || 0 });
    available = Math.min(available, amount);
    if (!runsOut && amount < 0) {
      const due = dues.filter((item) => item.day === point.day).sort((a, b) => b.amount - a.amount)[0];
      runsOut = { date: point.day, overdrawn: false, name: due ? due.name : null };
    }
  }

  const next = latePay[0] ?? comingPay[0];
  const laterPay = comingPay.find((tx) => dayOf(tx) > payday);
  const arriving = minorSum(comingPay.filter((tx) => dayOf(tx) === payday));
  const dueByThen = dueBefore(afterPayday ?? Infinity);
  const aheadAfter = afterPayday !== undefined ? dipFrom(afterPayday) : 0;
  return {
    /** The pay waited for: a late one first (see `late`), else the pay on P. */
    next,
    /** P: the day the money in hand is counted up to. */
    payday,
    /** H: protection looks this far ahead. */
    horizon,
    /** `next` was due today or earlier and has not been ticked. */
    late: latePay.length > 0,
    days: Math.max(1, Math.round((payday - today) / 86400000)),
    received: toCents(received),
    paid: toCents(paid),
    /** DueBeforeP: bills not yet paid, and spending entered ahead, dated before P. */
    dueFirst: major(dueFirst),
    correction,
    arriving: major(arriving),
    dueByThen: major(dueByThen),
    laterDate: laterPay ? (laterPay.date as number) : null,
    /** In hand until P before the saving held now: A + SaveNow. */
    untilPayday: major(inHand - dueFirst - ahead),
    /** In hand once the pay on P has arrived. */
    afterPayday: major(inHand + arriving - dueByThen - aheadAfter),
    /** Ahead: held for later bills that later pay (net of its saving) can't cover. */
    ahead: major(ahead),
    /** SaveHeld: the saving held now (SaveNow, less any of it taken out). */
    saving: major(savingHeld),
    /** SaveNow: this month's saving so far, before take-outs. */
    savingNow: major(savingNow),
    /** The saving held once the pay on P is in. */
    savingAfter: major(Math.max(savingAfter + lowS, 0)),
    /** The shares of income received that the caps could not hold. */
    savingBehind: major(behind),
    /** B: the bank now (README §3), as Update balance shows it. */
    bank: major(bankNow),
    /** cash(t), from today to H − 1. */
    cash,
    /** A: left to spend until P. Below 0 when short. */
    available: major(available),
    /** Short: how far A is below 0. */
    short: major(Math.max(-available, 0)),
    /** The first day cash(t) goes below 0 (with the biggest bill due that
     * day), or `overdrawn` when the bank is already below 0. */
    runsOut,
    /** Money from earlier months counted as cash in these (see carryParts). */
    carried: known,
    /** A balance was given this month. */
    corrected,
    /** A credit on the card, left out of the cash (MR-69). */
    cardCredit: major(cardCredit),
  };
};

/**
 * The day the day-to-day count starts from this month.
 *
 * A balance given ("this is my balance now") does not start it afresh: the
 * difference it makes is applied on its day (see `rolling`), so what earlier
 * days left is never thrown away. For a budget already being kept before
 * this month, it starts on the 1st. For one begun this month it starts the first
 * day the app was in use: the day anything was entered, or the day the pay
 * or bills were set up, whichever came first. Days before that are not days
 * of unspent money to hand out. With nothing at all yet, that is today.
 * (Starting at today every day while nothing is entered would mean a day
 * left unspent never rolls into the next.)
 */
const countStart = (
  income: any[],
  expenses: any[],
  now: Date,
  usedBefore = false
) => {
  const today = startOfDay(now);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const madeAt = (tx: any) => Number(tx.createdAt) || Number(tx.date) || 0;
  // Entries dated ahead count too: they show the app was in use the day
  // they were made, and the start must not jump back when their day comes.
  const saved = [...income, ...expenses].filter((tx) => !isOccurrence(tx));
  // Someone already keeping their budget gets every day of the month,
  // quiet first days included: not spending is what is being rewarded.
  if (usedBefore) return { day: monthStart, after: 0 };
  const setUp = [...income, ...expenses]
    .filter(isOccurrence)
    .map((tx) => Number(tx.setUpAt))
    .filter((time) => time > 0);
  const times = [...saved.map(madeAt), ...setUp];
  if (times.length === 0) return { day: today, after: 0 };
  const first = Math.min(...times);
  return {
    day:
      first < monthStart
        ? monthStart
        : Math.min(startOfDay(new Date(first)), today),
    after: 0,
  };
};

/**
 * Everyday spending since the count started, up to (not including)
 * `before`: each day's spending less that day's refunds, never below 0 on
 * a day (see spentEachDay). A refund beyond its day's spending is new money
 * on that day (see refundExcessEachDay), never handed to earlier days.
 */
const spentSince = (
  expenses: any[],
  start: { day: number; after: number },
  before: number,
  /** The month's income: refunds in the same days take spending back. */
  income: any[] = []
) => toCents(sumOfNumbers(spentEachDay(expenses, start, Math.max(dayOfRun(start, before), 0), income)));

/**
 * Everyday spending and refunds of each day from the start of a run, for
 * `count` days, in order (see spentEachDay).
 */
const everydayEachDay = (
  expenses: any[],
  start: { day: number; after: number },
  count: number,
  income: any[]
) => {
  const days = Math.max(count, 0);
  const spend: number[] = Array(days).fill(0);
  const back: number[] = Array(days).fill(0);
  if (!days) return { spend, back };
  const madeAt = arrivedAt;
  const add = (tx: any, into: number[]) => {
    // Older card debt is not spending (see spentTodayOf, adjustEachDay).
    if (tx.recurringTransactionId || isCorrection(tx) || isOlderCardBalance(tx)) return;
    const day = startOfDay(new Date(tx.date));
    if (day < start.day || (day === start.day && madeAt(tx) <= start.after)) return;
    const index = dayOfRun(start, day);
    if (index >= 0 && index < days) into[index] += Number(tx.amount) || 0;
  };
  expenses.forEach((tx) => add(tx, spend));
  income.filter(isRefund).forEach((tx) => add(tx, back));
  return { spend, back };
};

/**
 * Refunds beyond their own day's spending, on each of the `count` days
 * before today from the start of a run (README D16): new money from that
 * day on. Today's is refundExcessToday.
 */
const refundExcessEachDay = (
  expenses: any[],
  start: { day: number; after: number },
  count: number,
  income: any[]
) => {
  const { spend, back } = everydayEachDay(expenses, start, count, income);
  return back.map((value, index) => toCents(Math.max(value - spend[index], 0)));
};

/** Today's refunds beyond today's spending, counted as spentTodayOf counts it. */
const refundExcessToday = (income: any[], expenses: any[], now: Date) => {
  const spent = spentTodayOf(income, expenses, now);
  if (spent > 0) return 0;
  const gross = spentTodayOf(income.filter((tx) => !isRefund(tx)), expenses, now);
  const today = startOfDay(now);
  const madeAt = arrivedAt;
  const since = Math.max(
    0,
    ...[...income, ...expenses]
      .filter(isCorrection)
      .flatMap(balanceStepsOf)
      .filter((step) => step.change !== 0 && startOfDay(new Date(step.at)) === today)
      .map((step) => step.at)
  );
  const back = sumOf(
    income.filter(
      (tx) =>
        isRefund(tx) &&
        !tx.recurringTransactionId &&
        !isCorrection(tx) &&
        startOfDay(new Date(tx.date)) === today &&
        madeAt(tx) > since
    )
  );
  return toCents(Math.max(back - gross, 0));
};

/**
 * The day a paycheck counts from. A tick saves the day it was ticked and
 * the day it was due (`scheduledFor`). Pay that was waiting to be
 * confirmed arrived when it was ticked. Pay from before the budget began
 * waiting for ticks (see recurring.incomeConfirmedFrom) already counted
 * from its own day, and ticking it later changes nothing.
 */
const arrivedOn = (tx: any): number => {
  const due = Number(tx?.scheduledFor);
  const from = incomeConfirmedFrom();
  return due > 0 && (from === null || due < from) ? due : Number(tx.date);
};

/**
 * Today's amount when money is shared out over a run of days.
 *
 * Each day gets an equal share. What was not spent on earlier days rolls
 * into today, so a quiet day makes the next one bigger. Overspending is
 * treated more kindly: instead of leaving the next day with nothing (or
 * less than nothing), what remains is shared out again over the days left,
 * lowering each one's share a little. After that, what a day leaves still
 * rolls into the next in full: a quiet day after an overspend is as good as
 * any other. The amount is never more than the money that is left.
 *
 * `daily` is what each earlier day of the run spent, in order (the run's
 * first day first); they add up to `spentBefore`. `adjust` is what a
 * balance given on each day of the run, today included, changed (more
 * money than the entries said, or less), and `early` what that day had
 * spent by the time it was given (inside the balance). A balance that
 * matches changes nothing. Less money than the entries said is spending
 * that was not entered: it comes off what earlier days left, as it would
 * have had it been entered, and only what goes past that is shared out
 * kindly over the days from then on, as an overspend is. More money (a
 * starting balance, income not entered) is new money: it is shared over
 * the days from then on, raising each one's share, never put all on one
 * day. Spending that ran past the money is made up first. `money` does not
 * include those changes. `each`, as returned, is the day's share as
 * planned (at the start, or as a balance given set it): below it, earlier
 * days took the difference; above it, they left it.
 *
 * `carriedIn` is part of the money that earlier days left before the run
 * began (what the last pay period did not use, when a payday starts a run).
 * It is not shared out: like any day's leftover it rolls into the run's
 * first day in full, and the days get their share of the rest.
 */
const rolling = (options: {
  /** The money for the whole run, as it stood when the run started. */
  money: number;
  /** Days in the run. */
  days: number;
  /** Today's place in it, from 1. */
  dayNumber: number;
  /** Spent on its earlier days. */
  spentBefore: number;
  /** Of `money`, what was left over from before the run (0 to `money`). */
  carriedIn?: number;
  /** What each earlier day spent (see above). */
  daily?: number[];
  /** What a balance given changed on each day of the run (see above). */
  adjust?: number[];
  /** What each day had spent when its balance was given (see above). */
  early?: number[];
  /** Income nobody planned for that came in on each day (see arrivalsEachDay). */
  arrive?: number[];
  /** Money taken out of savings on each day (see takenEachDay): into that day in full. */
  taken?: number[];
}) => {
  const days = Math.max(options.days, 1);
  // Spending the amount shown (rounded) is never an overspend; one minor
  // unit more than shown always is (README §5.1).
  const half = 0.5 / 10 ** moneyDigits();
  const dayNumber = Math.min(Math.max(options.dayNumber, 1), days);
  const carriedIn = Math.min(Math.max(options.carriedIn ?? 0, 0), Math.max(options.money, 0));
  const each = (options.money - carriedIn) / days;
  // Walk the earlier days: each leaves its share, with what came before,
  // less what it spent. One that runs behind shares the shortfall out over
  // the days after it, and starts their count afresh.
  const daily =
    options.daily && options.daily.length === dayNumber - 1
      ? options.daily
      : [...Array(Math.max(dayNumber - 2, 0)).fill(0), ...(dayNumber > 1 ? [options.spentBefore] : [])];
  let share = each;
  let rolled = carriedIn;
  let spent = 0;
  let adjusted = 0;
  // The share as planned, which what is shown is measured against: set at
  // the start, and again by a balance given (it says what there really
  // is). An overspend does not move it, so the dip it causes shows.
  let planned = each;
  // The last time the share was set (README §5.1, a re-spread): the run's
  // first day, new money, or a catch-up after an overspend; with what
  // earlier days had left over then (kept whole: ρ).
  let from = { index: 0, rho: carriedIn };
  // Ran behind: what is left is shared over the days from day `i` on, or,
  // when nothing is left, the days get nothing until it is made up.
  const catchUp = (i: number) => {
    const left = options.money + adjusted - spent;
    share = Math.max(left, 0) / (days - i);
    rolled = Math.min(left, 0);
    from = { index: i, rho: 0 };
  };
  for (let i = 0; i < dayNumber; i++) {
    // Taken out of savings this day: into the day whole, first making up
    // what earlier days ran behind, never shared over the days left.
    const taken = options.taken?.[i] ?? 0;
    if (taken) {
      adjusted += taken;
      rolled += taken;
    }
    const change = options.adjust?.[i] ?? 0;
    const early = options.early?.[i] ?? 0;
    const arrived = options.arrive?.[i] ?? 0;
    // A balance given this day: what the day had spent by then is inside
    // it. Less money comes off what was left; more is shared over the days
    // from here on. Income that came in that day is shared the same way.
    if (change || early || arrived) {
      spent += early;
      rolled -= early;
      adjusted += change + arrived;
      if (change < 0) rolled += change;
      else share += change / (days - i);
      share += arrived / (days - i);
      if (change > 0 || arrived > 0) from = { index: i, rho: Math.max(rolled, 0) };
      if (rolled < -half) catchUp(i);
      // Only a real difference sets the plan again: a balance that matches
      // leaves what is shown exactly as it was. Income raises each day's
      // share by its own part, so what earlier days left stays as it was.
      if (change) planned = share;
      else if (arrived) planned += arrived / (days - i);
    }
    if (i === dayNumber - 1) break;
    const later = (daily[i] ?? 0) - early;
    spent += later;
    rolled += share - later;
    if (rolled < -half) catchUp(i + 1);
  }
  const amount = Math.max(share + rolled, 0);
  const rolledOver = amount - planned;
  return {
    amount,
    roll: rolledOver > half ? { each: planned, rolledOver } : null,
    each: planned,
    /** The share in force today (after any catch-up). */
    share,
    /** The last re-spread: its day in the run (0 = the first) and ρ. */
    from,
  };
};

/** Which day of a run (0 for its first) `time` falls on. */
const dayOfRun = (start: { day: number }, time: number) => {
  const first = new Date(start.day);
  const date = new Date(startOfDay(new Date(time)));
  return Math.round(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
      Date.UTC(first.getFullYear(), first.getMonth(), first.getDate())) /
      86400000
  );
};

/**
 * What balances given changed on each day of a run, from its first day to
 * its `count`-th (today), in order: more money than the entries said (+),
 * or less (−). One given before the run began is part of its money.
 */
const adjustEachDay = (
  income: any[],
  expenses: any[],
  start: { day: number; after: number },
  count: number
) => {
  const totals: number[] = Array(Math.max(count, 0)).fill(0);
  // Each step on its own day (see balanceStepsOf).
  [...income, ...expenses].filter(isCorrection).flatMap(balanceStepsOf).forEach((step) => {
    const index = dayOfRun(start, step.at);
    if (index >= 0 && index < totals.length) totals[index] += step.change;
  });
  // Older card debt found on a day (a card set above what the app knew, or
  // the extra of a payment confirmed as owed: D21) is not spending (README
  // §3 ruling): less money from that day on, as a balance below the
  // entries is. It comes off what earlier days left first; what goes past
  // that is shared over the days from then on (CUST-1).
  expenses.filter(isOlderCardBalance).forEach((tx) => {
    const index = dayOfRun(start, Number(tx.date));
    if (index >= 0 && index < totals.length) totals[index] -= Number(tx.amount) || 0;
  });
  return totals.map(toCents);
};

/**
 * Income nobody planned for (see isUnplanned) that came in during a run, on
 * the day it came, from its first day to its `count`-th (today). New money
 * from its day on, shared over the days left (see `rolling`), never handed
 * to days already gone. Any from before the run began is part of its money.
 */
const arrivalsEachDay = (
  income: any[],
  start: { day: number; after: number },
  count: number,
  countStart: number,
  now: Date,
  /** The month's spending: a refund beyond its day's spending is new money too (D16). */
  expenses: any[] = []
) => {
  const totals: number[] = Array(Math.max(count, 0)).fill(0);
  // Income still expected (entered ahead and not confirmed yet) has not
  // come in, even once its day has passed (D1).
  // Money taken out of savings is not shared out: it comes into its own
  // day in full (see takenEachDay; decided 2026-12-26).
  income
    .filter((tx) => isUnplanned(tx, countStart) && !isFromSavings(tx) && !isExpectedIncome(tx, now))
    .forEach((tx) => {
      const index = dayOfRun(start, Number(tx.date));
      if (index >= 0 && index < totals.length) totals[index] += Number(tx.amount) || 0;
    });
  // A bill whose amount varies, paid below its planned amount
  // (recurring.withSettledLower, MR-64): what it came in under is new money
  // from the day it was paid.
  expenses
    .filter((tx) => Number(tx.settledLower) > 0 && !isOccurrence(tx))
    .forEach((tx) => {
      const index = dayOfRun(start, Number(tx.date));
      if (index >= 0 && index < totals.length) totals[index] += Number(tx.settledLower);
    });
  // Refunds beyond their day's spending (README D16, MR-64): new money from
  // that day on, after it has made up any shortfall (see rolling).
  if (totals.length > 0) {
    refundExcessEachDay(expenses, start, totals.length - 1, income).forEach((value, index) => {
      totals[index] += value;
    });
    totals[totals.length - 1] += refundExcessToday(income, expenses, now);
  }
  return totals.map(toCents);
};

/**
 * Money taken out of the savings jar on each day of a run, from its first
 * day to its `count`-th (today). The mirror of a move in (decided
 * 2026-12-26): a move in comes out of the day it is made, as spending
 * does; a take-out comes into the day it is made in full and, unspent,
 * rolls into the next day like any leftover. It is not new money shared
 * over the days left. One from before the run began is part of its money.
 */
const takenEachDay = (income: any[], start: { day: number; after: number }, count: number, now: Date) => {
  const totals: number[] = Array(Math.max(count, 0)).fill(0);
  income
    .filter((tx) => isFromSavings(tx) && !isCorrection(tx) && !isExpectedIncome(tx, now))
    .forEach((tx) => {
      const index = dayOfRun(start, Number(tx.date));
      if (index >= 0 && index < totals.length) totals[index] += Number(tx.amount) || 0;
    });
  return totals.map(toCents);
};

/**
 * Income that comes in without being planned for: a gift, a bonus, money
 * from a sale, entered by hand. It counts from the day it is dated (not
 * before, however early it is typed in), unless it was entered before the
 * month's count began: then it was known all along, and is planned from the
 * start like pay set up to repeat. Not a refund (that takes spending back)
 * and not a balance given.
 */
const isUnplanned = (tx: any, countStart: number) => {
  if (tx.recurringTransactionId || isOccurrence(tx) || isCorrection(tx) || isRefund(tx)) return false;
  const made = Number(tx.createdAt);
  return !(made > 0 && made < countStart);
};

/**
 * What each day of a run had spent when a balance was given that day (0 on
 * days with none), from its first day to its `count`-th (today): everyday
 * spending entered before the balance, as spentSince counts it.
 */
const spentBeforeBalance = (
  income: any[],
  expenses: any[],
  start: { day: number; after: number },
  count: number
) => {
  const totals: number[] = Array(Math.max(count, 0)).fill(0);
  const first = new Date(start.day);
  const madeAt = arrivedAt;
  const indexOf = (tx: any) => {
    const date = new Date(startOfDay(new Date(tx.date)));
    return Math.round(
      (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
        Date.UTC(first.getFullYear(), first.getMonth(), first.getDate())) /
        86400000
    );
  };
  const givenAt: number[] = Array(totals.length).fill(0);
  // A balance that changed nothing (one that matched) is as if not given.
  [...income, ...expenses]
    .filter(isCorrection)
    .flatMap(balanceStepsOf)
    .filter((step) => step.change !== 0)
    .forEach((step) => {
      const index = indexOf({ date: step.at });
      if (index >= 0 && index < totals.length) givenAt[index] = Math.max(givenAt[index], step.at);
    });
  const add = (tx: any, sign: number) => {
    if (tx.recurringTransactionId || isCorrection(tx) || isOlderCardBalance(tx)) return;
    const index = indexOf(tx);
    if (index >= 0 && index < totals.length && givenAt[index] && madeAt(tx) <= givenAt[index]) {
      totals[index] += sign * (Number(tx.amount) || 0);
    }
  };
  expenses.forEach((tx) => add(tx, 1));
  income.filter(isRefund).forEach((tx) => add(tx, -1));
  return totals.map(toCents);
};

/**
 * What each day spent from the start of a run up to (not including) its
 * `count`-th day, in order: everyday spending less refunds, as spentSince
 * counts it.
 */
const spentEachDay = (
  expenses: any[],
  start: { day: number; after: number },
  count: number,
  income: any[]
) => {
  // A refund takes back its own day's spending, down to nothing; what it
  // gives beyond that is new money that day (refundExcessEachDay, D16).
  const { spend, back } = everydayEachDay(expenses, start, count, income);
  return spend.map((value, index) => toCents(Math.max(value - back[index], 0)));
};

/**
 * Money in hand when no repeating pay is waiting (cashInHand gives null):
 * no pay is counted, so cash(t) only falls. P-5 (round 3, README §8.5,
 * decided 2026-12-21) replaces D23's 13-month window here: P is the end of
 * the planning period (planningPeriodEnd: today ⊕ 1 month, or the expected
 * income day when later) and the window is every day from today to it, so
 * H = P + 1 day; A is the lowest cash(t) in it, a real shortfall inside it
 * is Short (never clamped). Obligations in the two months after it are the
 * projected gap G = max(0, max(0, −min cash(t) over (P, P ⊕ 2 months]) −
 * max(0, −A)), shown on Plan only and never taken off A. With `later`, the bills and
 * entries of the months after this one are in it, on their days. SaveNow is
 * the month's saving, never more than the income received, never after it
 * was spent (SaveM + min(L, 0)) and never making anyone short (in hand less
 * DueBeforeP and Ahead); SaveHeld is less any of it taken out.
 */
export const cashWithoutPay = (
  income: any[],
  expenses: any[],
  now: Date,
  carried: Carried,
  saving: number,
  left: number,
  /** What is owed on the card (see cashInHand): a credit is not cash. */
  card = 0,
  /** The months after this one (see laterMonthsOf): their bills and entries. */
  later?: LaterMonth[],
  /** P-5: the day the next income is expected (the plan's), or null. */
  expected: number | null = expectedIncomeOn()
) => {
  const factor = 10 ** moneyDigits();
  const minor = (value: number) => Math.round(roundMoney(Number(value) || 0) * factor);
  const major = (value: number) => roundMoney(value / factor);
  const minorSum = (items: any[]) => items.reduce((total, tx) => total + minor(tx.amount), 0);
  const today = startOfDay(now);
  const tomorrow = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const parts = carryParts(income, expenses, carried, now);
  const arrived = income.filter((tx) => !isExpectedIncome(tx, now) && !isCorrection(tx));
  const saved = (tx: any) => !isOccurrence(tx) && !isCorrection(tx);
  // Spending held as still due (README D19 point 4) is owed, not paid.
  const paid = minorSum(expenses.filter((tx) => (saved(tx) && !isHeldDue(tx, now.getTime()) && tx.date < tomorrow) || isAutoPaid(tx, now.getTime())));
  const owes = (tx: any) => (isOccurrence(tx) ? !isAutoPaid(tx, now.getTime()) : saved(tx) && (tx.date >= tomorrow || isHeldDue(tx, now.getTime())));
  // Spending entered for a later month is in that month's list, on its day.
  const own = later ? expenses.filter((tx) => !isAheadDue(tx)) : expenses;
  const owing = [...own, ...(later ?? []).flatMap((month) => month.expenses)].filter(owes);
  const dayOf = (tx: any) => startOfDay(new Date(Number(tx.date)));
  const net = new Map<number, number>();
  let overdue = 0;
  for (const tx of owing) {
    const day = dayOf(tx);
    if (day < today) overdue += minor(tx.amount);
    else net.set(day, (net.get(day) ?? 0) - minor(tx.amount));
  }
  const known = startOfDay(new Date(now.getFullYear(), now.getMonth() + (later?.length ?? 0) + 1, 0));
  // P-5: the planning period, never past the last month given.
  const planEnd = planningPeriodEnd(today, expected);
  const payday = Math.min(planEnd, Math.max(known, today));
  const horizon = dayAfter(payday);
  const window = { horizon, ...runOf(today, horizon, payday, net, overdue) };
  // The two months after it (never past the D23 cap or the months given):
  // the lowest cash(t) there, less what is in hand, for the projected gap.
  const gapEnd = Math.min(plusMonths(payday, 2), dayAfter(plusMonths(today, 13), -1), Math.max(known, today));
  let beyond = window.run.length ? window.run[window.run.length - 1].amount : -overdue;
  let lowestBeyond = Infinity;
  for (const day of [...net.keys()].filter((d) => d > payday && d <= gapEnd).sort((a, b) => a - b)) {
    beyond += net.get(day)!;
    lowestBeyond = Math.min(lowestBeyond, beyond);
  }
  const dueFirst = minorSum(owing.filter((tx) => dayOf(tx) < payday));
  const credit = Math.max(-minor(card), 0);
  const inHand = minor(parts.known) + minorSum(arrived) + minor(correctionOf(income, expenses)) - paid - credit;
  const base = minorSum(arrived.filter((tx) => !isRefund(tx) && !isFromSavings(tx)).map(withShareAmount));
  const saveM = minor(saving);
  const savingNow = Math.max(
    Math.min(saveM, base, saveM + Math.min(minor(left), 0), Math.max(inHand - dueFirst - window.ahead, 0)),
    0
  );
  const savingHeld = Math.max(savingNow + minor(parts.lowS), 0);
  // Round 4 decision 3: the saving of income received that the caps could
  // not fund stays held too (never let go because of overspending).
  const behind = Math.max(Math.min(saveM, base) - savingNow, 0);
  // cash(t) for every day from today to H − 1: in hand, less the saving
  // held, less what is still to go out by then (overdue included).
  const cash: { day: number; amount: number }[] = [];
  let available = Infinity;
  // "Already overdrawn" is the bank below 0 (README §4.2), as cashInHand has it.
  const bankNow =
    inHand +
    Math.max(minor(card), 0) +
    minor(Math.max(parts.savings, 0)) +
    minor(parts.unconfirmed) -
    minor(parts.bridge);
  let runsOut: { date: number; overdrawn: boolean; name: string | null } | null =
    bankNow < 0 ? { date: today, overdrawn: true, name: null } : null;
  for (const point of window.run) {
    const amount = inHand - savingHeld - behind + point.amount;
    // A whole number of minor units: dividing is exact as it is written.
    cash.push({ day: point.day, amount: amount / factor || 0 });
    available = Math.min(available, amount);
    if (!runsOut && amount < 0) {
      const due = owing
        .filter((tx) => dayOf(tx) === point.day)
        .sort((a, b) => minor(b.amount) - minor(a.amount))[0];
      runsOut = { date: point.day, overdrawn: false, name: due ? String(due.description || due.name || "") : null };
    }
  }
  // P-5: the projected gap (Plan only, never taken off A).
  const lowAfter = lowestBeyond === Infinity ? Infinity : inHand - savingHeld - behind + lowestBeyond;
  const gap = Math.max(Math.max(-lowAfter, 0) - Math.max(-available, 0), 0);
  return {
    /** A: the lowest cash(t). */
    available: major(available),
    savingNow: major(savingNow),
    savingHeld: major(savingHeld),
    /** The saving of income received the caps could not fund, still held (round 4 decision 3). */
    savingBehind: major(behind),
    /** B: the bank now (README §3). */
    bank: major(bankNow),
    /** cash(t), from today to H − 1. */
    cash,
    /** P: the end of the planning period (P-5, planningPeriodEnd). */
    payday,
    /** H = P + 1 day (P-5). */
    horizon: window.horizon,
    /** P-5: the projected gap G after the planning period, and its last day. */
    gap: major(gap),
    gapUntil: gapEnd,
    /** DueBeforeP: what is owed and dated before P (overdue included). */
    dueFirst: major(dueFirst),
    /** Ahead: how far later obligations dip below cash(P − 1). */
    ahead: major(window.ahead),
    /** Short: how far A is below 0. */
    short: major(Math.max(-available, 0)),
    /** The first day cash(t) goes below 0, or `overdrawn`. */
    runsOut,
    // The parts of the money in hand, for How Today's lines (README D4:
    // its total is A whenever A is the smaller, as with pay; CUST-2).
    /** Gone out by today (spending entered, autopay taken). */
    paid: major(paid),
    /** Money from earlier months counted as cash (see carryParts). */
    carried: parts.known,
    /** Balances given this month. */
    correction: correctionOf(income, expenses),
    /** A credit on the card, left out of the cash (MR-69). */
    cardCredit: major(credit),
  };
};

/**
 * P-5 (round 3, README §8.5): for a budget with no repeating pay waiting at
 * all (cashInHand gives null), the planning period's end and the projected
 * gap after it, worked out exactly as Today's figure is (cashWithoutPay);
 * null when there is repeating pay (D23 applies unchanged). For Plan's line
 * and How Today's explanation.
 */
export const planningOf = (
  income: any[],
  expenses: any[],
  now: Date,
  carried: Carried,
  saving: number,
  left: number,
  card = 0,
  later?: LaterMonth[]
): { until: number; gap: number; gapUntil: number } | null => {
  if (cashInHand(income, expenses, now, carried, { saving, left, later, card })) return null;
  const w = cashWithoutPay(income, expenses, now, carried, saving, left, card, later);
  return { until: w.payday, gap: w.gap, gapUntil: w.gapUntil };
};

/**
 * What can be spent today in the current month.
 *
 * The plan: what the month has left after bills (and the monthly saving),
 * spread evenly over the days that remain, today included.
 *
 * Money that has not arrived yet is not spendable, though. When part of the
 * month's income has come in and more is expected on a later day (a second
 * paycheck), today's amount is also held to what is really in hand: income
 * received so far, less everything spent, less the bills that fall due
 * before the next payday, spread over the days until that payday. The lower
 * of the two is used, so the plan is never exceeded and a bill due before
 * payday is never left short. `waiting` describes that next payday.
 *
 * The monthly saving (`saving`, already taken off `left`) is shared out
 * between the month's paychecks by size: pay received so far keeps back its
 * part of the saving from what is in hand, and the rest is planned from the
 * pay still to come. So setting a saving lowers today's amount at once,
 * whether the month is paid once or every two weeks.
 *
 * Income counts as received once it is saved (ticked or entered). In a
 * budget kept since before income was confirmed, repeating income dated
 * before the changeover also counts once its day has come (see
 * recurring.ts). Returns null when the month has nothing left to give.
 */
export const spendableToday = (
  income: any[],
  expenses: any[],
  left: number,
  now: Date,
  /** The budget was already in use before this month (see summarizeMonth). */
  usedBefore = false,
  /** The monthly saving included in `left`. */
  saving = 0,
  /** Money from earlier months in the budget's history (see cashInHand). */
  carried: Carried = 0,
  /** The months after this one, so payday protection runs past month end
   * (see laterMonthsOf, cashInHand). */
  later?: LaterMonth[],
  /** What is owed on the card now (creditCard.cardOwed): a credit is not
   * cash for bank bills (MR-69). */
  card = 0
) => {
  const today = startOfDay(now);
  const spentToday = spentTodayOf(income, expenses, now);
  const pool = toCents(left + spentToday);
  // Nothing left for the month: no daily number ("over by" or "into your
  // savings by" instead), unless pay is still to come and the money runs
  // out before it by more than that. Then the deeper shortfall, short until
  // payday, is shown, never hidden behind a smaller "over by" (README 4.2,
  // MR-10), with nothing to spend today.
  const monthOver = pool <= 0 || left < 0;
  const cash = cashInHand(income, expenses, now, carried, { saving, left, later, card });
  // With no repeating pay: A over the D23 window (README §4.2), P the 1st of
  // next month. Below 0 it is "short until P", as with pay (README §4.2,
  // P5: a shortfall is never hidden).
  const inHandNow = cash ? null : cashWithoutPay(income, expenses, now, carried, saving, left, card, later);
  const heldWithoutPay =
    inHandNow && toCents(inHandNow.available) < 0
      ? { inHand: 0, short: toCents(-inHandNow.available), until: inHandNow.payday }
      : null;
  const overBy = shortfallOf(left, saving)?.amount ?? 0;
  if (monthOver && !(cash && cash.short > overBy) && !(heldWithoutPay && heldWithoutPay.short > overBy)) return null;

  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = lastDay - now.getDate() + 1;
  // How the day's amount is reached, for the screen to spell out.
  const fromMonth = { kind: "month" as const, pool, days: daysLeft };
  // With no repeating pay, How Today's total is A whenever A is the
  // smaller of A and L, or nothing is in hand (README D4, D23 point 5), as
  // it is with pay below: line by line, the money in hand less DueBeforeP,
  // Ahead and the saving held, which add up to A (check H). Otherwise the
  // month's (CUST-2, CUST-11).
  const withoutPayBasis = () => {
    if (!inHandNow) return fromMonth;
    const available = toCents(inHandNow.available);
    if (!(available < toCents(left) || available <= 0)) return fromMonth;
    const tomorrow = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    const arrivedNow = income.filter((tx) => !isExpectedIncome(tx, now) && !isCorrection(tx));
    return {
      kind: "hand" as const,
      pool: toCents(available + spentToday),
      days: daysLeft,
      /** P: the end of the planning period (README §4.2, P-5). */
      until: inHandNow.payday,
      /** The run-out day How Today shows when short (README §4.2). */
      runsOut: inHandNow.runsOut,
      received: toCents(sumOf(arrivedNow.filter((tx) => !isFromSavings(tx) && !isRefund(tx)))),
      refunds: toCents(sumOf(arrivedNow.filter(isRefund))),
      takenOut: toCents(sumOf(arrivedNow.filter(isFromSavings))),
      moved: toCents(sumOf(expenses.filter((tx) => isSavingsMove(tx) && Number(tx.date) < tomorrow))),
      carried: inHandNow.carried,
      paidBefore: toCents(inHandNow.paid - spentToday),
      dueFirst: toCents(inHandNow.dueFirst),
      ahead: inHandNow.ahead,
      correction: inHandNow.correction,
      saving: toCents(inHandNow.savingHeld + inHandNow.savingBehind),
      cardCredit: inHandNow.cardCredit,
    };
  };
  if (monthOver && heldWithoutPay)
    // The month is over and the money runs out deeper still: the deeper
    // shortfall is shown, short until P, with nothing to spend today.
    return {
      perDay: 0,
      spentToday,
      left: toCents(-spentToday),
      waiting: null,
      held: heldWithoutPay,
      basis: withoutPayBasis(),
      roll: null,
      share: 0,
    };

  // What is not spent one day rolls into the next: see `rolling`.
  const start = countStart(income, expenses, now, usedBefore);
  const daysBetween = (from: number, to: number) =>
    Math.round((to - from) / 86400000);
  const monthDay = daysBetween(start.day, today) + 1;
  const monthAdjust = adjustEachDay(income, expenses, start, monthDay);
  const monthArrive = arrivalsEachDay(income, start, monthDay, start.day, now, expenses);
  const monthTaken = takenEachDay(income, start, monthDay, now);
  // Income nobody planned for that has not come in: dated after today, or
  // entered ahead and not confirmed yet. It counts from its own day (see
  // isUnplanned), once it is there.
  const arrivesLater = sumOf(
    income.filter((tx) => isUnplanned(tx, start.day) && isExpectedIncome(tx, now))
  );
  const monthEarly = spentBeforeBalance(income, expenses, start, monthDay);
  const month = rolling({
    // Today's spending entered before a balance given today is part of the
    // money the day began with, as the earlier days' spending is.
    money:
      pool +
      spentSince(expenses, start, today, income) +
      (monthEarly[monthDay - 1] ?? 0) -
      sumOfNumbers(monthAdjust) -
      sumOfNumbers(monthArrive) -
      sumOfNumbers(monthTaken) -
      arrivesLater,
    days: lastDay - new Date(start.day).getDate() + 1,
    dayNumber: monthDay,
    spentBefore: spentSince(expenses, start, today, income),
    daily: spentEachDay(expenses, start, monthDay - 1, income),
    adjust: monthAdjust,
    arrive: monthArrive,
    taken: monthTaken,
    early: monthEarly,
  });
  const plan = month.amount;

  // The money in hand is shared out from the day the last paycheck came
  // in (or from the start of the count, when none has this month) up to
  // the day before the next payday. Starting it earlier would share a
  // paycheck out over days that had already passed, and hand those days
  // back as "rolled over": today would jump on payday and later days
  // would pay for it. Only a paycheck restarts it (repeating income that
  // has arrived), never a refund, a correction or a one-off sum, so a
  // small refund cannot reshuffle the days.
  const isPay = (tx: any) =>
    (!!tx.recurringTransactionId || isOccurrence(tx)) &&
    !isExpectedIncome(tx, now) &&
    !isCorrection(tx) &&
    !isRefund(tx);
  const lastPayday = Math.max(
    0,
    ...income
      .filter((tx) => isPay(tx) && startOfDay(new Date(tx.date)) <= today)
      .map((tx) => startOfDay(new Date(arrivedOn(tx))))
  );
  // Pay that went late (due by today and not ticked: D1) moves P later, so
  // the money in hand is shared again from its due day over the longer run
  // (README §5.1, a re-spread; examples E8 and E48: nothing is carried in).
  const lateFrom = Math.max(
    0,
    ...income
      .filter(
        (tx) =>
          (!!tx.recurringTransactionId || isOccurrence(tx)) &&
          !isCorrection(tx) &&
          !isRefund(tx) &&
          !isFromSavings(tx) &&
          isExpectedIncome(tx, now) &&
          startOfDay(new Date(tx.date)) <= today
      )
      .map((tx) => startOfDay(new Date(tx.date)))
  );
  const restart = Math.max(lastPayday, lateFrom);
  const runStart = restart > start.day ? { day: restart, after: 0 } : start;
  // Pay and one-off income received so far: money taken out of the
  // savings jar, refunds and balances given are not income.
  const received = sumOf(
    income.filter(
      (tx) => !isExpectedIncome(tx, now) && !isCorrection(tx) && !isFromSavings(tx) && !isRefund(tx)
    )
  );

  /**
   * One pay period, from the last payday (or the start of the count) to
   * `periodEnd` (the next payday, or the month's end after its last pay),
   * with `moneyNow` in hand this morning (balances given during the period
   * are taken back out of it and applied on their days). A payday that starts it brings what the
   * last pay period left over with it. That leftover is not shared out over
   * the new period: like any day's, it rolls into payday in full, and the
   * days get their share of the new pay alone. The new pay's part is the
   * pay that came that day, less the bills that fall in the period (paid or
   * not) and the part of the saving it keeps back (`keptFrom`); the rest of
   * the money is what was left over, but never more than the day before
   * payday really had left at its end. Spending that ran ahead of the last
   * pay (nothing left over) is shared out kindly over the period, as is
   * everything when the new pay cannot cover its own bills. A balance given
   * on payday or after is applied on its day (see `rolling`), leaving what
   * was carried in place.
   */
  const payPeriod = (moneyNow: number, periodEnd: number) => {
    // Balances given during the period are applied on their days, so they
    // are not part of the money it started with.
    const runDay = daysBetween(runStart.day, today) + 1;
    const runAdjust = adjustEachDay(income, expenses, runStart, runDay);
    const runArrive = arrivalsEachDay(income, runStart, runDay, start.day, now, expenses);
    const runTaken = takenEachDay(income, runStart, runDay, now);
    const runEarly = spentBeforeBalance(income, expenses, runStart, runDay);
    const runDaily = spentEachDay(expenses, runStart, runDay - 1, income);
    const runMoney =
      moneyNow + (runEarly[runDay - 1] ?? 0) - sumOfNumbers(runAdjust) - sumOfNumbers(runArrive) - sumOfNumbers(runTaken);
    const carriedIn = (() => {
      // (A payday counted from a later day, as legacy pay ticked early can
      // be, has no day before it gone by yet: nothing carried.)
      if (!(lastPayday > start.day) || lastPayday > today || runStart.day !== lastPayday) return 0;
      // Of the money, what a balance given that day changed is applied on
      // the day itself (see `adjust`), not counted as left over.
      const pay = sumOf(
        income.filter((tx) => isPay(tx) && startOfDay(new Date(arrivedOn(tx))) === lastPayday)
      );
      if (pay <= 0) return 0;
      // What the day before payday showed as left rolls in whole, as any
      // day's does ("what you don't spend rolls into tomorrow"): payday never
      // shows less than the day before, even when the new pay cannot cover
      // its own bills. Held to the money there is.
      const before = readingOn(income, expenses, left, new Date(lastPayday - 1), usedBefore, saving, carried, later, card);
      return toCents(Math.min(runMoney, before.allowance - before.spent));
    })();
    const run = rolling({
      money: runMoney,
      days: daysBetween(runStart.day, periodEnd),
      dayNumber: runDay,
      spentBefore: sumOfNumbers(runDaily),
      carriedIn,
      daily: runDaily,
      adjust: runAdjust,
      arrive: runArrive,
      taken: runTaken,
      early: runEarly,
    });
    return { ...run, carriedIn, days: { daily: runDaily, early: runEarly, adjust: runAdjust, arrive: runArrive, taken: runTaken, number: runDay } };
  };
  const monthDays = {
    daily: spentEachDay(expenses, start, monthDay - 1, income),
    early: monthEarly,
    adjust: monthAdjust,
    arrive: monthArrive,
    taken: monthTaken,
    number: monthDay,
  };

  /**
   * The even spread that checks every deadline (README §5.1, D13), for a
   * run that began on its day 0 with ρ = `carriedIn` kept whole. Worked in
   * minor units. Its share `s` is exact and set only when the run
   * re-spreads: on its first day, when new money comes in (income nobody
   * planned for, a refund beyond its day's spending, a balance above the
   * entries: ρ = what earlier days left, kept whole), and the day after
   * spending passed the day's amount by a minor unit or more, or when a
   * balance below the entries takes more than earlier days left (ρ = 0):
   *   s = min over t in [that day, H − 1] of (cash then(t) − ρ) ÷ (t − that day + 1)
   * Between re-spreads, what a day leaves rolls into the next in full. So
   * today's amount is min over t of cash(t) − s × (t − today): after it,
   * every later day can still have `s` and every bill up to the horizon is
   * funded on its day. cash then(t) is cash(t) now with what went out or
   * came in since put back. Below zero: short.
   */
  const deadlineRun = (
    carriedIn: number,
    data: { daily: number[]; early: number[]; adjust: number[]; arrive: number[]; taken?: number[]; number: number },
    series: { day: number; amount: number }[]
  ) => {
    if (!series.length) return null;
    const unit = 10 ** moneyDigits();
    const units = (value: number) => Math.round(roundMoney(Number(value) || 0) * unit);
    const k = Math.max(data.number - 1, 0);
    // (cash(t) is a whole number of minor units: no rounding needed.)
    const now = series.map((point) => Math.round(point.amount * unit));
    // Each point's day, counted from the first (today): consecutive days but
    // for P-5's planning period, whose later points are its bill days only.
    const stepOf = series.map((point) => Math.round((point.day - series[0].day) / 86400000));
    // Cash at the start of each day of the run, as an offset from cash now.
    const back: number[] = Array(k + 1).fill(0);
    const takenOn = (i: number) => units(data.taken?.[i] ?? 0);
    back[k] = -units(data.arrive[k] ?? 0) - takenOn(k) - units(data.adjust[k] ?? 0) + units(data.early[k] ?? 0) + units(spentToday);
    for (let i = k - 1; i >= 0; i--) {
      back[i] = back[i + 1] - units(data.arrive[i] ?? 0) - takenOn(i) - units(data.adjust[i] ?? 0) + units(data.daily[i] ?? 0);
    }
    const shareFrom = (i: number, offset: number, rho: number): number => {
      let share = Infinity;
      now.forEach((value, index) => {
        share = Math.min(share, (value + offset - rho) / (k - i + stepOf[index] + 1));
      });
      // Rollover is kept whole only within the deadlines; when they cannot
      // keep it, what is there is shared kindly over the days, as after an
      // overspend (ρ = 0).
      if (share < 0 && rho > 0) return shareFrom(i, offset, 0);
      return Math.max(share, 0);
    };
    const allowanceFrom = (i: number, offset: number, share: number) => {
      let low = Infinity;
      now.forEach((value, index) => {
        low = Math.min(low, value + offset - share * (k - i + stepOf[index]));
      });
      return low;
    };
    const half = 0.5;
    let share = 0;
    let amount = 0;
    let planned = 0;
    let behind = false;
    for (let i = 0; i <= k; i++) {
      let offset = back[i];
      const arrived = units(data.arrive[i] ?? 0);
      offset += arrived;
      if (i === 0) {
        const rho = Math.max(units(carriedIn), 0);
        share = shareFrom(0, offset, rho);
        amount = allowanceFrom(0, offset, share);
        planned = share;
      } else if (behind) {
        // Spending passed yesterday's amount: what is left is shared
        // kindly over the days from today on (ρ = 0).
        share = shareFrom(i, offset, 0);
        amount = allowanceFrom(i, offset, share);
      } else if (arrived > 0) {
        // New money, from its own day on; what earlier days left stays whole.
        const rho = Math.max(amount - share, 0);
        share = shareFrom(i, offset, rho);
        amount = allowanceFrom(i, offset, share);
        planned = share;
      }
      behind = false;
      // Taken out of savings this day: into the day whole (see takenEachDay).
      const taken = takenOn(i);
      if (taken) {
        offset += taken;
        amount += taken;
      }
      // A balance given this day, after what the day had spent by then.
      const early = units(data.early[i] ?? 0);
      const change = units(data.adjust[i] ?? 0);
      if (early || change) {
        amount -= early;
        offset += change - early;
        if (change > 0) {
          const rho = Math.max(amount - share, 0);
          share = shareFrom(i, offset, rho);
          amount = allowanceFrom(i, offset, share);
          planned = share;
        } else if (change < 0) {
          amount += change;
          if (amount - share < -half) {
            share = shareFrom(i, offset, 0);
            amount = allowanceFrom(i, offset, share);
          }
        }
      }
      if (i === k) break;
      amount -= units(data.daily[i] ?? 0) - early;
      if (amount < -half) behind = true;
      else amount += share;
    }
    // Half away from zero (README §5.3), on the exact figure: the shares
    // are added up in floating point, so a figure that is exactly half a
    // unit can come out a hair under it; read to a millionth of a unit
    // first, as roundMoney does.
    const rounded = Math.sign(amount) * Math.round(Number(Math.abs(amount).toFixed(6)));
    return { amount: roundMoney(rounded / unit), share: share / unit, planned: planned / unit };
  };
  /** The lowest of today's candidate amounts, with how it is made up. */
  const lowest = (
    options: { amount: number; share: number; roll: { each: number; rolledOver: number } | null }[]
  ) =>
    options.reduce((best, option) => (toCents(option.amount) < toCents(best.amount) ? option : best));
  const half = 0.5 / 10 ** moneyDigits();
  const fromDeadlines = (deadline: { amount: number; planned: number } | null) => {
    if (!deadline) return null;
    const amount = Math.max(deadline.amount, 0);
    const rolledOver = amount - deadline.planned;
    return {
      amount,
      share: deadline.planned,
      roll: rolledOver > half ? { each: deadline.planned, rolledOver } : null,
    };
  };

  if (!cash) {
    const nextMonthStart = startOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 1));
    // After the month's last payday, all of its pay is in: what is left is
    // shared from that payday to the month's end, as each pay period is,
    // so that pay is not handed out all at once on its day. Otherwise (no
    // payday this month since the count began) the month's plan decides.
    const last =
      lastPayday > start.day && lastPayday <= today
        ? payPeriod(
            Math.max(pool + spentSince(expenses, runStart, today, income), 0),
            startOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 1))
          )
        : null;
    // Never more than the money in hand (README §5.4: today ≤ min(L, A)),
    // and every deadline up to the horizon funded (D13, D23: P is the 1st
    // of next month, no pay is counted, and the window runs as far as the
    // money keeps falling, up to the cap).
    const run = last ?? month;
    // With no pay to come the money is shared over the days up to the
    // month's last day, as the month's plan shares it (E80), and every bill
    // of the planning period after it (P-5, round 3: Π runs to P, today ⊕ 1
    // month or the expected income day) is a deadline of the even spread
    // (D13) on its own day: the days before it can each still have the
    // share and the bill is funded when it comes, without a cliff. Money no
    // bill needs is not spread past the month. Today is never more than A
    // below either, so spending what is shown day after day leaves every
    // cash(t) in Π at 0 or more (README §5.4).
    const points = inHandNow!.cash;
    const deadline = fromDeadlines(
      deadlineRun(
        last ? last.carriedIn : 0,
        last ? last.days : monthDays,
        points.filter((point, index) => point.day < nextMonthStart || (index > 0 && point.amount < points[index - 1].amount))
      )
    );
    const picked = lowest([
      { amount: run.amount, share: run.each, roll: run.roll },
      ...(deadline ? [deadline] : []),
    ]);
    // Never more than the month has left either (README §5.4: today ≤
    // min(L, A)). A take-out counts in full on its day (the user's rule of
    // 2026-12-26) while an overspent month spreads its deficit thin, so the
    // run alone can give more than the whole month holds.
    const amount = Math.max(Math.min(picked.amount, toCents(inHandNow!.available + spentToday), pool), 0);
    return {
      perDay: amount,
      spentToday,
      // To the cent, as shown: spending exactly the amount on screen
      // leaves 0, not a sliver below it that reads "over by $0.00".
      left: toCents(toCents(amount) - spentToday),
      waiting: null,
      /** Short until P with no repeating pay (A < 0), else null. */
      held: heldWithoutPay,
      basis: withoutPayBasis(),
      roll: picked.roll,
      share: picked.share,
    };
  }

  const { next, paid, dueFirst, arriving, dueByThen, days } = cash;
  // The saving held now (SaveNow) and once the pay on P is in: the shares
  // of income received (see cashInHand). A later paycheck's share is never
  // held now; bills come before saving.
  const savingNow = cash.saving;
  const savingAfter = cash.savingAfter;
  // A, as it stood this morning: today's spending is taken off further down.
  const inHand = toCents(cash.available + spentToday);
  const hand = payPeriod(
    Math.max(inHand + spentSince(expenses, runStart, today, income), 0),
    cash.payday
  );
  const limit = hand.amount;
  // Every deadline up to the horizon (D13): never more than leaves each
  // later day its share and each bill funded on its day.
  const deadline = fromDeadlines(deadlineRun(hand.carriedIn, hand.days, cash.cash));
  // The lowest of the month plan, the money in hand until payday and the
  // deadlines; either way never more than is in hand (README §5.4: today's
  // left ≤ min(L, A); a refund first makes up a shortfall, MR-09). Nothing
  // when the month is over (only the shortfall is shown).
  const picked = lowest([
    { amount: plan, share: month.each, roll: month.roll },
    ...(deadline ? [deadline] : [{ amount: limit, share: hand.each, roll: hand.roll }]),
  ]);
  // Never more than the month has left either (README §5.4, as above).
  const perDay = monthOver ? 0 : Math.max(Math.min(picked.amount, inHand, pool), 0);

  // What will be in hand once that pay arrives. Never more than the
  // month's plan.
  const afterPayInHand = toCents(cash.afterPayday - savingAfter);
  const afterPay = Math.max(toCents(Math.min(afterPayInHand, left)), 0);
  // Pay and one-off income received, refunds, money taken out of savings
  // and moved into it, each on its own line of the breakdown (MR-20).
  const tomorrow = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const arrivedNow = income.filter((tx) => !isExpectedIncome(tx, now) && !isCorrection(tx));
  const waitingInHand = Math.max(toCents(inHand - spentToday), 0);
  return {
    perDay,
    spentToday,
    left: toCents(toCents(perDay) - spentToday),
    /** What is in hand until P and how far short (the same as `waiting`'s). */
    held: { inHand: waitingInHand, short: Math.max(toCents(spentToday - inHand), 0), until: cash.payday },
    roll: picked.roll,
    // The day's own share in that run; the amount less this is what
    // earlier days added (or, after overspending, took away).
    share: picked.share,
    // What How Today and the first-number slide total (D4, README §6): the
    // money until payday (A) whenever it is below the month figure (L), or
    // nothing is in hand; the month's otherwise. Either way the same as
    // "Can I afford it?" allows.
    basis:
      toCents(inHand - spentToday) < toCents(left) || toCents(inHand - spentToday) <= 0
        ? {
            kind: "hand" as const,
            pool: inHand,
            days,
            received: toCents(received),
            refunds: toCents(sumOf(arrivedNow.filter(isRefund))),
            takenOut: toCents(sumOf(arrivedNow.filter(isFromSavings))),
            moved: toCents(sumOf(expenses.filter((tx) => isSavingsMove(tx) && Number(tx.date) < tomorrow))),
            carried: cash.carried,
            paidBefore: toCents(paid - spentToday),
            dueFirst: toCents(dueFirst),
            ahead: cash.ahead,
            correction: cash.correction,
            // The month's saving held in A: the funded part and the part
            // not funded yet (round 4 decision 3), so the lines add up to A.
            saving: toCents(savingNow + cash.savingBehind),
            cardCredit: cash.cardCredit,
          }
        : fromMonth,
    waiting: {
      // What is in hand until that payday, after bills due before it.
      inHand: Math.max(toCents(inHand - spentToday), 0),
      // How far spending has run past what is in hand; 0 when it has not.
      short: Math.max(toCents(spentToday - inHand), 0),
      afterPay,
      // The parts those figures are made of.
      received: toCents(received),
      carried: cash.carried,
      paid: toCents(paid),
      dueFirst: toCents(dueFirst),
      arriving: toCents(arriving),
      dueByThen: toCents(dueByThen),
      correction: cash.correction,
      // The saving kept back from pay so far, and once the next pay is in.
      saving: savingNow,
      /** SaveNow (README §3): the saving from pay received, before any of it is taken out. */
      savingShares: cash.savingNow,
      savingAfter,
      // The month's plan is the lower limit on what is left after that pay.
      afterPayCapped: afterPayInHand > left,
      // The payday after that one, when there is one.
      laterDate: cash.laterDate,
      name: next.description as string,
      amount: Number(next.amount) || 0,
      /** The day it was planned for. */
      date: next.date as number,
      /** Planned for a day that has come or gone, and not confirmed. */
      late: cash.late,
      /** The day the money in hand is counted up to (P). */
      until: cash.payday,
      /** H: how far ahead bills are held for (README §4.2). */
      horizon: cash.horizon,
      /** Held for later bills that later pay can't cover (Ahead). */
      ahead: cash.ahead,
      /** A, signed: below 0 when short. */
      available: cash.available,
      /** cash(t) from today to H − 1 (see cashInHand). */
      cash: cash.cash,
      /** The shares of income received that the caps could not hold. */
      savingBehind: cash.savingBehind,
      /** B: the bank now. */
      bank: cash.bank,
      /** The first day the money runs out, or already overdrawn. */
      runsOut: cash.runsOut,
    },
  };
};

/**
 * How a month with less than nothing left is described, or null when it has
 * something left. Spending that has only eaten into the monthly saving is
 * "into your savings by" that much. A month that is over even without the
 * saving is "over by" the overspend alone: the saving that could not be
 * made is not added on top. The card, the widget, reminders and the balance
 * screen all say it this way.
 */
export const shortfallOf = (left: number, saving: number) => {
  if (left >= 0) return null;
  const withoutSaving = toCents(left + Math.max(saving, 0));
  return saving > 0 && withoutSaving >= 0
    ? { intoSavings: true, amount: toCents(-left) }
    : { intoSavings: false, amount: toCents(-withoutSaving) };
};

/**
 * Everything the Budget card shows for the month `now` is in, from the
 * saved data. The one place this is put together, so the card, the widget,
 * reminders and corrections cannot disagree.
 */
export const monthFigures = (
  entries: any[],
  recurringTransactions: any[],
  /** The monthly saving: one amount, or the budget's plan by month. */
  goal: GoalSource,
  now: Date,
  /**
   * Money from earlier months in the budget's history: the split
   * (savings.carryOf), or carryInto's total alone, which is then split
   * from the history here (savings.carryFromHistory).
   */
  carried: Carried = 0
) => {
  const transactions = countedEntries(onTheirDays(entries)); // on their own days (MR-59); held duplicates count nothing (round 3)
  const month = summarizeMonth(
    transactions,
    recurringTransactions,
    now.getFullYear(),
    now.getMonth(),
    { now }
  );
  const carry = isCarry(carried)
    ? carried
    : carryFromHistory(transactions, recurringTransactions, goal, now, Number(carried) || 0);
  const parts = carryParts(month.income, month.expenses, carry, now);
  // The monthly saving is kept back first, like a bill.
  const amount = goalIn(goal, now);
  const saving = keptBack(amount, month.savingBase);
  // L (README §4.1): the month, less its saving, plus rollover R.
  const left = toCents(month.totalIncome - month.totalExpenses - saving + parts.rollover);
  // The next months, so payday protection runs past month end (D2).
  const later = laterMonthsOf(transactions, recurringTransactions, (date) => goalIn(goal, date), now);
  // What is owed on the card: a credit on it is not cash (MR-69).
  const card = cardOwed(transactions, recurringTransactions, now).owed;
  const today = spendableToday(month.income, month.expenses, left, now, month.usedBefore, saving, carry, later, card);
  // SaveHeld: the saving held now, as Today holds it (README §3).
  const cash = today?.waiting ? null : cashInHand(month.income, month.expenses, now, carry, { saving, left, later, card });
  const without = today?.waiting || cash ? null : cashWithoutPay(month.income, month.expenses, now, carry, saving, left, card, later);
  const savingHeld = today?.waiting ? today.waiting.saving : cash ? cash.saving : without!.savingHeld;
  // SaveNow: the saving from income received so far, before take-outs.
  const savingNow = today?.waiting ? today.waiting.savingShares : cash ? cash.savingNow : without!.savingNow;
  // The saving held in A but not funded yet (round 4 decision 3, README §3).
  const savingBehind = today?.waiting ? today.waiting.savingBehind : cash ? cash.savingBehind : without!.savingBehind;
  // B, the bank now (README §3), from the same place.
  const bank = today?.waiting ? today.waiting.bank : cash ? cash.bank : without!.bank;
  const savingsTotal = toCents(Math.max(parts.savings, 0) + savingHeld);
  // A, signed (README §4.2), from the same place as Today's.
  const available = today?.waiting ? today.waiting.available : cash ? cash.available : without!.available;
  // "Can I afford it?" (README §6): most = max(0, min(L, A)), exact.
  const most = Math.max(toCents(Math.min(left, available)), 0);
  return {
    month,
    saving,
    left,
    later,
    today,
    /** Money from earlier months, split (see Carry). */
    carry,
    /** R: rollover inside L; below zero, Behind. "Set savings to an
     * amount" moves its difference to or from R (README D18): it is saved
     * as a move this month, so it is in L as such and counted in R here. */
    rollover: toCents(parts.rolloverShown - setMovesThrough(month.income, month.expenses, now)),
    /** S: protected savings now (below zero only while this month's saving is taken out). */
    savings: parts.savings,
    /** U: automatic-only months waiting for a balance (D14). */
    unconfirmed: parts.unconfirmed,
    /** LB: legacy savings still counted as cash this month (§10). */
    bridge: parts.bridge,
    /** SaveHeld: this month's saving held so far. */
    savingHeld,
    /** SaveNow: this month's saving from income received, before take-outs (README §3). */
    savingNow: toCents(savingNow),
    /**
     * SaveBehind: the saving of income received that the caps could not
     * fund (unfunded). Held in A all the same (round 4 decision 3): it can
     * never be taken out, and it lapses at month end (D9: "behind").
     */
    savingBehind: toCents(savingBehind),
    /** Round 4 decision 2: overdue income, in no total ("Pay not received yet"). */
    overdueIncome: month.overdueIncome,
    /** The savings total (D9): max(S, 0) + SaveHeld; only this can be taken out. */
    savingsTotal,
    /** B: the bank now (README §3). */
    bank,
    /**
     * Round 4 decision 5 (the user's, 2026-12-24): the savings are more than
     * the bank holds (max(S, 0) + SaveHeld > max(B, 0)). A notice only
     * ("Review savings", opening D18's "Set savings to an amount"); the
     * savings are never lowered on their own and no shortfall is hidden.
     */
    reviewSavings: toCents(savingsTotal - Math.max(bank, 0)) > 0,
    /** C: what is owed on the card now (below zero, a credit). */
    card,
    /** A: left to spend until payday, signed (below zero: short). */
    available,
    /** The most "Can I afford it?" allows: max(0, min(L, A)). */
    most,
    /**
     * P-5: with no repeating pay, the planning period's end (P) and the
     * projected gap after it (Plan only, never taken off A); null otherwise.
     */
    planning: without ? { until: without.payday, gap: without.gap, gapUntil: without.gapUntil } : null,
  };
};

/**
 * monthOnDays for the entries as monthFigures reads them (the same
 * preparation: entries on their own days, held duplicates counting nothing,
 * the carry split, this month's goal): for the chart where monthFigures'
 * figures are used (the money validation's adapter). useBudgetMonth builds
 * its own from the same pieces it gives the chart.
 */
export const monthOnDaysFor = (
  entries: any[],
  recurringTransactions: any[],
  goal: GoalSource,
  now: Date,
  carried: Carried = 0
): MonthOnDay => {
  const transactions = countedEntries(onTheirDays(entries));
  const carry = isCarry(carried)
    ? carried
    : carryFromHistory(transactions, recurringTransactions, goal, now, Number(carried) || 0);
  return monthOnDays(transactions, recurringTransactions, goalIn(goal, now), carry, now);
};

/**
 * A day that has gone by, as it stood at the end of that day: the amount
 * there was to spend on it (with what had rolled over by then) and what was
 * spent. Worked out by the same function as today's, from the same entries,
 * leaving out what came later: everyday spending on later days, and
 * corrections made since.
 */
export const readingOn = (
  income: any[],
  expenses: any[],
  left: number,
  day: Date,
  usedBefore = false,
  /** The monthly saving included in `left`. */
  saving = 0,
  /** Money from earlier months in the budget's history (see cashInHand). */
  carried: Carried = 0,
  /** The months after this one (see laterMonthsOf). */
  later?: LaterMonth[],
  /** What is owed on the card (see spendableToday). */
  card = 0
): {
  allowance: number;
  spent: number;
  logged: boolean;
  rolledOver: number;
  /** Short before payday that day, as Today showed it (0 when not short). */
  short: number;
  /** P, the payday it was short until; null when it was not short. */
  until: number | null;
} => {
  const dayStart = startOfDay(day);
  const next = startOfDay(
    new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  );
  const dayOf = (tx: any) => startOfDay(new Date(tx.date));
  const everyday = (tx: any) =>
    !tx.recurringTransactionId && !isCorrection(tx) && !isOccurrence(tx);
  const laterCorrection = (tx: any) => isCorrection(tx) && dayOf(tx) >= next;
  // Spending dated after the day and entered after it too: not known then.
  // One entered ahead (rent put in on the 1st for the 10th) was already
  // part of that day's figures, so it stays.
  const laterSpending = (tx: any) =>
    everyday(tx) && dayOf(tx) >= next && !(Number(tx.createdAt) < next);
  // Income or a refund entered after the day, by hand (not pay that was
  // expected and confirmed later, which was counted as on its way): not
  // known then either.
  const laterIncome = (tx: any) =>
    everyday(tx) && Number(tx.createdAt) >= next;
  // Repeating pay or a bill ticked after the day, saved on a day other than
  // the one it was due (`scheduledFor`): on the day, it was still on its
  // way, due on its own day. Pay due later than the day goes back to that
  // day; a bill goes back to being one still to pay, due on its day.
  const asThen = (tx: any) => {
    const due = Number(tx.scheduledFor);
    if (
      !tx.recurringTransactionId ||
      !(due > 0) ||
      !(Number(tx.createdAt) >= next) ||
      startOfDay(new Date(due)) === dayOf(tx)
    ) {
      return tx;
    }
    if (tx.type === "income") {
      if (due >= next) return { ...tx, date: due };
      // Pay due by the day and ticked only after it: that day it was late,
      // not received (README §5.5: past days stay as they were shown,
      // MR-42). Pay from before confirming began counted from its own day.
      if (arrivedOn(tx) === due) return { ...tx, date: due };
      return { ...tx, id: `projected-then-${tx.id}`, date: due, awaitsConfirming: true };
    }
    return { ...tx, id: `projected-then-${tx.id}`, date: due };
  };

  // A balance given later may hold steps given by the day (an earlier
  // balance it replaced): those were known then, and stay, as a balance of
  // their own given when the last of them was.
  const knownThen = [...income, ...expenses].filter(laterCorrection).flatMap((tx) => {
    const steps = balanceStepsOf(tx).filter((step) => step.at < next);
    if (!steps.length) return [];
    const total = toCents(steps.reduce((sum, step) => sum + step.change, 0));
    const last = steps[steps.length - 1];
    return [
      {
        ...tx,
        type: total >= 0 ? "income" : "expense",
        amount: Math.abs(total),
        date: last.at,
        createdAt: last.at,
        balanceSteps: writeBalanceSteps(steps.slice(0, -1)),
      },
    ];
  });
  const leftThen = toCents(
    left -
      correctionOf(income.filter(laterCorrection), expenses.filter(laterCorrection)) +
      correctionOf(
        knownThen.filter((tx) => tx.type === "income"),
        knownThen.filter((tx) => tx.type === "expense")
      ) +
      sumOf(expenses.filter(laterSpending)) -
      sumOf(income.filter(laterIncome))
  );
  const reading = spendableToday(
    [
      ...income.filter((tx) => !laterCorrection(tx) && !laterIncome(tx)).map(asThen),
      ...knownThen.filter((tx) => tx.type === "income"),
    ],
    [
      ...expenses.filter((tx) => !laterCorrection(tx) && !laterSpending(tx)).map(asThen),
      ...knownThen.filter((tx) => tx.type === "expense"),
    ],
    leftThen,
    new Date(next - 1),
    usedBefore,
    saving,
    carried,
    later,
    card
  );
  const spentThatDay = sumOf(
    expenses.filter((tx) => everyday(tx) && dayOf(tx) === dayStart)
  );
  // "Short X until P", as Today said it that day (README §4.2, MR-60).
  const shown = dayShownOf(reading, leftThen, saving);
  const shortThen = shown.short ? Math.max(-shown.amount, 0) : 0;
  return {
    allowance: reading ? reading.perDay : 0,
    spent: reading ? reading.spentToday : spentThatDay,
    logged: spentThatDay > 0,
    rolledOver: reading?.roll ? reading.roll.rolledOver : 0,
    short: shortThen,
    until: shortThen > 0 ? shown.until ?? null : null,
  };
};

/**
 * What Today shows for a day (README §4.2, §5.5), from that day's reading
 * (spendableToday): what is left of the day once what is entered for it is
 * spent; or, short before payday, the shortfall below zero, "short X until
 * P"; or, when the month is over, the month's shortfall below zero ("over
 * by" / "into your savings by"). Every per-day surface reads it from here:
 * the graph, the calendar cell and the Quick add toast.
 */
export type DayShown = {
  /** Left of the day; below zero when it is short or the month is over. */
  amount: number;
  /** Short before payday: nothing in hand until `until` (P). */
  short: boolean;
  /** The month has nothing left (no daily number; "over by"). */
  over: boolean;
  /** P, when the day is short. */
  until?: number;
  /** Its own share, and what the days before it left (below zero: took). */
  share: number;
  fromEarlier: number;
  /** Spent on it: entered for it, or a spend tried on it. */
  spent: number;
};

export const dayShownOf = (
  reading: ReturnType<typeof spendableToday>,
  /** L, as the reading was made with (for the month's shortfall). */
  left: number,
  /** The monthly saving included in `left`. */
  saving: number
): DayShown => {
  if (!reading) {
    const over = shortfallOf(left, saving);
    return { amount: over ? -over.amount : 0, short: false, over: !!over, share: 0, fromEarlier: 0, spent: 0 };
  }
  const spent = toCents(reading.spentToday);
  // Short until payday, read as Today reads it (useBudgetMonth `tight`):
  // with pay to come from `waiting`, and with no repeating pay from `held`
  // (A below zero over the planning period, README §4.2, P-5). Without the
  // second, a day short with no payday showed the day's share less what was
  // spent instead of the shortfall Today shows on it (graph verification,
  // round 3 D4: #1065, #1540, #1903).
  const held = reading.waiting ?? reading.held ?? null;
  if (held && held.inHand <= 0) {
    const short = toCents(held.short);
    return {
      amount: short > 0 ? -short : 0,
      short: true,
      over: false,
      until: held.until,
      share: 0,
      fromEarlier: 0,
      spent,
    };
  }
  const perDay = toCents(reading.perDay);
  // How it is made up, as for today: its own share, and what the days
  // before it left or took (to the cent, so the two add up to the amount).
  // Below zero after overspending: earlier days took that much away.
  const fromEarlier = toCents(perDay - toCents(reading.share));
  return {
    amount: toCents(perDay - spent),
    short: false,
    over: false,
    share: toCents(perDay - fromEarlier),
    fromEarlier,
    spent,
  };
};

type AheadDay = {
  date: number;
  amount: number;
  short: boolean;
  /** The month has nothing left that day (see DayShown). */
  over?: boolean;
  /** P, on a short day. */
  until?: number;
  share: number;
  fromEarlier: number;
  /** Spent on it: entered for it, or a spend tried on it. */
  spent?: number;
  /** Pay due on it (see daysAhead). */
  pay?: number;
  /** Today (graphDays). */
  isToday?: boolean;
};

/**
 * The month's spending and what is left as they would be with a spend tried
 * out on a coming day (`ahead` days from today; 0 is today), as if it had
 * been entered. For trying a spend on the chart; nothing is saved.
 */
export const withTriedSpend = (
  expenses: any[],
  left: number,
  now: Date,
  ahead: number,
  amount: number
): { expenses: any[]; left: number } => {
  const spend = toCents(amount);
  if (!(spend > 0)) return { expenses, left };
  // Made on its own day (README §5.5, D24): today's is made now.
  const madeOn = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead).getTime();
  const tried = {
    id: "tried-spend",
    type: "expense",
    amount: spend,
    date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, 12).getTime(),
    createdAt: Math.max(now.getTime(), madeOn),
    description: "",
    category: "Other",
  };
  return { expenses: [...expenses, tried], left: toCents(left - spend) };
};

/** What is owed on the card: one amount, or the amount on a given day. */
type CardOn = number | ((day: Date) => number);
const cardOn = (card: CardOn, day: Date) => (typeof card === "function" ? card(day) : card);

const shownDay = (date: Date, shown: DayShown, extra: Partial<AheadDay> = {}): AheadDay => ({
  date: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).getTime(),
  amount: shown.amount,
  short: shown.short,
  ...(shown.over ? { over: true } : {}),
  ...(shown.until ? { until: shown.until } : {}),
  share: shown.share,
  fromEarlier: shown.fromEarlier,
  ...(shown.spent > 0 ? { spent: shown.spent } : {}),
  ...extra,
});

/**
 * The month as Today will read it on a later day of this month (README §5.5:
 * every day on the chart is what Today shows or will show on it). Today's
 * figures leave out what is dated ahead and counts only from its own day: a
 * refund or money taken out of savings (README §2.3), a move to savings, a
 * card payment dated ahead. On the first day such an entry has reached, the
 * month is worked out again as of that day, by the same sums as today's
 * (summarizeMonth, the monthly saving kept back, rollover R: monthFigures and
 * useBudgetMonth); the days before it, and when nothing is dated ahead, read
 * the month as it stands now (null). Pay to come and a spend tried on the
 * chart are applied on top by daysAhead, as for every day.
 */
export type MonthOnDay = (day: Date) => { income: any[]; expenses: any[]; left: number; saving: number } | null;

export const monthOnDays = (
  /** The entries as summarizeMonth is given them by the caller. */
  transactions: any[],
  recurringTransactions: any[],
  /** The month's saving goal (goalIn for this month). */
  goal: number,
  /** Money from earlier months, split (as carryParts is given it). */
  carry: Carried,
  now: Date
): MonthOnDay => {
  const tomorrow = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  // One-off income entered ahead and not received turns overdue the day
  // after its own (round 4 decision 2; never assumed on the graph: the
  // user's decision of 2026-12-26), so that day is read again too.
  const overdueFrom = (tx: any) => {
    if (tx?.type !== "income" || tx.recurringTransactionId || isOccurrence(tx) || !enteredAhead(tx) || tx.paidByCheck === true) return [];
    const date = new Date(Number(new Date(tx.date)));
    return [startOfDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1))];
  };
  const ahead = transactions
    .flatMap((tx) => [Number(new Date(tx?.date)), ...overdueFrom(tx)])
    .filter((date) => date >= tomorrow && date < monthEnd)
    .sort((a, b) => a - b);
  // Round 4 decision 2, for the graph (daysAhead): pay dated tomorrow or
  // later is taken to arrive on its day, so only pay due today or before
  // and not received is overdue on a coming day: judged as of tomorrow,
  // pay to come is never overdue here. One-off income is never assumed
  // (the user's decision of 2026-12-26): not received, it is overdue from
  // the day after its own, as Today will have it. (The widget assumes no
  // new ticks and reads each later day as Today then: widgetFigures.)
  const overdueAt = new Date(tomorrow);
  const dueToday =
    now.getTime() < monthEnd &&
    tomorrow < monthEnd &&
    summarizeMonth(transactions, recurringTransactions, now.getFullYear(), now.getMonth(), { now, overdueAt, overdueOneOffAt: new Date(tomorrow) })
      .overdueIncome > 0;
  if (!ahead.length && !dueToday) return () => null;
  const read = new Map<number, ReturnType<MonthOnDay>>();
  return (day: Date) => {
    const dayEnd = startOfDay(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1));
    let reached = 0;
    while (reached < ahead.length && ahead[reached] < dayEnd) reached++;
    if (reached === 0 && !dueToday) return null;
    const hit = read.get(reached);
    if (hit !== undefined) return hit;
    // The day as it begins: what Today will read on it before anything more is entered.
    const at = reached === 0 ? now : new Date(day.getFullYear(), day.getMonth(), day.getDate());
    const month = summarizeMonth(transactions, recurringTransactions, at.getFullYear(), at.getMonth(), { now: at, overdueAt, overdueOneOffAt: at });
    const saving = keptBack(goal, month.savingBase);
    const parts = carryParts(month.income, month.expenses, carry, at);
    const figures = {
      income: month.income,
      expenses: month.expenses,
      left: toCents(month.totalIncome - month.totalExpenses - saving + parts.rollover),
      saving,
    };
    read.set(reached, figures);
    return figures;
  };
};

/**
 * The coming days of this month as today's figures make them: what Today
 * will show on each (README §5.5), if nothing more is spent than is
 * entered for it, worked out by the same sum as today's amount (as the
 * home-screen widget does). A day short before payday is below zero, by
 * the shortfall ("short X until P"); a day when the month is over is below
 * zero by the month's shortfall. Spending already entered for a coming day
 * is taken off that day. Days past the month's end are left out: a new
 * month needs its own figures.
 *
 * Pay still to come is taken to arrive on its day, so the days from a
 * payday on show that money there (a forecast: today's own amount still
 * counts only money in hand). Pay already late, its day gone by today, is
 * not assumed: it stays missing until it is ticked. A day that pay is due
 * on carries it as `pay`.
 *
 * `tried` is a spend tried out on one day (`ahead` days from today; 0 is
 * today) by dragging it on the graph: a purchase made on that day itself
 * (README §5.5, D24). That day shows what it would leave, and each later
 * day what it would have then; today and every day before it keep exactly
 * what they showed. A day before the dragged one never moves (the user's
 * report: pulling a day down pulled the day before it down too). Spending
 * entered for real for a later day is different: it is held for from now
 * on (D13), so it can lower the days before its own.
 */
export const daysAhead = (
  income: any[],
  expenses: any[],
  left: number,
  now: Date,
  usedBefore: boolean,
  saving: number,
  carried: Carried,
  count: number,
  tried?: { ahead: number; amount: number },
  /** The months after this one (see laterMonthsOf). */
  later?: LaterMonth[],
  /** What is owed on the card (see spendableToday): now, or on a given day
   * (creditCard.cardOwed on that day), so a card payment or credit entered
   * for a coming day shows from that day, as Today will have it. */
  card: CardOn = 0,
  /** The month as Today will read it on a later day, when something dated
   * ahead has reached it by then (see monthOnDays); without it, every day is
   * read from the month as it stands now. */
  onDay?: MonthOnDay
): AheadDay[] => {
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const days: AheadDay[] = [];
  // Pay to come, as of today: dated tomorrow or later.
  const tomorrow = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const toCome = (tx: any) => isExpectedIncome(tx, now) && Number(tx.date) >= tomorrow;
  for (let ahead = 1; ahead <= count && now.getDate() + ahead <= lastDay; ahead++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
    const dayStart = startOfDay(day);
    const dayEnd = startOfDay(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1));
    // The month as Today will read it on this day: a refund, money taken
    // out of or moved to savings, or a card payment dated ahead counts from
    // its own day (README §2.3), so the days from then on show it, as Today
    // will (README §5.5: every day is what Today shows or will show on it).
    const base = onDay?.(day) ?? { income, expenses, left, saving };
    // Repeating pay due by this day counts as arrived on its day, as
    // ticked. One-off income entered ahead does not: it counts only once
    // it is received (the user's decision of 2026-12-26), so it stays
    // expected, and after its day overdue (monthOnDays), as Today will
    // have it if nobody confirms it.
    const arrived = base.income.map((tx) =>
      toCome(tx) && Number(tx.date) < dayEnd && (isOccurrence(tx) || tx.recurringTransactionId)
        ? {
            ...tx,
            awaitsConfirming: false,
            // Pay that waits for a tick is ticked at the start of its day;
            // a direct deposit is simply there from then (README §3,
            // same-day order, #6328).
            ...(tx.awaitsConfirming ? { graphTickAt: Number(startOfDay(new Date(Number(tx.date)))) } : {}),
          }
        : tx
    );
    const pay = toCents(
      sumOf(
        base.income.filter(
          (tx) =>
            toCome(tx) &&
            (!!tx.recurringTransactionId || isOccurrence(tx)) &&
            !isRefund(tx) &&
            !isCorrection(tx) &&
            Number(tx.date) >= dayStart &&
            Number(tx.date) < dayEnd
        )
      )
    );
    // A tried spend is on its own day (D24): the days before it are read
    // without it, exactly as the graph showed them before the drag.
    const use =
      tried && ahead >= tried.ahead
        ? withTriedSpend(base.expenses, base.left, now, tried.ahead, tried.amount)
        : { expenses: base.expenses, left: base.left };
    const reading = spendableToday(arrived, use.expenses, use.left, day, usedBefore, base.saving, carried, later, cardOn(card, day));
    days.push(shownDay(day, dayShownOf(reading, use.left, base.saving), pay > 0 ? { pay } : {}));
  }
  return days;
};

/**
 * The spending graph on Today: today, then the coming days of the month
 * (see daysAhead), each what Today shows or will show on it (README §5.5).
 * Today is what is left of it, short below zero. With `tried` (a spend
 * dragged onto one day, README §5.5, D24), that day and the days after it
 * show what spending it there would make them; today moves only when it is
 * the day dragged (then it is the same as entering the spend now, E47).
 */
export const graphDays = (
  income: any[],
  expenses: any[],
  left: number,
  now: Date,
  usedBefore: boolean,
  saving: number,
  carried: Carried,
  count: number,
  tried?: { ahead: number; amount: number },
  /** The months after this one (see laterMonthsOf). */
  later?: LaterMonth[],
  /** What is owed on the card, now or on a given day (see daysAhead). */
  card: CardOn = 0,
  /** The month as Today will read it on a later day (see monthOnDays). */
  onDay?: MonthOnDay
): AheadDay[] => {
  // Today moves only when today itself is dragged (D24).
  const use = tried && tried.ahead === 0 ? withTriedSpend(expenses, left, now, 0, tried.amount) : { expenses, left };
  const reading = spendableToday(income, use.expenses, use.left, now, usedBefore, saving, carried, later, cardOn(card, now));
  return [
    shownDay(now, dayShownOf(reading, use.left, saving), { isToday: true }),
    ...daysAhead(income, expenses, left, now, usedBefore, saving, carried, count, tried, later, card, onDay),
  ];
};
