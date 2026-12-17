// A SECOND, independent reference model of the money rules (N-version
// checking). Written from docs/money-rules/README.md and ./types.ts only:
// it never reads model.ts, the app code, or the first model's tests.
//
// Design (deliberately different from model.ts):
//   1. Every live event becomes one or more dated POSTINGS on four accounts
//      (bank, card, protected savings, rollover), plus automatic postings for
//      direct deposits and autopay on their day.
//   2. A day-by-day SIMULATION runs from the first posted day to today. Each
//      day applies its postings in moment order. An Update balance is an
//      anchor (D7): the bank becomes the typed figure, except for entries
//      created after the balance but dated before it that are cautiously
//      "not in the balance" (spending) - those keep counting. A card "set"
//      anchors the card the same way. At each month boundary the finished
//      month is closed: result, kept saving, rollover, U (D14), legacy (§10).
//   3. The money-in-hand view is a FUTURE simulation: start from cash in hand
//      today and walk each day to H - 1, adding expected on-time pay (net of
//      its saving share) and taking each unpaid bill and later-dated spending
//      on its day. A, DueBeforeP and Ahead are read off that walk.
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
//   - months before rolloverFrom keep the legacy rule whole, D14 included, and
//     their savings count as cash (LB) "as they did before" (§10);
//   - the SaveNow cash cap subtracts U and adds LB, as cash(t) does.

import type { Day, Moment, Numbers, Scenario, Event } from "./types.ts";

/** README §3 ruling: card purchases before Dec 1 2026 are bank spending. */
const CARD_TRACKING_START: Day = "2026-12-01";

// ---------------------------------------------------------------- dates
const dayNo = (d: Day): number => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000;
const fromNo = (n: number): Day => new Date(n * 86400000).toISOString().slice(0, 10);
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
const stamp = (m: Moment): number => dayNo(m.day) * 1440 + m.minute;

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
}

const occurrencesOf = (
  t: { id: string; amount: number; rhythm: Scenario["pay"][number]["rhythm"]; from: Day },
  edits: Edit[],
  first: Day,
  last: Day
): Occ[] => {
  const out: Occ[] = [];
  const version = (month: string) => {
    let amount = t.amount;
    let dom: number | undefined;
    for (const e of edits) {
      if (e.templateId !== t.id || e.fromMonth > month) continue;
      if (e.amount !== undefined) amount = e.amount;
      if (e.day !== undefined) dom = e.day;
    }
    return { amount, dom };
  };
  const push = (day: Day) => {
    if (day < t.from || day < first || day > last) return;
    out.push({ tpl: t.id, day, amount: int(version(monthOf(day)).amount, "template amount"), key: `${t.id}|${day}` });
  };
  const r = t.rhythm;
  if (r.kind === "monthly" || r.kind === "twiceMonthly") {
    for (let m = monthOf(first); m <= monthOf(last); m = monthAfter(m)) {
      const v = version(m);
      if (r.kind === "monthly") push(dayIn(m, v.dom ?? r.day));
      else {
        let a = dayIn(m, r.days[0]);
        let b = dayIn(m, r.days[1]);
        if (a > b) [a, b] = [b, a];
        if (a === b) a = plusDays(a, -1); // §2.2 / MR-47
        push(a);
        push(b);
      }
    }
  } else {
    const step = r.kind === "weekly" ? 7 : 14;
    const anchor = dayNo(r.start);
    const k0 = Math.ceil((dayNo(first) - anchor) / step);
    for (let n = anchor + k0 * step; n <= dayNo(last); n += step) push(fromNo(n));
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
  idx: number; // event index, -1 for automatic and the opening balance
  amount: number;
  user: boolean; // an entry the user made or confirmed (D14)
  occ?: string; // the pay or bill occurrence it settles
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
  user: false,
});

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

// ---------------------------------------------------------------- the model
interface Inner {
  n: Numbers;
}

/** Take-outs refused because they were larger than the savings total when made (§3 rulings). */
const refusedCache = new WeakMap<Scenario, Map<number, boolean>>();

