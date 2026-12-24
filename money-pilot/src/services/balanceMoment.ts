// A balance given on Update balance, as it counts when the month is read
// (README D7, D11, D19 and D22). Pure (only the pure helpers of recurring
// and savingsPlan), so monthSummary can apply it to a month's entries and
// occurrences before adding them up.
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
//
// D22 (README §8.4): a typed balance is authoritative at its moment. Its
// correction is worked out when the month is read, never kept as a fixed
// difference: correction(K) = X_K − B⁻(K). A balance saved by version 2
// keeps its typed figure (`balanceAnchor`) and the bank effect of the
// month's entries and occurrences inside it when it was saved
// (`balanceInside`); the correction read is the stored one moved by what
// has changed inside it since (an entry added inside, edited or deleted),
// so B at the balance's moment stays the typed figure (withDerivedBalances).
//
// D19: pay and bills due on the day a balance is given are asked about on
// that screen ("Already in this balance?"), and the answer is kept on the
// balance (`sameDayIn`). sameDayReading reads a repeating occurrence of
// that day as the answer says.
import { moneyDigits, roundMoney } from "../utils/money";
import { isAutoPaid, isExpectedIncome, occurrencesForMonth } from "./recurring";
import { rolloverFrom } from "./savingsPlan";

const isBalance = (tx: any) => !!tx?.isAdjustment;

