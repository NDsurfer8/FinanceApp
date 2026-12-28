// A SECOND, independent reference model of the money rules (N-version
// checking). Written from docs/money-rules/README.md, examples.md and
// ./types.ts only: it never reads model.ts, the app code, or the first
// model's tests.
//
// Design (deliberately different from model.ts):
//   1. Every live event becomes one or more dated POSTINGS on four accounts
//      (bank, card, protected savings, rollover), plus automatic postings for
//      direct deposits and autopay on their day.
//   2. A day-by-day SIMULATION runs from the first posted day to today. Each
//      day applies its postings in moment order. An Update balance is an
//      anchor (D7, D22): the bank becomes the typed figure, plus only the
//      postings already applied that are "counted after" that balance
//      (entries created after it but dated before it, read the D7 / D19 / M3
//      way). Everything inside the balance is absorbed by its correction,
//      which is worked out from the current entries each time the model runs,
//      so adding, editing or deleting an earlier entry never moves B at the
//      balance (D22). A card "set" anchors the card the same way. At each
//      month boundary the finished month is closed: result, kept saving,
//      rollover, U (D14); legacy months are netted (D20).
//   3. The money-in-hand view is a FUTURE simulation: start from cash in hand
//      today and walk each day up to Cap (13 months, D23), adding expected
//      on-time pay (net of its saving share) and taking each unpaid bill and
//      later-dated spending on its day. The window end H, A, DueBeforeP and
//      Ahead are read off that walk.
// All amounts are integer minor units. Shares use exact BigInt arithmetic.
//
// Readings settled by hand from the README after the first oracle comparison
// (2026-12-16), each marked where it is applied:
//   - a card purchase dated later is spending, so it is in Due (§2.3);
//   - D7 for ticks: the occurrence's due day is the money date when the tick was
//     entered after a balance whose moment is after that day (not "pay the rest");
//   - "pay the rest" always adds up; every plain tick of one pay occurrence is the
//     same receipt (duplicates count once, the first one entered);
//   - a take-out larger than the savings total when made is refused;
//   - Set savings uses the saving held as shown when the user confirmed (D18);
//   - the SaveNow cash cap subtracts U, as cash(t) does.
//
// Round 2 (oracle2 stage, 2026-12-17): D19-D23 of README §8.4, §10 and §11.
// Every change is listed in docs/money-rules/model-changes.md (section
// "model2"). D24 (the graph) is not a number of `Numbers`: nothing to model.

import type { Day, Moment, Numbers, Scenario, Event, SameDayAnswer } from "./types.ts";

/** README §3 ruling: card purchases before Dec 1 2026 are bank spending. */
const CARD_TRACKING_START: Day = "2026-12-01";

// ---------------------------------------------------------------- dates
// Memoized: the D23 window walks up to ~400 days per reading, and the same days recur.
const dayNoCache = new Map<Day, number>();
const fromNoCache = new Map<number, Day>();
const dayNo = (d: Day): number => {
  let n = dayNoCache.get(d);
  if (n === undefined) dayNoCache.set(d, (n = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000));
  return n;
};
const fromNo = (n: number): Day => {
  let d = fromNoCache.get(n);
  if (d === undefined) fromNoCache.set(n, (d = new Date(n * 86400000).toISOString().slice(0, 10)));
  return d;
};
const plusDays = (d: Day, k: number): Day => fromNo(dayNo(d) + k);
const monthOf = (d: Day): string => d.slice(0, 7);
const daysIn = (month: string): number => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
const dayIn = (month: string, dom: number): Day => `${month}-${String(Math.min(dom, daysIn(month))).padStart(2, "0")}`;
const lastOf = (month: string): Day => dayIn(month, 31);
const monthAfter = (month: string): string => {
  let y = +month.slice(0, 4);
  let m = +month.slice(5, 7) + 1;
  if (m === 13) {
    m = 1;
    y++;
  }
  return `${y}-${String(m).padStart(2, "0")}`;
};
/** d ⊕ k months: d's day number in the month k later, that month's last day if shorter (§2.2, §4.2). */
const plusMonths = (d: Day, k: number): Day => {
  let month = monthOf(d);
  for (let i = 0; i < k; i++) month = monthAfter(month);
  return dayIn(month, +d.slice(8, 10));
};
const stamp = (m: Moment): number => dayNo(m.day) * 1440 + m.minute;
/** The end of a day (D19: an autopay answered No, or spending entered ahead answered No, is paid "at the end of day(K)"). */
const END_OF_DAY = 1439.5;

// ---------------------------------------------------------------- integers
const int = (x: number, what: string): number => {
  if (!Number.isInteger(x)) throw new Error(`model2: ${what} must be an integer number of minor units, got ${x}`);
  return x;
};
/** round(num / den) half away from zero, for num >= 0, den > 0 (exact). */
const roundDiv = (num: bigint, den: bigint): bigint => (2n * num + den) / (2n * den);

// ---------------------------------------------------------------- templates
interface Occ {
  tpl: string;
  day: Day;
  amount: number;
  key: string;
}

interface Edit {
  templateId: string;
  fromMonth: string;
  amount?: number;
  day?: number;
  at: number; // stamp of the edit's moment
}

/**
 * Was the occurrence `key` (on `day`, at `amount`) already settled at moment `at`?
 * README A.1.16: "Editing a template changes only occurrences not yet settled".
 */
type SettledAt = (key: string, day: Day, amount: number, at: number) => boolean;

const occurrencesOf = (
  t: { id: string; amount: number; rhythm: Scenario["pay"][number]["rhythm"]; from: Day },
  edits: Edit[],
  first: Day,
  last: Day,
  settled: SettledAt = () => false
): Occ[] => {
  const out: Occ[] = [];
  const mine = edits.filter((e) => e.templateId === t.id);
  const keyOf = (day: Day) => `${t.id}|${day}`;
  const push = (day: Day, amount: number) => {
    if (day < t.from || day < first || day > last) return;
    out.push({ tpl: t.id, day, amount: int(amount, "template amount"), key: keyOf(day) });
  };
  /** Apply the month's edits in order; an occurrence settled at an edit's moment keeps what it had (amount, and day). */
  const versionOf = (month: string, dayFor: (dom: number | undefined) => Day) => {
    let amount = t.amount;
    let dom: number | undefined;
    for (const e of mine) {
      if (e.fromMonth > month) continue;
      const day = dayFor(dom);
      if (settled(keyOf(day), day, amount, e.at)) break;
      if (e.amount !== undefined) amount = e.amount;
      if (e.day !== undefined) dom = e.day;
    }
    return { day: dayFor(dom), amount };
  };
  const r = t.rhythm;
  if (r.kind === "monthly" || r.kind === "twiceMonthly") {
    for (let m = monthOf(first); m <= monthOf(last); m = monthAfter(m)) {
      if (r.kind === "monthly") {
        // README D23 point 5 (types.ts Rhythm): a quarterly or yearly item is
        // due only in the months m with (m - anchorMonth) mod interval = 0.
        const every = r.interval ?? 1;
        if (every !== 1) {
          const off = (((+m.slice(5, 7) - (r.anchorMonth ?? 1)) % every) + every) % every;
          if (off !== 0) continue;
        }
        // A template edit of "day" applies to monthly items only (A.4.2).
        const v = versionOf(m, (dom) => dayIn(m, dom ?? r.day));
        push(v.day, v.amount);
      } else {
        let a = dayIn(m, r.days[0]);
        let b = dayIn(m, r.days[1]);
        if (a > b) [a, b] = [b, a];
        if (a === b) a = plusDays(a, -1); // §2.2 / MR-47
        for (const d of [a, b]) push(d, versionOf(m, () => d).amount);
      }
    }
  } else {
    const step = r.kind === "weekly" ? 7 : 14;
    const anchor = dayNo(r.start);
    // README A.4.1: a repeating item has no occurrences before its first
    // day; `start` is the rhythm's first occurrence, so nothing is counted
    // backwards from it (CUST-9).
    const k0 = Math.max(0, Math.ceil((dayNo(first) - anchor) / step));
    for (let n = anchor + k0 * step; n <= dayNo(last); n += step) {
      const d = fromNo(n);
      push(d, versionOf(monthOf(d), () => d).amount);
    }
  }
  return out.sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : 0));
};

// ---------------------------------------------------------------- postings
type Kind =
  | "pay"
  | "income"
  | "spend"
  | "bill"
  | "cardSpend"
  | "refundBank"
  | "refundCard"
  | "cardPay"
  | "cardSet"
  | "move"
  | "takeout"
  | "setSavings"
  | "balance";

interface Posting {
  kind: Kind;
  day: Day;
  at: number; // stamp of the money moment
  entered: number; // stamp of when the app learned it
  /** Round 3 Q-B (r3-37): income entered ahead, read inside a later balance: it stands at `at`, before that balance. */
  qbMade?: boolean;
  idx: number; // event index, -1 for automatic and the opening balance
  amount: number;
  user: boolean; // an entry the user made or confirmed (D14)
  occ?: string; // the pay or bill occurrence it settles
  /**
   * D19: the balances at which this posting is an item asked about on the
   * balance's own day, and whether it is inside them (the answer, the M3
   * reading, or the D19 default for a later tick). Elsewhere D7 decides.
   */
  d19?: Set<number>;
  inside?: boolean;
  /** README §8.5 P-2: the month it counts in, when not the month of its money day (a typed payment's own date). */
  bookMonth?: string;
}

interface MonthBook {
  inc: number;
  spend: number;
  refunds: number;
  bills: number;
  cardPurch: number;
  older: number;
  corr: number;
  movesIn: number;
  takeouts: number;
  user: boolean;
  /** README §8.5 P-12: rests of part-paid bills on a version-1 balance's day, still in the bank (rollover). */
  p12: number;
}
const emptyBook = (): MonthBook => ({
  inc: 0,
  spend: 0,
  refunds: 0,
  bills: 0,
  cardPurch: 0,
  older: 0,
  corr: 0,
  movesIn: 0,
  takeouts: 0,
  p12: 0,
  user: false,
});

/**
 * README §8.5 P-1 (approved 2026-12-21): where a card event falls within its
 * day, from what the app is told only. Made on its own day: the moment it
 * was made (an Apple Pay purchase at its purchase time; a partner's entry
 * when the partner made it). Typed on another day for this one: no time, so
 * a purchase at the start of the day; a refund to the card, a set and a
 * payment at its end, in that order.
 */
const CARD_RANK: Record<string, number> = { cardSpend: 0, refundCard: 1, cardSet: 2, cardPay: 3 };
const toldCardKey2 = (e: Event, kind: string): number[] => {
  const method = (e.body as { method?: string }).method;
  const made: Moment = method === "applePay" ? e.at : method === "partner" ? (stamp(e.at) <= stamp(e.enteredAt) ? e.at : e.enteredAt) : e.enteredAt;
  const rank = CARD_RANK[kind] ?? 3;
  const inner = made.day === e.at.day ? made.minute : rank === 0 ? -1 : 1440;
  return [inner, rank, stamp(made)];
};
const cmpCardKey = (a: number[], b: number[]): number => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
};

const KIND_ORDER: Record<Kind, number> = {
  pay: 0,
  income: 0,
  spend: 0,
  bill: 0,
  cardSpend: 0,
  refundBank: 0,
  refundCard: 0,
  cardPay: 0,
  move: 0,
  takeout: 0,
  cardSet: 1,
  balance: 1,
  setSavings: 2,
};

/** A balance the user typed (Setup, Update balance, Catch up): README D7, D19, D22, §10.2 M3. */
interface Bal {
  idx: number; // event index; -1 for the opening balance
  at: number;
  entered: number;
  day: Day;
  /** Saved before version 2 first opened the budget (§10.2 M3 readings (a) and (b) apply). */
  v1: boolean;
  answers: SameDayAnswer[];
}

// ---------------------------------------------------------------- the model
interface Inner {
  n: Numbers;
  /** For the §10.2 M3 (c) look-back: bank effect of entry idx inside balance K, keyed "idx|K". */
  inside: Map<string, number>;
}

