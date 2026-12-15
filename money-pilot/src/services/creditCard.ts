// Credit cards: what is owed for spending put on a card.
//
// A purchase on credit is spending: it counts against today's amount the
// day it is made, like any other. What it does not do is leave the bank
// yet. So the budget keeps one more figure, what is owed on cards, shown
// as a "Credit card" row among the bills: it is money already spent that
// will come out of the bank when the card is paid.
//
// That row is never held back on top of the purchases (they are already
// counted), and paying the card is not spending either: it moves money
// already counted from the bank to the card. Card entries have their own
// type, "card", so every sum that adds up income and expenses leaves them
// out without having to know about them.
//
//   cardAction "paid"   money paid to the card: what is owed goes down
//   cardAction "set"    "I owe this much now", from the card's own app:
//                       what is owed starts again from that amount
//                       (with cardCredit: true, a credit of that amount)
//
// What is owed is worked out from the entries each time, never stored, so
// it cannot drift from them.

import { toCents, isCorrection, isRefund } from "./monthSummary";
import { isAutoPaid, isOccurrence, occurrencesForMonth } from "./recurring";

export const CARD_TYPE = "card";

export const isCardEntry = (tx: any) => tx?.type === CARD_TYPE;

/** A saved purchase or bill payment made on credit. */
const isCreditSpending = (tx: any) =>
  tx?.type === "expense" &&
  tx?.paymentType === "credit" &&
  !isCorrection(tx) &&
  !isOccurrence(tx) &&
  Number(tx?.amount) > 0;