const startOfDay = (time: number) => {
  const day = new Date(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
};

/**
 * What is owed on the card is counted from December 2026, when the app
 * began to keep it (creditCard.ts re-exports it). A purchase or refund
 * marked "Credit" before then was paid from the bank on its day (README §3
 * rulings: card purchases before tracking lower B and are not in C).
 */
export const CARD_TRACKING_START = new Date(2026, 11, 1).getTime();

/**
 * An entry on the card as the card counts it: "Credit" and dated from
 * CARD_TRACKING_START on. Earlier ones are bank entries, so a balance holds
 * them like any spending (README D22; six-checks SC-3).
 */
const onTrackedCard = (tx: any) => tx?.paymentType === "credit" && !(Number(tx?.date) < CARD_TRACKING_START);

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
export const cameAfterBalance = (tx: any, balance: any) => cameAfter(tx, balance);

const monthOf = (tx: any) => {
  const date = new Date(Number(tx?.date) || 0);
  return date.getFullYear() * 12 + date.getMonth();
};
/** The month an entry's money moved in (moneyDayOf). */
const moneyMonthOf = (tx: any) => {
  const date = new Date(moneyDayOf(tx));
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
  // README §8.5 P-2 (2026-12-21): the day given as when the money really
  // moved ("Paid on" / "Received on", `actualDay`) decides; the entry is
  // dated that day too.
  if (typeof tx?.actualDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(tx.actualDay)) {
    const [y, m, d] = tx.actualDay.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
  }
  // A tick keeps its occurrence's day (`scheduledFor`); a payment typed and
  // linked to it (D10) names it (`paidFor`, "YYYY-MM-DD").
  const named =
    typeof tx?.paidFor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(tx.paidFor) && tx?.recurringTransactionId
      ? (() => {
          const [y, m, d] = tx.paidFor.split("-").map(Number);
          return new Date(y, m - 1, d).getTime();
        })()
      : 0;
  const due = Number(tx?.scheduledFor) > 0 ? Number(tx.scheduledFor) : named;
  return startOfDay(due > 0 && due < date ? due : date);
};

/**
 * What an entry did to the bank, in minor units: + money in, − money out.
 * Card purchases and refunds to the card are on the card, moves to and from
 * savings stay in the bank (savings are a label), and corrections are the
 * balance itself: none of these is asked about.
 */
export const bankChangeOf = (tx: any) => {
  if (isBalance(tx) || tx?.toSavings || tx?.fromSavings) return 0;
  if (String(tx?.id || "").startsWith("projected-")) return 0;
  if (onTrackedCard(tx)) return 0;
  const amount = minor(Number(tx?.amount) || 0);
  return tx?.type === "income" ? amount : tx?.type === "expense" ? -amount : 0;
};

/** An Apple Pay purchase bought on its own day after `balance` was given (its `purchasedAt`). */
const boughtAfter = (tx: any, balance: any) => {
  const bought = Number(tx?.purchasedAt);
  return bought > 0 && startOfDay(bought) === startOfDay(Number(tx?.date) || 0) && bought > madeAt(balance);
};

/** An Apple Pay purchase bought on its own day before `balance` was given (its `purchasedAt`). */
const boughtBefore = (tx: any, balance: any) => {
  const bought = Number(tx?.purchasedAt);
  return bought > 0 && startOfDay(bought) === startOfDay(Number(tx?.date) || 0) && bought < madeAt(balance);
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
    // moved before the balance was typed or after; it is not known. An
    // Apple Pay purchase knows when it was bought (`purchasedAt`, README
    // D7: "carry their own purchase time"): bought after the balance, it
    // is plainly after it, not asked about.
    (moneyDayOf(tx) === startOfDay(madeAt(balance)) &&
      startOfDay(madeAt(tx)) > moneyDayOf(tx) &&
      !boughtAfter(tx, balance)) ||
    // An Apple Pay purchase bought on the balance's own day before the
    // balance was typed and reaching the budget after it (a delayed import):
    // the bank may have had it, so the same question applies (README D7;
    // big-runs BR-3, #70915: answered Yes, it was counted twice).
    (moneyDayOf(tx) === startOfDay(madeAt(balance)) && boughtBefore(tx, balance)) ||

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
  // README D19 point 5: a payment that replaces the tick of an item answered
  // "Yes, already in this balance" is that answer's money, whatever day it
  // is dated (a bill due on the 1st paid on the 30th before): it counts
  // once, and B does not change. Its replaced tick leaves the balance's
  // correction (withDerivedBalances), so it must not also come on top of
  // the pin here (big-runs BR-1, #7771: counted twice).
  const replacing = entries.some((tx) => tx?.sameDayTick === true)
    ? new Set(withoutReplacedSameDayTicks(entries).filter((tx) => tx?.replacesSameDayTick === true && tx?.id !== undefined).map((tx) => tx.id))
    : null;
  for (const tx of entries) {
    if (monthOf(tx) >= month) continue;
    if (tx?.id !== undefined && replacing?.has(tx.id)) continue;
    // A card purchase (or a refund to the card) of an earlier month that
    // reached the budget after the balance: no bank effect (README §2.3),
    // so no balance holds it, but it changes that month's result, which the
    // pin holds as money from earlier months (R and S), while C takes it up
    // (D21 point 1). It comes on top of the pin, so B = pin + C stays the
    // bank and only R (or S) and C move (D22 point 4). Before card tracking
    // it was paid from the bank on its day (README §3): the same −amount.
    const card = cardResultOf(tx);
    if (card !== 0) {
      // A balance with the card pin (cardPastAt) counts card entries of
      // earlier months by what the card took up of them (creditCard.
      // cardPastShiftOf): a refund dated before a card "set" and entered
      // after it is in that set, so neither the card nor the bank moves
      // (six-checks SC-5). Without the pin (saved before it existed), as
      // before.
      if (hasCardPin(balance)) continue;
      if (cameAfter(tx, balance) && !heldBy(tx)) change += card;
      continue;
    }
    if (!isAfterBalance(tx, balance) || heldBy(tx)) continue;
    change += bankChangeOf(tx);
  }
  return change;
};

/** The balance saved what was owed on cards at its month's start (`cardPastAt`, README §11). */
const hasCardPin = (balance: any) =>
  balance?.cardPastAt !== undefined && balance?.cardPastAt !== null && Number.isFinite(Number(balance.cardPastAt));

/** A card purchase (−) or a refund to the card (+): what it does to its month's result, in minor units. */
const cardResultOf = (tx: any) => {
  if (!onTrackedCard(tx) || isBalance(tx) || isOccurrenceRow(tx) || tx?.type === "card") return 0;
  const amount = minor(Number(tx?.amount) || 0);
  if (tx?.type === "expense" && !tx?.toSavings) return -amount;
  if (tx?.type === "income" && tx?.refund === true) return amount;
  return 0;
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
export const countedBalances = (input: any[]): any[] => {
  const entries = withoutReplacedSameDayTicks(input);
  const newest = newestBalances(entries);
  if (newest.size === 0) return entries;
  const kept = new Set(newest.values());
  return entries
    .filter((tx) => !isBalance(tx) || kept.has(tx))
    .map((tx) => {
      // A balance kept with its typed figure is worked out with the month's
      // occurrences too (withDerivedBalances): what it holds is in that.
      if (!kept.has(tx) || tx.absorbedFrom !== undefined || isDerived(tx)) return tx;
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
 * README §8.5 round 3, Q-B for pay ticked early (the user's decision of
 * 2026-12-21: the time it was marked decides). A tick of a pay occurrence
 * made with the circle before its scheduled day (dated the day it was
 * marked, `scheduledFor` later) after a balance of its month was given:
 * the money may have come before that balance. D7's question is asked
 * ("Was it already in the balance you gave at <time>?"); until answered it
 * is inside (the bank does not rise). Only the newest balance of its month
 * given before it, on the day it was marked or the day before, is asked about.
 */
export const isEarlyPayTick = (tx: any) =>
  tx?.type === "income" &&
  tx?.paidByCheck === true &&
  !!tx?.recurringTransactionId &&
  typeof tx?.actualDay !== "string" &&
  Number(tx?.scheduledFor) > 0 &&
  startOfDay(Number(tx.scheduledFor)) > startOfDay(Number(tx?.date) || 0);

/** The balance an early pay tick is asked about (see isEarlyPayTick), or null. */
export const earlyPayBalanceOf = (tx: any, entries: any[]) => {
  if (!isEarlyPayTick(tx)) return null;
  let found: any = null;
  for (const balance of entries) {
    if (!isBalance(balance) || monthOf(balance) !== monthOf(tx) || !cameAfter(tx, balance)) continue;
    if (startOfDay(madeAt(balance)) > startOfDay(Number(tx.date) || 0)) continue;
    // Only a balance given on the day it was marked or the day before can
    // hold pay that came early: an older one cannot (asking would be noise,
    // and reading it inside would hide pay that came after it).
    const marked = new Date(Number(tx.date) || 0);
    const dayBefore = new Date(marked.getFullYear(), marked.getMonth(), marked.getDate() - 1).getTime();
    if (startOfDay(madeAt(balance)) < dayBefore) continue;
    if (!found || madeAt(balance) > madeAt(found) || (madeAt(balance) === madeAt(found) && String(balance.id) > String(found.id))) found = balance;
  }
  return found;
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
  // Round 3, Q-B: pay ticked early after a balance (see isEarlyPayTick).
  const early = earlyPayBalanceOf(tx, transactions);
  if (early) return early;
  const balance = newestBalances(transactions).get(monthOf(tx));
  return balance && isAfterBalance(tx, balance) ? balance : null;
};

// ---------------------------------------------------------------------------
// D19 and D22 (README §8.4, §11).

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n: number) => String(n).padStart(2, "0");
/** The local day key ("YYYY-MM-DD") of a moment. */
const dayKeyAt = (time: number) => {
  const day = new Date(time);
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
};
const dayStartOfKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
};
const nextDayStart = (time: number) => {
  const day = new Date(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
};
const isOccurrenceRow = (tx: any) => String(tx?.id || "").startsWith("projected-");
/** A moment after any entry's own day (year 2286). */
const FAR_FUTURE = 1e13;

/**
 * The occurrence a repeating row, or a tick of one, is for, as README §11
 * names it in `sameDayIn`: "tick-<templateId>-<YYYY-MM-DD>" (the id a tick
 * is saved under, recurring.tickIdOf). Null for anything else.
 */
export const occurrenceIdOf = (tx: any): string | null => {
  const template = tx?.recurringTransactionId;
  if (!template) return null;
  const named = [tx.occurrenceKey, tx.paidFor].find((key) => typeof key === "string" && DAY_KEY.test(key));
  const due = Number(tx.scheduledFor);
  return `tick-${template}-${named ?? dayKeyAt(due > 0 ? due : Number(tx.date) || 0)}`;
};

/** An entry's D19 key for one-off income or spending entered ahead for a balance's day (README §11). */
export const entryIdOf = (tx: any) => `entry-${tx?.id}`;

/**
 * Whether a balance reads D19 answers: one given by this version (it keeps
 * its typed figure, `balanceAnchor`), not one the released app saved before
 * the update (README §10.2 M3: those keep the released app's readings).
 */
const readsSameDay = (balance: any) => {
  if (typeof balance?.balanceAnchor !== "number" || !Number.isFinite(balance.balanceAnchor)) return false;
  const from = rolloverFrom();
  return !(typeof from === "number" && from > 0 && madeAt(balance) < from);
};

/** The balances that read D19 answers, by the local day they were given (start of day), oldest first. */
export type SameDayBalances = Map<number, any[]>;
export const sameDayBalancesOf = (entries: any[]): SameDayBalances => {
  const byDay: SameDayBalances = new Map();
  for (const tx of entries) {
    if (!isBalance(tx) || !readsSameDay(tx)) continue;
    const day = startOfDay(madeAt(tx));
    byDay.set(day, [...(byDay.get(day) ?? []), tx]);
  }
  for (const list of byDay.values()) {
    list.sort((a, b) => madeAt(a) - madeAt(b) || String(a.id).localeCompare(String(b.id)));
  }
  return byDay;
};

/**
 * README D19 point 3: the answer that counts for item `id` due on `day`, and
 * the balance it belongs to; null when no balance was given that day. An
 * item answered Yes at any balance of the day is settled; otherwise the
 * newest balance's answer counts (undefined: not answered). `byV1`: the
 * answer was recorded by the migration as the released app's reading.
 */
export const sameDayAnswerOf = (byDay: SameDayBalances, id: string, day: number) => {
  const list = byDay.get(day);
  if (!list?.length) return null;
  const answerIn = (balance: any) => {
    const value = balance?.sameDayIn && typeof balance.sameDayIn === "object" ? balance.sameDayIn[id] : undefined;
    return typeof value === "boolean" ? value : undefined;
  };
  const yes = list.find((balance) => answerIn(balance) === true);
  const balance = yes ?? newestAnswerOf(list, id);
  return { answer: answerIn(balance), balance, byV1: balance?.sameDayBy?.[id] === "v1" };
};

/**
 * README D19 point 3 with §8.5 P-13 ("Change"): when the answer was given.
 * An answer changed on purpose was given when it was changed
 * (`sameDayChanged[id]`), so a balance typed between the first answer and
 * the change (which could not ask about an item then settled, or asked and
 * left it) never outranks the person's newest answer. Otherwise the
 * balance's own moment.
 */
const answerTimeOf = (balance: any, id: string) => {
  const changed = balance?.sameDayChanged && typeof balance.sameDayChanged === "object" ? Number(balance.sameDayChanged[id]) || 0 : 0;
  const value = balance?.sameDayIn && typeof balance.sameDayIn === "object" ? balance.sameDayIn[id] : undefined;
  return typeof value === "boolean" ? Math.max(madeAt(balance), changed) : madeAt(balance);
};

/** The balance of `list` (oldest first) whose answer about `id` is the newest (the last on a tie). */
const newestAnswerOf = (list: any[], id: string) => {
  let best = list[list.length - 1];
  for (const balance of list) if (answerTimeOf(balance, id) > answerTimeOf(best, id)) best = balance;
  return best;
};

/**
 * README §8.5 P-4 (approved 2026-12-21): the answer that counts for a late
 * item `id` due on `day` (pay past its day not received, a bill not paid)
 * asked at a balance given on a later day of the same month: the balance
 * lists it in `lateAsked` (pay) or holds an answer for it in `sameDayIn`.
 * As D19 point 3: an answer Yes settles it; otherwise the newest asking
 * balance's answer counts (undefined: asked, not answered). Null when no
 * balance asked.
 */
export const lateAnswerOf = (byDay: SameDayBalances, id: string, day: number) => {
  const month = (time: number) => {
    const date = new Date(time);
    return date.getFullYear() * 12 + date.getMonth();
  };
  let found: { answer: boolean | undefined; balance: any; byV1: false } | null = null;
  // Oldest answer first (answerTimeOf: an answer changed on purpose counts from when it was changed, P-13).
  const asking: any[] = [];
  for (const balanceDay of [...byDay.keys()].sort((a, b) => a - b)) {
    if (balanceDay <= day || month(balanceDay) !== month(day)) continue;
    asking.push(...(byDay.get(balanceDay) ?? []));
  }
  asking.sort((a, b) => answerTimeOf(a, id) - answerTimeOf(b, id));
  {
    for (const balance of asking) {
      const value = balance?.sameDayIn && typeof balance.sameDayIn === "object" ? balance.sameDayIn[id] : undefined;
      const answer = typeof value === "boolean" ? value : undefined;
      // Every balance of a later day of the month asks about an item still
      // unsettled (an item settled before it is not read here at all, and
      // one whose earlier tick was deleted later is in question, as P-11
      // reads an item of the balance's own day). `lateAsked` records what
      // the screen listed; the reading does not depend on it.
      if (found?.answer === true) return found;
      found = { answer, balance, byV1: false };
    }
  }
  return found;
};

/**
 * README D19 point 3 across the balance of an item's own day and the later
 * balances that ask about it late (§8.5 P-4): an answer Yes settles it;
 * otherwise the newest asking balance's answer counts.
 */
export const itemAnswerOf = (byDay: SameDayBalances, id: string, day: number, late = true, isPay = true) => {
  const own = sameDayAnswerOf(byDay, id, day);
  if (own?.answer === true || !late) return own;
  const after = lateAnswerOf(byDay, id, day);
  // A late bill is governed only by an answer given (no answer leaves it
  // due, as before P-4); late pay also when not answered (in question).
  if (after && (isPay || after.answer !== undefined) && (!own || madeAt(after.balance) > madeAt(own.balance))) return after;
  return own;
};

/**
 * A repeating occurrence due on the day a balance was given, read as the
 * answer to "Already in this balance?" says (README D19 point 2 and 4).
 *
 * Pay (direct deposit too): Yes, received that day; No, still to come until
 * it is ticked (a direct deposit is not assumed to arrive later that day);
 * no answer, "in question" (`inQuestion`): not received, not still to come
 * and nothing added to the bank, but in the month's pay for the saving,
 * whose share is held from the bank. It is read here as money already in
 * the balance (inside it, D22), so the balance's correction takes it back
 * out and the bank stays the typed figure; Rcv and the month's result leave
 * it out.
 *
 * Bills (autopay too): Yes, paid that day, inside the balance; No, still
 * due, and an autopay goes out at the end of that day; no answer, still
 * due, and an autopay is not taken until answered or ticked (it may be in
 * the balance already). `sameDayPaid` is when it counts as paid (null:
 * not until then), read by recurring.isAutoPaid.
 *
 * Answers the migration recorded for balances the released app saved keep
 * that app's reading: the row as it is.
 */
export const sameDayReading = (row: any, byDay: SameDayBalances) => {
  if (!isOccurrenceRow(row) || byDay.size === 0) return row;
  const id = occurrenceIdOf(row);
  if (!id) return row;
  const day = startOfDay(Number(row.date) || 0);
  // README §8.5 P-4: late pay asked at a balance of a later day: Yes,
  // received on its day (inside that balance); No, still to come; not
  // answered, in question (as D19 point 4). A late bill: Yes, paid on its
  // day inside that balance (also when the answer was changed to Yes later,
  // "Change", P-13, with no tick made); No and no answer leave it due. The
  // newest asking balance's answer counts unless one said Yes (point 3).
  const found0 = itemAnswerOf(byDay, id, day, !row.autoPay, row.type === "income");
  // Round 3 D3 (MR-87, the user's legacy-balance decision of 2026-12-21): the
  // released app's reading of pay that is not a direct deposit (recorded by
  // the migration, M3 (b)) is an assumption, not a verified fact: it is read
  // as no answer (D19 point 4: in question). Automatic items and bills keep
  // that app's reading: the row as it is.
  const v1Pay = !!found0 && found0.byV1 && row.type === "income" && row.autoPay !== true;
  const found = v1Pay ? { ...found0!, answer: undefined, byV1: false } : found0;
  if (!found || found.byV1) return row;
  const { answer } = found;
  // Kept on the row, so the balance screens ask only what is still open.
  row = { ...row, sameDayAnswer: answer };
  if (row.type === "income") {
    if (answer === true) return row.awaitsConfirming ? { ...row, awaitsConfirming: false } : row;
    if (answer === false) return row.awaitsConfirming ? row : { ...row, awaitsConfirming: true };
    return { ...row, awaitsConfirming: false, inQuestion: true };
  }
  if (row.type === "expense") {
    if (answer === true) return { ...row, sameDayPaid: day };
    if (answer === false) return row.autoPay ? { ...row, sameDayPaid: nextDayStart(day) } : row;
    return row.autoPay ? { ...row, sameDayPaid: null } : row;
  }
  return row;
};

/**
 * Spending entered ahead for a balance's day and left without an answer
 * (README D19 point 4, sameDayEntryReading): still due, held from its day
 * on, and not out of the bank until it is answered.
 */
export const isHeldDue = (tx: any, at?: number) =>
  tx?.heldDue === true &&
  // Spending answered "not yet" leaves the bank at the end of its day
  // (README D19 point 2): held only until then (`heldUntil`, the next day's
  // start), read at `at`.
  !(Number(tx?.heldUntil) > 0 && at !== undefined && Number.isFinite(at) && at >= Number(tx.heldUntil));

/** Pay in question (README D19 point 4): not received, not still to come. */
export const isInQuestion = (tx: any) => tx?.inQuestion === true;

/** A balance worked out when read (README D22): it keeps its typed figure and what was inside it. */
const isDerived = (tx: any) =>
  isBalance(tx) &&
  typeof tx?.balanceAnchor === "number" &&
  Number.isFinite(tx.balanceAnchor) &&
  typeof tx?.balanceInside === "number" &&
  Number.isFinite(tx.balanceInside);

/**
 * What a row did to the bank by `at`, in minor units (README §2.3): money
 * in +, money out −. A repeating occurrence counts when it was received or
 * paid by then (pay in question as received: see sameDayReading); a card
 * payment leaves the bank; card purchases, refunds to the card, moves to
 * and from savings, balances and rows carried from other months do not.
 */
const rowEffectAt = (tx: any, at: number) => {
  if (isBalance(tx) || tx?.toSavings || tx?.fromSavings || tx?.carriedDue || tx?.aheadDue || isHeldDue(tx, at)) return 0;
  if (tx?.olderCardBalance === true || tx?.history === true) return 0;
  const amount = minor(Number(tx?.amount) || 0);
  if (tx?.type === "card") return tx.cardAction === "paid" ? -amount : 0;
  if (onTrackedCard(tx)) return 0;
  // An entry counts on its own day (a tick made later is dated then): only
  // income entered ahead and not confirmed has not come at all.
  if (tx?.type === "income") return isExpectedIncome(tx, new Date(isOccurrenceRow(tx) ? at : FAR_FUTURE)) ? 0 : amount;
  if (tx?.type === "expense") return isOccurrenceRow(tx) ? (isAutoPaid(tx, at) ? -amount : 0) : -amount;
  return 0;
};

/**
 * README D22: whether a row of the balance's month is inside the balance
 * (B⁻(K) counts it). A repeating occurrence is inside when its day is not
 * after the balance's (it counts by then or not at all). An entry is inside
 * when its money moved by the balance's day and it was made before the
 * balance, or made after it and answered "already in" (or, unanswered,
 * money in: D7's cautious reading). A tick of an item the balance's day
 * asked about (D19) follows the answer: Yes, inside; No, not; unanswered,
 * pay inside and a bill not, until its own question is answered (point 5).
 */
const insideOf = (tx: any, balance: any, byDay: SameDayBalances) => {
  const day = startOfDay(madeAt(balance));
  if (isOccurrenceRow(tx)) return startOfDay(Number(tx.date) || 0) <= day;
  if (moneyDayOf(tx) > day) return false;
  const after = cameAfter(tx, balance);
  const id = after ? occurrenceIdOf(tx) : null;
  if (id) {
    const itemDay = dayStartOfKey(id.slice(-10));
    // README §8.5 P-4: an item asked late at a balance of a later day follows that answer as D19 point 5 does.
    const found = itemAnswerOf(byDay, id, itemDay, tx?.autoPay !== true, tx.type === "income");
    if (found && !found.byV1 && cameAfter(tx, found.balance) && madeAt(found.balance) <= madeAt(balance)) {
      if (found.answer === true) return true;
      if (String(found.balance.id) === String(balance.id)) {
        if (found.answer === false) return false;
        return typeof tx.inBalance === "boolean" ? tx.inBalance : tx.type === "income";
      }
    }
    // README D19 point 3, §8.5 P-4 and P-13: the newest answer counts. "No,
    // not in the balance", given with this balance or after it was made
    // (a newer balance asking again, or an answer changed later), says the
    // money had not come by this balance either: a tick made after it is
    // not inside it (the same balance typed again changes nothing, C-1).
    if (found && !found.byV1 && found.answer === false && cameAfter(tx, balance) && answerTimeOf(found.balance, id) >= madeAt(balance)) return false;
  }
  if (!after) {
    // README §8.5 round 3 (Q-B): income entered ahead, made before this
    // balance and confirmed "Received" after it, was asked D7's question
    // then ("Was it already in the balance you gave on <date>?"): the answer
    // decides. Not answered, it is inside (cautious: the bank does not rise).
    if (typeof tx.inBalance === "boolean" && Number(tx.confirmedAt) > madeAt(balance)) return tx.inBalance;
    // Entered ahead for the balance's own day: the answer decides (D19).
    // Spending already read as "not yet" at its own day's balance
    // (sameDayEntryReading moved it to the next day's start) is not an item
    // of a balance given that next day: made before that balance and dated
    // by it, it is inside it like any entry (D22).
    const readNotYet = tx.sameDayAnswer === false && (tx.type === "expense" || isCardPayment(tx));
    // Spending answered "not yet" kept on its own day (heldUntil): not inside
    // the balance of that day; inside a balance given on a later day.
    if (readNotYet && Number(tx.heldUntil) > 0) return startOfDay(Number(tx.date) || 0) < day;
    // A payment read as dated the next day's start (a bill's payment typed
    // ahead, or a card payment, not answered Yes) is out of the bank only
    // from then: not inside its own day's balance, as the month reads it,
    // so deleting or editing it later never moves that balance (README D22;
    // six-checks SC-4). Inside a balance given on a later day.
    if (readNotYet) return startOfDay(Number(tx.date) || 0) <= day;
    if (!readNotYet && isEnteredAhead(tx) && startOfDay(Number(tx.date) || 0) === day) {
      const found = sameDayAnswerOf(byDay, entryIdOf(tx), day);
      // Spending (a card payment too) is inside only when answered Yes; not
      // answered, it is still to pay (D19 point 4, sameDayEntryReading).
      // Income not answered is in question, cautiously inside.
      const money = tx.type === "income" ? found?.answer === false : found?.answer !== true;
      if (found && !found.byV1 && String(found.balance.id) === String(balance.id) && money) return false;
    }
    return true;
  }
  return isAfterBalance(tx, balance) && heldBy(tx);
};

/**
 * README D22: the bank effect of the rows inside `balance` (its month's
 * entries and repeating occurrences, as the month reads them), in minor
 * units. Saved with a balance as `balanceInside` (in major units) and
 * worked out again whenever the month is read.
 */
export const insideTotalOf = (rows: any[], balance: any, byDay: SameDayBalances = sameDayBalancesOf(rows)) => {
  const month = monthOf(balance);
  const at = madeAt(balance);
  let total = 0;
  for (const tx of rows) {
    if (tx === balance || isBalance(tx) || monthOf(tx) < month) continue;
    // Dated a later month (a tick made then for a day before the balance):
    // only when made after it, and then as D7 and D19 read it.
    if (monthOf(tx) > month && (isOccurrenceRow(tx) || !cameAfter(tx, balance))) continue;
    const effect = rowEffectAt(tx, at);
    if (effect === 0) continue;
    // Round 3, Q-B: pay ticked early after this balance, the newest of its
    // month given before it: the answer, or inside until answered.
    if (isEarlyPayTick(tx) && cameAfter(tx, balance)) {
      const asked = earlyPayBalanceOf(tx, rows);
      if (asked && String(asked.id) === String(balance.id) && madeAt(asked) === madeAt(balance)) {
        if (tx.inBalance !== false) total += effect;
        continue;
      }
    }
    if (insideOf(tx, balance, byDay)) total += effect;
  }
  return total;
};

/**
 * The month's rows with each balance kept with its typed figure worked out
 * as README D22 says: its correction is the one saved, moved by the
 * opposite of what has changed inside it since (balanceInside then, the
 * rows inside it now). So adding, editing or deleting an entry dated before
 * a balance changes the correction, never the bank at the balance's moment.
 * `entered`: the month's entries as they count (countedBalances), the kept
 * balance among them; `repeating`: the month's occurrences (sameDayReading
 * applied); `all`: every entry (for the balances of each day). Applying it
 * twice changes nothing more.
 */
export const withDerivedBalances = (given: any[], repeating: any[], all: any[]) => {
  const answers = sameDayBalancesOf(all);
  // MR-88: spending entered ahead for a released-app balance's day.
  const v1 = v1BalancesByDayOf(all);
  // README D19: one-off income entered ahead for a balance's day, as answered.
  const entered = answers.size || v1.size ? given.map((tx) => sameDayEntryReading(tx, answers, v1)) : given;
  if (!entered.some((tx) => isDerived(tx) && tx.derivedFrom === undefined)) return entered;
  // Entries dated a later month count in that month's bank; one made after
  // the balance for a day before it is inside it as D7 reads it, so they
  // are looked at too (insideTotalOf keeps only those).
  const month = Math.min(...entered.filter(isDerived).map(monthOf));
  const later = all.filter((tx) => !isBalance(tx) && !isOccurrenceRow(tx) && monthOf(tx) > month && moneyMonthOf(tx) <= month + 1);
  const rows = [...entered, ...repeating, ...later];
  const byDay = answers;
  return entered.map((tx) => {
    if (!isDerived(tx) || tx.derivedFrom !== undefined) return tx;
    const unit = 10 ** moneyDigits();
    const saved = (tx.type === "income" ? 1 : -1) * minor(Number(tx.amount) || 0);
    const counted = saved + minor(tx.balanceInside) - insideTotalOf(rows, tx, byDay);
    if (counted === saved) return { ...tx, derivedFrom: saved / unit };
    return {
      ...tx,
      type: counted >= 0 ? "income" : "expense",
      category: counted >= 0 ? "Other Income" : "Other Expenses",
      amount: Math.abs(counted) / unit,
      // The difference it was saved with (also marks it worked out).
      derivedFrom: saved / unit,
    };
  });
};

/**
 * README D19 point 5: the tick a balance screen saves for an item answered
 * "Yes, already in this balance" (`sameDayTick`) is that answer, not a
 * payment of its own. A later tick or a typed entry linked to the same
 * occurrence (D10 links to it: recurring.billLinkOf leaves these ticks out)
 * is the same money: it replaces the answer's tick, its amount counts, once.
 */
export const withoutReplacedSameDayTicks = (entries: any[]) => {
  if (!entries.some((tx) => tx?.sameDayTick === true)) return entries;
  const others = new Set<string>();
  for (const tx of entries) {
    if (tx?.sameDayTick === true || isBalance(tx) || isOccurrenceRow(tx)) continue;
    const id = occurrenceIdOf(tx);
    if (id) others.add(id);
  }
  // The answer's tick counts only while a balance of its day holds the
  // answer Yes: a balance deleted takes its answers with it.
  const byDay = sameDayBalancesOf(entries);
  const answered = (tx: any) => {
    const id = occurrenceIdOf(tx);
    return !!id && sameDayAnswerOf(byDay, id, startOfDay(madeAt(tx)))?.answer === true;
  };
  // The payment that replaces an answer's tick is that answer's money: its
  // amount replaces the scheduled one and it settles the occurrence (point
  // 5), so a bill is not left with a rest to pay (`replacesSameDayTick`,
  // read by recurring.occurrencesForMonth).
  const replaced = new Set<string>();
  for (const tx of entries) {
    const id = tx?.sameDayTick === true ? occurrenceIdOf(tx) : null;
    if (id && others.has(id) && answered(tx)) replaced.add(id);
  }
  return entries
    .filter((tx) => !(tx?.sameDayTick === true && (others.has(occurrenceIdOf(tx) ?? "") || !answered(tx))))
    .map((tx) =>
      replaced.size > 0 && tx?.sameDayTick !== true && !isBalance(tx) && !isOccurrenceRow(tx) && replaced.has(occurrenceIdOf(tx) ?? "")
        ? { ...tx, replacesSameDayTick: true }
        : tx
    );
};

/**
 * README D19 with a later confirmation: one-off income entered ahead for a
 * day a balance was then given on, which that balance holds (answered Yes,
 * or not answered: "in question", cautiously inside, point 5). Confirmed
 * later, it stays on its own day; otherwise a confirmation dates it on the
 * day it arrived (README §3 rulings, Appendix A.12).
 */
export const insideSameDayBalance = (tx: any, transactions: any[]) => {
  if (!isEnteredAhead(tx) || tx?.type !== "income") return false;
  const found = sameDayAnswerOf(sameDayBalancesOf(transactions), entryIdOf(tx), startOfDay(Number(tx.date) || 0));
  return !!found && !found.byV1 && cameAfter(found.balance, tx) && found.answer !== false;
};

/**
 * README D7 and §8.5 class F (P-2, the part D7 already says): a tick made
 * late, after a balance given after its due day, that the balance holds
 * (answered "already in it", or money in not yet answered) moved its money
 * on the due day. So it counts in the due day's month (that month's
 * result, its saving kept and R), not in the month it was ticked. Only the
 * month changes: B is as D22 reads it either way (the entry is inside the
 * balance). A late tick the balance does not hold, or one with no balance
 * between its due day and the tick, keeps its own day (P-2, awaiting the
 * user). The entry is read with `date` (and `localDate`) moved to noon of
 * its due day; the same list when none moves. Applying it twice changes
 * nothing more.
 */
const lateInsideCache = new WeakMap<any[], { length: number; out: any[] }>();
export const lateTicksOnDueDays = (entries: any[]): any[] => {
  if (!Array.isArray(entries)) return entries;
  const cached = lateInsideCache.get(entries);
  if (cached && cached.length === entries.length) return cached.out;
  const monthKey = (time: number) => {
    const day = new Date(time);
    return day.getFullYear() * 12 + day.getMonth();
  };
  const late = entries.filter(
    (tx) =>
      !isBalance(tx) &&
      !isOccurrenceRow(tx) &&
      tx?.recurringTransactionId &&
      tx?.sameDayTick !== true &&
      // README §8.5 P-2 (2026-12-21): a day given as when the money moved
      // ("Paid on" / "Received on", actualDay) is never moved. Without one, a
      // tick or a payment typed after a balance that holds it moved its money
      // before that balance: on its due day (its typed date, after the
      // balance, cannot be when it moved; triage-2 R2).
      typeof tx?.actualDay !== "string" &&
      bankChangeOf(tx) !== 0 &&
      monthKey(moneyDayOf(tx)) < monthKey(Number(tx?.date) || 0)
  );
  let out = entries;
  if (late.length > 0) {
    // Every balance given, not only the newest of its month: a tick a
    // balance held moved its money on its due day, and a later balance
    // (which holds it too, D22) never moves it back into the month it was
    // ticked (D20: historical records never change silently; CUST-10).
    const balances = entries.filter(isBalance);
    const byDay = sameDayBalancesOf(entries);
    const moved = new Map<any, any>();
    for (const tx of late) {
      const due = moneyDayOf(tx);
      // README §8.5 P-2: a tick made with the circle knows no day its money
      // moved; a payment typed with the item's name is dated as typed, which
      // stands unless it is after the balance that holds it (its money moved
      // before that balance: triage-2 R2).
      const typedOn = tx?.paidByCheck === true ? null : startOfDay(Number(tx?.date) || 0);
      const held = balances.some(
        (balance) =>
          startOfDay(madeAt(balance)) >= due &&
          cameAfter(tx, balance) &&
          insideOf(tx, balance, byDay) &&
          (typedOn === null || typedOn > startOfDay(madeAt(balance)))
      );
      if (!held) continue;
      const day = new Date(due);
      moved.set(tx, {
        ...tx,
        date: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12).getTime(),
        localDate: dayKeyAt(due),
      });
    }
    if (moved.size > 0) out = entries.map((tx) => moved.get(tx) ?? tx);
  }
  lateInsideCache.set(entries, { length: entries.length, out });
  if (out !== entries) lateInsideCache.set(out, { length: out.length, out });
  return out;
};

/**
 * README D19 point 4 with D8: spending entered ahead for a balance's day and
 * still without an answer, as sameDayEntryReading reads it (`heldDue`).
 * Like an unpaid bill it is owed on after its month ends, so a later month
 * lists it as still due (monthSummary.summarizeMonth). `entries`: every
 * entry, on their days.
 */
export const heldDueEntries = (entries: any[]) => {
  const byDay = sameDayBalancesOf(entries);
  if (byDay.size === 0) return [];
  // Spending answered "not yet" is paid at the end of its own day: never owed on.
  return entries.map((tx) => sameDayEntryReading(tx, byDay)).filter((tx) => isHeldDue(tx) && !(Number(tx?.heldUntil) > 0));
};

/**
 * README D19 point 4, last line: "The question shows again each time the
 * app opens until it is answered." An item a balance's day asked about
 * (point 1) is open when the answer that counts for it (point 3) is
 * missing: `row` is a repeating occurrence of that day as the month reads
 * it (sameDayReading marks it `sameDayAnswer: undefined`), or an entry
 * made ahead for that day (as sameDayEntryReading reads it). Ticked,
 * skipped, confirmed or answered items are not open, nor items of balances
 * the released app saved (their answers are the migration's, M3). Returns
 * the item's D19 key and the balance the answer is kept on (the newest of
 * the day), or null.
 */
export const openSameDayItemOf = (row: any, byDay: SameDayBalances): { id: string; balance: any } | null => {
  if (byDay.size === 0) return null;
  if (isOccurrenceRow(row)) {
    if (!Object.prototype.hasOwnProperty.call(row, "sameDayAnswer") || row.sameDayAnswer !== undefined) return null;
    const id = occurrenceIdOf(row);
    const found = id ? sameDayAnswerOf(byDay, id, startOfDay(Number(row.date) || 0)) : null;
    return id && found && !found.byV1 && found.answer === undefined ? { id, balance: found.balance } : null;
  }
  if (!isEnteredAhead(row) || (row?.type === "income" && row?.paidByCheck === true)) return null;
  const found = sameDayAnswerOf(byDay, entryIdOf(row), startOfDay(Number(row.date) || 0));
  if (!found || found.byV1 || found.answer !== undefined || !cameAfter(found.balance, row)) return null;
  return { id: entryIdOf(row), balance: found.balance };
};

/**
 * The balance with the answer to "Already in this balance?" for item `id`
 * kept on it (README D19 point 3, `sameDayIn`), as a later answer saves it
 * (point 4). Everything else on the balance stays: its typed figure and
 * what was inside it when it was given, so its correction is worked out
 * again (D22) and the bank at its moment stays the typed figure.
 */
export const withSameDayAnswer = (balance: any, id: string, answer: boolean) => ({
  ...balance,
  sameDayIn: { ...(balance?.sameDayIn && typeof balance.sameDayIn === "object" ? balance.sameDayIn : {}), [id]: answer },
});

/** One-off income or spending entered on an earlier day for the day it is dated (README D19 point 1). */
const isEnteredAhead = (tx: any) =>
  !isBalance(tx) &&
  !isOccurrenceRow(tx) &&
  // A payment typed ahead and linked to an item (D10) is entered ahead too;
  // a tick (the circle) is dated the day it is made, never ahead.
  !(tx?.recurringTransactionId && tx?.paidByCheck === true) &&
  !tx?.toSavings &&
  !tx?.fromSavings &&
  tx?.paymentType !== "credit" &&
  (tx?.type === "income" || tx?.type === "expense" || isCardPayment(tx)) &&
  startOfDay(madeAt(tx)) < startOfDay(Number(tx?.date) || 0);

/** A payment to the card: money out of the bank (README §2.3). */
const isCardPayment = (tx: any) => tx?.type === "card" && tx?.cardAction === "paid";

/**
 * README D19 for card payments entered ahead for a balance's own day, as
 * sameDayEntryReading reads them for the bank: not answered Yes, the
 * payment is read as made at the next day's start, so the card's figure
 * (creditCard.cardOwed) moves with the bank, never before it.
 */
export const cardPaymentsAsAnswered = (transactions: any[]) => {
  if (!transactions.some(isCardPayment)) return transactions;
  const byDay = sameDayBalancesOf(transactions);
  if (byDay.size === 0) return transactions;
  let changed = false;
  const out = transactions.map((tx) => {
    if (!isCardPayment(tx)) return tx;
    const read = sameDayEntryReading(tx, byDay);
    if (read !== tx) changed = true;
    return read;
  });
  return changed ? out : transactions;
};

/**
 * MR-88: the balances the released app saved (before the update: anchored
 * by the migration, `readsSameDay` false), by the local day they were
 * given, oldest first.
 */
export const v1BalancesByDayOf = (entries: any[]): SameDayBalances => {
  const byDay: SameDayBalances = new Map();
  for (const tx of entries) {
    if (!isBalance(tx) || readsSameDay(tx) || typeof tx?.balanceAnchor !== "number" || !Number.isFinite(tx.balanceAnchor)) continue;
    const day = startOfDay(madeAt(tx));
    byDay.set(day, [...(byDay.get(day) ?? []), tx]);
  }
  for (const list of byDay.values()) list.sort((a, b) => madeAt(a) - madeAt(b) || String(a.id).localeCompare(String(b.id)));
  return byDay;
};

/** MR-88: the reading "not yet" for plain spending entered ahead that a released-app balance of its day listed (M3 (b)), or null. */
const v1AheadSpendingOf = (v1ByDay: SameDayBalances | undefined, tx: any, day: number) => {
  if (!v1ByDay?.size || tx?.type !== "expense" || tx?.recurringTransactionId || isCardPayment(tx)) return null;
  const id = entryIdOf(tx);
  const balance = (v1ByDay.get(day) ?? []).find((b) => b?.sameDayBy?.[id] === "v1" && b?.sameDayIn && typeof b.sameDayIn === "object" && id in b.sameDayIn);
  return balance ? { answer: false as boolean | undefined, balance, byV1: false } : null;
};

/**
 * README D19 for one-off income entered ahead for the day a balance was
 * given (asked as `entry-<id>`), until it is confirmed: Yes, received that
 * day (inside the balance); No, still to come until confirmed; no answer,
 * "in question" like pay (received-like here, inside the balance, so the
 * correction takes it back out; not in Rcv or the month's result).
 */
const sameDayEntryReading = (tx: any, byDay: SameDayBalances, v1ByDay?: SameDayBalances) => {
  if ((byDay.size === 0 && !v1ByDay?.size) || !isEnteredAhead(tx)) return tx;
  if (tx?.type === "expense" || isCardPayment(tx)) {
    // Spending (a card payment too) answered "not yet": it leaves the bank
    // at the end of its day (README D19 point 2), so it is read as dated
    // the next day's start: still to pay (Due) on the balance's day, paid
    // from the next. Not answered: "a bill still due" (D19 point 4), never
    // inside the typed figure without an answer (it would be counted as
    // done, and L and A would not hold it). Read as "not yet" too, so L and
    // A hold it; from the next day it is out of B rather than in Due (the
    // same L and A).
    const day = startOfDay(Number(tx.date) || 0);
    // MR-88 (the user's decision of 2026-12-21): plain spending entered
    // ahead for the day of a balance the released app saved (one M3 (b)
    // listed it for) is not inside that balance: it is read as answered
    // "not yet" (README D19 point 2, it lowers B at the end of that day),
    // whatever the migration stored (budgets migrated before the decision
    // stored true). A balance of this version that day answers instead.
    const found = sameDayAnswerOf(byDay, entryIdOf(tx), day) ?? v1AheadSpendingOf(v1ByDay, tx, day);
    if (!found || found.byV1 || found.answer === true || !cameAfter(found.balance, tx)) return tx;
    // Spending (not a card payment, not a bill's payment) left without an answer: README D19
    // point 4, "a bill still due". It is held (in Due, DueBeforeP and
    // cash(t) from its day) and not taken from B until it is answered
    // (`heldDue`, read by isHeldDue). A balance given on a later day ends
    // the hold: made before that balance and dated before it, the entry is
    // inside it (D7, D22), so it is read as spent at the next day's start,
    // as "not yet" is (README gap G-heldLater, triage-3: the later balance
    // already holds it, so holding it again would count it twice).
    // A payment linked to a bill (D10) is that bill's tick: unanswered, it
    // moves money at its own moment (point 5), as before.
    if (found.answer === undefined && tx?.type === "expense" && !tx?.recurringTransactionId && ![...byDay.keys()].some((other) => other > day))
      return { ...tx, heldDue: true };
    // Plain spending answered "not yet" (README D19 point 2: "spending lowers
    // B at the end of day(K)"): it stays on its own day, so it is still to pay
    // before a payday the next day (DueBeforeP, cash(day(K))) and counts in
    // day(K)'s month, and it is held (not out of B) until the end of that day
    // (`heldUntil`). Read as dated the next day's start before, it fell on a
    // payday the next day (Ahead, A too high by it) and into the next month
    // when day(K) was a month's last (finish-fixes BR-6, #50768).
    if (found.answer === false && tx?.type === "expense" && !tx?.recurringTransactionId)
      return { ...tx, sameDayAnswer: false, heldDue: true, heldUntil: nextDayStart(day) };
    return { ...tx, date: nextDayStart(day), sameDayAnswer: false };
  }
  if (tx?.type !== "income" || tx?.paidByCheck === true) return tx;
  const found = sameDayAnswerOf(byDay, entryIdOf(tx), startOfDay(Number(tx.date) || 0));
  if (!found || found.byV1 || !cameAfter(found.balance, tx)) return tx;
  if (found.answer === true) return { ...tx, paidByCheck: true, sameDayAnswer: true };
  if (found.answer === false) return { ...tx, sameDayAnswer: false };
  return { ...tx, paidByCheck: true, inQuestion: true };
};

/**
 * README §8.5 P-10 (approved 2026-12-21): the direct deposits a balance
 * holds because they were ticked as received before their day (an early
 * tick made, and dated, before the balance; the pay's day after the
 * balance's). Kept on the balance as `aheadIn` (their D19 ids), so the app
 * knows later that a tick it held was deleted.
 */
export const aheadTicksInside = (transactions: any[], recurringTransactions: any[], balanceAt: number): string[] => {
  const deposits = new Set(
    (recurringTransactions || []).filter((item) => item?.type === "income" && item?.autoPay).map((item) => String(item.id))
  );
  if (!deposits.size) return [];
  const day = startOfDay(balanceAt);
  const ids = new Set<string>();
  for (const tx of transactions || []) {
    if (tx?.type !== "income" || isBalance(tx) || isOccurrenceRow(tx) || !deposits.has(String(tx?.recurringTransactionId))) continue;
    // Inside it (D22): made before it, its money moved by the balance's day.
    if (!(madeAt(tx) <= balanceAt) || !(startOfDay(Number(tx.date)) <= day)) continue;
    const id = occurrenceIdOf(tx);
    const key = id ? id.slice(-10) : "";
    if (!DAY_KEY.test(key)) continue;
    const due = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10))).getTime();
    // Ahead: dated before its day, and its day after the balance's.
    if (!(startOfDay(Number(tx.date)) < due) || !(due > day)) continue;
    ids.add(id!);
  }
  return [...ids].sort();
};