/** Take-outs refused because they were larger than the savings total when made (§3 rulings). */
const refusedCache = new WeakMap<Scenario, Map<string, boolean>>();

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
const owedFirstMemo2 = new WeakMap<Scenario, Scenario>();
const owedFirst2 = (s: Scenario): Scenario => {
  const hit = owedFirstMemo2.get(s);
  if (hit) return hit;
  const ev = s.events;
  const rank = ev.map((_, i) => i).sort((a, b) => stamp(ev[a].enteredAt) - stamp(ev[b].enteredAt) || a - b);
  const at = new Map(rank.map((i, k) => [i, k] as const));
  const earlier = (j: number, i: number) => at.get(j)! < at.get(i)!;
  const gone = (j: number, i: number) => ev.some((x, k) => x.body.type === "delete" && x.body.eventIndex === j && earlier(k, i));
  const edited = new Set(ev.flatMap((x) => (x.body.type === "editTemplate" ? [x.body.templateId] : [])));
  const renamed = new Map<number, Day>();
  const occOf = (j: number): Day | undefined => renamed.get(j) ?? (ev[j].body as any).occurrence;
  for (const i of rank) {
    const b = ev[i].body;
    if (b.type !== "tickBill" && b.type !== "tickPay") continue;
    const pay = b.type === "tickPay";
    const t: any = (pay ? s.pay : s.bills).find((x) => x.id === b.templateId);
    if (!t || edited.has(t.id) || (pay ? t.directDeposit : t.autoPay)) continue;
    const varies = !pay && !!t.amountVaries;
    const others = (d: Day) =>
      rank.filter((j) => j !== i && earlier(j, i) && !gone(j, i) && (ev[j].body as any).templateId === t.id && occOf(j) === d && ["tickBill", "tickPay", "payRest", "skip"].includes(ev[j].body.type));
    const isSettled = (d: Day) => {
      const o = others(d);
      if (o.some((j) => ev[j].body.type === "skip")) return true;
      if (pay) return o.length > 0;
      const sum = o.reduce((a, j) => a + ((ev[j].body as any).amount ?? 0), 0);
      return sum >= t.amount || (varies && sum > 0);
    };
    // Typed with the item's name (as duplicateOfRaw reads it); the other person's
    // circle on a ticked item enters nothing, and Plan's circle names its own row.
    const who = (j: number) => ((ev[j].body as any).method === "partner" ? "partner" : "me");
    const partnerCircle = b.method === "partner" && b.amount === t.amount && ev[i].at.day <= ev[i].enteredAt.day;
    const typed = b.method === "quickAdd" || b.method === "receipt" || b.method === "applePay" ||
      ((b.method === "manual" || (b.method === "partner" && !partnerCircle)) && others(b.occurrence).some((j) => ev[j].body.type !== "skip" && who(j) === who(i)));
    if (!typed || !isSettled(b.occurrence)) continue;
    const day = ev[i].at.day;
    // The user's decision of 2026-12-23 (r3-42): pay typed again the day it was ticked is a possible duplicate.
    const madeDay = (j: number) => {
      const x = ev[j];
      const mm = (x.body as any).method;
      return (mm === "applePay" ? x.at : mm === "partner" ? (stamp(x.at) <= stamp(x.enteredAt) ? x.at : x.enteredAt) : x.enteredAt).day;
    };
    if (pay && others(b.occurrence).some((j) => ev[j].body.type !== "skip" && madeDay(j) === madeDay(i))) continue;
    const m = monthOf(day);
    const [y, mo] = m.split("-").map(Number);
    const firstM = mo === 1 ? `${y - 1}-12-01` : `${y}-${String(mo - 1).padStart(2, "0")}-01`;
    const nm = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
    const lastM = fromNo(dayNo(`${mo >= 11 ? (mo === 11 ? `${y + 1}-01` : `${y + 1}-02`) : `${y}-${String(mo + 2).padStart(2, "0")}`}-01`) - 1);
    const fitsAmt = varies ? Math.abs(b.amount - t.amount) <= t.amount * 0.25 : b.amount === t.amount;
    const open = occurrencesOf(t, [], firstM, lastM)
      .map((o) => o.day)
      .filter((d) => d !== b.occurrence && d >= s.start.day && !isSettled(d) && !((monthOf(d) >= nm || pay) && dayNo(day) < dayNo(d) - 7));
    if (fitsAmt && open.length === 1 && open[0] <= day) renamed.set(i, open[0]);
  }
  const res = renamed.size ? { ...s, events: ev.map((x, i) => (renamed.has(i) ? ({ ...x, body: { ...(x.body as any), occurrence: renamed.get(i)! } } as Event) : x)) } : s;
  owedFirstMemo2.set(s, res);
  return res;
};

/**
 * A delete of a move into savings (event `del`), judged when it was made:
 * refused when the jar it would leave, S + SaveNow read with the delete
 * applied, is below zero (the user's decision of 2026-12-27). Cached per
 * scenario; while judged, the delete reads as applied.
 */
const moveDeleteCache2 = new WeakMap<Scenario, Map<number, boolean>>();
const moveDeleteBusy2 = new Set<string>();
const moveDeleteRefused = (s0: Scenario, del: number): boolean => {
  let cache = moveDeleteCache2.get(s0);
  if (!cache) moveDeleteCache2.set(s0, (cache = new Map()));
  if (cache.has(del)) return cache.get(del)!;
  const busy = String(del);
  if (moveDeleteBusy2.has(busy)) return false;
  moveDeleteBusy2.add(busy);
  try {
    const when = s0.events[del].enteredAt;
    const n0 = compute(s0, when, when, stamp(when)).n;
    const refused = n0.S + n0.SaveNow < 0;
    cache.set(del, refused);
    return refused;
  } finally {
    moveDeleteBusy2.delete(busy);
  }
};

