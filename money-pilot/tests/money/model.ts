// The INDEPENDENT reference model (the oracle) of the money rules.
//
// Written only from docs/money-rules/README.md (rules v3, approved
// 2026-12-16, with the "Rulings from the first framework run", its "Second
// round of rulings", U and LB; extended 2026-12-17 by the user's decisions
// D19-D23 of README §8.4, §10 (rules version 2, the migration) and §11) and
// tests/money/types.ts. It never imports app code and never reads the app's
// tests. Every amount is an integer in minor units (inputs are validated);
// every day is a "YYYY-MM-DD" string handled by the day-number calendar below
// (Date.UTC on whole days only, so the machine's time zone never matters).
//
// Where the rules leave a choice open, the most cautious reading is taken
// (never overstate money that can be spent) and marked "AMBIGUITY:".
// numbersFrom never forces a balance check: A is min cash(t), DueBeforeP and
// Ahead are worked out on their own, and checkM / checkH compare the terms.

import type {
  BillTemplate,
  Day,
  EntryMethod,
  Event,
  EventBody,
  Moment,
  Numbers,
  PayTemplate,
  Rhythm,
  Scenario,
} from "./types.ts";

// ---------------------------------------------------------------------------
// Calendar (whole days only)
// ---------------------------------------------------------------------------

const MS_PER_DAY = 86_400_000;
const pad2 = (n: number) => String(n).padStart(2, "0");
const pad4 = (n: number) => String(n).padStart(4, "0");

/** Days since 1970-01-01 for a "YYYY-MM-DD" day. */
export function dayNum(d: Day): number {
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7));
  const dd = Number(d.slice(8, 10));
  return Math.round(Date.UTC(y, m - 1, dd) / MS_PER_DAY);
}