/**
 * README §8.5 P-10: the D19 ids of direct deposits now "in question"
 * because the early tick the newest balance held was deleted: listed in
 * that balance's `aheadIn` and ticked by no entry now. (A skipped one has
 * no row; one ticked again counts as ticked; a balance given since the
 * delete does not list it.)
 */
export const withdrawnAheadTicks = (transactions: any[]): Set<string> => {
  let newest: any = null;
  for (const tx of transactions || []) if (isBalance(tx) && (!newest || madeAt(tx) > madeAt(newest))) newest = tx;
  if (!newest || !Array.isArray(newest.aheadIn) || !newest.aheadIn.length) return new Set();
  const out = new Set<string>(newest.aheadIn.map(String));
  for (const tx of transactions || []) {
    if (tx?.type !== "income" || isBalance(tx) || isOccurrenceRow(tx) || !tx?.recurringTransactionId) continue;
    const id = occurrenceIdOf(tx);
    if (id) out.delete(id);
  }
  return out;
};

/** Whether `row` (an occurrence of this month) is a direct deposit in question under P-10, its day reached by `now`. */
export const isWithdrawnAhead = (row: any, withdrawn: Set<string>, now?: Date) => {
  if (!withdrawn.size || !isOccurrenceRow(row) || row?.type !== "income" || !row?.autoPay) return false;
  const id = occurrenceIdOf(row);
  if (!id || !withdrawn.has(id)) return false;
  return !now || startOfDay(Number(row.date)) <= now.getTime();
};