const compute = (s0: Scenario, evalAt: Moment, knowAt: Moment, setCut: number, takeoutCut = Number.POSITIVE_INFINITY, noV1Shift = false): Inner => {
  const s = owedFirst2(s0);
  const today = evalAt.day;
  const M = monthOf(today);
  const know = stamp(knowAt);
  const startDay = s.start.day;
  const ev = s.events;
  const RF = s.rolloverFrom;
  // README §11 / D20: when version 2 first opened a legacy budget (M1). Absent
  // with a rolloverFrom (older scenarios) = the first minute of that month.
  // Absent with no rolloverFrom = a budget made by version 2 (nothing is v1).
  const migStamp = RF !== undefined ? stamp(s.migratedAt ?? { day: `${RF}-01`, minute: 0 }) : Number.NEGATIVE_INFINITY;

  // ---- which events the app holds now
  const visible = ev.map((e) => stamp(e.enteredAt) <= know);
  const removed = new Set<number>();
  ev.forEach((e, i) => {
    if (visible[i] && e.body.type === "delete") removed.add(e.body.eventIndex);
  });
  // The user's decision of 2026-12-27: the delete of a move into savings is
  // refused when the savings total at that moment (the delete left out) is
  // smaller than the move; the move stays.
  ev.forEach((e, i) => {
    if (!visible[i] || e.body.type !== "delete") return;
    const j = e.body.eventIndex;
    if (ev[j]?.body.type !== "moveToSavings") return;
    if (moveDeleteRefused(s0, i)) removed.delete(j);
  });
  // Round 3 (P-7): a typed purchase answered "the same as the Apple Pay purchase"
  // counts nothing from then on, as if deleted then (D22).
  ev.forEach((e, i) => {
    const b = e.body;
    if (!visible[i] || b.type !== "answerDuplicate" || b.answer !== "same") return;
    const t = ev[b.eventIndex]?.body.type;
    if (t === "spend" || t === "cardSpend") removed.add(b.eventIndex);
  });
  // takeoutCut: when judging a take-out, take-outs at or after its moment are left out
  const live = (i: number) =>
    i >= 0 && i < ev.length && visible[i] && !removed.has(i) && !(ev[i].body.type === "takeFromSavings" && stamp(ev[i].at) >= takeoutCut);
  const liveIdx = ev.map((_, i) => i).filter(live);

  // answers
  const inBalance = new Map<number, boolean>(); // D7 (and a later D19 answer, §11)
  const conflictPick = new Map<string, number>(); // D11
  const excessAnswer = new Map<number, "olderBalance" | "credit" | "split">(); // D21
  const excessPart = new Map<number, number>(); // round 3 (P-6): the older part of a "split"
  const confirmOf = new Map<number, number>(); // income idx -> confirm idx
  const amountOf = new Map<number, number>(); // D22: an entry edited in place (latest edit wins)
  const edits: Edit[] = [];
  for (const i of liveIdx) {
    const b = ev[i].body;
    if (b.type === "wasInBalance") inBalance.set(b.eventIndex, b.answer);
    else if (b.type === "tickConflictIs" && live(b.eventIndex)) {
      const t = ev[b.eventIndex].body as any;
      conflictPick.set(`${t.templateId}|${t.occurrence}`, b.eventIndex);
    } else if (b.type === "cardExcessIs") {
      // README A.2.1: the answer belongs to the card payment entered just
      // before it; the first answer counts.
      for (let j = i - 1; j >= 0; j--)
        if (live(j) && ev[j].body.type === "cardPayment") {
          if (!excessAnswer.has(j)) {
            excessAnswer.set(j, b.answer);
            if (b.answer === "split") excessPart.set(j, b.part ?? 0);
          }
          break;
        }
    }
    // Round 3 D3c: a confirmation made before the update was not stored by the
    // released app (it had none for one-off income): left out (r3-31).
    else if (b.type === "confirmIncome" && live(b.eventIndex) && stamp(ev[i].enteredAt) >= migStamp) confirmOf.set(b.eventIndex, i);
    else if (b.type === "editTemplate") edits.push({ ...b, at: stamp(ev[i].at) });
    // README D22 (types.ts "edit"): from the edit's moment on, the entry has
    // the new amount; its date and creation time stay, so whether it is inside
    // a balance does not change (the correction moves by the opposite amount).
    else if (b.type === "edit" && live(b.eventIndex)) amountOf.set(b.eventIndex, b.amount);
  }
  const amt = (i: number, raw: number, what: string): number => int(amountOf.get(i) ?? raw, what);

  // goal by month
  const goalChanges = liveIdx
    .filter((i) => ev[i].body.type === "setGoal")
    .sort((a, b) => stamp(ev[a].at) - stamp(ev[b].at) || a - b);
  const goalOf = (month: string): number => {
    let g = s.goal;
    for (const i of goalChanges) if (monthOf(ev[i].at.day) <= month) g = (ev[i].body as any).amount;
    return int(g, "goal");
  };

  // ---- template occurrences (history before the first day of use is dropped,
  // except in legacy months: README §10.3 "Rules that do not apply to legacy
  // months: the first-day-of-use ruling", Appendix A.1.2 "Kept (not for legacy
  // months, D20)". The legacy months start with the budget's first month.)
  const histStart: Day = RF !== undefined && monthOf(startDay) < RF ? `${monthOf(startDay)}-01` : startDay;
  // D23: the window reaches Cap (13 months past today, or one month past P when
  // that is later), and a paycheck's saving share looks one pay period further
  // (bills before saving): generate one longest pay period (plus a month) past
  // today ⊕ 13 months, which also covers P ⊕ 1 month for quarterly or yearly pay.
  const periodOf = (r: Scenario["pay"][number]["rhythm"]): number =>
    r.kind === "weekly" ? 7 : r.kind === "biweekly" ? 14 : r.kind === "twiceMonthly" ? 31 : 31 * (r.interval ?? 1);
  const longest = Math.max(31, ...s.pay.map((t) => periodOf(t.rhythm)));
  const occEnd = plusDays(plusMonths(today, 13), 2 * longest + 31);
  const skips = new Set<string>();
  for (const i of liveIdx) {
    const b = ev[i].body;
    if (b.type === "skip") skips.add(`${b.templateId}|${b.occurrence}`);
  }
  // A.1.16 / A.4.4 / A.2.4: settled at a template edit's moment = skipped; pay
  // ticked before it, or a direct deposit on or before its day; a bill paid in full
  // (or at all, when its amount varies) or autopaid by then. Only ticks and
  // payments dated by the edit's moment (and entered by it) count.
  const byOcc = new Map<string, { entered: number; at: number; amount: number; type: string }[]>();
  for (const i of liveIdx) {
    const b = ev[i].body;
    if (b.type !== "tickPay" && b.type !== "tickBill" && b.type !== "payRest" && b.type !== "skip") continue;
    const key = `${b.templateId}|${b.occurrence}`;
    if (!byOcc.has(key)) byOcc.set(key, []);
    byOcc.get(key)!.push({ entered: stamp(ev[i].enteredAt), at: stamp(ev[i].at), amount: b.type === "skip" ? 0 : amt(i, b.amount, "tick amount"), type: b.type });
  }
  const settledFor =
    (auto: boolean, isBill: boolean, varies: boolean): SettledAt =>
    (key, day, amount, at) => {
      const known = (byOcc.get(key) ?? []).filter((x) => x.entered <= at && x.at <= at);
      if (known.some((x) => x.type === "skip")) return true;
      if (auto && dayNo(day) * 1440 <= at) return true;
      if (!isBill) return known.some((x) => x.type === "tickPay");
      const paid = known.reduce((a, x) => a + x.amount, 0);
      return paid >= amount || (varies && paid > 0);
    };
  const payOcc: Occ[] = s.pay.flatMap((t) => occurrencesOf(t, edits, histStart, occEnd, settledFor(t.directDeposit, false, false)));
  const billOcc: Occ[] = s.bills.flatMap((t) => occurrencesOf(t, edits, histStart, occEnd, settledFor(t.autoPay, true, t.amountVaries)));
  const payTpl = new Map(s.pay.map((t) => [t.id, t]));
  const billTpl = new Map(s.bills.map((t) => [t.id, t]));

  // ---- the balances (D7, D19, D22, §10.2 M3)
  const bals: Bal[] = [
    {
      idx: -1,
      at: stamp(s.start),
      entered: stamp(s.start),
      day: s.start.day,
      v1: stamp(s.start) < migStamp,
      // README D19 "Setup ... asks about items due on the setup day itself";
      // a legacy budget's setup was the released app's (no answers).
      answers: stamp(s.start) < migStamp ? [] : s.openingSameDay ?? [],
    },
  ];
  for (const i of liveIdx) {
    const e = ev[i];
    if (e.body.type !== "updateBalance") continue;
    const v1 = stamp(e.enteredAt) < migStamp;
    bals.push({ idx: i, at: stamp(e.at), entered: stamp(e.enteredAt), day: e.at.day, v1, answers: v1 ? [] : e.body.sameDay ?? [] });
  }
  // README §8.5 P-13 (2026-12-21): "Skip it" at "Skip it anyway?" is an explicit
  // reversal: an item answered Yes on a balance given before it is No from then
  // on. A skip without it never erases the Yes (dismissing is not reversing).
  for (const i of liveIdx) {
    const b = ev[i].body;
    if (b.type !== "skip" || b.reversal !== true) continue;
    for (const k of bals) {
      if (k.day !== b.occurrence || k.entered >= stamp(ev[i].enteredAt)) continue;
      k.answers = k.answers.map((x) =>
        "templateId" in x && x.templateId === b.templateId && x.occurrence === b.occurrence && x.inBalance === true ? { ...x, inBalance: false } : x
      );
    }
  }
  // README §8.5 P-13 (round 3, "Already in this balance: Yes · Change"): a
  // changed answer replaces the one the balance holds, as if answered so
  // there (an explicit reversal, in either direction).
  for (const i of liveIdx) {
    const b = ev[i].body;
    if (b.type !== "changeSameDay") continue;
    const k = bals.find((x) => x.idx === b.eventIndex);
    if (!k || k.v1) continue;
    const others = k.answers.filter((x) => !("templateId" in x && x.templateId === b.templateId && x.occurrence === b.occurrence));
    k.answers = [...others, { templateId: b.templateId, occurrence: b.occurrence, inBalance: b.answer }];
  }
  const balOf = new Map(bals.map((k) => [k.idx, k]));
  const balsOn = new Map<Day, Bal[]>();
  for (const k of [...bals].sort((a, b) => a.entered - b.entered || a.idx - b.idx)) {
    if (!balsOn.has(k.day)) balsOn.set(k.day, []);
    balsOn.get(k.day)!.push(k);
  }

  // ---- D19: items due on a balance's own day that nothing before it settled
  // (README §8.4 D19 point 1). For each, the balances that ask about it, and
  // its answer (point 3): an item answered Yes is settled (inside that balance
  // and every later one); otherwise the newest asking balance's answer counts,
  // and an item missing from its list is unanswered there (types.ts, point 4:
  // "a balance saved by an older app's phone" included). A balance saved
  // before the migration answers with M3's reading (§10.2 (b): true for a
  // direct deposit or an autopay, false for anything else).
  const answerAt = (k: Bal, match: (a: SameDayAnswer) => boolean, auto: boolean | undefined): boolean | undefined => {
    let a: boolean | undefined;
    for (const x of k.answers) if (match(x)) a = x.inBalance;
    return a ?? (k.v1 ? auto : undefined);
  };
  const answerOf = (here: Bal[], match: (a: SameDayAnswer) => boolean, auto: boolean | undefined): boolean | undefined => {
    let ans: boolean | undefined;
    for (const k of here) {
      ans = answerAt(k, match, auto);
      if (ans === true) break;
    }
    return ans;
  };
  /** r3-27: an item whose answer is only a version-1 reading, with the person's latest D7 answer on one of its ticks put in its place. */
  const toldOver = (item: D19Item | undefined, ticks: { idx: number }[]): D19Item | undefined => {
    if (!item?.v1) return item;
    const told = ticks.map((t) => inBalance.get(t.idx)).filter((a): a is boolean => a !== undefined);
    return told.length ? { ...item, ans: told[told.length - 1], v1: false } : item;
  };
  interface D19Item {
    bals: Set<number>;
    ans: boolean | undefined;
    /** the answer is only the released app's reading recorded for version-1 balances (§10.2 M3 (b)), not the person's */
    v1?: boolean;
    /** the latest moment among those balances: money answered "not in it" moved after it */
    lastAt: number;
  }
  /** D19 point 6: "the explicit answer wins over the purchase time": money answered No (not in the balance) moves at the later of its own moment and the balance. */
  const afterNo = (own: Moment, item: D19Item): { at: number; day: Day } =>
    stamp(own) >= item.lastAt ? { at: stamp(own), day: own.day } : { at: item.lastAt, day: fromNo(Math.floor(item.lastAt / 1440)) };
  const settledAt = new Map<string, number>(); // first tick, payment or skip entered, per occurrence
  for (const i of liveIdx) {
    const b = ev[i].body;
    if (b.type !== "tickPay" && b.type !== "tickBill" && b.type !== "payRest" && b.type !== "skip") continue;
    const key = `${b.templateId}|${b.occurrence}`;
    settledAt.set(key, Math.min(settledAt.get(key) ?? Number.POSITIVE_INFINITY, stamp(ev[i].enteredAt)));
  }
  const d19Tpl = new Map<string, D19Item>();
  for (const [o, auto] of [
    ...payOcc.map((o) => [o, payTpl.get(o.tpl)!.directDeposit] as const),
    ...billOcc.map((o) => [o, billTpl.get(o.tpl)!.autoPay] as const),
  ]) {
    if (o.day > today) continue;
    const settle = settledAt.get(o.key) ?? Number.POSITIVE_INFINITY;
    // "Not asked: items ticked, paid in full or skipped by an entry created before K"
    const here = (balsOn.get(o.day) ?? []).filter((k) => k.entered < settle);
    const match = (a: SameDayAnswer) => "templateId" in a && a.templateId === o.tpl && a.occurrence === o.day;
    const own: D19Item | null = here.length
      ? {
          bals: new Set(here.map((k) => k.idx)),
          // §10.2 M3 (b): a version-1 balance's reading of an item due on its day.
          // Round 3 D3 (MR-87, the user's legacy-balance decision of 2026-12-21;
          // r3-25): pay that is not a direct deposit is not given the released
          // app's "not in" (an assumption, not a verified fact): unanswered, D19
          // point 4/5 (in question; a later tick inside). Automatic items and
          // bills keep the reading (a bill "not in" is still due, cautious).
          // Before the update the released app's own figures stand.
          ans: answerOf(here, match, auto ? true : payTpl.has(o.tpl) && stamp(evalAt) >= migStamp ? undefined : false),
          v1: here.every((k) => k.v1 && !k.answers.some(match)),
          lastAt: Math.max(...here.map((k) => k.at)),
        }
      : null;
    // README §8.5 P-4 (approved 2026-12-21): late pay (not a direct deposit)
    // and late bills (not autopay) are asked at every version-2 balance of a
    // later day in the same month, until something entered before that
    // balance settles them; read as D19 points 2 to 5 read an item of the
    // balance's own day. As D19 point 3, a Yes settles the item; otherwise
    // the newest asking balance's answer counts, so a late answer replaces
    // the own day's No or no answer. A late bill is governed only by an
    // answer given (no answer leaves it due, as before P-4; No: a later tick
    // is new money).
    let late: D19Item | null = null;
    if (!auto && own?.ans !== true) {
      const isPay = payTpl.has(o.tpl);
      const asking = [...bals]
        .sort((a, b) => a.entered - b.entered || a.idx - b.idx)
        .filter((k) => k.idx >= 0 && !k.v1 && k.day > o.day && monthOf(k.day) === monthOf(o.day) && k.day <= today && k.entered < settle);
      if (asking.length) {
        const lateAns = answerOf(asking, match, false);
        if (isPay || lateAns !== undefined) late = { bals: new Set(asking.map((k) => k.idx)), ans: lateAns, lastAt: Math.max(...asking.map((k) => k.at)) };
      }
    }
    const item = late ?? own;
    if (item) d19Tpl.set(o.key, item);
  }
  // Spending and one-off income entered ahead (on an earlier day) for a
  // balance's own day (D19 point 1, Appendix A.7.1). Income confirmed before
  // the balance is settled.
  const d19Entry = new Map<number, D19Item>();
  for (const i of liveIdx) {
    const e = ev[i];
    const b = e.body;
    if ((b.type !== "spend" && b.type !== "income") || !(e.enteredAt.day < e.at.day) || e.at.day > today) continue;
    const list = balsOn.get(e.at.day);
    if (!list) continue;
    const created = stamp(e.enteredAt);
    const c = b.type === "income" ? confirmOf.get(i) : undefined;
    const settle = c !== undefined ? stamp(ev[c].enteredAt) : Number.POSITIVE_INFINITY;
    const here = list.filter((k) => k.entered >= created && k.entered < settle);
    if (!here.length) continue;
    // §10.2 M3 (b) with MR-88 and the legacy-balance decision (round 3 D3c,
    // r3-33): a version-1 balance's reading is "not in" for spending, "in"
    // for money in (the released app counted it on its date, before it).
    const ans = answerOf(here, (a) => "eventIndex" in a && a.eventIndex === i, b.type === "income");
    d19Entry.set(i, { bals: new Set(here.map((k) => k.idx)), ans, lastAt: Math.max(...here.map((k) => k.at)) });
  }

  // ticks grouped by occurrence and person
  interface Tick {
    idx: number;
    at: Moment; // money date (D7 for ticks applied)
    own: Moment; // the tick's own moment
    /** README §8.5 P-2: the day whose month it counts in (a typed payment's own date is its actual day). */
    book: Day;
    entered: Moment;
    amount: number;
    rest: boolean;
    /** r3-47: a separate payment typed again (answered "Different"), not the occurrence's money. */
    sep?: boolean;
  }
  const ticks = new Map<string, Map<string, Tick[]>>();
  // README §8.5 P-2: the moment the app is told of a tick (see above). The circle
  // on Plan is used for a tick by hand of the occurrence's scheduled amount, not
  // ahead of its day, that is the occurrence's first; it is dated when confirmed
  // (a partner's when they made it). Anything else is typed and dated as typed.
  const schedAmount = new Map<string, number>([...payOcc, ...billOcc].map((o) => [o.key, o.amount]));
  const circleTicks = new Set<number>();
  const toldTick = (i: number): Moment => {
    const e = ev[i];
    const b = e.body;
    if (b.type !== "tickPay" && b.type !== "tickBill") return e.at;
    const key = `${b.templateId}|${b.occurrence}`;
    const earlier = liveIdx.some((j) => {
      const c = ev[j].body;
      return j !== i && (c.type === "tickPay" || c.type === "tickBill" || c.type === "payRest") && `${c.templateId}|${c.occurrence}` === key &&
        (stamp(ev[j].enteredAt) < stamp(e.enteredAt) || (stamp(ev[j].enteredAt) === stamp(e.enteredAt) && j < i));
    });
    const circle = (b.method === "manual" || b.method === "partner") && e.at.day <= e.enteredAt.day && schedAmount.get(key) === b.amount && !earlier;
    if (circle) circleTicks.add(i);
    if (!circle) return e.at;
    if (b.method === "partner") return stamp(e.at) <= stamp(e.enteredAt) ? e.at : e.enteredAt;
    return e.enteredAt;
  };
  /**
   * Round 3: is tick i a payment typed again for an occurrence already settled,
   * not answered "Same one"? The app types a tick when Plan's circle is done
   * (Quick add, a receipt, Apple Pay, or the same person by hand; the other
   * person's circle enters nothing) and marks it when its amount is the
   * scheduled one or the first payment's (within 25% for a bill whose amount
   * varies) and the occurrence was settled (pay ticked; a bill paid in full,
   * or at all when its amount varies). "held" (pay), "extra" (a bill, or an
   * answer "Different"), or null.
   */
  const dupMemo = new Map<number, "held" | "extra" | "swap" | null>();
  /** r3-43: a pay typed again, answered "Same one", whose amount was chosen: the first record it replaces. */
  const swapOf = new Map<number, number>();
  const duplicateOf = (i: number): "held" | "extra" | "swap" | null => {
    if (dupMemo.has(i)) return dupMemo.get(i)!;
    const r = duplicateOfRaw(i);
    dupMemo.set(i, r);
    return r;
  };
  const duplicateOfRaw = (i: number): "held" | "extra" | "swap" | null => {
    const e = ev[i];
    const b = e.body;
    if (b.type !== "tickPay" && b.type !== "tickBill") return null;
    const key = `${b.templateId}|${b.occurrence}`;
    const before = (j: number) => stamp(ev[j].enteredAt) < stamp(e.enteredAt) || (stamp(ev[j].enteredAt) === stamp(e.enteredAt) && j < i);
    const earlier = liveIdx.filter((j) => {
      const c = ev[j].body;
      return j !== i && (c.type === "tickPay" || c.type === "tickBill") && `${c.templateId}|${c.occurrence}` === key && before(j) && duplicateOf(j) === null;
    });
    if (earlier.length === 0) return null;
    const skippedSince = liveIdx.some((j) => {
      const c = ev[j].body;
      return c.type === "skip" && `${c.templateId}|${c.occurrence}` === key && before(j) && earlier.every((x) => stamp(ev[x].enteredAt) < stamp(ev[j].enteredAt) || (stamp(ev[x].enteredAt) === stamp(ev[j].enteredAt) && x < j));
    });
    if (skippedSince) return null;
    const who = (j: number) => ((ev[j].body as any).method === "partner" ? "partner" : "me");
    // On the partner's phone Plan's circle is offered for the scheduled amount,
    // not ahead of its day: a plain tick, never a possible duplicate.
    const partnerCircle = b.method === "partner" && amt(i, b.amount, "tick amount") === schedAmount.get(key) && e.at.day <= e.enteredAt.day;
    const typed = b.method === "quickAdd" || b.method === "receipt" || b.method === "applePay" ||
      ((b.method === "manual" || (b.method === "partner" && !partnerCircle)) && earlier.some((j) => who(j) === who(i)));
    if (!typed) return null;
    const varies = b.type === "tickBill" && !!billTpl.get(b.templateId)?.amountVaries;
    const firstAmt = amt(earlier[0], (ev[earlier[0]].body as any).amount, "tick amount");
    const paid = earlier.reduce((a, j) => a + amt(j, (ev[j].body as any).amount, "tick amount"), 0);
    const sched = schedAmount.get(key);
    const settled = b.type === "tickPay" || (sched !== undefined && (paid >= sched || (varies && paid > 0)));
    if (!settled) return null;
    const near = (x: number, base: number | undefined) => base !== undefined && (varies ? Math.abs(x - base) <= base * 0.25 : x === base);
    const mine = amt(i, b.amount, "tick amount");
    // The user's decision of 2026-12-23 (r3-42): pay typed again the day it was
    // ticked (by either person, that day) is a possible duplicate whatever its amount.
    const madeDay = (j: number) => {
      const x = ev[j];
      const m = (x.body as any).method;
      return (m === "applePay" ? x.at : m === "partner" ? (stamp(x.at) <= stamp(x.enteredAt) ? x.at : x.enteredAt) : x.enteredAt).day;
    };
    // r3-45 (customer #508): "that day" is the day it was typed; money owed comes first (D10):
    // with another occurrence of this pay still open and due by its day, no same-day duplicate.
    const owedPay = (): boolean => {
      const t: any = s.pay.find((x) => x.id === b.templateId);
      if (!t || t.directDeposit) return false;
      const d0 = e.at.day;
      const [y, mo] = d0.split("-").map(Number);
      const first = mo === 1 ? `${y - 1}-12-01` : `${y}-${String(mo - 1).padStart(2, "0")}-01`;
      return occurrencesOf(t, [], first, d0).some((o) => {
        if (o.key === key || o.day < s.start.day) return false;
        return !liveIdx.some((j) => {
          const c = ev[j].body as any;
          return j !== i && before(j) && c.templateId === b.templateId && c.occurrence === o.day && (c.type === "tickPay" || c.type === "skip");
        });
      });
    };
    const sameDayPay = b.type === "tickPay" && earlier.some((j) => madeDay(j) === madeDay(i)) && !owedPay();
    if (!near(mine, sched) && !near(mine, firstAmt) && !sameDayPay) return null;
    // r3-50 (the cautious reading of 2026-12-24 for a pay typed three times,
    // decisions-needed.md): a pay typed again is asked against the pay as it
    // counts then: the first record, or the newest earlier one typed again
    // that replaced it (r3-43's swap), in the order typed.
    let current = earlier[0];
    if (b.type === "tickPay")
      for (const j of liveIdx
        .filter((x) => x !== i && before(x))
        .sort((x, y) => stamp(ev[x].enteredAt) - stamp(ev[y].enteredAt) || x - y))
        if (duplicateOf(j) === "swap" && swapOf.get(j) === current) current = j;
    const currentAmt = amt(current, (ev[current].body as any).amount, "tick amount");
    let answer: "same" | "different" | undefined;
    let named: "this" | "other" | undefined;
    for (const j of liveIdx) {
      const c = ev[j].body;
      if (c.type === "answerDuplicate" && c.eventIndex === i) answer = c.answer;
      // D11's "Which amount is right?" naming a tick of this occurrence, given after it: the same payment.
      if (c.type === "tickConflictIs" && !before(j) && (c.eventIndex === i || earlier.includes(c.eventIndex) || c.eventIndex === current)) {
        answer = answer ?? "same";
        named = c.eventIndex === i ? "this" : c.eventIndex === current ? "other" : named;
      }
    }
    // "Same one" by the person who made the first record: the same money as
    // it (that one stands); by the other person: one payment under D11.
    // r3-43: for pay with another amount, the amount chosen ("Which amount is
    // right?") decides which of the two counts; until then the smaller.
    // r3-50: "the two" are this one and the pay as it counts (current).
    if (answer === "same" && who(i) === who(earlier[0]) && b.type === "tickPay" && mine !== currentAmt) {
      if ((named ?? (mine < currentAmt ? "this" : "other")) === "this") {
        swapOf.set(i, current);
        return "swap";
      }
      return "held";
    }
    if (answer === "same") return who(i) === who(earlier[0]) ? "held" : null;
    if (answer === "different") return "extra";
    return b.type === "tickPay" ? "held" : "extra";
  };
  for (const i of liveIdx) duplicateOf(i);
  const swappedOut = new Set(swapOf.values());
  // README (the user's ruling of 2026-12-24 on gap #4378, R-4; model-changes
  // r4-6): a tick and a skip of the same occurrence: the newest action
  // wins. A skip entered after a tick withdraws it; a tick entered after the
  // newest skip counts (and the skip then no longer applies).
  const newestSkip = new Map<string, number>();
  for (const j of liveIdx) {
    const c = ev[j].body;
    if (c.type !== "skip") continue;
    const k = `${c.templateId}|${c.occurrence}`;
    const prev = newestSkip.get(k);
    if (prev === undefined || stamp(ev[j].enteredAt) > stamp(ev[prev].enteredAt) || (stamp(ev[j].enteredAt) === stamp(ev[prev].enteredAt) && j > prev)) newestSkip.set(k, j);
  }
  const withdrawnBySkip = (i: number, key: string) => {
    const j = newestSkip.get(key);
    if (j === undefined) return false;
    return stamp(ev[i].enteredAt) < stamp(ev[j].enteredAt) || (stamp(ev[i].enteredAt) === stamp(ev[j].enteredAt) && i < j);
  };
  for (const i of liveIdx) {
    const b = ev[i].body;
    if (b.type !== "tickPay" && b.type !== "tickBill" && b.type !== "payRest") continue;
    if (b.occurrence < histStart) continue; // history (§3 rulings; not in legacy months, §10.3)
    const key = `${b.templateId}|${b.occurrence}`;
    if (b.type !== "payRest" && withdrawnBySkip(i, key)) continue;
    // A "pay the rest" is its own payment and always adds up (§3 rulings); only
    // plain ticks by different people are the same payment (D11).
    // A paycheck occurrence arrives once: every plain pay tick is the same receipt
    // (the data carries no person id, and a pay is never received in parts).
    let person = b.type === "payRest" ? `rest#${i}` : b.type === "tickPay" ? `tick#${i}` : b.method === "partner" ? "partner" : "me";
    // Round 3 (README §8.5 P-3, Q-A): typed again after its occurrence was
    // settled, a possible duplicate until "Same one" (or D11's question naming
    // it): a bill payment counts on top, pay is held. "Different": its own payment.
    const dup = duplicateOf(i);
    if (dup === "held" || swappedOut.has(i)) continue;
    if (dup === "extra") person = `rest#dup${i}`;
    if (!ticks.has(key)) ticks.set(key, new Map());
    const per = ticks.get(key)!;
    if (!per.has(person)) per.set(person, []);
    // README §8.5 P-2 (approved with a change, 2026-12-21): the money date of a
    // tick is what the app is told. (1) A day given as when the money moved
    // ("Paid on" / "Received on", actualDay). (2) Otherwise D7: a tick entered
    // after a balance, for an occurrence due before that balance's moment, is
    // on the due day when it is inside that balance (answered Yes, or pay read
    // cautiously inside), and else when it was confirmed. (3) Otherwise the
    // moment the app knows: a tick with the circle on Plan when it was
    // confirmed, a payment typed with the item's name as typed (its `at`).
    const told = toldTick(i);
    const actual = b.type !== "payRest" ? b.actualDay : undefined;
    let tickAt: Moment = told;
    const occStamp = dayNo(b.occurrence) * 1440;
    const tEntered = stamp(ev[i].enteredAt);
    // Round 3 D3, Q-B for pay ticked early (the user's decision of 2026-12-21:
    // the time it was marked decides; r3-24): a pay ticked with the circle
    // before its day, after a balance of its month, is asked D7's question about
    // the newest such balance; until answered it is inside it (the bank does not
    // rise), its money at that balance's moment. Answered No: when it was told.
    const earlyK =
      !actual && b.type === "tickPay" && circleTicks.has(i) && told.day < b.occurrence
        ? bals
            .filter((k) => k.day.slice(0, 7) === told.day.slice(0, 7) && k.entered < stamp(told) && k.day <= told.day && dayNo(k.day) >= dayNo(told.day) - 1)
            .sort((x, y) => y.entered - x.entered)[0]
        : undefined;
    if (actual) tickAt = actual === ev[i].enteredAt.day ? ev[i].enteredAt : { day: actual, minute: 0 };
    else if (earlyK) {
      if (inBalance.get(i) !== false) {
        tickAt = { day: earlyK.day, minute: earlyK.at - dayNo(earlyK.day) * 1440 };
      }
    } else if (b.type !== "payRest" && bals.some((k) => occStamp < k.at && k.entered < tEntered)) {
      const holding = [...bals].filter((k) => occStamp < k.at && k.entered < tEntered).sort((x, y) => x.at - y.at || x.entered - y.entered);
      // §10.2 M3 (a): a payment typed after a balance the released app saved (and
      // before the migration) was counted on top of it, at its own date: not held.
      // (That app dated a tick made with the circle on its due day.)
      // Under the user's decision of 2026-12-21 (legacy-balance-cases.md), a pay
      // typed so is on top only when its own date is a later day than that
      // balance's (P-2: a verified date); otherwise D7's cautious reading holds it.
      const v1Typed = !circleTicks.has(i) && holding[0].v1 && tEntered < migStamp &&
        (b.type !== "tickPay" || ev[i].at.day > holding[0].day);
      const inside = v1Typed ? false : inBalance.get(i) ?? b.type === "tickPay";
      // Held, its money moved before that balance: on its due day, or at the start
      // of its typed date when that date is on or before every balance holding it
      // (a typed date stands). Not held: when it was confirmed or typed.
      const typedStands = !circleTicks.has(i) && holding.every((k) => ev[i].at.day <= k.day);
      if (inside) tickAt = typedStands ? { day: ev[i].at.day, minute: 0 } : { day: b.occurrence, minute: 0 };
      else if (stamp(tickAt) < occStamp) tickAt = { day: b.occurrence, minute: 0 };
    }
    per
      .get(person)!
      .push({
        idx: i, at: tickAt, own: actual ? tickAt : told,
        book: tickAt.day,
        entered: ev[i].enteredAt, amount: amt(i, b.amount, "tick amount"), rest: b.type === "payRest",
        sep: person.startsWith("rest#dup"),
      });
  }
  const occAmount = new Map([...payOcc, ...billOcc].map((o) => [o.key, o.amount]));
  const chosenTicks = (key: string, isBill: boolean): Tick[] => {
    const per = ticks.get(key);
    if (!per) return [];
    const rests = [...per.entries()].filter(([who]) => who.startsWith("rest#")).flatMap(([, l]) => l);
    const people = [...per.entries()].filter(([who]) => !who.startsWith("rest#"));
    const chosen = chosenPlain(key, people, isBill);
    // D11 "one record per bill or pay occurrence": partners' ticks of one
    // occurrence are the same payment, so a "was it in the balance" answer given
    // on any of them is the answer for the one that counts (D19 point 6: "one
    // answer per balance and item. A partner's tick follows it").
    for (const t of chosen) {
      if (inBalance.has(t.idx)) continue;
      const mine = people.find(([, l]) => l.includes(t))?.[0];
      const others = people.filter(([who]) => who !== mine).flatMap(([, l]) => l).filter((x) => inBalance.has(x.idx));
      others.sort((x, y) => stamp(x.entered) - stamp(y.entered) || x.idx - y.idx);
      if (others.length) inBalance.set(t.idx, inBalance.get(others[others.length - 1].idx)!);
    }
    return [...chosen, ...rests];
  };
  const chosenPlain = (key: string, people: [string, Tick[]][], isBill: boolean): Tick[] => {
    if (people.length === 0) return [];
    // A further "paid" tick of an occurrence its person had already fully paid is a
    // duplicate and counts once (§3 rulings, first round).
    const expected = isBill ? Infinity : occAmount.get(key) ?? Infinity;
    people = people.map(([who, list]) => {
      let sum = 0;
      const kept: Tick[] = [];
      for (const t of [...list].sort((x, y) => stamp(x.entered) - stamp(y.entered) || x.idx - y.idx)) {
        if (sum >= expected) continue;
        kept.push(t);
        sum += t.amount;
      }
      return [who, kept] as [string, Tick[]];
    });
    if (people.length === 1) return people[0][1];
    const pick = conflictPick.get(key);
    if (pick !== undefined) for (const [, list] of people) if (list.some((t) => t.idx === pick)) return list;
    const total = (l: Tick[]) => l.reduce((a, t) => a + t.amount, 0);
    const lists = people.map((p) => p[1]);
    // a duplicate counts once: keep the one the app learned first
    const first = (l: Tick[]) => Math.min(...l.map((t) => stamp(t.entered)));
    // cautious: the larger bill payment, the smaller pay; equal amounts are one payment
    return lists.reduce((a, b) => {
      if (total(a) === total(b)) return first(a) <= first(b) ? a : b;
      if (isBill) return total(a) > total(b) ? a : b;
      return total(a) < total(b) ? a : b;
    });
  };

  const postings: Posting[] = [];
  const add = (p: Omit<Posting, "day">, day: Day) => postings.push({ ...p, day });
  const atStamp = (d: Day) => dayNo(d) * 1440;
  /** A posting of a D19 item, inside (or counted after) the balances that asked about it. */
  const addD19 = (p: Omit<Posting, "day" | "d19" | "inside">, day: Day, item: D19Item, inside: boolean) =>
    add({ ...p, d19: item.bals, inside }, day);

  // pay occurrences
  interface PayState {
    occ: Occ;
    received: number; // received amount, as of today
    receivedFlag: boolean;
    /** D19 point 4: due on a balance's own day, no answer, no tick: neither received nor expected. */
    question: boolean;
  }
  const payState: PayState[] = [];
  /**
   * README §8.5 P-10: a tick of this pay made and dated before its day,
   * held by the newest balance given before the tick was deleted (a balance
   * of an earlier day than the pay's), the tick deleted, and no balance
   * given since the delete. Then the deposit is in question.
   */
  const earlyTickWithdrawn = (tpl: string, day: Day): boolean => {
    const balances = ev
      .map((e, i) => ({ e, i }))
      .filter(({ e, i }) => e.body.type === "updateBalance" && visible[i] && !removed.has(i));
    return ev.some((e, i) => {
      const b = e.body;
      if (b.type !== "tickPay" || b.templateId !== tpl || b.occurrence !== day || !removed.has(i) || !visible[i]) return false;
      if (!(e.at.day < day)) return false;
      const delIdx = ev.findIndex((d, j) => visible[j] && d.body.type === "delete" && d.body.eventIndex === i);
      if (delIdx < 0) return false;
      const delAt = stamp(ev[delIdx].enteredAt);
      const before = balances.filter(({ e: k }) => stamp(k.enteredAt) < delAt);
      if (!before.length) return false;
      const K = before.reduce((a, c) => (stamp(c.e.enteredAt) > stamp(a.e.enteredAt) || (stamp(c.e.enteredAt) === stamp(a.e.enteredAt) && c.i > a.i) ? c : a));
      if (!(K.e.at.day < day)) return false;
      if (!(stamp(e.enteredAt) < stamp(K.e.enteredAt) && stamp(e.at) <= stamp(K.e.enteredAt))) return false;
      return !balances.some(({ e: k }) => stamp(k.enteredAt) > delAt);
    });
  };
  for (const o of payOcc) {
    const list = chosenTicks(o.key, false);
    const skipped = skips.has(o.key) && list.length === 0;
    if (skipped) continue;
    let received = 0;
    let flag = false;
    let question = false;
    // Round 3 D3b (r3-27; the user's legacy-balance decision and P-13 of
    // 2026-12-21): a version-1 balance's recorded reading is an assumption;
    // the person's own answer on a tick of the occurrence (D7, shared by
    // partners' ticks under D11) is a verified fact and decides over it.
    const item = toldOver(d19Tpl.get(o.key), list);
    const got = (day: Day, amount: number) => {
      if (day <= today) {
        received += amount;
        flag = true;
      }
    };
    if (item) {
      // README D19 points 2, 4 and 5.
      // r3-47: a separate pay is governed by the occurrence's answer only when that
      // answer is Yes (D19 point 5: a payment typed for an item already in the balance
      // is the same money, as the app links it).
      const plain = list.filter((t) => !t.rest && (!t.sep || item.ans === true));
      const tickBase = (t: Tick) => ({ kind: "pay" as const, entered: stamp(t.entered), idx: t.idx, amount: t.amount, user: true, occ: o.key });
      const inBal = (t: Tick) => addD19({ ...tickBase(t), at: atStamp(o.day) }, o.day, item, true);
      const ownMoment = (t: Tick) => {
        const m = afterNo(t.own, item);
        addD19({ ...tickBase(t), at: m.at }, m.day, item, false);
        return m.day;
      };
      if (item.ans === true) {
        // Yes: received, inside the balance; a later tick is the same money and its amount replaces the scheduled one.
        // r3-49 (the user's decision of 2026-12-24, D19 point 5 over the ask-once rule): a pay typed
        // for it is that same money and replaces the tick: one pay, at the newest amount typed.
        if (plain.some((t) => t.sep)) {
          const last = plain.reduce((a, b) => (stamp(b.entered) > stamp(a.entered) || (stamp(b.entered) === stamp(a.entered) && b.idx > a.idx) ? b : a));
          inBal(last);
          got(o.day, last.amount);
        } else if (plain.length)
          for (const t of plain) {
            inBal(t);
            got(o.day, t.amount);
          }
        else {
          addD19({ kind: "pay", at: atStamp(o.day), entered: atStamp(o.day), idx: -1, amount: o.amount, user: true, occ: o.key }, o.day, item, true);
          got(o.day, o.amount);
        }
      } else if (item.ans === false) {
        // No: still to come; a tick is new money at its own moment (a direct deposit too).
        for (const t of plain) got(ownMoment(t), t.amount);
      } else if (plain.length) {
        // In question, then ticked: it has arrived; cautiously inside the balance
        // (the D7 reading for money in) unless the tick is answered "not in it".
        for (const t of plain)
          if (inBalance.get(t.idx) === false) got(ownMoment(t), t.amount);
          else {
            inBal(t);
            got(o.day, t.amount);
          }
      } else question = true;
      // r3-47: a separate pay (rest#dup: answered "Different", the user's decision of
      // 2026-12-23) is not the occurrence's money: posted at its own moment, read by D7
      // as any entry; the D19 answer about the occurrence does not govern it.
      for (const t of list.filter((x) => x.sep && item.ans !== true)) {
        add({ kind: "pay", at: stamp(t.own), entered: stamp(t.entered), idx: t.idx, amount: t.amount, user: true, occ: o.key }, t.own.day);
        got(t.own.day, t.amount);
      }
    } else if (list.length) {
      for (const t of list) {
        // r3-51 (the user's decision of 2026-12-23: "No" = a separate pay, counted at
        // its own moment; r3-47 for an occurrence with a D19 question): with no D19
        // question either, a separate pay is not the occurrence's money, so D7's
        // reading of a tick made after a balance (on the due day, inside it) does not
        // apply to it.
        if (t.sep) {
          add({ kind: "pay", at: stamp(t.own), entered: stamp(t.entered), idx: t.idx, amount: t.amount, user: true, occ: o.key }, t.own.day);
          got(t.own.day, t.amount);
          continue;
        }
        add({ kind: "pay", at: stamp(t.at), entered: stamp(t.entered), idx: t.idx, amount: t.amount, user: true, occ: o.key, ...(t.book !== t.at.day ? { bookMonth: monthOf(t.book) } : {}) }, t.at.day);
        got(t.at.day, t.amount);
      }
    } else if (payTpl.get(o.tpl)!.directDeposit && o.day <= today && earlyTickWithdrawn(o.tpl, o.day)) {
      // README §8.5 P-10 (approved 2026-12-21): the early tick a balance held
      // was deleted, so the deposit is in question (decision 1; D22).
      question = true;
    } else if (payTpl.get(o.tpl)!.directDeposit && o.day <= today) {
      add({ kind: "pay", at: atStamp(o.day), entered: atStamp(o.day), idx: -1, amount: o.amount, user: false, occ: o.key }, o.day);
      got(o.day, o.amount);
    }
    payState.push({ occ: o, received, receivedFlag: flag, question });
  }

  // bill occurrences
  interface BillState {
    occ: Occ;
    remaining: number;
    /** r4-8: an amount-varies bill's real amount, once known. */
    real?: number;
  }
  const billState: BillState[] = [];
  const p12Rests: { month: string; amount: number }[] = [];
  for (const o of billOcc) {
    const list = chosenTicks(o.key, true);
    if (skips.has(o.key) && list.length === 0) continue;
    let paid = 0;
    let any = false;
    let posted = false;
    let postedAmount = 0;
    const item = d19Tpl.get(o.key);
    const tpl = billTpl.get(o.tpl)!;
    const got = (day: Day, amount: number) => {
      posted = true;
      postedAmount += amount;
      if (day <= today) {
        paid += amount;
        any = true;
      }
    };
    if (item) {
      // README D19 points 2, 4 and 5 (bills, autopay included).
      const plain = list.filter((t) => !t.rest);
      const tickBase = (t: Tick) => ({ kind: "bill" as const, entered: stamp(t.entered), idx: t.idx, amount: t.amount, user: true });
      for (const t of plain) {
        // per tick: ticks by one person are separate payments (§3 rulings); partners'
        // duplicate ticks share their answer already (chosenTicks, D11)
        // r3-27: over a version-1 reading, the person's own D7 answer on the tick decides.
        const later = item.v1 && inBalance.has(t.idx) ? inBalance.get(t.idx) : item.ans ?? inBalance.get(t.idx);
        if (later === true) {
          // Yes: the same money, inside the balance
          addD19({ ...tickBase(t), at: atStamp(o.day) }, o.day, item, true);
          got(o.day, t.amount);
        } else {
          // No: the tick moves money at its own moment, never before the balance
          // it was not in (D19 point 6). Unanswered: cautiously not inside, "B − a
          // at the tick's moment" (D19 point 5; D7: "for an occurrence due on the
          // balance's own day, D19 decides").
          // Either way the money moved no earlier than the balance it is not
          // inside: D7 dates a tick entered after a balance, for an occurrence
          // due before that balance's moment, no earlier than the due day, and
          // D22 moves B by an entry counted after K "just after τ_K". So the
          // tick's own (earlier) moment never puts it in an earlier month.
          const m = afterNo(t.own, item);
          addD19({ ...tickBase(t), at: m.at }, m.day, item, false);
          got(m.day, t.amount);
        }
      }
      if (!plain.length && item.ans === true) {
        addD19({ kind: "bill", at: atStamp(o.day), entered: atStamp(o.day), idx: -1, amount: o.amount, user: true }, o.day, item, true);
        got(o.day, o.amount);
      } else if (!plain.length && item.ans === false && tpl.autoPay && o.day < today) {
        // "An autopay answered No is paid at the end of day(K)": still due on
        // day(K) itself (E71: B 59000, Due 9000 on Dec 15; B 53000 on Dec 16).
        const at = atStamp(o.day) + END_OF_DAY;
        addD19({ kind: "bill", at, entered: at, idx: -1, amount: o.amount, user: false }, o.day, item, false);
        got(o.day, o.amount);
      }
      // unanswered and unticked: still due, not taken from B (an autopay included)
      for (const t of list.filter((x) => x.rest)) {
        // Round 3 D3 (the user's decision of 2026-12-21, r3-22): the rest of a bill
        // answered "Yes, already in this balance" is the same money (D19 point 5,
        // P-13): inside that balance, on the due day.
        if (item.ans === true && t.at.day <= today) {
          addD19({ ...tickBase(t), at: atStamp(o.day) }, o.day, item, true);
          got(o.day, t.amount);
          continue;
        }
        add({ kind: "bill", at: stamp(t.at), entered: stamp(t.entered), idx: t.idx, amount: t.amount, user: true, ...(t.book !== t.at.day ? { bookMonth: monthOf(t.book) } : {}) }, t.at.day);
        got(t.at.day, t.amount);
      }
    } else if (list.length) {
      for (const t of list) {
        add({ kind: "bill", at: stamp(t.at), entered: stamp(t.entered), idx: t.idx, amount: t.amount, user: true, ...(t.book !== t.at.day ? { bookMonth: monthOf(t.book) } : {}) }, t.at.day);
        got(t.at.day, t.amount);
      }
    } else if (tpl.autoPay && o.day <= today) {
      add({ kind: "bill", at: atStamp(o.day), entered: atStamp(o.day), idx: -1, amount: o.amount, user: false }, o.day);
      got(o.day, o.amount);
    }
    // README §8.5 P-12 (approved with a change, 2026-12-21): a bill paid by hand,
    // due on the day of a balance the released app saved (version 1), ticked
    // below its amount before that balance, in an ended legacy month. From the
    // migration the unpaid rest is owed (Due, reserved at once) and B stays the
    // typed balance until it is paid; the legacy month keeps the released app's
    // total (the whole bill: protected savings kept, D20) and the rest, still in
    // the bank, is rollover that its Due reserves.
    const p12K =
      !tpl.autoPay && !tpl.amountVaries && RF !== undefined &&
      o.day.slice(0, 7) < RF && o.day.slice(0, 7) < today.slice(0, 7)
        ? bals.filter((K) => K.v1 && K.day === o.day).sort((a, b) => b.entered - a.entered)[0]
        : undefined;
    const p12Rest =
      p12K && list.some((t) => stamp(t.entered) < p12K.entered)
        ? Math.max(0, o.amount - list.filter((t) => stamp(t.entered) < migStamp).reduce((a, t) => a + t.amount, 0))
        : 0;
    if (p12Rest > 0) {
      p12Rests.push({ month: o.day.slice(0, 7), amount: p12Rest });
    } else if (!posted && RF !== undefined && o.day.slice(0, 7) < RF && o.day.slice(0, 7) < today.slice(0, 7)) {
      // §10.3: an ended legacy month keeps the released app's rule, which counted
      // a bill left unpaid as spent on its day, for B as well; D8 (still owed
      // later) applies from rolloverFrom on.
      const p = { kind: "bill" as const, at: atStamp(o.day), entered: atStamp(o.day), idx: -1, amount: o.amount, user: false };
      if (item) addD19(p, o.day, item, false);
      else add(p, o.day);
      paid = o.amount;
      any = true;
    } else if (any && !tpl.amountVaries && item?.ans !== true && paid < o.amount && RF !== undefined && o.day.slice(0, 7) < RF && o.day.slice(0, 7) < today.slice(0, 7)) {
      // §10.3, the same for the rest of a part-paid bill of an ended legacy
      // month: the part left unpaid counts as paid on its day (B too) and
      // never comes back as Due (D8 starts at rolloverFrom).
      const p = { kind: "bill" as const, at: atStamp(o.day), entered: atStamp(o.day), idx: -1, amount: o.amount - paid, user: false };
      if (item) addD19(p, o.day, item, false);
      else add(p, o.day);
      paid = o.amount;
    }
    // D19 point 2 (bill answered Yes: "paid, inside the balance: in bills paid
    // (a), not in Due") with point 5 (a later tick's amount replaces the
    // scheduled amount): a Yes-answered bill leaves nothing due.
    const settled = paid >= o.amount || (any && tpl.amountVaries) || (any && item?.ans === true);
    // r4-8 (Q4, the user's ruling of 2026-12-24): a bill whose amount varies
    // is known at its real amount once paid (what was paid) or once a
    // payment is entered for a later day (that payment, still to pay until
    // its day); that amount stands in for the scheduled one in Due and in a
    // paycheck's bills before saving.
    const real = !tpl.amountVaries || item?.ans === true ? undefined : any ? paid : posted ? postedAmount : undefined;
    billState.push({ occ: o, remaining: settled ? 0 : real !== undefined ? Math.max(0, real - paid) : o.amount - paid, real });
  }

  // Ticks of an occurrence the schedule does not have (a template edit moved its
  // day, FW NEEDS 2d): the entry still moved money (§2.3: a ticked bill is money
  // out, ticked pay money in), once (D11), and settles no occurrence (D10: an
  // entry links only to an occurrence that exists).
  for (const [key, per] of ticks) {
    if (occAmount.has(key) || per.size === 0) continue;
    const tpl = key.split("|")[0];
    const isBill = billTpl.has(tpl);
    if (!isBill && !payTpl.has(tpl)) continue;
    for (const t of chosenTicks(key, isBill))
      add({ kind: isBill ? "bill" : "pay", at: stamp(t.at), entered: stamp(t.entered), idx: t.idx, amount: t.amount, user: true, ...(isBill ? {} : { occ: key }), ...(t.book !== t.at.day ? { bookMonth: monthOf(t.book) } : {}) }, t.at.day);
  }

  // other entries
  const laterSpend: { day: Day; amount: number }[] = [];
  const expectedIncome: { day: Day; amount: number }[] = [];
  /** D19 point 4: spending entered ahead for a balance's own day, unanswered: a bill still due. */
  const d19DueSpend: { day: Day; amount: number }[] = [];
  /** D19 point 4: one-off income entered ahead for a balance's own day, unanswered: in question. */
  const questionIncome: { day: Day; amount: number }[] = [];
  for (const i of liveIdx) {
    const e: Event = ev[i];
    const b = e.body;
    const base = { at: stamp(e.at), entered: stamp(e.enteredAt), idx: i, user: true };
    const item = d19Entry.get(i);
    switch (b.type) {
      case "spend": {
        const amount = amt(i, b.amount, "spend");
        if (item) {
          // README D19 points 2 and 4 (spending entered ahead for day(K)).
          const ans = item.ans ?? inBalance.get(i);
          if (ans === true) addD19({ ...base, kind: "spend", at: atStamp(e.at.day), amount }, e.at.day, item, true);
          // No: "spending lowers B at the end of day(K)"; until then it is spending
          // dated later (in Due and cash(t)), like the autopay answered No (E71).
          else if (ans === false && e.at.day < today) addD19({ ...base, kind: "spend", at: atStamp(e.at.day) + END_OF_DAY, amount }, e.at.day, item, false);
          else d19DueSpend.push({ day: e.at.day, amount });
        } else if (e.at.day > today) laterSpend.push({ day: e.at.day, amount });
        else add({ ...base, kind: "spend", amount }, e.at.day);
        break;
      }
      case "cardSpend": {
        const amount = amt(i, b.amount, "card spend");
        // §2.3: a card purchase is spending, so one dated later is in Due until its day
        if (e.at.day > today) laterSpend.push({ day: e.at.day, amount });
        else add({ ...base, kind: e.at.day < CARD_TRACKING_START ? "spend" : "cardSpend", amount }, e.at.day);
        break;
      }
      case "refund":
        add(
          { ...base, kind: b.to === "card" && e.at.day >= CARD_TRACKING_START ? "refundCard" : "refundBank", amount: amt(i, b.amount, "refund") },
          e.at.day
        );
        break;
      case "income": {
        const amount = amt(i, b.amount, "income");
        const ahead = e.enteredAt.day < e.at.day;
        const c = confirmOf.get(i);
        const ce = c !== undefined ? ev[c] : undefined;
        const confirmed = ce !== undefined && ce.at.day <= today;
        // §10.3 (D20): in a legacy month the released app's rule holds exactly:
        // money in counts "one-off income dated in m", and the released app
        // counted income entered ahead on its date with no tick (MR-67); D1
        // never applies to legacy months (§10.5 point 4).
        // Round 3 D3c (MR-90, the user's decision of 2026-12-22): saved ahead
        // by the released app (before the update) and dated on a day before
        // the update's day, it counts on its date as that app counted it,
        // also in the update's month (r3-31).
        const migDay = s.migratedAt?.day ?? (RF !== undefined ? `${RF}-01` : "");
        const v1Counted = RF !== undefined && stamp(e.enteredAt) < migStamp && e.at.day < migDay;
        const legacyAhead = ahead && !confirmed && RF !== undefined && (monthOf(e.at.day) < RF || v1Counted) && e.at.day <= today;
        // README §8.5 round 3 Q-B (round3-design §2, r3-37): the entry was made
        // when it was entered ahead. Confirmed "Received" for a day by a balance
        // made after the entry (same month), it is inside that balance until D7
        // is answered: No puts it after; otherwise its money is by that balance
        // (cautious). The earliest such balance (inside it, inside every later one).
        const qbBal = (() => {
          if (ce === undefined || (inBalance.get(c!) ?? inBalance.get(i)) === false) return undefined;
          let best: (typeof ev)[number] | undefined;
          for (const j of liveIdx) {
            const x = ev[j];
            if (x.body.type !== "updateBalance" || stamp(x.enteredAt) < migStamp) continue;
            if (stamp(x.enteredAt) <= stamp(e.enteredAt) || monthOf(x.at.day) !== monthOf(ce.at.day) || x.at.day < ce.at.day) continue;
            if (!best || stamp(x.enteredAt) < stamp(best.enteredAt)) best = x;
          }
          return best;
        })();
        const qb = <P extends { at: number; entered: number }>(p: P): P =>
          qbBal ? { ...p, at: Math.min(p.at, stamp(qbBal.at) - 0.25), entered: stamp(e.enteredAt), qbMade: true } : p;
        const confirmPosting = () => ({
          kind: "income" as const,
          at: stamp(ce!.at),
          entered: stamp(ce!.enteredAt),
          idx: c!,
          user: true,
          amount: int((ce!.body as any).amount, "confirmed income"),
        });
        if (item) {
          // README D19 points 2, 4 and 5 (income entered ahead for day(K)).
          const yes = (p: Omit<Posting, "day" | "d19" | "inside">) => addD19({ ...p, at: atStamp(e.at.day) }, e.at.day, item, true);
          if (item.ans === true) yes(confirmed ? confirmPosting() : { ...base, kind: "income", amount });
          else if (item.ans === false) {
            if (confirmed) {
              const m = afterNo(ce!.at, item);
              addD19(qb({ ...confirmPosting(), at: m.at }), m.day, item, false);
            } else if (legacyAhead) {
              // §10.3: counted on its date, on top of the (version-1) balance (M3 (b)).
              const m = afterNo(e.at, item);
              addD19({ ...base, kind: "income", amount, at: m.at }, m.day, item, false);
            } else expectedIncome.push({ day: e.at.day, amount });
          } else {
            const later = confirmed ? inBalance.get(c!) ?? inBalance.get(i) : inBalance.get(i);
            if (confirmed && later === false) {
              const m = afterNo(ce!.at, item);
              addD19({ ...confirmPosting(), at: m.at }, m.day, item, false);
            }
            else if (confirmed) yes(confirmPosting());
            else if (later === true) yes({ ...base, kind: "income", amount });
            else if (later === false) expectedIncome.push({ day: e.at.day, amount });
            else questionIncome.push({ day: e.at.day, amount });
          }
        } else if (!ahead) add({ ...base, kind: "income", amount }, e.at.day);
        else if (confirmed) add(qb(confirmPosting()), ce!.at.day);
        else if (legacyAhead) add({ ...base, kind: "income", amount }, e.at.day);
        else expectedIncome.push({ day: e.at.day, amount });
        break;
      }
      case "cardPayment":
        add({ ...base, kind: "cardPay", amount: int(b.amount, "card payment") }, e.at.day);
        break;
      case "cardSet":
        add({ ...base, kind: "cardSet", amount: int(b.owed, "card owed") }, e.at.day);
        break;
      case "moveToSavings":
        add({ ...base, kind: "move", amount: int(b.amount, "move") }, e.at.day);
        break;
      case "takeFromSavings":
        add({ ...base, kind: "takeout", amount: int(b.amount, "take-out") }, e.at.day);
        break;
      case "setSavings":
        if (stamp(e.at) < setCut) add({ ...base, kind: "setSavings", amount: int(b.amount, "savings amount") }, e.at.day);
        break;
      case "updateBalance":
        add({ ...base, kind: "balance", amount: int(b.typed, "balance") }, e.at.day);
        break;
      default:
        break;
    }
  }
  // the opening balance: an Update balance at the start moment
  add(
    { kind: "balance", at: stamp(s.start), entered: stamp(s.start), idx: -1, amount: int(s.openingBalance, "opening balance"), user: true },
    s.start.day
  );

  // ---- §10.2 M3 (c), §10.5 (D20, D22 point 5): a balance the released app
  // saved (version 1) is a stored difference until the migration; its anchor
  // is B⁻(K) + the stored difference, with B⁻ read when the migration runs.
  // So an entry inside K deleted after K was saved and before the migration
  // moved B (as the released app showed it), and the anchor keeps that move:
  // X_K − the entry's bank effect inside K. After the migration D22 holds.
  const v1Shift = new Map<number, number>();
  const insideOf = new Map<string, number>();
  if (!noV1Shift && RF !== undefined)
    ev.forEach((d, di) => {
      if (!visible[di] || d.body.type !== "delete" || stamp(d.enteredAt) >= migStamp) return;
      const j = d.body.eventIndex;
      const target = ev[j];
      if (!target || target.body.type === "updateBalance") return;
      const hit = bals.filter((K) => K.v1 && stamp(target.enteredAt) < K.entered && K.entered < stamp(d.enteredAt));
      if (!hit.length) return;
      const s2: Scenario = { ...s, events: ev.map((e, i) => (i === di ? { ...e, body: { type: "delete", eventIndex: -1 } as Event["body"] } : e)) };
      const inner = compute(s2, evalAt, knowAt, setCut, takeoutCut, true);
      for (const K of hit) v1Shift.set(K.idx, (v1Shift.get(K.idx) ?? 0) - (inner.inside.get(`${j}|${K.idx}`) ?? 0));
    });

  // ---- day-by-day simulation up to today
  // §10.3: an ended legacy month with nothing entered or ticked was not
  // tracked by the app before the update and added nothing (its automatic
  // items included); D14 applies from rolloverFrom on.
  const userMonthsLegacy = new Set(postings.filter((p) => p.user && p.day <= today).map((p) => monthOf(p.day)));
  const untrackedLegacy = (p: Posting) =>
    !p.user && RF !== undefined && monthOf(p.day) < RF && monthOf(p.day) < monthOf(today) && !userMonthsLegacy.has(monthOf(p.day));
  const due = postings.filter((p) => p.day <= today && !untrackedLegacy(p));
  // README §8.5 P-1's principle for bank entries (round 3 D3b, r3-29): a
  // plain bank posting stands where the app learns it, never at the
  // scenario's hidden minute. Made on its own day: at the moment it was made
  // (an Apple Pay purchase at its purchase time; a partner's entry when the
  // partner made it), so one made after a balance that day is after it.
  // Typed on a later day for an earlier one (only its day is known): at the
  // start of its day, so on a balance's own day countsAfter decides by when
  // it was made (D7). Its day and month are unchanged.
  const BANK2 = new Set<string>(["income", "spend", "refundBank", "cardPay"]);
  const orderAt = (p: Posting) => {
    // A balance stands where it was typed (the app orders by when each was made).
    if (p.kind === "balance") return p.entered;
    if (p.qbMade) return p.at;
    if (!(p.idx >= 0 && !p.d19 && BANK2.has(p.kind) && p.at === stamp(ev[p.idx].at))) return p.at;
    const e = ev[p.idx];
    const method = (e.body as { method?: string }).method;
    const made = method === "applePay" ? e.at : method === "partner" ? (stamp(e.at) <= stamp(e.enteredAt) ? e.at : e.enteredAt) : e.enteredAt;
    return made.day !== e.at.day ? atStamp(p.day) - 0.5 : stamp(made);
  };
  due.sort((a, b) => orderAt(a) - orderAt(b) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.idx - b.idx);
  const byDay = new Map<Day, Posting[]>();
  for (const p of due) {
    if (!byDay.has(p.day)) byDay.set(p.day, []);
    byDay.get(p.day)!.push(p);
  }
  const firstDay = due.length ? (due[0].day < startDay ? due[0].day : startDay) : startDay;

  const books = new Map<string, MonthBook>();
  const book = (m: string) => {
    if (!books.has(m)) books.set(m, emptyBook());
    return books.get(m)!;
  };
  // §8.5 P-12: the rest counts in its legacy month's total (V) without leaving the bank.
  for (const r of p12Rests) {
    book(r.month).bills += r.amount;
    book(r.month).p12 += r.amount;
  }
  const balanceDays = due.filter((p) => p.kind === "balance").map((p) => p.day);

  let B = 0;
  let C = 0;
  let S = 0;
  let R = 0;
  let U = 0;
  let V = 0; // D20: the legacy months, netted
  // applied postings, for the D7 anchors
  const bankApplied: { p: Posting; delta: number }[] = [];
  const cardApplied: { p: Posting; delta: number }[] = [];
  /** Is an already-applied bank posting counted after balance K (not inside its typed figure)? */
  const countsAfter = (p: Posting, delta: number, K: Bal): boolean => {
    // D19: an item asked about at K is inside exactly when answered Yes (or read
    // so); inside it, so inside every later balance (D19 point 1, §11 inBalance).
    if (p.d19 && p.inside) return false;
    if (p.d19?.has(K.idx)) return true;
    // created before K: inside (D7, D22)
    if (p.entered <= K.entered) return false;
    // created after K, dated before it: ambiguous (D7). An answer decides.
    const ans = inBalance.get(p.idx);
    if (ans !== undefined) return !ans;
    // §10.2 M3 (a): a balance saved before the migration, an entry made after it
    // and before the migration: the released app counted it on top of the balance.
    // The user's decision of 2026-12-21 keeps that reading for money out only (it
    // is D7's cautious one too); money in falls to the cautious default below
    // (legacy-balance-cases.md #1620).
    if (K.v1 && p.entered < migStamp && !(delta > 0)) return true;
    // Cautious default: money out is not yet in the balance (keeps counting), money in already is.
    return delta < 0;
  };

  const closeMonth = (m: string) => {
    const k = book(m);
    const result = k.inc - k.spend + k.refunds - k.bills - k.cardPurch - k.older;
    const netMoves = k.movesIn - k.takeouts;
    const counted = k.user || balanceDays.some((d) => d > lastOf(m));
    const legacy = RF !== undefined && m < RF;
    if (legacy) {
      // D20 point 3, §10.3: legacy months keep the released app's rule exactly
      // and are NETTED into one figure V; a positive V is protected savings, a
      // negative V is Behind (R). D14 does not apply to them.
      const v = result + k.corr - netMoves;
      const before = V;
      V += v;
      S += Math.max(V, 0) - Math.max(before, 0);
      R += Math.min(V, 0) - Math.min(before, 0);
      // §8.5 P-12: the unpaid rest the total counts is still in the bank: rollover, reserved by its Due.
      R += k.p12;
    } else if (!counted) {
      const v = result + k.corr - netMoves;
      if (v > 0) U += v;
      else R += v;
    } else {
      const saveM = Math.min(goalOf(m), k.inc);
      const kept = Math.min(saveM, Math.max(result, 0));
      S += kept;
      R += result + k.corr - netMoves - kept;
    }
    if (S < 0) {
      R += S;
      S = 0;
    }
  };

  for (let n = dayNo(firstDay), month = monthOf(firstDay); n <= dayNo(today); n++) {
    const day = fromNo(n);
    if (monthOf(day) !== month) {
      closeMonth(month);
      month = monthOf(day);
    }
    // README §8.5 P-1: the card's own order within the day (toldCardKey);
    // its bank side (a payment leaving the bank) stays in the day's order.
    const cardToday: Posting[] = [];
    for (const p of byDay.get(day) || []) {
      const k = book(p.bookMonth ?? monthOf(day));
      if (p.user) k.user = true;
      if (p.kind === "cardSpend" || p.kind === "refundCard" || p.kind === "cardSet") {
        if (p.kind === "cardSpend") k.cardPurch += p.amount;
        if (p.kind === "refundCard") k.refunds += p.amount;
        cardToday.push(p);
        continue;
      }
      if (p.kind === "cardPay") {
        B -= p.amount;
        bankApplied.push({ p, delta: -p.amount });
        cardToday.push(p);
        continue;
      }
      switch (p.kind) {
        case "pay":
        case "income":
          B += p.amount;
          k.inc += p.amount;
          bankApplied.push({ p, delta: p.amount });
          break;
        case "spend":
          B -= p.amount;
          k.spend += p.amount;
          bankApplied.push({ p, delta: -p.amount });
          break;
        case "bill":
          B -= p.amount;
          k.bills += p.amount;
          bankApplied.push({ p, delta: -p.amount });
          break;
        case "refundBank":
          B += p.amount;
          k.refunds += p.amount;
          bankApplied.push({ p, delta: p.amount });
          break;
        case "move":
          S += p.amount;
          k.movesIn += p.amount;
          break;
        case "takeout": {
          // "A take-out larger than the savings total is refused": judged with what
          // the app knew when it was made, without the take-out itself.
          if (!refusedCache.has(s)) refusedCache.set(s, new Map());
          const cache = refusedCache.get(s)!;
          // Never with knowledge from after the reading moment (FW NEEDS 2b):
          // the judging moment is capped at what the app knows now.
          const e = ev[p.idx];
          let when = stamp(e.enteredAt) > stamp(e.at) ? e.enteredAt : e.at;
          if (stamp(when) > know) when = knowAt;
          const key = `${p.idx}@${stamp(when)}`;
          if (!cache.has(key)) {
            // Savings set at or after the take-out's moment are left out as well, so
            // that nested readings always go strictly back in time (FW NEEDS 2e).
            const n0 = compute(s, e.at, when, stamp(e.at), stamp(e.at)).n;
            cache.set(key, p.amount > Math.max(n0.S, 0) + n0.SaveHeld);
          }
          if (cache.get(key)) break;
          S -= p.amount;
          k.takeouts += p.amount;
          break;
        }
        case "balance": {
          // D22: correction(K) = X_K − B⁻(K), worked out from the entries as they are now.
          const K = balOf.get(p.idx)!;
          let after = 0;
          for (const a of bankApplied) {
            if (countsAfter(a.p, a.delta, K)) after += a.delta;
            else if (a.p.idx >= 0) insideOf.set(`${a.p.idx}|${K.idx}`, (insideOf.get(`${a.p.idx}|${K.idx}`) ?? 0) + a.delta);
          }
          const known = B - after;
          const X = p.amount + (v1Shift.get(K.idx) ?? 0);
          k.corr += X - known;
          B = X + after;
          break;
        }
        case "setSavings": {
          // the saving held as the app showed it when the user confirmed (D18)
          const confirmedAt: Moment = { day: fromNo(Math.floor(p.entered / 1440)), minute: p.entered % 1440 };
          // (take-outs at or after this moment are left out: FW NEEDS 2e)
          const before = compute(s, { day: p.day, minute: p.at % 1440 }, confirmedAt, p.at, Math.min(p.at, takeoutCut)).n.SaveNow;
          const newS = p.amount - before;
          R += S - newS;
          S = newS;
          break;
        }
      }
    }
    cardToday.sort((a, b) => cmpCardKey(toldCardKey2(ev[a.idx], a.kind), toldCardKey2(ev[b.idx], b.kind)) || a.idx - b.idx);
    // A refund or payment typed on another day for a set's own day has no time
    // (the end of the day); entered after the set it is cautiously in it (README
    // §3 rulings, D7 for the card): it goes just before the latest such set,
    // unless answered "not in it".
    for (const p of [...cardToday]) {
      if ((p.kind !== "refundCard" && p.kind !== "cardPay") || toldCardKey2(ev[p.idx], p.kind)[0] !== 1440 || inBalance.get(p.idx) === false) continue;
      const set = [...cardToday].reverse().find((q) => q.kind === "cardSet" && q.entered < p.entered);
      if (!set) continue;
      cardToday.splice(cardToday.indexOf(p), 1);
      cardToday.splice(cardToday.indexOf(set), 0, p);
    }
    for (const p of cardToday) {
      const k = book(monthOf(day));
      switch (p.kind) {
        case "cardSpend":
          C += p.amount;
          cardApplied.push({ p, delta: p.amount });
          break;
        case "refundCard":
          // D21 point 1: off what is owed first; beyond it, a credit (never clamped)
          C -= p.amount;
          cardApplied.push({ p, delta: -p.amount });
          break;
        case "cardPay": {
          // D21 points 2-3: the extra above the verified debt max(C, 0) is a card
          // credit unless the user confirmed previously untracked debt.
          const excess = p.amount - Math.max(C, 0);
          let dC = -p.amount;
          if (excess > 0 && excessAnswer.get(p.idx) === "olderBalance") {
            dC = -(p.amount - excess); // Older card balance paid: lowers L, not spending
            k.older += excess;
          } else if (excess > 0 && excessAnswer.get(p.idx) === "split") {
            // Round 3 (P-6): only the part named was older debt; the rest is a credit.
            const part = Math.min(excess, Math.max(0, excessPart.get(p.idx) ?? 0));
            dC = -(p.amount - part);
            k.older += part;
          }
          C += dC;
          cardApplied.push({ p, delta: dC });
          break;
        }
        case "cardSet": {
          let after = 0;
          // D7 for a set: a purchase entered after it is cautiously not
          // included; a payment or refund to the card (money in for the
          // card) is cautiously already in it, unless answered "no"
          // (README §3 rulings; D7's cautious reading).
          for (const a of cardApplied)
            if (a.p.entered > p.entered && (a.p.kind === "cardSpend" ? inBalance.get(a.p.idx) !== true : inBalance.get(a.p.idx) === false))
              after += a.delta;
          const known = C - after;
          k.older += p.amount - known;
          C = p.amount + after;
          break;
        }
        default:
          break;
      }
    }
  }

  // ---- this month
  const cur = book(M);
  const Rcv = cur.inc;
  // Round 4 (the user's decision 2 of 2026-12-24; model-changes r4-3): pay
  // and income of this month whose day is before today and which has not
  // come is overdue: out of Exp, so out of L and SaveM, and it gets no
  // saving share. Pay due today still counts as to come.
  const overdueDay = (d: Day) => monthOf(d) === M && d < today;
  // r4-10 (the user's answer of 2026-12-24): pay the person said, at a
  // balance, was not in it yet ("No") is overdue as well once its day has
  // passed unticked.
  const expPayOcc = payState.filter((x) => !x.receivedFlag && !x.question && monthOf(x.occ.day) === M && !overdueDay(x.occ.day));
  const expPay = expPayOcc.reduce((a, x) => a + x.occ.amount, 0);
  const expInc = expectedIncome.filter((x) => monthOf(x.day) === M && !overdueDay(x.day)).reduce((a, x) => a + x.amount, 0);
  const Exp = expPay + expInc;
  // D19: pay (and income entered ahead) in question is in the month's pay for SaveM, not in Rcv or Exp
  const qPay = payState.filter((x) => x.question && monthOf(x.occ.day) === M);
  const qInc = questionIncome.filter((x) => monthOf(x.day) === M);
  const inQuestion = qPay.reduce((a, x) => a + x.occ.amount, 0) + qInc.reduce((a, x) => a + x.amount, 0);
  const Due =
    billState.filter((x) => x.remaining > 0 && monthOf(x.occ.day) <= M).reduce((a, x) => a + x.remaining, 0) +
    laterSpend.reduce((a, x) => a + x.amount, 0) +
    d19DueSpend.reduce((a, x) => a + x.amount, 0);
  const SaveM = Math.min(goalOf(M), Rcv + Exp + inQuestion);
  const L =
    Rcv + Exp + cur.refunds + cur.takeouts + cur.corr -
    (cur.spend + cur.bills + Due + cur.cardPurch + cur.movesIn + cur.older) -
    SaveM +
    R;

  // ---- P, and the D23 window bounds
  const paydays = [...new Set(payState.filter((x) => !x.receivedFlag && !x.question && x.occ.day > today).map((x) => x.occ.day))].sort();
  const nextM = monthAfter(M);
  const capBase = plusDays(plusMonths(today, 13), -1);
  // P-5 (round 3, README §8.5, decided 2026-12-21; model-changes r3-9): with
  // no repeating pay waiting at all (none to come, none late this month),
  // the planning period ends at planEnd = max(expected income day, today ⊕
  // 1 month), never past the cap; P = planEnd and the window ends there
  // (H = planEnd + 1). The flows go on two months past it (never past the
  // cap) for the projected gap G. The expected day is the newest
  // "expectedIncome" setting entered by now (a date only, never money).
  const latePay = payState.some((x) => !x.receivedFlag && !x.question && x.occ.day <= today && monthOf(x.occ.day) === M);
  const noPay = paydays.length === 0 && !latePay;
  const expectedIdx = liveIdx
    .filter((i) => ev[i].body.type === "expectedIncome")
    .sort((a, b) => stamp(ev[a].enteredAt) - stamp(ev[b].enteredAt) || a - b);
  const expectedOn: Day | null = expectedIdx.length ? ((ev[expectedIdx[expectedIdx.length - 1]].body as any).on ?? null) : null;
  const monthOn = plusMonths(today, 1);
  const wantedEnd: Day = expectedOn !== null && expectedOn > monthOn ? expectedOn : monthOn;
  const planEnd: Day | null = noPay ? (wantedEnd < capBase ? wantedEnd : capBase) : null;
  const P: Day = planEnd ?? (s.pay.length === 0 || paydays.length === 0 ? `${nextM}-01` : paydays[0]);
  const Emin = plusMonths(P, 1);
  const gapEnd: Day | null = planEnd ? (plusMonths(planEnd, 2) < capBase ? plusMonths(planEnd, 2) : capBase) : null;
  const Cap = gapEnd ?? (Emin > capBase ? Emin : capBase);

  // ---- saving shares (cumulative rounding, bills before saving)
  const scheduledPaydays = [...new Set(payState.map((x) => x.occ.day))].sort();
  const billsInPeriod = (d: Day): number => {
    const next = scheduledPaydays.find((x) => x > d) ?? plusDays(d, 31);
    return billState.filter((b) => b.occ.day >= d && b.occ.day < next).reduce((a, b) => a + (b.real ?? b.occ.amount), 0);
  };
  interface ShareItem {
    day: Day;
    pay: boolean;
    amount: number;
    held: boolean; // received, or in question (D19: held now)
    order: number;
    share: number;
    /** When its money is in the bank or held (in question: the start of its day); expected: never. */
    at: number;
    /** When it was entered (its earliest record); expected: never. */
    entered: number;
  }
  // README §3 (the user's ruling of 2026-12-24 on gap #6328; model-changes
  // r4-5): on one day, pay before one-off income; then the money already in
  // the bank or held, in the order it got there (pay in question from the
  // start of its day), before pay still expected; then by when it was
  // entered.
  const shareRun = (items: ShareItem[], saveM: number) => {
    items.sort(
      (a, b) =>
        (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) ||
        (a.pay === b.pay ? 0 : a.pay ? -1 : 1) ||
        a.at - b.at ||
        a.entered - b.entered ||
        a.order - b.order
    );
    const D = items.reduce((a, x) => a + x.amount, 0);
    if (D <= 0 || saveM <= 0) return;
    let cum = 0n;
    let prev = 0n;
    for (const it of items) {
      cum += BigInt(it.amount);
      const r = roundDiv(BigInt(saveM) * cum, BigInt(D));
      const raw = Number(r - prev);
      prev = r;
      const cap = it.pay ? Math.max(0, it.amount - billsInPeriod(it.day)) : it.amount;
      it.share = Math.max(0, Math.min(raw, cap));
    }
  };
  // this month: received pay (by occurrence day), received one-off (by arrival),
  // pay and income in question (D19, held like received), expected pay
  const items: ShareItem[] = [];
  let order = 0;
  const receivedPayByOcc = new Map<string, { day: Day; amount: number; at: number; entered: number }>();
  for (const p of due) {
    if (monthOf(p.day) !== M) continue;
    if (p.kind === "pay") {
      const key = p.occ!;
      const prevItem = receivedPayByOcc.get(key);
      receivedPayByOcc.set(key, {
        day: key.split("|")[1],
        amount: (prevItem?.amount || 0) + p.amount,
        at: Math.min(prevItem?.at ?? Infinity, p.at),
        entered: Math.min(prevItem?.entered ?? Infinity, p.entered),
      });
    } else if (p.kind === "income") items.push({ day: p.day, pay: false, amount: p.amount, held: true, order: order++, share: 0, at: p.at, entered: p.entered });
  }
  for (const [, v] of receivedPayByOcc) items.push({ day: v.day, pay: true, amount: v.amount, held: true, order: order++, share: 0, at: v.at, entered: v.entered });
  for (const x of qPay) items.push({ day: x.occ.day, pay: true, amount: x.occ.amount, held: true, order: order++, share: 0, at: atStamp(x.occ.day), entered: atStamp(x.occ.day) });
  for (const x of qInc) items.push({ day: x.day, pay: false, amount: x.amount, held: true, order: order++, share: 0, at: atStamp(x.day), entered: atStamp(x.day) });
  const futureShare = new Map<string, number>();
  const expItems: [string, ShareItem][] = expPayOcc.map((x) => [
    x.occ.key,
    { day: x.occ.day, pay: true, amount: x.occ.amount, held: false, order: order++, share: 0, at: Infinity, entered: Infinity },
  ]);
  items.push(...expItems.map((x) => x[1]));
  shareRun(items, SaveM);
  for (const [k, it] of expItems) futureShare.set(k, it.share);
  const sharesHeld = items.filter((x) => x.held).reduce((a, x) => a + x.share, 0);
  // later months up to the end of the D23 window
  for (let m = nextM; m <= monthOf(Cap); m = monthAfter(m)) {
    const occs = payState.filter((x) => !x.receivedFlag && !x.question && monthOf(x.occ.day) === m);
    const its: [string, ShareItem][] = occs.map((x) => [
      x.occ.key,
      { day: x.occ.day, pay: true, amount: x.occ.amount, held: false, order: order++, share: 0, at: Infinity, entered: Infinity },
    ]);
    const total = its.reduce((a, x) => a + x[1].amount, 0);
    shareRun(
      its.map((x) => x[1]),
      Math.min(goalOf(m), total)
    );
    for (const [k, it] of its) futureShare.set(k, it.share);
  }

  // ---- future simulation of money flows (relative to cash in hand today), today .. Cap
  const flowByDay = new Map<number, number>(); // by day number
  const flowAdd = (d: Day, x: number) => {
    const n = dayNo(d);
    flowByDay.set(n, (flowByDay.get(n) || 0) + x);
  };
  for (const b of billState) if (b.remaining > 0) flowAdd(b.occ.day < today ? today : b.occ.day, -b.remaining);
  for (const x of laterSpend) flowAdd(x.day, -x.amount);
  for (const x of d19DueSpend) flowAdd(x.day < today ? today : x.day, -x.amount);
  for (const x of payState)
    if (!x.receivedFlag && !x.question && x.occ.day > today) flowAdd(x.occ.day, x.occ.amount - (futureShare.get(x.occ.key) || 0));
  const full: { day: Day; flow: number }[] = [];
  let run = 0;
  for (let n = dayNo(today); n <= dayNo(Cap); n++) {
    run += flowByDay.get(n) || 0;
    full.push({ day: fromNo(n), flow: run });
  }
  // D23 (§4.2): d* = the latest day up to Cap where cash(t) is lowest (ties to the
  // later day); the window runs to E = max(P ⊕ 1 month, d*), so H = E + 1.
  let low = 0;
  for (let i = 1; i < full.length; i++) if (full[i].flow <= full[low].flow) low = i;
  const E = planEnd ?? (full[low].day > Emin ? full[low].day : Emin);
  const H = plusDays(E, 1);
  const walk = full.slice(0, dayNo(E) - dayNo(today) + 1);
  const pIdx = dayNo(P) - 1 - dayNo(today);
  const flowBeforeP = walk[pIdx].flow;
  const DueBeforeP = 0 - flowBeforeP;
  const minLater = Math.min(...walk.slice(pIdx).map((w) => w.flow));
  const Ahead = Math.max(0, flowBeforeP - minLater);

  // ---- legacy bridge: retired (D20 point 4: LB = 0 for every budget, always)
  const LB = 0;

  // ---- saving held now
  // The third cap is the README's B − DueBeforeP − Ahead − max(C,0) − max(S,0), read
  // with U as in cash(t): the cap exists so the saving "never makes anyone
  // short", and U is "neither spendable nor savings" (§3).
  const SaveNow = Math.max(
    0,
    Math.min(sharesHeld, SaveM + Math.min(L, 0), Math.max(0, B - DueBeforeP - Ahead - Math.max(C, 0) - Math.max(S, 0) - U + LB))
  );
  const SaveHeld = Math.max(0, SaveNow + Math.min(S, 0));
  // Round 4 (the user's decision 3 of 2026-12-24; model-changes r4-4):
  // overspending never releases this month's saving. What of the shares
  // held now could not be funded under the caps is still held in A, as
  // the unfunded part; it is not in the Savings total.
  const SaveBehind = Math.max(0, sharesHeld - SaveNow);

  const cash0 = B - SaveHeld - SaveBehind - Math.max(C, 0) - Math.max(S, 0) - U + LB;
  const cash = walk.map((w) => ({ day: w.day, amount: cash0 + w.flow }));
  const A = Math.min(...cash.map((c) => c.amount));
  const Short = Math.max(0, -A);
  const most = Math.max(0, Math.min(L, A));
  const neg = cash.find((c) => c.amount < 0);
  const runOut: Numbers["runOut"] = B < 0 ? "overdrawn" : neg ? neg.day : null;
  // P-5: the projected gap, max(0, max(0, −lowest cash(t) after planEnd) − Short).
  const afterEnd = planEnd ? full.filter((w) => w.day > planEnd).map((w) => cash0 + w.flow) : [];
  const G = afterEnd.length ? Math.max(0, Math.max(0, -Math.min(...afterEnd)) - Short) : 0;

  return {
    n: {
      B,
      Rcv,
      Exp,
      Due,
      C,
      SaveM,
      SaveNow,
      SaveHeld,
      SaveBehind,
      S,
      R,
      L,
      P,
      H,
      DueBeforeP,
      Ahead,
      A,
      Short,
      cash,
      most,
      runOut,
      U,
      LB,
      G,
    },
    inside: insideOf,
  };
};

/** Every number of the rules at moment `at`, from what the app knows at `at`. */
export const numbersAt2 = (s: Scenario, at: Moment): Numbers => compute(s, at, at, Number.POSITIVE_INFINITY).n;

/** Balance check M: B + Exp = L + Due + SaveM + S + C + U. */
export const checkM2 = (n: Numbers): number => n.B + n.Exp - (n.L + n.Due + n.SaveM + n.S + n.C + n.U);
/** Balance check H: B = A + DueBeforeP + Ahead + SaveHeld + SaveBehind + max(C,0) + max(S,0) + U - LB (round 4 decision 3). */
export const checkH2 = (n: Numbers): number =>
  n.B - (n.A + n.DueBeforeP + n.Ahead + n.SaveHeld + n.SaveBehind + Math.max(n.C, 0) + Math.max(n.S, 0) + n.U - n.LB);
