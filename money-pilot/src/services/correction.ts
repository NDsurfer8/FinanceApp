// Corrections: "this is my balance right now". There is no bank connection,
// so this is how a budget is put right without entering every small thing.
// No React here, so the sums can be tested on their own.
//
// The person is asked one thing they can read off their bank app: their
// balance. The app does the rest: it takes off the bills that still have to
// come out, and shows what that leaves to spend, either until the next
// payday (while more pay is still to come; pay that has not arrived is
// never counted as money in hand) or for the month.
//
// A correction is one entry for the difference between that balance and
// what the month's entries add up to. It is a real difference in money, so
// the same entry puts right both "until payday" and "this month". There is
// one per month; a new one replaces the last and is measured from the
// entries alone, never on top of the old one.
import {
  balanceByEntries,
  balanceStepsOf,
  writeBalanceSteps,
  behindOf,
  carriedOf,
  billsStillDue,
  cashInHand,
  isCorrection,
  jarHeld,
  jarHeldBefore,
  jarHeldNow,
  keptBack,
  shortfallOf,
  spendableToday,
  summarizeMonth,
  toCents,
} from "./monthSummary";
import { atNoon, isAutoPaid, isExpectedIncome, isLateIncome, isOccurrence } from "./recurring";
export { balanceQuestionOf, countedBalances, isAfterBalance } from "./balanceMoment";
import { cardOwed } from "./creditCard";
import { goalIn } from "./savingsPlan";
import type { GoalSource } from "./savingsPlan";

const inMonthOf = (now: Date) => (tx: any) => {
  const date = new Date(tx.date);
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth()
  );
};

/** This month's corrections: the ones a new correction replaces. */
export const correctionsThisMonth = (transactions: any[], now: Date) => {
  const thisMonth = inMonthOf(now);
  return transactions.filter((tx: any) => isCorrection(tx) && thisMonth(tx));
};

/** What the Budget card shows for a set of entries. */
const figures = (
  transactions: any[],
  recurringTransactions: any[],
  goal: GoalSource,
  now: Date,
  /** Money from earlier months (see cashInHand). */
  carried = 0
) => {
  const month = summarizeMonth(
    transactions,
    recurringTransactions,
    now.getFullYear(),
    now.getMonth()
  );
  // The monthly saving is not spending money, as on the Budget screen.
  const amount = goalIn(goal, now);
  const saving = keptBack(amount, month.savingBase);
  const cash = cashInHand(month.income, month.expenses, now, carried);
  const toCome = toCents(
    month.income
      .filter((tx) => isExpectedIncome(tx, now))
      .reduce((total, tx) => total + (Number(tx.amount) || 0), 0)
  );
  return {
    month,
    saving,
    cash,
    toCome,
    // Earlier months overspent come off the month, as on the card.
    left: toCents(
      month.totalIncome -
        month.totalExpenses -
        saving +
        behindOf(month.income, month.expenses, carried)
    ),
    balance: balanceByEntries(month.income, month.expenses, now),
  };
};

/**
 * What saving a correction to `balance` would do: the entry (null when the
 * entries already add up to it), and what it leaves to spend, with the
 * lines that lead there. `balance` may be left out to see where things
 * stand without any correction.
 */
