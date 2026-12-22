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
//   cardAction "paid"   money paid to the card: what is owed goes down.
//                       The part above what was owed is a credit on the
//                       card, unless the person answered that they owed
//                       more than the app knew (cardExcess "older", D21)
//   cardAction "set"    "I owe this much now", from the card's own app:
//                       what is owed starts again from that amount
//                       (with cardCredit: true, a credit of that amount)
//
// What is owed is worked out from the entries each time, never stored, so
// it cannot drift from them. So is the older card balance (see
// olderCardEntries): card debt the app learns of from a payment above what
// it knew was owed that the person confirmed was older debt, or from a
// "set" above it. A credit on the card is never bank cash (README D21).

import { countedEntries } from "./duplicates";
import { toCents, isCorrection, isRefund } from "./monthSummary";
import { isAutoPaid, isOccurrence, occurrencesForMonth } from "./recurring";
import { CARD_TRACKING_START, cardPaymentsAsAnswered } from "./balanceMoment";
import { moneyDigits, roundMoney } from "../utils/money";

export const CARD_TYPE = "card";

export const isCardEntry = (tx: any) => tx?.type === CARD_TYPE;

/**
 * A line of older card balance (see olderCardEntries). Worked out from the
 * card entries, never saved: an expense in the month's sums, but not
 * spending in Spent, Year or the export.
 */
export const isOlderCardBalance = (tx: any) => tx?.olderCardBalance === true;

/** A saved purchase or bill payment made on credit. */
const isCreditSpending = (tx: any) =>
  tx?.type === "expense" &&
  tx?.paymentType === "credit" &&
  !isCorrection(tx) &&
  !isOccurrence(tx) &&
  !isOlderCardBalance(tx) &&
  Number(tx?.amount) > 0;

const startOfDay = (value: number) => {
  const day = new Date(value);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
};

// Amounts are added up in whole minor units (cents, yen, fils), so no sum
// can drift, and turned back into the stored form at the end.
const unit = () => 10 ** moneyDigits();
const toMinor = (value: any) => Math.round(roundMoney(Number(value) || 0) * unit());
const toMajor = (units: number) => roundMoney(units / unit());

/**
 * The first day a bill's charges can go on the card: the day it was put on
 * credit, or else its start date (a bill added on the 10th that started on
 * the 5th was charged on the 5th, as the bank side counts it), or else the
 * day it was added.
 */
const creditStart = (template: any) =>
  Number(template?.creditFrom) > 0
    ? Number(template.creditFrom)
    : Number(template?.startDate) > 0
    ? startOfDay(Number(template.startDate))
    : Number(template?.createdAt) > 0
    ? startOfDay(Number(template.createdAt))
    : 0;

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
  const from = creditStart(template);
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
 * credit (or was, until it was switched to debit), from its first credit
 * day (see creditStart). Card tracking start limits it further (cardOwed).
 */
const chargedToCard = (template: any, date: number) => {
  // Earlier stretches it was on the card (see withPaymentType).
  const earlier = Array.isArray(template?.creditPeriods) ? template.creditPeriods : [];
  if (earlier.some((period: any) => date >= Number(period?.from) && date < Number(period?.to))) {
    return true;
  }
  if (date < creditStart(template)) return false;
  if (template?.paymentType === "credit") return true;
  return Number(template?.creditUntil) > 0 && date < Number(template.creditUntil);
};

/** Far enough back for any card cycle; older months are not looked at. */
const MAX_MONTHS = 24;

/**
 * What is owed is counted from December 2026, when the app began to keep
 * it. Before then "Credit" on an entry or a bill was only a label: those
 * purchases were counted as paid from the bank on their day. Counting them
 * again would make up a debt. The card's balance, asked once (D17, see
 * needsCardBalance), brings in what is really still owed.
 */
export { CARD_TRACKING_START };

/** What the description of an older card balance line says. */
export const OLDER_CARD_PAID = "Older card balance paid";
export const OLDER_CARD_BALANCE = "Older card balance";