/**
 * README §8.5 P-12 (approved with a change, 2026-12-21): a bill paid by
 * hand (not on autopay, its amount not varying), due on the day of a
 * balance the released app saved (version 1, before rolloverFrom), and
 * paid in part before that balance, in a legacy month. From the migration
 * on, the rest it had left unpaid (`rest`, as of rolloverFrom) is an
 * outstanding obligation: owed until paid (`owed`, the rest still unpaid
 * now, a row like an unpaid bill's) and reserved at once, and the bank
 * stays the typed balance until it is paid. The legacy month keeps the
 * released app's total (the whole bill), so its savings are kept (D20), and
 * the rest, still in the bank, is rollover that its Due reserves.
 * Empty before the migration (rolloverFrom not a real moment).
 */
export interface LegacyRest {
  /** The month of the occurrence, year * 12 + month. */
  month: number;
  /** What was still unpaid at the migration, in major units. */
  rest: number;
  /** What is still unpaid now, in major units (0 once paid). */
  owed: number;
  /** The occurrence's row for what is owed now (amount = owed). */
  row: any;
}
const legacyRestCache = new WeakMap<any[], { templates: any[]; from: number; out: LegacyRest[] }>();
export const legacyRestsOwed = (transactions: any[], recurringTransactions: any[]): LegacyRest[] => {
  const from = rolloverFrom();
  if (!(typeof from === "number" && Number.isFinite(from) && from > 0) || !Array.isArray(transactions)) return [];
  const cached = legacyRestCache.get(transactions);
  if (cached && cached.templates === recurringTransactions && cached.from === from) return cached.out;
  const firstD3 = new Date(from).getFullYear() * 12 + new Date(from).getMonth();
  const units = (value: number) => Math.round(roundMoney(value) * 10 ** moneyDigits());
  const out: LegacyRest[] = [];
  const v1Days = new Map<number, any>();
  for (const tx of transactions) {
    if (!isBalance(tx) || madeAt(tx) >= from) continue;
    const day = startOfDay(madeAt(tx));
    const at = new Date(day);
    if (at.getFullYear() * 12 + at.getMonth() >= firstD3) continue;
    // The day's newest version-1 balance: a part payment made before any of them is before it.
    const newest = v1Days.get(day);
    if (!newest || madeAt(tx) > madeAt(newest)) v1Days.set(day, tx);
  }
  const bills = (recurringTransactions ?? []).filter((t: any) => t?.type === "expense" && !t?.amountVaries);
  for (const [day, balance] of v1Days) {
    const at = new Date(day);
    const year = at.getFullYear();
    const monthIndex = at.getMonth();
    for (const template of bills) {
      const own = transactions.filter((tx) => tx?.recurringTransactionId === template.id && !isBalance(tx));
      const onDay = (rows: any[]) => rows.find((row) => startOfDay(Number(row.date) || 0) === day);
      const open = onDay(occurrencesForMonth([template], [], year, monthIndex));
      if (!open || open.autoPay) continue;
      const before = (cut: number) => own.filter((tx) => madeAt(tx) < cut);
      const restBy = (entries: any[]) => {
        const row = onDay(occurrencesForMonth([template], entries, year, monthIndex));
        return row ? units(Number(row.amount) || 0) : 0;
      };
      // Paid in part before the balance: some payment for it made before it.
      if (restBy(before(madeAt(balance))) >= units(Number(open.amount) || 0)) continue;
      const rest = restBy(before(from));
      if (rest <= 0) continue;
      const nowRow = onDay(occurrencesForMonth([template], own, year, monthIndex));
      const owed = nowRow ? units(Number(nowRow.amount) || 0) : 0;
      const major = (value: number) => value / 10 ** moneyDigits();
      out.push({ month: year * 12 + monthIndex, rest: major(rest), owed: major(owed), row: { ...(nowRow ?? open), amount: major(owed) } });
    }
  }
  legacyRestCache.set(transactions, { templates: recurringTransactions, from, out });
  return out;
};


