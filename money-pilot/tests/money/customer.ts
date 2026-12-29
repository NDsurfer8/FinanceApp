// Independent customer-outcome audit (docs/money-rules/customer-outcomes.md).
//
// A simulated customer lives with Budget Geek for 12, 24 or 36 months and
// uses it exactly as intended: every morning they open the app, read
// Today (and Plan, Card, Savings, How Today, the graph) through the app's
// own functions (toApp.ts), and spend EXACTLY the amount Today shows (or,
// in two variants, nothing, or sometimes more). Pay arrives on schedule,
// bills are paid on their day, a card is used and paid, refunds come back,
// savings goals are pursued, balances are typed from the real bank.
//
// The auditor keeps its OWN exact integer ledger of real money, written
// from first principles (README §2.3, §3 kept(m), §4.2 window, §10.3) and
// not from model.ts or model2.ts:
//   real bank      every real money movement at the moment it happened
//   informed bank  what the app has been told by now (README D22 with
//                  truthful answers: the last typed balance, plus every
//                  entry known now whose money moved after it)
//   card owed      purchases - refunds - payments (+ verified older debt);
//                  below 0 is a card credit (D21)
//   protected S    legacy V (§10.3) + Σ kept(m) of finished months + moves
//                  - take-outs (§3)
// and checks C1-C9 of the audit brief every day, with exact denominators.
// model.ts and model2.ts are the two reference calculators: the app is
// compared with model.ts at sampled moments, and model.ts with model2.ts
// at the same moments; every disagreement is recorded, even when the app
// agrees with one of them.
//
// Nothing here changes an expected value to make the app pass: every check
// is a README rule or a plain accounting identity.
import type { BillTemplate, Day, EntryMethod, Event, EventBody, Moment, Numbers, PayTemplate, Rhythm, SameDayAnswer, Scenario } from "./types.ts";
import { Rng, mixSeed } from "./rng.ts";
import { AppReplay, appNumbersAt, appTodayAmount, appTriedSpend, prepareApp, readTime } from "./toApp.ts";
import type { AppSnapshot, TodayShown } from "./toApp.ts";
import { explainToday } from "../../src/services/explainToday.ts";
import { carryParts, jarHeldNow, monthFigures } from "../../src/services/monthSummary.ts";
import { carryOf } from "../../src/services/savings.ts";
import { carryStartOf, monthIndexOf } from "../../src/services/savingsPlan.ts";

// ---------------------------------------------------------------------------
// Own calendar arithmetic (local calendar days; no time zone involved).

const DAY_MS = 86_400_000;
export const dn = (d: Day): number => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY_MS;
export const dd = (n: number): Day => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const plus = (d: Day, k: number): Day => dd(dn(d) + k);
const mk = (d: Day) => d.slice(0, 7);
const lenOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m 1..12
const ymdOf = (d: Day) => ({ y: +d.slice(0, 4), m: +d.slice(5, 7), d: +d.slice(8, 10) });
const mkDay = (y: number, m: number, d: number): Day => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const monthAdd = (y: number, m: number, k: number) => {
  const idx = y * 12 + (m - 1) + k;
  return { y: Math.floor(idx / 12), m: (idx % 12) + 1 };
};
/** README §4.2 "⊕": the same day number k months later, clamped to that month's last day. */
export const monthPlus = (d: Day, k: number): Day => {
  const { y, m, d: day } = ymdOf(d);
  const t = monthAdd(y, m, k);
  return mkDay(t.y, t.m, Math.min(day, lenOf(t.y, t.m)));
};
const lastOf = (d: Day) => {
  const { y, m } = ymdOf(d);
  return mkDay(y, m, lenOf(y, m));
};
const firstNext = (d: Day) => {
  const { y, m } = ymdOf(d);
  const t = monthAdd(y, m, 1);
  return mkDay(t.y, t.m, 1);
};
const cmpM = (a: Moment, b: Moment) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.minute - b.minute);
const at = (day: Day, minute: number): Moment => ({ day, minute });

/**
 * Own occurrence days of a rhythm in [from, until] (README §2.2, D23 point
 * 5): weekly / biweekly every 7 / 14 days from the start; monthly day n
 * clamped to the month's end, only in its cycle's months when quarterly or
 * yearly; twice-monthly two days a month, the earlier moved to the day
 * before when both land on one day. Nothing before `first`.
 */
export const ownOccurrences = (r: Rhythm, first: Day, from: Day, until: Day): Day[] => {
  const lo = from > first ? from : first;
  const out: Day[] = [];
  if (lo > until) return out;
  if (r.kind === "weekly" || r.kind === "biweekly") {
    const p = r.kind === "weekly" ? 7 : 14;
    const s = dn(r.start);
    let n = s;
    if (n < dn(lo)) n = s + Math.ceil((dn(lo) - s) / p) * p;
    for (; n <= dn(until); n += p) out.push(dd(n));
    return out;
  }
  const a = ymdOf(lo);
  const b = ymdOf(until);
  for (let k = -1; ; k++) {
    const t = monthAdd(a.y, a.m, k);
    if (t.y * 12 + t.m > b.y * 12 + b.m + 1) break;
    const len = lenOf(t.y, t.m);
    let days: Day[];
    if (r.kind === "monthly") {
      const every = r.interval ?? 1;
      if (every !== 1 && (((t.m - (r.anchorMonth ?? 1)) % every) + every) % every !== 0) continue;
      days = [mkDay(t.y, t.m, Math.min(r.day, len))];
    } else {
      let x = Math.min(r.days[0], len);
      let y = Math.min(r.days[1], len);
      if (x > y) [x, y] = [y, x];
      days = [x === y ? plus(mkDay(t.y, t.m, y), -1) : mkDay(t.y, t.m, x), mkDay(t.y, t.m, y)];
    }
    for (const d of days) if (d >= lo && d <= until) out.push(d);
  }
  return [...new Set(out)].sort();
};

// ---------------------------------------------------------------------------
// Personas.

const CURRENCIES = [
  { code: "USD", digits: 2 as const, perUsd: 1, w: 30 },
  { code: "EUR", digits: 2 as const, perUsd: 0.92, w: 8 },
  { code: "GBP", digits: 2 as const, perUsd: 0.79, w: 4 },
  { code: "JPY", digits: 0 as const, perUsd: 150, w: 20 },
  { code: "KRW", digits: 0 as const, perUsd: 1350, w: 5 },
  { code: "KWD", digits: 3 as const, perUsd: 0.307, w: 20 },
  { code: "BHD", digits: 3 as const, perUsd: 0.377, w: 8 },
  { code: "OMR", digits: 3 as const, perUsd: 0.385, w: 5 },
];
/** Index → zone (a shard process runs one zone). */
export const ZONES = ["America/New_York", "America/New_York", "America/New_York", "America/New_York", "Pacific/Honolulu", "Pacific/Honolulu", "Pacific/Auckland", "Pacific/Auckland", "UTC", "UTC"];
export const zoneOf = (index: number) => ZONES[index % ZONES.length];
/** Index → months lived: 500 x 12, 400 x 24, 300 x 36 in every block of 1,200. */
export const monthsOf = (index: number): 12 | 24 | 36 => {
  const k = index % 1200;
  return k < 500 ? 12 : k < 900 ? 24 : 36;
};

export type PayStyle = "weekly" | "biweekly" | "twiceMonthly" | "monthly" | "several" | "irregular";
export type Kind = "feasible" | "infeasibleCash" | "infeasibleGoal" | "irregular";
export type SpendStyle = "exact" | "zero" | "over";
export type EntryStyle = "onTime" | "late" | "ahead" | "mixed";

export interface Persona {
  seed: number;
  index: number;
  months: number;
  tz: string;
  currency: { code: string; digits: 0 | 2 | 3; perUsd: number };
  kind: Kind;
  payStyle: PayStyle;
  spend: SpendStyle;
  entry: EntryStyle;
  /** D19: answers every same-day question at once ("answer"), or types the balance first and answers at the next open ("later"). */
  sameDay: "answer" | "later";
  start: Moment;
  /** Legacy (pre-update) customer: started on the released app, migrated at this moment. */
  legacy: null | { migratedAt: Moment; rolloverFrom: string };
  end: Day;
  opening: number;
  goal: number;
  /** Goal changes: from the month of `day`, the goal is `amount`. */
  goalChanges: { day: Day; amount: number }[];
  pay: PayTemplate[];
  bills: BillTemplate[];
  /** Pay templates whose real amount varies (+/- up to this fraction); bills likewise. */
  payVaries: Record<string, number>;
  billVaries: Record<string, number>;
  /** One-off income: per month count range and size range (minor units). */
  gigs: { perMonth: [number, number]; size: [number, number] } | null;
  card: null | { share: number; payDay: number; payStyle: "full" | "fullPlusExtra" | "half"; openingDebt: number; answerExcess: "credit" | "none" };
  refundsPerMonth: number;
  methods: [EntryMethod, number][];
  partner: boolean;
  /** Moves part of the day's amount into savings on about this share of days. */
  moveShare: number;
  /** Takes some protected savings out about every this many days (0 = never). */
  takeoutEvery: number;
  /** Types the bank balance every this many days (0 = never). */
  balanceEvery: number;
  /** Over-spender: on this share of days spends a seeded amount more. */
  overShare: number;
  overSize: number;
  /** Adds a duplicate entry and deletes it next morning on this share of days. */
  typoShare: number;
  /** Migration steps run again (another phone opens the budget) on these days. */
  migrationRuns: Day[];
}

/** Minor units of a US-dollar amount in the persona's currency. */
const moneyOf = (cur: { digits: number; perUsd: number }, usd: number) => Math.max(1, Math.round(usd * cur.perUsd * 10 ** cur.digits));

const BILL_NAMES = ["Rent", "Phone", "Internet", "Gym", "Insurance", "Streaming", "Car loan", "Electric", "Water", "Daycare"];

/** Monthly-equivalent of a rhythm's amount (sizing only). */
const perMonth = (r: Rhythm, amount: number) =>
  r.kind === "weekly" ? (amount * 52) / 12 : r.kind === "biweekly" ? (amount * 26) / 12 : r.kind === "twiceMonthly" ? amount * 2 : amount / (r.interval ?? 1);

