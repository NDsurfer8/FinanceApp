// "How is this worked out?": today's number, taken apart into a few lines
// that add up exactly, from the same figures the Today screen shows. No
// React here, so the sums can be tested on their own.
import { balanceByEntries, billsStillDue, carriedOf, correctionOf, isCorrection, isFromSavings, isRefund, isSavingsMove, toCents } from "./monthSummary";
import { isExpectedIncome, isOccurrence } from "./recurring";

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
    /** Earlier months overspent (0, or below zero). */
    behind: number;
    /** When it is read: pay not in by then is "still to come". */
    now?: Date;
    /** Money from earlier months in the budget's history (see cashInHand). */
    carried?: number;
    /** What is owed on credit cards (below zero: a credit). */
    owed?: number;
    /** Money in the savings jar, still in the bank (see jarHeld). */
    held?: number;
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
    // The bank as given (see the month's view below), then the card to pay,
    // the bills still to go out before payday (one on autopay already taken
    // is inside the bank, not still to go), and the saving's share.
    const earlier = carriedOf(month.income, month.expenses, month.carried ?? 0);
    const owed = toCents(month.owed ?? 0);
    const held = toCents(month.held ?? 0);
    const before = Number(today.waiting?.until) || Infinity;
    const bank = toCents(balanceByEntries(month.income, month.expenses, now) + earlier + owed + held);
    const billsBefore = billsStillDue(month.expenses, now, before);
    add("how.in_bank", bank, true);
    add("savings.title", -held);
    add(owed >= 0 ? "home.card_owed" : "home.card_credit", -owed);
    add("how.bills_before", -billsBefore);
    add("how.bills_later", -(basis.ahead ?? 0));
    add("how.saving", -basis.saving);
    // Anything else the money in hand takes into account, so the lines
    // always add up to it (nothing, as the sums stand).
    const inHand = toCents(basis.received + basis.carried + basis.correction - (basis.paidBefore + spentToday) - basis.dueFirst - (basis.ahead ?? 0) - basis.saving);
    add("how.spent", inHand - toCents(bank - held - owed - billsBefore - (basis.ahead ?? 0) - basis.saving));
  } else if (basis?.kind === "hand") {
    kind = "hand";
    add("how.received", basis.received, true);
    add("how.carried", basis.carried);
    add("how.balance", basis.correction);
    add("how.spent", -(basis.paidBefore + spentToday), true);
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
    add("how.in_bank", balanceByEntries(month.income, month.expenses, now) + earlier + owed + held, true);
    if (earlier > 0) add("home.savings_note", -earlier);
    add("savings.title", -held);
    add("how.to_come", sum(month.income.filter((tx) => !isCorrection(tx) && isExpectedIncome(tx, now))));
    add(owed >= 0 ? "home.card_owed" : "home.card_credit", -owed);
    add("how.bills_left", -billsStillDue(month.expenses, now));
    add("how.saving", -month.setAside);
  } else {
    kind = "month";
    const income = month.income.filter((tx) => !isCorrection(tx));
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
    add(
      "how.spent",
      -(sum(expenses.filter((tx) => !isBill(tx) && !moves.includes(tx))) - sum(refunds)),
      true
    );
    add("savings.title", sum(jar) - sum(moves));
    add("how.saving", -month.setAside);
    add("how.behind", month.behind);
  }
  const total = toCents(lines.reduce((value, line) => value + line.amount, 0));

  const perDay = toCents(today.perDay || 0);
  const share = toCents(today.share ?? perDay);
  return {
    have: { kind, lines, total, days: Number(basis?.days) || 0 },
    today: {
      share,
      fromEarlier: toCents(perDay - share),
      spent: spentToday,
      left: toCents(perDay - spentToday),
    },
  };
};
