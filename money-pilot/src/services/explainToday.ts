// "How is this worked out?": today's number, taken apart into a few lines
// that add up exactly, from the same figures the Today screen shows. No
// React here, so the sums can be tested on their own.
import { balanceByEntries, billsStillDue, carriedOf, carryParts, correctionOf, isCarry, isCorrection, isFromSavings, isRefund, isSavingsMove, spentTodayOf, toCents } from "./monthSummary";
import type { Carried } from "./monthSummary";
import { isExpectedIncome, isOccurrence } from "./recurring";
import { isOlderCardBalance } from "./creditCard";

/** One line of the breakdown: a label (an i18n key) and a signed amount. */
export type HowLine = { key: string; amount: number };

const sum = (items: any[]) => items.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

/**
 * What there is to spend, and how today's amount comes out of it.
 *
 * `have` is the money the day's amount is shared out of, as it stands now:
 * until payday when that is what holds today's amount (money in hand, after
 * the bills due before payday), or for the month otherwise. Its lines add up
 * to `have.total`. `today` is the day itself: its share, what earlier days
 * left (or took), and what was spent today, adding up to what is left today.
 */
export const explainToday = (
  /** The reading from monthSummary.spendableToday. */
  today: any,
  month: {
    income: any[];
    expenses: any[];
    /** The monthly saving kept back. */
    setAside: number;
    /** Rollover from earlier months, R (below zero: they overspent). */
    behind: number;
    /** When it is read: pay not in by then is "still to come". */
    now?: Date;
    /** Money from earlier months in the budget's history (see cashInHand). */
    carried?: Carried;
    /** What is owed on credit cards (below zero: a credit). */
    owed?: number;
    /** Money in the savings jar, still in the bank (see jarHeld). */
    held?: number;
    /** Round 4 decision 2: income due before today and not received (summarizeMonth's overdue), in no total. */
    overdue?: any[];
  }
) => {
  if (!today) return null;
  const basis = today.basis;
  const spentToday = toCents(today.spentToday || 0);
  const isBill = (tx: any) => !!tx.recurringTransactionId || isOccurrence(tx);
  const lines: HowLine[] = [];
  const add = (key: string, amount: number, always = false) => {
    const value = toCents(amount);
    if (always || value !== 0) lines.push({ key, amount: value });
  };

  const now = month.now ?? new Date();
  // Once a bank balance has been given, the money is shown from it: what is
  // in the bank now (pay received and everything paid or spent are inside
  // it), then what is still to come in and go out. Shown as income, bills
  // and the difference the balance made, a balance of 500 read as "+542".
  const balanceGiven = [...month.income, ...month.expenses].some(isCorrection);

  let kind: "hand" | "month";
  if (basis?.kind === "hand" && balanceGiven) {
    kind = "hand";
    // The bank as given (see the month's view below), then what of it is
    // not to spend until payday (README §3, check H): protected savings
    // (less the update month's bridge), the card to pay (a credit on it is
    // not cash), the bills still to go out before payday (one on autopay
    // already taken is inside the bank), those held for later, and the
    // saving's share. They add up to A, the total.
    const parts = carryParts(month.income, month.expenses, month.carried ?? 0, now);
    const held = toCents(month.held ?? 0);
    const owed = toCents(month.owed ?? 0);
    const keptApart = isCarry(month.carried) ? toCents(Math.max(parts.savings, 0) - parts.bridge) : held;
    const before = Number(today.waiting?.until) || Infinity;
    const bank = toCents(
      balanceByEntries(month.income, month.expenses, now) + parts.total + parts.unconfirmed + owed + held
    );
    // The bills before payday are the engine's DueBeforeP (README §3): every
    // occurrence and entry still to go out before P, in this month or the
    // next (a payday in next month), never this month's alone. Each line is
    // computed; nothing is made up to fill a gap (no "Spent" filler: what
    // was spent is already inside the bank).
    const billsBefore = basis.dueFirst ?? billsStillDue(month.expenses, now, before);
    add("how.in_bank", bank, true);
    add("savings.title", -toCents(keptApart + parts.unconfirmed));
    add("home.card_owed", -Math.max(owed, 0));
    add("how.bills_before", -billsBefore);
    add("how.bills_later", -(basis.ahead ?? 0));
    add("how.saving", -basis.saving);
  } else if (basis?.kind === "hand") {
    kind = "hand";
    // Money in hand until payday (README §4.2), line by line (MR-20): what
    // came in, refunds, money taken out of savings less moved in, what
    // earlier months left as cash, balances given, what was spent, a card
    // credit (not cash), the bills before payday and after, the saving.
    add("how.received", basis.received, true);
    add("add_transaction.income_categories.refund", basis.refunds ?? 0);
    add("savings.title", (basis.takenOut ?? 0) - (basis.moved ?? 0));
    add("how.carried", basis.carried);
    add("how.balance", basis.correction);
    add("how.spent", -(basis.paidBefore - (basis.moved ?? 0) + spentToday), true);
    add("home.card_credit", -(basis.cardCredit ?? 0));
    add("how.bills_before", -basis.dueFirst);
    add("how.bills_later", -(basis.ahead ?? 0));
    add("how.saving", -basis.saving);
  } else if (balanceGiven) {
    kind = "month";
    // The bank as it was given (see correction.ts): the month's entries,
    // money from earlier months (below zero when they overspent, which the
    // month makes up), and card spending not paid off yet (still in the
    // bank). Then what of it is not this month's to spend: savings kept
    // apart and the card to pay, and what is still to come in and go out.
    // The same total as the lines below would give.
    const earlier = carriedOf(month.income, month.expenses, month.carried ?? 0);
    const owed = toCents(month.owed ?? 0);
    const held = toCents(month.held ?? 0);
    if (isCarry(month.carried)) {
      // README §3 (D3): rollover R is this month's to spend; protected
      // savings S and money waiting for a balance (U) are not (check M).
      const parts = carryParts(month.income, month.expenses, month.carried, now);
      add(
        "how.in_bank",
        balanceByEntries(month.income, month.expenses, now) + earlier + parts.unconfirmed + owed + held,
        true
      );
      add("savings.title", -toCents(parts.savings + parts.unconfirmed));
    } else {
      add("how.in_bank", balanceByEntries(month.income, month.expenses, now) + earlier + owed + held, true);
      if (earlier > 0) add("home.savings_note", -earlier);
      add("savings.title", -held);
    }
    add("how.to_come", sum(month.income.filter((tx) => !isCorrection(tx) && isExpectedIncome(tx, now) && !(month.overdue ?? []).includes(tx))));
    add(owed >= 0 ? "home.card_owed" : "home.card_credit", -owed);
    add("how.bills_left", -billsStillDue(month.expenses, now));
    add("how.saving", -month.setAside);
  } else {
    kind = "month";
    const income = month.income.filter((tx) => !isCorrection(tx) && !(month.overdue ?? []).includes(tx));
    const expenses = month.expenses.filter((tx) => !isCorrection(tx));
    // The month's plan counts pay still to come: shown on its own line, so
    // it is clear it is part of the sum.
    const toCome = income.filter((tx) => isExpectedIncome(tx, now));
    // As on Spent: money taken out of the savings jar and refunds are not
    // money received, money moved into the jar is not spending, and a
    // refund takes spending back. The jar's moves get a line of their own,
    // so the total is the same.
    const jar = income.filter(isFromSavings);
    const refunds = income.filter(isRefund);
    const moves = expenses.filter(isSavingsMove);
    add(
      "how.received",
      sum(income.filter((tx) => !toCome.includes(tx) && !jar.includes(tx) && !refunds.includes(tx))),
      true
    );
    add("how.to_come", sum(toCome.filter((tx) => !jar.includes(tx) && !refunds.includes(tx))));
    add("how.balance", correctionOf(month.income, month.expenses));
    add("how.bills", -sum(expenses.filter(isBill)));
    // Older card debt paid or found (D15) is not spending: a line of its own.
    const older = expenses.filter(isOlderCardBalance);
    add(
      "how.spent",
      -(sum(expenses.filter((tx) => !isBill(tx) && !moves.includes(tx) && !older.includes(tx))) - sum(refunds)),
      true
    );
    add("home.card_excess_older", -sum(older));
    add("savings.title", sum(jar) - sum(moves));
    add("how.saving", -month.setAside);
    // Rollover from earlier months (D3): what they left to spend, or below
    // zero what they overspent, which this month makes up.
    add(month.behind > 0 ? "how.carried" : "how.behind", month.behind);
  }
  const total = toCents(lines.reduce((value, line) => value + line.amount, 0));

  const perDay = toCents(today.perDay || 0);
  const share = toCents(today.share ?? perDay);
  // Money moved into savings today comes out of the day's amount, on a
  // line of its own: "Moved to savings", never "Spent" (README 2.3, MR-44).
  // Counted as the day's spending is (see spentTodayOf), never more than it.
  const movedToday = spentTodayOf(
    month.income.filter(isCorrection),
    month.expenses.filter((tx) => isCorrection(tx) || isSavingsMove(tx)),
    now
  );
  const moved = Math.min(movedToday, spentToday);
  return {
    have: {
      kind,
      lines,
      total,
      days: Number(basis?.days) || 0,
      /**
       * Counted until a real payday: "until payday" wording. With no
       * repeating pay, P is the 1st of next month (README §4.2) and no pay
       * is coming, so the month's wording is used, over the same lines.
       */
      untilPay: kind === "hand" && !!today.waiting,
    },
    today: {
      share,
      fromEarlier: toCents(perDay - share),
      /** Spent today: spending only. */
      spent: toCents(spentToday - moved),
      /** Moved into savings today ("Moved to savings"). */
      moved,
      left: toCents(perDay - spentToday),
    },
  };
};