export const makePersona = (seed: number, index: number): Persona => {
  const r = new Rng(mixSeed(mixSeed(seed, 0xc057), index));
  const tz = zoneOf(index);
  const months = monthsOf(index);
  const cur = r.weighted(CURRENCIES.map((c) => [c, c.w] as const));
  const currency = { code: cur.code, digits: cur.digits, perUsd: cur.perUsd };
  const usd = (x: number) => moneyOf(currency, x);
  const kind: Kind = r.weighted<Kind>([
    ["feasible", 70],
    ["infeasibleCash", 14],
    ["infeasibleGoal", 8],
    ["irregular", 8],
  ]);
  const legacyCustomer = kind !== "irregular" && r.chance(0.14);
  let start: Moment;
  let legacy: Persona["legacy"] = null;
  if (legacyCustomer) {
    // Started on the released app on the 1st of Sep-Nov 2026; the update
    // first opens the budget in late December 2026 (README §10, M1).
    start = at(mkDay(2026, r.pick([9, 10, 11]), 1), r.int(5, 60));
    legacy = { migratedAt: at(mkDay(2026, 12, r.int(17, 30)), r.int(300, 420)), rolloverFrom: "2026-12" };
  } else {
    start = at(plus("2026-12-17", r.int(0, 200)), r.int(540, 1200));
  }
  // Legacy: nothing is due on the start day (the released app's setup).
  const firstUsable = legacy ? plus(start.day, 1) : start.day;
  const end = plus(monthPlus(legacy ? legacy.migratedAt.day : start.day, months), -1);
  const payStyle: PayStyle =
    kind === "irregular"
      ? "irregular"
      : r.weighted<PayStyle>([
          ["weekly", 18],
          ["biweekly", 24],
          ["twiceMonthly", 18],
          ["monthly", 28],
          ["several", 12],
        ]);
  const anchorDay = (span: number) => plus(firstUsable, r.int(0, span - 1));
  const pay: PayTemplate[] = [];
  const direct = r.chance(0.5);
  const monthlyDay = () => (legacy ? r.int(2, 31) : r.int(1, 31));
  const addPay = (id: string, name: string, usdAmount: number, rhythm: Rhythm, dd: boolean) =>
    pay.push({ id, name, amount: usd(usdAmount), rhythm, directDeposit: dd, from: firstUsable });
  if (payStyle === "weekly") addPay("pay1", "Wages", r.int(550, 1150), { kind: "weekly", start: anchorDay(7) }, direct);
  if (payStyle === "biweekly") addPay("pay1", "Paycheck", r.int(1150, 2500), { kind: "biweekly", start: anchorDay(14) }, direct);
  if (payStyle === "twiceMonthly") {
    let days = r.pick<[number, number]>([[1, 15], [15, 31], [5, 20], [10, 25], [30, 31], [14, 28]]);
    if (legacy && days[0] === 1) days = [15, 31];
    addPay("pay1", "Salary", r.int(1200, 2600), { kind: "twiceMonthly", days }, direct);
  }
  if (payStyle === "monthly") addPay("pay1", "Salary", r.int(2700, 5600), { kind: "monthly", day: monthlyDay() }, direct);
  if (payStyle === "several") {
    addPay("pay1", "Salary", r.int(2200, 4200), { kind: "monthly", day: monthlyDay() }, direct);
    addPay("pay2", "Side job", r.int(120, 420), { kind: r.chance(0.5) ? "weekly" : "biweekly", start: anchorDay(14) } as Rhythm, r.chance(0.4));
  }
  const payVaries: Record<string, number> = {};
  for (const p of pay) if (!p.directDeposit && r.chance(0.3)) payVaries[p.id] = r.pick([0.05, 0.1, 0.15]);
  const monthlyPay = pay.reduce((s, p) => s + perMonth(p.rhythm, p.amount), 0);
  const irregularMonthly = usd(r.int(2200, 4800));
  const income = kind === "irregular" ? irregularMonthly : monthlyPay;

  const target =
    kind === "infeasibleCash" ? income * r.float(1.02, 1.35) : kind === "infeasibleGoal" ? income * r.float(0.45, 0.7) : income * r.float(0.35, 0.68);
  const bills: BillTemplate[] = [];
  const billVaries: Record<string, number> = {};
  const names = r.shuffle(BILL_NAMES);
  let used = 0;
  let k = 0;
  const billDay = (lo: number, hi: number) => (legacy ? Math.max(2, r.int(lo, hi)) : r.int(lo, hi));
  const addBill = (name: string, amount: number, rhythm: Rhythm, auto: boolean, varies = 0) => {
    const id = `bill${++k}`;
    bills.push({ id, name, amount, rhythm, autoPay: auto, amountVaries: varies > 0, from: firstUsable });
    if (varies > 0) billVaries[id] = varies;
    used += perMonth(rhythm, amount);
  };
  addBill("Rent", Math.round(target * r.float(0.45, 0.65)), { kind: "monthly", day: legacy ? r.int(2, 5) : r.pick([1, 1, 1, 3, 5, 15]) }, r.chance(0.3));
  // A yearly or quarterly bill for about a third of customers (D23).
  if (r.chance(0.3)) {
    const yearly = r.chance(0.6);
    const amt = yearly ? Math.round(target * r.float(1.2, 3.2)) : Math.round(target * r.float(0.3, 0.8));
    addBill(yearly ? "Insurance" : "Car loan", amt, { kind: "monthly", day: billDay(1, 28), interval: yearly ? 12 : 3, anchorMonth: r.int(1, 12) }, r.chance(0.4));
  }
  for (const name of names) {
    if (used >= target * 0.97 || bills.length >= 7) break;
    if (name === "Rent" || name === "Insurance" || name === "Car loan" || name === "Daycare") continue;
    const amt = Math.max(usd(8), Math.round(Math.min(target - used, target * r.float(0.04, 0.18))));
    const varies = name === "Electric" || name === "Water" ? r.pick([0.1, 0.2, 0.3]) : 0;
    const rhythm: Rhythm = r.chance(0.08) ? { kind: "twiceMonthly", days: [legacy ? 2 : 1, 16] } : { kind: "monthly", day: billDay(1, 31) };
    addBill(name, amt, rhythm, r.chance(0.45), varies);
  }
  if (kind === "infeasibleCash" && Math.round(target - used) > 0) addBill("Daycare", Math.round(target - used), { kind: "monthly", day: billDay(1, 28) }, false);

  const surplus = Math.max(0, income - used);
  const goal =
    kind === "infeasibleGoal" ? Math.round(Math.max(surplus * r.float(1.25, 2.5), usd(50))) : r.chance(0.3) ? 0 : Math.round(surplus * r.float(0.1, 0.4));
  const goalChanges: Persona["goalChanges"] = [];
  if (goal > 0 && r.chance(0.15)) goalChanges.push({ day: plus(legacy ? legacy.migratedAt.day : start.day, r.int(60, 200)), amount: Math.round(goal * r.float(0.5, 1.3)) });

  const card: Persona["card"] = r.chance(0.6)
    ? {
        share: r.float(0.3, 0.8),
        payDay: r.int(18, 28),
        payStyle: r.weighted([["full", 70], ["fullPlusExtra", 15], ["half", 15]] as const),
        openingDebt: r.chance(0.3) ? usd(r.int(150, 2000)) : 0,
        answerExcess: r.chance(0.6) ? "credit" : "none",
      }
    : null;
  const partner = r.chance(0.3);
  const opening =
    kind === "feasible" || kind === "infeasibleGoal"
      ? Math.round(used * r.float(0.9, 2.2) + income * r.float(0.1, 0.8)) + (card ? card.openingDebt : 0)
      : kind === "irregular"
      ? Math.round(used * r.float(1.0, 3.0))
      : Math.round(income * r.float(0.05, 0.6));
  const spend = r.weighted<SpendStyle>([
    ["exact", 60],
    ["zero", 15],
    ["over", 25],
  ]);
  const migrationRuns: Day[] = [];
  if (r.chance(legacy ? 0.4 : 0.1)) {
    const base = legacy ? legacy.migratedAt.day : start.day;
    migrationRuns.push(plus(base, r.int(1, 20)));
    if (r.chance(0.5)) migrationRuns.push(plus(base, r.int(40, 200)));
  }
  return {
    seed,
    index,
    months,
    tz,
    currency,
    kind,
    payStyle,
    spend,
    entry: r.weighted<EntryStyle>([
      ["onTime", 50],
      ["late", 20],
      ["ahead", 15],
      ["mixed", 15],
    ]),
    sameDay: r.chance(0.75) ? "answer" : "later",
    start,
    legacy,
    end,
    opening,
    goal,
    goalChanges,
    pay,
    bills,
    payVaries,
    billVaries,
    gigs:
      kind === "irregular"
        ? { perMonth: [2, 6], size: [Math.round(irregularMonthly / 6), Math.round(irregularMonthly / 2)] }
        : r.chance(0.25)
        ? { perMonth: [0, 1], size: [usd(40), usd(600)] }
        : null,
    card,
    refundsPerMonth: r.pick([0, 0.5, 1, 2]),
    methods: [
      ["manual", 35],
      ["quickAdd", 20],
      ["receipt", 10],
      ["applePay", 25],
      ["partner", partner ? 15 : 0],
    ],
    partner,
    moveShare: r.chance(0.25) ? r.float(0.02, 0.08) : 0,
    takeoutEvery: r.chance(0.2) ? r.int(45, 120) : 0,
    balanceEvery: r.weighted([[0, 35], [7, 20], [14, 20], [30, 25]] as const),
    overShare: spend === "over" ? r.float(0.06, 0.2) : 0,
    overSize: usd(r.int(10, 90)),
    typoShare: r.chance(0.15) ? 0.03 : 0,
    migrationRuns,
  };
};

// ---------------------------------------------------------------------------
// The own ledger.

/** One real money movement (or a typo the app was told about). */
interface Item {
  id: number;
  /** When the money really moved. */
  at: Moment;
  /** When the app learned of it (null: not yet). */
  entered: Moment | null;
  /** Deleted from the app at this moment (a typo). */
  deleted?: Moment;
  /** Not real: a duplicate typed by mistake (deleted later). */
  typo?: boolean;
  /** Real, but already inside the opening balance (due on the start day, before setup). */
  inOpening?: boolean;
  /** Entered ahead of its day (D19 asks about the entry itself, `entry-<id>`). */
  ahead?: boolean;
  kind: "pay" | "income" | "bill" | "spend" | "cardSpend" | "refundBank" | "refundCard" | "cardPayment" | "cardSet" | "moveIn" | "takeOut";
  amount: number;
  /** Effect on the bank, the card owed and protected savings moves. */
  bank: number;
  card: number;
  moved: number;
  /** Contribution to result(m) (README §3) and to the month's pay + income for SaveM. */
  result: number;
  saveBase: number;
  templateId?: string;
  occ?: Day;
  eventIndex?: number;
}

export type CheckId = "C1" | "C2" | "C3" | "C4" | "C5" | "C6" | "C7" | "C8" | "C9";

export interface Fail {
  check: CheckId;
  sub: string;
  index: number;
  moment: Moment;
  /** Signed error in minor units: app (or outcome) minus the independent figure. */
  error: number;
  /** "over": spendable money overstated (or an obligation understated); "under": the reverse. */
  dir: "over" | "under" | "neither";
  detail: string;
}

