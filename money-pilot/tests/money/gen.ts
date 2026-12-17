// Scenario generator for the money validation framework.
//
// generate(seed, index) makes one Scenario: a budget (currency, up to three
// pay sources, bills, goal, opening balance, sometimes a legacy budget) and
// a life lived over 1-4 months, written as events. The generator decides
// what really happens first (the real bank: pay arriving, bills leaving,
// purchases, a cheque that clears days later) and then how and when the
// person tells the app (on time, late, ahead of the day, forgotten for days,
// via Apple Pay with a delay or twice, by a partner whose entry syncs days
// later, with a typo that is fixed later, never). Scenarios are rich
// COMBINATIONS: every feature below can meet every other one in one life.
//
//   later-dated entries   spend, card spend, refund, move, take-out, card
//                         payment and bill ticks entered days before their
//                         own day (enteredAt < at)
//   legacy budgets        ~15%: Scenario.rolloverFrom after the first month
//                         (README §10, LB), with more moves and take-outs
//   automatic-only months ~14% of budgets of 2+ months: a month with no user
//                         entry at all (direct deposit and autopay only, the
//                         person spends without logging), followed or not by
//                         an Update balance early the next month (D14, U)
//   D7 answers            for an entry made after a balance but dated before
//                         it, the generator knows the real bank (including
//                         cheques that clear days later), so the answer is
//                         truthful ~75%, wrong ~8%, never given ~17%
//   balance typos         ~6% of balances are typed wrong; fixed later by a
//                         new balance, or by deleting the wrong one first
//   savings               take-outs of moves, of kept savings and of this
//                         month's saving (estimated from the real months);
//                         setSavings to 0, to a small amount below this
//                         month's held saving, or to a larger amount
//   partner conflicts     duplicate full ticks (same amount), ticks with a
//                         different amount plus the D11 answer
//                         (tickConflictIs), partner entries days late
//   deletes               add-then-delete of income, refund, card spend,
//                         spend, pay and bill ticks, balances, moves,
//                         take-outs, card payments and goal changes; real
//                         goal changes deleted; tick typos deleted and
//                         re-entered; promised income that never comes
//   payRest               the rest of a partly paid bill, days later
//   confirmIncome         income entered ahead, confirmed when it arrives
//                         (on time or late, sometimes another amount), left
//                         unconfirmed, or never arriving (deleted or left)
//   Apple Pay             re-imports of one purchase (within the app's
//                         2-minute duplicate window, or later) and imports
//                         delayed across days
//   editTemplate          amount and day changes from a later month on
//   direct deposits       ticked by hand, arriving with another amount
//                         (ticked or not), skipped, or missing with no skip
//                         (caught by a later Update balance)
//   parsed amounts        quick add and receipt totals carry a sub-unit
//                         remainder that the app rounds (see parseNoise)
//
// Semantics of the new events, for the model (types.ts):
//   confirmIncome  at = when the money arrived; amount = what arrived;
//                  eventIndex = the income entered ahead
//   payRest        at = when this payment left the bank; it adds to the
//                  earlier payments of that occurrence
//   reimport       at = the original purchase moment; enteredAt = the second
//                  delivery; eventIndex = the original Apple Pay entry
//   editTemplate   at = enteredAt = when edited; from fromMonth on, the
//                  occurrences have the new amount and (monthly only) day
//   tickConflictIs eventIndex = the tick whose amount is right; the other
//                  tick of that occurrence is wrong
//
// Deterministic: everything comes from rngFor(seed, index).
//
// The scenario's `note` carries `budget=feasible|infeasible` (see
// budgetKindOf), the style, and counts the scenario itself cannot show
// (typos=, ddMissing=, quiet=), for coverage reports.
import type { BillTemplate, EntryMethod, Event, EventBody, Moment, PayTemplate, Rhythm, Scenario } from "./types.ts";
import { Rng, mixSeed, rngFor } from "./rng.ts";
import {
  addDays,
  addMinutes,
  cmpDay,
  cmpMoment,
  dayNum,
  dayOf,
  firstOfMonth,
  lastDayOf,
  lastOfMonth,
  makeDay,
  monthKeyOfDay,
  monthStartPlus,
  rhythmDays,
  scheduleOf,
  ymd,
} from "./days.ts";
import type { TemplateEdit } from "./days.ts";
import type { Day } from "./types.ts";

/** The app's card tracking start (creditCard.ts CARD_TRACKING_START): no card screen before it. */
const CARD_TRACKING_START: Day = "2026-12-01";

// ---------------------------------------------------------------------------
// Currencies: digits and a rough size of one US dollar in each.

const CURRENCIES: { code: string; digits: 0 | 2 | 3; perUsd: number; weight: number }[] = [
  { code: "USD", digits: 2, perUsd: 1, weight: 40 },
  { code: "EUR", digits: 2, perUsd: 0.92, weight: 8 },
  { code: "GBP", digits: 2, perUsd: 0.79, weight: 5 },
  { code: "JPY", digits: 0, perUsd: 150, weight: 15 },
  { code: "KRW", digits: 0, perUsd: 1350, weight: 5 },
  { code: "KWD", digits: 3, perUsd: 0.307, weight: 15 },
  { code: "BHD", digits: 3, perUsd: 0.377, weight: 7 },
  { code: "OMR", digits: 3, perUsd: 0.385, weight: 5 },
];

type Style = "normal" | "tight" | "infeasible" | "rich";

const SPEND_NAMES: [string, string][] = [
  ["Groceries", "Food"],
  ["Coffee", "Food"],
  ["Lunch", "Food"],
  ["Fuel", "Transportation"],
  ["Pharmacy", "Health"],
  ["Dinner out", "Food"],
  ["Taxi", "Transportation"],
  ["Books", "Entertainment"],
  ["Hardware", "Shopping"],
  ["Pet food", "Shopping"],
  ["Cinema", "Entertainment"],
  ["Haircut", "Personal Care"],
];
const BILL_NAMES = ["Rent", "Phone", "Internet", "Gym", "Insurance", "Streaming", "Car loan", "Electric", "Water", "Daycare"];
const PAY_NAMES = ["Salary", "Paycheck", "Wages"];
const OTHER_PAY_NAMES = ["Side job", "Freelance"];
const INCOME_NAMES = ["Gift", "Bonus", "Sold bike", "Side gig", "Tax return"];

/** Reads the budget kind the generator wrote into the note. */
export const budgetKindOf = (s: Scenario): "feasible" | "infeasible" =>
  /budget=infeasible/.test(s.note || "") ? "infeasible" : "feasible";

/** The last day of the scenario's horizon (the last check day or event). */
export const scenarioEnd = (s: Scenario): Day => {
  const m = /end=(\d{4}-\d{2}-\d{2})/.exec(s.note || "");
  if (m) return m[1];
  return s.checkDays.length ? s.checkDays[s.checkDays.length - 1].day : s.start.day;
};

// ---------------------------------------------------------------------------

interface Draft {
  at: Moment;
  enteredAt: Moment;
  body: EventBody;
  /** Target of a delete / answer / confirm / re-import (resolved to an index at the end). */
  target?: Draft;
  /** The money really moved in the bank (kept for the D7 answers). */
  bankReal?: boolean;
  /** When the bank really moved, if not `at` (a cheque or transfer that clears later). */
  realAt?: Moment;
  /** An Update balance typed this far from the real bank (a typo). */
  typoDelta?: number;
  /** A mistake entered and deleted again (no follow-up fix needed). */
  mistake?: boolean;
  /** Not entered: it falls in an automatic-only month. */
  dropped?: boolean;
}

interface RealMove {
  at: Moment;
  delta: number;
}

/**
 * Can the budget fund every deadline with no spending at all? Loose: pay on
 * its days, every bill from the first day of use, the saving out of income.
 * Exported so a shrunk scenario (fewer templates, fewer months) can be
 * checked again: shrinking can make a feasible budget infeasible.
 */
export const feasibleBudget = (
  b: Pick<Scenario, "start" | "openingBalance" | "goal" | "pay" | "bills">,
  endDay: Day,
  months: number
): boolean => {
  const startDay = b.start.day;
  const { openingBalance, goal, pay, bills } = b;

  const until = addDays(endDay, 45);
  let bank = openingBalance;
  const moves = new Map<Day, number>();
  const add = (day: Day, delta: number) => moves.set(day, (moves.get(day) || 0) + delta);
  for (const p of pay)
    for (const d of rhythmDays(p.rhythm, p.from, until)) if (cmpDay(d, startDay) > 0) add(d, p.amount);
  let billTotal = 0;
  for (const b of bills)
    for (const d of rhythmDays(b.rhythm, b.from, until))
      if (cmpDay(d, startDay) >= 0) {
        add(d, -b.amount);
        billTotal += b.amount;
      }
  // Only pay after the first day of use funds anything (README §3 rulings:
  // pay before it is history, already in the opening balance).
  const payTotal = pay.reduce((sum, p) => sum + rhythmDays(p.rhythm, p.from, until).filter((d) => cmpDay(d, startDay) > 0).length * p.amount, 0);
  if (pay.length === 0) return false;
  if (payTotal < billTotal + goal * (months + 2)) return false;
  let committed = goal;
  let month = firstOfMonth(startDay);
  for (let n = dayNum(startDay); n <= dayNum(until); n++) {
    const day = addDays(startDay, n - dayNum(startDay));
    if (firstOfMonth(day) !== month) {
      month = firstOfMonth(day);
      committed += goal;
    }
    bank += moves.get(day) || 0;
    // The saving is only committed out of income, so it is checked loosely.
    if (bank < 0) return false;
  }
  return bank >= committed - goal;
};

