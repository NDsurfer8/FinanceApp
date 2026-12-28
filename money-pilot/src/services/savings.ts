// What earlier months hand on, and the savings jar. No React here, so it can
// be tested. The rules are README §3 (R, S, U), D3, D8, D9, D14, D18 and the
// migration of §10.
import { countedEntries } from "./duplicates";
import {
  balanceByEntries,
  carryParts,
  correctionOf,
  isCorrection,
  isFromSavings,
  isRefund,
  isSavingsMove,
  jarHeldBefore,
  jarHeldNow,
  keptBack,
  makeCarry,
  monthFigures,
  summarizeMonth,
  toCents,
} from "./monthSummary";
import type { Carry, Carried } from "./monthSummary";
import { isAutoPaid, isExpectedIncome, isOccurrence } from "./recurring";
import { firstRolloverMonth, goalIn } from "./savingsPlan";
import { moneyDigits } from "../utils/money";
import { isHeldDue, isInQuestion, legacyRestsOwed, newestBalanceIn, notHeldSince } from "./balanceMoment";
import { onTheirDays } from "../utils/dateUtils";
import { jarNetBefore } from "../utils/savingsSetAnchor";
import { cardPastShiftOf } from "./creditCard";
import type { GoalSource } from "./savingsPlan";
export { isFromSavings, isSavingsMove };
// One test of a tracked month and one past-month result for Year, export,
// search and savings (MR-16, MR-17). A cycle used only inside functions.
export { monthIsTracked, pastMonthResult } from "./monthResult";
export type { Carry, Carried };

// A safety limit only (50 years); savings never drop out of the total.
const MAX_MONTHS = 600;

const monthStartOf = (value: number) => new Date(Math.floor(value / 12), value % 12, 1).getTime();
const sumOf = (items: any[]) => items.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

/** How one finished month counted (see carryOf). */
export type MonthResult = {
  month: number;
  /**
   * legacy: before rolloverFrom, the rule the app had (§10);
   * counted: the D3 split; waiting: automatic only, no balance since (D14).
   */
  rule: "legacy" | "counted" | "waiting";
  /** What it hands on: result + corrections − net moves (v). */
  left: number;
  /** Of that, kept as saving (D3); 0 for legacy and waiting months. */
  kept: number;
};

/**
 * The moment of the newest balance given in a month that pinned what
 * earlier months had left (correction.ts, carriedAt), or null.
 */
const pinOf = (income: any[], expenses: any[]) => {
  const pinned = [...income, ...expenses]
    .filter(
      (tx) =>
        isCorrection(tx) &&
        tx.carriedAt !== null &&
        tx.carriedAt !== undefined &&
        Number.isFinite(Number(tx.carriedAt))
    )
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))[0];
  if (!pinned) return null;
  const held = Number(pinned.heldPastAt);
  return {
    carriedAt: toCents(Number(pinned.carriedAt)),
    heldPastAt: pinned.heldPastAt !== null && pinned.heldPastAt !== undefined && Number.isFinite(held) ? held : null,
  };
};

/**
 * What the months from `carryStart` to the one before `target` (both as
 * year * 12 + month) hand on, split as README §3 keeps it (see Carry):
 *
 * - Only months that have ended count. The month in progress is a plan.
 * - A finished month's result is the income received in it less what was
 *   spent and paid in it. Pay that never came is not income, and a bill
 *   left unpaid is not an expense of its month: it stays owed (D8, see
 *   monthSummary.dueFromEarlier).
 * - D3: the month's saving actually achieved, kept(m) = min(SaveM, result),
 *   becomes protected savings; the rest is rollover, R. Moves and take-outs
 *   go straight to savings. Savings below zero at a month's end (this
 *   month's saving taken out and not kept) move into R.
 * - D14: a month whose only entries are automatic (direct deposit, autopay)
 *   counts once a later balance has been given. Until then a negative
 *   result counts in R, and a positive one is held as U.
 * - §10: months before rolloverFrom keep the legacy rule: what they left
 *   altogether is savings when positive, Behind when negative, and a month
 *   where nothing was entered or ticked adds nothing (netted, D20). Those
 *   savings are protected like any other: never cash, never in today's
 *   amount. The update-month bridge LB that once counted them as cash
 *   until the first payday is retired (D20 point 4): `bridge` is always 0.
 * - A balance given in a month pins what the months before it left (its
 *   carriedAt): from then on the total starts from that figure, also after
 *   that month has ended (MR-13). A savings reset made later still wins.
 *
 * `goal` is the monthly saving (one amount or the plan by month). Without
 * one, what a month left (its moves taken off) counts as kept: the split
 * before D3.
 */