export interface OracleDiff {
  index: number;
  moment: Moment;
  field: string;
  model: unknown;
  model2: unknown;
  app: unknown;
  appAgrees: "model" | "model2" | "neither";
}

export interface CustomerResult {
  index: number;
  seed: number;
  tz: string;
  months: number;
  kind: Kind;
  feasible: boolean;
  cashFeasible: boolean;
  goalFeasible: boolean;
  currency: string;
  digits: number;
  payStyle: PayStyle;
  spend: SpendStyle;
  entry: EntryStyle;
  sameDay: "answer" | "later";
  legacy: boolean;
  card: boolean;
  partner: boolean;
  days: number;
  events: number;
  /** Denominators: checks made per check and sub-check (and customer-days, events). */
  made: Record<string, number>;
  /** Every failure, by check:sub: exact counts, signed errors (first 1,000), the first example. */
  failed: Record<string, { n: number; over: number; under: number; neither: number; errors: number[]; first: Fail; firstDay: Day }>;
  /** The first 60 failures in time order. */
  fails: Fail[];
  oracle: OracleDiff[];
  oracleCount: number;
  info: {
    idleAtPayday: number[];
    payAmount: number;
    zeroWhileFeasible: number;
    zeroWhileFree: number;
    leadDays: number[];
    shortKeys: Record<string, number>;
    falseShortDays: number;
    historySFalls: number;
    driftByMonth: number[];
    allowanceTotal: number;
    allowanceDays: number;
    noteTags: Record<string, number>;
  };
  ms: number;
  error?: string;
  /** The recorded history (kept when anything failed, for shrinking and regression tests). */
  scenario?: Scenario;
}

const FIELDS: (keyof Numbers)[] = ["B", "Rcv", "Exp", "Due", "C", "SaveM", "SaveNow", "SaveHeld", "SaveBehind", "S", "R", "L", "P", "H", "DueBeforeP", "Ahead", "A", "Short", "most", "runOut", "U", "LB"];

const sameValue = (a: unknown, b: unknown) => {
  if (typeof a === "number" && typeof b === "number") return (Number.isNaN(a) && Number.isNaN(b)) || a === b;
  return JSON.stringify(a) === JSON.stringify(b);
};

/** Direction of an app-vs-reference difference for a field: "over" = more money shown spendable. */
export const fieldDir = (f: string, app: unknown, ref: unknown): Fail["dir"] => {
  if (typeof app !== "number" || typeof ref !== "number" || app === ref) return "neither";
  if (["A", "L", "most", "B", "Rcv", "Exp", "R"].includes(f)) return app > ref ? "over" : "under";
  if (["Due", "C", "SaveHeld", "SaveBehind", "SaveNow", "SaveM", "DueBeforeP", "Ahead", "Short", "S", "U"].includes(f)) return app < ref ? "over" : "under";
  return "neither";
};

export interface Models {
  numbersAt: (s: Scenario, at: Moment) => Numbers;
  numbersAt2: (s: Scenario, at: Moment) => Numbers;
}

export interface SimOptions {
  /** Compare with the two models every this many days (and at every month end). 0 = only month ends. */
  modelEvery?: number;
  /** Keep the recorded scenario in the result. */
  keepScenario?: boolean;
  /** Stop after this many days (tests). */
  maxDays?: number;
  models?: Models | null;
}

/**
 * Lives one customer's life. Deterministic for (seed, index); must run in a
 * process whose TZ is the persona's zone (zoneOf(index)).
 */