export interface CardOwed {
  /** What is owed on cards now. Below zero: a credit on the card. */
  owed: number;
  /** Refunded to the card since the last "set". */
  refunds: number;
  /** The last "set" it starts from, if any. */
  setAt: number | null;
  /** Credit spending since then. */
  spent: number;
  /** Paid to the card since then. */
  paid: number;
  /**
   * The part of card payments that was more than the app knew was owed and
   * that the person confirmed was older card debt (D21). Booked as "Older
   * card balance paid" (see olderCardEntries), never as a credit.
   */
  beyond: number;
  /**
   * Payments with a part above what was owed that has not been answered yet
   * (D21), oldest first. Until answered, that part is a credit on the card.
   */
  unanswered: { entry: any; amount: number }[];
  /** True when there is anything to do with cards at all. */
  inUse: boolean;
}

type Kind = "charge" | "refund" | "set" | "paid";
const RANK: Record<Kind, number> = { charge: 0, refund: 1, set: 2, paid: 3 };

interface CardEvent {
  tx: any;
  kind: Kind;
  /** Whole minor units; for a "set", below zero is a credit. */
  units: number;
  key: number[];
}

const compareKeys = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
};

/**
 * Where an event falls: its day; within the day, when it was entered if
 * that was the same day. An entry typed on another day for this one has no
 * known time (README §8.5 P-1, approved 2026-12-21): a purchase is put at
 * the start of the day, and a refund, a "set" and a payment at its end, in
 * that order (RANK). So a purchase entered the next morning for the day of
 * a payment is not turned into older debt (MR-15), a refund typed later
 * does not make a payment made that day look larger than its debt, and a
 * set holds what was entered for its day before it (one entered after it
 * is moved after it below, D7).
 */
const baseKey = (tx: any, kind: Kind, made: number) => {
  const day = startOfDay(Number(tx?.date) || 0);
  // An Apple Pay purchase knows when it was bought (`purchasedAt`): it is
  // placed there, even when it reached the budget later (README D7).
  const bought = Number(tx?.purchasedAt);
  const moment = bought > 0 && startOfDay(bought) === day ? bought : made;
  const inner =
    moment > 0 && startOfDay(moment) === day
      ? moment
      : kind === "paid" || kind === "set" || kind === "refund"
      ? Number.MAX_SAFE_INTEGER
      : Number.MIN_SAFE_INTEGER;
  return [day, inner, RANK[kind], made];
};

/**
 * Every card event dated in [trackedFrom, until), in the order they
 * happened. Bills on autopay charged to a card count on their day.
 */