export const carryOf = (
  entries: any[],
  recurringTransactions: any[],
  goal: GoalSource | undefined,
  carryStart: number | null,
  target: number,
  now: Date = new Date()
): Carry & { months: MonthResult[]; legacy: number; legacyNet: number } => {
  const transactions = countedEntries(onTheirDays(entries)); // on their own days (MR-59)
  const movedBefore = jarHeldBefore(transactions, monthStartOf(target));
  const empty = { ...makeCarry({ total: 0, saved: 0, movedBefore, unconfirmed: 0, bridge: 0 }), months: [], legacy: 0, legacyNet: 0 };
  if (carryStart === null || target <= carryStart) return empty;
  const thisMonth = now.getFullYear() * 12 + now.getMonth();
  const end = Math.min(target, thisMonth);
  const first = Math.max(carryStart, end - MAX_MONTHS);
  const firstD3 = firstRolloverMonth();
  const isLegacy = (value: number) => firstD3 === Infinity || (firstD3 !== null && value < firstD3);
  // Entries for months before a balance's month that reached the budget
  // after it, not held by it (D7), in major units.
  const afterPin = (month: number) =>
    notHeldSince(transactions, newestBalanceIn(transactions, month)) / 10 ** moneyDigits();
  // Card entries of months before a balance's month edited or deleted after
  // it (no bank effect, README D22 point 3): what the card owed at the
  // month's start moved by this since the balance, in major units.
  const cardShift = (month: number) => cardPastShiftOf(transactions, recurringTransactions, newestBalanceIn(transactions, month));
  // The newest balance given: an automatic-only month before it is confirmed.
  const lastBalance = Math.max(
    0,
    ...transactions.filter(isCorrection).map((tx) => Number(tx.createdAt) || Number(tx.date) || 0)
  );

  let total = 0;
  let saved = 0;
  let legacyLeft = 0;
  let legacyDone = false;
  let unconfirmed = 0;
  const months: MonthResult[] = [];
  const closeLegacy = () => {
    if (legacyDone) return;
    legacyDone = true;
    saved += Math.max(toCents(legacyLeft), 0);
  };

  for (let value = first; value < end; value++) {
    const year = Math.floor(value / 12);
    const monthIndex = value % 12;
    const { income, expenses, totalIncome, totalExpenses } = summarizeMonth(
      transactions,
      recurringTransactions,
      year,
      monthIndex,
      { carriedDue: false }
    );
    // A balance given in this month pinned what earlier months left then,
    // and what reached the budget after it for those months without the
    // balance holding it (D7) comes on top.
    const pin = value > carryStart ? pinOf(income, expenses) : null;
    if (pin !== null) {
      // Earlier months' moves into savings changed since the pin come back
      // to what they left (a move does not change the bank: README §2.3,
      // D22), as monthSummary.carriedOf reads it.
      const moved = pin.heldPastAt === null ? 0 : pin.heldPastAt - jarHeldBefore(transactions, monthStartOf(value));
      total = toCents(pin.carriedAt + afterPin(value) + moved - cardShift(value));
      // It was given after every earlier month: none is waiting now.
      unconfirmed = 0;
    }

    if (isLegacy(value)) {
      // The rule before D3: a month nothing was entered or ticked in was not
      // being tracked; pay that waited to be confirmed and never was is left
      // out; a bill left unpaid counted as spent.
      if (![...income, ...expenses].some((tx) => !tx.isProjected)) continue;
      const neverCame = sumOf(income.filter((tx) => tx.isProjected && tx.awaitsConfirming));
      // README §8.5 P-12: the rest of a part-paid bill on a version-1
      // balance's day stays in the month's total as the released app
      // counted it (the whole bill), also once it is paid later; and, still
      // in the bank at the update, it is rollover, which its Due reserves.
      const rests = legacyRestsOwed(transactions, recurringTransactions).filter((item) => item.month === value);
      const paidLater = toCents(rests.reduce((sum, item) => sum + item.rest - item.owed, 0));
      // MR-91: a bill the released app counted as paid on its day (left
      // unpaid, or the unpaid rest of a part payment) is inside every
      // balance given after that day. The newest balance of the month pins B
      // at its typed figure (M3), so such a bill due before that balance's
      // day must not leave B again at the month's end. Bills due on or after
      // that day still do (on its own day the M3 (b) reading decides, as
      // before), and so do P-12's rests (kept in the month's total, the rest
      // rollover that its Due reserves).
      const newest = newestBalanceIn(transactions, value);
      const newestAt = newest ? Number(newest.createdAt) || Number(newest.date) || 0 : 0;
      const newestDay = newestAt ? new Date(newestAt).setHours(0, 0, 0, 0) : 0;
      const isP12 = (tx: any) =>
        rests.some(
          (item) =>
            item.row?.recurringTransactionId === tx.recurringTransactionId &&
            new Date(Number(item.row?.date)).setHours(0, 0, 0, 0) === new Date(Number(tx.date)).setHours(0, 0, 0, 0)
        );
      const insideNewest = newestDay
        ? sumOf(
            expenses.filter(
              (tx) =>
                isOccurrence(tx) &&
                Number(tx.date) < newestDay &&
                !isAutoPaid(tx, newestAt) &&
                !isP12(tx)
            )
          )
        : 0;
      const left = toCents(totalIncome - neverCame - (totalExpenses - insideNewest) - paidLater);
      total += toCents(rests.reduce((sum, item) => sum + item.rest, 0));
      // A "Set savings to an amount" (D18) is no move of the month: it moves
      // the difference between S and R, B unchanged. Netted into V with the
      // month, its take-out (or move in) would come straight back as legacy
      // savings and the set would do nothing; so it stays out of V and goes
      // to R (through `total`), as D18 says.
      const sets = toCents(
        sumOf(expenses.filter((tx) => isSavingsSet(tx) && isSavingsMove(tx))) -
          sumOf(income.filter((tx) => isSavingsSet(tx) && isFromSavings(tx)))
      );
      legacyLeft += toCents(left + sets);
      total += left;
      months.push({ month: value, rule: "legacy", left, kept: 0 });
      continue;
    }
    closeLegacy();

    const monthEnd = monthStartOf(value + 1);
    const lastMoment = new Date(monthEnd - 1);
    // Received: not still expected at the month's end (pay that never came,
    // income entered ahead and never confirmed: D12, README §3).
    const received = income.filter((tx) => !isExpectedIncome(tx, lastMoment));
    // Paid: everything entered, and bills the bank took by autopay. An
    // unpaid bill stays owed (D8), and so does spending held as still due
    // until its D19 question is answered (README D19 point 4).
    // An autopay answered "not yet" on a balance given on the month's last
    // day is paid at the end of that day (README D19 point 2), in its own
    // month, like spending held to the end of its day (isHeldDue): read at
    // the month's end itself, not a moment before it (six-checks SC-2).
    const paid = expenses.filter((tx) => !(isOccurrence(tx) && !isAutoPaid(tx, monthEnd)) && !isHeldDue(tx, monthEnd));
    const left = toCents(sumOf(received) - sumOf(paid));
    const rows = [...received, ...paid];
    const moves = toCents(sumOf(paid.filter(isSavingsMove)) - sumOf(received.filter(isFromSavings)));
    // Pay still in question when the month ends (README §3 result, D19) is
    // not income of it: its money is inside the balance's correction.
    const inQuestion = sumOf(received.filter(isInQuestion));
    const result = toCents(left - correctionOf(received, paid) - inQuestion + moves);

    let kept = 0;
    let rule: MonthResult["rule"] = "counted";
    if (rows.length > 0) {
      const confirmed = rows.some((tx) => !isOccurrence(tx)) || lastBalance >= monthEnd;
      if (!confirmed) {
        // D14: no savings from pay that may not have arrived.
        rule = "waiting";
        if (left > 0) unconfirmed += left;
        else total += left;
      } else {
        // Without a goal, the split before D3: what the month left (its
        // moves already taken off) is kept.
        const base = sumOf(received.filter((tx) => !isCorrection(tx) && !isRefund(tx) && !isFromSavings(tx)));
        kept =
          goal === undefined
            ? Math.max(left, 0)
            : toCents(Math.min(keptBack(goalIn(goal, new Date(year, monthIndex, 1)), base), Math.max(result, 0)));
        total += left;
        saved += kept;
      }
    }
    // Savings below zero at the month's end were spent that month: they
    // move into R (README §3 rulings).
    const atEnd = toCents(saved + jarHeldBefore(transactions, monthEnd));
    if (atEnd < 0) saved -= atEnd;
    months.push({ month: value, rule, left, kept });
  }
  closeLegacy();

  // The legacy months' savings (§10.3: S_legacy = max(V, 0)). Protected
  // savings, never cash: LB, which counted them as cash until the first
  // payday after the update, is retired (D20 point 4), so `bridge` is 0.
  const legacy = Math.max(toCents(legacyLeft), 0);

  return {
    ...makeCarry({ total, saved, movedBefore, unconfirmed, bridge: 0, afterPin: afterPin(target), cardShift: cardShift(target) }),
    months,
    legacy,
    /** V itself (§10.3), signed: what the legacy months left, netted. */
    legacyNet: toCents(legacyLeft),
  };
};

