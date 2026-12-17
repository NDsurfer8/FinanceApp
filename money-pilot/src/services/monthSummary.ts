// The one place a month's money is added up. Screens and notifications both
// use this, so they can never disagree. No React here: it must be usable
// from background services.
import {
  isAutoPaid,
  isExpectedIncome,
  incomeConfirmedFrom,
  isOccurrence,
  occurrencesForMonth,
} from "./recurring";
import { goalIn } from "./savingsPlan";
import type { GoalSource } from "./savingsPlan";
import { moneyDigits, roundMoney } from "../utils/money";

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
 * One month's income and expenses: what was entered, plus the repeating
 * bills and income that apply to that month.
 */
export const summarizeMonth = (
  transactions: any[],
  recurringTransactions: any[],
  year: number,
  monthIndex: number
) => {
  const entered = transactions.filter((tx) => {
    const date = new Date(tx.date);
    return date.getMonth() === monthIndex && date.getFullYear() === year;
  });
  const repeating = occurrencesForMonth(
    recurringTransactions,
    entered,
    year,
    monthIndex
  );

  const all = [...entered, ...repeating];
  const income = all.filter((tx) => tx.type === "income").sort(byNewest);
  const expenses = all.filter((tx) => tx.type === "expense").sort(byNewest);
  const sum = (items: any[]) =>
    items.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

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
  const monthStart = new Date(year, monthIndex, 1).getTime();
  const usedBefore =
    transactions.some((tx) => Number(tx.date) < monthStart) ||
    recurringTransactions.some(
      (item) => Number(item.createdAt) > 0 && Number(item.createdAt) < monthStart
    );

  // Totals are rounded to cents so that adding decimals never leaves a
  // sliver such as -0.00000000001 that would read as "over".
  return {
    income,
    expenses,
    usedBefore,
    totalIncome: toCents(sum(income)),
    totalExpenses: toCents(sum(expenses)),
    /** The month's corrections, newest first (normally none or one). */
    adjustments,
    /** Their net effect on what is left: more (+) or less (−). */
    adjustment,
    /** Income without corrections, and without refunds (they give money
     * back that was spent; they are not money earned). */
    earned: toCents(
      sum(income.filter((tx) => !isCorrection(tx) && !isRefund(tx) && !isFromSavings(tx)))
    ),
    /** Expenses without corrections, less refunds: what was really spent.
     * Money moved into savings is not spent. */
    spent: toCents(
      sum(expenses.filter((tx) => !isCorrection(tx) && !isSavingsMove(tx))) -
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
      sum(income.filter((tx) => !isFromSavings(tx) && !isRefund(tx) && !isCorrection(tx)))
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
  const until = now.getTime();
  let held = 0;
  for (const tx of transactions) {
    if (!(Number(tx?.date) <= until)) continue;
    if (isSavingsMove(tx)) held += Number(tx.amount) || 0;
    else if (isFromSavings(tx)) held -= Number(tx.amount) || 0;
  }
  return toCents(held);
};

/** The part of jarHeld from months before `monthStart` (ms). */
export const jarHeldBefore = (transactions: any[], monthStart: number) => {
  let held = 0;
  for (const tx of transactions) {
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
export const jarHeldNow = (transactions: any[], income: any[], expenses: any[], now: Date) => {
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
export const balanceStepsOf = (tx: any): { at: number; change: number }[] => {
  const total = (tx?.type === "income" ? 1 : -1) * (Number(tx?.amount) || 0);
  const earlier = String(tx?.balanceSteps || "")
    .split(";")
    .map((part) => part.split(":"))
    .map(([at, change]) => ({ at: Number(at), change: Number(change) }))
    .filter((step) => step.at > 0 && Number.isFinite(step.change));
  const own = toCents(total - earlier.reduce((sum, step) => sum + step.change, 0));
  return [...earlier, { at: Number(tx?.createdAt) || Number(tx?.date) || 0, change: own }];
};

/** Writes steps for `balanceSteps` (see balanceStepsOf), oldest first. */
export const writeBalanceSteps = (steps: { at: number; change: number }[]) => {
  const kept = steps.filter((step) => step.at > 0 && Math.abs(step.change) >= 0.005);
  // The field holds a few hundred characters: the oldest are merged if a
  // month ever has more steps than fit.
  while (kept.length > 20) {
    const [a, b] = kept.splice(0, 2);
    kept.unshift({ at: a.at, change: toCents(a.change + b.change) });
  }
  return kept.map((step) => `${step.at}:${toCents(step.change)}`).join(";");
};

/** The net effect of the corrections among these entries. */
export const correctionOf = (income: any[], expenses: any[]) =>
  toCents(
    sumOf(income.filter(isCorrection)) - sumOf(expenses.filter(isCorrection))
  );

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
  const madeAt = (tx: any) => Number(tx.createdAt) || Number(tx.date) || 0;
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
  const counts = (tx: any) =>
    !tx.recurringTransactionId &&
    !isCorrection(tx) &&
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
  const paid = sumOf(
    expenses.filter(
      (tx) => !isOccurrence(tx) && !isCorrection(tx) && tx.date < tomorrow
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
            : !isCorrection(tx) && tx.date >= tomorrow)
      )
    )
  );
};

/**
 * Money from earlier months as this month counts it. A balance given this
 * month was worked out against the savings figure of that moment (see
 * correction.ts, carriedAt): savings that change later (last month's pay
 * ticked late, savings reset) do not change what was in the bank then, so
 * that figure is used, not today's.
 */
export const carriedOf = (income: any[], expenses: any[], carried: number) => {
  const pinned = [...income, ...expenses]
    .filter(
      (tx) =>
        isCorrection(tx) &&
        tx.carriedAt !== null &&
        tx.carriedAt !== undefined &&
        Number.isFinite(Number(tx.carriedAt))
    )
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))[0];
  return toCents(pinned ? Number(pinned.carriedAt) : carried);
};

