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
import { countedEntries } from "./duplicates";
import {
  balanceByEntries,
  balanceStepsOf,
  writeBalanceSteps,
  behindOf,
  carriedOf,
  billsStillDue,
  cashInHand,
  cashWithoutPay,
  isCarry,
  isCorrection,
  jarHeld,
  jarHeldBefore,
  jarHeldNow,
  keptBack,
  laterMonthsOf,
  shortfallOf,
  spendableToday,
  summarizeMonth,
  toCents,
} from "./monthSummary";
import type { Carried } from "./monthSummary";
import { atNoon, dayKeyOf, isAutoPaid, isExpectedIncome, isLateIncome, isOccurrence } from "./recurring";
export { balanceQuestionOf, countedBalances, isAfterBalance } from "./balanceMoment";
import { aheadTicksInside, entryIdOf, insideTotalOf, occurrenceIdOf, openSameDayItemOf, sameDayBalancesOf } from "./balanceMoment";
import { onTheirDays } from "../utils/dateUtils";
import { moneyDigits } from "../utils/money";
import { cardOwed, cardPastOf } from "./creditCard";
import { goalIn } from "./savingsPlan";
import type { GoalSource } from "./savingsPlan";

/** The newest of a month's balances (by when it was made, then id), as countedBalances picks it. */
const newestOf = (balances: any[]) =>
  balances.reduce<any>((kept, tx) => {
    if (!kept) return tx;
    const a = Number(tx.createdAt) || Number(tx.date) || 0;
    const b = Number(kept.createdAt) || Number(kept.date) || 0;
    return a > b || (a === b && String(tx.id) > String(kept.id)) ? tx : kept;
  }, null);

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
  /** Money from earlier months (see cashInHand): the split (savings.carryOf), as Today has it. */
  carried: Carried = 0
) => {
  const month = summarizeMonth(
    transactions,
    recurringTransactions,
    now.getFullYear(),
    now.getMonth(),
    // Round 4 decision 2: overdue income out of L and of what is to come, as on the card.
    { overdueAt: now }
  );
  // The monthly saving is not spending money, as on the Budget screen.
  const amount = goalIn(goal, now);
  const saving = keptBack(amount, month.savingBase);
  // Earlier months overspent come off the month, as on the card.
  const left = toCents(
    month.totalIncome -
      month.totalExpenses -
      saving +
      behindOf(month.income, month.expenses, carried)
  );
  // The months after this one, so payday protection runs past month end
  // (D2), exactly as Today reads it.
  const later = laterMonthsOf(transactions, recurringTransactions, (date) => goalIn(goal, date), now);
  // What is owed on the card is held, and a credit on it is not cash
  // (MR-69), as on Today.
  const card = cardOwed(transactions, recurringTransactions, now).owed;
  const cash = cashInHand(month.income, month.expenses, now, carried, { saving, left, later, card });
  const toCome = toCents(
    month.income
      .filter((tx) => isExpectedIncome(tx, now) && !month.overdue.includes(tx))
      .reduce((total, tx) => total + (Number(tx.amount) || 0), 0)
  );
  return {
    month,
    saving,
    cash,
    toCome,
    left,
    later,
    card,
    balance: balanceByEntries(month.income, month.expenses, now),
  };
};

/**
 * Money from earlier months that is in the bank, as a number: rollover and
 * savings together, and what automatic-only months left that no balance
 * has confirmed yet (U, D14): it is in the bank too, so a balance that
 * confirms it must not turn it into a difference.
 */
