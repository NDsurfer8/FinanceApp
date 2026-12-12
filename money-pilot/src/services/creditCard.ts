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
//
// What is owed is worked out from the entries each time, never stored, so
// it cannot drift from them.

import { toCents, isCorrection } from "./monthSummary";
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
  return type === "credit"
    ? { ...template, paymentType: "credit", creditFrom: day, creditUntil: null }
    : { ...template, paymentType: "debit", creditUntil: day };
};

/**
 * Whether a charge of this bill on `date` went on a card: the bill is on
 * credit (or was, until it was switched to debit), from when it was put on
 * credit and never before the bill was added to the app (months before
 * that were never tracked, so nothing from them can be owed here).
 */
const chargedToCard = (template: any, date: number) => {
  const from = Math.max(
    Number(template?.creditFrom) || 0,
    template?.createdAt ? startOfDay(Number(template.createdAt)) : 0
  );
  if (date < from) return false;
  if (template?.paymentType === "credit") return true;
  return Number(template?.creditUntil) > 0 && date < Number(template.creditUntil);
};

/** Far enough back for any card cycle; older months are not looked at. */
const MAX_MONTHS = 24;

export interface CardOwed {
  /** What is owed on cards now. Never below zero. */
  owed: number;
  /** The last "set" it starts from, if any. */
  setAt: number | null;
  /** Credit spending since then. */
  spent: number;
  /** Paid to the card since then. */
  paid: number;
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
  now: Date
): CardOwed => {
  const nowMs = now.getTime();
  const endOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1
  ).getTime();
  const due = (tx: any) => (Number(tx?.date) || 0) < endOfToday;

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
  const autoCharged: number[] = [];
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
            after(row, mark) &&
            chargedToCard(template, Number(row.date))
          );
        })
        .forEach((row) => autoCharged.push(Number(row.amount) || 0));
    }
  }

  const paidEntries = cards.filter(
    (tx) => tx.cardAction === "paid" && after(tx, mark)
  );
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const spent = toCents(
    sum(spentEntries.map((tx) => Number(tx.amount) || 0)) + sum(autoCharged)
  );
  const paid = toCents(sum(paidEntries.map((tx) => Number(tx.amount) || 0)));
  const base = mark ? Number(mark.amount) || 0 : 0;
  return {
    owed: Math.max(toCents(base + spent - paid), 0),
    setAt: mark ? Number(mark.date) : null,
    spent,
    paid,
    inUse: !!mark || spent > 0 || paidEntries.length > 0,
  };
};

/** The day the card is due in the month of `now`: its last day. */
export const cardDueDate = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth() + 1, 0, 12).getTime();

/** A card entry, ready to save: a payment, or a corrected amount owed. */
export const cardEntry = (
  action: "paid" | "set",
  amount: number,
  now: Date,
  userId: string
) => ({
  id: `card-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
  type: CARD_TYPE,
  cardAction: action,
  amount: toCents(Math.max(amount, 0)),
  description: "",
  category: "",
  date: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime(),
  createdAt: now.getTime(),
  updatedAt: now.getTime(),
  userId,
});
