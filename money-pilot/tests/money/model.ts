// The INDEPENDENT reference model (the oracle) of the money rules.
//
// Written only from docs/money-rules/README.md (rules v3, approved
// 2026-12-16, with the "Rulings from the first framework run", its "Second
// round of rulings", U and LB) and tests/money/types.ts. It never imports app code and never reads the app's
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
const maxMonth = (a: Month, b: Month): Month => (a > b ? a : b);

/** Compare two moments: negative, 0 or positive. */
export function cmpMoment(a: Moment, b: Moment): number {
  if (a.day !== b.day) return a.day < b.day ? -1 : 1;
  return a.minute - b.minute;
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
        days.push(clampedDay(m, r.day));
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
}

export interface Balance {
  typed: number;
  at: Moment;
  entered: Moment;
  eventIndex: number; // -1 for the opening balance
}

export interface PayOcc {
  templateId: string;
  day: Day;
  expected: number;
  directDeposit: boolean;
  /** received: ticked or direct deposit; open: not yet (expected, late or due today); */
  status: "received" | "open" | "skipped" | "dropped";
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
  excess: { eventIndex: number; excess: number; answer: "olderBalance" | "credit" | null }[];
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
  /** legacy savings at the update (§10), before the update month's changes */
  legacyS: number;
  /** the update-month legacy bridge (§10) */
  LB: number;
}

/** An event the rules refuse: it is ignored and recorded here. */
export interface Flag {
  /** ruling: a take-out larger than the Savings total (max(S, 0) + SaveHeld) is refused */
  kind: "takeoutRefused";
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
}

/** README §3 ruling (D9): the Savings total = max(S, 0) + SaveHeld; only that can be taken out. */
export const savingsTotal = (n: Pick<Numbers, "S" | "SaveHeld">): number => Math.max(n.S, 0) + n.SaveHeld;

type Live = { index: number; event: Event };
type Body<T extends EventBody["type"]> = Extract<EventBody, { type: T }>;

/** Events that are answers, edits or settings, not entries of money (D14 "entry the user made"). */
const META = new Set<EventBody["type"]>([
  "delete", "wasInBalance", "cardExcessIs", "tickConflictIs", "reimport", "editTemplate", "setGoal",
]);

// ---------------------------------------------------------------------------
// replay
// ---------------------------------------------------------------------------

/**
 * The ledger after every event entered at or before `until`. An event
 * entered later does not exist yet; an event entered in time but dated after
 * `until`'s day is a later-dated entry.
 */