export const planCorrection = (options: {
  transactions: any[];
  recurringTransactions: any[];
  goal: GoalSource;
  now: Date;
  balance?: number;
  /**
   * What earlier months left over (savings; negative when they overspent).
   * That money is in the bank balance too, so it is taken off before the
   * balance is compared with this month's entries. Without this, savings
   * would be counted twice: once as savings, once as this month's money.
   */
  carried?: number;
  uid?: string;
  date?: number;
  labels?: { less: string; more: string };
  /**
   * Autopay bills and direct deposits due today that are not in the typed
   * balance yet (their ids, see dueTodayOf): asked on Update balance and
   * Setup (D6). Left out, the cautious answer: today's autopay has not
   * gone out yet, today's direct deposit is in.
   */
  notInBalance?: string[];
}) => {
  const { transactions, recurringTransactions, goal, now } = options;
  const replaced = correctionsThisMonth(transactions, now);
  const rest = transactions.filter((tx: any) => !replaced.includes(tx));
  const carried = toCents(options.carried ?? 0);
  const clean = figures(rest, recurringTransactions, goal, now, carried);
  // What is owed on credit cards is still in the bank (it leaves when the
  // card is paid), but it was counted as spent when it was bought. So it
  // is taken off the balance before comparing; otherwise it would come
  // back as money to spend.
  const owed = cardOwed(transactions, recurringTransactions, now).owed;
  // Money in the savings jar is still in the bank too (the jar is a label),
  // though each move was counted as leaving what can be spent: added back
  // before comparing, or typing the true balance would turn it into money
  // to spend. Read afresh each time, so a later move changes nothing here.
  const held = jarHeld(transactions, now);
  // The earlier months' part of it, kept with a new balance (see heldPastOf).
  const heldPast = jarHeldBefore(transactions, new Date(now.getFullYear(), now.getMonth(), 1).getTime());
  // What the bank should show now, by the app's own record: this month's
  // entries with the balance given (if any), earlier months' leftover, and
  // card purchases not yet paid off (still in the bank). Right after a
  // balance is given it is exactly that balance.
  const current = figures(transactions, recurringTransactions, goal, now, carried);
  // The same, line by line, so it can be shown how it adds up: `month` is
  // the "Left this month" on Spent (see balanceByEntries).
  const bankParts = {
    month: current.balance,
    earlier: carriedOf(current.month.income, current.month.expenses, carried),
    jar: jarHeldNow(transactions, current.month.income, current.month.expenses, now),
    card: toCents(owed),
  };
  const appBalance = toCents(
    bankParts.month + bankParts.earlier + bankParts.card + bankParts.jar
  );

  // The balances this one replaces, as the steps they were given in: kept
  // with it, so each stays on its own day (see balanceStepsOf) and only
  // what is new falls on today. Typing the balance the app already shows
  // then changes nothing, however many times it is given in a month.
  const earlierSteps = writeBalanceSteps(
    replaced.flatMap(balanceStepsOf).sort((a, b) => a.at - b.at)
  );

  let entry: any = null;
  // When the entries already add up to the balance: nothing to correct,
  // but the balance is still kept, with the savings figure it was checked
  // against (see carriedAt), as an entry of nothing. It is in no list,
  // sum or export.
  let pin: any = null;
  if (options.balance !== undefined) {
    // The app counts today's autopay and direct deposit from the start of
    // the day; one the bank has not moved yet is not in the typed balance,
    // so the balance is read as it will be once it has (D6).
    const notYet = automaticToday(clean.month, now).filter((item: any) =>
      options.notInBalance ? options.notInBalance.includes(item.id) : item.type === "expense"
    );
    const typed = toCents(
      options.balance +
        notYet.reduce(
          (total: number, item: any) => total + (item.type === "income" ? 1 : -1) * (Number(item.amount) || 0),
          0
        )
    );
    const difference = toCents(
      clean.balance + carried + held - (typed - owed)
    );
    {
      const at = now.getTime();
      const made = {
        description:
          difference > 0
            ? options.labels?.less ?? "Spending not tracked"
            : options.labels?.more ?? "Balance adjustment",
        amount: Math.abs(difference),
        category: difference > 0 ? "Other Expenses" : "Other Income",
        type: (difference > 0 ? "expense" : "income") as "income" | "expense",
        date: options.date ?? at,
        userId: options.uid ?? "",
        isManual: true,
        isAdjustment: true,
        // What was answered, so the entry can explain itself later.
        adjustmentBasis: "balance" as const,
        adjustmentTo: toCents(options.balance),
        adjustmentFrom: toCents(clean.balance + carried + owed + held),
        // The savings figure it was worked out against: kept with it, so a
        // later change to savings cannot move what this balance says.
        carriedAt: carried,
        heldPastAt: heldPast,
        ...(earlierSteps ? { balanceSteps: earlierSteps } : {}),
        createdAt: at,
        updatedAt: at,
      };
      // With earlier steps to keep, it is saved even when the entries add up
      // to the balance (they may undo an earlier one, today).
      if (difference !== 0 || earlierSteps) entry = made;
      else pin = { ...made, amount: 0, type: "income" as const, category: "Other Income" };
    }
  }

  // The outcome is read off the same functions the Budget card uses, with
  // the correction in place, so the preview cannot disagree with the card.
  const after =
    options.balance === undefined
      ? clean
      : figures(
          entry ? [...rest, { ...entry, id: "preview" }] : rest,
          recurringTransactions,
          goal,
          now,
          carried
        );
  const read = leftToSpend(after, now, carried);
  const before = leftToSpend(clean, now, carried);
  const { cash, shortfall, savingNow, until } = read;
  const bills = billsStillDue(
    after.month.expenses,
    now,
    cash ? cash.payday : Infinity
  );
  return {
    replaced,
    entry,
    /** What the bank should show now, by the app's record (see above). */
    appBalance,
    /** appBalance taken apart: the month's money, what earlier months left
     * (below zero: overspent), the savings jar and the card owed. */
    bankParts,
    /** Saved instead of `entry` when that is null: see `pin` above. */
    pin,
    /** Earlier months' leftover taken off the balance (see `carried`). */
    carried,
    /** Owed on credit cards, taken off the balance (see `owed`). */
    owed,
    /** Money in the savings jar, in the bank but taken off (see `held`). */
    held,
    /** The payday the figure runs to, or null when it is for the month. */
    until,
    /** Bills still to come out: before that payday, or in the month. */
    bills,
    /** Held back for bills after that payday that a later paycheck cannot
     * cover (see cashInHand), only in the figure until payday. */
    ahead: cash ? cash.ahead : 0,
    /** Pay still to come, counted only in the month's figure. */
    toCome: until ? 0 : after.toCome,
    /** The monthly saving kept back, only in the month's figure. */
    saving: until
      ? savingNow
      : shortfall && !shortfall.intoSavings
      ? 0
      : after.saving,
    /** True when the month is short only by part of the monthly saving. */
    intoSavings: !!shortfall?.intoSavings,
    /** What is left to spend: until payday (may be below zero), or the
     * month (below zero when it is over or into the saving). */
    result: read.result,
    /** The same figure with no correction at all. */
    calculated: before.result,
    /** True when `calculated` is the month's figure (over by, or into the
     * saving), false when it is short until payday (see undoBalanceLine). */
    calculatedIsMonth: before.until === null,
  };
};