/** feasibleBudget for a whole scenario (its own end and number of months). */
export const scenarioFeasible = (s: Scenario): boolean => {
  const end = scenarioEnd(s);
  const months = (ymd(end).y - ymd(s.start.day).y) * 12 + (ymd(end).m - ymd(s.start.day).m) + 1;
  return feasibleBudget(s, end, Math.max(1, months));
};

const clampMinute = (m: number) => Math.min(1439, Math.max(0, Math.round(m)));

/**
 * The sub-unit remainder a parsed amount carries, in tenths of a minor unit
 * (-5 .. +4, 0 = typed exactly). Quick add and receipts read a total from
 * text (an AI reply, a scanned receipt's line items) that may have more
 * decimals than the currency; the app rounds it once, half away from zero
 * (README §2.1; QuickAddScreen.tsx:822-825 toCents(parseFloat(...))). The
 * remainder always rounds back to the event's own amount, so a correct app
 * stores exactly the event's amount. Deterministic from the entry itself, so
 * it survives shrinking. Receipts: 80% carry one; Quick add: 30%.
 */
export const parseNoise = (e: Event): number => {
  const b = e.body as any;
  if (!(typeof b.amount === "number") || !(b.method === "receipt" || b.method === "quickAdd")) return 0;
  if (!["spend", "cardSpend", "income", "refund", "tickPay", "tickBill", "payRest"].includes(b.type)) return 0;
  const h = mixSeed(mixSeed(b.amount | 0, dayNum(e.at.day) * 1440 + e.at.minute), dayNum(e.enteredAt.day) * 1440 + e.enteredAt.minute);
  const share = b.method === "receipt" ? 80 : 30;
  if (h % 100 >= share) return 0;
  const tenths = ((h >>> 8) % 10) - 5; // -5 .. 4
  return tenths === 0 ? 3 : tenths;
};

/** The text a parsed amount is typed as: the event's amount plus its remainder, with one extra decimal. */
export const parsedText = (minor: number, digits: number, noise: number): string => {
  const tenths = minor * 10 + noise;
  const s = String(Math.abs(tenths)).padStart(digits + 2, "0");
  const cut = s.length - (digits + 1);
  return `${tenths < 0 ? "-" : ""}${s.slice(0, cut)}.${s.slice(cut)}`;
};