/**
 * What earlier months left over (or overspent, as a negative amount) by the
 * time the month numbered `target` (year * 12 + month) begins, counting
 * from the month `carryStart` (see carryStartOf): rollover and the savings
 * they kept together, never U (see carryOf). Zero with no start.
 */
export const carryInto = (
  transactions: any[],
  recurringTransactions: any[],
  carryStart: number | null,
  target: number,
  now: Date = new Date()
): number => carryOf(transactions, recurringTransactions, undefined, carryStart, target, now).total;

/**
 * carryInto's total alone, split as carryOf would when the history from
 * its first month gives that total: the savings kept, U and LB from the
 * history, and the rest rollover. For callers that only have the total (see
 * monthFigures). A total the history does not give (counted from a later
 * month, or made up by the caller) stays a bare number, read by the rule
 * before D3 (see monthSummary.carryParts).
 */
export const carryFromHistory = (
  entries: any[],
  recurringTransactions: any[],
  goal: GoalSource,
  now: Date,
  total: number
): Carried => {
  const transactions = countedEntries(onTheirDays(entries)); // on their own days (MR-59)
  const target = now.getFullYear() * 12 + now.getMonth();
  let first = target;
  for (const tx of transactions) {
    const date = new Date(Number(tx?.date));
    const value = date.getFullYear() * 12 + date.getMonth();
    if (Number.isFinite(value) && value < first) first = value;
  }
  const history = carryOf(transactions, recurringTransactions, goal, first, target, now);
  if (Math.abs(toCents(total - history.total)) >= 10 ** -moneyDigits() / 2) return total;
  return makeCarry({
    total,
    saved: history.saved,
    movedBefore: history.movedBefore,
    unconfirmed: history.unconfirmed,
    bridge: history.bridge,
  });
};