/**
 * What is left to spend for a set of figures, as the Budget card says it:
 * until payday while pay is on its way (pay that has not arrived is never
 * money in hand), otherwise the month. A month with nothing left is said in
 * the card's words (into the saving, or over by the overspend alone); when
 * pay is still to come and the money runs out before it, the deeper of the
 * two shortfalls is shown, so a worse balance never shows a smaller problem
 * (README 4.2). The date is P, the payday Today counts to (README 4.2: every
 * "until <date>" is the engine's P).
 */
const leftToSpend = (fig: ReturnType<typeof figures>, now: Date, carried: number) => {
  const shortfall = shortfallOf(fig.left, fig.saving);
  // While pay is on its way, the card keeps back this paycheck's share of
  // the saving from what is in hand: taken off here too, read from the same
  // function, so the two say the same.
  const today = spendableToday(
    fig.month.income,
    fig.month.expenses,
    fig.left,
    now,
    fig.month.usedBefore,
    fig.saving,
    carried
  );
  const savingNow = fig.cash ? today?.waiting?.saving ?? 0 : 0;
  const inHand = fig.cash ? toCents(fig.cash.untilPayday - savingNow) : null;
  const byPayday =
    inHand !== null && (!shortfall || inHand < -shortfall.amount) ? inHand : null;
  const cash = byPayday !== null ? fig.cash : null;
  const payday = today?.waiting?.until ?? cash?.payday;
  return {
    shortfall: byPayday !== null ? null : shortfall,
    cash,
    savingNow: cash ? savingNow : 0,
    until: cash && payday ? atNoon(Number(payday)) : null,
    result: byPayday ?? (shortfall ? -shortfall.amount : fig.left),
  };
};

/**
 * The Undo line on Update balance: what taking the balance back would
 * leave. Below zero it says how far over (or short) instead of "back to
 * nothing left", so a shortfall is never hidden.
 */
export const undoBalanceLine = (plan: { calculated: number; calculatedIsMonth?: boolean }) =>
  plan.calculated >= 0
    ? { key: "home.catch_up_undo", amount: plan.calculated }
    : {
        key: plan.calculatedIsMonth === false ? "home.catch_up_undo_short" : "home.catch_up_undo_over",
        amount: toCents(-plan.calculated),
      };

const dayBounds = (now: Date) => ({
  today: new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(),
  tomorrow: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime(),
});

/** Autopay bills and direct-deposit pay due today, not ticked: counted from
 * the start of the day, though the bank may not have moved them yet. */
