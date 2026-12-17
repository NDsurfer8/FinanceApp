// A balance given on Update balance, as it counts when the month is read
// (README D7 and D11). Pure, with nothing from the other services, so
// monthSummary can apply it to a month's entries before adding them up.
//
// D11: one balance a month. Two phones that each save one before seeing the
// other's leave two; only the newest (by when it was made) counts.
//
// D7: a typed balance is right at the moment it was typed. An entry made
// after it but dated an earlier day is ambiguous: the bank may already have
// had it. Until the person answers "Was this already in the balance you
// gave on <date>?", the cautious reading holds: spending and bills are not
// in it (they lower the balance), money in is (it does not raise it). The
// answer is kept on the entry as `inBalance`; when it is in, the balance
// absorbs it, so it is not counted twice.
import { moneyDigits, roundMoney } from "../utils/money";

const isBalance = (tx: any) => !!tx?.isAdjustment;

const startOfDay = (time: number) => {
  const day = new Date(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
};

/** When an entry was made (an Apple Pay import or a partner's entry: when it reached the budget). */
const madeAt = (tx: any) => Number(tx?.createdAt) || Number(tx?.date) || 0;

/**
 * Whether `tx` reached the budget after `balance` was given: by the
 * server's clock when both carry it (`savedAt`: a partner's entry or one
 * sent later from the outbox arrives after the balance though it was made
 * before it, README D7), else by when each was made.
 */
const cameAfter = (tx: any, balance: any) => {
  const a = Number(tx?.savedAt);
  const b = Number(balance?.savedAt);
  return a > 0 && b > 0 ? a > b : madeAt(tx) > madeAt(balance);
};

const monthOf = (tx: any) => {
  const date = new Date(Number(tx?.date) || 0);
  return date.getFullYear() * 12 + date.getMonth();
};

/** Whole minor units of the active currency. */
const minor = (value: number) => Math.round(roundMoney(value) * 10 ** moneyDigits());

/**
 * The day an entry's money moved: its own day, or for a tick made late, the
 * day the bill or pay was due (D7).
 */
export const moneyDayOf = (tx: any) => {
  const date = Number(tx?.date) || 0;
  const due = Number(tx?.scheduledFor);
  return startOfDay(due > 0 && due < date ? due : date);
};

/**
 * What an entry did to the bank, in minor units: + money in, − money out.
 * Card purchases and refunds to the card are on the card, moves to and from
 * savings stay in the bank (savings are a label), and corrections are the
 * balance itself: none of these is asked about.
 */
const bankChangeOf = (tx: any) => {
  if (isBalance(tx) || tx?.toSavings || tx?.fromSavings) return 0;
  if (String(tx?.id || "").startsWith("projected-")) return 0;
  if (tx?.paymentType === "credit") return 0;
  const amount = minor(Number(tx?.amount) || 0);
  return tx?.type === "income" ? amount : tx?.type === "expense" ? -amount : 0;
};

/**
 * True when `tx` was made after `balance` was given but is dated an earlier
 * day: the D7 question applies. Entries of the balance's own day made after
 * it are taken as after it (as today's amount takes them).
 */
export const isAfterBalance = (tx: any, balance: any) =>
  !!balance &&
  !isBalance(tx) &&
  bankChangeOf(tx) !== 0 &&
  cameAfter(tx, balance) &&
  (moneyDayOf(tx) < startOfDay(madeAt(balance)) ||
    // Entered on a later day for the balance's own day: the money may have
    // moved before the balance was typed or after; it is not known.
    (moneyDayOf(tx) === startOfDay(madeAt(balance)) && startOfDay(madeAt(tx)) > moneyDayOf(tx)) ||

    // Made on another phone before the balance was given that day, and
    // arriving after it (a partner's entry): the bank may have had it.
    (Number(tx?.savedAt) > 0 && Number(balance?.savedAt) > 0 && madeAt(tx) < madeAt(balance)));

/**
 * What entries of months before a balance's month, reaching the budget
 * after it was given, changed in the bank without the balance holding them
 * (D7: the cautious reading, spending and bills not in it, or answered
 * "no"), in minor units. The balance pinned what earlier months left as it
 * then stood (its carriedAt); these come on top of that pin.
 */
export const notHeldSince = (entries: any[], balance: any): number => {
  if (!balance) return 0;
  const month = monthOf(balance);
  let change = 0;
  for (const tx of entries) {
    if (monthOf(tx) >= month || !isAfterBalance(tx, balance) || heldBy(tx)) continue;
    change += bankChangeOf(tx);
  }
  return change;
};

/** The newest balance given in the month numbered year * 12 + month, or undefined. */
export const newestBalanceIn = (entries: any[], month: number) => newestBalances(entries).get(month);

/** Whether the balance holds `tx`: the answer given, or the cautious one. */
const heldBy = (tx: any) =>
  typeof tx?.inBalance === "boolean" ? tx.inBalance : bankChangeOf(tx) > 0;

/** The newest balance of each month among `entries` (by when it was made). */
const newestBalances = (entries: any[]) => {
  const newest = new Map<number, any>();
  for (const tx of entries) {
    if (!isBalance(tx)) continue;
    const kept = newest.get(monthOf(tx));
    if (!kept || madeAt(tx) > madeAt(kept) || (madeAt(tx) === madeAt(kept) && String(tx.id) > String(kept.id))) {
      newest.set(monthOf(tx), tx);
    }
  }
  return newest;
};

/**
 * The entries with their balances as they count: only the newest balance of
 * each month is kept, and it absorbs the month's entries made after it but
 * dated before it that it holds (see heldBy). Other entries are returned as
 * they are. Applying it twice changes nothing more.
 */
export const countedBalances = (entries: any[]): any[] => {
  const newest = newestBalances(entries);
  if (newest.size === 0) return entries;
  const kept = new Set(newest.values());
  return entries
    .filter((tx) => !isBalance(tx) || kept.has(tx))
    .map((tx) => {
      if (!kept.has(tx) || tx.absorbedFrom !== undefined) return tx;
      const absorbed = entries
        .filter((other) => monthOf(other) === monthOf(tx) && isAfterBalance(other, tx) && heldBy(other))
        .reduce((total, other) => total + bankChangeOf(other), 0);
      if (absorbed === 0) return tx;
      const own = (tx.type === "income" ? 1 : -1) * minor(Number(tx.amount) || 0);
      const counted = own - absorbed;
      return {
        ...tx,
        type: counted >= 0 ? "income" : "expense",
        category: counted >= 0 ? "Other Income" : "Other Expenses",
        amount: Math.abs(counted) / 10 ** moneyDigits(),
        // The amount it was saved with, before absorbing (also marks it done).
        absorbedFrom: own / 10 ** moneyDigits(),
      };
    });
};

/**
 * The balance the D7 question is about for `tx`, or null when there is none
 * to ask: the newest balance of its month, given before it was made, for a
 * day after it, and not answered yet. Screens that save an entry (add,
 * Quick add, an Apple Pay import, a partner's entry) ask
 * "Was this already in the balance you gave on <date>?" and save the answer
 * on the entry as `inBalance`.
 */
export const balanceQuestionOf = (tx: any, transactions: any[]) => {
  if (typeof tx?.inBalance === "boolean") return null;
  const balance = newestBalances(transactions).get(monthOf(tx));
  return balance && isAfterBalance(tx, balance) ? balance : null;
};