export function replay(s: Scenario, until: Moment, opts: ReplayOptions = {}): LedgerState {
  validateScenario(s);
  const today = until.day;
  const M = monthOf(today);
  const startDay = s.start.day;
  const startMonth = monthOf(startDay);
  const rolloverFrom = rolloverFromOf(s);
  const acctMonth = (d: Day): Month => maxMonth(monthOf(d), startMonth);

  // --- visible, live events -------------------------------------------
  const visible = s.events
    .map((event, index) => ({ index, event }))
    .filter((x) => cmpMoment(x.event.enteredAt, until) <= 0 && !opts.ignore?.has(x.index) && !opts.takeoutsDecided?.has(x.index));
  const deleted = new Set<number>();
  for (const x of visible) if (x.event.body.type === "delete") deleted.add(x.event.body.eventIndex);
  let live = visible.filter((x) => !deleted.has(x.index) && x.event.body.type !== "delete");

  // --- take-outs above the Savings total are refused (ruling) -------------
  // Each take-out is checked when it is made (the later of its date and its
  // entry, as known at `until`), against the Savings total max(S, 0) +
  // SaveHeld with every earlier accepted take-out in, and itself and the
  // take-outs checked after it left out. A refused one is ignored and flagged.
  const flags: Flag[] = [];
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
  const balances: Balance[] = [{ typed: s.openingBalance, at: s.start, entered: s.start, eventIndex: -1 }];
  for (const x of live) {
    const b = x.event.body;
    if (b.type === "updateBalance" && x.event.at.day <= today) {
      balances.push({ typed: b.typed, at: x.event.at, entered: x.event.enteredAt, eventIndex: x.index });
    }
  }
  balances.sort((a, b) => cmpMoment(a.at, b.at) || cmpMoment(a.entered, b.entered) || a.eventIndex - b.eventIndex);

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
    if (b.occurrence < startDay) continue;
    const k = `${b.templateId}|${b.occurrence}`;
    push(b.type === "skip" ? skipsOf : b.type === "payRest" ? restsOf : ticksOf, k, x);
  }
  const tickAmount = (x: Live) => (x.event.body as Body<"tickPay"> | Body<"tickBill">).amount;
  /** Who ticked: the partner's entries are the other person (D11). */
  const personOf = (x: Live): "self" | "partner" =>
    (x.event.body as { method?: EntryMethod }).method === "partner" ? "partner" : "self";
  type Ticked = { amount: number; counted: Live[]; ticks: Live[] };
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
  const resolveTicks = (k: string, isPay: boolean, before?: Live, movedBy?: Moment): { skipped: true } | Ticked | null => {
    const inTime = (t: Live) => !before || laterFirst(t, before) < 0;
    const ticks = (ticksOf.get(k) ?? []).filter((t) => inTime(t) && (!movedBy || cmpMoment(t.event.at, movedBy) <= 0));
    const lastSkip = (skipsOf.get(k) ?? []).filter(inTime).at(-1);
    const considered = lastSkip ? ticks.filter((t) => laterFirst(t, lastSkip) > 0) : ticks;
    if (considered.length === 0) return lastSkip ? { skipped: true } : null;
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
    return { amount: chosen.amount, counted: chosen.counted, ticks: considered };
  };
  /**
   * D7: a tick of an occurrence due before a balance's moment, made after that
   * balance, moved money on the due day (and is then ambiguous: see absorbed).
   */
  const tickMoney = (x: Live, occurrence: Day): Moment => {
    const due: Moment = { day: occurrence, minute: 0 };
    const afterBalance = balances.some(
      (K) => cmpMoment(due, K.at) < 0 && cmpMoment(K.entered, x.event.enteredAt) < 0,
    );
    return afterBalance ? due : x.event.at;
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
    const r = resolveTicks(k, isPay, edit, edit.event.enteredAt);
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
      v = { amount: b.amount ?? v.amount, rhythm: b.day !== undefined ? { kind: "monthly", day: b.day } : v.rhythm };
    }
    return v;
  };
  /** Occurrences of a template in [from, to], from the first day of use on (pre-start ones are history). */
  const templateOccs = (t: PayTemplate | BillTemplate, isPay: boolean, from: Day, to: Day): { day: Day; amount: number }[] => {
    const base = maxDay(t.from, startDay);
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
      if (b.occurrence < startDay) continue;
      const mm = tickMoney(x, b.occurrence);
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

  // --- occurrences ------------------------------------------------------
  const windowEnd = addDays(today, 400);
  const movements: Movement[] = [];
  const pays: PayOcc[] = [];
  const bills: BillOcc[] = [];
  const usedKeys = new Set<string>();
  /**
   * The money moved by the counted ticks of an occurrence (dated today or
   * earlier): pay is one movement of the resolved amount; a bill is one
   * movement per counted tick (the same person's payments add up). A D7
   * answer on any tick of the other person applies too (same payment).
   */
  const tickMovements = (r: Ticked, isPay: boolean, templateId: string, occurrence: Day): Movement[] => {
    const out: Movement[] = [];
    const one = (tk: Live, amount: number, answerIdx: number[]) => {
      const money = tickMoney(tk, occurrence);
      if (money.day > today) return; // a tick dated after today does not count yet
      out.push({
        id: `e${tk.index}`, kind: isPay ? "payTick" : "billTick", amount, bank: isPay ? amount : -amount,
        money, created: tk.event.enteredAt, eventIndex: tk.index, answerIdx,
        auto: false, month: acctMonth(money.day), templateId, occurrence,
      });
    };
    if (isPay) one(r.counted[0], r.amount, r.ticks.map((t) => t.index));
    else
      for (const tk of r.counted)
        one(tk, tickAmount(tk), [tk.index, ...r.ticks.filter((x) => personOf(x) !== personOf(tk)).map((x) => x.index)]);
    return out;
  };
  const restMovements = (k: string): Movement[] =>
    (restsOf.get(k) ?? [])
      .filter((x) => x.event.at.day <= today)
      .map((x) => {
        const b = x.event.body as Body<"payRest">;
        // AMBIGUITY: a payment of the rest moves money on its own date (D7 as for any spending).
        return {
          id: `e${x.index}`, kind: "billTick" as const, amount: b.amount, bank: -b.amount, money: x.event.at,
          created: x.event.enteredAt, eventIndex: x.index, auto: false, month: acctMonth(x.event.at.day),
          templateId: b.templateId, occurrence: b.occurrence,
        };
      });

  for (const t of s.pay) {
    for (const { day: d, amount } of templateOccs(t, true, startDay, windowEnd)) {
      const k = `${t.id}|${d}`;
      usedKeys.add(k);
      const o: PayOcc = { templateId: t.id, day: d, expected: amount, directDeposit: t.directDeposit, status: "open", received: 0 };
      const r = resolveTicks(k, true);
      if (r && "skipped" in r) {
        o.status = "skipped";
      } else if (r) {
        const ms = tickMovements(r, true, t.id, d);
        if (ms.length > 0) {
          o.status = "received";
          o.received = r.amount;
          o.money = ms[0].money;
          movements.push(...ms);
        }
        // a tick dated after today does not count yet: the occurrence stays open
      }
      if (o.status === "open" && t.directDeposit && d <= today) {
        // D14: deposits are never dropped; an unconfirmed automatic-only
        // month holds its positive result as U instead (month loop below).
        o.status = "received";
        o.received = amount;
        o.money = { day: d, minute: 0 };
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
    for (const { day: d, amount } of templateOccs(t, false, startDay, windowEnd)) {
      const k = `${t.id}|${d}`;
      usedKeys.add(k);
      const o: BillOcc = {
        templateId: t.id, day: d, expected: amount, autoPay: t.autoPay, amountVaries: t.amountVaries,
        status: "unpaid", paid: 0, remaining: amount,
      };
      const r = resolveTicks(k, false);
      const rests = restMovements(k);
      if (r && "skipped" in r) {
        o.status = "skipped";
      }
      // Several payments toward one occurrence add up (rulings: paying the
      // rest, and ticks by the same person).
      for (const m of [...(r && !("skipped" in r) ? tickMovements(r, false, t.id, d) : []), ...rests]) {
        movements.push(m);
        o.paid += m.amount;
        if (o.status === "unpaid") {
          o.status = "paid";
          o.money = m.money;
        }
      }
      if (o.status === "unpaid" && t.autoPay && d <= today) {
        o.status = "paid";
        o.paid = amount;
        o.money = { day: d, minute: 0 };
        movements.push({
          id: `ap:${t.id}:${d}`, kind: "autoPay", amount, bank: -amount,
          money: o.money, created: o.money, eventIndex: null, auto: true,
          month: acctMonth(d), templateId: t.id, occurrence: d,
        });
      }
      // §10 (README: "Finished months before rolloverFrom keep the legacy
      // rule", "every existing Savings figure stays exactly as the user sees
      // it now"; second-round ruling: legacy v is counted "as the app counted
      // them before"): the app before the update counted a bill of an ended
      // month as spent in that month whether it was ticked or not. So in an
      // ended legacy month a bill left unpaid is spent on its day there, and
      // D8 (still owed later) applies only from rolloverFrom on. Hand check,
      // seed 20261216 #50: opening 351.82 on Oct 26, Electric 164.25 due
      // Oct 30 never ticked, update in December, read Nov 1: the app before
      // the update showed savings 351.82 − 164.25 = 187.57 and nothing owed;
      // §10 keeps exactly that (S 187.57, Due 0 for October, B 187.57).
      if (o.status === "unpaid" && monthOf(d) < rolloverFrom && monthOf(d) < M) {
        o.status = "paid";
        o.paid = amount;
        o.money = { day: d, minute: 0 };
        movements.push({
          id: `legacy:${t.id}:${d}`, kind: "billTick", amount, bank: -amount,
          money: o.money, created: o.money, eventIndex: null, auto: true,
          month: acctMonth(d), templateId: t.id, occurrence: d,
        });
      }
      // D10: a partial payment leaves the rest due unless the amount varies.
      if (o.status === "skipped") o.remaining = 0;
      else if (o.status === "paid") o.remaining = t.amountVaries ? 0 : pos(amount - o.paid);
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
  const cardOps: Live[] = [];
  // confirmIncome: the latest confirmation of each one-off income entered ahead.
  const confirmOf = new Map<number, Live>();
  for (const x of byEntered) if (x.event.body.type === "confirmIncome") confirmOf.set(x.event.body.eventIndex, x);
  const mv = (x: Live, kind: MoveKind, amount: number, bank: number): Movement => ({
    id: `e${x.index}`, kind, amount, bank, money: x.event.at, created: x.event.enteredAt,
    eventIndex: x.index, auto: false, month: acctMonth(x.event.at.day),
  });
  const pretracking = (x: Live) => x.event.at.day < CARD_TRACKING_START;
  for (const x of live) {
    const b = x.event.body;
    const later = x.event.at.day > today;
    switch (b.type) {
      case "spend":
        if (later) laterSpending.push({ day: x.event.at.day, amount: b.amount, eventIndex: x.index });
        else movements.push(mv(x, "spend", b.amount, -b.amount));
        break;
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
        if (c && c.event.at.day <= today) {
          const amount = (c.event.body as Body<"confirmIncome">).amount;
          movements.push({ ...mv(c, "income", amount, amount), answerIdx: [c.index, x.index] });
        } else {
          (monthOf(x.event.at.day) < M ? droppedIncome : expectedIncome).push({ day: x.event.at.day, amount: b.amount, eventIndex: x.index });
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
  const absorbed = (x: Movement, K: Balance): boolean => {
    if (cmpMoment(x.money, K.at) > 0) return false;
    if (x.auto) {
      if (x.money.day < K.at.day) return true;
      // AMBIGUITY: an automatic item due on the balance's own day may or may
      // not be in the typed balance (D6 asks). Cautious default: a direct
      // deposit is already in, an autopay is not yet.
      return x.bank > 0;
    }
    if (cmpMoment(x.created, K.entered) <= 0) return true;
    // Created after the balance but dated before it: ambiguous (D7).
    const ans = x.eventIndex === null ? undefined : answerFor(x.answerIdx ?? [x.eventIndex]);
    if (ans !== undefined) return ans;
    return x.bank > 0; // cautious: income already in, spending not yet
  };
  const bankAt = (d: Day): number => {
    let K: Balance | undefined;
    for (const b of balances) if (b.at.day <= d) K = b;
    let total = K ? K.typed : 0;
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
  let Rb = 0;
  let Sb = 0;
  let Ub = 0;
  let legacyS = 0;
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
    if (m === bridgeMonth) legacyS = Sb; // the savings of the legacy months (§10)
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
      const sNow = Sb + movesNetUpTo(m, x.event.at);
      const delta = sNow - (x.event.body.amount - saveNowThen);
      Sb -= delta;
      Rb += delta;
    }
    if (m === M) break;
    const a = monthAgg(movements, card, m);
    const corr = corrections.get(m) ?? 0;
    const movesNet = movesNetUpTo(m, null);
    const result = a.income - a.spending - a.billsPaid - a.cardPurchases - a.olderCardPaid - a.cardSetAdjust;
    const legacy = m < rolloverFrom;
    const isCounted = counted(m);
    const saveM = Math.min(goalOf(m), a.income);
    // The month's change of B (result + corrections; card purchases are in C)
    // less its net moves, which are in S already.
    const v = result + corr - movesNet;
    let kept = 0;
    let held = 0;
    if (legacy) {
      // §10 legacy rule (second round of rulings): v = result + corrections −
      // net moves, as the app counted them before; a positive v is protected
      // savings, a negative one is Behind. AMBIGUITY: D14 does not apply to
      // the frozen past.
      if (v > 0) Sb += v;
      else Rb += v;
    } else if (!isCounted) {
      // D14: an unconfirmed automatic-only month. A negative result counts in
      // R (cautious); a positive one is held as U until a balance confirms it.
      if (v > 0) {
        held = v;
        Ub += v;
      }
      else Rb += v;
    } else {
      // R = Σ(result + corrections − net moves − kept); S = Σ kept + Moved.
      kept = Math.min(saveM, pos(result));
      Rb += v - kept;
      Sb += kept;
    }
    Sb += movesNet;
    // Second round of rulings: a negative S at month end (this month's saving
    // taken out but not kept) moves into R: it was spent like any other money.
    if (Sb < 0) {
      Rb += Sb;
      Sb = 0;
    }
    finished.push({
      month: m, counted: isCounted, legacy, income: a.income, spending: a.spending, billsPaid: a.billsPaid,
      cardPurchases: a.cardPurchases, olderCardPaid: a.olderCardPaid, cardSetAdjust: a.cardSetAdjust,
      corrections: corr, movesNet, saveM, result, kept, held, R: Rb, S: Sb, U: Ub,
    });
  }
  const S = Sb + movesNetUpTo(M, null);

  // §10 bridge: in the month of the update, until the first payday received
  // from rolloverFrom on, the legacy savings count as cash, as they did before.
  // AMBIGUITY: only what is left of them counts (moves in are new savings,
  // take-outs and a lower D18 amount use them up first); a month read before
  // rolloverFrom (the old version) is treated like the update month.
  const isPayTemplate = (id?: string) => s.pay.some((t) => t.id === id);
  const paydayReceived = movements.some(
    (x) => (x.kind === "payTick" || x.kind === "directDeposit") && isPayTemplate(x.templateId) &&
      x.money.day >= firstDay(rolloverFrom) && x.money.day <= today,
  );
  const LB = rolloverFrom > startMonth && M <= rolloverFrom && !paydayReceived ? pos(Math.min(legacyS, S)) : 0;

  return {
    scenario: s, until, today, month: M, startMonth, rolloverFrom, live, balances, movements, pays, bills,
    laterSpending, expectedIncome, droppedIncome, flags, card, counted, goalOf, bankAt, B, corrections, finished, R: Rb, S, U: Ub,
    legacyS, LB,
  };
}

/** Months before this follow the §10 legacy rule. A new budget uses D3 from its first month. */
function rolloverFromOf(s: Scenario): Month {
  const startMonth = monthOf(s.start.day);
  return s.rolloverFrom ? maxMonth(s.rolloverFrom, startMonth) : startMonth;
}

/** Card owed C with D15 (excess payments), D17 (cardSet) and D7 for card entries. */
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
  const sets = cardOps.filter((x) => x.event.body.type === "cardSet");
  const placed = cardOps.map((x) => {
    let after: Moment | null = null;
    if (x.event.body.type !== "cardSet") {
      for (const K of sets) {
        if (cmpMoment(x.event.at, K.event.at) >= 0 || cmpMoment(x.event.enteredAt, K.event.enteredAt) <= 0) continue;
        const inSet = answerFor([x.index]) ?? x.event.body.type !== "cardSpend";
        if (!inSet && (!after || cmpMoment(K.event.at, after) > 0)) after = K.event.at;
      }
    }
    return { x, key: after ?? x.event.at, rank: after ? 1 : 0 };
  });
  const ops = placed
    .sort((a, b) => cmpMoment(a.key, b.key) || a.rank - b.rank || a.x.index - b.x.index)
    .map((p) => p.x);
  const answers = live
    .filter((x) => x.event.body.type === "cardExcessIs")
    .sort((a, b) => cmpMoment(a.event.enteredAt, b.event.enteredAt) || a.index - b.index);
  const add = (map: Map<Month, number>, m: Month, v: number) => map.set(m, (map.get(m) ?? 0) + v);

  const run = (answerOf: Map<number, "olderBalance" | "credit">): CardState => {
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
        if (answer === "credit") {
          C -= b.amount; // the extra is a credit on the card
        } else {
          // olderBalance, or not answered yet (cautious): the money has left
          // the bank, it is not credit and not spending.
          C -= b.amount - extra;
          add(olderPaid, m, extra);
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
  for (let i = 0; i < 10; i++) {
    const st = run(answerOf);
    const next = new Map<number, "olderBalance" | "credit">();
    for (const a of answers) {
      if (a.event.body.type !== "cardExcessIs") continue;
      const p = askedFor(a);
      if (!p || next.has(p.index) || !st.excess.some((e) => e.eventIndex === p.index)) continue;
      next.set(p.index, a.event.body.answer);
    }
    const same = next.size === answerOf.size && [...next].every(([k, v]) => answerOf.get(k) === v);
    answerOf = next;
    if (same) return st;
  }
  return run(answerOf);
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

  // --- P and H (D1, D2) -------------------------------------------------
  // Ruling: an occurrence received early, or skipped, does not set P.
  const openPays = pays.filter((o) => o.status === "open");
  const futurePayDays = [...new Set(openPays.filter((o) => o.day > today).map((o) => o.day))].sort();
  const nm1 = firstDay(nextMonth(M));
  let P: Day;
  let H: Day;
  if (futurePayDays.length > 0) {
    P = futurePayDays[0];
    const nextMonthFirst = futurePayDays.find((d) => d >= nm1) ?? P;
    const afterP = futurePayDays.find((d) => d > P) ?? P;
    H = maxDay(nextMonthFirst, afterP);
  } else {
    P = nm1;
    H = P;
  }

  // --- this month's plan figures ------------------------------------------
  const Rcv = agg.income;
  const openThisMonth = openPays.filter((o) => monthOf(o.day) === M);
  const ExpRep = sum(openThisMonth.map((o) => o.expected));
  const ExpOneOff = sum(st.expectedIncome.filter((x) => monthOf(x.day) === M).map((x) => x.amount));
  const Exp = ExpRep + ExpOneOff;
  const billsDueThroughM = sum(bills.filter((o) => monthOf(o.day) <= M).map((o) => o.remaining));
  const laterSpend = sum(st.laterSpending.map((x) => x.amount));
  const Due = billsDueThroughM + laterSpend;
  const SaveM = Math.min(st.goalOf(M), Rcv + Exp);
  const corrM = st.corrections.get(M) ?? 0;
  const L =
    Rcv + Exp + agg.refundsBank + agg.refundsCard + agg.takeouts + corrM -
    (agg.spendGross + agg.billsPaid + Due + agg.cardPurchases + agg.moves + agg.olderCardPaid + agg.cardSetAdjust) -
    SaveM + R;

  // --- saving shares (rounded cumulatively, ruling) -----------------------
  const scheduledPayDays = [...new Set(pays.filter((o) => o.status !== "skipped").map((o) => o.day))].sort();
  /** Bills of a paycheck's own pay period: its day → the day before the next scheduled payday. */
  const billsOfPeriod = (d: Day): number => {
    const next = scheduledPayDays.find((x) => x > d);
    return sum(
      bills.filter((o) => o.status !== "skipped" && o.day >= d && (next === undefined || o.day < next)).map((o) => o.expected),
    );
  };
  const isRepeating = (x: Movement) =>
    (x.kind === "payTick" || x.kind === "directDeposit") && st.scenario.pay.some((t) => t.id === x.templateId);
  const openKey = (o: PayOcc) => `open:${o.templateId}:${o.day}`;
  const sharesCache = new Map<Month, Map<string, number>>();
  /**
   * The saving share of every income of month m: received income, then
   * expected repeating pay, in date order (pay by its occurrence day, one-off
   * income by its day). share k = round(cum k) − round(cum k−1), where
   * cum k = SaveM × (x1 + … + xk) ÷ (Rcv + expected repeating pay), so the
   * shares add up to SaveM exactly when no cap bites. Caps (second round of
   * rulings): each income's share is never more than that income (SaveM can
   * exceed the denominator while one-off income is still expected), and bills
   * come before saving: a repeating paycheck's share is at most what its own
   * pay period's bills leave of it. Order (ruling): money date, pay by its
   * occurrence day, one-off income by arrival, pay first on the same day.
   * AMBIGUITY: remaining ties follow the money date down to the minute:
   * income received comes before pay still expected (its money has moved),
   * and received income on the same day goes in the order its money moved
   * (then by entry). Only then by key.
   */
  const sharesOf = (m: Month): Map<string, number> => {
    const hit = sharesCache.get(m);
    if (hit) return hit;
    const received = m === M ? agg.incomeItems : monthAgg(st.movements, card, m).incomeItems;
    const openM = openPays.filter((o) => monthOf(o.day) === m);
    const rcv = sum(received.map((x) => x.amount));
    const expRep = sum(openM.map((o) => o.expected));
    const expOne = sum(st.expectedIncome.filter((x) => monthOf(x.day) === m).map((x) => x.amount));
    const saveM = m === M ? SaveM : Math.min(st.goalOf(m), rcv + expRep + expOne);
    const den = rcv + expRep;
    const NEVER = { day: "9999-12-31", minute: 0 };
    const items = [
      ...received.map((x) => {
        const rep = isRepeating(x);
        return {
          key: x.id, day: rep ? x.occurrence! : x.money.day, rank: rep ? 0 : 1, money: x.money, entry: x.eventIndex ?? -1,
          amount: x.amount, cap: rep ? Math.min(x.amount, pos(x.amount - billsOfPeriod(x.occurrence!))) : x.amount,
        };
      }),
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

  // --- deadlines ------------------------------------------------------------
  const dueItems: { day: Day; amount: number }[] = [
    ...bills.filter((o) => o.remaining > 0).map((o) => ({ day: o.day, amount: o.remaining })),
    ...st.laterSpending.map((x) => ({ day: x.day, amount: x.amount })),
  ];
  const payItems = openPays
    .filter((o) => o.day > today && o.day < H)
    .map((o) => ({ day: o.day, amount: o.expected - (sharesOf(monthOf(o.day)).get(openKey(o)) ?? 0) }));
  const days: Day[] = [];
  for (let d = today; d < H; d = addDays(d, 1)) days.push(d);

  // DueBeforeP: unpaid bills and later spending dated before P (overdue included).
  const DueBeforeP = sum(dueItems.filter((d) => d.day < P).map((d) => d.amount));
  // Ahead, worked on its own (not from cash(t)): walk the deadlines from P to
  // H − 1 and take how far the running total of later pay (net of its share)
  // less later bills dips below zero.
  let running = 0;
  let dip = 0;
  for (const d of days) {
    if (d < P) continue;
    running += sum(payItems.filter((p) => p.day === d).map((p) => p.amount));
    running -= sum(dueItems.filter((x) => x.day === d).map((x) => x.amount));
    dip = Math.min(dip, running);
  }
  const Ahead = 0 - dip; // (never −0)

  // --- SaveNow / SaveHeld -------------------------------------------------
  const shares = sharesOf(M);
  const sharesReceived = sum(agg.incomeItems.map((x) => shares.get(x.id) ?? 0));
  const cap2 = SaveM + Math.min(L, 0);
  // AMBIGUITY: the third cap is A before any saving, so it also takes off U
  // and adds LB (the saving never makes anyone short, check H).
  const cap3 = pos(B - pos(C) - pos(S) - U + LB - DueBeforeP - Ahead);
  const SaveNow = pos(Math.min(sharesReceived, cap2, cap3));
  const SaveHeld = pos(SaveNow + Math.min(S, 0));

  // --- cash(t), A, Short, most, run-out ---------------------------------
  // cash(t) = B − SaveHeld − max(C,0) − max(S,0) − U + LB
  //         + expected pay in (today, t], net of its share − unpaid bills and later spending ≤ t
  const base = B - SaveHeld - pos(C) - pos(S) - U + LB;
  const cash = days.map((day) => ({
    day,
    amount:
      base +
      sum(payItems.filter((p) => p.day <= day).map((p) => p.amount)) -
      sum(dueItems.filter((x) => x.day <= day).map((x) => x.amount)),
  }));
  const A = Math.min(...cash.map((c) => c.amount));
  const Short = pos(-A);
  const most = pos(Math.min(L, A));
  let runOut: Numbers["runOut"] = null;
  if (B < 0) runOut = "overdrawn";
  else runOut = cash.find((c) => c.amount < 0)?.day ?? null;

  return { B, Rcv, Exp, Due, C, SaveM, SaveNow, SaveHeld, S, R, L, P, H, DueBeforeP, Ahead, A, Short, cash, most, runOut, U, LB };
}

// ---------------------------------------------------------------------------
// The two balance checks
// ---------------------------------------------------------------------------

/** Check M: B + Exp − (L + Due + SaveM + S + C + U); 0 when it holds. */
export const checkM = (n: Numbers): number => n.B + n.Exp - (n.L + n.Due + n.SaveM + n.S + n.C + n.U);
/**
 * Check H: B − (A + DueBeforeP + Ahead + SaveHeld + max(C,0) + max(S,0) + U − LB);
 * 0 when it holds. numbersFrom takes A as min cash(t) and works DueBeforeP and
 * Ahead out on their own, so this is a real check, not an identity.
 */
export const checkH = (n: Numbers): number =>
  n.B - (n.A + n.DueBeforeP + n.Ahead + n.SaveHeld + pos(n.C) + pos(n.S) + n.U - n.LB);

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
  let Exp = 0;
  for (const o of st.pays) if (o.status === "open" && monthOf(o.day) === M) Exp += o.expected;
  for (const x of st.expectedIncome) if (monthOf(x.day) === M) Exp += x.amount;
  let Due = 0;
  for (const o of st.bills) if (monthOf(o.day) <= M) Due += o.remaining;
  for (const x of st.laterSpending) Due += x.amount;
  const olderCardPaid = st.card.olderPaid.get(M) ?? 0;
  const cardSetAdjust = st.card.setAdjust.get(M) ?? 0;
  const SaveM = Math.min(st.goalOf(M), p.Rcv + Exp);
  const L =
    p.Rcv + Exp + p.refunds + p.takeouts + corrections -
    (p.spending + p.billsPaid + Due + p.cardPurchases + p.moves + olderCardPaid + cardSetAdjust) -
    SaveM + st.R;
  return { ...p, Exp, corrections, Due, olderCardPaid, cardSetAdjust, SaveM, R: st.R, L };
}

/** P1: n.L − L recomputed from README §4.1 (planL); 0 when it holds. */
export const checkL = (n: Numbers, st: LedgerState): number => n.L - planL(st).L;

/**
 * P1: README §6, L − A = Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveHeld)
 * − min(S, 0) + max(−C, 0), as a gap (0 when it holds). Subtracting check H
 * from check M also leaves − LB (§10: 0 except in the update month before its
 * first payday), which the §6 text leaves out; U cancels.
 */
export const checkSixIdentity = (n: Numbers): number =>
  n.L - n.A -
  (n.Exp - (n.Due - n.DueBeforeP - n.Ahead) - (n.SaveM - n.SaveHeld) - Math.min(n.S, 0) + pos(-n.C) - n.LB);

export type { BillTemplate, PayTemplate };