// Entries are compared by their day, then by when they were made, so a
// purchase made after a "set" on the same day counts and one made before
// it does not.
const orderOf = (tx: any) => [Number(tx?.date) || 0, Number(tx?.createdAt) || 0];
const after = (tx: any, mark: any) => {
  if (!mark) return true;
  const [date, made] = orderOf(tx);
  const [markDate, markMade] = orderOf(mark);
  const day = (value: number) => {
    const d = new Date(value);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  if (day(date) !== day(markDate)) return day(date) > day(markDate);
  return made > markMade;
};

const startOfDay = (value: number) => {
  const day = new Date(value);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
};

/**
 * A bill's payment label changed (debit to credit, or back). Its charges go
 * on the card from today, or stop going on it from today: what was charged
 * before keeps the label it had then, so the change never rewrites history.
 */
export const withPaymentType = (
  template: any,
  type: "debit" | "credit",
  at: number
): any => {
  const was = template?.paymentType === "credit" ? "credit" : "debit";
  if (was === type) return { ...template, paymentType: type };
  const day = startOfDay(at);
  if (type === "debit") return { ...template, paymentType: "debit", creditUntil: day };
  // Back on the card: the stretch it was on before is kept, so charges
  // made then stay owed.
  const earlier = Array.isArray(template?.creditPeriods) ? template.creditPeriods : [];
  const until = Number(template?.creditUntil);
  const from =
    Number(template?.creditFrom) ||
    (template?.createdAt ? startOfDay(Number(template.createdAt)) : 0);
  return {
    ...template,
    paymentType: "credit",
    creditFrom: day,
    creditUntil: null,
    creditPeriods: until > 0 && until > from ? [...earlier, { from, to: until }] : earlier,
  };
};

/**
 * Whether a charge of this bill on `date` went on a card: the bill is on
 * credit (or was, until it was switched to debit), from when it was put on
 * credit and never before the bill was added to the app (months before
 * that were never tracked, so nothing from them can be owed here).
 */
const chargedToCard = (template: any, date: number) => {
  // Earlier stretches it was on the card (see withPaymentType).
  const earlier = Array.isArray(template?.creditPeriods) ? template.creditPeriods : [];
  if (earlier.some((period: any) => date >= Number(period?.from) && date < Number(period?.to))) {
    return true;
  }
  // From when it went on the card; with no such day, from when it was
  // added. A day carried over from an earlier series (its frequency was
  // changed) counts even if it is before this series was added.
  const from =
    Number(template?.creditFrom) > 0
      ? Number(template.creditFrom)
      : template?.createdAt
      ? startOfDay(Number(template.createdAt))
      : 0;
  if (date < from) return false;
  if (template?.paymentType === "credit") return true;
  return Number(template?.creditUntil) > 0 && date < Number(template.creditUntil);
};

/** Far enough back for any card cycle; older months are not looked at. */
const MAX_MONTHS = 24;

/**
 * What is owed is counted from December 2026, when the app began to keep
 * it. Before then "Credit" on an entry or a bill was only a label: those
 * purchases may long since have been paid, and the app was never told.
 * Counting them would make up a debt. "Correct what I owe" sets the real
 * figure at any time.
 */
export const CARD_TRACKING_START = new Date(2026, 11, 1).getTime();

export interface CardOwed {
  /** What is owed on cards now. Below zero: a credit on the card. */
  owed: number;
  /** Refunded to the card since then. */
  refunds: number;
  /** The last "set" it starts from, if any. */
  setAt: number | null;
  /** Credit spending since then. */
  spent: number;
  /** Paid to the card since then. */
  paid: number;
  /**
   * The part of those payments that was more than the app knew was owed:
   * older card debt it never saw (see cardOwed). It does not become a
   * credit on the card; Update balance takes it off what can be spent.
   */
  beyond: number;
  /** True when there is anything to do with cards at all. */
  inUse: boolean;
}

/**
 * What is owed on cards at `now`: the last amount set (or nothing), plus
 * credit spending since, less what was paid to the card since. Bills on
 * autopay charged to the card count from the day they are paid.
 */
export const cardOwed = (
  transactions: any[],
  recurringTransactions: any[],
  now: Date,
  /** Nothing before this is owed (see CARD_TRACKING_START). */
  trackedFrom: number = CARD_TRACKING_START
): CardOwed => {
  const nowMs = now.getTime();
  const endOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1
  ).getTime();
  const due = (tx: any) => {
    const date = Number(tx?.date) || 0;
    return date < endOfToday && date >= trackedFrom;
  };

  const cards = transactions
    .filter((tx) => isCardEntry(tx) && due(tx))
    .sort((a, b) => {
      const [ad, am] = orderOf(a);
      const [bd, bm] = orderOf(b);
      return ad - bd || am - bm;
    });
  const sets = cards.filter((tx) => tx.cardAction === "set");
  const mark = sets.length > 0 ? sets[sets.length - 1] : null;

  const spentEntries = transactions.filter(
    (tx) => isCreditSpending(tx) && due(tx) && after(tx, mark)
  );

  // Bills on autopay charged to a card are paid by the card on their day
  // without anything being saved: find those days since the mark.
  const autoCharged: any[] = [];
  // Whether autopay is on now does not matter: switching it off later
  // keeps the days it was on (isAutoPaid reads them), and those charges
  // are still owed.
  const creditTemplates = recurringTransactions.filter(
    (template) =>
      template?.type === "expense" &&
      (template?.paymentType === "credit" || Number(template?.creditUntil) > 0)
  );
  if (creditTemplates.length > 0) {
    const first = mark
      ? new Date(Number(mark.date))
      : new Date(
          Math.min(
            ...creditTemplates.map(
              (template) => Number(template.startDate || template.createdAt) || nowMs
            )
          )
        );
    let year = first.getFullYear();
    let month = first.getMonth();
    const lastKey = now.getFullYear() * 12 + now.getMonth();
    const earliest = lastKey - MAX_MONTHS;
    if (year * 12 + month < earliest) {
      year = Math.floor(earliest / 12);
      month = earliest % 12;
    }
    for (let key = year * 12 + month; key <= lastKey; key++) {
      const y = Math.floor(key / 12);
      const m = key % 12;
      const entered = transactions.filter((tx) => {
        const date = new Date(tx.date);
        return date.getFullYear() === y && date.getMonth() === m;
      });
      occurrencesForMonth(creditTemplates, entered, y, m)
        .filter((row) => {
          const template = creditTemplates.find(
            (item) => item.id === row.recurringTransactionId
          );
          return (
            isAutoPaid(row, nowMs) &&
            Number(row.date) >= trackedFrom &&
            after(row, mark) &&
            chargedToCard(template, Number(row.date))
          );
        })
        .forEach((row) => autoCharged.push(row));
    }
  }

  const paidEntries = cards.filter(
    (tx) => tx.cardAction === "paid" && after(tx, mark)
  );
  // Refunds to a card lower what is owed (below nothing, as a credit).
  const refunded = transactions.filter(
    (tx) =>
      isRefund(tx) &&
      tx.paymentType === "credit" &&
      !isOccurrence(tx) &&
      due(tx) &&
      after(tx, mark)
  );
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const amountOf = (tx: any) => Number(tx?.amount) || 0;
  const spent = toCents(sum([...spentEntries, ...autoCharged].map(amountOf)));
  const paid = toCents(sum(paidEntries.map(amountOf)));
  const refunds = toCents(sum(refunded.map(amountOf)));

  // Gone through in the order they happened. A payment brings what is
  // owed down to nothing at most: paying more than the app knew was owed
  // is paying older debt it never saw (from before the app, or purchases
  // not entered), not putting money aside on the card. Counted as a
  // credit, that money would come back as money to spend, and the next
  // purchases would look already paid. Only refunds (and a credit set
  // from the card's own app) leave the card in credit.
  const events = [
    ...spentEntries.map((tx) => ({ tx, change: amountOf(tx) })),
    ...autoCharged.map((tx) => ({ tx, change: amountOf(tx) })),
    ...refunded.map((tx) => ({ tx, change: -amountOf(tx) })),
    ...paidEntries.map((tx) => ({ tx, payment: amountOf(tx) })),
  ].sort((a: any, b: any) => {
    const [ad, am] = orderOf(a.tx);
    const [bd, bm] = orderOf(b.tx);
    return startOfDay(ad) - startOfDay(bd) || am - bm;
  });
  let owed = mark ? amountOf(mark) * (mark.cardCredit === true ? -1 : 1) : 0;
  let beyond = 0;
  for (const event of events as any[]) {
    if (event.payment === undefined) {
      owed += event.change;
      continue;
    }
    const used = Math.min(event.payment, Math.max(owed, 0));
    owed -= used;
    beyond += event.payment - used;
  }
  return {
    // Below zero is a credit on the card: more refunded than owed.
    owed: toCents(owed),
    setAt: mark ? Number(mark.date) : null,
    spent,
    paid,
    refunds,
    beyond: toCents(beyond),
    inUse: !!mark || spent > 0 || paidEntries.length > 0 || refunded.length > 0,
  };
};