/**
 * Earlier months overspent: what this month's plan must make up, as a
 * negative amount (0 when savings are not behind). The bank holds that
 * much less, so the month never shows it as money to spend; leftovers
 * from now on make it up (see savings.carryInto).
 */
export const behindOf = (income: any[], expenses: any[], carried: number) =>
  Math.min(carriedOf(income, expenses, carried), 0);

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
 * The `count` months after the one `now` is in (two reach the horizon H,
 * README §4.2), as summarizeMonth gives them. An occurrence already settled
 * by an entry saved in another month (pay ticked early, a bill paid ahead)
 * is not still to come.
 */
export const laterMonthsOf = (
  transactions: any[],
  recurringTransactions: any[],
  goalOf: (date: Date) => number,
  now: Date,
  count = 2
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
    const month = summarizeMonth(transactions, recurringTransactions, year, monthIndex);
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
  return months;
};

/** num ÷ den rounded half away from zero, exactly (num ≥ 0, den > 0). */
const roundDiv = (num: bigint, den: bigint) => Number((num * 2n + den) / (den * 2n));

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
 * - H (`horizon`): the later of next month's first payday and the first
 *   payday after P.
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
   * (what tracked months left over, or overspent: see savings.carryInto).
   * Nothing else from before this month is ever assumed to exist.
   */
  carried = 0,
  options: {
    /** This month's saving, SaveM (see keptBack). Without it, none is held. */
    saving?: number;
    /** Left to spend this month, L: the saving is never held past it. */
    left?: number;
    /** The months after this one (see laterMonthsOf). Without them nothing
     * past month end is seen, and protection stops at the month's end. */
    later?: LaterMonth[];
  } = {}
) => {
  const factor = 10 ** moneyDigits();
  const minor = (value: number) => Math.round(roundMoney(Number(value) || 0) * factor);
  const major = (value: number) => roundMoney(value / factor);
  const minorSum = (items: any[]) => items.reduce((total, tx) => total + minor(tx.amount), 0);
  const today = startOfDay(now);
  const tomorrow = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const nextMonth = startOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 1));
  const later = options.later ?? [];
  const dayOf = (tx: any) => startOfDay(new Date(Number(tx.date)));
  const isRepeating = (tx: any) => !!tx.recurringTransactionId || isOccurrence(tx);
  /** The day a repeating item was due: a tick keeps it as scheduledFor. */
  const dueDayOf = (tx: any) =>
    !isOccurrence(tx) && Number(tx.scheduledFor) > 0
      ? startOfDay(new Date(Number(tx.scheduledFor)))
      : dayOf(tx);
  const isPayOccurrence = (tx: any) => tx.type === "income" && isOccurrence(tx);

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
  const known = carriedOf(income, expenses, carried);
  const corrected = [...income, ...expenses].some(isCorrection);
  const saved = (tx: any) => !isOccurrence(tx) && !isCorrection(tx);
  // Gone out by today: everything entered for today or earlier, and bills
  // the bank has taken by autopay (paid, not still due: MR-70).
  const paid = sumOf(
    expenses.filter((tx) => (saved(tx) && tx.date < tomorrow) || isAutoPaid(tx, now.getTime()))
  );
  // Still to go out: bills not paid (overdue included), and anything
  // entered for a later day (rent entered ahead for the 28th).
  const owing = (tx: any) =>
    isOccurrence(tx) ? !isAutoPaid(tx, now.getTime()) : saved(tx) && tx.date >= tomorrow;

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

  // P and H (README §4.2).
  const payDays = [...new Set(comingPay.map(dayOf))].sort((a, b) => a - b);
  const payday = payDays[0] ?? nextMonth;
  const afterPayday = payDays.find((day) => day > payday);
  const nextMonthFirst = payDays.find((day) => day >= nextMonth) ?? (later.length ? payday : nextMonth);
  const horizon = payDays.length ? Math.max(nextMonthFirst, afterPayday ?? payday) : payday;

  // Saving shares (README §3, D9), by month, in minor units.
  const scheduledPay = [
    ...new Set(
      allIncome
        .filter((tx) => tx.type === "income" && isRepeating(tx) && !isCorrection(tx) && !isRefund(tx))
        .map(dueDayOf)
    ),
  ].sort((a, b) => a - b);
  const repeatingBills = allExpenses.filter((tx) => isRepeating(tx) && !isCorrection(tx));
  /** The bills of a paycheck's own pay period: its day to the day before the next scheduled payday. */
  const billsOfPeriod = (day: number) => {
    const end = scheduledPay.find((other) => other > day) ?? Infinity;
    return minorSum(repeatingBills.filter((tx) => dueDayOf(tx) >= day && dueDayOf(tx) < end));
  };
  const shares = new Map<any, number>();
  const counts = (tx: any) => !isCorrection(tx) && !isRefund(tx) && !isFromSavings(tx);
  /** Shares the month's saving out over its income received and repeating pay expected. */
  const shareOut = (monthIncome: any[], saveM: number) => {
    const items = monthIncome
      .filter((tx) => counts(tx) && (!isExpectedIncome(tx, now) || isPayOccurrence(tx)))
      .map((tx) => {
        const repeating = isRepeating(tx);
        const day = repeating ? dueDayOf(tx) : dayOf(tx);
        const amount = minor(tx.amount);
        return {
          tx,
          day,
          rank: repeating ? 0 : 1,
          amount,
          cap: repeating ? Math.max(amount - billsOfPeriod(day), 0) : Infinity,
        };
      })
      .sort(
        (a, b) =>
          a.day - b.day ||
          a.rank - b.rank ||
          (Number(a.tx.createdAt) || 0) - (Number(b.tx.createdAt) || 0) ||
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

  // Deadlines up to the horizon.
  const dues = allExpenses
    .filter(owing)
    .map((tx) => ({ day: dayOf(tx), amount: minor(tx.amount), name: String(tx.description || tx.name || "") }));
  const pays = comingPay
    .filter((tx) => dayOf(tx) < horizon)
    .map((tx) => ({ day: dayOf(tx), amount: minor(tx.amount) - (shares.get(tx) ?? 0) }));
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
  const inHand = minor(known) + minor(received) + minor(correction) - minor(paid);
  const dueFirst = dueBefore(payday);
  const ahead = dipFrom(payday);

  // The saving held now (SaveNow): never after it was spent, never making
  // anyone short.
  const left = options.left === undefined ? 0 : Math.min(minor(options.left), 0);
  const savingNow = Math.max(
    Math.min(sharesReceived, saveM + left, Math.max(inHand - dueFirst - ahead, 0)),
    0
  );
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
  let lowest = Infinity;
  let runsOut: { date: number; overdrawn: boolean; name: string | null } | null =
    inHand < 0 ? { date: today, overdrawn: true, name: null } : null;
  for (let day = today, step = 0; day < horizon; step++) {
    const end = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + step + 1));
    const amount =
      inHand -
      savingNow +
      pays.filter((item) => item.day < end).reduce((total, item) => total + item.amount, 0) -
      dueBefore(end);
    cash.push({ day, amount: major(amount) });
    lowest = Math.min(lowest, amount);
    if (!runsOut && amount < 0) {
      const due = dues.filter((item) => item.day === day).sort((a, b) => b.amount - a.amount)[0];
      runsOut = { date: day, overdrawn: false, name: due ? due.name : null };
    }
    day = end;
  }
  const available = lowest === Infinity ? inHand - savingNow - dueFirst - ahead : lowest;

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
    /** SaveNow: the saving held now. */
    saving: major(savingNow),
    /** The same once the pay on P is in. */
    savingAfter: major(savingAfter),
    /** The shares of income received that the caps could not hold. */
    savingBehind: major(Math.max(sharesReceived - savingNow, 0)),
    /** cash(t), from today to H − 1. */
    cash,
    /** A: left to spend until P. Below 0 when short. */
    available: major(available),
    /** Short: how far A is below 0. */
    short: major(Math.max(-available, 0)),
    /** The first day cash(t) goes below 0 (with the biggest bill due that
     * day), or `overdrawn` when the bank is already below 0. */
    runsOut,
    /** Money from earlier months counted in these (see `carried`). */
    carried: known,
    /** A balance was given this month. */
    corrected,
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