export const generate = (seed: number, index: number): Scenario => {
  const r = rngFor(seed, index);
  const cur = r.weighted(CURRENCIES.map((c) => [c, c.weight] as const));
  const unit = 10 ** cur.digits;
  /** An amount given in US dollars, in this currency's minor units (with "cents" noise). */
  const money = (usd: number, round = false) => {
    const major = usd * cur.perUsd;
    const minor = round ? Math.round(major) * unit : Math.round(major * unit);
    return Math.max(1, minor);
  };

  // --- When -----------------------------------------------------------------
  const startMonth = r.weighted<[number, number]>([
    [[2028, 2], 10],
    [[2026, 12], 8],
    [[2027, 12], 8],
    [[2027, 1], 4],
    [[2028, 1], 4],
    [[0, 0], 66],
  ]);
  let [sy, sm] = startMonth;
  if (sy === 0) {
    const idx = r.int(2026 * 12 + 5, 2028 * 12 + 11);
    sy = Math.floor(idx / 12);
    sm = (idx % 12) + 1;
  }
  const len = lastDayOf(sy, sm);
  const sd = r.weighted<number>([
    [1, 15],
    [len, 10],
    [Math.min(29, len), 5],
    [Math.min(30, len), 3],
    [r.int(1, len), 67],
  ]);
  const startDay = makeDay(sy, sm, sd);
  const start: Moment = { day: startDay, minute: r.int(7 * 60, 21 * 60) };
  const months = r.int(1, 4);
  const endDay = lastOfMonth(monthStartPlus(startDay, months - 1));
  const afterStart = (m: Moment) => cmpMoment(m, start) > 0;
  const monthKey = (d: Day) => monthKeyOfDay(d);

  // --- Budget -----------------------------------------------------------------
  const style: Style = r.weighted<Style>([
    ["normal", 55],
    ["tight", 15],
    ["infeasible", 15],
    ["rich", 15],
  ]);
  const incomeUsd = r.int(1800, 8000);
  const pay: PayTemplate[] = [];
  const bills: BillTemplate[] = [];
  const templateFrom = (): Day => (r.chance(0.3) ? firstOfMonth(startDay) : startDay);

  const payKind = r.weighted<string>([
    ["none", 8],
    ["monthly", 24],
    ["twiceMonthly", 20],
    ["weekly", 11],
    ["biweekly", 23],
    ["multi", 14],
  ]);
  const monthlyDay = () =>
    r.weighted<number>([
      [r.int(1, 28), 75],
      [29, 8],
      [30, 8],
      [31, 9],
    ]);
  const PAIRS: [number, number][] = [
    [1, 15],
    [15, 31],
    [15, 30],
    [5, 20],
    [10, 25],
    [29, 31],
    [30, 31],
    [28, 31],
    [14, 28],
  ];
  const makeRhythm = (kind: string, from: Day): Rhythm => {
    if (kind === "monthly") return { kind: "monthly", day: monthlyDay() };
    if (kind === "twiceMonthly") {
      if (r.chance(0.7)) return { kind: "twiceMonthly", days: [...r.pick(PAIRS)] as [number, number] };
      const a = r.int(1, 15);
      return { kind: "twiceMonthly", days: [a, r.int(a + 1, 31)] };
    }
    if (kind === "weekly") return { kind: "weekly", start: addDays(from, r.int(0, 6)) };
    return { kind: "biweekly", start: addDays(from, r.int(0, 13)) };
  };
  const perMonth = (kind: string) =>
    kind === "monthly" ? 1 : kind === "twiceMonthly" ? 2 : kind === "weekly" ? 52 / 12 : 26 / 12;

  const addPay = (kind: string, share: number) => {
    const from = templateFrom();
    const rhythm = makeRhythm(kind, from);
    pay.push({
      id: `pay${pay.length + 1}`,
      name: pay.length === 0 ? r.pick(PAY_NAMES) : OTHER_PAY_NAMES[pay.length - 1],
      amount: money((incomeUsd * share) / perMonth(kind) + r.float(0, 1)),
      rhythm,
      directDeposit: r.chance(0.5),
      from,
    });
  };
  if (payKind === "multi") {
    const third = r.chance(0.45);
    addPay(r.pick(["monthly", "twiceMonthly", "biweekly"]), third ? 0.6 : 0.7);
    addPay(r.pick(["weekly", "monthly", "biweekly"]), third ? 0.25 : 0.3);
    if (third) addPay(r.pick(["monthly", "weekly", "twiceMonthly"]), 0.15);
  } else if (payKind !== "none") addPay(payKind, 1);

  const billCount = r.weighted<number>([
    [0, 6],
    [1, 8],
    [2, 14],
    [3, 18],
    [4, 18],
    [5, 14],
    [6, 10],
    [7, 6],
    [8, 6],
  ]);
  const names = r.shuffle(BILL_NAMES.slice(1));
  for (let i = 0; i < billCount; i++) {
    const isRent = i === 0;
    const from = templateFrom();
    const kind = isRent
      ? r.weighted<string>([
          ["monthly", 90],
          ["twiceMonthly", 10],
        ])
      : r.weighted<string>([
          ["monthly", 85],
          ["twiceMonthly", 4],
          ["weekly", 5],
          ["biweekly", 6],
        ]);
    let usd: number;
    if (isRent) {
      const lo = style === "infeasible" ? 0.6 : style === "tight" ? 0.45 : 0.25;
      const hi = style === "infeasible" ? 1.15 : style === "tight" ? 0.7 : 0.5;
      usd = incomeUsd * r.float(lo, hi);
    } else usd = r.float(8, 250);
    const rhythm =
      kind === "monthly"
        ? {
            kind: "monthly" as const,
            day: r.weighted<number>([
              [1, 20],
              [r.int(2, 28), 60],
              [29, 6],
              [30, 6],
              [31, 8],
            ]),
          }
        : makeRhythm(kind, from);
    bills.push({
      id: `bill${i + 1}`,
      name: isRent ? "Rent" : names[(i - 1) % names.length],
      amount: money(usd / perMonth(kind) + r.float(0, 1)),
      rhythm,
      autoPay: r.chance(0.4),
      amountVaries: r.chance(0.2),
      from,
    });
  }
  // Bills exceeding income: one more big bill.
  if (style === "infeasible" && r.chance(0.5)) {
    bills.push({
      id: `bill${bills.length + 1}`,
      name: "Car loan",
      amount: money(incomeUsd * r.float(0.3, 0.8)),
      rhythm: { kind: "monthly", day: r.int(1, 31) },
      autoPay: r.chance(0.5),
      amountVaries: false,
      from: startDay,
    });
  }

  const goal = r.chance(0.5) ? 0 : money(incomeUsd * r.float(0.03, 0.2), r.chance(0.5));
  let openingBalance: number;
  if (r.chance(0.05)) openingBalance = -money(r.float(10, 400));
  else if (style === "rich") openingBalance = money(incomeUsd * r.float(2, 5));
  else if (style === "tight") openingBalance = money(incomeUsd * r.float(0.05, 0.3));
  else if (style === "infeasible") openingBalance = Math.round(money(incomeUsd) * r.float(-0.2, 0.2));
  else openingBalance = money(incomeUsd * r.float(0.3, 1.2));

  // --- Legacy budget (README §10) --------------------------------------------
  let rolloverFrom: string | undefined;
  if (r.chance(0.15)) rolloverFrom = monthKey(monthStartPlus(startDay, months >= 2 ? r.int(1, months - 1) : 1));
  const legacy = rolloverFrom !== undefined;

  // --- Automatic-only months (D14) --------------------------------------------
  const quiet = new Set<string>();
  if (months >= 2 && r.chance(0.14)) {
    const k = r.int(1, months - 1);
    quiet.add(monthKey(monthStartPlus(startDay, k)));
    if (k + 1 <= months - 1 && r.chance(0.3)) quiet.add(monthKey(monthStartPlus(startDay, k + 1)));
    // Automatic entries are what such a month is made of.
    if (!pay.some((p) => p.directDeposit) && !bills.some((b) => b.autoPay)) {
      if (pay.length) pay[0].directDeposit = true;
      else if (bills.length) bills[0].autoPay = true;
      else quiet.clear();
    }
  }
  const isQuiet = (m: Moment) => quiet.has(monthKey(m.day));

  // --- Feasibility: can the budget fund every deadline (no spending)? ---------
  const feasible = feasibleBudget({ start, openingBalance, goal, pay, bills }, endDay, months);

  // --- Life ---------------------------------------------------------------------
  const drafts: Draft[] = [];
  const real: RealMove[] = [];
  /** Real income and real spending per month (for the savings estimate). */
  const incomeBy = new Map<string, number>();
  const outBy = new Map<string, number>();
  /** Income the app is told of, by moment (for this month's saving estimate). */
  const toldIncome: RealMove[] = [];
  const track = (m: Moment, income: number, out: number) => {
    const k = monthKey(m.day);
    if (income) toldIncome.push({ at: m, delta: income });
    if (income) incomeBy.set(k, (incomeBy.get(k) || 0) + income);
    if (out) outBy.set(k, (outBy.get(k) || 0) + out);
  };
  const bankMove = (at: Moment, delta: number) => real.push({ at, delta });
  const push = (d: Draft) => {
    // Nothing is entered in an automatic-only month (by date or by entry).
    if (isQuiet(d.at) || isQuiet(d.enteredAt)) {
      d.dropped = true;
      return d;
    }
    drafts.push(d);
    return d;
  };
  const moment = (day: Day, minute: number): Moment => ({ day, minute: clampMinute(minute) });
  const later = (m: Moment, minutes: number) => addMinutes(m, Math.max(0, Math.round(minutes)));
  const maxMoment = (a: Moment, b: Moment) => (cmpMoment(a, b) >= 0 ? a : b);
  /** An entry made ahead of its own day: 1..maxDays before, after setup; null when that is not possible. */
  const aheadOf = (day: Day, maxDays: number): Moment | null => {
    const e = moment(addDays(day, -r.int(1, maxDays)), r.int(7 * 60, 22 * 60));
    return afterStart(e) ? e : null;
  };
  /** When an entry made by `method` for money that moved at `at` reaches the app. */
  const entryTime = (at: Moment, method: EntryMethod): Moment => {
    if (method === "applePay")
      return later(at, r.weighted<number>([
        [r.int(0, 2), 88],
        [r.int(30, 600), 7],
        [r.int(1440, 3 * 1440), 5], // the import arrives days later
      ]));
    if (method === "partner")
      return later(at, r.weighted<number>([
        [r.int(1, 30), 45],
        [r.int(60, 1440), 35],
        [r.int(1440, 4 * 1440), 20], // the partner's phone syncs days later
      ]));
    if (r.chance(0.06)) {
      // Forgotten, entered days later.
      const d = addDays(at.day, r.int(1, 6));
      return moment(d, r.int(7 * 60, 23 * 60));
    }
    return later(at, r.int(0, 20));
  };
  const methodFor = (kind: "spend" | "pay" | "bill" | "income"): EntryMethod => {
    if (kind === "spend")
      return r.weighted<EntryMethod>([
        ["manual", 33],
        ["quickAdd", 20],
        ["receipt", 12],
        ["applePay", 25],
        ["partner", 10],
      ]);
    if (kind === "bill")
      return r.weighted<EntryMethod>([
        ["manual", 52],
        ["partner", 10],
        ["quickAdd", 15],
        ["receipt", 8],
        ["applePay", 15],
      ]);
    if (kind === "pay")
      return r.weighted<EntryMethod>([
        ["manual", 65],
        ["partner", 10],
        ["quickAdd", 25],
      ]);
    return r.weighted<EntryMethod>([
      ["manual", 55],
      ["quickAdd", 30],
      ["receipt", 5],
      ["partner", 10],
    ]);
  };
  /** A typing slip: off by a power of ten of the last digits. */
  const typo = (amount: number) => {
    const k = r.int(0, Math.max(0, String(amount).length - 2));
    const out = amount + (r.chance(0.5) ? 1 : -1) * 10 ** k;
    return out >= 1 && out !== amount ? out : amount + 10 ** k;
  };

  // --- Template edits from a later month on (editTemplate) -------------------
  const edits = new Map<string, TemplateEdit[]>();
  if (months >= 2 && r.chance(0.14)) {
    const n = r.chance(0.2) ? 2 : 1;
    for (let j = 0; j < n; j++) {
      const all: (PayTemplate | BillTemplate)[] = [...pay, ...bills];
      if (!all.length) break;
      const t = r.pick(all);
      const k = r.int(1, months - 1);
      const fromMonth = monthKey(monthStartPlus(startDay, k));
      const prevFirst = monthStartPlus(startDay, k - 1);
      const lo = Math.max(dayNum(prevFirst), dayNum(startDay));
      let when = moment(dayOf(r.int(lo, dayNum(lastOfMonth(prevFirst)))), r.int(8 * 60, 22 * 60));
      if (!afterStart(when)) when = later(start, r.int(1, 60));
      if (isQuiet(when)) continue;
      const edit: TemplateEdit = { fromMonth };
      const changeDay = t.rhythm.kind === "monthly" && r.chance(0.45);
      if (!changeDay || r.chance(0.5)) edit.amount = Math.max(1, Math.round(t.amount * r.float(0.8, 1.25)));
      if (changeDay) edit.day = r.weighted<number>([[r.int(1, 28), 80], [29, 5], [30, 5], [31, 10]]);
      edits.set(t.id, [...(edits.get(t.id) ?? []), edit]);
      push({
        at: when,
        enteredAt: when,
        body: {
          type: "editTemplate",
          templateId: t.id,
          fromMonth,
          ...(edit.amount !== undefined ? { amount: edit.amount } : {}),
          ...(edit.day !== undefined ? { day: edit.day } : {}),
        },
      });
    }
  }
  const occ = (t: PayTemplate | BillTemplate) => scheduleOf(t, edits.get(t.id) ?? [], t.from, endDay);
  /** Ticks already planned for an occurrence (a mistake must not overlap the real tick). */
  const ticksOf = (templateId: string, day: Day) =>
    drafts.filter((d) => (d.body.type === "tickPay" || d.body.type === "tickBill" || d.body.type === "payRest") && (d.body as any).templateId === templateId && (d.body as any).occurrence === day);

  /**
   * A partner ticks the same occurrence: with the same amount (a duplicate
   * full tick) or another one (D11 asks which is right: tickConflictIs).
   */
  const partnerTick = (tick: Draft, kind: "tickPay" | "tickBill", templateId: string, day: Day, amount: number, expected: number, chance: { same: number; diff: number }) => {
    const roll = r.next();
    if (roll < chance.same) {
      push({
        at: tick.at,
        enteredAt: later(tick.enteredAt, r.weighted<number>([[r.int(1, 300), 70], [r.int(1440, 3 * 1440), 30]])),
        body: { type: kind, templateId, occurrence: day, amount, method: "partner" } as EventBody,
      });
    } else if (roll < chance.same + chance.diff) {
      const wrongAmount = amount !== expected ? expected : typo(amount);
      const partnerFirst = r.chance(0.4);
      const wrong = push({
        at: tick.at,
        enteredAt: partnerFirst ? maxMoment(later(start, 1), addMinutes(tick.enteredAt, -r.int(1, 600))) : later(tick.enteredAt, r.int(1, 2 * 1440)),
        body: { type: kind, templateId, occurrence: day, amount: wrongAmount, method: "partner" } as EventBody,
      });
      if (r.chance(0.75)) {
        const when = later(maxMoment(wrong.enteredAt, tick.enteredAt), r.int(1, 600));
        push({ at: when, enteredAt: when, target: tick, body: { type: "tickConflictIs", eventIndex: -1 } });
      }
    }
  };

  // Pay occurrences.
  const ddMissing: { p: PayTemplate; day: Day }[] = [];
  let ddDifferent = 0;
  for (const p of pay) {
    for (const { day, amount: exp } of occ(p)) {
      const preStart = cmpDay(day, startDay) <= 0;
      if (preStart) {
        // Before setup (or due on the setup day): in the opening balance.
        // Setup marks pay up to today as received (see SetupScreen).
        if (!p.directDeposit) {
          const at = day === startDay ? moment(day, Math.max(0, start.minute - 30)) : moment(day, 9 * 60);
          push({
            at,
            enteredAt: start,
            body: { type: "tickPay", templateId: p.id, occurrence: day, amount: exp, method: "manual" },
          });
        }
        continue;
      }
      if (p.directDeposit) {
        const o = r.weighted<string>([
          ["arrive", 84],
          ["different", 5],
          ["byHand", 5],
          ["missingSkip", 3],
          ["missing", 3],
        ]);
        const midnight = moment(day, 0);
        if (o === "missingSkip") {
          const when = moment(addDays(day, r.int(1, 5)), r.int(480, 1320));
          push({ at: when, enteredAt: when, body: { type: "skip", templateId: p.id, occurrence: day } });
          continue;
        }
        if (o === "missing") {
          // No skip: only a later Update balance finds it.
          ddMissing.push({ p, day });
          continue;
        }
        const amount = o === "different" ? Math.max(1, Math.round(exp * r.float(0.85, 1.15))) : exp;
        if (o === "different") ddDifferent += 1;
        bankMove(midnight, amount);
        track(midnight, amount, 0);
        if (o === "byHand" || (o === "different" && r.chance(0.5))) {
          const enteredAt = r.chance(0.8) ? moment(day, r.int(7 * 60, 22 * 60)) : moment(addDays(day, r.int(1, 4)), r.int(7 * 60, 22 * 60));
          push({ at: midnight, enteredAt, bankReal: true, body: { type: "tickPay", templateId: p.id, occurrence: day, amount, method: r.chance(0.8) ? "manual" : "quickAdd" } });
        }
        continue;
      }
      const outcome = r.weighted<string>([
        ["onTime", 57],
        ["late", 10],
        ["early", 6],
        ["forgotten", 10],
        ["never", 5],
        ["didntCome", 7],
        ["different", 5],
      ]);
      if (outcome === "didntCome") {
        if (r.chance(0.7)) {
          const when = moment(addDays(day, r.int(0, 5)), r.int(600, 1320));
          push({ at: when, enteredAt: when, body: { type: "skip", templateId: p.id, occurrence: day } });
        }
        continue;
      }
      let arrive = moment(day, r.int(5 * 60, 10 * 60));
      if (outcome === "late") arrive = moment(addDays(day, r.int(1, 4)), r.int(5 * 60, 18 * 60));
      if (outcome === "early") {
        const e = moment(addDays(day, -r.int(1, 3)), r.int(5 * 60, 18 * 60));
        if (afterStart(e)) arrive = e;
      }
      const amount = outcome === "different" ? Math.max(1, Math.round(exp * r.float(0.8, 1.2))) : exp;
      bankMove(arrive, amount);
      if (outcome === "never") continue;
      const method = methodFor("pay");
      let enteredAt =
        outcome === "forgotten"
          ? moment(addDays(arrive.day, r.int(2, 7)), r.int(7 * 60, 23 * 60))
          : method === "partner"
          ? entryTime(arrive, method)
          : later(arrive, r.int(0, 600));
      if (r.chance(0.03)) {
        // A typo, deleted and ticked again with the right amount.
        const wrong = push({ at: arrive, enteredAt, body: { type: "tickPay", templateId: p.id, occurrence: day, amount: typo(amount), method: "manual" } });
        const fix = later(enteredAt, r.int(2, 600));
        push({ at: fix, enteredAt: fix, target: wrong, body: { type: "delete", eventIndex: -1 } });
        enteredAt = later(fix, 1);
      }
      const tick = push({
        at: arrive,
        enteredAt,
        bankReal: true,
        body: { type: "tickPay", templateId: p.id, occurrence: day, amount, method },
      });
      // The savings estimate counts income the app is told of.
      if (!tick.dropped) track(arrive, amount, 0);
      partnerTick(tick, "tickPay", p.id, day, amount, exp, { same: 0.04, diff: 0.025 });
    }
  }

  // Autopay taken from the bank (after setup): Update balance asks about
  // those due on its own day (D6).
  const autoTaken: { bill: BillTemplate; day: Day; amount: number }[] = [];

  // Bill occurrences.
  for (const b of bills) {
    for (const { day, amount: exp } of occ(b)) {
      if (cmpDay(day, startDay) < 0) {
        if (!b.autoPay)
          push({
            at: moment(day, 12 * 60),
            enteredAt: start,
            body: { type: "tickBill", templateId: b.id, occurrence: day, amount: exp, method: "manual" },
          });
        continue;
      }
      if (b.autoPay) {
        const amount =
          b.amountVaries && r.chance(0.3) ? Math.max(1, Math.round(exp * r.float(0.85, 1.15))) : exp;
        // Due on the setup day: taken in the night, already in the opening
        // balance. Setup asks about it (D6) and the person answers "paid":
        // a tick at the setup moment (the adapter leaves it to the app's own
        // setup, which counts autopay from midnight).
        if (day !== startDay) {
          bankMove(moment(day, 0), -amount);
          track(moment(day, 0), 0, amount);
          autoTaken.push({ bill: b, day, amount });
        } else
          push({ at: moment(day, 0), enteredAt: start, body: { type: "tickBill", templateId: b.id, occurrence: day, amount, method: "manual" } });
        continue;
      }
      const outcome = r.weighted<string>([
        ["onTime", 50],
        ["late", 12],
        ["early", 8],
        ["partial", 7],
        ["different", 6],
        ["forgotten", 6],
        ["unpaid", 5],
        ["skipped", 3],
        ["scheduled", 5],
      ]);
      if (outcome === "unpaid") continue;
      if (outcome === "skipped") {
        const when = moment(addDays(day, r.int(-6, 3)), r.int(480, 1320));
        const at = afterStart(when) ? when : later(start, r.int(1, 120));
        push({ at, enteredAt: at, body: { type: "skip", templateId: b.id, occurrence: day } });
        continue;
      }
      let paid = moment(day, r.int(8 * 60, 20 * 60));
      if (day === startDay && !afterStart(paid)) paid = later(start, r.int(1, 120));
      if (outcome === "late") paid = moment(addDays(day, r.int(1, 6)), r.int(8 * 60, 21 * 60));
      if (outcome === "early") {
        const e = moment(addDays(day, -r.int(1, 5)), r.int(8 * 60, 21 * 60));
        if (afterStart(e)) paid = e;
      }
      const amount =
        outcome === "partial"
          ? Math.max(1, Math.round(exp * r.float(0.3, 0.8)))
          : outcome === "different"
          ? Math.max(1, Math.round(exp * (b.amountVaries ? r.float(0.6, 1.1) : r.float(0.9, 1.15))))
          : exp;
      // A cheque or transfer that clears a few days after it was paid.
      const realAt = r.chance(0.05) ? moment(addDays(paid.day, r.int(1, 3)), r.int(0, 600)) : paid;
      bankMove(realAt, -amount);
      track(paid, 0, amount);
      let method = methodFor("bill");
      let enteredAt =
        outcome === "forgotten"
          ? moment(addDays(paid.day, r.int(2, 6)), r.int(7 * 60, 23 * 60))
          : entryTime(paid, method);
      if (outcome === "scheduled") {
        // Paid on its day, ticked days ahead (a scheduled payment).
        method = r.chance(0.8) ? "manual" : "quickAdd";
        enteredAt = aheadOf(paid.day, 7) ?? enteredAt;
      }
      if (r.chance(0.02)) {
        const wrong = push({ at: paid, enteredAt, body: { type: "tickBill", templateId: b.id, occurrence: day, amount: typo(amount), method: "manual" } });
        const fix = later(enteredAt, r.int(2, 600));
        push({ at: fix, enteredAt: fix, target: wrong, body: { type: "delete", eventIndex: -1 } });
        enteredAt = later(fix, 1);
      }
      const tick = push({
        at: paid,
        enteredAt,
        bankReal: true,
        realAt,
        body: { type: "tickBill", templateId: b.id, occurrence: day, amount, method },
      });
      partnerTick(tick, "tickBill", b.id, day, amount, exp, { same: 0.03, diff: 0.02 });
      if (outcome === "partial" && !b.amountVaries && r.chance(0.65)) {
        // The rest, paid days later (D10: the payments add up).
        const rest = Math.max(1, exp - amount);
        const restAt = moment(addDays(paid.day, r.int(1, 10)), r.int(8 * 60, 21 * 60));
        bankMove(restAt, -rest);
        track(restAt, 0, rest);
        const m2 = methodFor("bill");
        push({
          at: restAt,
          enteredAt: r.chance(0.1) ? aheadOf(restAt.day, 3) ?? entryTime(restAt, m2) : entryTime(restAt, m2),
          bankReal: true,
          body: { type: "payRest", templateId: b.id, occurrence: day, amount: rest, method: m2 === "applePay" ? "manual" : m2 },
        });
      }
    }
  }

  // Everyday life, day by day.
  const billMonthly = bills.reduce((sum, b) => sum + b.amount * perMonth(b.rhythm.kind), 0);
  const incomeMinor = money(incomeUsd);
  const free = Math.max(incomeMinor * 0.15, incomeMinor - billMonthly - goal);
  const spendFactor =
    style === "rich" ? r.float(0.4, 0.8) : style === "tight" ? r.float(0.9, 1.4) : r.float(0.6, 1.25);
  const daily = Math.max(unit, (free / 30) * spendFactor);
  const cardUser = r.chance(0.45);
  const cardShare = r.float(0.25, 0.6);
  let trueOwed = 0;
  let knownOwed = 0;
  let olderDebt = 0;
  let cardStarted = false;
  if (cardUser && r.chance(0.35)) {
    olderDebt = money(r.float(50, 1500));
    trueOwed = olderDebt;
  }
  // Savings, as the generator can estimate them (it never reads the model).
  let goalNow = goal;
  /** The goal in force from each month on (setGoal applies from its month), for the kept-savings estimate. */
  const goalChanges: { month: string; amount: number }[] = [{ month: monthKey(startDay), amount: goal }];
  const goalFor = (m: string) => goalChanges.filter((g) => g.month <= m).reduce((v, g) => g.amount, goal);
  let movedNet = 0;
  let savedBase = 0;
  let keptFrom = monthKey(startDay);
  let savedIn = "";
  const finishedKept = (before: string) => {
    let sum = 0;
    for (let k = 0; ; k++) {
      const m = monthKey(monthStartPlus(startDay, k));
      if (m >= before) break;
      if (m < keptFrom) continue;
      // An automatic-only month keeps nothing until a balance confirms it
      // (D14: its result is held as U), so it is left out.
      if (quiet.has(m)) continue;
      // Only a month that clearly made its saving counts (the app's result
      // can be lower than the real one: unlogged spending, corrections),
      // with the goal of that month (a later goal change does not reach back).
      const g = goalFor(m);
      const result = (incomeBy.get(m) || 0) - (outBy.get(m) || 0);
      sum += g > 0 && result >= 2 * g ? g : 0;
    }
    return sum;
  };
  const incomeSoFar = (at: Moment) =>
    toldIncome.filter((x) => monthKey(x.at.day) === monthKey(at.day) && cmpMoment(x.at, at) <= 0).reduce((s, x) => s + x.delta, 0);
  /**
   * What can be taken out, cautiously: moves, half the kept savings of months that clearly made their saving,
   * and a quarter of this month's goal once pay of three times the goal has
   * come in (a budget that is not tight). The model is never asked.
   */
  const takeable = (at: Moment) => {
    const roomy = style === "normal" || style === "rich";
    const setThisMonth = savedIn === monthKey(at.day);
    // This month's held saving only in a feasible budget: in an infeasible
    // one the caps (bills before saving, never making anyone short) often
    // hold none of it.
    const thisMonth = roomy && feasible && !setThisMonth && goalNow > 0 && incomeSoFar(at) >= 3 * goalNow ? Math.floor(goalNow * 0.25) : 0;
    return Math.max(0, movedNet + Math.floor(0.3 * savedBase + 0.5 * finishedKept(monthKey(at.day))) + thisMonth);
  };
  const cardPayDay = r.int(15, 28);
  const goalChangeDay = r.chance(0.15) ? addDays(startDay, r.int(3, 25 * months)) : null;
  // Set savings: often just after a paycheck, when this month's saving is held.
  const paydays = real.filter((x) => x.delta > 0 && afterStart(x.at)).map((x) => x.at.day);
  const setSavingsDay = !r.chance(0.14)
    ? null
    : goal > 0 && paydays.length && r.chance(0.6)
    ? addDays(r.pick(paydays), r.int(0, 2))
    : addDays(startDay, r.int(5, 30 * months));
  const balanceRate = r.float(0.03, 0.12);
  const moveRate = legacy ? 0.08 : 0.04;
  const takeRate = legacy ? 0.06 : 0.03;
  let typos = 0;

  for (let n = dayNum(startDay); n <= dayNum(endDay); n++) {
    const day = addDays(startDay, n - dayNum(startDay));
    const first = day === startDay;
    const qDay = quiet.has(monthKey(day));
    const minuteIn = () => (first ? r.int(start.minute + 1, Math.max(start.minute + 1, 23 * 60 + 50)) : r.int(7 * 60, 23 * 60));
    const today: { at: Moment; run: () => void }[] = [];

    // Spending.
    const count = r.weighted<number>([
      [0, 25],
      [1, 40],
      [2, 25],
      [3, 10],
    ]);
    for (let i = 0; i < count; i++) {
      const at = moment(day, minuteIn());
      today.push({
        at,
        run: () => {
          const [name, category] = r.pick(SPEND_NAMES);
          const big = r.chance(0.04);
          const amount = Math.max(1, Math.round(daily * (big ? r.float(4, 12) : r.float(0.15, 1.4))));
          const onCard = cardUser && r.chance(cardShare);
          // Ruling (README §3): a card purchase before card tracking began is
          // paid from the bank on its day, and card payments before tracking
          // do not exist. The real bank follows the same reading, so later
          // balances and D7 answers agree with it.
          const preTracking = cmpDay(day, CARD_TRACKING_START) < 0;
          const method = methodFor("spend");
          track(at, 0, amount);
          if (qDay) {
            // Spent, never logged (an automatic-only month).
            if (onCard && !preTracking) trueOwed += amount;
            else bankMove(at, -amount);
            return;
          }
          if (onCard && !cardStarted && cmpDay(day, CARD_TRACKING_START) >= 0) {
            cardStarted = true;
            // D17: asked for the card's balance on first use.
            if (olderDebt > 0 && r.chance(0.5)) {
              const back = addMinutes(at, -1);
              const when = afterStart(back) ? back : at;
              push({ at: when, enteredAt: when, body: { type: "cardSet", owed: trueOwed } });
              // A set above what the app knew is older card debt: it lowers the month's result (ruling, README §3).
              track(when, 0, Math.max(0, trueOwed - Math.max(knownOwed, 0)));
              knownOwed = trueOwed;
            }
          }
          if (r.chance(0.02)) {
            // Real, but never entered: only an Update balance finds it.
            if (!onCard || preTracking) bankMove(at, -amount);
            else trueOwed += amount;
            return;
          }
          let enteredAt = entryTime(at, method);
          // Entered ahead of its day (a booked purchase, a scheduled payment).
          if (method !== "applePay" && method !== "partner" && r.chance(0.04)) enteredAt = aheadOf(day, 10) ?? enteredAt;
          let entry: Draft;
          if (onCard) {
            if (preTracking) bankMove(at, -amount);
            else {
              trueOwed += amount;
              knownOwed += amount;
            }
            entry = push({ at, enteredAt, body: { type: "cardSpend", amount, name, category, method } });
          } else {
            bankMove(at, -amount);
            entry = push({ at, enteredAt, bankReal: true, body: { type: "spend", amount, name, category, method } });
          }
          if (method === "applePay" && r.chance(0.04)) {
            // The same Apple Pay transaction delivered again: inside the
            // app's 2-minute duplicate window, or much later.
            const again = r.chance(0.5)
              ? later(enteredAt, r.int(0, 1))
              : later(enteredAt, r.weighted<number>([[r.int(10, 600), 60], [r.int(1440, 2 * 1440), 40]]));
            push({ at, enteredAt: again, target: entry, body: { type: "reimport", eventIndex: -1 } });
          }
        },
      });
    }

    // A spend entered by mistake and deleted again.
    if (!qDay && r.chance(0.03)) {
      const at = moment(day, minuteIn());
      today.push({
        at,
        run: () => {
          const [name, category] = r.pick(SPEND_NAMES);
          const amount = Math.max(1, Math.round(daily * r.float(0.2, 2)));
          const method = methodFor("spend");
          const entered = later(at, r.int(0, 10));
          const wrong = push({ at, enteredAt: entered, mistake: true, body: { type: "spend", amount, name, category, method } });
          const when = later(entered, r.weighted<number>([
            [r.int(1, 60), 70],
            [r.int(600, 2000), 30],
          ]));
          push({ at: when, enteredAt: when, target: wrong, body: { type: "delete", eventIndex: -1 } });
        },
      });
    }

    // Other mistakes, each deleted again (add-then-delete of every kind).
    if (!qDay && r.chance(0.04)) {
      const at = moment(day, minuteIn());
      today.push({ at, run: () => mistake(at) });
    }

    // Refunds.
    if (!qDay && r.chance(0.025)) {
      const at = moment(day, minuteIn());
      today.push({
        at,
        run: () => {
          const toCard = cardUser && cardStarted && r.chance(0.5);
          const amount = Math.max(1, Math.round(daily * (r.chance(0.4) ? r.float(2, 6) : r.float(0.3, 1))));
          const method = methodFor("income");
          track(at, 0, -amount);
          if (toCard) {
            trueOwed -= amount;
            knownOwed -= amount;
          } else bankMove(at, amount);
          let enteredAt = entryTime(at, method);
          // A refund promised for a later day, entered now.
          if (method !== "partner" && r.chance(0.1)) enteredAt = aheadOf(day, 6) ?? enteredAt;
          push({
            at,
            enteredAt,
            bankReal: !toCard,
            body: { type: "refund", amount, to: toCard ? "card" : "bank", name: "Refund", method },
          });
        },
      });
    }

    // One-off income: the only income for a budget with no pay.
    const incomeChance = pay.length === 0 ? 0.12 : 0.035;
    if (!qDay && r.chance(incomeChance)) {
      const at = moment(day, minuteIn());
      today.push({
        at,
        run: () => {
          const amount = pay.length === 0 ? money(incomeUsd * r.float(0.2, 0.5)) : money(r.float(20, 300));
          const method = methodFor("income");
          const name = r.pick(INCOME_NAMES);
          const ahead = r.chance(0.3) ? aheadOf(day, 8) : null;
          if (!ahead) {
            bankMove(at, amount);
            track(at, amount, 0);
            push({ at, enteredAt: entryTime(at, method), bankReal: true, body: { type: "income", amount, name, method } });
            return;
          }
          // Entered ahead of the day it should arrive: it stays expected
          // until confirmed (README §2.3).
          const fate = r.weighted<string>([
            ["confirm", 62],
            ["late", 10],
            ["unconfirmed", 16],
            ["never", 12],
          ]);
          const promised = push({ at, enteredAt: ahead, body: { type: "income", amount, name, method: method === "receipt" ? "manual" : method } });
          if (fate === "never") {
            // It never comes: deleted some days later, or left.
            if (r.chance(0.5)) {
              const when = moment(addDays(day, r.int(0, 6)), r.int(12 * 60, 23 * 60));
              push({ at: when, enteredAt: when, target: promised, body: { type: "delete", eventIndex: -1 } });
            }
            return;
          }
          const arrive = fate === "late" ? moment(addDays(day, r.int(1, 5)), r.int(7 * 60, 20 * 60)) : at;
          const got = r.chance(0.12) ? Math.max(1, Math.round(amount * r.float(0.8, 1.2))) : amount;
          bankMove(arrive, got);
          if (fate === "unconfirmed") return;
          track(arrive, got, 0);
          const when = later(arrive, r.weighted<number>([[r.int(0, 120), 60], [r.int(600, 2880), 40]]));
          push({ at: arrive, enteredAt: when, target: promised, bankReal: true, body: { type: "confirmIncome", eventIndex: -1, amount: got } });
        },
      });
    }

    // Paying the card.
    const { d: dom } = ymd(day);
    // Card payments before card tracking began do not exist (ruling, README §3).
    if (!qDay && cardUser && cmpDay(day, CARD_TRACKING_START) >= 0 && (dom === cardPayDay || (day === endDay && r.chance(0.3)))) {
      const at = moment(day, minuteIn());
      today.push({
        at,
        run: () => {
          if (trueOwed <= 0 && knownOwed <= 0) return;
          const mode = r.weighted<string>([
            ["full", 55],
            ["partial", 25],
            ["above", 20],
          ]);
          const owed = Math.max(trueOwed, 0);
          let amount =
            mode === "full"
              ? owed
              : mode === "partial"
              ? Math.round(owed * r.float(0.2, 0.8))
              : owed + Math.max(1, Math.round(owed * r.float(0.05, 0.4)) + unit);
          amount = Math.max(1, amount);
          // A transfer that reaches the bank the next morning, sometimes.
          const realAt = r.chance(0.1) ? moment(addDays(day, 1), r.int(0, 600)) : at;
          bankMove(realAt, -amount);
          // Scheduled days ahead, sometimes (the card's due date).
          const enteredAt = r.chance(0.15) ? aheadOf(day, 5) ?? entryTime(at, "manual") : entryTime(at, "manual");
          push({ at, enteredAt, bankReal: true, realAt, body: { type: "cardPayment", amount } });
          const answer = amount > trueOwed ? "credit" : amount > knownOwed ? "olderBalance" : null;
          // The part above what the app knew is booked as older card balance
          // paid (or cautiously as money gone): it lowers the month's result.
          track(at, 0, Math.max(0, amount - Math.max(knownOwed, 0)));
          trueOwed -= amount;
          knownOwed -= amount;
          if (answer && r.chance(0.7)) {
            const when = later(maxMoment(enteredAt, at), 1);
            push({ at: when, enteredAt: when, body: { type: "cardExcessIs", answer } });
          }
          if (answer === "olderBalance") knownOwed = trueOwed;
        },
      });
    }
    if (!qDay && cardUser && cardStarted && r.chance(0.01)) {
      const at = moment(day, minuteIn());
      today.push({
        at,
        run: () => {
          push({ at, enteredAt: at, body: { type: "cardSet", owed: trueOwed } });
          track(at, 0, Math.max(0, trueOwed - Math.max(knownOwed, 0)));
          knownOwed = trueOwed;
        },
      });
    }

    // Savings moves (some scheduled for a later day).
    if (!qDay && r.chance(moveRate)) {
      const at = moment(day, minuteIn());
      today.push({
        at,
        run: () => {
          const amount = money(incomeUsd * r.float(0.01, 0.1));
          movedNet += amount;
          const enteredAt = r.chance(0.1) ? aheadOf(day, 7) ?? at : at;
          push({ at, enteredAt, body: { type: "moveToSavings", amount } });
        },
      });
    }
    if (!qDay && r.chance(takeRate)) {
      const at = moment(day, minuteIn());
      today.push({
        at,
        run: () => {
          // Only savings that exist can be taken out (D9: S + SaveHeld). The
          // generator estimates them cautiously from the real months (moves,
          // half the kept savings, part of this month's saving), so take-outs
          // reach kept savings and this month's saving too.
          const can = takeable(at);
          if (can <= 0) return;
          const amount = Math.max(1, Math.round(can * r.float(0.2, 1)));
          movedNet -= amount;
          const enteredAt = r.chance(0.1) ? aheadOf(day, 7) ?? at : at;
          push({ at, enteredAt, body: { type: "takeFromSavings", amount } });
        },
      });
    }

    // Update balance with the true bank (filled in at the end), sometimes
    // with a typo that is fixed later.
    if (!qDay && (r.chance(balanceRate) || (dom === 1 && r.chance(0.3)) || (day === endDay && r.chance(0.3)))) {
      const at = moment(day, minuteIn());
      today.push({
        at,
        run: () => {
          const slip = r.chance(0.06) ? (r.chance(0.5) ? 1 : -1) * 10 ** r.int(cur.digits, cur.digits + 3) : 0;
          if (slip) typos += 1;
          push({ at, enteredAt: at, ...(slip ? { typoDelta: slip } : {}), body: { type: "updateBalance", typed: NaN } });
        },
      });
    }

    if (!qDay && goalChangeDay === day) {
      const at = moment(day, minuteIn());
      today.push({
        at,
        run: () => {
          const amount = r.chance(0.3) ? 0 : money(incomeUsd * r.float(0.03, 0.25));
          const change = push({ at, enteredAt: at, body: { type: "setGoal", amount } });
          if (r.chance(0.2)) {
            // Changed back: the goal change is deleted days later.
            const when = moment(addDays(day, r.int(1, 10)), r.int(8 * 60, 22 * 60));
            push({ at: when, enteredAt: when, target: change, body: { type: "delete", eventIndex: -1 } });
          } else {
            goalNow = amount;
            goalChanges.push({ month: monthKey(day), amount });
          }
        },
      });
    }
    if (!qDay && setSavingsDay === day) {
      const at = moment(day, minuteIn());
      today.push({
        at,
        run: () => {
          // D18: what the savings really are. A small amount after this
          // month's pay is below the saving held so far.
          const held = goalNow > 0 && incomeSoFar(at) > 0;
          const amount = r.weighted<number>([
            [0, 35],
            [held ? r.int(0, Math.max(0, Math.floor(goalNow / 4))) : 0, 40],
            [money(r.float(50, 3000)), 25],
          ]);
          push({ at, enteredAt: at, body: { type: "setSavings", amount } });
          savedBase = amount;
          savedIn = monthKey(day);
          movedNet = 0;
          keptFrom = monthKey(monthStartPlus(day, 1));
        },
      });
    }

    today.sort((a, b) => cmpMoment(a.at, b.at)).forEach((item) => item.run());
  }

  /** A mistake of some kind, entered and deleted again (add-then-delete). */
  function mistake(at: Moment) {
    const kinds: string[] = ["income", "refund", "updateBalance", "moveToSavings", "setGoal"];
    if (pay.length) kinds.push("tickPay");
    if (bills.some((b) => !b.autoPay)) kinds.push("tickBill");
    if (movedNet > 0) kinds.push("takeFromSavings");
    if (cardUser && cardStarted) kinds.push("cardPayment", "cardSpend");
    const kind = r.pick(kinds);
    const delAt = later(at, r.weighted<number>([[r.int(1, 60), 70], [r.int(600, 2000), 30]]));
    let body: EventBody | null = null;
    let extra: Partial<Draft> = {};
    switch (kind) {
      case "income":
        body = { type: "income", amount: money(r.float(20, 300)), name: r.pick(INCOME_NAMES), method: "manual" };
        break;
      case "refund":
        body = { type: "refund", amount: Math.max(1, Math.round(daily * r.float(0.3, 2))), to: "bank", name: "Refund", method: "manual" };
        break;
      case "updateBalance":
        extra = { typoDelta: (r.chance(0.5) ? 1 : -1) * money(r.float(20, 2000)) };
        body = { type: "updateBalance", typed: NaN };
        break;
      case "moveToSavings":
        body = { type: "moveToSavings", amount: money(incomeUsd * r.float(0.01, 0.05)) };
        break;
      case "takeFromSavings":
        body = { type: "takeFromSavings", amount: Math.max(1, Math.floor(movedNet * r.float(0.1, 0.5))) };
        break;
      case "setGoal":
        body = { type: "setGoal", amount: money(incomeUsd * r.float(0.03, 0.25)) };
        break;
      case "cardPayment":
        body = { type: "cardPayment", amount: Math.max(1, Math.round(daily * r.float(0.5, 3))) };
        break;
      case "cardSpend": {
        const [name, category] = r.pick(SPEND_NAMES);
        body = { type: "cardSpend", amount: Math.max(1, Math.round(daily * r.float(0.2, 2))), name, category, method: "manual" };
        break;
      }
      case "tickPay":
      case "tickBill": {
        const list: (PayTemplate | BillTemplate)[] = kind === "tickPay" ? pay : bills.filter((b) => !b.autoPay);
        const t = r.pick(list);
        // An open occurrence in the next two weeks, ticked by mistake.
        const o = occ(t).find((x) => cmpDay(x.day, at.day) >= 0 && cmpDay(x.day, addDays(at.day, 14)) <= 0);
        if (!o || ticksOf(t.id, o.day).some((d) => cmpMoment(d.enteredAt, delAt) <= 0)) return;
        body = { type: kind, templateId: t.id, occurrence: o.day, amount: o.amount, method: "manual" } as EventBody;
        break;
      }
    }
    if (!body) return;
    const wrong = push({ at, enteredAt: at, mistake: true, ...extra, body });
    push({ at: delAt, enteredAt: delAt, target: wrong, body: { type: "delete", eventIndex: -1 } });
  }

  // After an automatic-only month: an Update balance early the next month
  // reconciles it (D14), or not.
  for (const q of quiet) {
    const next = monthStartPlus(`${q}-01`, 1);
    if (cmpDay(next, endDay) > 0 || quiet.has(monthKey(next)) || !r.chance(0.6)) continue;
    const when = moment(addDays(next, r.int(0, 4)), r.int(8 * 60, 21 * 60));
    push({ at: when, enteredAt: when, body: { type: "updateBalance", typed: NaN } });
  }

  // A typo in a balance is fixed later: a new balance, or the wrong one
  // deleted first.
  for (const d of [...drafts]) {
    if (d.body.type !== "updateBalance" || !d.typoDelta || d.mistake) continue;
    const fix = later(d.enteredAt, r.weighted<number>([[r.int(1, 120), 60], [r.int(600, 2 * 1440), 40]]));
    if (r.chance(0.5)) push({ at: fix, enteredAt: fix, target: d, body: { type: "delete", eventIndex: -1 } });
    const again = later(fix, 1);
    push({ at: again, enteredAt: again, body: { type: "updateBalance", typed: NaN } });
  }

  // Update balance types the real bank at that moment (plus any typo).
  const bankAt = (m: Moment) =>
    openingBalance + real.filter((move) => cmpMoment(move.at, start) > 0 && cmpMoment(move.at, m) <= 0).reduce((s, move) => s + move.delta, 0);
  for (const d of drafts) if (d.body.type === "updateBalance") d.body = { type: "updateBalance", typed: bankAt(d.enteredAt) + (d.typoDelta ?? 0) };

  // D6: Update balance asks about autopay and direct deposit due that day.
  // Autopay was taken in the night: "paid" (once per occurrence), just
  // before the balance is saved. A direct deposit that did not come: "it
  // didn't come" (a skip). A missing direct deposit on any other day stays
  // unanswered: only a later balance finds it.
  const answeredD6 = new Set<string>();
  for (const d of [...drafts]) {
    if (d.body.type !== "updateBalance") continue;
    const when = d.enteredAt.minute > 0 ? addMinutes(d.enteredAt, -1) : d.enteredAt;
    for (const a of autoTaken) {
      const key = `${a.bill.id}|${a.day}`;
      if (a.day !== d.enteredAt.day || answeredD6.has(key)) continue;
      answeredD6.add(key);
      push({ at: moment(a.day, 0), enteredAt: when, body: { type: "tickBill", templateId: a.bill.id, occurrence: a.day, amount: a.amount, method: "manual" } });
    }
    for (const m of ddMissing) {
      const key = `${m.p.id}|${m.day}`;
      if (m.day !== d.enteredAt.day || answeredD6.has(key)) continue;
      answeredD6.add(key);
      push({ at: when, enteredAt: when, body: { type: "skip", templateId: m.p.id, occurrence: m.day } });
    }
  }

  // Every event happens after setup (setup ticks are at the setup moment).
  for (const d of drafts) {
    if (cmpMoment(d.enteredAt, start) < 0) d.enteredAt = start;
    if (cmpMoment(d.enteredAt, start) === 0 && !(d.body.type === "tickPay" || d.body.type === "tickBill"))
      d.enteredAt = later(start, 1);
  }

  // D7: an entry made after a balance but dated before it. The generator
  // knows the real bank, so the person usually answers truthfully (a cheque
  // that cleared after the balance was NOT in it), sometimes wrongly, and
  // sometimes never. A tick counts as dated on its occurrence's due day
  // when that is earlier (README D7).
  const balances = drafts.filter((d) => d.body.type === "updateBalance");
  for (const d of [...drafts]) {
    if (!d.bankReal) continue;
    const dated = (d.body.type === "tickPay" || d.body.type === "tickBill") && cmpDay(d.body.occurrence, d.at.day) < 0 ? { day: d.body.occurrence, minute: 0 } : d.at;
    const before = balances
      .filter((u) => cmpMoment(u.enteredAt, d.enteredAt) < 0 && cmpMoment(dated, u.enteredAt) <= 0)
      .sort((a, b) => cmpMoment(b.enteredAt, a.enteredAt))[0];
    if (!before) continue;
    const truth = cmpMoment(d.realAt ?? d.at, before.enteredAt) <= 0;
    const roll = r.next();
    if (roll >= 0.83) continue; // never answered
    const answer = roll < 0.75 ? truth : !truth;
    const when = later(d.enteredAt, 1);
    push({ at: when, enteredAt: when, target: d, body: { type: "wasInBalance", eventIndex: -1, answer } });
  }

  // Answers, deletes and confirmations of something never entered go too.
  let kept = drafts.filter((d) => !d.dropped);
  for (let changed = true; changed; ) {
    const live = new Set(kept);
    const next = kept.filter((d) => !d.target || live.has(d.target));
    changed = next.length !== kept.length;
    kept = next;
  }

  // Time order (by when the app learns of it), then index references.
  const order = kept
    .map((d, i) => ({ d, i }))
    .sort((a, b) => cmpMoment(a.d.enteredAt, b.d.enteredAt) || a.i - b.i)
    .map((x) => x.d);
  const indexOf = new Map(order.map((d, i) => [d, i]));
  const events: Event[] = order.map((d) => {
    let body = d.body;
    if (d.target && "eventIndex" in body) body = { ...body, eventIndex: indexOf.get(d.target) ?? -1 } as EventBody;
    return { at: d.at, enteredAt: d.enteredAt, body };
  });

  // Check days: the 1st, the last, paydays, bill days, a few others.
  const checks = new Map<Day, Moment>();
  const addCheck = (day: Day) => {
    if (cmpDay(day, startDay) < 0 || cmpDay(day, endDay) > 0 || checks.has(day)) return;
    const minute = r.pick([5, 9 * 60, 13 * 60 + 30, 18 * 60, 1439]);
    const m: Moment = { day, minute };
    checks.set(day, cmpMoment(m, start) > 0 ? m : { day, minute: Math.min(1439, start.minute + 1 + r.int(0, 30)) });
  };
  for (let k = 0; k < months; k++) {
    const m0 = monthStartPlus(startDay, k);
    const mEnd = lastOfMonth(m0);
    addCheck(m0);
    addCheck(mEnd);
    const payDays = pay.flatMap((p) => rhythmDays(p.rhythm, p.from, mEnd)).filter((d) => cmpDay(d, m0) >= 0);
    r.shuffle(payDays).slice(0, 2).forEach(addCheck);
    const billDays = bills.flatMap((b) => rhythmDays(b.rhythm, b.from, mEnd)).filter((d) => cmpDay(d, m0) >= 0);
    r.shuffle(billDays).slice(0, 2).forEach(addCheck);
    for (let i = 0; i < 2; i++) addCheck(makeDay(ymd(m0).y, ymd(m0).m, r.int(1, lastDayOf(ymd(m0).y, ymd(m0).m))));
  }
  addCheck(startDay);
  const checkDays = [...checks.values()].sort(cmpMoment);

  const noteParts = [
    `budget=${feasible ? "feasible" : "infeasible"}`,
    `style=${style}`,
    `end=${endDay}`,
    `card=${cardUser ? "yes" : "no"}`,
    `olderDebt=${olderDebt}`,
    "setupAutoItems=in-opening-balance",
    ...(legacy ? [`legacy; rolloverFrom=${rolloverFrom}`] : []),
    ...(quiet.size ? [`quiet=${[...quiet].sort().join(",")}`] : []),
    ...(typos ? [`typos=${typos}`] : []),
    ...(ddMissing.length ? [`ddMissing=${ddMissing.length}`] : []),
    ...(ddDifferent ? [`ddDifferent=${ddDifferent}`] : []),
  ];
  return {
    seed,
    index,
    currency: { code: cur.code, digits: cur.digits },
    start,
    openingBalance,
    goal,
    pay,
    bills,
    events,
    checkDays,
    note: noteParts.join("; "),
    ...(legacy ? { rolloverFrom } : {}),
  };
};