export const simulate = (p: Persona, opts: SimOptions = {}): CustomerResult => {
  const t0 = Date.now();
  const r = new Rng(mixSeed(mixSeed(p.seed, 0x51b), p.index));
  const unit = 10 ** p.currency.digits;
  const made: Record<string, number> = {};
  const fails: Fail[] = [];
  const oracle: OracleDiff[] = [];
  const info: CustomerResult["info"] = {
    idleAtPayday: [],
    payAmount: p.pay[0]?.amount ?? 0,
    zeroWhileFeasible: 0,
    zeroWhileFree: 0,
    leadDays: [],
    shortKeys: {},
    falseShortDays: 0,
    historySFalls: 0,
    driftByMonth: [],
    allowanceTotal: 0,
    allowanceDays: 0,
    noteTags: {},
  };
  const count = (key: string, n = 1) => (made[key] = (made[key] ?? 0) + n);
  const failed: CustomerResult["failed"] = {};
  const fail = (check: CheckId, sub: string, moment: Moment, error: number, dir: Fail["dir"], detail: string) => {
    const key = `${check}:${sub}`;
    const x = (failed[key] ??= { n: 0, over: 0, under: 0, neither: 0, errors: [], first: null as any, firstDay: moment.day });
    x.n++;
    x[dir]++;
    if (x.errors.length < 1000) x.errors.push(error);
    if (!x.first) x.first = { check, sub, index: p.index, moment, error, dir, detail };
    if (fails.length < 60) fails.push({ check, sub, index: p.index, moment, error, dir, detail });
  };
  const check = (ok: boolean, c: CheckId, sub: string, moment: Moment, error: number, dir: Fail["dir"], detail: string) => {
    count(c);
    count(`${c}:${sub}`);
    if (!ok) fail(c, sub, moment, error, dir, detail);
    return ok;
  };

  // --- the scenario the app is driven with -------------------------------
  const s: Scenario = {
    seed: p.seed,
    index: p.index,
    currency: { code: p.currency.code, digits: p.currency.digits },
    start: p.start,
    openingBalance: p.opening,
    goal: p.goal,
    pay: p.pay,
    bills: p.bills,
    events: [],
    checkDays: [],
    note: `budget=${p.kind === "feasible" ? "feasible" : "infeasible"}; customer=${p.kind}; end=${p.end}`,
    ...(p.legacy ? { rolloverFrom: p.legacy.rolloverFrom, migratedAt: p.legacy.migratedAt } : {}),
    ...(p.migrationRuns.length ? { migrationRuns: p.migrationRuns.map((d) => at(d, 470)) } : {}),
  };
  const items: Item[] = [];
  let itemId = 0;
  const templates = [...p.pay.map((t) => ({ t: t as PayTemplate | BillTemplate, income: true })), ...p.bills.map((t) => ({ t: t as PayTemplate | BillTemplate, income: false }))];
  const occOf = (t: PayTemplate | BillTemplate, from: Day, until: Day) => ownOccurrences(t.rhythm, t.from, from, until);
  const isAuto = (t: PayTemplate | BillTemplate, income: boolean) => (income ? (t as PayTemplate).directDeposit : (t as BillTemplate).autoPay);

  const goalFor = (day: Day) => {
    let g = p.goal;
    for (const c of p.goalChanges) if (mk(c.day) <= mk(day)) g = c.amount;
    return g;
  };
  const realAmount = new Map<string, number>();
  const amountOf = (t: PayTemplate | BillTemplate, occ: Day, income: boolean) => {
    const key = `${t.id}|${occ}`;
    if (!realAmount.has(key)) {
      const v = income ? p.payVaries[t.id] : p.billVaries[t.id];
      realAmount.set(key, v ? Math.max(1, Math.round(t.amount * (1 + r.float(-v, v)))) : t.amount);
    }
    return realAmount.get(key)!;
  };
  const settledBy = new Map<string, Item>();
  const addItem = (it: Omit<Item, "id">): Item => {
    const full = { ...it, id: ++itemId } as Item;
    items.push(full);
    return full;
  };

  // Setup (README D19, "Setup asks about items due on the setup day itself"):
  // real money for items due on the start day moved at 06:00 / 07:00, so it
  // is inside the opening balance; "answer" personas say Yes at once, the
  // "later" ones answer on day 2 by ticking it ("was it already in that
  // balance?" Yes).
  const startDueAnswers: { templateId: string; occurrence: Day; inBalance: boolean }[] = [];
  const pending: { e: Event; answerIfBalanceBetween?: boolean; item?: Item }[] = [];
  if (!p.legacy) {
    for (const { t, income } of templates) {
      for (const occ of occOf(t, p.start.day, p.start.day)) {
        const amt = amountOf(t, occ, income);
        const moneyAt = at(occ, income || isAuto(t, income) ? 360 : 420);
        const answered = p.sameDay === "answer" && amt === t.amount;
        const it = addItem({ at: moneyAt, entered: answered ? p.start : null, inOpening: true, kind: income ? "pay" : "bill", amount: amt, bank: income ? amt : -amt, card: 0, moved: 0, result: income ? amt : -amt, saveBase: income ? amt : 0, templateId: t.id, occ });
        settledBy.set(`${t.id}|${occ}`, it);
        if (answered) startDueAnswers.push({ templateId: t.id, occurrence: occ, inBalance: true });
        else {
          const next = plus(p.start.day, 1);
          const body: EventBody = income ? { type: "tickPay", templateId: t.id, occurrence: occ, amount: amt, method: "manual" } : { type: "tickBill", templateId: t.id, occurrence: occ, amount: amt, method: "manual" };
          pending.push({ e: { at: moneyAt, enteredAt: at(next, 432), body }, answerIfBalanceBetween: true, item: it });
        }
      }
    }
    if (startDueAnswers.length) s.openingSameDay = startDueAnswers;
  }

  // Balances given (for D7 answers) and their typed figures (the informed ledger's anchors).
  const balances: Moment[] = [p.start];
  const anchors: { at: Moment; typed: number }[] = [{ at: p.start, typed: p.opening }];

  // The app.
  prepareApp(s);
  const rp = new AppReplay(s);
  rp.advanceTo(p.start);
  const flushUntil = (m: Moment) => {
    pending.sort((a, b) => cmpM(a.e.enteredAt, b.e.enteredAt));
    while (pending.length && cmpM(pending[0].e.enteredAt, m) <= 0) {
      const x = pending.shift()!;
      s.events.push(x.e);
      rp.pushed();
      const idx = s.events.length - 1;
      if (x.item) {
        x.item.entered = x.e.enteredAt;
        x.item.eventIndex = idx;
      }
      // D7 / D19 point 5: entered after a balance its money is inside: "Yes, it was already in it".
      if (x.answerIfBalanceBetween && balances.some((b) => cmpM(b, x.e.at) >= 0 && cmpM(b, x.e.enteredAt) < 0)) {
        s.events.push({ at: x.e.enteredAt, enteredAt: x.e.enteredAt, body: { type: "wasInBalance", eventIndex: idx, answer: true } });
        rp.pushed();
      }
    }
  };
  const pushNow = (e: Event): number => {
    flushUntil(e.enteredAt);
    s.events.push(e);
    rp.pushed();
    return s.events.length - 1;
  };
  const snap = (m: Moment) => {
    flushUntil(m);
    return rp.snapshot(m);
  };

  // Opening card debt (D17: asked at the first card use; the card app's verified figure).
  if (p.card && p.card.openingDebt > 0 && !p.legacy) {
    const m = at(p.start.day, Math.min(1439, p.start.minute + 1));
    addItem({ at: m, entered: m, kind: "cardSet", amount: p.card.openingDebt, bank: 0, card: p.card.openingDebt, moved: 0, result: -p.card.openingDebt, saveBase: 0 });
    pushNow({ at: m, enteredAt: m, body: { type: "cardSet", owed: p.card.openingDebt } });
  }

  // --- own figures ---------------------------------------------------------
  const known = (it: Item, t: Moment) => it.entered !== null && cmpM(it.entered, t) <= 0 && (!it.deleted || cmpM(it.deleted, t) > 0);
  const realBankAt = (t: Moment) => {
    let b = p.opening;
    for (const it of items) if (!it.typo && !it.inOpening && cmpM(it.at, t) <= 0) b += it.bank;
    return b;
  };
  const realCardAt = (t: Moment) => {
    let c = 0;
    for (const it of items) if (!it.typo && cmpM(it.at, t) <= 0) c += it.card;
    return c;
  };
  /** The informed bank (README D22, truthful answers): the last typed balance, then every entry known by t whose money moved after it. */
  const informedBank = (t: Moment) => {
    let k = anchors[0];
    for (const a of anchors) if (cmpM(a.at, t) <= 0) k = a;
    let b = k.typed;
    for (const it of items) {
      if (it.inOpening || !known(it, t) || cmpM(it.at, t) > 0) continue;
      if (it.typo) {
        // A typo entered before the balance is inside its correction; after it, it counts until deleted.
        if (cmpM(it.entered!, k.at) > 0) b += it.bank;
        continue;
      }
      if (cmpM(it.at, k.at) <= 0) continue; // inside the balance (its money had moved)
      b += it.bank;
    }
    return b;
  };
  const informedCard = (t: Moment) => {
    let c = 0;
    for (const it of items) if (known(it, t) && cmpM(it.at, t) <= 0) c += it.card;
    return c;
  };
  const legacyParts = { V: 0, moved: 0 };
  /** Protected savings S (README §3, §10.3) as known at t. */
  const ownS = (t: Moment) => {
    const thisMonth = mk(t.day);
    const firstMonth = p.legacy ? p.legacy.rolloverFrom : mk(p.start.day);
    const byMonth = new Map<string, { result: number; base: number }>();
    let moved = 0;
    for (const it of items) {
      if (!known(it, t) || cmpM(it.at, t) > 0) continue;
      const m = mk(it.at.day);
      if (p.legacy && m < p.legacy.rolloverFrom) continue;
      moved += it.moved;
      if (m >= thisMonth) continue;
      const x = byMonth.get(m) ?? { result: 0, base: 0 };
      x.result += it.result;
      x.base += it.saveBase;
      byMonth.set(m, x);
    }
    let S = p.legacy ? Math.max(legacyParts.V, 0) + legacyParts.moved : 0;
    for (let m = firstMonth; m < thisMonth; m = mk(firstNext(`${m}-01`))) {
      const x = byMonth.get(m) ?? { result: 0, base: 0 };
      S += Math.min(Math.min(goalFor(`${m}-01`), x.base), Math.max(x.result, 0));
    }
    return S + moved;
  };
  /** Bills whose money has not moved by t, as the app knows them, due on or before `until` (overdue included). */
  const unpaidBills = (t: Moment, until: Day) => {
    const out: { day: Day; amount: number }[] = [];
    const from = p.legacy ? `${p.legacy.rolloverFrom}-01` : p.start.day;
    for (const b of p.bills) {
      for (const occ of occOf(b, from, until)) {
        const it = settledBy.get(`${b.id}|${occ}`);
        if (it && known(it, t)) {
          if (cmpM(it.at, t) > 0) out.push({ day: occ, amount: it.amount }); // entered ahead: its money moves on its day
          continue;
        }
        if (it && it.inOpening && it.entered) continue;
        out.push({ day: occ, amount: b.amount });
      }
    }
    return out;
  };
  /** Own projection over the README §4.2 window (pure cash: no saving shares): the lowest cash(t) from today to Cap. */
  const projection = (t: Moment) => {
    const today = t.day;
    const nexts = p.pay.map((x) => occOf(x, plus(today, 1), plus(today, 800))[0]).filter(Boolean).sort();
    const P = nexts.length ? nexts[0] : firstNext(today);
    const eMin = monthPlus(P, 1);
    const cap13 = plus(monthPlus(today, 13), -1);
    // P-5 (round 3, README §8.5, the user's decision of 2026-12-21): with no
    // repeating pay the window is the planning period, today .. today ⊕ 1
    // month (these customers never state an expected income day); later
    // bills are the projected gap, not today's shortfall.
    const month1 = monthPlus(today, 1);
    const cap = p.pay.length === 0 ? (month1 < cap13 ? month1 : cap13) : eMin > cap13 ? eMin : cap13;
    const start = informedBank(t) - Math.max(informedCard(t), 0) - Math.max(ownS(t), 0);
    const deltas = new Map<Day, number>();
    for (const x of p.pay) for (const occ of occOf(x, plus(today, 1), cap)) deltas.set(occ, (deltas.get(occ) ?? 0) + x.amount);
    for (const b of unpaidBills(t, cap)) {
      const d = b.day < today ? today : b.day;
      deltas.set(d, (deltas.get(d) ?? 0) - b.amount);
    }
    let cash = start;
    let min = Infinity;
    let minDay = today;
    let firstNeg: Day | null = null;
    for (let d = today; d <= cap; d = plus(d, 1)) {
      cash += deltas.get(d) ?? 0;
      if (cash < min) {
        min = cash;
        minDay = d;
      }
      if (cash < 0 && !firstNeg) firstNeg = d;
    }
    return { min, minDay, firstNeg, P, cap, start };
  };
  /** Bills from tomorrow to the day before the next payday (README §4.2 DueBeforeP, own). */
  const billsBeforeNextPay = (t: Moment) => {
    const tomorrow = plus(t.day, 1);
    const nexts = p.pay.map((x) => occOf(x, tomorrow, plus(tomorrow, 800))[0]).filter(Boolean).sort();
    const P = nexts.length ? nexts[0] : firstNext(t.day);
    return unpaidBills(t, plus(P, -1)).filter((b) => b.day >= tomorrow).reduce((x, b) => x + b.amount, 0);
  };

  // --- feasibility (truth, zero discretionary spending, goal reserved) ----
  const feasibility = (() => {
    const from = p.legacy ? p.legacy.migratedAt.day : p.start.day;
    const until = monthPlus(p.end, 13);
    let cash = p.opening - (p.card && !p.legacy ? p.card.openingDebt : 0);
    const deltas = new Map<Day, number>();
    const add = (d: Day, x: number) => deltas.set(d, (deltas.get(d) ?? 0) + x);
    for (const x of p.pay) for (const occ of occOf(x, plus(p.start.day, 1), until)) add(occ, x.amount);
    for (const b of p.bills) for (const occ of occOf(b, plus(p.start.day, 1), until)) add(occ, -b.amount);
    if (p.gigs && p.kind === "irregular") {
      const avg = Math.round(((p.gigs.perMonth[0] + p.gigs.perMonth[1]) / 2) * ((p.gigs.size[0] + p.gigs.size[1]) / 2));
      for (let m = firstNext(p.start.day); m <= until; m = firstNext(m)) add(plus(m, 14), avg);
    }
    let cashOk = true;
    let goalOk = true;
    let goalHeld = 0;
    for (let d = plus(p.start.day, 1); d <= until; d = plus(d, 1)) {
      cash += deltas.get(d) ?? 0;
      if (d === lastOf(d) && d >= from) goalHeld += goalFor(d);
      if (cash < 0) cashOk = false;
      if (cash - goalHeld < 0) goalOk = false;
    }
    return { cash: cashOk, goal: goalOk };
  })();
  const feasible = feasibility.cash && feasibility.goal;

  // --- the days --------------------------------------------------------
  const startDay = p.start.day;
  const checkFrom = p.legacy ? p.legacy.migratedAt.day : startDay;
  let lastS = NaN;
  let lastOwnS = NaN;
  let withdrawnSince = 0;
  let prediction: { day: Day; amount: number; since: number } | null = null;
  let detectedEpisode = false;
  let prevClose: { B: number; ownB: number } | null = null;
  let prevS: number | null = null;
  const methodOf = (): EntryMethod => r.weighted(p.methods.filter(([, w]) => w > 0));
  const purchases: { item: Item; refunded: boolean; card: boolean }[] = [];
  const seenNotes = { n: 0 };
  const tags = (st: AppSnapshot) => {
    for (let i = seenNotes.n; i < st.notes.length; i++) {
      const m = /no-feature:(\w+)|(already ticked on Plan)|(found nothing to delete)|(refused by the screen)|(not in the app)|(typed instead)|(cannot bring)/.exec(st.notes[i]);
      const key = m ? m.slice(1).find(Boolean)! : "other";
      info.noteTags[key] = (info.noteTags[key] ?? 0) + 1;
    }
    seenNotes.n = st.notes.length;
  };
  const totalDays = dn(p.end) - dn(startDay) + 1;
  const dayCount = opts.maxDays ? Math.min(totalDays, opts.maxDays) : totalDays;
  let legacyDaily = 0;
  if (p.legacy) {
    const payM = p.pay.reduce((x, t) => x + perMonth(t.rhythm, t.amount), 0);
    const billM = p.bills.reduce((x, t) => x + perMonth(t.rhythm, t.amount), 0);
    legacyDaily = Math.max(0, Math.floor(((payM - billM - p.goal) / 30) * 0.6));
  }
  let migrated = !p.legacy;

  try {
    for (let k = 0; k < dayCount; k++) {
      const day = plus(startDay, k);
      const first = k === 0;
      const inLegacy = !!p.legacy && day < p.legacy.migratedAt.day;
      const checking = day >= checkFrom && !inLegacy;
      // First day: every phase after setup.
      const mm = (minute: number) => (first ? Math.min(1439, p.start.minute + 10 + Math.max(0, minute - 480)) : minute);

      // 06:00 / 07:00: real money for scheduled items.
      if (!first) {
        for (const { t, income } of templates) {
          for (const occ of occOf(t, day, day)) {
            if (settledBy.has(`${t.id}|${occ}`)) {
              // Entered ahead: its money moves now (the item exists already).
              continue;
            }
            const amt = amountOf(t, occ, income);
            const auto = isAuto(t, income);
            const moneyAt = at(day, income || auto ? 360 : 420);
            const it = addItem({ at: moneyAt, entered: null, kind: income ? "pay" : "bill", amount: amt, bank: income ? amt : -amt, card: 0, moved: 0, result: income ? amt : -amt, saveBase: income ? amt : 0, templateId: t.id, occ });
            settledBy.set(`${t.id}|${occ}`, it);
            if (auto) {
              // The app counts it from its day without a tick (at the template's amount).
              it.entered = at(day, 0);
              if (amt !== t.amount) {
                // An autopay that took another amount: typed with the bill's name and the real amount.
                const body: EventBody = income ? { type: "tickPay", templateId: t.id, occurrence: occ, amount: amt, method: "manual" } : { type: "tickBill", templateId: t.id, occurrence: occ, amount: amt, method: "manual" };
                pending.push({ e: { at: moneyAt, enteredAt: at(day, 433), body }, answerIfBalanceBetween: true });
              }
              continue;
            }
            const late = !inLegacy && (p.entry === "late" || p.entry === "mixed") && r.chance(0.3) ? r.int(1, 3) : 0;
            const enteredAt = at(plus(day, late), late ? 440 : 430 + (income ? 0 : 1));
            const method: EntryMethod = inLegacy ? "manual" : p.partner && r.chance(0.2) ? "partner" : r.chance(0.1) ? "quickAdd" : "manual";
            const body: EventBody = income ? { type: "tickPay", templateId: t.id, occurrence: occ, amount: amt, method } : { type: "tickBill", templateId: t.id, occurrence: occ, amount: amt, method };
            pending.push({ e: { at: moneyAt, enteredAt, body }, answerIfBalanceBetween: true, item: it });
          }
        }
      }
      // Bills entered ahead (1-3 days before their day, for that day).
      if ((p.entry === "ahead" || p.entry === "mixed") && !first && !inLegacy) {
        for (const b of p.bills) {
          if (b.autoPay) continue;
          for (const occ of occOf(b, plus(day, 1), plus(day, 3))) {
            const key = `${b.id}|${occ}`;
            if (settledBy.has(key) || !r.chance(0.35)) continue;
            const amt = amountOf(b, occ, false);
            const it = addItem({ at: at(occ, 420), entered: null, ahead: true, kind: "bill", amount: amt, bank: -amt, card: 0, moved: 0, result: -amt, saveBase: 0, templateId: b.id, occ });
            settledBy.set(key, it);
            pending.push({ e: { at: at(occ, 420), enteredAt: at(day, 425), body: { type: "tickBill", templateId: b.id, occurrence: occ, amount: amt, method: "manual" } }, item: it });
          }
        }
      }
      // Update balance (the real bank, typed). "later" personas type it before the morning's ticks and answer at the next open.
      const balanceDay = !first && checking && p.balanceEvery > 0 && k % p.balanceEvery === 0;
      const earlyBalance = balanceDay && p.sameDay === "later";
      if (earlyBalance) typeBalance(at(day, 426), false);
      flushUntil(at(day, 445));
      // Yesterday's typos are deleted now (add-then-delete leaves no trace).
      for (const it of items) {
        if (it.typo && !it.deleted && it.entered && it.entered.day < day && it.eventIndex !== undefined) {
          it.deleted = at(day, 446);
          pushNow({ at: it.deleted, enteredAt: it.deleted, body: { type: "delete", eventIndex: it.eventIndex } });
        }
      }
      if (balanceDay) typeBalance(at(day, 450), true);
      // One-off income arriving this morning, entered when it comes.
      if (p.gigs && !first && !inLegacy) {
        const perDay = (p.gigs.perMonth[0] + p.gigs.perMonth[1]) / 2 / 30;
        if (r.chance(perDay)) {
          const amt = r.int(p.gigs.size[0], p.gigs.size[1]);
          const m = at(day, 455);
          const method = methodOf();
          addItem({ at: m, entered: m, kind: "income", amount: amt, bank: amt, card: 0, moved: 0, result: amt, saveBase: amt });
          pushNow({ at: m, enteredAt: m, body: { type: "income", amount: amt, name: "Side gig", method: method === "applePay" ? "manual" : method } });
        }
      }
      // An explicit withdrawal from protected savings (D3).
      if (p.takeoutEvery && !first && checking && k % p.takeoutEvery === 0) {
        const m = at(day, 460);
        const own = ownS(m);
        const total = appSavingsTotal(snap(m), m);
        const amt = Math.floor(Math.max(0, Math.min(own, total)) * r.float(0.2, 0.6));
        if (amt > 0) {
          addItem({ at: m, entered: m, kind: "takeOut", amount: amt, bank: 0, card: 0, moved: -amt, result: 0, saveBase: 0 });
          pushNow({ at: m, enteredAt: m, body: { type: "takeFromSavings", amount: amt } });
          withdrawnSince += amt;
        }
      }
      for (const c of p.goalChanges) if (c.day === day && checking) pushNow({ at: at(day, 465), enteredAt: at(day, 465), body: { type: "setGoal", amount: c.amount } });

      // 08:00: open the app and read every screen.
      const readAt = at(day, mm(480));
      if (!migrated && p.legacy && cmpM(readAt, p.legacy.migratedAt) >= 0) {
        migrated = true;
        // Legacy V and Moved (README §10.3): every legacy month's money in -
        // money out - net moves, netted; the setup balance is a money-in
        // correction of the first legacy month.
        let V = p.opening;
        let moved = 0;
        for (const it of items) {
          if (it.typo || mk(it.at.day) >= p.legacy.rolloverFrom) continue;
          V += it.bank - (it.kind === "cardSpend" ? it.amount : 0) - it.moved;
          moved += it.moved;
        }
        legacyParts.V = V;
        legacyParts.moved = moved;
      }
      let shown: TodayShown | null = null;
      let st: AppSnapshot | null = null;
      let n: Numbers | null = null;
      if (!inLegacy) {
        st = snap(readAt);
        shown = appTodayAmount(st, readAt);
        n = appNumbersAt(st, readAt);
        if (checking) daily(st, shown, n, readAt);
      }
      // Spend exactly the amount shown (or nothing, or sometimes more).
      let toSpend = 0;
      if (inLegacy) toSpend = first ? 0 : legacyDaily;
      else if (shown && shown.kind === "today" && shown.amount > 0 && p.spend !== "zero") toSpend = shown.amount;
      const extra = !inLegacy && p.spend === "over" && r.chance(p.overShare) ? Math.max(1, Math.round(p.overSize * r.float(0.3, 1.5))) : 0;
      let move = 0;
      if (!inLegacy && toSpend > 0 && p.moveShare > 0 && r.chance(p.moveShare)) move = Math.max(1, Math.floor(toSpend * r.float(0.3, 1)));
      const cardDay = !!p.card && !inLegacy && !first && ymdOf(day).d === p.card.payDay;
      let overpay = 0;
      if (cardDay && p.card!.payStyle === "fullPlusExtra" && toSpend - move > 0) overpay = Math.floor((toSpend - move) * r.float(0.2, 0.9));
      const spendNow = toSpend - move - overpay + extra;
      if (move > 0) {
        const m = at(day, mm(481));
        addItem({ at: m, entered: m, kind: "moveIn", amount: move, bank: 0, card: 0, moved: move, result: 0, saveBase: 0 });
        pushNow({ at: m, enteredAt: m, body: { type: "moveToSavings", amount: move } });
      }
      if (spendNow > 0) spendToday(day, spendNow, inLegacy, mm(482));
      if (!inLegacy && checking) {
        info.allowanceTotal += toSpend;
        if (toSpend > 0) info.allowanceDays++;
      }
      if (!inLegacy && p.typoShare && spendNow > 0 && r.chance(p.typoShare)) {
        const m = at(day, mm(489));
        const it = addItem({ at: m, entered: null, typo: true, kind: "spend", amount: spendNow, bank: -spendNow, card: 0, moved: 0, result: -spendNow, saveBase: 0 });
        pending.push({ e: { at: m, enteredAt: m, body: { type: "spend", amount: spendNow, name: "Lunch", category: "Food", method: "manual" } }, item: it });
        flushUntil(m);
      }
      // The graph's prediction for tomorrow, after today's spending.
      if (checking && k % 3 === 0) {
        const after = at(day, mm(495));
        const g = appTriedSpend(snap(after), after);
        prediction = g && g.length > 1 ? { day: g[1].day, amount: g[1].amount, since: s.events.length } : null;
      }
      // 09:00: the card bill (D21 for anything above what is owed).
      if (cardDay) {
        const m = at(day, 540);
        const owed = realCardAt(m);
        const amt = p.card!.payStyle === "half" ? Math.floor(Math.max(owed, 0) / 2) : Math.max(owed, 0) + overpay;
        if (amt > 0) {
          addItem({ at: m, entered: m, kind: "cardPayment", amount: amt, bank: -amt, card: -amt, moved: 0, result: 0, saveBase: 0 });
          pushNow({ at: m, enteredAt: m, body: { type: "cardPayment", amount: amt } });
          if (amt > Math.max(owed, 0) && p.card!.answerExcess === "credit") pushNow({ at: at(day, 541), enteredAt: at(day, 541), body: { type: "cardExcessIs", answer: "credit" } });
        }
      }
      // 10:00: a refund of an earlier purchase, back where it was paid from (D16).
      if (!inLegacy && !first && p.refundsPerMonth > 0 && r.chance(p.refundsPerMonth / 30)) {
        const open = purchases.filter((x) => !x.refunded && dn(day) - dn(x.item.at.day) <= 30 && x.item.at.day < day && x.item.entered);
        if (open.length) {
          const x = r.pick(open);
          x.refunded = true;
          const amt = Math.max(1, Math.round(x.item.amount * r.float(0.3, 1)));
          const m = at(day, 600);
          const toCard = x.card;
          addItem({ at: m, entered: m, kind: toCard ? "refundCard" : "refundBank", amount: amt, bank: toCard ? 0 : amt, card: toCard ? -amt : 0, moved: 0, result: amt, saveBase: 0 });
          pushNow({ at: m, enteredAt: m, body: { type: "refund", amount: amt, to: toCard ? "card" : "bank", name: "Refund", method: r.chance(0.5) ? "manual" : "quickAdd" } });
        }
      }
      // End of day.
      if (checking) dayEnd(day);
      if (checking && day === lastOf(day)) monthEnd(day);
    }
    flushUntil(at(p.end, 1439));
  } catch (err) {
    return finish(`threw: ${(err as Error).stack?.split("\n").slice(0, 3).join(" | ")}`);
  }
  return finish();

  // ---------------------------------------------------------------------
  function appSavingsTotal(st: AppSnapshot, m: Moment) {
    const now = new Date(readTime(m));
    const carried = carryOf(st.transactions, st.recurringTransactions, st.plan.saving, carryStartOf(st.plan, now), monthIndexOf(now), now);
    const f = monthFigures(st.transactions, st.recurringTransactions, st.plan.saving, now, carried);
    return Math.round(Number((f.savingsTotal * unit).toFixed(4)));
  }

  function typeBalance(m: Moment, answer: boolean) {
    flushUntil(m);
    const typed = realBankAt(m);
    // D19: items due today that nothing before settled; truthful answers (did their money move before m?).
    const sameDay: SameDayAnswer[] = [];
    if (answer) {
      for (const { t } of templates) {
        for (const occ of occOf(t, m.day, m.day)) {
          const it = settledBy.get(`${t.id}|${occ}`);
          const inside = !!it && cmpM(it.at, m) <= 0;
          // An entry made ahead for today is asked about as itself (README D19 point 1, `entry-<id>`).
          if (it && it.ahead && it.eventIndex !== undefined && it.entered && cmpM(it.entered, m) <= 0) sameDay.push({ eventIndex: it.eventIndex, inBalance: inside });
          else sameDay.push({ templateId: t.id, occurrence: occ, inBalance: inside });
        }
      }
    }
    pushNow({ at: m, enteredAt: m, body: { type: "updateBalance", typed, ...(sameDay.length ? { sameDay } : {}) } });
    balances.push(m);
    anchors.push({ at: m, typed });
    if (answer) {
      // An item answered Yes is settled by the answer: its tick still to come today is not made.
      for (let i = pending.length - 1; i >= 0; i--) {
        const x = pending[i];
        const b = x.e.body;
        if ((b.type === "tickPay" || b.type === "tickBill") && b.occurrence === m.day && cmpM(x.e.at, m) <= 0 && x.item && x.item.entered === null) {
          x.item.entered = m;
          pending.splice(i, 1);
        }
      }
    }
  }

  function spendToday(day: Day, amount: number, inLegacy: boolean, minute0: number) {
    const parts: { amount: number; card: boolean }[] = [];
    const cardOk = !!p.card && !inLegacy;
    if (cardOk && r.chance(p.card!.share)) {
      const c = r.chance(0.5) ? amount : Math.max(1, Math.floor(amount * r.float(0.2, 0.8)));
      parts.push({ amount: c, card: true });
      if (amount - c > 0) parts.push({ amount: amount - c, card: false });
    } else parts.push({ amount, card: false });
    let minute = minute0;
    for (const part of parts) {
      const method: EntryMethod = inLegacy ? "manual" : methodOf();
      const money = at(day, minute);
      const lateNext = !inLegacy && (p.entry === "late" || p.entry === "mixed") && method !== "applePay" && r.chance(0.15);
      const enteredAt =
        method === "applePay" ? at(day, Math.min(1439, minute + r.int(1, 90))) : method === "partner" ? at(day, Math.min(1439, minute + r.int(0, 30))) : lateNext ? at(plus(day, 1), 441) : money;
      const it = addItem({ at: money, entered: null, kind: part.card ? "cardSpend" : "spend", amount: part.amount, bank: part.card ? 0 : -part.amount, card: part.card ? part.amount : 0, moved: 0, result: -part.amount, saveBase: 0 });
      const body: EventBody = part.card
        ? { type: "cardSpend", amount: part.amount, name: "Groceries", category: "Food", method }
        : { type: "spend", amount: part.amount, name: "Groceries", category: "Food", method };
      pending.push({ e: { at: money, enteredAt, body }, item: it, answerIfBalanceBetween: true });
      purchases.push({ item: it, refunded: false, card: part.card });
      minute += 1;
    }
    flushUntil(at(day, minute));
  }

  /** Every daily check at the morning read. */
  function daily(st: AppSnapshot, shown: TodayShown, n: Numbers, m: Moment) {
    tags(st);
    count("customerDays");
    const ownB = informedBank(m);
    const ownC = informedCard(m);
    const S = ownS(m);
    const proj = projection(m);
    // C3: conservation, own ledger against the app.
    check(n.B === ownB, "C3", "B", m, n.B - ownB, n.B > ownB ? "over" : "under", `app B ${n.B}, own informed bank ${ownB} (real ${realBankAt(m)})`);
    check(n.C === ownC, "C3", "C", m, n.C - ownC, n.C < ownC ? "over" : "under", `app C ${n.C}, own card ${ownC}`);
    check(n.S === S, "C3", "S", m, n.S - S, n.S < S ? "over" : "under", `app S ${n.S}, own S ${S}`);
    // C2: protected savings fall only by an explicit withdrawal (or a change to a finished month's history the own ledger makes too).
    if (!Number.isNaN(lastS)) {
      const ownFall = Math.max(0, lastOwnS - S - withdrawnSince);
      if (ownFall > 0) info.historySFalls++;
      const floor = lastS - withdrawnSince - ownFall;
      check(n.S >= floor, "C2", "noSilentFall", m, n.S - floor, "over", `S fell from ${lastS} to ${n.S}; ${withdrawnSince} taken out; own S ${lastOwnS} -> ${S}`);
    }
    lastS = n.S;
    lastOwnS = S;
    withdrawnSince = 0;
    // C4: A never above the own pure-cash minimum over the README window (no future income early, no obligation hidden).
    check(n.A <= proj.min, "C4", "AwithinOwnWindow", m, n.A - proj.min, "over", `app A ${n.A} > own lowest cash ${proj.min} on ${proj.minDay} (window to ${proj.cap})`);
    if (shown.kind === "today") {
      check(shown.amount <= Math.max(n.A, 0), "C4", "todayWithinA", m, shown.amount - Math.max(n.A, 0), "over", `Today ${shown.amount} > A ${n.A}`);
      check(shown.amount <= Math.max(n.L, 0), "C4", "todayWithinL", m, shown.amount - Math.max(n.L, 0), "over", `Today ${shown.amount} > L ${n.L}`);
      check(shown.amount <= Math.max(proj.min, 0), "C4", "todayWithinOwnCash", m, shown.amount - Math.max(proj.min, 0), "over", `Today ${shown.amount} > own lowest cash ${proj.min}`);
    }
    // C5 / C9: a foreseeable shortfall is shown, from the first day it is foreseeable.
    const foreseen = proj.min < 0;
    const appShort = shown.short || n.A < 0;
    if (foreseen) {
      check(appShort, "C5", "shownWhenForeseeable", m, -proj.min, "over", `own lowest cash ${proj.min} on ${proj.minDay}; app shows ${shown.kind} ${shown.amount}, A ${n.A}`);
      check(!(shown.kind === "today" && shown.amount > 0), "C9", "noPositiveWhileShort", m, shown.amount, "over", `Today ${shown.amount} while own lowest cash is ${proj.min}`);
      check(n.Short >= -proj.min, "C9", "shortAmount", m, -proj.min - n.Short, "over", `app Short ${n.Short} < own shortfall ${-proj.min}`);
      check(n.runOut !== null, "C9", "runOutDate", m, 0, "neither", `no run-out day while short (own first below 0: ${proj.firstNeg})`);
      const key =
        shown.kind === "short" ? (shown.amount < 0 ? "home.short_until" : "home.until_date") : shown.kind === "today" ? (shown.amount < 0 ? "home.today_over" : "how.left_today") : shown.kind === "month" ? (shown.amount < 0 ? "home.over_by" : "home.left_to_spend") : "home.no_income";
      info.shortKeys[key] = (info.shortKeys[key] ?? 0) + 1;
      if (!detectedEpisode && appShort) {
        detectedEpisode = true;
        if (proj.firstNeg) info.leadDays.push(dn(proj.firstNeg) - dn(m.day));
      }
    } else {
      detectedEpisode = false;
      if (appShort) info.falseShortDays++;
    }
    // C6: sustainability (feasible budgets, following the allowance).
    if (feasible && p.spend !== "over") {
      count("C6:days");
      if (shown.kind !== "today" || shown.amount <= 0) {
        info.zeroWhileFeasible++;
        count("C6:zeroDays");
        if (proj.min > goalFor(m.day)) {
          info.zeroWhileFree++;
          check(false, "C6", "zeroWhileMoneyFree", m, proj.min - goalFor(m.day), "under", `no amount shown (${shown.kind} ${shown.amount}) while own lowest cash is ${proj.min} and the goal is ${goalFor(m.day)}`);
        } else count("C6:zeroWhileMoneyFree");
      } else count("C6:zeroWhileMoneyFree");
    }
    // C7: explainability.
    explain(st, shown, n, m, ownB, ownC, S);
    if (prediction && prediction.day === m.day && shown.kind === "today") {
      const between = s.events.slice(prediction.since);
      const neutral = between.every((e) => {
        const b = e.body;
        if (b.type !== "tickPay" && b.type !== "tickBill") return false;
        const t = templates.find((x) => x.t.id === b.templateId)?.t;
        return !!t && b.amount === t.amount && b.occurrence === m.day && e.at.day === m.day && b.method !== "applePay";
      });
      const autoOther = templates.some(({ t, income }) => isAuto(t, income) && occOf(t, m.day, m.day).length && amountOf(t, m.day, income) !== t.amount);
      // The graph assumes every scheduled item of the day happens on its day at its amount: only then is it a prediction to hold it to.
      const asScheduled = templates.every(({ t, income }) =>
        occOf(t, m.day, m.day).every((occ) => {
          const it = settledBy.get(`${t.id}|${occ}`);
          return !!it && known(it, m) && it.amount === t.amount && (isAuto(t, income) || cmpM(it.at, m) <= 0);
        })
      );
      if (neutral && !autoOther && asScheduled) check(prediction.amount === shown.amount, "C7", "graphPredictsTomorrow", m, prediction.amount - shown.amount, prediction.amount > shown.amount ? "over" : "under", `the graph showed ${prediction.amount} for ${m.day}; Today shows ${shown.amount} (events between: ${between.map((e) => e.body.type).join(",") || "none"})`);
    }
    prediction = null;
    const every = opts.modelEvery ?? 7;
    if (opts.models && every > 0 && (dn(m.day) - dn(checkFrom)) % every === 0) compareModels(n, m);
  }

  function explain(st: AppSnapshot, shown: TodayShown, n: Numbers, m: Moment, ownB: number, ownC: number, S: number) {
    const now = new Date(readTime(m));
    // Checks M and H (README §3) on the app's numbers.
    const gapM = n.B + n.Exp - (n.L + n.Due + n.SaveM + n.S + n.C + n.U);
    const gapH = n.B - (n.A + n.DueBeforeP + n.Ahead + n.SaveHeld + n.SaveBehind + Math.max(n.C, 0) + Math.max(n.S, 0) + n.U - n.LB);
    check(gapM === 0, "C7", "checkM", m, gapM, "neither", `B+Exp-(L+Due+SaveM+S+C+U) = ${gapM}`);
    check(gapH === 0, "C7", "checkH", m, gapH, "neither", `B-(A+DueBeforeP+Ahead+SaveHeld+SaveBehind+max(C,0)+max(S,0)+U-LB) = ${gapH}`);
    const most = Math.max(0, Math.min(n.L, n.A));
    check(n.most === most, "C7", "most", m, n.most - most, n.most > most ? "over" : "under", `most ${n.most} != max(0, min(L ${n.L}, A ${n.A}))`);
    // DueBeforeP (bills before payday) against the own schedule.
    // How Today, with the inputs HowTodayScreen gets from useBudgetMonth.
    const carried = carryOf(st.transactions, st.recurringTransactions, st.plan.saving, carryStartOf(st.plan, now), monthIndexOf(now), now);
    const f = monthFigures(st.transactions, st.recurringTransactions, st.plan.saving, now, carried);
    const behind = carryParts(f.month.income, f.month.expenses, carried as any, now).rollover;
    const held = jarHeldNow(st.transactions, f.month.income, f.month.expenses, now, carried as any);
    const how = explainToday(f.today, { income: f.month.income, expenses: f.month.expenses, setAside: f.saving, behind, now, carried: carried as any, owed: f.card, held, overdue: f.month.overdue });
    const c = (x: number) => Math.round(Number((x * unit).toFixed(4)));
    if (how) {
      const sum = how.have.lines.reduce((x, l) => x + c(l.amount), 0);
      check(sum === c(how.have.total), "C7", "howLinesAddUp", m, sum - c(how.have.total), "neither", `lines ${sum} != total ${c(how.have.total)}`);
      const total = c(how.have.total);
      const want = Math.min(n.A, n.L);
      check(total === want, "C7", "howTotalIsMinAL", m, total - want, total > want ? "over" : "under", `How Today total ${total} (${how.have.kind}); A ${n.A}, L ${n.L}`);
      const allowed = new Set(["how.in_bank", "savings.title", "home.card_owed", "home.card_credit", "how.bills_before", "how.bills_later", "how.saving", "how.received", "add_transaction.income_categories.refund", "how.carried", "how.balance", "how.spent", "how.to_come", "how.bills_left", "home.savings_note", "how.bills", "home.card_excess_older", "how.behind"]);
      for (const l of how.have.lines) check(allowed.has(l.key), "C7", "howNoResidualLine", m, c(l.amount), "neither", `unexpected line ${l.key}`);
      const bank = how.have.lines.find((l) => l.key === "how.in_bank");
      if (bank) check(c(bank.amount) === ownB, "C7", "howInBank", m, c(bank.amount) - ownB, c(bank.amount) > ownB ? "over" : "under", `How Today "In your bank" ${c(bank.amount)} != own informed bank ${ownB}`);
      if (how.have.kind === "hand" && bank) {
        const cardLine = how.have.lines.find((l) => l.key === "home.card_owed");
        const shownCard = -(cardLine ? c(cardLine.amount) : 0);
        check(shownCard === Math.max(ownC, 0), "C7", "howCard", m, shownCard - Math.max(ownC, 0), shownCard < Math.max(ownC, 0) ? "over" : "under", `card line ${shownCard}, own card ${ownC}`);
        const sv = how.have.lines.find((l) => l.key === "savings.title");
        const shownS = -(sv ? c(sv.amount) : 0);
        check(shownS === Math.max(S, 0), "C7", "howSavings", m, shownS - Math.max(S, 0), shownS < Math.max(S, 0) ? "over" : "under", `savings line ${shownS}, own S ${S}`);
      }
      const t = how.today;
      const parts = c(t.share) + c(t.fromEarlier) - c(t.spent) - c(t.moved);
      check(parts === c(t.left), "C7", "howTodayAddsUp", m, parts - c(t.left), "neither", `share ${c(t.share)} + earlier ${c(t.fromEarlier)} - spent ${c(t.spent)} - moved ${c(t.moved)} != left ${c(t.left)}`);
      if (shown.kind === "today") check(c(t.left) === shown.amount, "C7", "howTodayIsToday", m, c(t.left) - shown.amount, "neither", `How Today left ${c(t.left)} != Today ${shown.amount}`);
    }
    // The graph: today's point is Today's number; dragging a later day never moves an earlier one (D24).
    if (shown.kind === "today") {
      const g = appTriedSpend(st, m);
      if (g && g.length) check(g[0].amount === shown.amount, "C7", "graphToday", m, g[0].amount - shown.amount, "neither", `graph today ${g[0].amount} != Today ${shown.amount}`);
      if (g && g.length > 3 && r.chance(0.15)) {
        const ahead = r.int(1, Math.min(10, g.length - 1));
        const x = Math.max(1, Math.round(Math.abs(g[ahead].amount) * r.float(0.3, 2)) || unit);
        const tried = appTriedSpend(st, m, { ahead, amount: x });
        if (tried) {
          let movedDays = 0;
          for (let i = 0; i < ahead; i++) if (tried[i].amount !== g[i].amount) movedDays++;
          check(movedDays === 0, "C7", "graphDragD24", m, movedDays, "neither", `dragging day +${ahead} by ${x} moved ${movedDays} earlier day(s): ${g.slice(0, ahead).map((d) => d.amount).join(",")} -> ${tried.slice(0, ahead).map((d) => d.amount).join(",")}`);
        }
      }
    }
  }

  function compareModels(n: Numbers, m: Moment) {
    const models = opts.models;
    if (!models) return;
    let a: Numbers;
    let b: Numbers | null = null;
    try {
      a = models.numbersAt(s, m);
    } catch (err) {
      check(false, "C7", "modelThrew", m, 0, "neither", `model.ts threw: ${(err as Error).message}`);
      return;
    }
    try {
      b = models.numbersAt2(s, m);
    } catch (err) {
      oracle.push({ index: p.index, moment: m, field: "threw", model: null, model2: (err as Error).message, app: null, appAgrees: "neither" });
    }
    count("oracle:moments");
    for (const f of [...FIELDS, "cash" as keyof Numbers]) {
      const va = a[f];
      const vn = n[f];
      if (b) {
        count("oracle:fields");
        const vb = b[f];
        if (!sameValue(va, vb)) oracle.push({ index: p.index, moment: m, field: f, model: va, model2: vb, app: vn, appAgrees: sameValue(vn, va) ? "model" : sameValue(vn, vb) ? "model2" : "neither" });
      }
      const ok = sameValue(vn, va);
      const diff = typeof vn === "number" && typeof va === "number" ? vn - va : 0;
      check(ok, "C7", `appVsModel:${f}`, m, diff, fieldDir(f, vn, va), `app ${JSON.stringify(vn)} model.ts ${JSON.stringify(va)} model2.ts ${b ? JSON.stringify(b[f]) : "threw"}`.slice(0, 600));
    }
  }

  function dayEnd(day: Day) {
    const close = at(day, 1439);
    flushUntil(close);
    // C1 / C4 (own ledger, feasible budgets, following the allowance): the
    // real bank holds the card and protected savings at every day's end, and
    // the bills before the next payday too.
    if (feasible && p.spend !== "over") {
      const realB = realBankAt(close);
      const realC = realCardAt(close);
      const S = ownS(close);
      const room = realB - Math.max(realC, 0) - Math.max(S, 0);
      check(room >= 0, "C1", "dayEndCovered", close, room, "over", `real bank ${realB} < card ${Math.max(realC, 0)} + protected savings ${Math.max(S, 0)}`);
      const before = billsBeforeNextPay(close);
      check(room - before >= 0, "C4", "billsBeforeNextPay", close, room - before, "over", `real bank ${realB} - card ${Math.max(realC, 0)} - savings ${Math.max(S, 0)} < bills before the next payday ${before}`);
      check(realB >= 0, "C1", "neverOverdrawn", close, realB, "over", `real bank ${realB} below 0`);
      // Idle money the evening before a payday (report only).
      const tomorrow = plus(day, 1);
      if (p.spend === "exact" && p.pay.some((x) => occOf(x, tomorrow, tomorrow).length)) info.idleAtPayday.push(room - before);
    }
  }

  function monthEnd(day: Day) {
    const close = at(day, 1439);
    const st = snap(close);
    const n = appNumbersAt(st, close);
    const ownB = informedBank(close);
    const ownC = informedCard(close);
    const S = ownS(close);
    count("monthEnds");
    // C8: no drift at any month end, per currency group (the report groups by digits).
    info.driftByMonth.push(n.B - ownB + (n.C - ownC) + (n.S - S));
    check(n.B === ownB, "C8", "B", close, n.B - ownB, n.B > ownB ? "over" : "under", `month end ${day}: app B ${n.B}, own ${ownB}`);
    check(n.C === ownC, "C8", "C", close, n.C - ownC, n.C < ownC ? "over" : "under", `month end ${day}: app C ${n.C}, own ${ownC}`);
    check(n.S === S, "C8", "S", close, n.S - S, n.S < S ? "over" : "under", `month end ${day}: app S ${n.S}, own ${S}`);
    // C3: over the month, the app's change in B equals the own ledger's movements.
    if (prevClose) check(n.B - prevClose.B === ownB - prevClose.ownB, "C3", "monthDelta", close, n.B - prevClose.B - (ownB - prevClose.ownB), "neither", `ΔB app ${n.B - prevClose.B}, own ${ownB - prevClose.ownB}`);
    prevClose = { B: n.B, ownB };
    // C3: the month turn creates or destroys nothing (00:01, no entry between).
    const next = at(plus(day, 1), 1);
    if (next.day <= p.end && !pending.some((x) => cmpM(x.e.enteredAt, next) <= 0)) {
      const n2 = appNumbersAt(snap(next), next);
      // Automatic items of the new day count from 00:00 (at the template's
      // amount), and so does an entry already made for that day (a dated entry
      // counts for its whole day, README §2.2-2.3).
      let autos = 0;
      for (const { t, income } of templates) if (isAuto(t, income) && occOf(t, next.day, next.day).length && !settledBy.has(`${t.id}|${next.day}`)) autos += income ? t.amount : -t.amount;
      for (const it of items) if (it.at.day === next.day && known(it, next) && !it.typo) autos += it.bank;
      check(n2.B - autos === n.B, "C3", "monthTurnB", next, n2.B - autos - n.B, "neither", `B ${n.B} at the close, ${n2.B} at 00:01 (automatic items ${autos})`);
      check(n2.C === n.C, "C3", "monthTurnC", next, n2.C - n.C, "neither", `C ${n.C} -> ${n2.C}`);
      const S2 = ownS(next);
      check(n2.S === S2, "C3", "monthTurnS", next, n2.S - S2, n2.S < S2 ? "over" : "under", `S after the turn ${n2.S}, own ${S2} (own kept ${S2 - S})`);
      // C2: the saving Savings showed as held at the close ("This month: X of
      // Goal") is what the month keeps as protected savings (README §3 kept(m)).
      const kept = S2 - S;
      const goal = goalFor(day);
      if (goal > 0) check(kept >= n.SaveHeld, "C2", "heldSavingKept", next, kept - n.SaveHeld, kept < n.SaveHeld ? "over" : "neither", `Savings showed ${n.SaveHeld} of ${goal} held at the close of ${day}; the month kept ${kept} (the rest became rollover)`);
      // C9 (goal): an unmeetable goal is shown as behind ("This month: X of Goal" below Goal).
      if (goal > 0 && !feasibility.goal && kept < goal) check(n.SaveHeld < goal, "C9", "goalBehindShown", close, n.SaveHeld - kept, "neither", `kept ${kept} of goal ${goal}, but Savings shows ${n.SaveHeld} of ${goal}`);
      prevS = n2.S;
    }
    if (opts.models) compareModels(n, close);
  }

  function finish(error?: string): CustomerResult {
    void prevS;
    return {
      index: p.index,
      seed: p.seed,
      tz: p.tz,
      months: p.months,
      kind: p.kind,
      feasible,
      cashFeasible: feasibility.cash,
      goalFeasible: feasibility.goal,
      currency: p.currency.code,
      digits: p.currency.digits,
      payStyle: p.payStyle,
      spend: p.spend,
      entry: p.entry,
      sameDay: p.sameDay,
      legacy: !!p.legacy,
      card: !!p.card,
      partner: p.partner,
      days: dayCount,
      events: s.events.length,
      made,
      failed,
      fails,
      oracle: oracle.slice(0, 200),
      oracleCount: oracle.length,
      info,
      ms: Date.now() - t0,
      ...(error ? { error } : {}),
      ...(opts.keepScenario || fails.length || oracle.length || error ? { scenario: s } : {}),
    };
  }
};