export { withStandingYes } from "./recurring";

/**
 * README §8.5 P-13: the balance whose "Yes, already in this balance" stands
 * for occurrence `id` (`tick-<item>-<day>`), or null. Answers the migration
 * recorded as the released app's readings are not the person's.
 */
export const standingYesOf = (entries: any[], id: string): any | null =>
  (entries ?? []).find((tx) => isBalance(tx) && tx?.sameDayIn?.[id] === true && tx?.sameDayBy?.[id] !== "v1") ?? null;

/**
 * README §8.5 P-13: "Skip it" at "Skip it anyway?", the explicit reversal of a
 * stored Yes: each balance holding it now says No (`sameDayIn[id] = false`)
 * and records when it was changed (`sameDayChanged[id]`). No answer is ever
 * deleted. Returns the balances to save (empty when nothing stands).
 */
export const reversedSameDayAnswers = (entries: any[], id: string, at: number): any[] =>
  (entries ?? [])
    .filter((tx) => isBalance(tx) && tx?.sameDayIn?.[id] === true && tx?.sameDayBy?.[id] !== "v1")
    .map((tx) => ({
      ...tx,
      sameDayIn: { ...tx.sameDayIn, [id]: false },
      sameDayChanged: { ...(tx.sameDayChanged && typeof tx.sameDayChanged === "object" ? tx.sameDayChanged : {}), [id]: at },
    }));