const cardEvents = (
  transactions: any[],
  recurringTransactions: any[],
  until: number,
  trackedFrom: number
): CardEvent[] => {
  // Round 3 (P-7): a typed purchase answered "the same as the Apple Pay purchase" counts nothing.
  transactions = countedEntries(transactions);
  const inRange = (tx: any) => {
    const date = Number(tx?.date) || 0;
    return date >= trackedFrom && date < until;
  };
  const raw: { tx: any; kind: Kind; units: number; made: number }[] = [];
  for (const tx of transactions) {
    if (!inRange(tx)) continue;
    const made = Number(tx?.createdAt) || 0;
    if (isCardEntry(tx)) {
      if (tx.cardAction === "paid") raw.push({ tx, kind: "paid", units: toMinor(tx.amount), made });
      else if (tx.cardAction === "set") {
        const units = toMinor(tx.amount);
        raw.push({ tx, kind: "set", units: tx.cardCredit === true ? -units : units, made });
      }
    } else if (isCreditSpending(tx)) {
      raw.push({ tx, kind: "charge", units: toMinor(tx.amount), made });
    } else if (isRefund(tx) && tx.paymentType === "credit" && !isOccurrence(tx)) {
      // Refunds to a card lower what is owed (below nothing, as a credit).
      raw.push({ tx, kind: "refund", units: toMinor(tx.amount), made });
    }
  }

  // Bills on autopay charged to a card are paid by the card on their day
  // without anything being saved. Whether autopay is on now does not
  // matter: switching it off later keeps the days it was on (isAutoPaid
  // reads them), and those charges are still owed.
  const creditTemplates = recurringTransactions.filter(
    (template) =>
      template?.type === "expense" &&
      (template?.paymentType === "credit" || Number(template?.creditUntil) > 0)
  );
  if (creditTemplates.length > 0 && until > trackedFrom) {
    const last = new Date(until - 1);
    const lastKey = last.getFullYear() * 12 + last.getMonth();
    const firstAt = Math.max(
      trackedFrom,
      Math.min(
        ...creditTemplates.map((template) => {
          // Its earliest day: from an earlier stretch on the card, or its start.
          const days = [
            Number(template.startDate),
            Number(template.createdAt),
            creditStart(template),
            ...(Array.isArray(template.creditPeriods)
              ? template.creditPeriods.map((period: any) => Number(period?.from))
              : []),
          ].filter((day) => day > 0);
          return days.length > 0 ? Math.min(...days) : until;
        })
      )
    );
    const first = new Date(firstAt);
    const firstKey = Math.max(first.getFullYear() * 12 + first.getMonth(), lastKey - MAX_MONTHS);
    const byMonth = new Map<number, any[]>();
    for (const tx of transactions) {
      const date = new Date(tx?.date);
      const key = date.getFullYear() * 12 + date.getMonth();
      if (key < firstKey || key > lastKey) continue;
      const list = byMonth.get(key);
      if (list) list.push(tx);
      else byMonth.set(key, [tx]);
    }
    const byId = new Map(creditTemplates.map((template) => [template.id, template]));
    for (let key = firstKey; key <= lastKey; key++) {
      occurrencesForMonth(creditTemplates, byMonth.get(key) ?? [], Math.floor(key / 12), key % 12)
        .forEach((row: any) => {
          const date = Number(row.date);
          const template = byId.get(row.recurringTransactionId);
          if (
            isAutoPaid(row, until - 1) &&
            date >= trackedFrom &&
            date < until &&
            chargedToCard(template, date)
          ) {
            // When it was added stands in for when it was entered (D7 below).
            raw.push({ tx: row, kind: "charge", units: toMinor(row.amount), made: Number(row.setUpAt) || 0 });
          }
        });
    }
  }

  const events: CardEvent[] = raw.map((item) => ({
    tx: item.tx,
    kind: item.kind,
    units: item.units,
    key: [...baseKey(item.tx, item.kind, item.made), 0],
  }));
  events.sort((a, b) => compareKeys(a.key, b.key));

  // D7 for the card (README §3 rulings): a purchase dated on or before a
  // "set" but entered after it is cautiously not in that set. It counts
  // right after the set. Payments and refunds are cautiously in it.
  // "Entered" is when it reached the budget: a partner's purchase, made on
  // their phone before the set and synced after it, was not known when the
  // card's figure was typed (by the server's clock when both carry it, as
  // balances do, see balanceMoment.cameAfter).
  const cameAfter = (event: CardEvent, set: CardEvent) => {
    const a = Number(event.tx?.savedAt);
    const b = Number(set.tx?.savedAt);
    return a > 0 && b > 0 ? a > b : event.key[3] > set.key[3];
  };
  const sets = events.filter((event) => event.kind === "set");
  if (sets.length > 0) {
    let moved = false;
    // A refund or payment typed on another day for a set's own day (no
    // time: the end of its day, P-1), entered after the set, is cautiously
    // in it: it goes just before the set (unless answered "not in it").
    for (const event of events) {
      if ((event.kind !== "refund" && event.kind !== "paid") || event.key[1] !== Number.MAX_SAFE_INTEGER) continue;
      if (event.tx?.inBalance === false) continue;
      const set = [...sets].reverse().find((candidate) => candidate.key[0] === event.key[0] && cameAfter(event, candidate));
      if (!set) continue;
      event.key = [...set.key.slice(0, 2), RANK.set - 0.5, ...event.key.slice(3)];
      moved = true;
    }
    for (const event of events) {
      if (event.kind !== "charge") continue;
      const day = event.key[0];
      let target: CardEvent | null = null;
      for (const set of sets) {
        if (
          day <= set.key[0] &&
          cameAfter(event, set) &&
          compareKeys(event.key, set.key) < 0 &&
          (!target || compareKeys(set.key, target.key) > 0)
        ) {
          target = set;
        }
      }
      if (target) {
        event.key = [...target.key.slice(0, 4), 1, ...event.key.slice(0, 4)];
        moved = true;
      }
    }
    if (moved) events.sort((a, b) => compareKeys(a.key, b.key));
  }
  return events;
};

interface OlderLine {
  tx: any;
  kind: "paid" | "set";
  /** Whole minor units; a "set" below what was known is negative. */
  units: number;
  answered: boolean;
}