// ---------------------------------------------------------------------------
// Aggregation (the report's tables).

const pct = (sorted: number[], q: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))] : 0);

export interface SubSummary {
  key: string;
  made: number;
  failed: number;
  customers: number;
  customersChecked: number;
  over: number;
  under: number;
  neither: number;
  /** Over |error| in minor units of the failing customers' currencies (errors are not converted). */
  maxAbs: number;
  medianAbs: number;
  p95Abs: number;
  /** The same in US dollars (converted with the persona currency's rate), for comparing across currencies. */
  maxUsd: number;
  medianUsd: number;
  p95Usd: number;
  example: Fail | null;
}

const PER_USD: Record<string, number> = Object.fromEntries(CURRENCIES.map((c) => [c.code, c.perUsd * 10 ** c.digits]));

export const summarize = (results: CustomerResult[]) => {
  const subs = new Map<string, SubSummary & { errs: number[]; usd: number[] }>();
  for (const res of results) {
    for (const [key, n] of Object.entries(res.made)) {
      if (!/^C\d:/.test(key)) continue;
      const x = subs.get(key) ?? { key, made: 0, failed: 0, customers: 0, customersChecked: 0, over: 0, under: 0, neither: 0, maxAbs: 0, medianAbs: 0, p95Abs: 0, maxUsd: 0, medianUsd: 0, p95Usd: 0, example: null, errs: [], usd: [] };
      x.made += n;
      x.customersChecked += 1;
      subs.set(key, x);
    }
    for (const [key, f] of Object.entries(res.failed)) {
      const x = subs.get(key)!;
      if (!x) continue;
      x.failed += f.n;
      x.customers += 1;
      x.over += f.over;
      x.under += f.under;
      x.neither += f.neither;
      for (const e of f.errors) {
        x.errs.push(Math.abs(e));
        x.usd.push(Math.abs(e) / (PER_USD[res.currency] ?? 1));
      }
      // The smallest example by customer length, then by error.
      if (!x.example || res.days < (results.find((r) => r.index === x.example!.index)?.days ?? Infinity)) x.example = f.first;
    }
  }
  const out: SubSummary[] = [];
  for (const x of subs.values()) {
    const e = x.errs.sort((a, b) => a - b);
    const u = x.usd.sort((a, b) => a - b);
    const { errs: _e, usd: _u, ...rest } = x;
    out.push({ ...rest, maxAbs: e.length ? e[e.length - 1] : 0, medianAbs: pct(e, 0.5), p95Abs: pct(e, 0.95), maxUsd: u.length ? u[u.length - 1] : 0, medianUsd: pct(u, 0.5), p95Usd: pct(u, 0.95) });
  }
  out.sort((a, b) => a.key.localeCompare(b.key, "en", { numeric: true }));
  return out;
};