const automaticToday = (month: { income: any[]; expenses: any[] }, now: Date) => {
  const { today, tomorrow } = dayBounds(now);
  return [...month.income, ...month.expenses].filter(
    (tx: any) => isOccurrence(tx) && tx.autoPay && tx.date >= today && tx.date < tomorrow
  );
};

/** True for an item of overdueOf that is due today (not before). */
export const isDueToday = (item: any, now: Date) => {
  const { today, tomorrow } = dayBounds(now);
  return Number(item?.date) >= today && Number(item?.date) < tomorrow;
};

/** True for an autopay bill or direct-deposit pay (the bank moves it). */
export const isAutomatic = (item: any) => isOccurrence(item) && !!item?.autoPay;

/**
 * The answer an item of overdueOf starts with, as a tick: "paid" or
 * "received". The cautious one (README D7): today's direct deposit is in the
 * balance, today's autopay has not gone out yet, and anything not
 * automatic has not happened until the person says so.
 */
export const startsTicked = (item: any) => isAutomatic(item) && item.type === "income";

/**
 * The bills and pay to ask about when a balance is given (D6): bills whose
 * day has passed without being ticked, pay whose day has passed without
 * being marked received, and everything due today, autopay and direct
 * deposit included (the bank may or may not have moved them yet). Someone
 * giving their balance has often paid or been paid without saying so: the
 * bank balance then already shows it, and counting it again would be
 * wrong. So each is asked about (see CatchUpScreen): those marked are
 * ticked when the balance is saved; today's automatic ones not marked are
 * passed to planCorrection as notInBalance.
 */
export const overdueOf = (
  transactions: any[],
  recurringTransactions: any[],
  now = new Date(),
  /** No longer used: Setup ticks only what is before today (setupTicksOf). */
  _payToday = false
) => {
  const { today, tomorrow } = dayBounds(now);
  const month = summarizeMonth(transactions, recurringTransactions, now.getFullYear(), now.getMonth());
  return [
    ...month.expenses.filter(
      (tx: any) =>
        isOccurrence(tx) &&
        tx.date < tomorrow &&
        (tx.date >= today || !isAutoPaid(tx, now.getTime()))
    ),
    ...month.income.filter(
      (tx: any) =>
        isOccurrence(tx) &&
        tx.date < tomorrow &&
        (isLateIncome(tx, now) || (tx.autoPay && tx.date >= today))
    ),
  ].sort((a: any, b: any) => a.date - b.date);
};

/**
 * What Setup ticks without asking: the bills and pay of overdueOf dated
 * before today. Someone starting out has almost always paid and been paid
 * those already, and the balance they type shows it. Today's are asked
 * about, as on Update balance (D6).
 */
export const setupTicksOf = (
  transactions: any[],
  recurringTransactions: any[],
  now = new Date()
) =>
  overdueOf(transactions, recurringTransactions, now).filter(
    (item: any) => !isDueToday(item, now) && !isAutomatic(item)
  );

/** Ticks for those of `overdue` marked as paid (or received). */
export const paymentsFor = (overdue: any[], uid: string, now: number = Date.now()) =>
  overdue.map((bill: any) => ({
    description: bill.description,
    amount: bill.amount,
    category: bill.category,
    type: (bill.type === "income" ? "income" : "expense") as "income" | "expense",
    // Dated today, when it was confirmed: the real day is not known, and is
    // not guessed. The day it was scheduled for is kept apart.
    date: atNoon(now),
    scheduledFor: bill.date,
    userId: uid,
    recurringTransactionId: bill.recurringTransactionId,
    ...(bill.occurrenceKey ? { occurrenceKey: bill.occurrenceKey } : {}),
    ...(bill.type !== "income" && bill.paymentType ? { paymentType: bill.paymentType } : {}),
    isManual: true,
    paidByCheck: true,
    createdAt: now,
    updatedAt: now,
  }));

/**
 * The answers given to overdueOf's items, ready to save with the balance:
 * ticks for those marked paid or received (an automatic one needs none:
 * the bank moved it, and it counts already), and today's autopay and
 * direct deposit not marked, which are not in the typed balance yet
 * (planCorrection's notInBalance). Update balance and Setup both use it.
 */
export const answersOf = (
  items: any[],
  marked: (item: any) => boolean,
  uid: string,
  now: number = Date.now()
) => ({
  payments: paymentsFor(items.filter((item) => marked(item) && !isAutomatic(item)), uid, now),
  notInBalance: items.filter((item) => isAutomatic(item) && !marked(item)).map((item) => String(item.id)),
});