/**
 * The jar as it would stand with entry `id` deleted: S + SaveNow read
 * without it (README §3). Below zero means what was taken out since is more
 * than what would be left in the jar. A "Set savings to an amount" made
 * after the move keeps the total typed (D18 with D22, MR-34), so deleting a
 * move before a set never takes the jar below what was typed.
 */
export const jarAfterRemoving = (
  transactions: any[],
  recurringTransactions: any[],
  goal: GoalSource,
  carryStart: number | null,
  id: string,
  now: Date
) => {
  const rest = transactions.filter((tx) => String(tx?.id) !== String(id));
  const carried = carryOf(rest, recurringTransactions, goal, carryStart, now.getFullYear() * 12 + now.getMonth(), now);
  const figures = monthFigures(rest, recurringTransactions, goal, now, carried);
  return toCents(figures.savings + figures.savingNow);
};

/**
 * Whether a move into the jar can be deleted (the user's decision of
 * 2026-12-27; README §8.8): not when the jar would fall below zero after
 * the take-outs made since (`jarAfter`, see jarAfterRemoving), as a
 * take-out larger than the savings total is refused (D9).
 */
export const canDeleteMove = (jarAfter: number) => toCents(jarAfter) >= 0;

/** One line of the jar's history (see savingsJar). */
export type JarEntry =
  /** Money moved in from Today (`set`: by setting savings to an amount, D18). */
  | { kind: "move"; id: string; date: number; amount: number; set?: boolean }
  /** Money taken back out (a negative amount). */
  | { kind: "take"; id: string; date: number; amount: number; set?: boolean }
  /** What a month that ended kept as savings (legacy months: what it left). */
  | { kind: "month"; month: number; amount: number }
  /** The month in progress: its saving held so far. */
  | { kind: "now"; month: number; amount: number };