/** The whole report: denominators, per check and sub-check, coverage, oracles, and the report-only figures. */
export const reportOf = (results: CustomerResult[]) => {
  const subs = summarize(results);
  const checks = new Map<string, { check: string; made: number; failed: number; over: number; under: number; neither: number; customers: Set<number>; customersChecked: Set<number>; usd: number[]; minor: number[] }>();
  for (const res of results) {
    for (const [key, n] of Object.entries(res.made)) {
      const m = /^(C\d):/.exec(key);
      if (!m) continue;
      const x = checks.get(m[1]) ?? { check: m[1], made: 0, failed: 0, over: 0, under: 0, neither: 0, customers: new Set(), customersChecked: new Set(), usd: [], minor: [] };
      x.made += n;
      x.customersChecked.add(res.index);
      checks.set(m[1], x);
    }
    for (const [key, f] of Object.entries(res.failed)) {
      const x = checks.get(key.split(":")[0])!;
      x.failed += f.n;
      x.over += f.over;
      x.under += f.under;
      x.neither += f.neither;
      x.customers.add(res.index);
      for (const e of f.errors) {
        x.minor.push(Math.abs(e));
        x.usd.push(Math.abs(e) / (PER_USD[res.currency] ?? 1));
      }
    }
  }
  const byCheck = [...checks.values()]
    .sort((a, b) => a.check.localeCompare(b.check))
    .map((x) => {
      const u = x.usd.sort((a, b) => a - b);
      return { check: x.check, made: x.made, failed: x.failed, customers: x.customers.size, customersChecked: x.customersChecked.size, over: x.over, under: x.under, neither: x.neither, maxUsd: u.length ? u[u.length - 1] : 0, medianUsd: pct(u, 0.5), p95Usd: pct(u, 0.95) };
    });
  const tally = (f: (r: CustomerResult) => string) => {
    const out: Record<string, number> = {};
    for (const r of results) out[f(r)] = (out[f(r)] ?? 0) + 1;
    return out;
  };
  const sum = (f: (r: CustomerResult) => number) => results.reduce((x, r) => x + f(r), 0);
  const oracleByField: Record<string, number> = {};
  const oracleExamples: OracleDiff[] = [];
  for (const r of results)
    for (const o of r.oracle) {
      const k = `${o.field}|app=${o.appAgrees}`;
      oracleByField[k] = (oracleByField[k] ?? 0) + 1;
      if (oracleExamples.length < 40) oracleExamples.push(o);
    }
  // C8 drift per currency group (digits): the largest |drift| at any month end.
  const drift: Record<string, { monthEnds: number; nonZero: number; maxAbs: number }> = {};
  for (const r of results) {
    const g = `${r.digits}-decimal`;
    const x = (drift[g] ??= { monthEnds: 0, nonZero: 0, maxAbs: 0 });
    for (const d of r.info.driftByMonth) {
      x.monthEnds++;
      if (d !== 0) x.nonZero++;
      x.maxAbs = Math.max(x.maxAbs, Math.abs(d));
    }
  }
  const lead = results.flatMap((r) => r.info.leadDays).sort((a, b) => a - b);
  const idleShare = results
    .filter((r) => r.info.payAmount > 0)
    .flatMap((r) => r.info.idleAtPayday.map((x) => x / r.info.payAmount))
    .sort((a, b) => a - b);
  const keys: Record<string, number> = {};
  for (const r of results) for (const [k, v] of Object.entries(r.info.shortKeys)) keys[k] = (keys[k] ?? 0) + v;
  const notes: Record<string, number> = {};
  for (const r of results) for (const [k, v] of Object.entries(r.info.noteTags)) notes[k] = (notes[k] ?? 0) + v;
  return {
    customers: results.length,
    errors: results.filter((r) => r.error).map((r) => ({ index: r.index, error: r.error })),
    denominators: {
      customers: results.length,
      customerDays: sum((r) => r.made.customerDays ?? 0),
      simulatedDays: sum((r) => r.days),
      events: sum((r) => r.events),
      monthEnds: sum((r) => r.made.monthEnds ?? 0),
      modelMoments: sum((r) => r.made["oracle:moments"] ?? 0),
      oracleFieldComparisons: sum((r) => r.made["oracle:fields"] ?? 0),
    },
    coverage: {
      months: tally((r) => String(r.months)),
      tz: tally((r) => r.tz),
      digits: tally((r) => `${r.digits}-decimal`),
      currency: tally((r) => r.currency),
      payStyle: tally((r) => r.payStyle),
      kind: tally((r) => r.kind),
      feasibleTruth: tally((r) => (r.feasible ? "feasible" : r.cashFeasible ? "goal-infeasible" : "cash-infeasible")),
      spend: tally((r) => r.spend),
      entry: tally((r) => r.entry),
      sameDay: tally((r) => r.sameDay),
      legacy: tally((r) => (r.legacy ? "legacy (migrated)" : "new")),
      card: tally((r) => (r.card ? "card" : "no card")),
      partner: tally((r) => (r.partner ? "shared budget" : "alone")),
    },
    byCheck,
    subs,
    oracle: { disagreements: sum((r) => r.oracleCount), customers: results.filter((r) => r.oracleCount > 0).length, byField: oracleByField, examples: oracleExamples },
    drift,
    leadDays: { episodes: lead.length, min: lead[0] ?? null, median: pct(lead, 0.5), p95: pct(lead, 0.95), max: lead[lead.length - 1] ?? null },
    idleAtPaydayShareOfPay: { n: idleShare.length, median: pct(idleShare, 0.5), p95: pct(idleShare, 0.95), max: idleShare[idleShare.length - 1] ?? null },
    zeroAllowance: { feasibleCustomerDays: sum((r) => r.made["C6:days"] ?? 0), zeroDays: sum((r) => r.info.zeroWhileFeasible), zeroWhileMoneyFree: sum((r) => r.info.zeroWhileFree) },
    shortKeys: keys,
    falseShortDays: sum((r) => r.info.falseShortDays),
    historySFalls: sum((r) => r.info.historySFalls),
    allowance: { days: sum((r) => r.info.allowanceDays), total: "per currency, not summed" },
    adapterNotes: notes,
  };
};
