// The questions a new entry may need before it is saved, as the money
// rules require (docs/money-rules/README.md §8). Each is asked once, in one
// sentence, and only when the answer changes the numbers. The asking itself
// (an Alert) is handed in, so these stay plain functions the tests can run:
// see utils/entryAlerts for the screens' side.
//
// - D10: an entry that may be paying a bill or be a paycheck is linked to
//   that occurrence only when exactly one fits on name, amount and date;
//   otherwise "Is this Rent for December?".
// - D15: a card payment above what the app knew was owed: "older balance,
//   or a credit on your card?".
// - D7: an entry made after a balance was given but dated before it: "Was
//   this already in the balance you gave on <date>?".
//
// Not answered (Android's back button dismisses an alert): the cautious
// reading holds, as each rule says, and nothing is stored.
import { balanceQuestionOf } from "./balanceMoment";
import { paymentExcess } from "./creditCard";
import { billLinkOf, linkFieldsOf } from "./recurring";
import type { BillMatch } from "./recurring";

/** An answer to a yes/no question; null when it was dismissed. */
export type Answer = boolean | null;

/** When a balance was given: the moment it was typed. */
export const balanceGivenAt = (balance: any) =>
  Number(balance?.createdAt) || Number(balance?.date) || 0;

/**
 * D7: `tx` with the person's answer (`inBalance`), asking only when the
 * question applies (see balanceMoment.balanceQuestionOf). `transactions`
 * are the budget's entries as they stand (the balance is among them).
 */
export const withBalanceAnswer = async (
  tx: any,
  transactions: any[],
  ask: (givenAt: number) => Promise<Answer>
) => {
  const balance = balanceQuestionOf(tx, transactions);
  if (!balance) return tx;
  const answer = await ask(balanceGivenAt(balance));
  return typeof answer === "boolean" ? { ...tx, inBalance: answer } : tx;
};

/**
 * D10: the occurrence a typed entry pays, or null. Linked with no question
 * when exactly one open occurrence fits on name, amount and date; otherwise
 * each candidate is asked about in turn until one is "yes". "No" to all, or
 * a question dismissed, leaves it an ordinary entry.
 */
export const billLinkFor = async (
  templates: any[],
  entries: any[],
  entry: { description?: string; amount: number; date: number; type?: "income" | "expense"; notDupOf?: string; madeAt?: number },
  ask: (match: BillMatch) => Promise<Answer>
): Promise<BillMatch | null> => {
  const { link, ask: candidates } = billLinkOf(templates, entries, entry);
  if (link) return link;
  for (const candidate of candidates) {
    const answer = await ask(candidate);
    if (answer === true) return candidate;
    if (answer === null) return null;
  }
  return null;
};

/** The fields a linked entry is saved with (none when it is not linked). */
export const linkFields = (match: BillMatch | null) => (match ? linkFieldsOf(match) : {});

/**
 * An Apple Pay purchase added automatically (functions/applePay.js) that is
 * not linked to a bill yet and still waits to be looked at: it may be a
 * bill being paid (D10: "every Apple Pay import made against a bill
 * carries one").
 */
export const isUnlinkedImport = (tx: any) =>
  tx?.source === "applePay" &&
  tx.unconfirmed === true &&
  tx.type === "expense" &&
  !tx.recurringTransactionId &&
  !tx.refund;

/**
 * D10 for Apple Pay purchases added automatically: those that exactly one
 * open bill occurrence fits on name, amount and date, with the fields that
 * link each (no question needed). Others are asked about when opened.
 */
export const importsToLink = (transactions: any[], recurringTransactions: any[]) => {
  const waiting = transactions
    .filter(isUnlinkedImport)
    .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
  // One at a time, in the order they came, each seeing those linked before
  // it, so two imports never settle the same occurrence.
  let entries = transactions.filter((tx) => !waiting.includes(tx));
  const out: { entry: any; fields: ReturnType<typeof linkFieldsOf> }[] = [];
  for (const tx of waiting) {
    const { link } = billLinkOf(recurringTransactions, entries, {
      description: tx.description,
      amount: Number(tx.amount) || 0,
      type: "expense",
      date: Number(tx.date) || 0,
    });
    const fields = link ? linkFieldsOf(link) : null;
    if (fields) out.push({ entry: tx, fields });
    entries = [...entries, fields ? { ...tx, ...fields } : tx];
  }
  return out;
};

/**
 * D15: a card payment with the person's answer (`cardExcess`) when it is
 * above what the app knew was owed, asked once. `transactions` are the
 * entries with the payment in them.
 */
export const withCardExcessAnswer = async (
  entry: any,
  transactions: any[],
  recurringTransactions: any[],
  now: Date,
  ask: (extra: number) => Promise<"older" | "credit" | { older: number } | null>
) => {
  if (entry?.cardAction !== "paid" || entry.cardExcess) return entry;
  const extra = paymentExcess(transactions, recurringTransactions, entry, now);
  if (!(extra > 0)) return entry;
  const answer = await ask(extra);
  // Round 3 (P-6): "Part of it": the part that was older debt (cardOlderPart, saved encrypted).
  if (answer && typeof answer === "object") return { ...entry, cardExcess: "split", cardOlderPart: answer.older };
  return answer ? { ...entry, cardExcess: answer } : entry;
};