/** A move in or out made by "Set savings to an amount" (D18). */
export const isSavingsSet = (tx: any) => tx?.savingsSet === true;

/**
 * The savings jar (README D9): protected savings S, and this month's saving
 * held so far (`heldNow`, SaveHeld). In it: every amount moved in, less what
 * was taken out; what each finished month kept as its saving (D3; legacy
 * months, §10, what they left); and this month's saving so far. The total
 * is max(S, 0) + SaveHeld: only that can be taken out. An overspent month
 * is not in the jar: it is Behind, inside Left to spend. Months before
 * `carryStart` (an older reset) count for nothing. Newest first.
 *
 * `goal` is the monthly saving; without it a month's whole leftover counts
 * as kept (the split before D3).
 */
export const savingsJar = (
  onAnyDay: any[],
  recurringTransactions: any[],
  carryStart: number | null,
  heldNow: number,
  now: Date = new Date(),
  goal?: GoalSource
) => {
  const transactions = countedEntries(onTheirDays(onAnyDay)); // on their own days (MR-59)
  const thisMonth = now.getFullYear() * 12 + now.getMonth();
  // To the end of today, as the month counts (MR-51).
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const entries: JarEntry[] = transactions
    .filter((tx) => (isSavingsMove(tx) || isFromSavings(tx)) && Number(tx.date) < tomorrow)
    .map((tx) => ({
      ...(isSavingsMove(tx)
        ? { kind: "move" as const, id: String(tx.id), date: Number(tx.date), amount: Number(tx.amount) || 0 }
        : { kind: "take" as const, id: String(tx.id), date: Number(tx.date), amount: -(Number(tx.amount) || 0) }),
      ...(isSavingsSet(tx) ? { set: true } : {}),
    }));
  const moved = toCents(entries.reduce((sum, entry) => sum + entry.amount, 0));
  const carry = carryOf(transactions, recurringTransactions, goal, carryStart, thisMonth, now);
  // Each month's line: its kept saving (legacy months as they were, while
  // they left something altogether). Savings below zero that a month moved
  // into rollover go on its line, so the lines add up to the savings there are.
  for (const month of carry.months) {
    const amount = month.rule === "legacy" ? (carry.legacy > 0 ? month.left : 0) : month.kept;
    if (amount !== 0) entries.push({ kind: "month", month: month.month, amount });
  }
  const listed = toCents(
    entries.reduce((sum, entry) => sum + (entry.kind === "month" ? entry.amount : 0), 0)
  );
  const unlisted = toCents(carry.saved - listed);
  if (unlisted !== 0 && carry.months.length > 0) {
    const last = carry.months[carry.months.length - 1].month;
    const line = entries.find((entry) => entry.kind === "month" && entry.month === last);
    if (line) line.amount = toCents(line.amount + unlisted);
    else entries.push({ kind: "month", month: last, amount: unlisted });
  }
  // S: protected savings now.
  const savings = toCents(carry.saved + moved);
  const held = Math.max(toCents(heldNow), 0);
  // This month's line is its saving before any of it was taken out
  // (SaveNow), so the lines add up to the total.
  const nowLine = held > 0 ? toCents(held - Math.min(savings, 0)) : 0;
  if (nowLine !== 0) entries.push({ kind: "now", month: thisMonth, amount: nowLine });
  const when = (entry: JarEntry) =>
    entry.kind === "move" || entry.kind === "take" ? entry.date : new Date(Math.floor(entry.month / 12), (entry.month % 12) + 1, 0).getTime();
  entries.sort((a, b) => when(b) - when(a));
  const total = toCents(Math.max(savings, 0) + held);
  return { entries, total, savings };
};