/**
 * README §8.5 round 3 (P-13, "Change answer"): an answer on a balance
 * changed on purpose, either way. The newest answer is stored
 * (`sameDayIn[id]`) and when it was changed (`sameDayChanged[id]`); no
 * answer is deleted. This is the explicit reversal; dismissing a question,
 * or a skip from an older phone, never changes a stored answer.
 */
export const withChangedSameDayAnswer = (balance: any, id: string, answer: boolean, at: number) => ({
  ...withSameDayAnswer(balance, id, answer),
  sameDayChanged: { ...(balance?.sameDayChanged && typeof balance.sameDayChanged === "object" ? balance.sameDayChanged : {}), [id]: at },
});

/**
 * The answers a balance holds that can be changed, with the item each is
 * about, for "Already in this balance: Yes · Change" (round 3, P-13). The
 * migration's records of the released app's reading (`sameDayBy` v1) are
 * not answers the person gave and are left out.
 */
export const answeredRowsOf = (balance: any, templates: any[], entries: any[]) => {
  const answers = balance?.sameDayIn && typeof balance.sameDayIn === "object" ? balance.sameDayIn : {};
  return Object.entries(answers)
    .filter(([id, value]) => typeof value === "boolean" && balance?.sameDayBy?.[id] !== "v1")
    .map(([id, value]) => {
      const tick = /^tick-(.+)-(\d{4}-\d{2}-\d{2})$/.exec(id);
      const entry = id.startsWith("entry-") ? (entries ?? []).find((tx) => `entry-${tx?.id}` === id) : undefined;
      const name = tick ? (templates ?? []).find((tpl) => tpl?.id === tick[1])?.name : entry?.description || entry?.category;
      return { id, answer: value as boolean, name: String(name || "") };
    })
    .filter((row) => row.name.length > 0);
};