const inBankFromBefore = (carried: Carried) =>
  isCarry(carried) ? toCents(carried.total + carried.unconfirmed) : toCents(Number(carried) || 0);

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
  carried?: Carried;
  uid?: string;
  date?: number;
  labels?: { less: string; more: string };
  /**
   * README D19: the answers to "Already in this balance?" for the pay and
   * bills due today (by occurrence id, see answersOf): true = already in
   * the typed balance, false = not yet. An item left out is not answered
   * (D19 point 4: pay "in question", a bill still due and an autopay not
   * taken until answered). Kept on the balance as `sameDayIn`.
   */
  sameDayIn?: Record<string, boolean>;
  /**
   * Older form of the same answers for automatic items only (D6): the ids
   * of today's autopay and direct deposits not in the typed balance; the
   * other automatic ones due today are taken as in it. Used only when
   * `sameDayIn` is not given.
   */
  notInBalance?: string[];
  /**
   * README §8.5 P-4: the late pay asked about with this balance (answersOf),
   * ";"-joined occurrence ids. An id here with no answer in `sameDayIn` is
   * "in question". Kept on the balance as `lateAsked`.
   */
  lateAsked?: string;
}) => {
  const { transactions, recurringTransactions, goal, now } = options;
  const replaced = correctionsThisMonth(transactions, now);
  const rest = transactions.filter((tx: any) => !replaced.includes(tx));
  // The split goes to the figures (rollover in L, savings never cash:
  // README D3), the bank's part of it to the comparison.
  const split: Carried = options.carried ?? 0;
  const carried = inBankFromBefore(split);
  // A balance given now is a use of the budget now: pay and bills dated
  // before the first day of use are history (README §3 rulings), also while
  // this balance is worked out (at setup, before anything else exists).
  // The balances it replaces were uses too (the first may be the setup).
  const usedFrom = Math.min(
    now.getTime(),
    ...replaced.map((tx: any) => Math.min(Number(tx.createdAt) || Infinity, Number(tx.date) || Infinity))
  );
  const inUse = { id: "balance-given-now", type: "use", createdAt: usedFrom, date: usedFrom };
  // README D19: the answers given with this balance. The pay and bills due
  // today are read as answered while it is worked out, so the difference
  // is measured against the bank as the answers say it is (an item not in
  // it is not taken off, nor counted twice). The balances it replaces stay
  // in the list (only the newest counts) for the answers they hold.
  const answers =
    options.sameDayIn ??
    (options.notInBalance
      ? sameDayFromNotInBalance(rest, recurringTransactions, now, options.notInBalance)
      : {});
  const given =
    options.balance === undefined
      ? []
      : [
          ...replaced,
          {
            // Sorts after any saved id, so it is the newest of the month even
            // beside a balance given the same millisecond (countedBalances).
            id: "~balance-being-given",
            isAdjustment: true,
            amount: 0,
            type: "income",
            date: options.date ?? now.getTime(),
            createdAt: now.getTime(),
            balanceAnchor: toCents(options.balance),
            sameDayIn: answers,
            ...(options.lateAsked ? { lateAsked: options.lateAsked } : {}),
            // Absorbs nothing (balanceMoment.countedBalances): it is the
            // balance being worked out.
            absorbedFrom: 0,
          },
        ];
  const clean = figures([...rest, ...given, inUse], recurringTransactions, goal, now, split);
  // What is owed on credit cards is still in the bank (it leaves when the
  // card is paid), but it was counted as spent when it was bought. So it
  // is taken off the balance before comparing; otherwise it would come
  // back as money to spend.
  // (With the balance being given and its answers: a card payment entered
  // ahead for today and not answered Yes is not made yet, D19.)
  const owed = cardOwed(
    options.balance === undefined ? transactions : [...transactions, given[given.length - 1]],
    recurringTransactions,
    now
  ).owed;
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
  const current = figures(transactions, recurringTransactions, goal, now, split);
  // The same, line by line, so it can be shown how it adds up: `month` is
  // the "Left this month" on Spent (see balanceByEntries).
  const bankParts = {
    month: current.balance,
    // What earlier months left (as this month's balance pinned it, with
    // what came for them after it, D7), and U.
    earlier: toCents(
      carriedOf(current.month.income, current.month.expenses, split) + (isCarry(split) ? split.unconfirmed : 0)
    ),
    jar: jarHeldNow(transactions, current.month.income, current.month.expenses, now, split),
    card: toCents(owed),
  };
  const appBalance = toCents(
    bankParts.month + bankParts.earlier + bankParts.card + bankParts.jar
  );

  // The balance this one replaces (the newest of the month: it already
  // carries the steps of those before it), as the steps they were given
  // in: kept with it, so each stays on its own day (see balanceStepsOf)
  // and only what is new falls on today. Typing the balance the app
  // already shows then changes nothing, however many times it is given in
  // a month. The earlier balances themselves are kept: only the newest of
  // a month counts (balanceMoment.countedBalances), so deleting this one
  // brings the one before it back exactly (add-then-delete leaves no trace).
  const latest = newestOf(replaced);
  const earlierSteps = writeBalanceSteps(
    (latest ? balanceStepsOf(latest) : []).sort((a, b) => a.at - b.at)
  );

  let entry: any = null;
  // When the entries already add up to the balance: nothing to correct,
  // but the balance is still kept, with the savings figure it was checked
  // against (see carriedAt), as an entry of nothing. It is in no list,
  // sum or export.
  let pin: any = null;
  if (options.balance !== undefined) {
    // Today's pay and bills are already read as answered (see `given`), so
    // the typed balance is compared as it is: it is the bank at this moment
    // (README D22: B equals it at the balance's moment).
    const typed = toCents(options.balance);
    // README D22: what was inside this balance when it was given (the bank
    // effect of the month's entries and occurrences up to now), so the
    // correction can be worked out again when an earlier entry changes.
    const stub = given[given.length - 1];
    const rows = monthRowsOf(clean.month, [...rest, ...given], now);
    const inside = insideTotalOf(rows, stub, sameDayBalancesOf([...rest, ...given]));
    const difference = toCents(
      clean.balance + carried + held - (typed - owed)
    );
    {
      const at = now.getTime();
      const made = {
        description:
          difference > 0
            ? options.labels?.less ?? "Balance adjustment"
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
        // What was owed on cards at the start of the month, as the entries
        // stand now: a card entry of an earlier month edited or deleted
        // later moves the card, not the bank (README D22, cardPastShiftOf).
        cardPastAt: cardPastOf(transactions, recurringTransactions, { date: options.date ?? at }),
        ...(earlierSteps ? { balanceSteps: earlierSteps } : {}),
        // README §11: the typed figure B equals at this moment (D22), what was
        // inside it then, and the answers given about today's pay and bills
        // (D19).
        balanceAnchor: typed,
        balanceInside: toCents(inside / 10 ** moneyDigits()),
        ...(Object.keys(answers).length ? { sameDayIn: { ...answers } } : {}),
        // README §8.5 P-4: the late pay asked about with it.
        ...(options.lateAsked ? { lateAsked: options.lateAsked } : {}),
        // README §8.5 P-10: direct deposits it holds by an early tick.
        ...((ahead) => (ahead.length ? { aheadIn: ahead } : {}))(aheadTicksInside(transactions, recurringTransactions, at)),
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
          [...rest, ...replaced, inUse, { ...(entry ?? pin), id: "~preview" }],
          recurringTransactions,
          goal,
          now,
          split
        );
  const read = leftToSpend(after, now, split);
  const before = leftToSpend(clean, now, split);
  const { cash, shortfall, savingNow, until } = read;
  const bills = billsStillDue(
    after.month.expenses,
    now,
    cash ? cash.payday : Infinity
  );
  // With no repeating pay and A the smaller (README §4.2, D23): what is held
  // for the bills of later months, so the preview's rows still add up to it.
  const shown = options.balance === undefined ? appBalance : toCents(options.balance);
  const aheadWithoutPay =
    "withoutPay" in read && read.withoutPay
      ? Math.max(toCents(shown - held - bills - owed - savingNow - read.result), 0)
      : 0;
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
    ahead: cash ? cash.ahead : aheadWithoutPay,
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
const leftToSpend = (fig: ReturnType<typeof figures>, now: Date, carried: Carried) => {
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
    carried,
    fig.later,
    fig.card
  );
  // Round 4 decision 3: the saving not funded yet is held in A as well
  // (SaveBehind), so it is in the saving row and off the result too.
  const savingNow = fig.cash ? toCents((today?.waiting?.saving ?? 0) + (today?.waiting?.savingBehind ?? 0)) : 0;
  if (!fig.cash) {
    // No repeating pay: A over the D23 window (README §4.2), the same figure
    // as Today and the Spent headline (spentLeft.headlineOf), never L alone.
    const monthResult = shortfall ? -shortfall.amount : fig.left;
    const without = cashWithoutPay(fig.month.income, fig.month.expenses, now, carried, fig.saving, fig.left, fig.card, fig.later);
    if (without.available < monthResult)
      return {
        shortfall: null,
        cash: null,
        // The saving held in A (cashWithoutPay's SaveHeld and, round 4
        // decision 3, the part not funded yet), shown as its row.
        savingNow: toCents(without.savingHeld + without.savingBehind),
        // P with no regular pay: the end of the planning period (P-5), the
        // day every other screen says (the user's decision of 2026-12-27).
        until: atNoon(Number(without.payday)),
        result: toCents(without.available),
        withoutPay: true,
      };
  }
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

/**
 * The month's rows as summarizeMonth counts them, with the card entries of
 * the month (they are not income or spending, but a card payment leaves the
 * bank): what balanceMoment.insideTotalOf adds up for a balance.
 */
const monthRowsOf = (month: { income: any[]; expenses: any[] }, transactions: any[], now: Date) => {
  const from = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const until = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const cards = onTheirDays(transactions).filter(
    (tx: any) => tx?.type === "card" && Number(tx.date) >= from && Number(tx.date) < until
  );
  return [...month.income, ...month.expenses, ...cards];
};

/**
 * README D22, §11: `balanceInside` for a balance given earlier (one the
 * migration anchored): the bank effect inside it of the entries and
 * occurrences that existed when it was given, in major units, moved so that
 * the bank at its moment is its anchor (README §10.2 M3: a balance the
 * released app saved, or one saved by a version-1 phone after the update,
 * whose answers are the D19 defaults).
 */
export const balanceInsideAt = (
  transactions: any[],
  recurringTransactions: any[],
  balance: any,
  /** B just after the balance from the same entries, the balance counted as saved (see migrations.balanceJustAfter). */
  bankAfter: number
) => {
  const at = Number(balance?.createdAt) || Number(balance?.date) || 0;
  const now = new Date(at);
  const month = summarizeMonth(transactions, recurringTransactions, now.getFullYear(), now.getMonth());
  const unit = 10 ** moneyDigits();
  const inside = insideTotalOf(monthRowsOf(month, transactions, now), balance, sameDayBalancesOf(transactions));
  const anchor = Math.round(toCents(Number(balance.balanceAnchor)) * unit);
  return toCents((inside + anchor - Math.round(toCents(bankAfter) * unit)) / unit);
};

/**
 * The older D6 answers (notInBalance: today's automatic items not in the
 * balance) as README D19 answers: each automatic item due today is in the
 * balance unless listed.
 */
const sameDayFromNotInBalance = (
  transactions: any[],
  recurringTransactions: any[],
  now: Date,
  notInBalance: string[]
) => {
  const answers: Record<string, boolean> = {};
  for (const item of overdueOf(transactions, recurringTransactions, now)) {
    if (!isDueToday(item, now) || !isAutomatic(item)) continue;
    const id = occurrenceIdOf(item);
    if (id) answers[id] = !notInBalance.includes(String(item.id));
  }
  return answers;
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
  // README D19: an item already answered "Yes" at a balance today is settled
  // and not asked again; pay still in question is asked until answered.
  const open = (tx: any) => !(tx.sameDayAnswer === true && tx.date >= today);
  return [
    ...month.expenses.filter(
      (tx: any) =>
        isOccurrence(tx) &&
        tx.date < tomorrow &&
        open(tx) &&
        (tx.date >= today || !isAutoPaid(tx, now.getTime()))
    ),
    ...month.income.filter(
      (tx: any) =>
        isOccurrence(tx) &&
        tx.date < tomorrow &&
        open(tx) &&
        (isLateIncome(tx, now) || tx.inQuestion === true || (tx.autoPay && tx.date >= today))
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

/**
 * Setup's ticks for what was due before the budget's first day of use
 * (setupTicksOf): they settle those occurrences so nothing from before
 * shows as late or overdue, and they are marked `history` (README §3
 * rulings): the opening balance already holds them, so they are not
 * income received, not bills paid and fund no saving.
 */
export const historyTicksFor = (
  transactions: any[],
  recurringTransactions: any[],
  uid: string,
  now = new Date()
) =>
  paymentsFor(setupTicksOf(transactions, recurringTransactions, now), uid, now.getTime()).map((tick) => ({
    ...tick,
    history: true,
  }));

/** A tick of an occurrence from before the budget's first day of use (see historyTicksFor). */
export const isHistoryTick = (tx: any) => tx?.history === true;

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
    // The occurrence it pays, by its day (D10), whatever day it is dated.
    paidFor: bill.occurrenceKey || dayKeyOf(Number(bill.date)),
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
  /** true: paid or received (already in the balance); false: not yet; undefined: not answered. */
  marked: (item: any) => boolean | undefined,
  uid: string,
  now: number = Date.now()
) => {
  const day = new Date(now);
  // README D19: the answers about what is due today, kept on the balance.
  const sameDayIn: Record<string, boolean> = {};
  // README §8.5 P-4 (approved 2026-12-21): late pay (repeating pay past its
  // day, not received) asked "Already in this balance?" too, and the ids
  // asked (`lateAsked`, answered or not), so an unanswered one reads "in
  // question" (D19 point 4) at this balance only.
  const lateAsked: string[] = [];
  for (const item of items) {
    const answer = marked(item);
    const id = item?.aheadEntry ? entryIdOf(item) : occurrenceIdOf(item);
    if (!id) continue;
    if (isDueToday(item, day)) {
      if (typeof answer === "boolean") sameDayIn[id] = answer;
    } else if (isLateItem(item)) {
      // A late bill's No and no answer both leave it due (P-4); a No given
      // is kept all the same (the person's answer, shown and changeable).
      if (item.type === "income" && lateAsked.length < LATE_ASKED_MAX) lateAsked.push(id);
      if (typeof answer === "boolean") sameDayIn[id] = answer;
    }
  }
  const ticked = items.filter((item) => marked(item) === true && !isAutomatic(item) && !item?.aheadEntry);
  return {
    // A tick for an item due today answered Yes is that answer (D19 point
    // 5): a later tick or typed payment of it replaces it. P-4: so is the
    // tick of a late item answered Yes, and its money moved on its due day
    // (P-2: inside the balance, the due day).
    payments: paymentsFor(ticked, uid, now).map((tick, index) => {
      const item = ticked[index];
      if (isDueToday(item, day)) return { ...tick, sameDayTick: true };
      if (isLateItem(item)) return { ...tick, sameDayTick: true, date: atNoon(Number(item.date)) };
      return tick;
    }),
    notInBalance: items.filter((item) => isAutomatic(item) && marked(item) === false).map((item) => String(item.id)),
    sameDayIn,
    ...(lateAsked.length ? { lateAsked: lateAsked.join(";") } : {}),
  };
};

/** At most this many late pay ids are kept as asked on one balance (they fit the 500-character field). */
export const LATE_ASKED_MAX = 12;

/**
 * README §8.5 P-4: a repeating occurrence of overdueOf due before today
 * that a person pays or receives by hand (not autopay, not a direct
 * deposit), asked about at a balance: pay not received, a bill not paid.
 */
export const isLateItem = (item: any) =>
  isOccurrence(item) && !item?.aheadEntry && !isAutomatic(item) && (item.type === "income" || item.type === "expense");

/**
 * README D19 point 1: one-off income and spending entered on an earlier day
 * for today (income not confirmed yet), asked about on the balance screens
 * with today's pay and bills ("Already in this balance?"). Shaped like
 * overdueOf's items (`aheadEntry` marks them; their id is the entry's).
 */
export const aheadTodayOf = (transactions: any[], now = new Date()) => {
  const { today, tomorrow } = dayBounds(now);
  return transactions
    .filter(
      (tx: any) =>
        !isCorrection(tx) &&
        !(tx?.recurringTransactionId && tx?.paidByCheck === true) &&
        !tx?.toSavings &&
        !tx?.fromSavings &&
        tx?.paymentType !== "credit" &&
        Number(tx?.date) >= today &&
        Number(tx?.date) < tomorrow &&
        (Number(tx?.createdAt) || Infinity) < today &&
        (tx?.type === "expense" ||
          (tx?.type === "card" && tx?.cardAction === "paid") ||
          (tx?.type === "income" && tx?.paidByCheck !== true && !tx?.refund))
    )
    .map((tx: any) => ({ ...tx, aheadEntry: true }));
};

/** An item a balance's day asked about and still has no answer for (README D19 point 4). */
export interface OpenSameDayQuestion {
  /** The item's D19 key (`sameDayIn`): "tick-<templateId>-<YYYY-MM-DD>" or "entry-<id>". */
  id: string;
  /** The balance the answer is kept on (the newest of its day, D19 point 3). */
  balance: any;
  /** When that balance was given ("…the balance you gave on <date>?"). */
  givenAt: number;
  name: string;
  amount: number;
  type: "income" | "expense" | "card";
}

/**
 * README D19 point 4, last line: "The question shows again each time the
 * app opens until it is answered." Every item a balance's day asked about
 * (pay and bills due that day, autopay and direct deposit included, and
 * entries made ahead for it) that still has no answer, oldest day first.
 * Balances given at or after `openedAt` are left out: their own screen has
 * just asked (the app asks again the next time it opens). Answering one
 * (balanceMoment.withSameDayAnswer, saved on `balance`) reads it as if it
 * had been answered on that screen.
 */
export const openSameDayQuestionsOf = (
  transactions: any[],
  recurringTransactions: any[],
  now = new Date(),
  openedAt = now.getTime(),
  /** Stop after this many (the app asks one at a time). */
  limit = Infinity,
  /** Items to pass over (already asked while the app is open). */
  skip: (question: OpenSameDayQuestion) => boolean = () => false
): OpenSameDayQuestion[] => {
  const byDay = sameDayBalancesOf(transactions);
  if (byDay.size === 0) return [];
  const madeAt = (tx: any) => Number(tx?.createdAt) || Number(tx?.date) || 0;
  const entries = countedEntries(onTheirDays(transactions));
  const months = new Map<number, any[]>();
  const rowsOf = (day: Date) => {
    const key = day.getFullYear() * 12 + day.getMonth();
    let rows = months.get(key);
    if (!rows) {
      const month = summarizeMonth(transactions, recurringTransactions, day.getFullYear(), day.getMonth(), { now });
      rows = [...month.income, ...month.expenses].filter(isOccurrence);
      months.set(key, rows);
    }
    return rows;
  };
  const out: OpenSameDayQuestion[] = [];
  for (const day of [...byDay.keys()].sort((a, b) => a - b)) {
    const balances = byDay.get(day) ?? [];
    // Asked on the balance's own screen in this session, or not saved yet.
    if (day > now.getTime() || balances.some((b: any) => String(b?.id ?? "").startsWith("temp-") || madeAt(b) >= openedAt)) continue;
    const start = new Date(day);
    const next = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1).getTime();
    const onDay = (tx: any) => Number(tx?.date) >= day && Number(tx?.date) < next;
    for (const row of [...rowsOf(start).filter(onDay), ...entries.filter(onDay)]) {
      const open = openSameDayItemOf(row, byDay);
      if (!open || out.some((q) => q.id === open.id)) continue;
      const question: OpenSameDayQuestion = {
        id: open.id,
        balance: open.balance,
        givenAt: madeAt(open.balance),
        name: String(row.description || row.name || ""),
        amount: Math.abs(Number(row.amount) || 0),
        type: row.type === "card" ? "card" : row.type === "income" ? "income" : "expense",
      };
      if (skip(question)) continue;
      out.push(question);
      if (out.length >= limit) return out;
    }
  }
  return out;
};