/**
 * This month's saving held so far (SaveHeld, README §3), as Today holds it:
 * the shares of income received, capped so it is never counted once spent
 * or while it would make anyone short, less any of it taken out. The jar's
 * "This month" line.
 */
export const savedThisMonth = (
  transactions: any[],
  recurringTransactions: any[],
  goal: GoalSource,
  now: Date,
  carried: Carried = 0
) => monthFigures(transactions, recurringTransactions, goal, now, carried).savingHeld;

/**
 * The entry that sets savings to `amount` (D18): a take-out of the
 * difference, or a move in, marked `savingsSet`. The difference comes from
 * or goes to rollover R through the month (a take-out is money in, a move
 * is money out), so Behind is kept and the bank figure does not change.
 * Null when nothing changes.
 */
export const savingsSetEntry = (
  savingsTotal: number,
  amount: number,
  now: Date,
  uid?: string,
  /**
   * The budget's entries and its carry start (see carryStartOf), so the
   * entry keeps the net of the jar's moves before it (`savingsJarBefore`,
   * utils/savingsSetAnchor): a later change to one of them then leaves the
   * total set here as typed (README D18 with D22, MR-34).
   */
  anchor?: { transactions: any[]; carryStart?: number | null }
) => {
  const target = Math.max(toCents(amount), 0);
  const change = toCents(target - savingsTotal);
  if (change === 0) return null;
  const at = now.getTime();
  const from =
    anchor && typeof anchor.carryStart === "number" && Number.isFinite(anchor.carryStart)
      ? new Date(Math.floor(anchor.carryStart / 12), anchor.carryStart % 12, 1).getTime()
      : undefined;
  const kept = anchor
    ? {
        savingsJarBefore: jarNetBefore(onTheirDays(anchor.transactions), { date: at, createdAt: at }, from),
        ...(from !== undefined ? { savingsJarFrom: from } : {}),
      }
    : {};
  return {
    type: change < 0 ? ("income" as const) : ("expense" as const),
    amount: Math.abs(change),
    category: "Savings",
    date: at,
    createdAt: at,
    updatedAt: at,
    isManual: true,
    savingsSet: true,
    ...(change < 0 ? { fromSavings: true } : { toSavings: true }),
    ...kept,
    ...(uid ? { userId: uid } : {}),
  };
};

/**
 * What "Set savings to an amount" would do (D18), before anything changes:
 * the savings total, Left to spend this month (L) and the bank figure B,
 * before and after, and the entry that would be saved (null: nothing to
 * change).
 */
export const previewSavingsSet = (options: {
  transactions: any[];
  recurringTransactions: any[];
  goal: GoalSource;
  carryStart: number | null;
  now: Date;
  amount: number;
  uid?: string;
}) => {
  const { transactions, recurringTransactions, goal, carryStart, now, amount } = options;
  const target = now.getFullYear() * 12 + now.getMonth();
  const read = (txs: any[]) => {
    const carry = carryOf(txs, recurringTransactions, goal, carryStart, target, now);
    const figures = monthFigures(txs, recurringTransactions, goal, now, carry);
    const { income, expenses } = figures.month;
    const parts = carryParts(income, expenses, carry, now);
    const bank = toCents(
      balanceByEntries(income, expenses, now) + parts.total + parts.unconfirmed + jarHeldNow(txs, income, expenses, now, carry)
    );
    return { savings: figures.savingsTotal, left: figures.left, bank };
  };
  const before = read(transactions);
  const entry = savingsSetEntry(before.savings, amount, now, options.uid, { transactions, carryStart: options.carryStart });
  const after = entry ? read([...transactions, { ...entry, id: "savings-set-preview" }]) : before;
  return {
    savings: { from: before.savings, to: after.savings },
    left: { from: before.left, to: after.left },
    bank: { from: before.bank, to: after.bank },
    entry,
  };
};