/** The "YYYY-MM-DD" day for a day number. */
export function dayOf(n: number): Day {
  const dt = new Date(n * MS_PER_DAY);
  return `${pad4(dt.getUTCFullYear())}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export const addDays = (d: Day, k: number): Day => dayOf(dayNum(d) + k);

/** Every day from a to b, both included, in order (month by month, no Date objects). */
export function daysFromTo(a: Day, b: Day): Day[] {
  const out: Day[] = [];
  let y = Number(a.slice(0, 4));
  let m = Number(a.slice(5, 7));
  let d = Number(a.slice(8, 10));
  for (;;) {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const ym = `${pad4(y)}-${pad2(m)}-`;
    for (; d <= last; d++) {
      const day = ym + pad2(d);
      if (day > b) return out;
      out.push(day);
    }
    d = 1;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
}
export const daysBetween = (a: Day, b: Day): number => dayNum(b) - dayNum(a);

/** Number of days in month m (1..12) of year y. */
export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export type Month = string; // "YYYY-MM"
export const monthOf = (d: Day): Month => d.slice(0, 7);
export const firstDay = (m: Month): Day => `${m}-01`;
export function lastDay(m: Month): Day {
  return `${m}-${pad2(daysInMonth(Number(m.slice(0, 4)), Number(m.slice(5, 7))))}`;
}
export function nextMonth(m: Month): Month {
  let y = Number(m.slice(0, 4));
  let mo = Number(m.slice(5, 7)) + 1;
  if (mo > 12) {
    mo = 1;
    y += 1;
  }
  return `${pad4(y)}-${pad2(mo)}`;
}
export function prevMonth(m: Month): Month {
  let y = Number(m.slice(0, 4));
  let mo = Number(m.slice(5, 7)) - 1;
  if (mo < 1) {
    mo = 12;
    y -= 1;
  }
  return `${pad4(y)}-${pad2(mo)}`;
}
const maxDay = (a: Day, b: Day): Day => (a > b ? a : b);
const minDayOf = (a: Day, b: Day): Day => (a < b ? a : b);
const maxMonth = (a: Month, b: Month): Month => (a > b ? a : b);

/** Compare two moments: negative, 0 or positive. */
export function cmpMoment(a: Moment, b: Moment): number {
  if (a.day !== b.day) return a.day < b.day ? -1 : 1;
  return a.minute - b.minute;
}

/** Is month m one of a monthly rhythm's months (README D23 point 5: quarterly, yearly)? */
function inCycle(r: { interval?: number; anchorMonth?: number }, m: Month): boolean {
  const k = r.interval ?? 1;
  if (k === 1) return true;
  const mo = Number(m.slice(5, 7));
  return (((mo - (r.anchorMonth ?? 1)) % k) + k) % k === 0;
}

/** Day d moved k calendar months on: the same day number, or that month's last day when it is shorter (README §4.2, "P ⊕ 1 month"). */
export function plusMonths(d: Day, k: number): Day {
  let m = monthOf(d);
  for (let i = 0; i < k; i++) m = nextMonth(m);
  return clampedDay(m, Number(d.slice(8, 10)));
}

/** The day `day` of month m, clamped to the month's last day (README §2.2). */
function clampedDay(m: Month, day: number): Day {
  const last = daysInMonth(Number(m.slice(0, 4)), Number(m.slice(5, 7)));
  return `${m}-${pad2(Math.min(Math.max(day, 1), last))}`;
}

// ---------------------------------------------------------------------------
// occurrences
// ---------------------------------------------------------------------------

/**
 * Every occurrence day of a repeating template in [fromDay, toDay], never
 * before template.from (README §2.2):
 *  - monthly: the day, clamped to the month's last day;
 *  - twiceMonthly: two dates a month, each clamped; if both land on the same
 *    day the earlier one moves to the day before (MR-47);
 *  - weekly / biweekly: whole days from `start` (start, start+7/14, ...).
 */
export function occurrences(
  template: { rhythm: Rhythm; from: Day },
  fromDay: Day,
  toDay: Day,
): Day[] {
  const lo = maxDay(fromDay, template.from);
  const hi = toDay;
  if (lo > hi) return [];
  const out: Day[] = [];
  const r = template.rhythm;
  if (r.kind === "monthly" || r.kind === "twiceMonthly") {
    // Start one month early: a twice-monthly earlier date can move back
    // into the previous month (days [1, 1]).
    let m = prevMonth(monthOf(lo));
    const endM = monthOf(hi);
    while (m <= endM) {
      const days: Day[] = [];
      if (r.kind === "monthly") {
        // README D23 point 5: quarterly and yearly templates step by their
        // own interval (types.ts: due in the months with (month − anchorMonth)
        // mod interval = 0). Absent or 1 = every month.
        if (inCycle(r, m)) days.push(clampedDay(m, r.day));
      } else {
        const [a, b] = [...r.days].sort((x, y) => x - y);
        let da = clampedDay(m, a);
        const db = clampedDay(m, b);
        if (da === db) da = addDays(da, -1);
        days.push(da, db);
      }
      for (const d of days) if (d >= lo && d <= hi) out.push(d);
      m = nextMonth(m);
    }
  } else {
    const step = r.kind === "weekly" ? 7 : 14;
    // AMBIGUITY: `start` is the first occurrence; no occurrences are
    // projected backwards before it.
    const s0 = dayNum(r.start);
    const loN = dayNum(lo);
    let k = Math.max(0, Math.ceil((loN - s0) / step));
    for (let n = s0 + k * step; n <= dayNum(hi); n = s0 + ++k * step) out.push(dayOf(n));
  }
  return [...new Set(out)].sort();
}

// ---------------------------------------------------------------------------
// Integer helpers
// ---------------------------------------------------------------------------

/** num / den rounded half away from zero (den > 0), exact via BigInt. */
export function roundDiv(num: bigint, den: bigint): number {
  if (den <= 0n) throw new Error("roundDiv: den must be > 0");
  const neg = num < 0n;
  const a = neg ? -num : num;
  const q = (2n * a + den) / (2n * den);
  return Number(neg ? -q : q);
}
const pos = (x: number) => Math.max(x, 0);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------------------
// Input validation (README §2.1: every amount is an integer of minor units)
// ---------------------------------------------------------------------------

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);

/** Throws when an amount is not a whole number of minor units, or an edit can't be read. */
export function validateScenario(s: Scenario): void {
  const need = (v: unknown, what: string) => {
    if (!isInt(v)) throw new Error(`model: ${what} must be an integer of minor units, got ${String(v)}`);
  };
  need(s.openingBalance, "openingBalance");
  need(s.goal, "goal");
  for (const t of s.pay) need(t.amount, `pay template ${t.id} amount`);
  for (const t of s.bills) need(t.amount, `bill template ${t.id} amount`);
  // README D23 point 5 (types.ts contract R2): a quarterly or yearly item
  // names the month it falls in.
  for (const t of [...s.pay, ...s.bills]) {
    const r = t.rhythm;
    if (r.kind !== "monthly" || (r.interval ?? 1) === 1) continue;
    if (![3, 12].includes(r.interval!)) throw new Error(`model: template ${t.id} interval must be 1, 3 or 12`);
    if (!isInt(r.anchorMonth) || r.anchorMonth < 1 || r.anchorMonth > 12) throw new Error(`model: template ${t.id} anchorMonth must be 1..12`);
  }
  // README D22: an edit changes an earlier entry's amount in place.
  s.events.forEach((e, i) => {
    if (e.body.type !== "edit") return;
    const target = s.events[e.body.eventIndex] as Event | undefined;
    if (!target || e.body.eventIndex >= i || !("amount" in target.body)) throw new Error(`model: event ${i} edit must name an earlier entry with an amount`);
  });
  if (s.rolloverFrom !== undefined && !/^\d{4}-\d{2}$/.test(s.rolloverFrom)) {
    throw new Error(`model: rolloverFrom must be "YYYY-MM", got ${s.rolloverFrom}`);
  }
  s.events.forEach((e, i) => {
    const b = e.body as Record<string, unknown> & { type: string };
    for (const k of ["amount", "typed", "owed"]) {
      if (k in b && b[k] !== undefined) need(b[k], `event ${i} (${b.type}) ${k}`);
    }
    if (b.type === "editTemplate") {
      if (!/^\d{4}-\d{2}$/.test(String(b.fromMonth))) throw new Error(`model: event ${i} editTemplate fromMonth must be "YYYY-MM"`);
      if (b.day !== undefined) {
        if (!isInt(b.day) || (b.day as number) < 1 || (b.day as number) > 31) throw new Error(`model: event ${i} editTemplate day must be 1..31`);
        const t = [...s.pay, ...s.bills].find((x) => x.id === b.templateId);
        // AMBIGUITY: a new "day" is only defined for monthly items.
        if (t && t.rhythm.kind !== "monthly") throw new Error(`model: event ${i} editTemplate day on a ${t.rhythm.kind} template`);
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Ledger state
// ---------------------------------------------------------------------------

/** Card tracking began on this day (README §3, C). */
export const CARD_TRACKING_START: Day = "2026-12-01";

export type MoveKind =
  | "spend" // cash / debit spending (and card purchases before card tracking began)
  | "cardSpend" // card purchase (no bank effect)
  | "income" // one-off income, received
  | "refundBank"
  | "refundCard"
  | "payTick" // pay occurrence ticked as received
  | "billTick" // bill occurrence ticked as paid, or a payment of the rest
  | "directDeposit" // pay counted on its day without a tick
  | "autoPay" // bill paid on its day without a tick
  | "cardPayment"
  | "move" // into savings (no bank effect)
  | "takeout"; // out of savings (no bank effect)

/** One effective movement of money (dated today or earlier). */
export interface Movement {
  /** Round 3 Q-B (r3-36): when the app made the entry this money belongs to (the income entered ahead), for D7's order. */
  made?: Moment;
  id: string;
  kind: MoveKind;
  amount: number; // > 0
  bank: number; // signed effect on B
  money: Moment; // when the money moved
  created: Moment; // when the entry existed in the app
  eventIndex: number | null; // null for automatic items
  /** events whose D7 answer (wasInBalance) applies to this movement */
  answerIdx?: number[];
  auto: boolean;
  month: Month; // accounting month
  templateId?: string;
  occurrence?: Day;
  /**
   * README D19: the movement of an item due on a balance's own day that the
   * balance asked about (its governing balance g: the newest balance that
   * day that asked, D19 point 3). `inside` says whether it is inside X_g;
   * an item inside g is inside every later balance too (A.7.7).
   */
  d19?: { g: Balance; inside: boolean };
}

export interface Balance {
  typed: number;
  at: Moment;
  entered: Moment;
  eventIndex: number; // -1 for the opening balance
  /** position in the sorted list of balances */
  order: number;
  /**
   * README §10.2 M3 / §11: saved by the released app (entered before
   * migratedAt). Its readings: (a) entries created after it and before the
   * migration, unanswered, are not inside it; (b) items due on its day with
   * no answer: a direct deposit or an autopay inside, anything else not.
   */
  v1: boolean;
  /** README D19 answers given with this balance (§11 sameDayIn): "t:<templateId>|<day>" or "e:<eventIndex>" */
  answers: Map<string, boolean>;
}

export interface PayOcc {
  templateId: string;
  day: Day;
  expected: number;
  directDeposit: boolean;
  /**
   * received: ticked or direct deposit; open: not yet (expected, late or due
   * today); inQuestion: due on a balance's own day and not answered (README
   * D19 point 4: neither received nor expected; in SaveM; its share held).
   */
  status: "received" | "open" | "skipped" | "dropped" | "inQuestion";
  received: number;
  money?: Moment;
}

export interface BillOcc {
  templateId: string;
  day: Day;
  expected: number;
  autoPay: boolean;
  amountVaries: boolean;
  status: "paid" | "unpaid" | "skipped";
  paid: number;
  /** what is still owed for this occurrence (expected if unpaid, the rest after a partial payment) */
  remaining: number;
  money?: Moment;
  /**
   * Round 4 (the user's ruling on Q4, 2026-12-24; r4-7): an amount-varies
   * bill whose real amount is known (paid, or a payment entered ahead):
   * that amount, in place of the scheduled one in Due and in the saving cap.
   */
  real?: number;
}

export interface MonthResult {
  month: Month;
  counted: boolean;
  legacy: boolean;
  income: number;
  spending: number; // cash/debit spending net of all refunds
  billsPaid: number;
  cardPurchases: number;
  olderCardPaid: number;
  cardSetAdjust: number;
  corrections: number;
  movesNet: number; // moves in − take-outs
  saveM: number;
  result: number;
  kept: number;
  /** held as U (D14): the positive result of an unconfirmed automatic-only month */
  held: number;
  /** R, S and U right after this month ended */
  R: number;
  S: number;
  U: number;
}

export interface CardState {
  C: number;
  /** per accounting month: excess card payments booked as older balance (answered or not yet) */
  olderPaid: Map<Month, number>;
  /** per month: change of C from a cardSet (the card app's own figure) */
  setAdjust: Map<Month, number>;
  excess: { eventIndex: number; excess: number; answer: "olderBalance" | "credit" | "split" | null }[];
}

export interface LedgerState {
  scenario: Scenario;
  until: Moment;
  today: Day;
  month: Month;
  startMonth: Month;
  rolloverFrom: Month;
  /** live events (visible, not deleted), with their index in scenario.events */
  live: { index: number; event: Event }[];
  balances: Balance[];
  movements: Movement[];
  pays: PayOcc[];
  bills: BillOcc[];
  /** spending (bank or card) entered for a later day: in Due and in cash(t) */
  laterSpending: { day: Day; amount: number; eventIndex: number }[];
  /** one-off income entered ahead of its date and not confirmed yet: expected */
  expectedIncome: { day: Day; amount: number; eventIndex: number }[];
  /** one-off income entered ahead, dated in an ended month, never confirmed: dropped (ruling) */
  droppedIncome: { day: Day; amount: number; eventIndex: number }[];
  /** one-off income entered ahead for a balance's own day, not answered and not confirmed: in question (README D19 point 4) */
  questionIncome: { day: Day; amount: number; eventIndex: number }[];
  /** README D20: when version 2 first opened a legacy budget (null for a budget made by version 2) */
  migratedAt: Moment | null;
  /** events the rules refuse (left out of every number), with why */
  flags: Flag[];
  card: CardState;
  counted: (m: Month) => boolean;
  goalOf: (m: Month) => number;
  /** B as known now, restricted to days ≤ d (anchored at the last balance ≤ d) */
  bankAt: (d: Day) => number;
  B: number;
  corrections: Map<Month, number>;
  finished: MonthResult[];
  /** R and protected savings S now (S includes this month's moves and take-outs) */
  R: number;
  S: number;
  /** unconfirmed money from automatic-only months (D14) */
  U: number;
  /** legacy savings at the update (§10), before the update month's changes (information only) */
  legacyS: number;
  /** the update-month legacy bridge: retired by README D20 point 4, always 0 */
  LB: number;
}

/** An event the rules refuse: it is ignored and recorded here. */
export interface Flag {
  /**
   * ruling: a take-out larger than the Savings total (max(S, 0) + SaveHeld) is
   * refused; the user's decision of 2026-12-27: so is the delete of a move in
   * that would leave the jar below zero (S + SaveNow < 0 with it deleted);
   * for that flag `total` is the jar it would leave
   */
  kind: "takeoutRefused" | "moveDeleteRefused";
  eventIndex: number;
  amount: number;
  /** the Savings total just before it */
  total: number;
}

/** Internal options of replay (used for the D18 and take-out look-backs). */
export interface ReplayOptions {
  /** event indexes to leave out */
  ignore?: ReadonlySet<number>;
  /**
   * Take-outs already decided by an outer replay: these indexes are left out
   * (refused, or not yet checked) and the take-out check is not run again.
   */
  takeoutsDecided?: ReadonlySet<number>;
  /** Internal: leave out the §10.2 M3 (c) look-back below (used by that look-back itself). */
  noV1Anchor?: boolean;
}

/** README §3 ruling (D9): the Savings total = max(S, 0) + SaveHeld; only that can be taken out. */
export const savingsTotal = (n: Pick<Numbers, "S" | "SaveHeld">): number => Math.max(n.S, 0) + n.SaveHeld;

type Live = { index: number; event: Event };
type Body<T extends EventBody["type"]> = Extract<EventBody, { type: T }>;

/** Events that are answers, edits or settings, not entries of money (D14 "entry the user made"). */
const META = new Set<EventBody["type"]>([
  "delete", "wasInBalance", "cardExcessIs", "tickConflictIs", "reimport", "editTemplate", "setGoal", "edit",
  "expectedIncome", "answerDuplicate", "changeSameDay",
]);

// ---------------------------------------------------------------------------
// replay
// ---------------------------------------------------------------------------

/**
 * The ledger after every event entered at or before `until`. An event
 * entered later does not exist yet; an event entered in time but dated after
 * `until`'s day is a later-dated entry.
 */
/**
 * README D10 "owed first" (r3-38 / r3-39; the app's billLinkOf with
 * settledMatchOf and findBillMatches): a payment typed with an item's name
 * (Quick add, a receipt, Apple Pay, or by hand when Plan's circle could not
 * take it) for an occurrence already settled when it is entered, while one
 * open occurrence of that item fits its amount and is due by the payment's
 * day, pays that open occurrence ("a late one settles the oldest open
 * occurrence"): money owed, never a possible duplicate. With several that
 * fit the app asks, and none is the one named; those are left as they are.
 * The scenario's event is read as the app saved it: its occurrence renamed.
 */
const owedFirstMemo = new WeakMap<Scenario, Scenario>();
function owedFirst(s: Scenario): Scenario {
  const hit = owedFirstMemo.get(s);
  if (hit) return hit;
  const ev = s.events;
  const order = ev.map((_, i) => i).sort((a, b) => cmpMoment(ev[a].enteredAt, ev[b].enteredAt) || a - b);
  const pos = new Map(order.map((i, k) => [i, k] as const));
  const before = (j: number, i: number) => (pos.get(j) ?? 0) < (pos.get(i) ?? 0);
  const deletedBefore = (j: number, i: number) => ev.some((x, k) => x.body.type === "delete" && x.body.eventIndex === j && before(k, i));
  const edited = new Set(ev.flatMap((x) => (x.body.type === "editTemplate" ? [x.body.templateId] : [])));
  const occOf = new Map<number, string>(); // renamed occurrences, by event index
  const occ = (j: number) => occOf.get(j) ?? (ev[j].body as { occurrence?: Day }).occurrence;
  let out: Scenario | null = null;
  for (const i of order) {
    const b = ev[i].body;
    if (b.type !== "tickBill" && b.type !== "tickPay") continue;
    const isPay = b.type === "tickPay";
    const tpl = (isPay ? s.pay : s.bills).find((t) => t.id === b.templateId);
    if (!tpl || edited.has(tpl.id) || (isPay ? (tpl as { directDeposit?: boolean }).directDeposit : (tpl as { autoPay?: boolean }).autoPay)) continue;
    const varies = !isPay && !!(tpl as { amountVaries?: boolean }).amountVaries;
    const acts = (o: Day) =>
      order.filter((j) => {
        const x = ev[j].body as { type: string; templateId?: string };
        return j !== i && before(j, i) && !deletedBefore(j, i) && x.templateId === tpl.id && occ(j) === o && ["tickBill", "tickPay", "payRest", "skip"].includes(x.type);
      });
    const settled = (o: Day) => {
      const a = acts(o);
      if (a.some((j) => ev[j].body.type === "skip")) return true;
      if (isPay) return a.length > 0;
      const paid = a.reduce((t, j) => t + ((ev[j].body as { amount?: number }).amount ?? 0), 0);
      return paid >= tpl.amount || (varies && paid > 0);
    };
    // Typed with the item's name, as duplicateTicks reads it: Quick add, a
    // receipt, Apple Pay, or by hand by the person who already paid it (the
    // other person's circle on a ticked item enters nothing; Plan's circle
    // names its own row). Only those go through D10.
    const person = (j: number) => ((ev[j].body as { method?: EntryMethod }).method === "partner" ? "partner" : "self");
    const partnerCircle = b.method === "partner" && b.amount === tpl.amount && ev[i].at.day <= ev[i].enteredAt.day;
    const typed = b.method === "quickAdd" || b.method === "receipt" || b.method === "applePay" ||
      ((b.method === "manual" || (b.method === "partner" && !partnerCircle)) && acts(b.occurrence).some((j) => ev[j].body.type !== "skip" && person(j) === person(i)));
    if (!typed || !settled(b.occurrence)) continue;
    const day = ev[i].at.day;
    // The user's decision of 2026-12-23 (r3-40): pay typed again the day it was
    // ticked is a possible duplicate, never money owed for another occurrence.
    const madeDayOf = (j: number) => {
      const m = (ev[j].body as { method?: EntryMethod }).method;
      return (m === "applePay" ? ev[j].at : m === "partner" ? (cmpMoment(ev[j].at, ev[j].enteredAt) <= 0 ? ev[j].at : ev[j].enteredAt) : ev[j].enteredAt).day;
    };
    if (isPay && acts(b.occurrence).some((j) => ev[j].body.type !== "skip" && madeDayOf(j) === madeDayOf(i))) continue;
    const fits = (amount: number) => (varies ? Math.abs(amount - tpl.amount) <= tpl.amount * 0.25 : amount === tpl.amount);
    const m0 = monthOf(day);
    const open = occurrences(tpl, firstDay(prevMonth(m0)), lastDay(nextMonth(m0))).filter((d) => {
      if (d === b.occurrence || d < s.start.day || settled(d)) return false;
      if ((monthOf(d) > m0 || isPay) && day < addDays(d, -7)) return false;
      return true;
    });
    const full = open.filter(() => fits(b.amount));
    if (full.length === 1 && full[0] <= day) occOf.set(i, full[0]);
  }
  if (occOf.size > 0) out = { ...s, events: ev.map((x, i) => (occOf.has(i) ? { ...x, body: { ...x.body, occurrence: occOf.get(i)! } as typeof x.body } : x)) };
  const res = out ?? s;
  owedFirstMemo.set(s, res);
  return res;
}

/**
 * The delete of a move into savings (event `del`) judged at its moment: the
 * jar it would leave, S + SaveNow read with the delete applied (a "set
 * savings" after the move keeps its typed total, D18 with D22). Refused
 * (returned) when that is below zero. Cached per scenario and set of
 * left-out events; while judged, the delete reads as applied.
 */
const moveDeleteCache = new WeakMap<Scenario, Map<string, { amount: number; total: number } | null>>();
const moveDeleteBusy = new Set<string>();
function moveDeleteRefusal(s0: Scenario, del: number, at: Moment, ignore?: ReadonlySet<number>): { amount: number; total: number } | null {
  const left = [...(ignore ?? [])].sort((a, b) => a - b);
  const key = `${del}|${left.join(",")}`;
  let cache = moveDeleteCache.get(s0);
  if (!cache) moveDeleteCache.set(s0, (cache = new Map()));
  if (cache.has(key)) return cache.get(key)!;
  const busy = key;
  if (moveDeleteBusy.has(busy)) return null;
  moveDeleteBusy.add(busy);
  try {
    const delBody = s0.events[del].body as Body<"delete">;
    const target = delBody.eventIndex;
    let amount = (s0.events[target].body as Body<"moveToSavings">).amount;
    let editedAt: Moment | null = null;
    s0.events.forEach((e, k) => {
      if (e.body.type !== "edit" || e.body.eventIndex !== target || ignore?.has(k)) return;
      if (cmpMoment(e.enteredAt, at) > 0) return;
      if (editedAt === null || cmpMoment(e.enteredAt, editedAt) >= 0) {
        editedAt = e.enteredAt;
        amount = e.body.amount;
      }
    });
    const n = numbersFrom(replay(s0, at, { ignore }));
    const jar = n.S + n.SaveNow;
    const result = jar < 0 ? { amount, total: jar } : null;
    cache.set(key, result);
    return result;
  } finally {
    moveDeleteBusy.delete(busy);
  }
}

export function replay(s0: Scenario, until: Moment, opts: ReplayOptions = {}): LedgerState {
  validateScenario(s0);
  const s = owedFirst(s0);
  const today = until.day;
  const M = monthOf(today);
  const startDay = s.start.day;
  const startMonth = monthOf(startDay);
  const rolloverFrom = rolloverFromOf(s);
  const acctMonth = (d: Day): Month => maxMonth(monthOf(d), startMonth);
  // README §11 framework shapes: migratedAt absent with a rolloverFrom means
  // the first minute of that month; a budget made by version 2 has none.
  const migratedAt: Moment | null =
    rolloverFrom > startMonth ? s.migratedAt ?? { day: firstDay(rolloverFrom), minute: 0 } : null;
  // README §10.3 (D20): the first-day-of-use ruling does not apply to legacy
  // months, so in a legacy first month the occurrences before the setup day
  // are not history (the opening balance absorbs the automatic ones, D22).
  const useFrom: Day = startMonth < rolloverFrom ? firstDay(startMonth) : startDay;

  // --- visible, live events -------------------------------------------
  const visible = s.events
    .map((event, index) => ({ index, event }))
    .filter((x) => cmpMoment(x.event.enteredAt, until) <= 0 && !opts.ignore?.has(x.index) && !opts.takeoutsDecided?.has(x.index));
  const deleted = new Set<number>();
  for (const x of visible) if (x.event.body.type === "delete") deleted.add(x.event.body.eventIndex);
  // README §8.5 round 3 (P-7): a typed purchase answered "the same as the Apple
  // Pay purchase" counts nothing from then on: read as its delete (D22).
  for (const x of visible) {
    const b = x.event.body;
    if (b.type !== "answerDuplicate" || b.answer !== "same") continue;
    const target = s.events[b.eventIndex]?.body.type;
    if (target === "spend" || target === "cardSpend") deleted.add(b.eventIndex);
  }
  // The user's decision of 2026-12-27: deleting a move into savings is
  // refused when it would leave the jar below zero (S + SaveNow < 0 read
  // with the delete, at its moment), as a take-out larger than the total
  // is refused. The move stays.
  const deleteFlags: Flag[] = [];
  for (const x of visible) {
    const b = x.event.body;
    if (b.type !== "delete" || !deleted.has(b.eventIndex)) continue;
    const target = s.events[b.eventIndex];
    if (!target || target.body.type !== "moveToSavings") continue;
    const refusal = moveDeleteRefusal(s0, x.index, x.event.enteredAt, opts.ignore);
    if (refusal) {
      deleted.delete(b.eventIndex);
      deleteFlags.push({ kind: "moveDeleteRefused", eventIndex: x.index, amount: refusal.amount, total: refusal.total });
    }
  }
  let live = visible.filter((x) => !deleted.has(x.index) && x.event.body.type !== "delete");
  // README D22: an edit gives an earlier entry a new amount from the edit on;
  // its date, method and creation time stay (so an entry inside a balance
  // stays inside it, and the correction moves by the opposite amount). The
  // latest edit made wins.
  const editedTo = new Map<number, number>();
  for (const x of [...live].sort((a, b) => cmpMoment(a.event.enteredAt, b.event.enteredAt) || a.index - b.index)) {
    if (x.event.body.type === "edit") editedTo.set(x.event.body.eventIndex, x.event.body.amount);
  }
  live = live.map((x) =>
    editedTo.has(x.index) && "amount" in x.event.body
      ? { index: x.index, event: { ...x.event, body: { ...x.event.body, amount: editedTo.get(x.index)! } as EventBody } }
      : x,
  );

  // --- take-outs above the Savings total are refused (ruling) -------------
  // Each take-out is checked when it is made (the later of its date and its
  // entry, as known at `until`), against the Savings total max(S, 0) +
  // SaveHeld with every earlier accepted take-out in, and itself and the
  // take-outs checked after it left out. A refused one is ignored and flagged.
  const flags: Flag[] = [...deleteFlags];
  let decided: ReadonlySet<number>;
  if (opts.takeoutsDecided) {
    decided = opts.takeoutsDecided;
  } else {
    const refused = new Set<number>();
    const checkAt = (x: Live): Moment => {
      const m = cmpMoment(x.event.at, x.event.enteredAt) > 0 ? x.event.at : x.event.enteredAt;
      return cmpMoment(m, until) > 0 ? until : m;
    };
    const outs = live
      .filter((x) => x.event.body.type === "takeFromSavings" && x.event.at.day <= today)
      .map((x) => ({ x, when: checkAt(x) }))
      .sort((a, b) => cmpMoment(a.when, b.when) || a.x.index - b.x.index);
    for (const [i, o] of outs.entries()) {
      const leaveOut = new Set<number>([...refused, ...outs.slice(i).map((y) => y.x.index)]);
      const total = savingsTotal(numbersFrom(replay(s, o.when, { ignore: opts.ignore, takeoutsDecided: leaveOut })));
      const amount = (o.x.event.body as Body<"takeFromSavings">).amount;
      if (amount > total) {
        refused.add(o.x.index);
        flags.push({ kind: "takeoutRefused", eventIndex: o.x.index, amount, total });
      }
    }
    live = live.filter((x) => !refused.has(x.index));
    decided = refused;
  }
  const laterFirst = (a: Live, b: Live) => cmpMoment(a.event.enteredAt, b.event.enteredAt) || a.index - b.index;
  const byEntered = [...live].sort(laterFirst);

  // D7 answers, in the order they were given: the latest answer wins.
  const answers: { index: number; answer: boolean }[] = [];
  for (const x of byEntered) {
    if (x.event.body.type === "wasInBalance") answers.push({ index: x.event.body.eventIndex, answer: x.event.body.answer });
  }
  const answerFor = (idx: readonly number[]): boolean | undefined => {
    let a: boolean | undefined;
    for (const x of answers) if (idx.includes(x.index)) a = x.answer;
    return a;
  };

  // --- balances -------------------------------------------------------
  // README D19 / §11: each balance carries its same-day answers; a balance
  // saved before the migration is the released app's (§10.2 M3).
  const isV1 = (entered: Moment) => migratedAt !== null && cmpMoment(entered, migratedAt) < 0;
  const answerMap = (list: readonly ({ templateId: string; occurrence: Day; inBalance: boolean } | { eventIndex: number; inBalance: boolean })[] | undefined) => {
    const out = new Map<string, boolean>();
    for (const a of list ?? []) out.set("eventIndex" in a ? `e:${a.eventIndex}` : `t:${a.templateId}|${a.occurrence}`, a.inBalance);
    return out;
  };
  const balances: Balance[] = [
    { typed: s.openingBalance, at: s.start, entered: s.start, eventIndex: -1, order: 0, v1: isV1(s.start), answers: answerMap(s.openingSameDay) },
  ];
  // README §8.5 P-13 (2026-12-21): "Skip it" at "Skip it anyway?" is an explicit
  // reversal: an item answered Yes on a balance given before it is No from then
  // on. A skip without it never erases the Yes (dismissing is not reversing).
  const reversals = live.filter((x) => x.event.body.type === "skip" && (x.event.body as Body<"skip">).reversal === true);
  const reversed = (K: Balance) => {
    for (const r of reversals) {
      const b = r.event.body as Body<"skip">;
      const key = `t:${b.templateId}|${b.occurrence}`;
      if (K.at.day === b.occurrence && cmpMoment(K.entered, r.event.enteredAt) < 0 && K.answers.get(key) === true) K.answers.set(key, false);
    }
    return K;
  };
  for (const x of live) {
    const b = x.event.body;
    if (b.type === "updateBalance" && x.event.at.day <= today) {
      balances.push({ typed: b.typed, at: x.event.at, entered: x.event.enteredAt, eventIndex: x.index, order: 0, v1: isV1(x.event.enteredAt), answers: answerMap(b.sameDay) });
    }
  }
  balances.sort((a, b) => cmpMoment(a.at, b.at) || cmpMoment(a.entered, b.entered) || a.eventIndex - b.eventIndex);
  balances.forEach((K, i) => (K.order = i));
  balances.forEach(reversed);
  // README §8.5 P-13 (round 3, "Already in this balance: Yes · Change"): a
  // changed answer replaces the one the balance holds, as if answered so
  // there (an explicit reversal, in either direction).
  for (const x of live) {
    const b = x.event.body;
    if (b.type !== "changeSameDay") continue;
    const K = balances.find((k) => k.eventIndex === b.eventIndex);
    if (K && !K.v1) K.answers.set(`t:${b.templateId}|${b.occurrence}`, b.answer);
  }

  // --- occurrence actions: ticks, payments of the rest, skips (D10, D11) --
  // Pay and bills dated before the first day of use are history (ruling):
  // their ticks, payments and skips are left out.
  const ticksOf = new Map<string, Live[]>();
  const restsOf = new Map<string, Live[]>();
  const skipsOf = new Map<string, Live[]>();
  const conflictAnswers: Live[] = []; // tickConflictIs, in the order given
  const push = (map: Map<string, Live[]>, k: string, x: Live) => map.set(k, [...(map.get(k) ?? []), x]);
  for (const x of byEntered) {
    const b = x.event.body;
    if (b.type === "tickConflictIs") conflictAnswers.push(x);
    if (b.type !== "tickPay" && b.type !== "tickBill" && b.type !== "skip" && b.type !== "payRest") continue;
    if (b.occurrence < useFrom) continue;
    const k = `${b.templateId}|${b.occurrence}`;
    push(b.type === "skip" ? skipsOf : b.type === "payRest" ? restsOf : ticksOf, k, x);
  }
  const tickAmount = (x: Live) => (x.event.body as Body<"tickPay"> | Body<"tickBill">).amount;
  /** Who ticked: the partner's entries are the other person (D11). */
  const personOf = (x: Live): "self" | "partner" =>
    (x.event.body as { method?: EntryMethod }).method === "partner" ? "partner" : "self";
  type Ticked = { amount: number; counted: Live[]; ticks: Live[]; added?: Live[] };
  /**
   * The ticks of one occurrence (entered before `before`, when given).
   * Second round of rulings (D11):
   *  - ticks by the same person are separate payments and add up (bills);
   *  - ticks by different people (partners) are the same payment and count
   *    once; when the people's amounts differ the app asks (tickConflictIs),
   *    and until then the cautious amount counts: for a bill the larger, for
   *    pay the smaller.
   * AMBIGUITY: the ruling speaks of bills. For pay, ticks by the same person
   * are cautiously NOT added up (pay is not received in parts): they are one
   * record, and differing amounts count the smaller until answered.
   * A skip entered after every tick wins.
   */
  const resolveTicks = (k: string, isPay: boolean, before?: Live, movedBy?: Moment, expected?: number): { skipped: true } | Ticked | null => {
    const inTime = (t: Live) => !before || laterFirst(t, before) < 0;
    const ticks = (ticksOf.get(k) ?? []).filter((t) => inTime(t) && (!movedBy || cmpMoment(t.event.at, movedBy) <= 0));
    const lastSkip = (skipsOf.get(k) ?? []).filter(inTime).at(-1);
    const all = lastSkip ? ticks.filter((t) => laterFirst(t, lastSkip) > 0) : ticks;
    if (all.length === 0) return lastSkip ? { skipped: true } : null;
    // README §8.5 round 3 (P-3, Q-A; round3-design §1): a payment typed again for
    // an occurrence already settled (by the same person, or after the other
    // person's tick) is a possible duplicate until answered ("Same one", or
    // "Which amount is right?", which names it the same payment). Meanwhile a
    // bill payment counts in full on top (spending, cautious) and pay is held
    // (never raises B, L or A). Answered "Different": a separate payment.
    const { extra, dropped } = duplicateTicks(k, all, isPay, expected, inTime);
    const considered = all.filter((t) => !extra.includes(t) && !dropped.includes(t));
    /** The latest D11 answer that names one of these ticks. */
    const answered = (among: Live[]): Live | undefined => {
      let a: Live | undefined;
      for (const c of conflictAnswers) {
        if (!inTime(c)) continue;
        const i = (c.event.body as Body<"tickConflictIs">).eventIndex;
        a = among.find((t) => t.index === i) ?? a;
      }
      return a;
    };
    const groups = new Map<string, Live[]>();
    for (const t of considered) push(groups, personOf(t), t);
    const people = [...groups.values()].map((g) => {
      if (!isPay) return { g, amount: sum(g.map(tickAmount)), counted: g };
      const amounts = [...new Set(g.map(tickAmount))];
      const a = amounts.length > 1 ? answered(g) : undefined;
      return { g, amount: amounts.length === 1 ? amounts[0] : a ? tickAmount(a) : Math.min(...amounts), counted: [g[0]] };
    });
    let chosen = people[0];
    if (new Set(people.map((p) => p.amount)).size > 1) {
      const a = answered(considered);
      chosen =
        (a && people.find((p) => p.g.includes(a))) ||
        people.reduce((best, p) => ((isPay ? p.amount < best.amount : p.amount > best.amount) ? p : best));
    }
    const added = isPay ? extra.filter((t) => duplicateAnswer(t, inTime) === "different") : extra;
    return { amount: chosen.amount + sum(added.map(tickAmount)), counted: [...chosen.counted, ...added], ticks: considered, added };
  };
  /** The latest "Same one" / "Different" answer to a possible duplicate (answerDuplicate), in time. */
  const duplicateAnswer = (t: Live, inTime: (x: Live) => boolean): "same" | "different" | undefined => {
    let answer: "same" | "different" | undefined;
    for (const x of byEntered) {
      const b = x.event.body;
      if (b.type === "answerDuplicate" && b.eventIndex === t.index && inTime(x)) answer = b.answer;
    }
    return answer;
  };
  /**
   * The ticks of occurrence k that are typed again after it was settled and
   * not answered "Same one" (round 3). The app types a tick when the circle is
   * done: Quick add, a receipt, Apple Pay, or the same person by hand (a
   * partner's circle on a ticked item enters nothing). It marks it when the
   * amount is the occurrence's or the first payment's (within a quarter for
   * a bill whose amount varies) and the occurrence was settled: pay ticked,
   * or a bill paid in full (at all, when its amount varies).
   */
  const duplicateTicks = (k: string, all: Live[], isPay: boolean, expected: number | undefined, inTime: (x: Live) => boolean): { extra: Live[]; dropped: Live[] } => {
    const tpl = isPay ? undefined : s.bills.find((t) => `${t.id}|` === k.slice(0, k.indexOf("|") + 1));
    const varies = !!tpl?.amountVaries;
    const near = (a: number, base: number | undefined) =>
      base !== undefined && (varies ? Math.abs(a - base) <= base * 0.25 : a === base);
    // Round 3 (round3-design §1.5, r3-34): "Different" makes it an ordinary
    // entry, never asked about that record again, so no later "Which amount
    // is right?" names it the same payment.
    const sameAnswered = (t: Live) =>
      duplicateAnswer(t, inTime) === "same" ||
      (duplicateAnswer(t, inTime) !== "different" &&
        conflictAnswers.some((c) => inTime(c) && all.some((y) => y.index === (c.event.body as Body<"tickConflictIs">).eventIndex) && laterFirst(c, t) > 0));
    const out: Live[] = [];
    // Answered "Same one" by the person who made the first record: the same
    // money as that record (it stands); this one counts nothing.
    const dropped: Live[] = [];
    for (const t of all) {
      const earlier = all.filter((y) => laterFirst(y, t) < 0 && !out.includes(y) && !dropped.includes(y));
      if (earlier.length === 0) continue;
      const b = t.event.body as Body<"tickPay"> | Body<"tickBill">;
      // The partner's phone offers Plan's circle for the scheduled amount (not
      // ahead of its day): a tick, never typed, so never a possible duplicate.
      const partnerCircle = b.method === "partner" && b.amount === expected && t.event.at.day <= t.event.enteredAt.day;
      const typed = b.method === "quickAdd" || b.method === "receipt" || b.method === "applePay" ||
        ((b.method === "manual" || (b.method === "partner" && !partnerCircle)) && earlier.some((y) => personOf(y) === personOf(t)));
      if (!typed) continue;
      const paid = sum(earlier.map(tickAmount));
      const settled = isPay || (expected !== undefined && (paid >= expected || (varies && paid > 0)));
      if (!settled) continue;
      // The user's decision of 2026-12-23 (r3-40; duplicates.ts / recurring.payTickedThatDay):
      // pay typed again the day it was ticked is a possible duplicate whatever its amount.
      const madeDay = (y: Live) => {
        const m = (y.event.body as { method?: EntryMethod }).method;
        return (m === "applePay" ? y.event.at : m === "partner" ? (cmpMoment(y.event.at, y.event.enteredAt) <= 0 ? y.event.at : y.event.enteredAt) : y.event.enteredAt).day;
      };
      // r3-44 (customer #508): "that day" is the day it was typed; and money owed comes first
      // (D10, as recurring.settledMatchOf): with another occurrence of this pay still open and due
      // by its day, it is not a same-day duplicate.
      const owedPay = () => {
        const id = k.slice(0, k.indexOf("|"));
        const tpl = s.pay.find((x) => x.id === id);
        if (!tpl || tpl.directDeposit) return false;
        const d0 = t.event.at.day;
        return occurrences(tpl, firstDay(prevMonth(monthOf(d0))), d0).some((d) => {
          if (`${id}|${d}` === k || d < s.start.day) return false;
          const acts = [...(ticksOf.get(`${id}|${d}`) ?? []), ...(skipsOf.get(`${id}|${d}`) ?? [])];
          return !acts.some((y) => laterFirst(y, t) < 0);
        });
      };
      const sameDayPay = isPay && earlier.some((y) => madeDay(y) === madeDay(t)) && !owedPay();
      if (!near(b.amount, expected) && !near(b.amount, tickAmount(earlier[0])) && !sameDayPay) continue;
      if (sameAnswered(t)) {
        if (personOf(t) === personOf(earlier[0])) {
          // r3-41: one pay; "Which amount is right?" (a D11 answer naming one of
          // the two, after it) chooses which counts; until then the smaller.
          if (isPay && tickAmount(t) !== tickAmount(earlier[0])) {
            let keep: "this" | "other" | undefined;
            for (const c of conflictAnswers) {
              if (!inTime(c) || laterFirst(c, t) < 0) continue;
              const i = (c.event.body as Body<"tickConflictIs">).eventIndex;
              if (i === t.index) keep = "this";
              else if (i === earlier[0].index) keep = "other";
            }
            if ((keep ?? (tickAmount(t) < tickAmount(earlier[0]) ? "this" : "other")) === "this") dropped.push(earlier[0]);
            else dropped.push(t);
          } else dropped.push(t);
        }
        continue;
      }
      out.push(t);
    }
    return { extra: out, dropped };
  };
  /**
   * D7: a tick of an occurrence due before a balance's moment, made after that
   * balance, moved money on the due day (and is then ambiguous: see absorbed).
   */
  const tickMoney = (x: Live, occurrence: Day, expected?: number, inside?: boolean): Moment => {
    // README §8.5 P-2 (approved with a change, 2026-12-21): the day given as
    // when the money really moved ("Paid on" / "Received on") decides.
    const actual = (x.event.body as { actualDay?: Day }).actualDay;
    if (actual) return actual === x.event.enteredAt.day ? x.event.enteredAt : { day: actual, minute: 0 };
    // Round 3 D3, Q-B for pay ticked early (the user's decision of 2026-12-21:
    // the time it was marked decides; r3-23): a pay ticked with the circle
    // before its day, after a balance of its month, is asked D7's question
    // about the newest such balance; until answered it is inside it (cautious:
    // the bank does not rise). Inside, its money is at that balance's moment.
    const K0 = earlyPayBalance(x, occurrence, expected);
    if (K0) {
      const held = inside ?? answerFor([x.index]) ?? true;
      return held ? K0.at : toldTickMoment(x, occurrence, expected);
    }
    const due: Moment = { day: occurrence, minute: 0 };
    const after = balances.filter((K) => cmpMoment(due, K.at) < 0 && cmpMoment(K.entered, x.event.enteredAt) < 0);
    const told = toldTickMoment(x, occurrence, expected);
    if (after.length === 0) return told;
    // D7 with P-2: made after a balance, for an occurrence due before it. Held
    // by it (answered Yes, or pay read cautiously inside), its money moved before
    // that balance: on its due day, or on its typed date when that date is on or
    // before every balance holding it (a typed date stands). Not held, it moved
    // when it was confirmed or typed. §10.2 M3 (a): a payment typed after a
    // balance the released app saved, before the migration, was counted on top
    // of it (that app dated a tick made with the circle on its due day).
    const circle = isCircleTick(x, occurrence, expected);
    // Under the user's decision of 2026-12-21 (legacy-balance-cases.md), a pay
    // typed so is on top only when its own date is a later day than that
    // balance's (P-2: a verified date); otherwise D7's cautious reading holds it.
    const v1Typed = !circle && after[0].v1 && migratedAt !== null && cmpMoment(x.event.enteredAt, migratedAt) < 0 &&
      (x.event.body.type !== "tickPay" || x.event.at.day > after[0].at.day);
    const held = v1Typed ? false : inside ?? answerFor([x.index]) ?? x.event.body.type === "tickPay";
    if (!held) return cmpMoment(told, due) >= 0 ? told : due;
    if (!circle && after.every((K) => x.event.at.day <= K.at.day)) return { day: x.event.at.day, minute: 0 };
    return due;
  };
  /**
   * README §8.5 P-2: what the app is told of a tick's money moment when no
   * actual day is given. A tick made with the circle on Plan is dated when it
   * was confirmed (on this phone, or the partner's when they made it); a
   * payment typed with the item's name (Quick add, a receipt, Apple Pay, or
   * by hand with another amount or ahead of its day) is dated as typed (its
   * `at`). The circle is used for a tick by hand of the scheduled amount,
   * not ahead of its day, that is the occurrence's first.
   */
  const toldTickMoment = (x: Live, occurrence: Day, expected?: number): Moment => {
    const b = x.event.body as { method?: EntryMethod; amount?: number; templateId?: string };
    if (!isCircleTick(x, occurrence, expected)) return x.event.at;
    if (b.method === "partner") return cmpMoment(x.event.at, x.event.enteredAt) <= 0 ? x.event.at : x.event.enteredAt;
    return x.event.enteredAt;
  };
  /** Round 3 D3: the balance a pay ticked early with the circle is asked about (see tickMoney), or null. */
  const earlyPayBalance = (x: Live, occurrence: Day, expected?: number): Balance | null => {
    if (x.event.body.type !== "tickPay" || !isCircleTick(x, occurrence, expected)) return null;
    const told = toldTickMoment(x, occurrence, expected);
    if (!(told.day < occurrence)) return null;
    let found: Balance | null = null;
    for (const K of balances) {
      if (monthOf(K.at.day) !== monthOf(told.day) || cmpMoment(K.entered, told) >= 0 || K.at.day > told.day || K.at.day < addDays(told.day, -1)) continue;
      if (!found || cmpMoment(K.entered, found.entered) > 0) found = K;
    }
    return found;
  };
  const isCircleTick = (x: Live, occurrence: Day, expected?: number): boolean => {
    const b = x.event.body as { method?: EntryMethod; amount?: number; templateId?: string };
    return (
      (b.method === "manual" || b.method === "partner") &&
      x.event.at.day <= x.event.enteredAt.day &&
      expected !== undefined &&
      b.amount === expected &&
      !(ticksOf.get(`${b.templateId}|${occurrence}`) ?? []).some((y) => y.index !== x.index && cmpMoment(y.event.enteredAt, x.event.enteredAt) <= 0 && (cmpMoment(y.event.enteredAt, x.event.enteredAt) < 0 || y.index < x.index))
    );
  };

  // --- template edits (amount and/or day from a month on) ---------------
  // Second round of rulings: an edit changes only occurrences not yet
  // settled when it is made, from the chosen month on.
  // AMBIGUITY: "settled" when the edit is entered means: skipped; pay ticked
  // (any tick entered before the edit) or a direct deposit whose day is on or
  // before the edit's day; a bill paid in full (paid ≥ its amount then, or any
  // payment when the amount varies) or autopaid by the edit's day. A partly
  // paid bill is not settled: the edit applies and the rest is worked from
  // the new amount. A tick or payment entered before the edit but dated after
  // it has not moved money yet, so it settles nothing (cautious: a bill's new
  // amount applies).
  const edits = byEntered.filter((x) => x.event.body.type === "editTemplate");
  const settledAt = (t: PayTemplate | BillTemplate, isPay: boolean, d: Day, amount: number, edit: Live): boolean => {
    const k = `${t.id}|${d}`;
    const r = resolveTicks(k, isPay, edit, edit.event.enteredAt, amount);
    if (r && "skipped" in r) return true;
    const editDay = edit.event.enteredAt.day;
    if (isPay) return r !== null || ((t as PayTemplate).directDeposit && d <= editDay);
    const rests = (restsOf.get(k) ?? []).filter((x) => laterFirst(x, edit) < 0 && cmpMoment(x.event.at, edit.event.enteredAt) <= 0);
    const paid = (r ? r.amount : 0) + sum(rests.map((x) => (x.event.body as Body<"payRest">).amount));
    if (paid === 0) return (t as BillTemplate).autoPay && d <= editDay;
    return (t as BillTemplate).amountVaries || paid >= amount;
  };
  /** The template's version for one month: the edits in the order made, each skipped where the occurrence was settled. */
  const versionFor = (
    t: PayTemplate | BillTemplate,
    isPay: boolean,
    m: Month,
    daysUnder: (rhythm: Rhythm) => Day[],
  ): { amount: number; rhythm: Rhythm } => {
    let v = { amount: t.amount, rhythm: t.rhythm };
    for (const x of edits) {
      const b = x.event.body as Body<"editTemplate">;
      if (b.templateId !== t.id || b.fromMonth > m) continue;
      if (daysUnder(v.rhythm).some((d) => settledAt(t, isPay, d, v.amount, x))) continue;
      // A new day keeps a quarterly or yearly item's interval (D23 point 5).
      v = { amount: b.amount ?? v.amount, rhythm: b.day !== undefined && v.rhythm.kind === "monthly" ? { ...v.rhythm, day: b.day } : v.rhythm };
    }
    return v;
  };
  /** Occurrences of a template in [from, to], from the first day of use on (pre-start ones are history). */
  const templateOccs = (t: PayTemplate | BillTemplate, isPay: boolean, from: Day, to: Day): { day: Day; amount: number }[] => {
    const base = maxDay(t.from, useFrom);
    const lo = maxDay(from, base);
    if (lo > to) return [];
    if (t.rhythm.kind === "monthly") {
      const out: { day: Day; amount: number }[] = [];
      for (let m = monthOf(lo); m <= monthOf(to); m = nextMonth(m)) {
        const monthDays = (rhythm: Rhythm) => occurrences({ rhythm, from: base }, maxDay(base, firstDay(m)), lastDay(m));
        const v = versionFor(t, isPay, m, monthDays);
        const hi = to < lastDay(m) ? to : lastDay(m);
        for (const d of occurrences({ rhythm: v.rhythm, from: base }, maxDay(lo, firstDay(m)), hi)) out.push({ day: d, amount: v.amount });
      }
      return out;
    }
    return occurrences({ rhythm: t.rhythm, from: base }, lo, to).map((d) => ({ day: d, amount: versionFor(t, isPay, monthOf(d), () => [d]).amount }));
  };

  // --- which months are counted (D14) ---------------------------------
  const userMonths = new Set<Month>([startMonth]);
  for (const x of live) {
    const b = x.event.body;
    if (META.has(b.type)) continue;
    if (x.event.at.day > today && b.type !== "income") continue;
    if (b.type === "tickPay" || b.type === "tickBill") {
      if (b.occurrence < useFrom) continue;
      const t = b.type === "tickPay" ? s.pay.find((p) => p.id === b.templateId) : s.bills.find((p) => p.id === b.templateId);
      const exp = t ? versionFor(t, b.type === "tickPay", monthOf(b.occurrence), () => [b.occurrence]).amount : undefined;
      const mm = tickMoney(x, b.occurrence, exp);
      if (mm.day <= today) userMonths.add(acctMonth(mm.day));
    } else if (b.type === "skip") {
      // AMBIGUITY (cautious): a skip says an item did not happen; it is not
      // an entry of money and confirms none of the month's automatic
      // entries, so it never makes a month counted (D14).
      continue;
    } else if (b.type === "income") {
      if (x.event.at.day <= today) userMonths.add(acctMonth(x.event.at.day));
    } else {
      userMonths.add(acctMonth(x.event.at.day));
    }
  }
  for (const K of balances) userMonths.add(acctMonth(K.at.day));
  // A month is counted when it has an entry the user made or confirmed, or
  // when a later Update balance reconciled its automatic entries.
  const counted = (m: Month): boolean =>
    m >= M || userMonths.has(m) || balances.some((K) => K.at.day > lastDay(m));

  // --- D19: items due on a balance's own day (README §8.4 D19) ----------
  // A balance asks about each item due on its own day that no entry created
  // before it settled (ticked, paid, skipped; an entry made ahead: confirmed)
  // and that no earlier balance that day answered Yes. The newest balance
  // that asked governs the item (point 3: the newest answer counts; missing
  // = unanswered). A version-1 balance carries the released app's readings
  // instead (§10.2 M3 (b)): a direct deposit or an autopay inside, anything
  // else not.
  // v1: the answer is the released app's reading recorded for a version-1 balance (§10.2 M3 (b)), not the person's.
  type Gov = { K: Balance; ans: boolean | undefined; v1?: boolean };
  const govern = (key: string, day: Day, settledBy: (K: Balance) => boolean, v1Reading: boolean | undefined): Gov | null => {
    let g: Gov | null = null;
    for (const K of balances) {
      if (K.at.day !== day) continue;
      if (g && g.ans === true) break; // answered Yes: settled, not asked again
      if (settledBy(K)) break; // settled by an entry made before K (and so before every later K)
      const ans = K.answers.has(key) ? K.answers.get(key) : K.v1 ? v1Reading : undefined;
      g = { K, ans, v1: !K.answers.has(key) && K.v1 };
    }
    return g;
  };
  const madeBefore = (x: Live, K: Balance) => cmpMoment(x.event.enteredAt, K.entered) <= 0;
  const governTemplate = (t: PayTemplate | BillTemplate, isPay: boolean, d: Day): Gov | null => {
    const k = `${t.id}|${d}`;
    const acts = [...(ticksOf.get(k) ?? []), ...(skipsOf.get(k) ?? []), ...(restsOf.get(k) ?? [])];
    const automatic = isPay ? (t as PayTemplate).directDeposit : (t as BillTemplate).autoPay;
    // Round 3 D3 (MR-87, the user's legacy-balance decision of 2026-12-21; r3-25):
    // a version-1 balance's reading of pay that is not a direct deposit is not
    // the released app's "not in" (an assumption, not a verified fact) but no
    // answer: D19 point 4/5 (in question; a later tick inside). Automatic
    // items and bills keep §10.2 M3 (b)'s reading. Before the update the
    // released app's own figures stand (the app records nothing yet).
    return govern(`t:${k}`, d, (K) => acts.some((x) => madeBefore(x, K)), automatic ? true : isPay && migratedAt !== null && cmpMoment(until, migratedAt) >= 0 ? undefined : false);
  };
  /**
   * README §8.5 P-4 (approved 2026-12-21): pay past its day and not received
   * (not a direct deposit), or a bill not paid (not autopay), is asked
   * "Already in this balance?" at each version-2 balance given on a later
   * day of the same month while nothing made before that balance settled
   * it (Update balance lists it; Setup asks only today's items). As D19
   * point 3, Yes settles it, otherwise the newest asking balance's answer
   * counts; pay asked and not answered is in question. A late bill's No or
   * no answer leaves it due, as before P-4; an answer given (Yes or No)
   * governs it, a No as D19 point 5 reads a later tick (new money).
   * The asking balance then governs it exactly as a balance of its own day
   * does (D19 points 2, 4 and 5).
   */
  const lateGovern = (t: PayTemplate | BillTemplate, isPay: boolean, d: Day): Gov | null => {
    if (isPay ? (t as PayTemplate).directDeposit : (t as BillTemplate).autoPay) return null;
    const k = `${t.id}|${d}`;
    const acts = [...(ticksOf.get(k) ?? []), ...(skipsOf.get(k) ?? []), ...(restsOf.get(k) ?? [])];
    let g: Gov | null = null;
    for (const K of balances) {
      if (K.eventIndex < 0 || K.v1 || !(K.at.day > d) || monthOf(K.at.day) !== monthOf(d)) continue;
      if (g && g.ans === true) break;
      if (acts.some((x) => madeBefore(x, K))) break;
      g = { K, ans: K.answers.get(`t:${k}`) };
    }
    if (g && !isPay && g.ans === undefined) return null;
    return g;
  };
  /**
   * README D19 point 3 across the balance of the item's own day and the
   * later balances that ask about it late (§8.5 P-4): a Yes settles it;
   * otherwise the newest asking balance governs (lateGovern only looks at
   * balances after the item's day, so it is the newer).
   */
  const itemGovern = (t: PayTemplate | BillTemplate, isPay: boolean, d: Day): Gov | null => {
    const own = governTemplate(t, isPay, d);
    if (own?.ans === true) return own;
    return lateGovern(t, isPay, d) ?? own;
  };
  /**
   * P-10 (README §8.5, approved 2026-12-21): an early tick of the pay
   * (made, and dated, before its day) inside the newest balance given
   * before the tick was deleted, that balance on an earlier day than the
   * pay's, the tick deleted, and no balance given since the delete.
   */
  const earlyTickWithdrawn = (templateId: string, d: Day): boolean => {
    for (const x of visible) {
      const b = x.event.body;
      if (!deleted.has(x.index) || b.type !== "tickPay" || b.templateId !== templateId || b.occurrence !== d) continue;
      if (!(x.event.at.day < d)) continue;
      const del = visible.find((y) => y.event.body.type === "delete" && y.event.body.eventIndex === x.index);
      if (!del) continue;
      const before = balances.filter((K) => K.eventIndex >= 0 && cmpMoment(K.entered, del.event.enteredAt) < 0);
      const K = before.sort((a, c) => cmpMoment(c.entered, a.entered) || c.eventIndex - a.eventIndex)[0];
      if (!K || !(K.at.day < d)) continue;
      if (!(cmpMoment(x.event.enteredAt, K.entered) < 0 && cmpMoment(x.event.at, K.entered) <= 0)) continue;
      if (balances.some((L) => L.eventIndex >= 0 && cmpMoment(L.entered, del.event.enteredAt) > 0)) continue;
      return true;
    }
    return false;
  };
  const confirmsOf = new Map<string, Live[]>();
  // Round 3 D3c: a confirmation made before the update was not stored by the
  // released app (it had none for one-off income): left out (r3-30).
  for (const x of byEntered) if (x.event.body.type === "confirmIncome" && !isV1(x.event.enteredAt)) push(confirmsOf, String(x.event.body.eventIndex), x);
  /**
   * An entry made ahead of its own day (on an earlier day, so before every
   * balance of its day): spending from the bank, or one-off income. A
   * confirmation made before a balance settles the income.
   */
  const governEntry = (x: Live): Gov | null => {
    if (x.event.enteredAt.day >= x.event.at.day) return null;
    const confirms = confirmsOf.get(String(x.index)) ?? [];
    // §10.2 M3 (b) with MR-88 and the legacy-balance decision (round 3 D3c,
    // r3-32): a version-1 balance reads spending entered ahead for its day
    // "not in" (it lowers B), money in "in" (unanswered money in is inside;
    // the released app counted it on its date, before the balance).
    return govern(`e:${x.index}`, x.event.at.day, (K) => confirms.some((c) => madeBefore(c, K)), x.event.body.type === "income");
  };
  const laterOf = (a: Moment, b: Moment): Moment => (cmpMoment(a, b) >= 0 ? a : b);
  const dayStart = (d: Day): Moment => ({ day: d, minute: 0 });
  const dayEnd = (d: Day): Moment => ({ day: d, minute: 1439 });

  // README §8.5 P-12: the rest of a part-paid bill on a version-1 balance's
  // day, as the migration finds it (see the bill loop below); 0 if not that case.
  const p12Rest = new Map<Month, number>();
  const p12RestOf = (t: BillTemplate, d: Day, amount: number): number => {
    if (t.autoPay || t.amountVaries || migratedAt === null) return 0;
    if (!(monthOf(d) < rolloverFrom && monthOf(d) < M)) return 0;
    // the day's newest version-1 balance (a part payment made before any of them is before it)
    const K = balances.filter((b) => b.v1 && b.at.day === d).sort((a, b) => cmpMoment(b.entered, a.entered))[0];
    if (!K) return 0;
    const acts = [...(ticksOf.get(`${t.id}|${d}`) ?? []), ...(restsOf.get(`${t.id}|${d}`) ?? [])];
    const paidOf = (xs: Live[]) => sum(xs.map((x) => (x.event.body as { amount: number }).amount));
    const beforeK = acts.filter((x) => cmpMoment(x.event.enteredAt, K.entered) < 0);
    if (beforeK.length === 0) return 0;
    // r3-52: what was paid by the migration is the occurrence's payment as D11
    // reads it (ticks by different people are the same payment, counted once,
    // at the amount the "Which amount is right?" answer names), plus the rests
    // paid; not every tick added up (seed 20261216 #6126: my 171.55 and the
    // partner's 415.01 for one Gym payment, answered "mine").
    const byMigration = { event: { enteredAt: migratedAt }, index: -1 } as unknown as Live;
    const resolved = resolveTicks(`${t.id}|${d}`, false, byMigration, undefined, amount);
    const ticked = resolved && !("skipped" in resolved) ? resolved.amount : 0;
    const rests = (restsOf.get(`${t.id}|${d}`) ?? []).filter((x) => cmpMoment(x.event.enteredAt, migratedAt) < 0);
    return pos(amount - ticked - paidOf(rests));
  };

  // --- occurrences ------------------------------------------------------
  // D23: the window reaches up to 13 months after today (and P ⊕ 1 month).
  const windowEnd = addDays(today, 430);
  const movements: Movement[] = [];
  const pays: PayOcc[] = [];
  const bills: BillOcc[] = [];
  const usedKeys = new Set<string>();
  /**
   * The money moved by the counted ticks of an occurrence (dated today or
   * earlier): pay is one movement of the resolved amount; a bill is one
   * movement per counted tick (the same person's payments add up). A D7
   * answer on any tick of the other person applies too (same payment).
   * D19 point 5, for an item its day's balance asked about (gov): answered
   * Yes, the tick is the money already inside X_g (counted once, its amount
   * replaces the scheduled one); answered No, it moves money at its own
   * moment; unanswered, pay is cautiously inside and a bill not, until the
   * tick's own answer (wasInBalance). A stored D19 answer decides over a D7
   * answer on the tick.
   */
  const tickMovements = (r: Ticked, isPay: boolean, templateId: string, occurrence: Day, gov: Gov | null = null, expected?: number): Movement[] => {
    const out: Movement[] = [];
    const one = (tk: Live, amount: number, answerIdx: number[], separate = false) => {
      let money = tickMoney(tk, occurrence, expected, answerFor(answerIdx) ?? isPay);
      let monthDay = money.day;
      let d19: Movement["d19"];
      // r3-46: a separate pay (answered "Different", the user's decision of
      // 2026-12-23: "a second, separate pay, counted at its own moment") is not
      // the occurrence's money: the D19 answer about the occurrence at its
      // day's balance does not govern it; D7 reads it as any entry.
      // Answered Yes at its day's balance, a payment typed for it is the same money
      // (D19 point 5, as the app links it): governed as before.
      const own = separate && !(gov && gov.ans === true);
      if (own) money = toldTickMoment(tk, occurrence, expected);
      if (gov && !own) {
        // Round 3 D3b (r3-26; the user's legacy-balance decision and P-13 of
        // 2026-12-21): the released app's reading recorded for a version-1
        // balance is an assumption; the person's own answer on the tick (D7,
        // wasInBalance) is a verified fact and decides over it. A stored
        // answer the person gave still decides over a D7 answer.
        const own = answerFor(answerIdx);
        const inside = (gov.v1 && own !== undefined ? own : gov.ans ?? own) ?? isPay;
        const actual = (tk.event.body as { actualDay?: Day }).actualDay;
        money = inside ? dayStart(occurrence) : laterOf(actual ? money : toldTickMoment(tk, occurrence, expected), gov.K.at);
        monthDay = money.day;
        d19 = { g: gov.K, inside };
      }
      if (money.day > today) return; // a tick dated after today does not count yet
      out.push({
        id: `e${tk.index}`, kind: isPay ? "payTick" : "billTick", amount, bank: isPay ? amount : -amount,
        money, created: tk.event.enteredAt, eventIndex: tk.index, answerIdx,
        auto: false, month: acctMonth(monthDay), templateId, occurrence, ...(d19 ? { d19 } : {}),
      });
    };
    if (isPay) {
      // Round 3 (r3-35): a separate payment (answered "Different") is its own
      // money, at its own moment, with its own D7 answer.
      const added = r.added ?? [];
      if (gov && gov.ans === true && added.length) {
        // r3-48 (the user's decision of 2026-12-24: D19 point 5 wins over the ask-once
        // rule when the pay was answered already in the balance): a pay typed for an item
        // answered "Yes, already in this balance" is that same money and replaces the
        // tick: one pay, at the newest amount typed.
        const all = [r.counted[0], ...added];
        const last = all.reduce((a, b) => (laterFirst(b, a) > 0 ? b : a));
        one(last, tickAmount(last), [...r.ticks.map((t) => t.index), ...added.map((t) => t.index)]);
      } else {
        one(r.counted[0], r.amount - sum(added.map(tickAmount)), r.ticks.map((t) => t.index));
        for (const a of added) one(a, tickAmount(a), [a.index], true);
      }
    } else
      for (const tk of r.counted)
        one(tk, tickAmount(tk), [tk.index, ...r.ticks.filter((x) => personOf(x) !== personOf(tk)).map((x) => x.index)]);
    return out;
  };
  const restMovements = (k: string, gov: Gov | null = null): Movement[] =>
    (restsOf.get(k) ?? [])
      .filter((x) => x.event.at.day <= today)
      .map((x) => {
        const b = x.event.body as Body<"payRest">;
        // Round 3 D3 (the user's decision of 2026-12-21, r3-21): the rest of a bill
        // answered "Yes, already in this balance" is the same money (D19 point 5,
        // P-13: a confirmed answer is a fact): inside that balance, on the due day.
        if (gov?.ans === true)
          return {
            id: `e${x.index}`, kind: "billTick" as const, amount: b.amount, bank: -b.amount, money: dayStart(b.occurrence),
            created: x.event.enteredAt, eventIndex: x.index, auto: false, month: acctMonth(b.occurrence),
            templateId: b.templateId, occurrence: b.occurrence, d19: { g: gov.K, inside: true },
          };
        // Otherwise a payment of the rest moves money on its own date (D7 as for any spending).
        return {
          id: `e${x.index}`, kind: "billTick" as const, amount: b.amount, bank: -b.amount, money: x.event.at,
          created: x.event.enteredAt, eventIndex: x.index, auto: false, month: acctMonth(x.event.at.day),
          templateId: b.templateId, occurrence: b.occurrence,
        };
      });

  for (const t of s.pay) {
    for (const { day: d, amount } of templateOccs(t, true, useFrom, windowEnd)) {
      const k = `${t.id}|${d}`;
      usedKeys.add(k);
      const o: PayOcc = { templateId: t.id, day: d, expected: amount, directDeposit: t.directDeposit, status: "open", received: 0 };
      const gov = d <= today ? itemGovern(t, true, d) : null;
      const r = resolveTicks(k, true, undefined, undefined, amount);
      if (r && "skipped" in r) {
        o.status = "skipped";
      } else if (r) {
        const ms = tickMovements(r, true, t.id, d, gov, amount);
        if (ms.length > 0) {
          o.status = "received";
          o.received = r.amount;
          o.money = ms[0].money;
          movements.push(...ms);
        }
        // a tick dated after today does not count yet: the occurrence stays open
      }
      if (o.status === "open" && gov) {
        if (gov.ans === true) {
          // D19 Yes: received, inside the balance (B gets nothing more).
          o.status = "received";
          o.received = amount;
          o.money = dayStart(d);
          movements.push({
            id: `d19:${t.id}:${d}`, kind: t.directDeposit ? "directDeposit" : "payTick", amount, bank: amount,
            money: o.money, created: gov.K.entered, eventIndex: null, auto: false,
            month: acctMonth(d), templateId: t.id, occurrence: d, d19: { g: gov.K, inside: true },
          });
        } else if (gov.ans === undefined) {
          // D19 default: in question (not received, not expected, nothing in B).
          o.status = "inQuestion";
        }
        // D19 No: still to come (a direct deposit too): counted only when
        // ticked; once its day has passed unticked it is overdue (r4-9).
      } else if (o.status === "open" && t.directDeposit && d <= today && earlyTickWithdrawn(t.id, d)) {
        // P-10 (approved 2026-12-21): a direct deposit whose early tick a
        // balance held was deleted is in question (as D19 point 4): not
        // received, not still to come, nothing in B (decision 1: never
        // assume a scheduled paycheck has arrived; D22: the typed balance
        // stays). Until it is ticked, skipped or a later balance is given.
        o.status = "inQuestion";
      } else if (o.status === "open" && t.directDeposit && d <= today) {
        // D14: deposits are never dropped; an unconfirmed automatic-only
        // month holds its positive result as U instead (month loop below).
        o.status = "received";
        o.received = amount;
        o.money = dayStart(d);
        movements.push({
          id: `dd:${t.id}:${d}`, kind: "directDeposit", amount, bank: amount,
          money: o.money, created: o.money, eventIndex: null, auto: true,
          month: acctMonth(d), templateId: t.id, occurrence: d,
        });
      }
      if (o.status === "open" && monthOf(d) < M) o.status = "dropped"; // pay that never came (D12)
      pays.push(o);
    }
  }

  for (const t of s.bills) {
    for (const { day: d, amount } of templateOccs(t, false, useFrom, windowEnd)) {
      const k = `${t.id}|${d}`;
      usedKeys.add(k);
      const o: BillOcc = {
        templateId: t.id, day: d, expected: amount, autoPay: t.autoPay, amountVaries: t.amountVaries,
        status: "unpaid", paid: 0, remaining: amount,
      };
      const gov = d <= today ? itemGovern(t, false, d) : null;
      const r = resolveTicks(k, false, undefined, undefined, amount);
      const rests = restMovements(k, gov);
      if (r && "skipped" in r) {
        o.status = "skipped";
      }
      // Several payments toward one occurrence add up (rulings: paying the
      // rest, and ticks by the same person).
      for (const m of [...(r && !("skipped" in r) ? tickMovements(r, false, t.id, d, gov, amount) : []), ...rests]) {
        movements.push(m);
        o.paid += m.amount;
        if (o.status === "unpaid") {
          o.status = "paid";
          o.money = m.money;
        }
      }
      if (o.status === "unpaid" && gov) {
        if (gov.ans === true) {
          // D19 Yes: paid, inside the balance (B loses nothing more).
          o.status = "paid";
          o.paid = amount;
          o.money = dayStart(d);
          movements.push({
            id: `d19:${t.id}:${d}`, kind: t.autoPay ? "autoPay" : "billTick", amount, bank: -amount,
            money: o.money, created: gov.K.entered, eventIndex: null, auto: false,
            month: acctMonth(d), templateId: t.id, occurrence: d, d19: { g: gov.K, inside: true },
          });
        } else if (gov.ans === false && t.autoPay && d < today) {
          // D19 No, autopay: paid at the end of its day, as autopay always is.
          o.status = "paid";
          o.paid = amount;
          o.money = dayEnd(d);
          movements.push({
            id: `ap:${t.id}:${d}`, kind: "autoPay", amount, bank: -amount,
            money: o.money, created: o.money, eventIndex: null, auto: true,
            month: acctMonth(d), templateId: t.id, occurrence: d, d19: { g: gov.K, inside: false },
          });
        }
        // D19 No (by hand) or unanswered: still due. An unanswered autopay is
        // not paid automatically (it may already be inside X_g, D19 point 4).
      } else if (o.status === "unpaid" && t.autoPay && d <= today) {
        o.status = "paid";
        o.paid = amount;
        o.money = dayStart(d);
        movements.push({
          id: `ap:${t.id}:${d}`, kind: "autoPay", amount, bank: -amount,
          money: o.money, created: o.money, eventIndex: null, auto: true,
          month: acctMonth(d), templateId: t.id, occurrence: d,
        });
      }
      // §10.3 (D20): in an ended legacy month a bill left unpaid counts as
      // paid on its day, for B as well (the released app's rule); D8 (still
      // owed later) applies only from rolloverFrom on. Hand check, seed
      // 20261216 #50: opening 351.82 on Oct 26, Electric 164.25 due Oct 30
      // never ticked, update in December, read Nov 1: the released app showed
      // savings 351.82 − 164.25 = 187.57 and nothing owed (S 187.57, Due 0
      // for October, B 187.57). On a version-1 balance's own day the M3 (b)
      // reading says whether it is inside that balance.
      if (o.status === "unpaid" && monthOf(d) < rolloverFrom && monthOf(d) < M) {
        o.status = "paid";
        o.paid = amount;
        o.money = dayStart(d);
        movements.push({
          id: `legacy:${t.id}:${d}`, kind: "billTick", amount, bank: -amount,
          money: o.money, created: o.money, eventIndex: null, auto: true,
          month: acctMonth(d), templateId: t.id, occurrence: d,
          ...(gov ? { d19: { g: gov.K, inside: gov.ans ?? false } } : {}),
        });
      }
      // §10.3 (D20), the same rule for the rest of a part-paid bill of an
      // ended legacy month: what was left unpaid counts as paid on its day,
      // for B as well, and "never comes back as Due" (D8 starts at
      // rolloverFrom). Hand check, seed 20261216 #1620 (KWD): Phone 18.983
      // due Nov 14 and Nov 18, legacy November (rolloverFrom 2028-12); 8.550
      // paid toward Nov 14 on Nov 21, nothing else: November's money out is
      // both occurrences in full, 37.966, so on Dec 1 B = 1,216.674 − 37.966
      // = 1,178.708 and Due holds December's bills only.
      // README §8.5 P-12 (approved with a change, 2026-12-21): a bill paid by
      // hand, due on the day of a balance the released app saved (version 1),
      // ticked below its amount before that balance, in an ended legacy
      // month. From the migration, the rest r it left unpaid is an
      // outstanding obligation: owed (in Due) and reserved at once, and B
      // stays the typed balance until it is paid. The legacy month keeps the
      // released app's total (the whole bill, so protected savings are kept,
      // D20), and r, still in the bank, is rollover that the Due reserves.
      const p12 = p12RestOf(t, d, amount);
      if (p12 > 0) {
        movements.push({
          id: `p12:${t.id}:${d}`, kind: "billTick", amount: p12, bank: 0,
          money: dayStart(d), created: dayStart(d), eventIndex: null, auto: true,
          month: acctMonth(d), templateId: t.id, occurrence: d,
        });
        p12Rest.set(monthOf(d), (p12Rest.get(monthOf(d)) ?? 0) + p12);
      } else if (o.status === "paid" && !t.amountVaries && gov?.ans !== true && o.paid < amount && monthOf(d) < rolloverFrom && monthOf(d) < M) {
        const rest = amount - o.paid;
        movements.push({
          id: `legacyRest:${t.id}:${d}`, kind: "billTick", amount: rest, bank: -rest,
          money: dayStart(d), created: dayStart(d), eventIndex: null, auto: true,
          month: acctMonth(d), templateId: t.id, occurrence: d,
          ...(gov ? { d19: { g: gov.K, inside: gov.ans ?? false } } : {}),
        });
        o.paid = amount;
      }
      // D10: a partial payment leaves the rest due unless the amount varies.
      // D19 point 2 (bill answered Yes: "paid, inside the balance: in bills
      // paid (a), not in Due") with point 5 (a later tick's amount replaces
      // the scheduled amount, a = the tick's amount): a Yes-answered bill
      // leaves nothing due, whatever its ticks' amount.
      if (o.status === "skipped") o.remaining = 0;
      else if (o.status === "paid") o.remaining = t.amountVaries || gov?.ans === true ? 0 : pos(amount - o.paid);
      // r4-7 (Q4, the user's ruling of 2026-12-24): once an amount-varies
      // bill's real amount is known, it replaces the scheduled one: paid, the
      // amount paid (the bill is settled by it, D10); a payment entered for a
      // later day, its amount, still owed until that day.
      if (t.amountVaries && o.status === "paid" && gov?.ans !== true) o.real = o.paid;
      else if (t.amountVaries && o.status === "unpaid" && r && !("skipped" in r) && r.amount > 0) {
        o.real = r.amount;
        o.remaining = r.amount;
      }
      bills.push(o);
    }
  }

  // Ticks and payments of occurrences the templates don't have (unknown
  // template, or a day off the schedule) still move money, once (D11).
  for (const k of new Set([...ticksOf.keys(), ...restsOf.keys()])) {
    if (usedKeys.has(k)) continue;
    const ticks = ticksOf.get(k) ?? [];
    const isPay = ticks.length > 0 && ticks[0].event.body.type === "tickPay";
    const r = resolveTicks(k, isPay);
    if (r && !("skipped" in r)) {
      const b = r.counted[0].event.body as Body<"tickPay"> | Body<"tickBill">;
      movements.push(...tickMovements(r, isPay, b.templateId, b.occurrence));
    }
    movements.push(...restMovements(k));
  }

  // --- the other entries ----------------------------------------------
  const laterSpending: LedgerState["laterSpending"] = [];
  const expectedIncome: LedgerState["expectedIncome"] = [];
  const droppedIncome: LedgerState["droppedIncome"] = [];
  const questionIncome: LedgerState["questionIncome"] = [];
  const cardOps: Live[] = [];
  // confirmIncome: the latest confirmation of each one-off income entered ahead.
  const confirmOf = new Map<number, Live>();
  for (const x of byEntered) if (x.event.body.type === "confirmIncome" && !isV1(x.event.enteredAt)) confirmOf.set(x.event.body.eventIndex, x);
  const mv = (x: Live, kind: MoveKind, amount: number, bank: number): Movement => ({
    id: `e${x.index}`, kind, amount, bank, money: x.event.at, created: x.event.enteredAt,
    eventIndex: x.index, auto: false, month: acctMonth(x.event.at.day),
  });
  const pretracking = (x: Live) => x.event.at.day < CARD_TRACKING_START;
  for (const x of live) {
    const b = x.event.body;
    const later = x.event.at.day > today;
    switch (b.type) {
      case "spend": {
        // D19: spending entered ahead for a balance's own day. Yes: done,
        // inside the balance. No: lowers B at the end of its day (in Due on
        // the day itself). Unanswered: a bill still due (in Due and cash(t),
        // never taken from B).
        const gov = later ? null : governEntry(x);
        const d = x.event.at.day;
        if (later) laterSpending.push({ day: d, amount: b.amount, eventIndex: x.index });
        else if (!gov) movements.push(mv(x, "spend", b.amount, -b.amount));
        else if (gov.ans === true) movements.push({ ...mv(x, "spend", b.amount, -b.amount), d19: { g: gov.K, inside: true } });
        else if (gov.ans === false && d < today)
          movements.push({ ...mv(x, "spend", b.amount, -b.amount), money: dayEnd(d), d19: { g: gov.K, inside: false } });
        else laterSpending.push({ day: d, amount: b.amount, eventIndex: x.index });
        break;
      }
      case "cardSpend":
        // AMBIGUITY: later-dated card spending is in Due and in cash(t) too.
        if (later) laterSpending.push({ day: x.event.at.day, amount: b.amount, eventIndex: x.index });
        // Ruling: a card purchase before card tracking began was paid from the bank on its day.
        else if (pretracking(x)) movements.push(mv(x, "spend", b.amount, -b.amount));
        else {
          movements.push(mv(x, "cardSpend", b.amount, 0));
          cardOps.push(x);
        }
        break;
      case "income": {
        // Typed on or after its date confirms it; entered ahead stays expected
        // until confirmIncome, which makes it received at the confirmation's
        // moment (the day it arrived), also when confirmed in a later month.
        // Second round of rulings: never confirmed, it is dropped when its
        // month ends, like pay that never came.
        if (x.event.enteredAt.day >= x.event.at.day) {
          movements.push(mv(x, "income", b.amount, b.amount));
          break;
        }
        const c = confirmOf.get(x.index);
        const d = x.event.at.day;
        // README §8.5 round 3 Q-B (round3-design §2, r3-36): income entered ahead
        // is an entry made when it was entered. Confirmed "Received" for a day by
        // a balance made after the entry (same month), it is inside that balance
        // until D7 is answered ("Was it already in the balance?"): No puts it
        // after; otherwise its money is by that balance (cautious: the bank does
        // not rise). The earliest such balance: inside it, inside every later one.
        const qb = (m: Movement): Movement => {
          if (!c || answerFor([c.index, x.index]) === false) return m;
          const md = c.event.at.day;
          let K: Balance | null = null;
          for (const k of balances)
            if (!k.v1 && k.eventIndex >= 0 && cmpMoment(k.entered, x.event.enteredAt) > 0 && monthOf(k.at.day) === monthOf(md) && k.at.day >= md && (!K || cmpMoment(k.entered, K.entered) < 0)) K = k;
          if (!K) return m;
          return { ...m, money: cmpMoment(m.money, K.at) <= 0 ? m.money : K.at, created: x.event.enteredAt, made: x.event.enteredAt };
        };
        // D19: income entered ahead for a balance's own day. Yes: received,
        // inside the balance. No: waits for its confirmation (new money then).
        // Unanswered: in question, like pay; a later confirmation is
        // cautiously inside the balance until answered (D19 point 5).
        const gov = later ? null : governEntry(x);
        if (gov && gov.ans === true) {
          const amount = c ? (c.event.body as Body<"confirmIncome">).amount : b.amount;
          movements.push({
            ...mv(x, "income", amount, amount), money: dayStart(d), created: gov.K.entered,
            answerIdx: c ? [c.index, x.index] : [x.index], d19: { g: gov.K, inside: true },
          });
        } else if (c && c.event.at.day <= today) {
          const amount = (c.event.body as Body<"confirmIncome">).amount;
          if (!gov) {
            movements.push(qb({ ...mv(c, "income", amount, amount), answerIdx: [c.index, x.index] }));
          } else {
            const inside = gov.ans ?? answerFor([c.index, x.index]) ?? true;
            const money = inside ? dayStart(d) : laterOf(c.event.at, gov.K.at);
            if (money.day <= today) {
              const m: Movement = {
                ...mv(c, "income", amount, amount), money, month: acctMonth(money.day),
                answerIdx: [c.index, x.index], d19: { g: gov.K, inside },
              };
              movements.push(inside ? m : qb(m));
            }
          }
        } else if (gov && gov.ans === undefined) {
          questionIncome.push({ day: d, amount: b.amount, eventIndex: x.index });
        } else if ((monthOf(d) < rolloverFrom || (migratedAt !== null && isV1(x.event.enteredAt) && d < migratedAt.day)) && !later) {
          // Round 3 D3c (MR-90, the user's decision of 2026-12-22): one-off
          // income the released app saved ahead of its day and dated on a day
          // before the update's day counts as received on its date, as that
          // app counted it, also in the update's month (r3-30).
          // §10.3 (D20): a legacy month keeps the released app's rule exactly;
          // its money in counts "one-off income dated in m", and the released
          // app counted income entered ahead on its date without a tick
          // (MR-67). D1 ("one-off income counts once received") never applies
          // to legacy months (§10.5 point 4). Against a version-1 balance of
          // its day, M3 (b) reads it "not in the balance": counted on top.
          // Hand check, seed 20261216 #1528 (JPY): opening −9,919 on Sep 15,
          // legacy September (rolloverFrom 2028-10); "Side gig" 34,320
          // entered Sep 16 for Sep 20, never confirmed: v1(Sep) = 34,320, so
          // V = −9,919 + 34,320 = 24,401 (protected savings S 24,401, R 0).
          if (gov) movements.push({ ...mv(x, "income", b.amount, b.amount), money: laterOf(x.event.at, gov.K.at), d19: { g: gov.K, inside: false } });
          else movements.push(mv(x, "income", b.amount, b.amount));
        } else {
          (monthOf(d) < M ? droppedIncome : expectedIncome).push({ day: d, amount: b.amount, eventIndex: x.index });
        }
        break;
      }
      case "refund":
        if (later) break;
        // AMBIGUITY: a card refund before card tracking began comes back to the bank,
        // like the purchases of that time.
        if (b.to === "bank" || pretracking(x)) movements.push(mv(x, "refundBank", b.amount, b.amount));
        else {
          movements.push(mv(x, "refundCard", b.amount, 0));
          cardOps.push(x);
        }
        break;
      case "cardPayment":
        if (later) break;
        movements.push(mv(x, "cardPayment", b.amount, -b.amount));
        cardOps.push(x);
        break;
      case "cardSet":
        if (!later) cardOps.push(x);
        break;
      case "moveToSavings":
        if (!later) movements.push(mv(x, "move", b.amount, 0));
        break;
      case "takeFromSavings":
        if (!later) movements.push(mv(x, "takeout", b.amount, 0));
        break;
      default:
        // reimport: the same Apple Pay transaction again counts once (a no-op).
        // edit: applied to its target above.
        break;
    }
  }

  // §10: an ended legacy month nothing was entered or ticked in was not
  // tracked by the app before the update, so it added nothing then (its
  // direct deposits and autopay included) and adds nothing now: "every
  // existing Savings figure stays exactly as the user sees it now". D14
  // applies only from rolloverFrom on. Hand check, seed 20261216 #36: set
  // up Dec 31 with 3,502.89 (yen 350,289), direct-deposit salary every two
  // weeks, nothing entered in January, update in February: the app before
  // the update had January untracked, savings 350,289; §10 keeps that.
  for (let i = movements.length - 1; i >= 0; i--) {
    const x = movements[i];
    if (x.auto && x.month < rolloverFrom && x.month < M && !userMonths.has(x.month)) movements.splice(i, 1);
  }

  // --- the card (C), D15, D17 and the card "set" -------------------------
  const card = runCard(cardOps, live, acctMonth, answerFor);

  // --- B and the corrections (D7) -------------------------------------
  const bankMoves = movements.filter((x) => x.bank !== 0);
  /**
   * Is movement x inside balance K (README D22: B⁻(K) counts it, so the
   * correction never counts it again)?
   */
  /**
   * README §8.5 P-1's principle for bank entries (round 3 D3b, r3-28): a
   * plain bank entry stands where the app learns it, never at the
   * scenario's hidden minute. Made on its own day, at the moment it was
   * made (an Apple Pay purchase at its purchase time; a partner's entry
   * when the partner made it): made after a balance that day, it is after
   * it (balanceMoment.isAfterBalance). Typed on a later day for an earlier
   * one, it carries only its day: against a balance it is ordered by day,
   * and on the balance's own day D7 decides by when it was made (below).
   */
  const BANK_KINDS = new Set<string>(["spend", "income", "refundBank", "cardPayment"]);
  const toldAfter = (x: Movement, K: Balance): boolean => {
    const e = x.eventIndex === null || x.auto || !BANK_KINDS.has(x.kind) ? null : s.events[x.eventIndex];
    if (x.made) return cmpMoment(x.money, K.at) > 0 || cmpMoment(x.made, K.entered) > 0;
    if (!e || cmpMoment(x.money, e.at) !== 0) return cmpMoment(x.money, K.at) > 0;
    const method = (e.body as { method?: EntryMethod }).method;
    const made: Moment = method === "applePay" ? e.at : method === "partner" ? (cmpMoment(e.at, e.enteredAt) <= 0 ? e.at : e.enteredAt) : e.enteredAt;
    if (made.day !== e.at.day) return e.at.day > K.at.day;
    // Both as the app orders them: by when each was made (cameAfter).
    return cmpMoment(made, K.entered) > 0;
  };
  const absorbed = (x: Movement, K: Balance): boolean => {
    // D19: an item K's day asked about is inside its governing balance
    // exactly when answered Yes (or its tick is read as inside, point 5);
    // inside it, it is inside every later balance too.
    if (x.d19) {
      if (K === x.d19.g) return x.d19.inside;
      if (x.d19.inside && K.order > x.d19.g.order) return true;
    }
    if (toldAfter(x, K)) return false;
    if (x.auto) {
      if (x.money.day < K.at.day) return true;
      // An automatic item on a balance's own day is governed by D19 above;
      // one no balance of its day asked about cannot reach here with a
      // balance of that day. Kept as before (a deposit in, an autopay not).
      return x.bank > 0;
    }
    if (cmpMoment(x.created, K.entered) <= 0) return true;
    // Created after the balance but dated before it: ambiguous (D7).
    const ans = x.eventIndex === null ? undefined : answerFor(x.answerIdx ?? [x.eventIndex]);
    if (ans !== undefined) return ans;
    // §10.2 M3 (a): created after a version-1 balance and before the
    // migration, unanswered: the released app counted it on top. Under the
    // user's decision of 2026-12-21 (preserve the reconciled balance and the
    // verified facts; the updated rules for derived figures; no incorrect
    // legacy reading kept for compatibility) only money out keeps that
    // reading, which is D7's cautious one as well; money in follows D7's
    // cautious default below (already inside), not the released app's
    // assumption (legacy-balance-cases.md #1620).
    if (K.v1 && migratedAt && cmpMoment(x.created, migratedAt) < 0 && !(x.bank > 0)) return false;
    return x.bank > 0; // cautious: income already in, spending not yet
  };
  // §10.2 M3 (c) and §10.5 (D20, D22 point 5): a balance the released app
  // saved (version 1) is a stored difference until the migration, and its
  // anchor is "B⁻(K) + K's stored difference, with B⁻ read" when the
  // migration runs. So an entry inside K that was deleted after K was saved
  // and before the migration moved B in the released app, and the anchor
  // keeps that: X_K − the deleted entry's bank effect. A delete after the
  // migration follows D22 (B does not move). Hand check, seed 20261216
  // #1566 (USD): Pharmacy 1,803.81 spent Jun 17; version-1 balance 331.75
  // on Jun 30 16:36; the Pharmacy entry deleted at 17:10, before the
  // migration (Jul 1): the released app showed B = 331.75 + 1,803.81 =
  // 2,135.56, and that is the anchor M3 writes.
  const v1Shift = new Map<Balance, number>();
  if (migratedAt && !opts.noV1Anchor) {
    for (const d of visible) {
      if (d.event.body.type !== "delete" || cmpMoment(d.event.enteredAt, migratedAt) >= 0) continue;
      const j = d.event.body.eventIndex;
      const target = s.events[j];
      if (!target || target.body.type === "updateBalance" || META.has(target.body.type)) continue;
      const hit = balances.filter((K) => K.v1 && cmpMoment(target.enteredAt, K.entered) < 0 && cmpMoment(K.entered, d.event.enteredAt) < 0);
      if (!hit.length) continue;
      const inner = replay(s, until, { ignore: new Set([...(opts.ignore ?? []), d.index]), noV1Anchor: true });
      const ms = inner.movements.filter((m) => m.eventIndex === j && m.bank !== 0);
      for (const K of hit) {
        let effect = 0;
        for (const m of ms) {
          const g = m.d19?.g;
          const inside = g && g.eventIndex === K.eventIndex ? m.d19!.inside : cmpMoment(m.money, K.at) <= 0 && !(g && g.order >= K.order && !m.d19!.inside);
          if (inside) effect += m.bank;
        }
        v1Shift.set(K, (v1Shift.get(K) ?? 0) - effect);
      }
    }
  }
  const bankAt = (d: Day): number => {
    let K: Balance | undefined;
    for (const b of balances) if (b.at.day <= d) K = b;
    let total = K ? K.typed + (v1Shift.get(K) ?? 0) : 0;
    for (const x of bankMoves) {
      if (x.money.day > d) continue;
      if (K && absorbed(x, K)) continue;
      total += x.bank;
    }
    return total;
  };
  const flowTo = (d: Day): number => sum(bankMoves.filter((x) => x.money.day <= d).map((x) => x.bank));
  /** Total corrections up to and including day d (as known now). */
  const corrTo = (d: Day): number => bankAt(d) - flowTo(d);
  const B = bankAt(today);

  const corrections = new Map<Month, number>();
  for (let m = startMonth; m <= M; m = nextMonth(m)) {
    const end = m === M ? today : lastDay(m);
    const before = m === startMonth ? 0 : corrTo(lastDay(prevMonth(m)));
    corrections.set(m, corrTo(end) - before);
  }

  // --- goal -------------------------------------------------------------
  const goalEvents = live
    .filter((x) => x.event.body.type === "setGoal")
    .sort((a, b) => cmpMoment(a.event.at, b.event.at) || a.index - b.index);
  const goalOf = (m: Month): number => {
    let g = s.goal;
    for (const x of goalEvents) {
      if (monthOf(x.event.at.day) <= m && x.event.body.type === "setGoal") g = x.event.body.amount;
    }
    return g;
  };

  // --- months: results, kept saving, R, S and U -------------------------
  const setSavings = live
    .filter((x) => x.event.body.type === "setSavings" && x.event.at.day <= today)
    .sort((a, b) => cmpMoment(a.event.at, b.event.at) || a.index - b.index);
  // README D20 point 3 / §10.3: the legacy months are NETTED into one figure
  // V = Σ v1(m), as the released app showed it: a positive V is protected
  // savings, a negative V is Behind (R_legacy). So S = Sx + max(V, 0) and
  // R = Rx + min(V, 0), where Sx and Rx hold everything else (kept saving,
  // moves, D18, the months from rolloverFrom on).
  let Rx = 0;
  let Sx = 0;
  let V = 0;
  let Ub = 0;
  let legacyS = 0;
  const Snow = () => Sx + pos(V);
  const Rnow = () => Rx + Math.min(V, 0);
  const finished: MonthResult[] = [];
  const movesNetUpTo = (m: Month, at: Moment | null): number =>
    sum(
      movements
        .filter((x) => x.month === m && (x.kind === "move" || x.kind === "takeout"))
        .filter((x) => at === null || cmpMoment(x.money, at) <= 0)
        .map((x) => (x.kind === "move" ? x.amount : -x.amount)),
    );
  const bridgeMonth = M < rolloverFrom ? M : rolloverFrom;
  for (let m = startMonth; m <= M; m = nextMonth(m)) {
    if (m === bridgeMonth) legacyS = Snow(); // the savings of the legacy months (§10), for information
    // D18: set the savings TOTAL (S + SaveHeld) to an amount. With SaveHeld =
    // max(0, SaveNow + min(S, 0)) the total is T exactly when S = T − SaveNow
    // (below this month's held saving, S < 0 and the held saving shrinks).
    // The difference to the old S moves to or from R; B does not change.
    // Second round of rulings: released money nets into R, so it first makes
    // up an earlier overspend (R < 0); finished months keep their results.
    for (const [i, x] of setSavings.entries()) {
      if (acctMonth(x.event.at.day) !== m || x.event.body.type !== "setSavings") continue;
      const ignore = new Set<number>([...(opts.ignore ?? []), ...setSavings.slice(i).map((y) => y.index)]);
      const saveNowThen = numbersFrom(replay(s, x.event.at, { ignore, takeoutsDecided: decided })).SaveNow;
      const sNow = Snow() + movesNetUpTo(m, x.event.at);
      const delta = sNow - (x.event.body.amount - saveNowThen);
      Sx -= delta;
      Rx += delta;
    }
    if (m === M) break;
    const a = monthAgg(movements, card, m);
    const corr = corrections.get(m) ?? 0;
    const movesNet = movesNetUpTo(m, null);
    const result = a.income - a.spending - a.billsPaid - a.cardPurchases - a.olderCardPaid - a.cardSetAdjust;
    const legacy = m < rolloverFrom;
    const isCounted = counted(m);
    // A finished month's SaveM counts the income received in it. Pay still
    // in question when the month ends is not income of m (README §3 result),
    // and no saving is ever made from pay that may not have arrived (§3, D14);
    // pay that never came is dropped (D12). §3's "received, expected or in
    // question" is the current month's plan.
    const saveM = Math.min(goalOf(m), a.income);
    // The month's change of B (result + corrections; card purchases are in C)
    // less its net moves, which are in S already.
    const v = result + corr - movesNet;
    let kept = 0;
    let held = 0;
    if (legacy) {
      // §10.3 v1(m) = money in − money out − net moves, netted into V (D20).
      // AMBIGUITY: §10.3 leaves card payments and card sets out of v1(m).
      // Card tracking began Dec 1 2026 and every real budget migrates on or
      // after Dec 17 2026, so a real legacy month has neither; if a scenario
      // has one, its older-debt part stays in v (as for every other month),
      // because leaving it out of every month's figures would break check M
      // (principle 1). Listed for the rules stage.
      V += v;
      // §8.5 P-12: the unpaid rest the month's total counts is still in the
      // bank: rollover, reserved by its Due.
      Rx += p12Rest.get(m) ?? 0;
    } else if (!isCounted) {
      // D14: an unconfirmed automatic-only month. A negative result counts in
      // R (cautious); a positive one is held as U until a balance confirms it.
      if (v > 0) {
        held = v;
        Ub += v;
      }
      else Rx += v;
    } else {
      // R = Σ(result + corrections − net moves − kept); S = Σ kept + Moved.
      kept = Math.min(saveM, pos(result));
      Rx += v - kept;
      Sx += kept;
    }
    Sx += movesNet;
    // Second round of rulings: a negative S at month end (this month's saving
    // taken out but not kept) moves into R: it was spent like any other money.
    const sEnd = Snow();
    if (sEnd < 0) {
      Rx += sEnd;
      Sx -= sEnd;
    }
    finished.push({
      month: m, counted: isCounted, legacy, income: a.income, spending: a.spending, billsPaid: a.billsPaid,
      cardPurchases: a.cardPurchases, olderCardPaid: a.olderCardPaid, cardSetAdjust: a.cardSetAdjust,
      corrections: corr, movesNet, saveM, result, kept, held, R: Rnow(), S: Snow(), U: Ub,
    });
  }
  const S = Snow() + movesNetUpTo(M, null);

  // README D20 point 4: the update-month bridge LB is retired. Protected
  // savings, legacy ones included, are never cash: LB = 0 for every budget.
  const LB = 0;

  return {
    scenario: s, until, today, month: M, startMonth, rolloverFrom, live, balances, movements, pays, bills,
    laterSpending, expectedIncome, droppedIncome, questionIncome, migratedAt, flags, card, counted, goalOf, bankAt, B,
    corrections, finished, R: Rnow(), S, U: Ub, legacyS, LB,
  };
}

/** Months before this follow the §10 legacy rule. A new budget uses D3 from its first month. */
function rolloverFromOf(s: Scenario): Month {
  const startMonth = monthOf(s.start.day);
  return s.rolloverFrom ? maxMonth(s.rolloverFrom, startMonth) : startMonth;
}

const cmpKeys = (a: number[], b: number[]): number => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
};

/**
 * README §8.5 P-1: where a card event falls, from what the app is told:
 * [day, minute within the day (−1 = start, 1440 = end, for an entry typed
 * on another day), rank (purchase, refund, set, payment), when it reached
 * the budget].
 */
function toldCardKey(x: Live): number[] {
  const e = x.event;
  const b = e.body as { type: string; method?: EntryMethod };
  const rank = b.type === "cardSpend" ? 0 : b.type === "refund" ? 1 : b.type === "cardSet" ? 2 : 3;
  // When the app learns the moment: an Apple Pay purchase carries its
  // purchase time; a partner's entry is made on their phone at the earlier
  // of its moment and its arrival; anything else when it was entered.
  const made: Moment =
    b.method === "applePay" ? e.at : b.method === "partner" ? (cmpMoment(e.at, e.enteredAt) <= 0 ? e.at : e.enteredAt) : e.enteredAt;
  const inner = made.day === e.at.day ? made.minute : rank === 0 ? -1 : 1440;
  return [dayNum(e.at.day), inner, rank, dayNum(made.day) * 1440 + made.minute];
}

/** Card owed C with D21 (refunds, payments above what is owed, credits), D17 (cardSet) and D7 for card entries. */
function runCard(
  cardOps: Live[],
  live: Live[],
  acctMonth: (d: Day) => Month,
  answerFor: (idx: readonly number[]) => boolean | undefined,
): CardState {
  // Ruling (D7 for the card): an entry dated before a card "set" but entered
  // after it is ambiguous. Until answered (wasInBalance), a purchase is
  // cautiously NOT in the set (it adds to C after the set).
  // AMBIGUITY: a refund or payment to the card is cautiously already in the
  // set (it does not lower C again), as D7 treats money in.
  // README §8.5 P-1 (approved 2026-12-21): the order within a day uses only
  // what the app is told. An entry made on its own day is at the moment it
  // was made (an Apple Pay purchase at its purchase time; a partner's entry
  // when the partner made it). An entry typed on another day for this one
  // has no time: a purchase counts at the start of the day; a refund to the
  // card, a set and then a payment at its end, in that order. The
  // scenario's real minute of such an entry is never used.
  // A refund or payment typed on another day for a set's own day has no time
  // (the end of its day); entered after the set, it is "dated on" the set's day
  // and, by the ruling above, cautiously in the set: just before it.
  const sets = cardOps.filter((x) => x.event.body.type === "cardSet");
  const noTime = (x: Live) => toldCardKey(x)[1] === 1440;
  const placed = cardOps.map((x) => {
    let after: number[] | null = null;
    let before: number[] | null = null;
    if (x.event.body.type !== "cardSet") {
      for (const K of sets) {
        if (cmpMoment(x.event.enteredAt, K.event.enteredAt) <= 0) continue;
        const sameDayNoTime = x.event.at.day === K.event.at.day && noTime(x);
        if (!sameDayNoTime && cmpKeys(toldCardKey(x), toldCardKey(K)) >= 0) continue;
        const inSet = answerFor([x.index]) ?? x.event.body.type !== "cardSpend";
        if (!inSet && (!after || cmpKeys(toldCardKey(K), after) > 0)) after = toldCardKey(K);
        if (inSet && sameDayNoTime && (!before || cmpKeys(toldCardKey(K), before) > 0)) before = toldCardKey(K);
      }
    }
    const key = after
      ? [...after, 1, ...toldCardKey(x)]
      : before
      ? [...before.slice(0, 2), before[2] - 0.5, ...toldCardKey(x)]
      : [...toldCardKey(x), 0];
    return { x, key };
  });
  const ops = placed
    .sort((a, b) => cmpKeys(a.key, b.key) || a.x.index - b.x.index)
    .map((p) => p.x);
  const answers = live
    .filter((x) => x.event.body.type === "cardExcessIs")
    .sort((a, b) => cmpMoment(a.event.enteredAt, b.event.enteredAt) || a.index - b.index);
  const add = (map: Map<Month, number>, m: Month, v: number) => map.set(m, (map.get(m) ?? 0) + v);

  const run = (answerOf: Map<number, "olderBalance" | "credit">, partOf: Map<number, number> = new Map()): CardState => {
    let C = 0;
    const olderPaid = new Map<Month, number>();
    const setAdjust = new Map<Month, number>();
    const excess: CardState["excess"] = [];
    for (const x of ops) {
      const b = x.event.body;
      const m = acctMonth(x.event.at.day);
      const tracked = x.event.at.day >= CARD_TRACKING_START;
      if (b.type === "cardSpend") {
        C += b.amount;
      } else if (b.type === "refund") {
        C -= b.amount;
      } else if (b.type === "cardPayment") {
        if (!tracked) {
          // README: card payments before tracking do not exist. AMBIGUITY: if
          // one is entered, it is booked as an older card balance paid.
          add(olderPaid, m, b.amount);
          continue;
        }
        const owed = pos(C);
        const extra = pos(b.amount - owed);
        if (extra === 0) {
          C -= b.amount;
          continue;
        }
        const answer = answerOf.get(x.index) ?? null;
        excess.push({ eventIndex: x.index, excess: extra, answer });
        if (answer === "split") {
          // README §8.5 round 3 (P-6, 2026-12-21): "Part of it": that part of the
          // extra was older debt (as olderBalance, for the part, never more than
          // the extra); the rest is a card credit (C < 0).
          const part = Math.min(extra, pos(partOf.get(x.index) ?? 0));
          C -= b.amount - part;
          if (part > 0) add(olderPaid, m, part);
        } else if (answer === "olderBalance") {
          // README D21 point 3: the user confirmed previously untracked debt:
          // the extra is "Older card balance paid" (not spending; it lowers L
          // and the month's result). C = min(C, 0): an earlier credit is kept.
          C -= b.amount - extra;
          add(olderPaid, m, extra);
        } else {
          // README D21 point 3: "credit", or not answered (the default): the
          // extra above the verified debt max(C, 0) is a card credit (C < 0).
          // The payment stays a transfer. (The D15 cautious "older balance"
          // default is withdrawn.)
          C -= b.amount;
        }
      } else if (b.type === "cardSet") {
        // Ruling: a set that raises C is older card debt (it lowers L and the
        // month's result, and is not spending); one that lowers C is new money.
        add(setAdjust, m, b.owed - C);
        C = b.owed;
      }
    }
    return { C, olderPaid, setAdjust, excess };
  };

  // D15 binding. The app asks once, when a payment above what it knows is
  // owed is entered, so an answer belongs to the card payment entered last
  // before it (types.ts: "the last card payment above what was owed"). It
  // applies only if that payment is above what was owed and not answered
  // yet; otherwise it applies to nothing. AMBIGUITY (cautious): an answer is
  // never carried back to an older payment - neither one already answered
  // (it would re-book a "credit" as an older balance) nor an older one left
  // unanswered (a stray "credit" would raise L). Which payments are excess
  // can depend on earlier answers, so iterate.
  const payments = live
    .filter((x) => x.event.body.type === "cardPayment")
    .sort((a, b) => cmpMoment(a.event.enteredAt, b.event.enteredAt) || a.index - b.index);
  const askedFor = (a: Live): Live | undefined => {
    let last: Live | undefined;
    for (const p of payments) {
      const c = cmpMoment(p.event.enteredAt, a.event.enteredAt);
      if (c < 0 || (c === 0 && p.index < a.index)) last = p;
    }
    return last;
  };
  let answerOf = new Map<number, "olderBalance" | "credit">();
  const partOf = new Map<number, number>();
  for (let i = 0; i < 10; i++) {
    const st = run(answerOf, partOf);
    const next = new Map<number, "olderBalance" | "credit">();
    for (const a of answers) {
      if (a.event.body.type !== "cardExcessIs") continue;
      const p = askedFor(a);
      if (!p || next.has(p.index) || !st.excess.some((e) => e.eventIndex === p.index)) continue;
      next.set(p.index, a.event.body.answer as "olderBalance" | "credit");
      if (a.event.body.answer === "split") partOf.set(p.index, a.event.body.part ?? 0);
    }
    const same = next.size === answerOf.size && [...next].every(([k, v]) => answerOf.get(k) === v);
    answerOf = next;
    if (same) return st;
  }
  return run(answerOf, partOf);
}

interface MonthAgg {
  income: number;
  incomeItems: Movement[];
  spendGross: number; // cash/debit spending, before refunds
  refundsBank: number;
  refundsCard: number;
  spending: number; // spendGross − refunds
  billsPaid: number;
  cardPurchases: number;
  olderCardPaid: number;
  cardSetAdjust: number;
  moves: number;
  takeouts: number;
}

function monthAgg(movements: Movement[], card: CardState, m: Month): MonthAgg {
  const ms = movements.filter((x) => x.month === m);
  const tot = (...kinds: MoveKind[]) => sum(ms.filter((x) => kinds.includes(x.kind)).map((x) => x.amount));
  const incomeItems = ms.filter((x) => x.kind === "payTick" || x.kind === "directDeposit" || x.kind === "income");
  const spendGross = tot("spend");
  const refundsBank = tot("refundBank");
  const refundsCard = tot("refundCard");
  return {
    income: sum(incomeItems.map((x) => x.amount)),
    incomeItems,
    spendGross,
    refundsBank,
    refundsCard,
    spending: spendGross - refundsBank - refundsCard,
    billsPaid: tot("billTick", "autoPay"),
    cardPurchases: tot("cardSpend"),
    olderCardPaid: card.olderPaid.get(m) ?? 0,
    cardSetAdjust: card.setAdjust.get(m) ?? 0,
    moves: tot("move"),
    takeouts: tot("takeout"),
  };
}

// ---------------------------------------------------------------------------
// numbersAt
// ---------------------------------------------------------------------------

/** Every number of README §3, §4 and §6 at one moment. */
export function numbersAt(s: Scenario, at: Moment): Numbers {
  return numbersFrom(replay(s, at));
}

export function numbersFrom(st: LedgerState): Numbers {
  const { today, month: M, pays, bills, B, R, S, U, LB, card } = st;
  const C = card.C;
  const agg = monthAgg(st.movements, card, M);

  // --- P (D1) -------------------------------------------------------------
  // Ruling: an occurrence received early, or skipped, does not set P; pay in
  // question (D19) is due today or earlier, so it never does either.
  const openPays = pays.filter((o) => o.status === "open");
  const questionPays = pays.filter((o) => o.status === "inQuestion");
  const futurePayDays = [...new Set(openPays.filter((o) => o.day > today).map((o) => o.day))].sort();
  // P-5 (round 3, README §8.5, decided 2026-12-21; model-changes r3-8): with
  // no repeating pay waiting at all (none to come, none late this month),
  // P is the end of the planning period: max(expected income day, today ⊕
  // 1 month), never past the D23 cap. The expected day is the newest
  // "expectedIncome" setting entered by now; it only lengthens the period.
  const cap13 = addDays(plusMonths(today, 13), -1);
  const noRepeatingPay =
    futurePayDays.length === 0 && !openPays.some((o) => o.day <= today && monthOf(o.day) === M);
  const expectedOn = (() => {
    let on: Day | null = null;
    for (const x of [...st.live].sort((a, b) => cmpMoment(a.event.enteredAt, b.event.enteredAt) || a.index - b.index))
      if (x.event.body.type === "expectedIncome") on = x.event.body.on;
    return on;
  })();
  const planEnd: Day | null = noRepeatingPay
    ? minDayOf(expectedOn && expectedOn > plusMonths(today, 1) ? expectedOn : plusMonths(today, 1), cap13)
    : null;
  const P: Day = planEnd ?? futurePayDays[0] ?? firstDay(nextMonth(M));

  // --- this month's plan figures ------------------------------------------
  const Rcv = agg.income;
  // Round 4 decision 2 (the user's, 2026-12-24; model-changes r4-1): income
  // of this month due before today and not received is overdue. It is in
  // neither Exp (so not in L) nor SaveM, and its share is not held; pay
  // due today is not overdue. Pay in question (D19, P-4 unanswered) is not
  // open, so it is never overdue. Reported on its own (Overdue).
  const isOverdueDay = (d: Day) => monthOf(d) === M && d < today;
  // r4-9 (the user's answer of 2026-12-24): pay answered "No, not in this
  // balance" is overdue too once its day has passed unticked.
  const overduePay = (o: PayOcc) => isOverdueDay(o.day);
  const openThisMonth = openPays.filter((o) => monthOf(o.day) === M && !overduePay(o));
  const ExpRep = sum(openThisMonth.map((o) => o.expected));
  const ExpOneOff = sum(st.expectedIncome.filter((x) => monthOf(x.day) === M && !isOverdueDay(x.day)).map((x) => x.amount));
  const Exp = ExpRep + ExpOneOff;
  // D19 point 4: pay in question (and income entered ahead in question) is
  // in neither Rcv nor Exp, but it counts in the month's pay for SaveM.
  const inQuestionIn = (m: Month) =>
    sum(questionPays.filter((o) => monthOf(o.day) === m).map((o) => o.expected)) +
    sum(st.questionIncome.filter((x) => monthOf(x.day) === m).map((x) => x.amount));
  const billsDueThroughM = sum(bills.filter((o) => monthOf(o.day) <= M).map((o) => o.remaining));
  const laterSpend = sum(st.laterSpending.map((x) => x.amount));
  const Due = billsDueThroughM + laterSpend;
  const SaveM = Math.min(st.goalOf(M), Rcv + Exp + inQuestionIn(M));
  const corrM = st.corrections.get(M) ?? 0;
  const L =
    Rcv + Exp + agg.refundsBank + agg.refundsCard + agg.takeouts + corrM -
    (agg.spendGross + agg.billsPaid + Due + agg.cardPurchases + agg.moves + agg.olderCardPaid + agg.cardSetAdjust) -
    SaveM + R;

  // --- saving shares (rounded cumulatively, ruling) -----------------------
  const scheduledPayDays = [...new Set(pays.filter((o) => o.status !== "skipped").map((o) => o.day))].sort();
  // (Sorted bill days with running totals, so each period's sum is two binary searches.)
  // r4-7 (Q4): an amount-varies bill counts at its real amount once known.
  const periodBills = bills.filter((o) => o.status !== "skipped").map((o) => ({ day: o.day, amount: o.real ?? o.expected })).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const periodCum = [0];
  for (const b of periodBills) periodCum.push(periodCum[periodCum.length - 1] + b.amount);
  /** The first index i in a sorted list with key(i) > d (or ≥ d when strict is false). */
  const firstAfter = <T,>(xs: readonly T[], key: (x: T) => Day, d: Day, strict: boolean): number => {
    let lo = 0;
    let hi = xs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const k = key(xs[mid]);
      if (strict ? k > d : k >= d) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
  /** Bills of a paycheck's own pay period: its day → the day before the next scheduled payday. */
  const billsOfPeriod = (d: Day): number => {
    const ni = firstAfter(scheduledPayDays, (x) => x, d, true);
    const from = firstAfter(periodBills, (b) => b.day, d, false);
    const to = ni < scheduledPayDays.length ? firstAfter(periodBills, (b) => b.day, scheduledPayDays[ni], false) : periodBills.length;
    return to > from ? periodCum[to] - periodCum[from] : 0;
  };
  const isRepeating = (x: Movement) =>
    (x.kind === "payTick" || x.kind === "directDeposit") && st.scenario.pay.some((t) => t.id === x.templateId);
  const openKey = (o: PayOcc) => `open:${o.templateId}:${o.day}`;
  const questionKey = (o: PayOcc) => `question:${o.templateId}:${o.day}`;
  const questionIncomeKey = (x: { eventIndex: number }) => `questionIncome:${x.eventIndex}`;
  const sharesCache = new Map<Month, Map<string, number>>();
  /**
   * The saving share of every income of month m: received income, pay in
   * question (D19: "worked out exactly like received pay, at its scheduled
   * amount"), then expected repeating pay, in date order (pay by its
   * occurrence day, one-off income by its day). share k = round(cum k) −
   * round(cum k−1), where cum k = SaveM × (x1 + … + xk) ÷ (Rcv + expected
   * repeating pay + pay in question), so the shares add up to SaveM exactly
   * when no cap bites. Caps (second round of rulings): each income's share is
   * never more than that income (SaveM can exceed the denominator while
   * one-off income is still expected), and bills come before saving: a
   * repeating paycheck's share is at most what its own pay period's bills
   * leave of it. Order (ruling): money date, pay by its occurrence day,
   * one-off income by arrival, pay first on the same day.
   * AMBIGUITY: remaining ties follow the money date down to the minute:
   * income received (and in question, at the start of its day) comes before
   * pay still expected (its money has moved), and received income on the same
   * day goes in the order its money moved (then by entry). Only then by key.
   * AMBIGUITY (cautious): one-off income entered ahead and in question (D19
   * point 4, "income as pay in question") is in the denominator and holds
   * its share like pay in question.
   */
  const sharesOf = (m: Month): Map<string, number> => {
    const hit = sharesCache.get(m);
    if (hit) return hit;
    const received = m === M ? agg.incomeItems : monthAgg(st.movements, card, m).incomeItems;
    // Round 4 decision 2: overdue income (this month, due before today) has no share.
    const openM = openPays.filter((o) => monthOf(o.day) === m && !overduePay(o));
    const questionM = questionPays.filter((o) => monthOf(o.day) === m);
    const questionIncM = st.questionIncome.filter((x) => monthOf(x.day) === m);
    const rcv = sum(received.map((x) => x.amount));
    const expRep = sum(openM.map((o) => o.expected));
    const expOne = sum(st.expectedIncome.filter((x) => monthOf(x.day) === m && !isOverdueDay(x.day)).map((x) => x.amount));
    const inQ = inQuestionIn(m);
    const saveM = m === M ? SaveM : Math.min(st.goalOf(m), rcv + expRep + expOne + inQ);
    const den = rcv + expRep + inQ;
    const NEVER = { day: "9999-12-31", minute: 0 };
    const items = [
      ...received.map((x) => {
        const rep = isRepeating(x);
        return {
          key: x.id, day: rep ? x.occurrence! : x.money.day, rank: rep ? 0 : 1, money: x.money, entry: x.eventIndex ?? -1,
          amount: x.amount, cap: rep ? Math.min(x.amount, pos(x.amount - billsOfPeriod(x.occurrence!))) : x.amount,
        };
      }),
      ...questionM.map((o) => ({
        key: questionKey(o), day: o.day, rank: 0, money: { day: o.day, minute: 0 }, entry: -1, amount: o.expected,
        cap: Math.min(o.expected, pos(o.expected - billsOfPeriod(o.day))),
      })),
      ...questionIncM.map((x) => ({
        key: questionIncomeKey(x), day: x.day, rank: 1, money: { day: x.day, minute: 0 }, entry: x.eventIndex, amount: x.amount, cap: x.amount,
      })),
      ...openM.map((o) => ({ key: openKey(o), day: o.day, rank: 0, money: NEVER, entry: -1, amount: o.expected, cap: pos(o.expected - billsOfPeriod(o.day)) })),
    ].sort((a, b) =>
      (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) || a.rank - b.rank || cmpMoment(a.money, b.money) || a.entry - b.entry ||
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const out = new Map<string, number>();
    let cum = 0n;
    let prev = 0;
    for (const it of items) {
      cum += BigInt(Math.max(saveM, 0)) * BigInt(it.amount);
      const r = den > 0 && saveM > 0 ? roundDiv(cum, BigInt(den)) : 0;
      out.set(it.key, Math.min(r - prev, it.cap));
      prev = r;
    }
    sharesCache.set(m, out);
    return out;
  };

  // --- the window (D23) -----------------------------------------------------
  // E_min = P ⊕ 1 month; Cap = max(E_min, (today ⊕ 13 months) − 1 day).
  // cash(t) is checked on every day from today to Cap; d* is the latest day
  // with the lowest cash(t); E = max(E_min, d*); H = E + 1 day.
  const Emin = plusMonths(P, 1);
  // P-5: the window is the planning period, and the run goes on two months
  // past it (never past the D23 cap) for the projected gap G.
  const Cap = planEnd ? minDayOf(plusMonths(planEnd, 2), cap13) : maxDay(Emin, cap13);
  // Obligations (unpaid bills and later-dated spending, overdue included) and
  // later pay net of its own month's saving share, each on its day. Spending
  // entered for a day after Cap is in Due but not yet in cash(t) (D23 point 4).
  const dueItems: { day: Day; amount: number }[] = [
    ...bills.filter((o) => o.remaining > 0).map((o) => ({ day: o.day, amount: o.remaining })),
    ...st.laterSpending.map((x) => ({ day: x.day, amount: x.amount })),
  ].filter((x) => x.day <= Cap);
  const payItems = openPays
    .filter((o) => o.day > today && o.day <= Cap)
    .map((o) => ({ day: o.day, amount: o.expected - (sharesOf(monthOf(o.day)).get(openKey(o)) ?? 0) }));
  const delta = new Map<Day, number>();
  const addTo = (d: Day, v: number) => delta.set(d, (delta.get(d) ?? 0) + v);
  let overdue = 0; // dated before today: in every cash(t)
  for (const x of dueItems) {
    if (x.day < today) overdue += x.amount;
    else addTo(x.day, -x.amount);
  }
  for (const p of payItems) addTo(p.day, p.amount);
  // run(t) = cash(t) − base: later pay in (today, t] minus obligations ≤ t.
  const run: { day: Day; amount: number }[] = [];
  let acc = -overdue;
  for (const d of daysFromTo(today, Cap)) {
    acc += delta.get(d) ?? 0;
    run.push({ day: d, amount: acc });
  }
  let low = run[0];
  for (const r of run) if (r.amount <= low.amount) low = r; // ties go to the later day
  const E = planEnd ?? maxDay(Emin, low.day);
  const H = addDays(E, 1);
  const window = run.filter((r) => r.day <= E);

  // DueBeforeP: unpaid bills and later spending dated before P (overdue included).
  const DueBeforeP = sum(dueItems.filter((d) => d.day < P).map((d) => d.amount));
  // Ahead, worked on its own (not from cash(t)): walk the deadlines from P to
  // H − 1 and take how far the running total of later pay (net of its share)
  // less later bills dips below zero.
  let running = 0;
  let dip = 0;
  for (const r of window) {
    if (r.day < P) continue;
    running += delta.get(r.day) ?? 0;
    dip = Math.min(dip, running);
  }
  const Ahead = 0 - dip; // (never −0)

  // --- SaveNow / SaveHeld -------------------------------------------------
  const shares = sharesOf(M);
  // D19: the shares of pay (and income) in question are held now, from the
  // bank, like the shares of income received.
  const sharesReceived =
    sum(agg.incomeItems.map((x) => shares.get(x.id) ?? 0)) +
    sum(questionPays.filter((o) => monthOf(o.day) === M).map((o) => shares.get(questionKey(o)) ?? 0)) +
    sum(st.questionIncome.filter((x) => monthOf(x.day) === M).map((x) => shares.get(questionIncomeKey(x)) ?? 0));
  const cap2 = SaveM + Math.min(L, 0);
  // AMBIGUITY: the third cap is A before any saving, so it also takes off U
  // (and adds LB, which D20 makes 0): the saving never makes anyone short.
  const cap3 = pos(B - pos(C) - pos(S) - U + LB - DueBeforeP - Ahead);
  const SaveNow = pos(Math.min(sharesReceived, cap2, cap3));
  const SaveHeld = pos(SaveNow + Math.min(S, 0));
  // Round 4 decision 3 (the user's, 2026-12-24; model-changes r4-2): the
  // saving is never let go because of overspending. The shares held that
  // the caps (L, and A before saving) could not fund stay held in A: the
  // unfunded part, SaveBehind. Funded = SaveNow (the cap-limited saving),
  // the only part in the Savings total.
  const SaveBehind = pos(sharesReceived - SaveNow);

  // --- cash(t), A, Short, most, run-out ---------------------------------
  // cash(t) = B − SaveHeld − SaveBehind − max(C,0) − max(S,0) − U + LB
  //         + expected pay in (today, t], net of its share − unpaid bills and later spending ≤ t
  const base = B - SaveHeld - SaveBehind - pos(C) - pos(S) - U + LB;
  const cash = window.map((r) => ({ day: r.day, amount: base + r.amount }));
  const A = Math.min(...cash.map((c) => c.amount)); // = base + run(d*) = m*
  const Short = pos(-A);
  const most = pos(Math.min(L, A));
  let runOut: Numbers["runOut"] = null;
  if (B < 0) runOut = "overdrawn";
  else runOut = cash.find((c) => c.amount < 0)?.day ?? null;
  // P-5: G = max(0, max(0, −lowest cash(t) in (P, P ⊕ 2 months]) − Short).
  const after = run.filter((r) => planEnd !== null && r.day > planEnd).map((r) => base + r.amount);
  const G = after.length ? pos(pos(-Math.min(...after)) - Short) : 0;

  return { B, Rcv, Exp, Due, C, SaveM, SaveNow, SaveHeld, SaveBehind, S, R, L, P, H, DueBeforeP, Ahead, A, Short, cash, most, runOut, U, LB, G };
}

// ---------------------------------------------------------------------------
// The two balance checks
// ---------------------------------------------------------------------------

/** Check M: B + Exp − (L + Due + SaveM + S + C + U); 0 when it holds. */
export const checkM = (n: Numbers): number => n.B + n.Exp - (n.L + n.Due + n.SaveM + n.S + n.C + n.U);
/**
 * Check H: B − (A + DueBeforeP + Ahead + SaveHeld + SaveBehind + max(C,0) + max(S,0) + U − LB);
 * 0 when it holds. numbersFrom takes A as min cash(t) and works DueBeforeP and
 * Ahead out on their own, so this is a real check, not an identity. Round 4
 * decision 3: the unfunded saving (SaveBehind) is held in A too.
 */
export const checkH = (n: Numbers): number =>
  n.B - (n.A + n.DueBeforeP + n.Ahead + n.SaveHeld + n.SaveBehind + pos(n.C) + pos(n.S) + n.U - n.LB);

// ---------------------------------------------------------------------------
// P1 support: L from its own definition, and the §6 identity
// ---------------------------------------------------------------------------

/** The terms of README §4.1, each summed from the ledger's raw movements (not from numbersFrom). */
export interface PlanL {
  Rcv: number;
  Exp: number;
  refunds: number;
  takeouts: number;
  corrections: number;
  spending: number; // gross cash/debit spending (refunds are their own term)
  billsPaid: number;
  Due: number;
  cardPurchases: number;
  moves: number;
  olderCardPaid: number;
  /** a card "set" that raises C is older card debt and lowers L (ruling); one that lowers C is new money */
  cardSetAdjust: number;
  SaveM: number;
  R: number;
  L: number;
}

/**
 * README §4.1, worked from the state's movements one by one:
 *   L = Rcv + Exp + refunds + take-outs + corrections(M)
 *       − (spending + bills paid + Due + card purchases + moves into savings + older card balance paid)
 *       − SaveM + R
 * (plus the card-set ruling). corrections(M) is worked as the change of B over
 * the month less the month's bank movements: B − B(end of last month) − Σ bank
 * effects of this month's movements (the start month starts from 0).
 */
export function planL(st: LedgerState): PlanL {
  const M = st.month;
  const p = { Rcv: 0, refunds: 0, takeouts: 0, spending: 0, billsPaid: 0, cardPurchases: 0, moves: 0 };
  let bankFlow = 0;
  for (const x of st.movements) {
    if (x.month !== M || x.money.day > st.today) continue;
    bankFlow += x.bank;
    switch (x.kind) {
      case "payTick":
      case "directDeposit":
      case "income":
        p.Rcv += x.amount;
        break;
      case "refundBank":
      case "refundCard":
        p.refunds += x.amount;
        break;
      case "takeout":
        p.takeouts += x.amount;
        break;
      case "spend":
        p.spending += x.amount;
        break;
      case "billTick":
      case "autoPay":
        p.billsPaid += x.amount;
        break;
      case "cardSpend":
        p.cardPurchases += x.amount;
        break;
      case "move":
        p.moves += x.amount;
        break;
      case "cardPayment":
        break; // a transfer: in B only
    }
  }
  const bPrev = M === st.startMonth ? 0 : st.bankAt(lastDay(prevMonth(M)));
  const corrections = st.B - bPrev - bankFlow;
  // Round 4 decision 2: overdue income (due before today, not received) is not still to come.
  let Exp = 0;
  for (const o of st.pays) if (o.status === "open" && monthOf(o.day) === M && !(o.day < st.today)) Exp += o.expected;
  for (const x of st.expectedIncome) if (monthOf(x.day) === M && !(x.day < st.today)) Exp += x.amount;
  let Due = 0;
  for (const o of st.bills) if (monthOf(o.day) <= M) Due += o.remaining;
  for (const x of st.laterSpending) Due += x.amount;
  const olderCardPaid = st.card.olderPaid.get(M) ?? 0;
  const cardSetAdjust = st.card.setAdjust.get(M) ?? 0;
  // README §3 SaveM: pay (and income entered ahead) in question counts too (D19).
  let inQuestion = 0;
  for (const o of st.pays) if (o.status === "inQuestion" && monthOf(o.day) === M) inQuestion += o.expected;
  for (const x of st.questionIncome) if (monthOf(x.day) === M) inQuestion += x.amount;
  const SaveM = Math.min(st.goalOf(M), p.Rcv + Exp + inQuestion);
  const L =
    p.Rcv + Exp + p.refunds + p.takeouts + corrections -
    (p.spending + p.billsPaid + Due + p.cardPurchases + p.moves + olderCardPaid + cardSetAdjust) -
    SaveM + st.R;
  return { ...p, Exp, corrections, Due, olderCardPaid, cardSetAdjust, SaveM, R: st.R, L };
}

/** P1: n.L − L recomputed from README §4.1 (planL); 0 when it holds. */
export const checkL = (n: Numbers, st: LedgerState): number => n.L - planL(st).L;

/**
 * P1: README §6, L − A = Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveHeld − SaveBehind)
 * − min(S, 0) + max(−C, 0), as a gap (0 when it holds). Subtracting check H
 * from check M also leaves − LB, which the §6 text leaves out (README D20
 * point 4: LB = 0 for every budget); U cancels. Round 4 decision 3: the
 * unfunded saving SaveBehind is held in A as in L.
 */
export const checkSixIdentity = (n: Numbers): number =>
  n.L - n.A -
  (n.Exp - (n.Due - n.DueBeforeP - n.Ahead) - (n.SaveM - n.SaveHeld - n.SaveBehind) - Math.min(n.S, 0) + pos(-n.C) - n.LB);

export type { BillTemplate, PayTemplate };