/**
 * Goes through the events in order (README §8.4, D21). `owed` is what is
 * owed at each moment: purchases less refunds less payments, from the last
 * "set". Below zero it is a credit on the card, never dropped or clamped.
 *   - A refund comes off what is owed first; anything beyond it is a credit.
 *   - A payment is measured against the verified debt, max(owed, 0), at its
 *     moment, after refunds. The extra above it is a credit on the card,
 *     unless the person confirmed they owed more than the app knew
 *     (`cardExcess: "older"`): then the extra is "Older card balance paid"
 *     and no credit is made (an earlier credit is kept). Not answered is a
 *     credit; such payments are listed in `unanswered`, to be asked once.
 *   - A "set" moves what is owed to the card's own figure; the difference
 *     is older card balance (above) or new money (below).
 */
const runCard = (events: CardEvent[]) => {
  let owed = 0;
  const lines: OlderLine[] = [];
  const unanswered: { tx: any; units: number }[] = [];
  let mark: any = null;
  let spent = 0;
  let paid = 0;
  let refunds = 0;
  for (const event of events) {
    if (event.kind === "charge") {
      owed += event.units;
      spent += event.units;
    } else if (event.kind === "refund") {
      owed -= event.units;
      refunds += event.units;
    } else if (event.kind === "set") {
      const change = event.units - owed;
      if (change !== 0) lines.push({ tx: event.tx, kind: "set", units: change, answered: true });
      owed = event.units;
      mark = event.tx;
      spent = 0;
      paid = 0;
      refunds = 0;
    } else {
      const extra = Math.max(0, event.units - Math.max(owed, 0));
      if (extra > 0 && event.tx?.cardExcess === "older") {
        // Older debt the person confirmed: the extra paid it, so it is no
        // credit. What is owed after = owed - (payment - extra) = min(owed, 0).
        lines.push({ tx: event.tx, kind: "paid", units: extra, answered: true });
        owed += extra;
      } else if (extra > 0 && event.tx?.cardExcess === "split") {
        // README §8.5 round 3 (P-6): "Part of it" was older debt. That part
        // paid older card balance (it lowers L, as "older" does for the
        // whole); the rest is a credit on the card. Never more than the extra.
        const part = Math.min(extra, Math.max(0, toMinor(Number(event.tx?.cardOlderPart) || 0)));
        if (part > 0) {
          lines.push({ tx: event.tx, kind: "paid", units: part, answered: true });
          owed += part;
        }
      } else if (extra > 0 && event.tx?.cardExcess !== "credit") {
        unanswered.push({ tx: event.tx, units: extra });
      }
      owed -= event.units;
      paid += event.units;
    }
  }
  return { owed, lines, unanswered, mark, spent, paid, refunds };
};

/** Card payments dated before card tracking: older card balance in full. */
const paidBeforeTracking = (transactions: any[], trackedFrom: number, until: number) =>
  transactions.filter(
    (tx) =>
      isCardEntry(tx) &&
      tx.cardAction === "paid" &&
      Number(tx.date) < Math.min(trackedFrom, until) &&
      toMinor(tx.amount) > 0
  );

/**
 * What is owed on cards at `now`: the last amount set (or nothing), plus
 * credit spending since, less refunds and what was paid to the card since.
 * Bills on autopay charged to the card count from the day they are paid.
 */
export const cardOwed = (
  transactions: any[],
  recurringTransactions: any[],
  now: Date,
  /** Nothing before this is owed (see CARD_TRACKING_START). */
  trackedFrom: number = CARD_TRACKING_START
): CardOwed => {
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  // A card payment entered ahead for a balance's day counts as answered (D19).
  const events = cardEvents(cardPaymentsAsAnswered(transactions), recurringTransactions, endOfToday, trackedFrom);
  const run = runCard(events);
  const paidLines = run.lines.filter((line) => line.kind === "paid");
  // Credit purchases in the two months before tracking began: the card is
  // in use, so paying it is a card payment, not new spending (MR-27).
  const tracked = new Date(trackedFrom);
  const lookBack = new Date(tracked.getFullYear(), tracked.getMonth() - 2, 1).getTime();
  const usedBefore =
    trackedFrom > 0 &&
    transactions.some(
      (tx) => isCreditSpending(tx) && Number(tx.date) >= lookBack && Number(tx.date) < trackedFrom
    );
  return {
    // Below zero is a credit on the card: more refunded than owed.
    owed: toMajor(run.owed),
    setAt: run.mark ? Number(run.mark.date) : null,
    spent: toMajor(run.spent),
    paid: toMajor(run.paid),
    refunds: toMajor(run.refunds),
    beyond: toMajor(paidLines.reduce((total, line) => total + line.units, 0)),
    unanswered: run.unanswered.map((item) => ({ entry: item.tx, amount: toMajor(item.units) })),
    inUse:
      events.length > 0 ||
      usedBefore ||
      paidBeforeTracking(transactions, trackedFrom, endOfToday).length > 0,
  };
};