/** Everyday spending since the count started, up to (not including) `before`. */
const spentSince = (
  expenses: any[],
  start: { day: number; after: number },
  before: number,
  /** The month's income: refunds in the same days take spending back. */
  income: any[] = []
) => {
  const madeAt = (tx: any) => Number(tx.createdAt) || Number(tx.date) || 0;
  const inDays = (tx: any) => {
    if (tx.recurringTransactionId || isCorrection(tx)) return false;
    const day = startOfDay(new Date(tx.date));
    return (
      day < before &&
      (day > start.day || (day === start.day && madeAt(tx) > start.after))
    );
  };
  // Money back on one of those days gives that day back, as it does today
  // (see spentTodayOf): what earlier days left is what they really spent.
  return toCents(sumOf(expenses.filter(inDays)) - sumOf(income.filter((tx) => isRefund(tx) && inDays(tx))));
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
}) => {
  const days = Math.max(options.days, 1);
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
  // Ran behind: what is left is shared over the days from day `i` on, or,
  // when nothing is left, the days get nothing until it is made up.
  const catchUp = (i: number) => {
    const left = options.money + adjusted - spent;
    share = Math.max(left, 0) / (days - i);
    rolled = Math.min(left, 0);
  };
  for (let i = 0; i < dayNumber; i++) {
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
      if (rolled < -0.005) catchUp(i);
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
    if (rolled < -0.005) catchUp(i + 1);
  }
  const amount = Math.max(share + rolled, 0);
  const rolledOver = amount - planned;
  return {
    amount,
    roll: rolledOver > 0.005 ? { each: planned, rolledOver } : null,
    each: planned,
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
  now: Date
) => {
  const totals: number[] = Array(Math.max(count, 0)).fill(0);
  // Income still expected (entered ahead and not confirmed yet) has not
  // come in, even once its day has passed (D1).
  income
    .filter((tx) => isUnplanned(tx, countStart) && !isExpectedIncome(tx, now))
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
  const madeAt = (tx: any) => Number(tx.createdAt) || Number(tx.date) || 0;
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
    if (tx.recurringTransactionId || isCorrection(tx)) return;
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
  const days = Math.max(count, 0);
  const totals: number[] = Array(days).fill(0);
  if (!days) return totals;
  const first = new Date(start.day);
  const end = startOfDay(new Date(first.getFullYear(), first.getMonth(), first.getDate() + days));
  const madeAt = (tx: any) => Number(tx.createdAt) || Number(tx.date) || 0;
  // In one pass: each entry to its day, counted as spentSince counts it.
  const add = (tx: any, sign: number) => {
    if (tx.recurringTransactionId || isCorrection(tx)) return;
    const day = startOfDay(new Date(tx.date));
    if (day >= end || day < start.day || (day === start.day && madeAt(tx) <= start.after)) return;
    const date = new Date(day);
    const index = Math.round(
      (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
        Date.UTC(first.getFullYear(), first.getMonth(), first.getDate())) /
        86400000
    );
    if (index >= 0 && index < days) totals[index] += sign * (Number(tx.amount) || 0);
  };
  expenses.forEach((tx) => add(tx, 1));
  income.filter(isRefund).forEach((tx) => add(tx, -1));
  return totals.map(toCents);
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
  carried = 0,
  /** The months after this one, so payday protection runs past month end
   * (see laterMonthsOf, cashInHand). */
  later?: LaterMonth[]
) => {
  const today = startOfDay(now);
  const spentToday = spentTodayOf(income, expenses, now);
  const pool = toCents(left + spentToday);
  if (pool <= 0 || left < 0) return null;

  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = lastDay - now.getDate() + 1;
  // How the day's amount is reached, for the screen to spell out.
  const fromMonth = { kind: "month" as const, pool, days: daysLeft };

  // What is not spent one day rolls into the next: see `rolling`.
  const start = countStart(income, expenses, now, usedBefore);
  const daysBetween = (from: number, to: number) =>
    Math.round((to - from) / 86400000);
  const monthDay = daysBetween(start.day, today) + 1;
  const monthAdjust = adjustEachDay(income, expenses, start, monthDay);
  const monthArrive = arrivalsEachDay(income, start, monthDay, start.day, now);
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
      arrivesLater,
    days: lastDay - new Date(start.day).getDate() + 1,
    dayNumber: monthDay,
    spentBefore: spentSince(expenses, start, today, income),
    daily: spentEachDay(expenses, start, monthDay - 1, income),
    adjust: monthAdjust,
    arrive: monthArrive,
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
  const runStart = lastPayday > start.day ? { day: lastPayday, after: 0 } : start;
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
    const runArrive = arrivalsEachDay(income, runStart, runDay, start.day, now);
    const runEarly = spentBeforeBalance(income, expenses, runStart, runDay);
    const runMoney =
      moneyNow + (runEarly[runDay - 1] ?? 0) - sumOfNumbers(runAdjust) - sumOfNumbers(runArrive);
    const carriedIn = (() => {
      // (A payday counted from a later day, as legacy pay ticked early can
      // be, has no day before it gone by yet: nothing carried.)
      if (!(lastPayday > start.day) || lastPayday > today) return 0;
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
      const before = readingOn(income, expenses, left, new Date(lastPayday - 1), usedBefore, saving, carried, later);
      return toCents(Math.min(runMoney, before.allowance - before.spent));
    })();
    return rolling({
      money: runMoney,
      days: daysBetween(runStart.day, periodEnd),
      dayNumber: runDay,
      spentBefore: spentSince(expenses, runStart, today, income),
      carriedIn,
      daily: spentEachDay(expenses, runStart, runDay - 1, income),
      adjust: runAdjust,
      arrive: runArrive,
      early: runEarly,
    });
  };

  const cash = cashInHand(income, expenses, now, carried, { saving, left, later });
  if (!cash) {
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
    const amount = last ? last.amount : plan;
    return {
      perDay: amount,
      spentToday,
      // To the cent, as shown: spending exactly the amount on screen
      // leaves 0, not a sliver below it that reads "over by $0.00".
      left: toCents(toCents(amount) - spentToday),
      waiting: null,
      basis: fromMonth,
      roll: last ? last.roll : month.roll,
      share: last ? last.each : month.each,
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
  // The lower of the two; either way the screen shows what is in hand
  // rather than a month total that includes money still to come.
  const perDay = Math.min(plan, limit);

  // What will be in hand once that pay arrives. Never more than the
  // month's plan.
  const afterPayInHand = toCents(cash.afterPayday - savingAfter);
  const afterPay = Math.max(toCents(Math.min(afterPayInHand, left)), 0);
  return {
    perDay,
    spentToday,
    left: toCents(toCents(perDay) - spentToday),
    roll: limit < plan ? hand.roll : month.roll,
    // The day's own share in that run; the amount less this is what
    // earlier days added (or, after overspending, took away).
    share: limit < plan ? hand.each : month.each,
    // Held to what is in hand when that is the lower of the two, and
    // whenever nothing is in hand (the card then shows how far short).
    basis:
      limit < plan || toCents(inHand - spentToday) <= 0
        ? {
            kind: "hand" as const,
            pool: inHand,
            days,
            received: toCents(received),
            carried: cash.carried,
            paidBefore: toCents(paid - spentToday),
            dueFirst: toCents(dueFirst),
            ahead: cash.ahead,
            correction: cash.correction,
            saving: savingNow,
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
  transactions: any[],
  recurringTransactions: any[],
  /** The monthly saving: one amount, or the budget's plan by month. */
  goal: GoalSource,
  now: Date,
  /** Money from earlier months in the budget's history (see cashInHand). */
  carried = 0
) => {
  const month = summarizeMonth(
    transactions,
    recurringTransactions,
    now.getFullYear(),
    now.getMonth()
  );
  // The monthly saving is kept back first, like a bill.
  const amount = goalIn(goal, now);
  const saving = keptBack(amount, month.savingBase);
  const left = toCents(
    month.totalIncome -
      month.totalExpenses -
      saving +
      behindOf(month.income, month.expenses, carried)
  );
  // The next months, so payday protection runs past month end (D2).
  const later = laterMonthsOf(transactions, recurringTransactions, (date) => goalIn(goal, date), now);
  return {
    month,
    saving,
    left,
    later,
    today: spendableToday(
      month.income,
      month.expenses,
      left,
      now,
      month.usedBefore,
      saving,
      carried,
      later
    ),
  };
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
  carried = 0,
  /** The months after this one (see laterMonthsOf). */
  later?: LaterMonth[]
): { allowance: number; spent: number; logged: boolean; rolledOver: number } => {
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
    if (tx.type === "income") return due >= next ? { ...tx, date: due } : tx;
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
    later
  );
  const spentThatDay = sumOf(
    expenses.filter((tx) => everyday(tx) && dayOf(tx) === dayStart)
  );
  return {
    allowance: reading ? reading.perDay : 0,
    spent: reading ? reading.spentToday : spentThatDay,
    logged: spentThatDay > 0,
    rolledOver: reading?.roll ? reading.roll.rolledOver : 0,
  };
};

type AheadDay = {
  date: number;
  amount: number;
  short: boolean;
  share: number;
  fromEarlier: number;
  /** A spend tried on it (see `tried`). */
  spent?: number;
  /** Pay due on it (see daysAhead). */
  pay?: number;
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
  const tried = {
    id: "tried-spend",
    type: "expense",
    amount: spend,
    date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, 12).getTime(),
    createdAt: now.getTime(),
    description: "",
    category: "Other",
  };
  return { expenses: [...expenses, tried], left: toCents(left - spend) };
};

/**
 * The coming days of this month as today's figures make them: what each
 * would have to spend if nothing more is spent today, worked out by the
 * same sum as today's amount (as the home-screen widget does). Days past
 * the month's end are left out: a new month needs its own figures.
 *
 * Pay still to come is taken to arrive on its day, so the days from a
 * payday on show that money there (a forecast: today's own amount still
 * counts only money in hand). Pay already late, its day gone by today, is
 * not assumed: it stays missing until it is ticked. A day that pay is due
 * on carries it as `pay`.
 *
 * `tried` is a spend tried out on one day (`ahead` days from today; 0 is
 * today), as if it had been entered (see withTriedSpend). Days before it
 * are not touched, since it has not happened yet on them; the day itself
 * shows what it would have left, and the days after it follow.
 */
export const daysAhead = (
  income: any[],
  expenses: any[],
  left: number,
  now: Date,
  usedBefore: boolean,
  saving: number,
  carried: number,
  count: number,
  tried?: { ahead: number; amount: number },
  /** The months after this one (see laterMonthsOf). */
  later?: LaterMonth[]
): AheadDay[] => {
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const days: AheadDay[] = [];
  const spend = tried ? toCents(tried.amount) : 0;
  const withSpend = tried && spend > 0 ? withTriedSpend(expenses, left, now, tried.ahead, spend) : null;
  // Pay to come, as of today: dated tomorrow or later.
  const tomorrow = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const toCome = (tx: any) => isExpectedIncome(tx, now) && Number(tx.date) >= tomorrow;
  for (let ahead = 1; ahead <= count && now.getDate() + ahead <= lastDay; ahead++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
    const dayStart = startOfDay(day);
    const dayEnd = startOfDay(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1));
    // Pay due by this day counts as arrived on its day.
    const arrived = income.map((tx) =>
      toCome(tx) && Number(tx.date) < dayEnd ? { ...tx, awaitsConfirming: false } : tx
    );
    const pay = toCents(
      sumOf(
        income.filter(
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
    const use = withSpend && ahead >= tried!.ahead ? withSpend : { expenses, left };
    const reading = spendableToday(arrived, use.expenses, use.left, day, usedBefore, saving, carried, later);
    const short = !!reading?.waiting && reading.waiting.inHand <= 0;
    const amount = reading ? toCents(short ? 0 : reading.perDay) : 0;
    // How it is made up, as for today: its own share, and what the days
    // before it left or took (to the cent, so the two add up to the amount).
    // Below zero after overspending: earlier days took that much away.
    const fromEarlier = reading && !short ? toCents(amount - toCents(reading.share)) : 0;
    const onIt = withSpend && ahead === tried!.ahead ? spend : 0;
    days.push({
      date: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12).getTime(),
      amount: onIt ? toCents(amount - onIt) : amount,
      short,
      share: toCents(amount - fromEarlier),
      fromEarlier,
      ...(onIt ? { spent: onIt } : {}),
      ...(pay > 0 ? { pay } : {}),
    });
  }
  return days;
};