/** Every distinct day the scenario's budget has a pay or bill on, in a range. */
export const scheduledDays = (s: Scenario, from: Day, until: Day) => ({
  pay: s.pay.flatMap((p) => rhythmDays(p.rhythm, p.from, until).filter((d) => cmpDay(d, from) >= 0).map((day) => ({ day, t: p }))),
  bills: s.bills.flatMap((b) => rhythmDays(b.rhythm, b.from, until).filter((d) => cmpDay(d, from) >= 0).map((day) => ({ day, t: b }))),
});

/** The event an index-carrying event points at (delete, answers, confirm, re-import), if any. */
export const targetOf = (s: Scenario, e: Event): Event | undefined =>
  "eventIndex" in e.body && e.body.eventIndex >= 0 ? s.events[e.body.eventIndex] : undefined;

/**
 * The coverage items a scenario exercises, read from the scenario itself
 * (not from the generator's internals), so a coverage count is honest for
 * any scenario, shrunk or saved. Items that need the real bank (typos,
 * missing direct deposits) are read from the note the generator wrote.
 */
export const coverageOf = (s: Scenario): string[] => {
  const tags = new Set<string>();
  const ev = s.events;
  const later = (e: Event) => cmpDay(e.at.day, e.enteredAt.day) > 0;
  const startMonth = monthKeyOfDay(s.start.day);
  const end = scenarioEnd(s);
  const tickKey = (e: Event) => ("templateId" in e.body && "occurrence" in e.body ? `${e.body.templateId}|${e.body.occurrence}` : "");
  const isSetup = (e: Event) => cmpMoment(e.enteredAt, s.start) <= 0;
  for (const e of ev) {
    const b = e.body;
    if (later(e) && ["spend", "cardSpend", "refund", "moveToSavings", "takeFromSavings", "cardPayment", "tickBill", "payRest"].includes(b.type)) tags.add(`laterDated:${b.type}`);
    if (b.type === "income" && later(e)) tags.add("incomeEnteredAhead");
    if (b.type === "wasInBalance") tags.add(b.answer ? "d7:answeredYes" : "d7:answeredNo");
    if (b.type === "delete") {
      const t = targetOf(s, e);
      if (t) tags.add(`delete:${t.body.type}`);
    }
    if (b.type === "confirmIncome") {
      tags.add("confirmIncome");
      const t = targetOf(s, e);
      if (t && t.body.type === "income" && t.body.amount !== b.amount) tags.add("confirmIncome:otherAmount");
      if (t && cmpDay(e.at.day, t.at.day) > 0) tags.add("confirmIncome:late");
    }
    if (b.type === "payRest") tags.add("payRest");
    if (b.type === "reimport") {
      const t = targetOf(s, e);
      if (t) tags.add(cmpMoment(e.enteredAt, addMinutes(t.enteredAt, 1)) <= 0 ? "reimport:within2min" : "reimport:later");
    }
    if (b.type === "editTemplate") {
      if (b.amount !== undefined) tags.add("editTemplate:amount");
      if (b.day !== undefined) tags.add("editTemplate:day");
    }
    if (b.type === "tickConflictIs") tags.add("partner:conflictAnswered");
    if (b.type === "setSavings") tags.add(b.amount === 0 ? "setSavings:0" : "setSavings:amount");
    if (b.type === "takeFromSavings") tags.add("takeFromSavings");
    if (b.type === "cardExcessIs") tags.add(`cardExcessIs:${b.answer}`);
    if ("method" in b && b.method === "applePay" && cmpDay(e.enteredAt.day, e.at.day) > 0) tags.add("applePay:acrossDays");
    if ("method" in b && b.method === "partner" && dayNum(e.enteredAt.day) - dayNum(e.at.day) >= 1) tags.add("partner:daysLate");
    if (parseNoise(e) !== 0) tags.add(s.currency.digits === 3 ? "parsedRounding:3decimals" : "parsedRounding");
    if (b.type === "tickPay" && !isSetup(e)) {
      const t = s.pay.find((p) => p.id === b.templateId);
      if (t?.directDeposit) tags.add(b.amount !== t.amount ? "dd:tickedOtherAmount" : "dd:tickedByHand");
    }
    if (b.type === "skip" && s.pay.some((p) => p.id === b.templateId && p.directDeposit)) tags.add("dd:skipped");
  }
  // Take-outs beyond what was moved in (kept savings or this month's saving).
  let moved = 0;
  for (const e of [...ev].sort((a, b) => cmpMoment(a.at, b.at))) {
    if (e.body.type === "moveToSavings") moved += e.body.amount;
    if (e.body.type === "takeFromSavings") {
      moved -= e.body.amount;
      if (moved < 0) tags.add("takeout:beyondMoves");
    }
    if (e.body.type === "setSavings") moved = 0;
  }
  // Partner duplicates.
  const byOcc = new Map<string, Event[]>();
  for (const e of ev) if ((e.body.type === "tickPay" || e.body.type === "tickBill") && !isSetup(e)) byOcc.set(tickKey(e), [...(byOcc.get(tickKey(e)) ?? []), e]);
  for (const list of byOcc.values()) {
    if (list.length < 2 || !list.some((e) => (e.body as any).method === "partner")) continue;
    const amounts = new Set(list.map((e) => (e.body as any).amount));
    tags.add(amounts.size === 1 ? "partner:duplicateSame" : "partner:duplicateDifferent");
  }
  // D7: entries made after a balance but dated before it, left unanswered.
  const balances = ev.filter((e) => e.body.type === "updateBalance");
  const answered = new Set(ev.flatMap((e) => (e.body.type === "wasInBalance" ? [e.body.eventIndex] : [])));
  ev.forEach((e, i) => {
    if (!["spend", "income", "refund", "tickPay", "tickBill", "cardPayment", "payRest", "confirmIncome"].includes(e.body.type) || isSetup(e)) return;
    if (balances.some((u) => cmpMoment(u.enteredAt, e.enteredAt) < 0 && cmpMoment(e.at, u.enteredAt) <= 0)) tags.add(answered.has(i) ? "d7:asked" : "d7:unanswered");
  });
  // Legacy budgets.
  if (s.rolloverFrom && s.rolloverFrom > startMonth) {
    tags.add(s.rolloverFrom <= monthKeyOfDay(end) ? "legacy:updateInHorizon" : "legacy:wholeHorizon");
    if (ev.some((e) => (e.body.type === "moveToSavings" || e.body.type === "takeFromSavings") && monthKeyOfDay(e.at.day) < s.rolloverFrom!)) tags.add("legacy:movesBeforeUpdate");
  }
  // Automatic-only months: no user entry dated or made in the month, but a
  // direct deposit or autopay in it.
  for (let k = 1; ; k++) {
    const m0 = monthStartPlus(s.start.day, k);
    if (cmpDay(m0, end) > 0) break;
    const mk = monthKeyOfDay(m0);
    const user = ev.some((e) => monthKeyOfDay(e.at.day) === mk || monthKeyOfDay(e.enteredAt.day) === mk);
    if (user) continue;
    const auto =
      s.pay.some((p) => p.directDeposit && rhythmDays(p.rhythm, p.from, lastOfMonth(m0)).some((d) => cmpDay(d, m0) >= 0)) ||
      s.bills.some((b) => b.autoPay && rhythmDays(b.rhythm, b.from, lastOfMonth(m0)).some((d) => cmpDay(d, m0) >= 0));
    if (!auto) continue;
    tags.add("autoOnlyMonth");
    tags.add(balances.some((u) => monthKeyOfDay(u.enteredAt.day) > mk) ? "autoOnlyMonth:thenBalance" : "autoOnlyMonth:noBalance");
  }
  // C7: a card entry dated before a card "set" but entered after it.
  const sets = ev.filter((e) => e.body.type === "cardSet");
  if (
    ev.some(
      (e) =>
        (e.body.type === "cardSpend" || e.body.type === "cardPayment" || (e.body.type === "refund" && e.body.to === "card")) &&
        sets.some((c) => cmpMoment(e.at, c.at) < 0 && cmpMoment(e.enteredAt, c.enteredAt) > 0)
    )
  )
    tags.add("card:enteredAfterSetDatedBefore");
  if (/typos=\d+/.test(s.note || "")) tags.add("balanceTypo");
  if (/typos=\d+/.test(s.note || "") && balances.length >= 2) tags.add("balanceTypo:fixedLater");
  if (/ddMissing=\d+/.test(s.note || "")) tags.add("dd:missingNoSkip");
  if (/ddDifferent=\d+/.test(s.note || "")) tags.add("dd:arrivedOtherAmount");
  if (s.pay.length >= 3) tags.add("pay:3sources");
  if (s.pay.some((p) => p.directDeposit) && s.events.some((e) => e.body.type === "updateBalance")) tags.add("dd:withBalance");
  return [...tags].sort();
};