/** The start (ms) of the month a balance entry is dated in. */
const monthStartOfEntry = (tx: any) => {
  const day = new Date(Number(tx?.date) || 0);
  return new Date(day.getFullYear(), day.getMonth(), 1).getTime();
};

/**
 * What was owed on cards at the start of `balance`'s month, as the entries
 * stood when it was given: kept with the balance as `cardPastAt` (major
 * units), as earlier months' leftover (`carriedAt`) and jar (`heldPastAt`)
 * are (see cardPastShiftOf).
 */
export const cardPastOf = (transactions: any[], recurringTransactions: any[], balance: any) =>
  cardOwed(transactions, recurringTransactions, new Date(monthStartOfEntry(balance) - 1)).owed;

/**
 * README D22: how far what was owed on cards at the start of `balance`'s
 * month has moved since it was given (`cardPastAt`), in major units (+:
 * more owed). A card entry of an earlier month edited or deleted after the
 * balance has no bank effect: it changes that month's result and the card
 * (D22 point 3), and the bank figure the balance pinned stands, so what
 * earlier months left as the balance reads it moves by the same amount the
 * other way (monthSummary.carriedOf, savings.carryOf). Entries that reached
 * the budget after the balance are counted here too, by what the card took
 * up of them (balanceMoment.notHeldSince leaves them out for such a
 * balance). 0 for a balance saved
 * without the field (before it existed, or by version 1): the reading
 * before (big-runs BR-4, #2217).
 */
export const cardPastShiftOf = (transactions: any[], recurringTransactions: any[], balance: any) => {
  const at = Number(balance?.cardPastAt);
  if (!balance || balance.cardPastAt === undefined || balance.cardPastAt === null || !Number.isFinite(at)) return 0;
  // Every card entry of earlier months as it stands now, those that reached
  // the budget after the balance too: what the card took up of them is what
  // moved (a refund dated before a card "set" and entered after it is in
  // that set, README §3 rulings: the card does not move, and neither may the
  // bank; six-checks SC-5). balanceMoment.notHeldSince leaves card entries
  // to this when the balance has the pin.
  return toCents(cardPastOf(transactions, recurringTransactions, balance) - at);
};

// Worked out once per list of entries and month (the month's sums ask for
// it again and again).
// The length is checked too, so a list added to in place is not read stale.
const olderCache = new WeakMap<
  any[],
  { recurring: any[]; length: number; byMonth: Map<string, any[]> }
>();

/**
 * The older card balance of a month, as expense lines for the month's sums
 * (README §3, D21 and the card "set" ruling). Each is worked out from a
 * card entry, never saved:
 *   - a payment above what the app knew was owed, answered "I owed more"
 *     (D21): the extra, "Older card balance paid", on the payment's day.
 *     The money has left the bank: it lowers what is left this month.
 *     Not answered, or answered "a credit", the extra is a credit on the
 *     card and makes no line.
 *   - a "set" above what the app knew was owed: the difference, "Older card
 *     balance"; one below it is a negative line (new money).
 *   - a card payment dated before card tracking: all of it.
 * Each line has `olderCardBalance: true`: it is not spending in Spent, Year
 * or the export (see isOlderCardBalance).
 */