const compute = (s: Scenario, evalAt: Moment, knowAt: Moment, setCut: number, takeoutCut = Number.POSITIVE_INFINITY): Inner => {
  const today = evalAt.day;
  const M = monthOf(today);
  const know = stamp(knowAt);
  const startDay = s.start.day;
  const ev = s.events;

  // ---- which events the app holds now
  const visible = ev.map((e) => stamp(e.enteredAt) <= know);
  const removed = new Set<number>();
  ev.forEach((e, i) => {
    if (visible[i] && e.body.type === "delete") removed.add(e.body.eventIndex);
  });
  // takeoutCut: when judging a take-out, take-outs at or after its moment are left out
  const live = (i: number) =>
    i >= 0 && i < ev.length && visible[i] && !removed.has(i) && !(ev[i].body.type === "takeFromSavings" && stamp(ev[i].at) >= takeoutCut);
  const liveIdx = ev.map((_, i) => i).filter(live);

  // answers
  const inBalance = new Map<number, boolean>(); // D7
  const conflictPick = new Map<string, number>(); // D11
  const excessAnswer = new Map<number, "olderBalance" | "credit">(); // D15
  const confirmOf = new Map<number, number>(); // income idx -> confirm idx
  const edits: Edit[] = [];
  for (const i of liveIdx) {
    const b = ev[i].body;
    if (b.type === "wasInBalance") inBalance.set(b.eventIndex, b.answer);
    else if (b.type === "tickConflictIs" && live(b.eventIndex)) {
      const t = ev[b.eventIndex].body as any;
      conflictPick.set(`${t.templateId}|${t.occurrence}`, b.eventIndex);
    } else if (b.type === "cardExcessIs") {
      for (let j = i - 1; j >= 0; j--)
        if (live(j) && ev[j].body.type === "cardPayment") {
          excessAnswer.set(j, b.answer);
          break;
        }
    } else if (b.type === "confirmIncome" && live(b.eventIndex)) confirmOf.set(b.eventIndex, i);
    else if (b.type === "editTemplate") edits.push(b);
  }

  // goal by month
  const goalChanges = liveIdx
    .filter((i) => ev[i].body.type === "setGoal")
    .sort((a, b) => stamp(ev[a].at) - stamp(ev[b].at) || a - b);
  const goalOf = (month: string): number => {
    let g = s.goal;
    for (const i of goalChanges) if (monthOf(ev[i].at.day) <= month) g = (ev[i].body as any).amount;
    return int(g, "goal");
  };

  // ---- template occurrences (history before the first day of use is dropped)
  const horizonEnd = plusDays(today, 130);
  const skips = new Set<string>();
  for (const i of liveIdx) {
    const b = ev[i].body;
    if (b.type === "skip") skips.add(`${b.templateId}|${b.occurrence}`);
  }
  const payOcc: Occ[] = s.pay.flatMap((t) => occurrencesOf(t, edits, startDay, horizonEnd));
  const billOcc: Occ[] = s.bills.flatMap((t) => occurrencesOf(t, edits, startDay, horizonEnd));
  const payTpl = new Map(s.pay.map((t) => [t.id, t]));
  const billTpl = new Map(s.bills.map((t) => [t.id, t]));

  // ticks grouped by occurrence and person
  interface Tick {
    idx: number;
    at: Moment;
    entered: Moment;
    amount: number;
  }
  const ticks = new Map<string, Map<string, Tick[]>>();
  for (const i of liveIdx) {
    const b = ev[i].body;
    if (b.type !== "tickPay" && b.type !== "tickBill" && b.type !== "payRest") continue;
    if (b.occurrence < startDay) continue; // history (§3 rulings)
    const key = `${b.templateId}|${b.occurrence}`;
    // A "pay the rest" is its own payment and always adds up (§3 rulings); only
    // plain ticks by different people are the same payment (D11).
    // A paycheck occurrence arrives once: every plain pay tick is the same receipt
    // (the data carries no person id, and a pay is never received in parts).
    const person = b.type === "payRest" ? `rest#${i}` : b.type === "tickPay" ? `tick#${i}` : b.method === "partner" ? "partner" : "me";
    if (!ticks.has(key)) ticks.set(key, new Map());
    const per = ticks.get(key)!;
    if (!per.has(person)) per.set(person, []);
    // D7 for ticks: a tick entered after a balance, for an occurrence due before
    // that balance's moment, uses the occurrence's due day as its money date.
    let tickAt: Moment = ev[i].at;
    const occStamp = dayNo(b.occurrence) * 1440;
    const tEntered = stamp(ev[i].enteredAt);
    const crosses = (balAt: Moment, balEntered: Moment) =>
      occStamp < stamp(balAt) && stamp(balEntered) < tEntered;
    if (b.type !== "payRest" && crosses(s.start, s.start)) tickAt = { day: b.occurrence, minute: 0 };
    else if (b.type !== "payRest" && liveIdx.some((j) => ev[j].body.type === "updateBalance" && crosses(ev[j].at, ev[j].enteredAt)))
      tickAt = { day: b.occurrence, minute: 0 };
    per.get(person)!.push({ idx: i, at: tickAt, entered: ev[i].enteredAt, amount: int(b.amount, "tick amount") });
  }
  const occAmount = new Map([...payOcc, ...billOcc].map((o) => [o.key, o.amount]));
  const chosenTicks = (key: string, isBill: boolean): Tick[] => {
    const per = ticks.get(key);
    if (!per) return [];
    const rests = [...per.entries()].filter(([who]) => who.startsWith("rest#")).flatMap(([, l]) => l);
    const people = [...per.entries()].filter(([who]) => !who.startsWith("rest#"));
    return [...chosenPlain(key, people, isBill), ...rests];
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

  // pay occurrences
  interface PayState {
    occ: Occ;
    received: number; // received amount, as of today
    receivedFlag: boolean;
  }
  const payState: PayState[] = [];
  for (const o of payOcc) {
    const list = chosenTicks(o.key, false);
    const skipped = skips.has(o.key) && list.length === 0;
    if (skipped) continue;
    let received = 0;
    let flag = false;
    if (list.length) {
      for (const t of list) {
        add({ kind: "pay", at: stamp(t.at), entered: stamp(t.entered), idx: t.idx, amount: t.amount, user: true, occ: o.key }, t.at.day);
        if (t.at.day <= today) {
          received += t.amount;
          flag = true;
        }
      }
    } else if (payTpl.get(o.tpl)!.directDeposit && o.day <= today) {
      add({ kind: "pay", at: atStamp(o.day), entered: atStamp(o.day), idx: -1, amount: o.amount, user: false, occ: o.key }, o.day);
      received = o.amount;
      flag = true;
    }
    payState.push({ occ: o, received, receivedFlag: flag });
  }

  // bill occurrences
  interface BillState {
    occ: Occ;
    remaining: number;
  }
  const billState: BillState[] = [];
  for (const o of billOcc) {
    const list = chosenTicks(o.key, true);
    if (skips.has(o.key) && list.length === 0) continue;
    let paid = 0;
    let any = false;
    if (list.length) {
      for (const t of list) {
        add({ kind: "bill", at: stamp(t.at), entered: stamp(t.entered), idx: t.idx, amount: t.amount, user: true }, t.at.day);
        if (t.at.day <= today) {
          paid += t.amount;
          any = true;
        }
      }
    } else if (billTpl.get(o.tpl)!.autoPay && o.day <= today) {
      add({ kind: "bill", at: atStamp(o.day), entered: atStamp(o.day), idx: -1, amount: o.amount, user: false }, o.day);
      paid = o.amount;
      any = true;
    } else if (s.rolloverFrom !== undefined && o.day.slice(0, 7) < s.rolloverFrom && o.day.slice(0, 7) < today.slice(0, 7)) {
      // §10: an ended legacy month keeps the rule the app had before the
      // update, which counted a bill left unpaid as spent in its month
      // ("every existing Savings figure stays exactly as the user sees it
      // now"); D8 (still owed later) applies from rolloverFrom on.
      add({ kind: "bill", at: atStamp(o.day), entered: atStamp(o.day), idx: -1, amount: o.amount, user: false }, o.day);
      paid = o.amount;
      any = true;
    }
    const settled = paid >= o.amount || (any && billTpl.get(o.tpl)!.amountVaries);
    billState.push({ occ: o, remaining: settled ? 0 : o.amount - paid });
  }

  // other entries
  const laterSpend: { day: Day; amount: number }[] = [];
  const expectedIncome: { day: Day; amount: number }[] = [];
  for (const i of liveIdx) {
    const e: Event = ev[i];
    const b = e.body;
    const base = { at: stamp(e.at), entered: stamp(e.enteredAt), idx: i, user: true };
    switch (b.type) {
      case "spend":
        if (e.at.day > today) laterSpend.push({ day: e.at.day, amount: int(b.amount, "spend") });
        else add({ ...base, kind: "spend", amount: int(b.amount, "spend") }, e.at.day);
        break;
      case "cardSpend":
        // §2.3: a card purchase is spending, so one dated later is in Due until its day
        if (e.at.day > today) laterSpend.push({ day: e.at.day, amount: int(b.amount, "card spend") });
        else add({ ...base, kind: e.at.day < CARD_TRACKING_START ? "spend" : "cardSpend", amount: int(b.amount, "card spend") }, e.at.day);
        break;
      case "refund":
        add(
          { ...base, kind: b.to === "card" && e.at.day >= CARD_TRACKING_START ? "refundCard" : "refundBank", amount: int(b.amount, "refund") },
          e.at.day
        );
        break;
      case "income": {
        const ahead = e.enteredAt.day < e.at.day;
        if (!ahead) add({ ...base, kind: "income", amount: int(b.amount, "income") }, e.at.day);
        else {
          const c = confirmOf.get(i);
          if (c !== undefined && ev[c].at.day <= today) {
            const ce = ev[c];
            add(
              { kind: "income", at: stamp(ce.at), entered: stamp(ce.enteredAt), idx: c, user: true, amount: int((ce.body as any).amount, "confirmed income") },
              ce.at.day
            );
          } else expectedIncome.push({ day: e.at.day, amount: int(b.amount, "income") });
        }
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

  // ---- day-by-day simulation up to today
  // §10: an ended legacy month with nothing entered or ticked was not
  // tracked by the app before the update and added nothing (its automatic
  // items included); D14 applies from rolloverFrom on.
  const userMonthsLegacy = new Set(postings.filter((p) => p.user && p.day <= today).map((p) => monthOf(p.day)));
  const untrackedLegacy = (p: Posting) =>
    !p.user &&
    s.rolloverFrom !== undefined &&
    monthOf(p.day) < s.rolloverFrom &&
    monthOf(p.day) < monthOf(today) &&
    !userMonthsLegacy.has(monthOf(p.day));
  const due = postings.filter((p) => p.day <= today && !untrackedLegacy(p));
  due.sort((a, b) => a.at - b.at || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.idx - b.idx);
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
  const balanceDays = due.filter((p) => p.kind === "balance").map((p) => p.day);

  let B = 0;
  let C = 0;
  let S = 0;
  let R = 0;
  let U = 0;
  let sAtUpdateStart: number | null = null;
  let sAtMonthStart = 0; // S from finished months, as the current month began
  const RF = s.rolloverFrom;
  // applied postings, for the D7 anchors
  const bankApplied: { p: Posting; delta: number }[] = [];
  const cardApplied: { p: Posting; delta: number }[] = [];
  const counts = (p: Posting, delta: number, anchorEntered: number): boolean => {
    // An automatic item due on the balance's own day (D6, not asked): the
    // cautious default is that a deposit is already in, a bill not yet out.
    if (!p.user && Math.floor(p.at / 1440) === Math.floor(anchorEntered / 1440)) return delta < 0;
    // entered after the anchor: ambiguous. Cautious default: money out is
    // not yet in the balance (keeps counting), money in already is.
    if (p.entered <= anchorEntered) return false;
    const ans = inBalance.get(p.idx);
    if (ans !== undefined) return !ans;
    return delta < 0;
  };

  const closeMonth = (m: string) => {
    const k = book(m);
    const result = k.inc - k.spend + k.refunds - k.bills - k.cardPurch - k.older;
    const netMoves = k.movesIn - k.takeouts;
    const counted = k.user || balanceDays.some((d) => d > lastOf(m));
    const legacy = RF !== undefined && m < RF;
    // §10: months before rolloverFrom keep the legacy rule whole ("every existing
    // Savings figure stays exactly as the user sees it now"); D14 starts with it.
    if (!counted && !legacy) {
      const v = result + k.corr - netMoves;
      if (v > 0) U += v;
      else R += v;
    } else if (legacy) {
      const v = result + k.corr - netMoves;
      if (v > 0) S += v;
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
    if (RF !== undefined && month === RF && sAtUpdateStart === null) sAtUpdateStart = S;
    if (n === dayNo(firstDay) || day.endsWith("-01")) sAtMonthStart = S;
    for (const p of byDay.get(day) || []) {
      const k = book(monthOf(day));
      if (p.user) k.user = true;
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
        case "cardSpend":
          C += p.amount;
          k.cardPurch += p.amount;
          cardApplied.push({ p, delta: p.amount });
          break;
        case "refundCard":
          C -= p.amount;
          k.refunds += p.amount;
          cardApplied.push({ p, delta: -p.amount });
          break;
        case "cardPay": {
          B -= p.amount;
          bankApplied.push({ p, delta: -p.amount });
          const excess = p.amount - Math.max(C, 0);
          let dC = -p.amount;
          if (excess > 0 && excessAnswer.get(p.idx) !== "credit") {
            dC = -(p.amount - excess); // the extra is an older balance paid (D15)
            k.older += excess;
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
        case "move":
          S += p.amount;
          k.movesIn += p.amount;
          break;
        case "takeout": {
          // "A take-out larger than the savings total is refused": judged with what
          // the app knew when it was made, without the take-out itself.
          if (!refusedCache.has(s)) refusedCache.set(s, new Map());
          const cache = refusedCache.get(s)!;
          if (!cache.has(p.idx)) {
            const e = ev[p.idx];
            const when = stamp(e.enteredAt) > stamp(e.at) ? e.enteredAt : e.at;
            const n0 = compute(s, e.at, when, Number.POSITIVE_INFINITY, stamp(e.at)).n;
            cache.set(p.idx, p.amount > Math.max(n0.S, 0) + n0.SaveHeld);
          }
          if (cache.get(p.idx)) break;
          S -= p.amount;
          k.takeouts += p.amount;
          break;
        }
        case "balance": {
          let after = 0;
          for (const a of bankApplied) if (counts(a.p, a.delta, p.entered)) after += a.delta;
          const known = B - after;
          k.corr += p.amount - known;
          B = p.amount + after;
          break;
        }
        case "setSavings": {
          // the saving held as the app showed it when the user confirmed (D18)
          const confirmedAt: Moment = { day: fromNo(Math.floor(p.entered / 1440)), minute: p.entered % 1440 };
          const before = compute(s, { day: p.day, minute: p.at % 1440 }, confirmedAt, p.at).n.SaveNow;
          const newS = p.amount - before;
          R += S - newS;
          S = newS;
          break;
        }
      }
    }
  }
  if (RF !== undefined && M === RF && sAtUpdateStart === null) sAtUpdateStart = S;

  // ---- this month
  const cur = book(M);
  const Rcv = cur.inc;
  const expPayOcc = payState.filter((x) => !x.receivedFlag && monthOf(x.occ.day) === M);
  const expPay = expPayOcc.reduce((a, x) => a + x.occ.amount, 0);
  const expInc = expectedIncome.filter((x) => monthOf(x.day) === M).reduce((a, x) => a + x.amount, 0);
  const Exp = expPay + expInc;
  const Due =
    billState.filter((x) => x.remaining > 0 && monthOf(x.occ.day) <= M).reduce((a, x) => a + x.remaining, 0) +
    laterSpend.reduce((a, x) => a + x.amount, 0);
  const SaveM = Math.min(goalOf(M), Rcv + Exp);
  const L =
    Rcv + Exp + cur.refunds + cur.takeouts + cur.corr -
    (cur.spend + cur.bills + Due + cur.cardPurch + cur.movesIn + cur.older) -
    SaveM +
    R;

  // ---- paydays, P and H
  const paydays = [...new Set(payState.filter((x) => !x.receivedFlag && x.occ.day > today).map((x) => x.occ.day))].sort();
  const nextM = monthAfter(M);
  let P: Day;
  let H: Day;
  if (s.pay.length === 0 || paydays.length === 0) {
    P = `${nextM}-01`;
    H = P;
  } else {
    P = paydays[0];
    const nextMonthFirst = paydays.find((d) => d >= `${nextM}-01`);
    const afterP = paydays.find((d) => d > P);
    H = [nextMonthFirst, afterP].filter((d): d is Day => !!d).reduce((a, d) => (d > a ? d : a), P);
  }

  // ---- saving shares (cumulative rounding, bills before saving)
  const scheduledPaydays = [...new Set(payState.map((x) => x.occ.day))].sort();
  const billsInPeriod = (d: Day): number => {
    const next = scheduledPaydays.find((x) => x > d) ?? plusDays(d, 31);
    return billState.filter((b) => b.occ.day >= d && b.occ.day < next).reduce((a, b) => a + b.occ.amount, 0);
  };
  interface ShareItem {
    day: Day;
    pay: boolean;
    amount: number;
    received: boolean;
    occDay?: Day;
    order: number;
    share: number;
  }
  const shareRun = (items: ShareItem[], saveM: number) => {
    items.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) || (a.pay === b.pay ? 0 : a.pay ? -1 : 1) || a.order - b.order);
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
  // this month: received pay (by occurrence day), received one-off (by arrival), expected pay
  const items: ShareItem[] = [];
  let order = 0;
  const receivedPayByOcc = new Map<string, { day: Day; amount: number }>();
  for (const p of due) {
    if (monthOf(p.day) !== M) continue;
    if (p.kind === "pay") {
      const key = p.occ!;
      const prevItem = receivedPayByOcc.get(key);
      receivedPayByOcc.set(key, { day: key.split("|")[1], amount: (prevItem?.amount || 0) + p.amount });
    } else if (p.kind === "income") items.push({ day: p.day, pay: false, amount: p.amount, received: true, order: order++, share: 0 });
  }
  // Pays on the same day: README leaves the order open; model2 takes them in the
  // order their money moved (reported as a gap in the rules).
  for (const [, v] of receivedPayByOcc) items.push({ day: v.day, pay: true, amount: v.amount, received: true, order: order++, share: 0 });
  const futureShare = new Map<string, number>();
  const expItems: [string, ShareItem][] = expPayOcc.map((x) => [
    x.occ.key,
    { day: x.occ.day, pay: true, amount: x.occ.amount, received: false, order: order++, share: 0 },
  ]);
  items.push(...expItems.map((x) => x[1]));
  shareRun(items, SaveM);
  for (const [k, it] of expItems) futureShare.set(k, it.share);
  const sharesReceived = items.filter((x) => x.received).reduce((a, x) => a + x.share, 0);
  // later months up to H
  for (let m = nextM; m <= monthOf(H); m = monthAfter(m)) {
    const occs = payState.filter((x) => !x.receivedFlag && monthOf(x.occ.day) === m);
    const its: [string, ShareItem][] = occs.map((x) => [
      x.occ.key,
      { day: x.occ.day, pay: true, amount: x.occ.amount, received: false, order: order++, share: 0 },
    ]);
    const total = its.reduce((a, x) => a + x[1].amount, 0);
    shareRun(
      its.map((x) => x[1]),
      Math.min(goalOf(m), total)
    );
    for (const [k, it] of its) futureShare.set(k, it.share);
  }

  // ---- future simulation of money flows (relative to cash in hand today)
  const flowByDay = new Map<Day, number>();
  const flowAdd = (d: Day, x: number) => flowByDay.set(d, (flowByDay.get(d) || 0) + x);
  for (const b of billState) if (b.remaining > 0) flowAdd(b.occ.day < today ? today : b.occ.day, -b.remaining);
  for (const x of laterSpend) flowAdd(x.day, -x.amount);
  for (const x of payState)
    if (!x.receivedFlag && x.occ.day > today) flowAdd(x.occ.day, x.occ.amount - (futureShare.get(x.occ.key) || 0));
  const walk: { day: Day; flow: number }[] = [];
  let run = 0;
  for (let n = dayNo(today); n < dayNo(H); n++) {
    const d = fromNo(n);
    run += flowByDay.get(d) || 0;
    walk.push({ day: d, flow: run });
  }
  const pIdx = dayNo(P) - 1 - dayNo(today);
  const flowBeforeP = walk[pIdx].flow;
  const DueBeforeP = -flowBeforeP;
  const minLater = Math.min(...walk.slice(pIdx).map((w) => w.flow));
  const Ahead = Math.max(0, flowBeforeP - minLater);

  // ---- legacy bridge (§10)
  let LB = 0;
  // Before the update month every saving is legacy and counted as cash "as it was
  // before" (§10); LB is listed as 0 only for new budgets and after the bridge ends.
  if (RF !== undefined && M < RF) LB = Math.max(0, Math.min(S, sAtMonthStart));
  if (RF !== undefined && M === RF) {
    const paidSince = due.some((p) => p.kind === "pay" && p.day >= `${RF}-01`);
    if (!paidSince) LB = Math.max(0, Math.min(S, sAtUpdateStart ?? 0));
  }

  // ---- saving held now
  // The third cap is the README's B − DueBeforeP − Ahead − max(C,0) − max(S,0), read
  // with U and LB as in cash(t): the cap exists so the saving "never makes anyone
  // short", and U is "neither spendable nor savings" (§3). The README formula
  // leaves both terms out; reported for the text to be fixed.
  const SaveNow = Math.max(
    0,
    Math.min(sharesReceived, SaveM + Math.min(L, 0), Math.max(0, B - DueBeforeP - Ahead - Math.max(C, 0) - Math.max(S, 0) - U + LB))
  );
  const SaveHeld = Math.max(0, SaveNow + Math.min(S, 0));

  const cash0 = B - SaveHeld - Math.max(C, 0) - Math.max(S, 0) - U + LB;
  const cash = walk.map((w) => ({ day: w.day, amount: cash0 + w.flow }));
  const A = Math.min(...cash.map((c) => c.amount));
  const Short = Math.max(0, -A);
  const most = Math.max(0, Math.min(L, A));
  const neg = cash.find((c) => c.amount < 0);
  const runOut: Numbers["runOut"] = B < 0 ? "overdrawn" : neg ? neg.day : null;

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
    },
  };
};

/** Every number of the rules at moment `at`, from what the app knows at `at`. */
export const numbersAt2 = (s: Scenario, at: Moment): Numbers => compute(s, at, at, Number.POSITIVE_INFINITY).n;

/** Balance check M: B + Exp = L + Due + SaveM + S + C + U. */
export const checkM2 = (n: Numbers): number => n.B + n.Exp - (n.L + n.Due + n.SaveM + n.S + n.C + n.U);
/** Balance check H: B = A + DueBeforeP + Ahead + SaveHeld + max(C,0) + max(S,0) + U - LB. */
export const checkH2 = (n: Numbers): number =>
  n.B - (n.A + n.DueBeforeP + n.Ahead + n.SaveHeld + Math.max(n.C, 0) + Math.max(n.S, 0) + n.U - n.LB);