/**
 * Whether saving `entry` (a card payment, or a new amount owed) tells the
 * app about card debt it had not counted as spending: a payment of more
 * than it knew was owed, or an amount owed set higher than it had. Today's
 * number does not show that money until the bank balance is given again
 * (Update balance takes what is owed off it), so the person is asked to.
 */
export const showsUnseenDebt = (
  /** The entries before it is saved (with any entry it replaces). */
  before: any[],
  /** The entries once it is saved. */
  after: any[],
  recurringTransactions: any[],
  entry: any,
  now: Date
) => {
  if (!isCardEntry(entry)) return false;
  const was = cardOwed(before, recurringTransactions, now);
  const is = cardOwed(after, recurringTransactions, now);
  if (is.beyond - was.beyond > 0.004) return true;
  return entry.cardAction === "set" && is.owed - was.owed > 0.004;
};

/**
 * The day of the month the card's statement is due: the last one set on
 * the card screen (a "due" entry), or the month's last day.
 */
export const cardDueDay = (transactions: any[]): number | null => {
  const set = transactions
    .filter((tx) => isCardEntry(tx) && tx.cardAction === "due")
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))[0];
  const day = Math.floor(Number(set?.dueDay));
  return day >= 1 && day <= 31 ? day : null;
};

/** The day the card is due in the month of `now` (its last day if none). */
export const cardDueDate = (now: Date, day: number | null = null) => {
  const inMonth = (offset: number) => {
    const last = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0).getDate();
    return new Date(
      now.getFullYear(),
      now.getMonth() + offset,
      day ? Math.min(day, last) : last,
      12
    );
  };
  // Once this month's day has passed, the next payment is due next month.
  const thisMonth = inMonth(0);
  return thisMonth.getDate() < now.getDate() ? inMonth(1).getTime() : thisMonth.getTime();
};

/** Card entries shown in its history: payments and amounts set, newest first. */
export const cardHistory = (transactions: any[]) =>
  transactions
    .filter((tx) => isCardEntry(tx) && (tx.cardAction === "paid" || tx.cardAction === "set"))
    .sort(
      (a, b) =>
        (Number(b.date) || 0) - (Number(a.date) || 0) ||
        (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)
    );

/**
 * A card entry, ready to save: a payment, a corrected amount owed, or the
 * day the statement is due (`amount` is then the day).
 */
export const cardEntry = (
  action: "paid" | "set" | "due",
  amount: number,
  /** When it is entered: entries on the same day are ordered by this. */
  now: Date,
  userId: string,
  /** The day it is for, when not today. */
  on: Date = now
) => ({
  id: `card-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
  type: CARD_TYPE,
  cardAction: action,
  ...(action === "due"
    ? { amount: 0, dueDay: Math.min(Math.max(Math.floor(amount), 1), 31) }
    : action === "set" && amount < 0
    ? // A credit on the card. Amounts are saved as positive numbers (the
      // database refuses others), so the sign is kept as a mark.
      { amount: toCents(-amount), cardCredit: true }
    : { amount: toCents(Math.max(amount, 0)) }),
  description: "",
  category: "",
  date: new Date(on.getFullYear(), on.getMonth(), on.getDate(), 12).getTime(),
  createdAt: now.getTime(),
  updatedAt: now.getTime(),
  userId,
});