export const olderCardEntries = (
  transactions: any[],
  recurringTransactions: any[],
  year: number,
  monthIndex: number,
  trackedFrom: number = CARD_TRACKING_START
): any[] => {
  const from = new Date(year, monthIndex, 1).getTime();
  const until = new Date(year, monthIndex + 1, 1).getTime();
  // Only payments and sets make lines: most budgets have none.
  if (
    !transactions.some(
      (tx) =>
        isCardEntry(tx) &&
        (tx.cardAction === "paid" || tx.cardAction === "set") &&
        Number(tx.date) < until
    )
  ) {
    return [];
  }
  let cached = olderCache.get(transactions);
  if (
    !cached ||
    cached.recurring !== recurringTransactions ||
    cached.length !== transactions.length
  ) {
    cached = { recurring: recurringTransactions, length: transactions.length, byMonth: new Map() };
    olderCache.set(transactions, cached);
  }
  const cacheKey = `${year}-${monthIndex}-${trackedFrom}`;
  const hit = cached.byMonth.get(cacheKey);
  if (hit) return hit;

  const lines: OlderLine[] = [
    ...runCard(cardEvents(transactions, recurringTransactions, until, trackedFrom)).lines,
    ...paidBeforeTracking(transactions, trackedFrom, until).map((tx) => ({
      tx,
      kind: "paid" as const,
      units: toMinor(tx.amount),
      answered: true,
    })),
  ];
  const entries = lines
    .filter((line) => Number(line.tx.date) >= from && Number(line.tx.date) < until)
    .map((line) => ({
      id: `card-older-${line.tx.id ?? line.tx.createdAt}`,
      type: "expense" as const,
      amount: toMajor(line.units),
      date: Number(line.tx.date),
      createdAt: Number(line.tx.createdAt) || Number(line.tx.date),
      updatedAt: Number(line.tx.updatedAt) || Number(line.tx.createdAt) || Number(line.tx.date),
      description: line.kind === "paid" ? OLDER_CARD_PAID : OLDER_CARD_BALANCE,
      category: "Credit Card",
      userId: line.tx.userId ?? "",
      olderCardBalance: true,
      cardEvent: line.kind,
      cardEntryId: line.tx.id ?? null,
    }));
  cached.byMonth.set(cacheKey, entries);
  return entries;
};

/**
 * The part of a card payment above what the app knew was owed (after
 * refunds), still to be answered "a credit on your card, or did you owe
 * more?" (D21): 0 when there is none. Until answered it is a credit.
 * `transactions` are the entries with the payment saved.
 */
export const paymentExcess = (
  transactions: any[],
  recurringTransactions: any[],
  entry: any,
  now: Date
) => {
  if (!isCardEntry(entry) || entry.cardAction !== "paid") return 0;
  const found = cardOwed(transactions, recurringTransactions, now).unanswered.find(
    (item) => item.entry === entry || (entry.id && item.entry?.id === entry.id)
  );
  return found ? found.amount : 0;
};

/**
 * README §10.5 item 2 (D21): card payments saved before the update to rules
 * version 2 (`updatedAt`, the budget's rolloverFrom moment) with a part
 * above what was owed that was never answered. The released app counted
 * that part as an older balance; now it is a credit on the card, and each
 * such payment is asked about once. Oldest first. None when the budget has
 * no update moment yet (or none at all: a budget made by version 2).
 */
export const excessesBeforeUpdate = (
  transactions: any[],
  recurringTransactions: any[],
  now: Date,
  updatedAt: number | null
) =>
  typeof updatedAt === "number" && Number.isFinite(updatedAt) && updatedAt > 0
    ? cardOwed(transactions, recurringTransactions, now).unanswered.filter(
        (item) => (Number(item.entry?.createdAt) || 0) < updatedAt && !!item.entry?.id
      )
    : [];

/**
 * D17: whether to ask for the card's current balance. The card has been
 * used (from tracking on, or credit purchases in the two months before)
 * and its balance has never been given (no "set" ever).
 */
export const needsCardBalance = (
  transactions: any[],
  recurringTransactions: any[],
  now: Date
) =>
  !transactions.some((tx) => isCardEntry(tx) && tx.cardAction === "set") &&
  cardOwed(transactions, recurringTransactions, now).inUse;

/**
 * Whether saving `entry` shows card debt the app had not counted: an amount
 * owed set higher than it had. A payment never does (D21): the part above
 * what was owed is a credit on the card unless the person confirmed older
 * debt when asked, and then it is booked as "Older card balance paid".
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
  if (entry.cardAction === "set") {
    // More owed than the app had: older card debt (it is booked as older
    // card balance, see olderCardEntries).
    const owedOf = (list: any[]) => toMinor(cardOwed(list, recurringTransactions, now).owed);
    return owedOf(after) > owedOf(before);
  }
  return false;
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
