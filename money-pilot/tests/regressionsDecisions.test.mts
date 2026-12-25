// Regression tests for the user's decisions of 2026-12-17 (README §8.4,
// D19-D24), the open half of MR-64, the P6 entry-method failures and the P3
// app-only invariant failures of the 110,000-scenario run (validation-report
// §4), and How Today's "Spent" filler line.
//
// Every expected figure is worked out by hand from README.md (rules
// version 2) and examples.md (E23, E70-E80), in whole minor units, with the
// arithmetic in the comment above it. None is taken from the app or from a
// reference model. Budgets are given as framework scenarios
// (tests/money/types.ts, the storage contract's shapes, README §11) and
// replayed into the app the way each screen saves them (tests/money/toApp.ts);
// the graph, MR-64 and How Today tests call the app's functions directly.
//
// Each test is a todo until its fix lands, so `npm test` stays green. To see
// them fail (or pass, once fixed):
//   REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsDecisions.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { appNumbersAt, appTodayAmount, buildAppState, prepareApp, readTime, withBillTicked } from "./money/toApp.ts";
import type { AppSnapshot } from "./money/toApp.ts";
import { PROPERTIES, loadModel } from "./money/properties.ts";
import type { PropertyName } from "./money/properties.ts";
import { FOUND_DIR } from "./money/run.ts";
import type { FoundFailure } from "./money/run.ts";
import type { BillTemplate, Event, EventBody, Moment, Numbers, PayTemplate, Scenario } from "./money/types.ts";
import { daysAhead, graphDays, monthFigures } from "../src/services/monthSummary.ts";
import { explainToday } from "../src/services/explainToday.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { carryOf } from "../src/services/savings.ts";
import { carryStartOf, monthIndexOf } from "../src/services/savingsPlan.ts";

const todo = (id: string) => ({ todo: process.env.REGRESSION_STRICT ? undefined : `${id}: not fixed yet` });
afterEach(() => setIncomeConfirmedFrom(null));

// ---------------------------------------------------------------- helpers

const mo = (day: string, minute: number): Moment => ({ day, minute });
/** An event whose money moved when it was entered. */
const ev = (day: string, minute: number, body: EventBody): Event => ({ at: mo(day, minute), enteredAt: mo(day, minute), body });
/** An event entered later than the day its money moved (D7). */
const late = (at: Moment, enteredAt: Moment, body: EventBody): Event => ({ at, enteredAt, body });
const spend = (amount: number, name = "Shop"): EventBody => ({ type: "spend", amount, name, category: "Food", method: "manual" });
const monthly = (id: string, name: string, amount: number, day: number, from: string, extra: Partial<PayTemplate & BillTemplate> = {}) => ({
  id,
  name,
  amount,
  rhythm: { kind: "monthly" as const, day },
  from,
  ...extra,
});
const payT = (id: string, name: string, amount: number, rhythm: PayTemplate["rhythm"], from: string): PayTemplate => ({
  id,
  name,
  amount,
  rhythm,
  directDeposit: false,
  from,
});
const billT = (id: string, name: string, amount: number, rhythm: BillTemplate["rhythm"], from: string, autoPay = false): BillTemplate => ({
  id,
  name,
  amount,
  rhythm,
  autoPay,
  amountVaries: false,
  from,
});
const scenario = (s: Partial<Scenario> & Pick<Scenario, "start" | "openingBalance">): Scenario => ({
  seed: 0,
  index: 0,
  currency: { code: "USD", digits: 2 },
  goal: 0,
  pay: [],
  bills: [],
  events: [],
  checkDays: [],
  note: "regressionsDecisions",
  ...s,
});
const stateAt = (s: Scenario, at: Moment) => buildAppState({ ...s, checkDays: s.checkDays.length ? s.checkDays : [at] }, at);
const numbersAt = (s: Scenario, at: Moment) => appNumbersAt(stateAt(s, at), at, { most: false });
type Key = keyof Numbers;
/** Only the named numbers, so a failure prints every one of them at once. */
const pick = (n: Numbers, keys: Key[]) => Object.fromEntries(keys.map((k) => [k, n[k]]));
const expectNumbers = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const n = numbersAt(s, at);
  assert.deepEqual(pick(n, Object.keys(want) as Key[]), want, `${label} at ${at.day} ${at.minute}`);
};
const cashOn = (n: Numbers, day: string) => n.cash.find((c) => c.day === day)?.amount;
const balanceEntries = (st: AppSnapshot) =>
  st.transactions.filter((tx: any) => tx.isAdjustment === true).sort((a: any, b: any) => Number(a.createdAt) - Number(b.createdAt));

// =========================================================================
// D19: pay and bills due on the balance's own day (README §8.4 D19, E70, E71)
// =========================================================================

/**
 * E70's budget. Set up Wed Dec 2, 2026 07:00 with 1,000.00 (K0). Pay A
 * 2,000.00 monthly on the 15th, waits for a tick. Rent 1,200.00 on the 1st
 * (first occurrence Jan 1; Dec 1 is before the first day of use). Phone
 * 50.00 on the 20th. Goal 200.00. Spending Dec 3-9: 7 x 100.00 = 700.00,
 * each entered on its day. Tue Dec 15 08:00: Update balance (K1).
 *
 * Common (E70): before K1 the entries give 100000 - 70000 = 30000. SaveM =
 * min(20000, 200000) = 20000 (pay in question counts too). P = Jan 15.
 * DueBeforeP = phone 5000 + rent Jan 1 120000 = 125000. Later pay net of its
 * share: 200000 - 20000 = 180000.
 */
const E70_DAY = "2026-12-15";
const e70 = (typed: number, sameDay: boolean | undefined, more: Event[] = []): Scenario =>
  scenario({
    start: mo("2026-12-02", 420),
    openingBalance: 100000,
    goal: 20000,
    pay: [payT("payA", "Pay A", 200000, { kind: "monthly", day: 15 }, "2026-12-02")],
    bills: [
      billT("rent", "Rent", 120000, { kind: "monthly", day: 1 }, "2026-12-02"),
      billT("phone", "Phone", 5000, { kind: "monthly", day: 20 }, "2026-12-02"),
    ],
    events: [
      ...[3, 4, 5, 6, 7, 8, 9].map((d) => ev(`2026-12-0${d}`, 720, spend(10000))),
      ev(E70_DAY, 480, {
        type: "updateBalance",
        typed,
        ...(sameDay === undefined ? {} : { sameDay: [{ templateId: "payA", occurrence: E70_DAY, inBalance: sameDay }] }),
      }),
      ...more,
    ],
  });
const K1_READ = mo(E70_DAY, 481);
const TICK = 8; // index of the first event after K1

test("D19 (E70 case Y): pay due on the balance's day answered 'already in' is received once, inside the typed figure", () => {
  // Typed 230000, answered Yes.
  //   B- (K1) = 30000 + Pay A 200000 = 230000; correction 0; B = 230000
  //   Rcv 200000, Exp 0, Due 5000 (phone Dec 20)
  //   corrections(Dec) = K0 100000 + K1 0 = 100000
  //   L = 200000 + 0 + 100000 - (70000 + 5000) - 20000 + 0 = 205000
  //   SaveHeld = 20000 (share 20000 x 200000 / 200000; caps 20000 and
  //     230000 - 125000 = 105000)
  //   cash: 210000 to Dec 19, 205000 Dec 20, 85000 Jan 1-14, then higher
  //   A = 85000; check H: 230000 = 85000 + 125000 + 0 + 20000
  expectNumbers(e70(230000, true), K1_READ, { B: 230000, Rcv: 200000, Exp: 0, Due: 5000, SaveM: 20000, SaveHeld: 20000, L: 205000, DueBeforeP: 125000, A: 85000, P: "2027-01-15" });
});

// Active (passes already): the app treats pay due today and unticked as
// expected and not cash (D1), and a tick adds it, which is the D19 'No' reading.
test("D19 (E70 case N): answered 'not yet', the pay is still to come and only a later tick brings it in, as new money", () => {
  // Typed 30000, answered No.
  //   B = 30000 (correction 0); Rcv 0; Exp 200000; SaveNow 0
  //   L = 0 + 200000 + 100000 - 75000 - 20000 = 205000
  //   cash: 30000, 25000 Dec 20, -95000 Jan 1-14 (pay due today, unticked,
  //   is not counted: D1) -> A = -95000, Short 95000
  // 12:00 Pay A ticked for 200000: answered No, so new money at 12:00:
  //   B = 230000, Rcv 200000, Exp 0, L 205000, SaveHeld 20000, A 85000
  const s = e70(30000, false, [ev(E70_DAY, 720, { type: "tickPay", templateId: "payA", occurrence: E70_DAY, amount: 200000, method: "manual" })]);
  expectNumbers(s, K1_READ, { B: 30000, Rcv: 0, Exp: 200000, SaveNow: 0, L: 205000, A: -95000, Short: 95000 }, "before the tick");
  expectNumbers(s, mo(E70_DAY, 721), { B: 230000, Rcv: 200000, Exp: 0, L: 205000, SaveHeld: 20000, A: 85000 }, "after the tick");
});

test("D19 (E70 case U1): unanswered pay with the money inside the typed figure is 'in question', never counted twice", () => {
  // Typed 230000, no answer (the pay was in fact inside).
  //   Pay A in question: not in Rcv, not in Exp, adds nothing to B
  //   B- (K1) = 30000; correction +200000; B = 230000
  //   corrections(Dec) = 300000
  //   L = 0 + 0 + 300000 - 75000 - 20000 = 205000 (counting the pay as
  //     expected too would give 405000: twice)
  //   SaveHeld 20000 (in-question share 20000; cap 230000 - 125000 = 105000)
  //   A = 85000 (as case Y)
  // 12:00 ticked, no answer: it has arrived (Rcv 200000) and is cautiously
  // inside K1 (B- 230000, correction 0): B 230000, L 205000, A 85000.
  const s = e70(230000, undefined, [ev(E70_DAY, 720, { type: "tickPay", templateId: "payA", occurrence: E70_DAY, amount: 200000, method: "manual" })]);
  expectNumbers(s, K1_READ, { B: 230000, Rcv: 0, Exp: 0, L: 205000, SaveHeld: 20000, A: 85000 }, "before the tick");
  expectNumbers(s, mo(E70_DAY, 721), { B: 230000, Rcv: 200000, Exp: 0, L: 205000, A: 85000 }, "after the tick");
});

test("D19 (E70 case U2): unanswered pay not in the typed figure stays cautious, and the later answer 'No' counts it once", () => {
  // Typed 30000, no answer (the pay had not come).
  //   B 30000; Rcv 0; Exp 0 (in question)
  //   L = 0 + 0 + 100000 - 75000 - 20000 = 5000 (below the truth: cautious)
  //   SaveNow 0 (cap 30000 - 125000 -> 0); round 4 decision 3 (the user's,
  //   2026-12-24): the unfunded share 20000 stays held, A = -95000 - 20000 = -115000
  // 12:00 ticked, no answer: cautiously inside K1, B stays 30000; B- =
  //   230000 so the correction is -200000; Rcv 200000;
  //   L = 200000 + (100000 - 200000) - 75000 - 20000 = 5000; A = -115000
  // 13:00 the answer "No, it came after": B 230000 from 12:00, correction 0,
  //   L 205000, A 85000 (case Y's figures, the pay counted once).
  const s = e70(30000, undefined, [
    ev(E70_DAY, 720, { type: "tickPay", templateId: "payA", occurrence: E70_DAY, amount: 200000, method: "manual" }),
    ev(E70_DAY, 780, { type: "wasInBalance", eventIndex: TICK, answer: false }),
  ]);
  expectNumbers(s, K1_READ, { B: 30000, Rcv: 0, Exp: 0, SaveNow: 0, SaveBehind: 20000, L: 5000, A: -115000 }, "before the tick");
  expectNumbers(s, mo(E70_DAY, 721), { B: 30000, Rcv: 200000, Exp: 0, L: 5000, A: -115000 }, "after the tick");
  expectNumbers(s, mo(E70_DAY, 781), { B: 230000, Rcv: 200000, Exp: 0, L: 205000, A: 85000 }, "after the answer");
});

test("D19 point 5-6: a later tick of pay answered 'in', by me and then by my partner, is the same money and counts once", () => {
  // Case Y, then Pay A ticked at 12:00 (me) and 12:30 (partner), each
  // 200000. Answered Yes, so the tick is the money already in X_K1 (B does
  // not change), and two ticks of one occurrence count once (D11).
  //   B 230000, Rcv 200000, Exp 0, L 205000, A 85000 (case Y)
  const s = e70(230000, true, [
    ev(E70_DAY, 720, { type: "tickPay", templateId: "payA", occurrence: E70_DAY, amount: 200000, method: "manual" }),
    ev(E70_DAY, 750, { type: "tickPay", templateId: "payA", occurrence: E70_DAY, amount: 200000, method: "partner" }),
  ]);
  expectNumbers(s, mo(E70_DAY, 721), { B: 230000, Rcv: 200000, Exp: 0, L: 205000, A: 85000 }, "after my tick");
  expectNumbers(s, mo(E70_DAY, 751), { B: 230000, Rcv: 200000, Exp: 0, L: 205000, A: 85000 }, "after my partner's tick");
});

test("D19 point 3 / §11: the answer is stored on the balance entry (sameDayIn), and the balance is anchored at its typed figure", () => {
  // occurrenceId = tick-<templateId>-<YYYY-MM-DD> = "tick-payA-2026-12-15".
  // Yes -> true, No -> false, no answer -> no key. balanceAnchor = adjustmentTo
  // = the typed figure in major units (2300 / 300).
  const key = "tick-payA-2026-12-15";
  for (const [typed, answer, want] of [
    [230000, true, true],
    [30000, false, false],
    [30000, undefined, undefined],
  ] as const) {
    const st = stateAt(e70(typed, answer), K1_READ);
    const k1 = balanceEntries(st).at(-1);
    assert.ok(k1, "a balance entry was saved");
    assert.equal(k1.adjustmentTo, typed / 100, "adjustmentTo is the typed figure");
    assert.equal(k1.balanceAnchor, typed / 100, "balanceAnchor (D22, §11) is the typed figure");
    assert.equal(k1.sameDayIn?.[key], want, `sameDayIn["${key}"] for the answer ${answer}`);
  }
});

/**
 * E71's budget: set up Tue Dec 1, 2026 07:00 with 800.00 (K0). Gym 30.00 on
 * the 15th (by hand), Internet 60.00 on the 15th (autopay), Pay 1,000.00 on
 * the 28th. Goal 0. Spending Dec 3, 7, 11: 3 x 70.00 = 210.00. Tue Dec 15
 * 09:00: Update balance (K1). Before K1 the entries give 80000 - 21000 =
 * 59000. P = Dec 28; Exp(Dec) = 100000.
 */
const e71 = (typed: number, answer: boolean | undefined): Scenario =>
  scenario({
    start: mo("2026-12-01", 420),
    openingBalance: 80000,
    pay: [payT("pay", "Pay", 100000, { kind: "monthly", day: 28 }, "2026-12-01")],
    bills: [
      billT("gym", "Gym", 3000, { kind: "monthly", day: 15 }, "2026-12-01"),
      billT("internet", "Internet", 6000, { kind: "monthly", day: 15 }, "2026-12-01", true),
    ],
    events: [
      ...["03", "07", "11"].map((d) => ev(`2026-12-${d}`, 720, spend(7000))),
      ev("2026-12-15", 540, {
        type: "updateBalance",
        typed,
        ...(answer === undefined
          ? {}
          : {
              sameDay: [
                { templateId: "gym", occurrence: "2026-12-15", inBalance: answer },
                { templateId: "internet", occurrence: "2026-12-15", inBalance: answer },
              ],
            }),
      }),
    ],
  });

test("D19 (E71): bills due on the balance's day, by hand and on autopay, answered in, answered not yet, and unanswered", () => {
  const k1 = mo("2026-12-15", 541);
  const next = mo("2026-12-16", 540);
  // Yes (typed 50000): B- 50000, correction 0, B 50000; bills paid 9000,
  //   Due 0; L = 100000 + 80000 - 21000 - 9000 = 150000; A = cash 50000.
  expectNumbers(e71(50000, true), k1, { B: 50000, Due: 0, L: 150000, A: 50000 }, "Yes");
  // No (typed 59000): B 59000, Due 9000, L = 100000 + 80000 - 21000 - 9000 =
  //   150000, A = 59000 - 9000 = 50000. The autopay answered No is paid at
  //   the end of Dec 15: Dec 16 B = 53000, Due = 3000 (the gym),
  //   L 150000, A = 53000 - 3000 = 50000.
  expectNumbers(e71(59000, false), k1, { B: 59000, Due: 9000, L: 150000, A: 50000 }, "No");
  expectNumbers(e71(59000, false), next, { B: 53000, Due: 3000, L: 150000, A: 50000 }, "No, next day");
  // No answer (typed 50000, both were in fact out): still due, not inside:
  //   B- 59000, correction -9000, B 50000; Due 9000;
  //   L = 100000 + (80000 - 9000) - 21000 - 9000 = 141000; A = 50000 - 9000 = 41000.
  //   Dec 16: the unanswered autopay is NOT taken from B (D19 point 4):
  //   B 50000, Due 9000, L 141000, A 41000 (taking it would make B 44000:
  //   the internet counted twice).
  expectNumbers(e71(50000, undefined), k1, { B: 50000, Due: 9000, L: 141000, A: 41000 }, "no answer");
  expectNumbers(e71(50000, undefined), next, { B: 50000, Due: 9000, L: 141000, A: 41000 }, "no answer, next day");
});

/**
 * Setup's own D19 question (README D19 point 6: "items due on the setup
 * day itself are asked about"). Set up Tue Dec 15, 2026 08:00. Pay A
 * 2,000.00 on the 15th, Phone 50.00 on the 20th, Rent 1,200.00 on the 1st.
 * Goal 0. P = Jan 15, E_min = Feb 15.
 */
const setupDay = (openingBalance: number, inBalance: boolean): Scenario =>
  scenario({
    start: mo(E70_DAY, 480),
    openingBalance,
    pay: [payT("payA", "Pay A", 200000, { kind: "monthly", day: 15 }, E70_DAY)],
    bills: [
      billT("rent", "Rent", 120000, { kind: "monthly", day: 1 }, E70_DAY),
      billT("phone", "Phone", 5000, { kind: "monthly", day: 20 }, E70_DAY),
    ],
    openingSameDay: [{ templateId: "payA", occurrence: E70_DAY, inBalance }],
  });

test("D19 at Setup: pay due on the setup day is asked about, and the answer decides received or still to come", () => {
  // Yes, typed 230000: Rcv 200000, Exp 0. correction(K0) = 230000 - 200000
  //   = 30000. L = 200000 + 30000 - Due 5000 = 225000. Check M: 230000 =
  //   225000 + 5000. cash: 230000, 225000 Dec 20, 105000 Jan 1-14, 305000
  //   Jan 15, 300000 Jan 20, 180000 Feb 1, 380000 Feb 15 -> A = 105000.
  expectNumbers(setupDay(230000, true), K1_READ, { B: 230000, Rcv: 200000, Exp: 0, L: 225000, A: 105000 }, "Yes");
  // No, typed 30000: Rcv 0, Exp 200000. correction 30000. L = 200000 +
  //   30000 - 5000 = 225000. cash: 30000, 25000 Dec 20, -95000 Jan 1-14,
  //   105000 Jan 15, 100000 Jan 20, -20000 Feb 1 -> A = -95000.
  expectNumbers(setupDay(30000, false), K1_READ, { B: 30000, Rcv: 0, Exp: 200000, L: 225000, A: -95000 }, "No");
});

// =========================================================================
// D20: historical months and a versioned migration (README §8.4 D20, §10, E72)
// =========================================================================

/**
 * E72's legacy budget (made by the released app, rules version 1).
 *   Set up Tue Sep 1, 2026 08:00 with 200.00 (K0). Carry-over from Sep.
 *   Pay 3,000.00 monthly on the 5th (waits for a tick). Internet 100.00
 *   monthly on the 15th (by hand). From Dec the monthly saving is 200.00.
 *   Sep: pay ticked; spending 2,400.00; internet never ticked.
 *   Oct: pay ticked; internet ticked; spending 2,000.00 by Oct 19 (40.00 of
 *     it on Oct 8). Oct 20 10:00: balance typed 1,585.00 (K1; the entries
 *     said 1,600.00, so the released app stored -15.00). After K1: spending
 *     1,200.00 (40.00 of it on Oct 26) and a jar move of 50.00 on Oct 25.
 *   Nov: nothing entered or ticked.
 *   Dec: pay Dec 5 ticked; spending 900.00 by Dec 9.
 *   Thu Dec 10 09:00: version 2 opens the budget (migratedAt, M1-M4);
 *   09:05: the partner's phone runs the steps again (migrationRuns).
 */
const E72_MIGRATED = mo("2026-12-10", 540);
const E72_RERUN = mo("2026-12-10", 545);
const e72 = (more: Event[] = []): Scenario =>
  scenario({
    start: mo("2026-09-01", 480),
    openingBalance: 20000,
    pay: [payT("pay", "Pay", 300000, { kind: "monthly", day: 5 }, "2026-09-01")],
    bills: [billT("internet", "Internet", 10000, { kind: "monthly", day: 15 }, "2026-09-01")],
    rolloverFrom: "2026-12",
    migratedAt: E72_MIGRATED,
    migrationRuns: [E72_RERUN],
    events: [
      ev("2026-09-05", 720, { type: "tickPay", templateId: "pay", occurrence: "2026-09-05", amount: 300000, method: "manual" }),
      ev("2026-09-10", 720, spend(120000)),
      ev("2026-09-20", 720, spend(120000)),
      ev("2026-10-05", 720, { type: "tickPay", templateId: "pay", occurrence: "2026-10-05", amount: 300000, method: "manual" }),
      ev("2026-10-06", 720, spend(96000)),
      ev("2026-10-08", 720, spend(4000)),
      ev("2026-10-15", 720, { type: "tickBill", templateId: "internet", occurrence: "2026-10-15", amount: 10000, method: "manual" }),
      ev("2026-10-18", 720, spend(100000)),
      ev("2026-10-20", 600, { type: "updateBalance", typed: 158500 }),
      ev("2026-10-22", 720, spend(116000)),
      ev("2026-10-25", 720, { type: "moveToSavings", amount: 5000 }),
      ev("2026-10-26", 720, spend(4000)),
      ev("2026-12-01", 480, { type: "setGoal", amount: 20000 }),
      ev("2026-12-05", 720, { type: "tickPay", templateId: "pay", occurrence: "2026-12-05", amount: 300000, method: "manual" }),
      ev("2026-12-06", 720, spend(90000)),
      ...more,
    ],
  });
/** The event index of a spend, so a delete can name it. */
const indexOfSpend = (s: Scenario, day: string, amount: number) =>
  s.events.findIndex((e) => e.body.type === "spend" && e.at.day === day && e.body.amount === amount);

/**
 * E72 by hand (README §10.3):
 *   v1(Sep) = (300000 + correction 20000) - (240000 + internet 10000, unpaid
 *     but counted as spent) = 70000
 *   v1(Oct) = 300000 - (320000 + 10000 + correction 1500) - moves 5000 = -36500
 *   v1(Nov) = 0 (nothing entered)
 *   V = 33500 (netted); S_legacy = 33500 + Moved 5000 = 38500; R_legacy = 0
 *   B end of Oct = 158500 - 120000 = 38500
 * Right after the migration (Dec 10 09:01):
 *   B = 38500 + 300000 - 90000 = 248500
 *   Rcv 300000, Exp 0, Due 10000 (internet Dec 15)
 *   SaveM 20000; SaveHeld 20000 (share 20000; cap 248500 - 10000 - 38500 = 200000)
 *   S 38500, R 0, LB 0
 *   L = 300000 - 90000 - 10000 - 20000 = 180000
 *   cash: 248500 - 20000 - 38500 = 190000 Dec 10-14, 180000 Dec 15 - Jan 4,
 *     then the Jan 5 pay net of its share: A = 180000 (the retired bridge
 *     would have shown 218500)
 *   Check M: 248500 + 0 = 180000 + 10000 + 20000 + 38500 + 0 + 0
 *   Check H: 248500 = 180000 + 10000 + 0 + 20000 + 0 + 38500 + 0 - 0
 */
const E72_FIGURES = { B: 248500, Rcv: 300000, Exp: 0, Due: 10000, SaveM: 20000, SaveHeld: 20000, S: 38500, R: 0, LB: 0, L: 180000, A: 180000 };

test("D20 (E72): a migrated legacy budget keeps the released app's figures; protected savings (jar moves too) are never cash", () => {
  const s = e72();
  expectNumbers(s, mo("2026-12-10", 541), E72_FIGURES, "right after the migration");
  // Today's amount is never above A, which holds the 38500 of savings back.
  const st = stateAt(s, mo("2026-12-10", 541));
  const today = appTodayAmount(st, mo("2026-12-10", 541));
  assert.ok(today.amount <= 180000, `today ${today.amount} must not spend protected savings`);
});

test("D20 point 8 (E72): running the migration again writes nothing and changes no number", () => {
  const s = e72();
  const before = stateAt(s, mo("2026-12-10", 544));
  const after = stateAt(s, mo("2026-12-10", 546));
  // Stored plan and entries byte for byte.
  assert.equal(JSON.stringify(after.transactions), JSON.stringify(before.transactions), "entries unchanged by the second run");
  assert.equal(JSON.stringify(after.plan), JSON.stringify(before.plan), "plan unchanged by the second run");
  // The same hand figures before and after the second run.
  expectNumbers(s, mo("2026-12-10", 544), E72_FIGURES, "before the second run");
  expectNumbers(s, mo("2026-12-10", 546), E72_FIGURES, "after the second run");
});

test("D20 / §10.2, §11: the migration writes the version, the legacy check figure and the balance anchors", () => {
  const st = stateAt(e72(), mo("2026-12-10", 541));
  const plan: any = st.plan;
  // M4: rulesVersion 3 (2 until Part D2, 2026-12-21, which added step M5;
  // test-changes D2-4). M2: legacy = { net 335.00, moved 50.00, carryStart
  // Sep 2026 = 2026 x 12 + 8 = 24320, through Nov 2026 = 24322 }.
  assert.equal(plan.rulesVersion, 3, "rulesVersion");
  assert.deepEqual(
    plan.legacy && { net: plan.legacy.net, moved: plan.legacy.moved, carryStart: plan.legacy.carryStart, through: plan.legacy.through },
    { net: 335, moved: 50, carryStart: 24320, through: 24322 },
    "legacy check figure"
  );
  // M3: K0 anchor = B- 0 + stored +200.00 = 200.00; K1 anchor = B- 1,600.00
  // + stored -15.00 = 1,585.00.
  const anchors = balanceEntries(st).map((tx: any) => tx.balanceAnchor);
  assert.deepEqual(anchors, [200, 1585], "balanceAnchor of K0 and K1");
});

// Active (passes already): after the update month the app's legacy bridge
// is 0, and D3 rollover and kept saving are built (stage E2).
test("D20 point 5 / D3: legitimate rollover after the migration is spendable; the month's kept saving joins protected savings", () => {
  // E72, plus the Dec 15 internet ticked (10000). December ends:
  //   result(Dec) = 300000 - (90000 + 10000) = 200000
  //   kept(Dec) = min(SaveM 20000, 200000) = 20000 -> S = 38500 + 20000 = 58500
  //   R = 200000 - 20000 = 180000
  // Sat Jan 2, 2027 09:00 (the Jan 5 pay not here yet):
  //   B = 248500 - 10000 = 238500; Exp 300000; Due 10000 (internet Jan 15)
  //   L = 300000 - 10000 - 20000 + R 180000 = 450000
  //   Check M: 238500 + 300000 = 450000 + 10000 + 20000 + 58500
  //   cash = 238500 - SaveHeld 0 - S 58500 = 180000 to Jan 4, then the pay
  //   net of its share (280000) -> A = 180000
  const s = e72([ev("2026-12-15", 720, { type: "tickBill", templateId: "internet", occurrence: "2026-12-15", amount: 10000, method: "manual" })]);
  expectNumbers(s, mo("2027-01-02", 540), { B: 238500, Exp: 300000, Due: 10000, S: 58500, R: 180000, L: 450000, A: 180000, LB: 0 });
});

// =========================================================================
// D21: card refunds, payments above what is owed, card credits (E73)
// =========================================================================

/**
 * E73: set up Tue Dec 1, 2026 07:00 with 1,000.00; the card question (D17)
 * answered "nothing owed" (a set of 0). No repeating pay, no bills, goal 0,
 * so A = B - max(C, 0) (D23 with nothing else to hold).
 */
const e73 = (more: Event[] = []): Scenario =>
  scenario({
    start: mo("2026-12-01", 420),
    openingBalance: 100000,
    events: [
      /* 0 */ ev("2026-12-01", 421, { type: "cardSet", owed: 0 }),
      /* 1 */ ev("2026-12-03", 720, { type: "cardSpend", amount: 10000, name: "Shoes", category: "Shopping", method: "manual" }),
      /* 2 */ ev("2026-12-05", 720, { type: "refund", amount: 3000, to: "card", name: "Shoes", method: "manual" }),
      /* 3 */ ev("2026-12-08", 720, { type: "cardPayment", amount: 10000 }),
      ...more,
      ev("2026-12-10", 720, { type: "cardSpend", amount: 5000, name: "Lunch", category: "Food", method: "manual" }),
    ],
  });

// Active (passes already): the app keeps a refund to the card as a credit
// (MR-33), which gives D21's figures when the payment equals the purchases.
test("D21 (E73): a refund comes off the card debt first; a payment above it is a credit, used by the next purchase, never bank cash", () => {
  const s = e73();
  // Dec 3, purchase 10000: C 10000, B 100000, L 90000, A 90000
  expectNumbers(s, mo("2026-12-03", 721), { C: 10000, B: 100000, L: 90000, A: 90000 }, "purchase");
  // Dec 5, refund to the card 3000: C 7000, L 93000, A 93000
  expectNumbers(s, mo("2026-12-05", 721), { C: 7000, B: 100000, L: 93000, A: 93000 }, "refund");
  // Dec 8, payment 10000, not answered: verified debt max(7000, 0) = 7000,
  //   extra 3000 is a credit: C = -3000. B 90000. L = B - C = 93000 (a
  //   transfer: L unchanged). A holds max(C, 0) = 0 and the credit is not
  //   cash: A = 90000. L - A = 3000 = max(-C, 0) (README §6).
  expectNumbers(s, mo("2026-12-08", 721), { C: -3000, B: 90000, L: 93000, A: 90000 }, "payment above the debt");
  // Dec 10, purchase 5000: the credit 3000 is used first; C = 2000.
  //   L 88000, A = 90000 - 2000 = 88000. Check M: 90000 = 88000 + 2000.
  expectNumbers(s, mo("2026-12-10", 721), { C: 2000, B: 90000, L: 88000, A: 88000 }, "credit used");
});

test("D21 (E73): when the user confirms older untracked debt, the extra is 'Older card balance paid' and no credit is made", () => {
  // Dec 8, answer "No, I owed more": the 3000 is older card balance paid
  //   (not spending, lowers L); C after = 7000 - (10000 - 3000) = 0.
  //   B 90000, L 90000, A 90000.
  // Dec 10, purchase 5000: C 5000, L 85000, A 85000. Check M: 90000 = 85000 + 5000.
  const s = e73([ev("2026-12-08", 721, { type: "cardExcessIs", answer: "olderBalance" })]);
  expectNumbers(s, mo("2026-12-08", 722), { C: 0, B: 90000, L: 90000, A: 90000 }, "answered older debt");
  expectNumbers(s, mo("2026-12-10", 721), { C: 5000, B: 90000, L: 85000, A: 85000 }, "next purchase");
});

test("D21 point 3: a payment above what is owed, with no refund and no answer, is a card credit (not an older balance)", () => {
  // Set up Dec 1 with 1,000.00, card set 0. Dec 3 card purchase 10000.
  // Dec 8 payment 15000, not answered: verified debt max(10000, 0) = 10000,
  //   extra e = 5000 is a credit by default (D21; the D15 "older balance"
  //   default is withdrawn): C = 10000 - 15000 = -5000.
  //   B = 100000 - 15000 = 85000; L = 100000 - 10000 = 90000 (a transfer:
  //   unchanged; check M: 85000 = 90000 + C (-5000)); A = B - max(C, 0) =
  //   85000 (A falls by e only: 90000 - 5000).
  const s = scenario({
    start: mo("2026-12-01", 420),
    openingBalance: 100000,
    events: [
      ev("2026-12-01", 421, { type: "cardSet", owed: 0 }),
      ev("2026-12-03", 720, { type: "cardSpend", amount: 10000, name: "Shoes", category: "Shopping", method: "manual" }),
      ev("2026-12-08", 720, { type: "cardPayment", amount: 15000 }),
    ],
  });
  expectNumbers(s, mo("2026-12-03", 721), { C: 10000, B: 100000, L: 90000, A: 90000 }, "before the payment");
  expectNumbers(s, mo("2026-12-08", 721), { C: -5000, B: 85000, L: 90000, A: 85000 }, "after the payment");
});

// Active (passes already): MR-33's fix is in the app (regressions4).
test("D21 point 6 (MR-33): income 3,000, buy 100, card refund 30, pay 100: a 30 credit; typing the real 2,900 books nothing", () => {
  // Set up Dec 1 with 0; card set 0. Dec 2 income 300000; Dec 3 card
  // purchase 10000; Dec 4 refund to the card 3000; Dec 5 payment 10000
  // (extra 3000 above the 7000 owed: a credit, C = -3000). B = 300000 -
  // 10000 = 290000. Dec 6 balance typed 290000: correction 0.
  //   L = 300000 - 10000 + 3000 = 293000; check M: 290000 = 293000 + C (-3000).
  const s = scenario({
    start: mo("2026-12-01", 420),
    openingBalance: 0,
    events: [
      ev("2026-12-01", 421, { type: "cardSet", owed: 0 }),
      ev("2026-12-02", 720, { type: "income", amount: 300000, name: "Pay", method: "manual" }),
      ev("2026-12-03", 720, { type: "cardSpend", amount: 10000, name: "Shoes", category: "Shopping", method: "manual" }),
      ev("2026-12-04", 720, { type: "refund", amount: 3000, to: "card", name: "Shoes", method: "manual" }),
      ev("2026-12-05", 720, { type: "cardPayment", amount: 10000 }),
      ev("2026-12-06", 720, { type: "updateBalance", typed: 290000 }),
    ],
  });
  expectNumbers(s, mo("2026-12-06", 721), { B: 290000, C: -3000, L: 293000 });
});

// =========================================================================
// D22: entries dated before a reconciled balance (E74, E72)
// =========================================================================

/**
 * E74: set up Tue Dec 1, 2026 07:00 with 1,000.00 (K0). Rent 500.00 on the
 * 5th (by hand). Pay 2,000.00 on the 28th. Goal 0.
 *   0: Dec 3 coffee 20.00; 1: Dec 5 rent ticked 500.00;
 *   2: Thu Dec 10 09:00 balance typed 450.00 (K1)
 *   3: Dec 12 delete the coffee; 4: Dec 13 edit the rent tick to 480.00;
 *   5: Dec 14 delete the rent tick;
 *   6: Dec 15 12:00 lunch 15.00 dated Dec 8 (created after K1)
 */
const e74 = (more: Event[] = []): Scenario =>
  scenario({
    start: mo("2026-12-01", 420),
    openingBalance: 100000,
    pay: [payT("pay", "Pay", 200000, { kind: "monthly", day: 28 }, "2026-12-01")],
    bills: [billT("rent", "Rent", 50000, { kind: "monthly", day: 5 }, "2026-12-01")],
    events: [
      ev("2026-12-03", 720, spend(2000, "Coffee")),
      ev("2026-12-05", 720, { type: "tickBill", templateId: "rent", occurrence: "2026-12-05", amount: 50000, method: "manual" }),
      ev("2026-12-10", 540, { type: "updateBalance", typed: 45000 }),
      ev("2026-12-12", 720, { type: "delete", eventIndex: 0 }),
      ev("2026-12-13", 720, { type: "edit", eventIndex: 1, amount: 48000 }),
      ev("2026-12-14", 720, { type: "delete", eventIndex: 1 }),
      late(mo("2026-12-08", 720), mo("2026-12-15", 720), spend(1500, "Lunch")),
      ...more,
    ],
  });

test("D22 (E74): deleting or editing an entry dated before a typed balance keeps B; the correction is worked out again", () => {
  const s = e74();
  // Dec 10: B- = 100000 - 2000 - 50000 = 48000; correction -3000; B 45000;
  //   Due 0; L = 200000 (Exp) + 97000 - 2000 - 50000 = 245000; A 45000.
  expectNumbers(s, mo("2026-12-10", 541), { B: 45000, Due: 0, L: 245000, A: 45000 }, "after K1");
  // Dec 12, coffee deleted: B- 50000, correction -5000; B stays 45000;
  //   L = 200000 + 95000 - 50000 = 245000; A 45000. (The old stored
  //   difference would give B 47000.)
  expectNumbers(s, mo("2026-12-12", 721), { B: 45000, Due: 0, L: 245000, A: 45000 }, "coffee deleted");
  // Dec 13, rent tick edited to 48000: B- 52000, correction -7000; B 45000;
  //   Due 2000 (the rest of the rent); L = 200000 + 93000 - 48000 - 2000 =
  //   243000; A = 45000 - 2000 = 43000.
  expectNumbers(s, mo("2026-12-13", 721), { B: 45000, Due: 2000, L: 243000, A: 43000 }, "rent edited");
  // Dec 14, rent tick deleted: B- 100000, correction -55000; B 45000; Due
  //   50000 (owed again); L = 200000 + 45000 - 50000 = 195000; A = 45000 -
  //   50000 = -5000 (short 50.00 until Dec 28).
  expectNumbers(s, mo("2026-12-14", 721), { B: 45000, Due: 50000, L: 195000, A: -5000, Short: 5000 }, "rent deleted");
  // Every row: check M 45000 + 200000 = L + Due.
});

test("D22 with D7 (E74): an entry added later for an earlier day is cautiously after the balance until answered; 'Yes' puts it inside", () => {
  // Dec 15, lunch 1500 dated Dec 8, created after K1, unanswered: counted
  //   after K1, so B = 45000 - 1500 = 43500 from then on; L = 195000 - 1500
  //   = 193500.
  // Dec 15 13:00 answered Yes (inside K1): B- = 98500, correction -53500;
  //   B 45000; L = 200000 + 46500 - 1500 - 50000 = 195000.
  const s = e74([ev("2026-12-15", 780, { type: "wasInBalance", eventIndex: 6, answer: true })]);
  expectNumbers(s, mo("2026-12-15", 721), { B: 43500, L: 193500 }, "unanswered");
  expectNumbers(s, mo("2026-12-15", 781), { B: 45000, L: 195000 }, "answered yes");
});

test("D22 point 5 with D20 (E72): an older difference-only correction is anchored; deleting an entry before it keeps B and savings", () => {
  // E72, Dec 12: the Oct 8 spend of 4000 (before K1) deleted.
  //   correction(K1) = 158500 - 164000 = -5500; v1(Oct) = 300000 - (316000
  //   + 10000 + 5500) - 5000 = -36500 (unchanged). V, S and B unchanged:
  //   B 248500, S 38500, L 180000. (The stored difference -1500 would give
  //   B 252500 and S 42500.)
  const base = e72();
  const oct8 = indexOfSpend(base, "2026-10-08", 4000);
  const s = { ...base, events: [...base.events, ev("2026-12-12", 720, { type: "delete", eventIndex: oct8 })] };
  expectNumbers(s, mo("2026-12-12", 721), { B: 248500, S: 38500, L: 180000, A: 180000 }, "deleted before K1");
  // Had the Oct 26 spend (after K1) been deleted instead: B = 252500,
  //   v1(Oct) = -32500, V = 37500, S = 42500; L 180000; A = 252500 - 20000 -
  //   42500 - 10000 = 180000. Check M: 252500 = 180000 + 10000 + 20000 + 42500.
  const oct26 = indexOfSpend(base, "2026-10-26", 4000);
  const s2 = { ...base, events: [...base.events, ev("2026-12-12", 720, { type: "delete", eventIndex: oct26 })] };
  expectNumbers(s2, mo("2026-12-12", 721), { B: 252500, S: 42500, L: 180000, A: 180000 }, "deleted after K1");
});

// =========================================================================
// D23: future bill protection, every income schedule (E75-E79)
// =========================================================================

/** A budget set up on Thu Dec 17, 2026 08:00 and read a minute later. Goal 0. */
const TODAY = mo("2026-12-17", 480);
const READ = mo("2026-12-17", 481);
const dec17 = (openingBalance: number, pay: PayTemplate[], bills: BillTemplate[]) =>
  scenario({ start: TODAY, openingBalance, pay, bills, checkDays: [READ] });
const yearly = (day: number, anchorMonth: number) => ({ kind: "monthly" as const, day, interval: 12 as const, anchorMonth });

test("D23 (E75): weekly pay, with the Feb 10 insurance and March's rent beyond a short horizon", () => {
  // B 60000; pay 50000 every Friday from Dec 18; rent 180000 on the 1st;
  // car insurance 60000 yearly on Feb 10. P = Dec 18; E_min = Jan 18.
  //   cash: Dec 17 60000; Dec 18 110000; Dec 25 160000; Jan 1 30000
  //   (+50000 - 180000); Jan 8-29 +50000 each to 230000; Feb 1 50000;
  //   Feb 5 100000; Feb 10 40000; Feb 12-26 to 190000; Mar 1-4 10000;
  //   Mar 5 60000; Apr 1 30000; May 1 100000; never lower after.
  //   d* = Mar 4, E = max(Jan 18, Mar 4), H = Mar 5; A = 10000;
  //   Ahead = cash(P - 1) 60000 - 10000 = 50000; DueBeforeP 0.
  //   Check H: 60000 = 10000 + 0 + 50000. (The old horizon, Jan 1, gave A 60000.)
  const s = dec17(
    60000,
    [payT("pay", "Pay", 50000, { kind: "weekly", start: "2026-12-18" }, "2026-12-17")],
    [billT("rent", "Rent", 180000, { kind: "monthly", day: 1 }, "2026-12-17"), billT("car", "Insurance", 60000, yearly(10, 2), "2026-12-17")]
  );
  const n = numbersAt(s, READ);
  assert.deepEqual(pick(n, ["P", "H", "A", "Ahead", "DueBeforeP"]), { P: "2026-12-18", H: "2027-03-05", A: 10000, Ahead: 50000, DueBeforeP: 0 });
  // Every intermediate deadline is in the window.
  assert.deepEqual(
    ["2027-01-01", "2027-02-10", "2027-03-01", "2027-03-04"].map((d) => cashOn(n, d)),
    [30000, 40000, 10000, 10000]
  );
});

test("D23 (E76): biweekly pay, the March insurance draining money no paycheck replaces until July", () => {
  // B 120000; pay 100000 every other Friday from Dec 18; rent 200000 on
  // the 1st; car insurance 90000 yearly on Mar 15. P = Dec 18.
  //   cash: Dec 18 220000; Jan 1 120000; Jan 15 220000; Jan 29 320000;
  //   Feb 1 120000; Mar 1 120000; Mar 12 220000; Mar 15 130000; Mar 26
  //   230000; Apr 1 30000; May 1 30000; Jun 1 30000; Jul 1 30000; Jul 2
  //   130000; Jul 30 330000 (three paydays); Aug 1 130000; never below after.
  //   d* = Jul 1 -> H = Jul 2; A = 30000; Ahead = 120000 - 30000 = 90000.
  const s = dec17(
    120000,
    [payT("pay", "Pay", 100000, { kind: "biweekly", start: "2026-12-18" }, "2026-12-17")],
    [billT("rent", "Rent", 200000, { kind: "monthly", day: 1 }, "2026-12-17"), billT("car", "Insurance", 90000, yearly(15, 3), "2026-12-17")]
  );
  const n = numbersAt(s, READ);
  assert.deepEqual(pick(n, ["P", "H", "A", "Ahead", "DueBeforeP"]), { P: "2026-12-18", H: "2027-07-02", A: 30000, Ahead: 90000, DueBeforeP: 0 });
  assert.deepEqual(
    ["2027-01-01", "2027-03-15", "2027-04-01", "2027-07-01"].map((d) => cashOn(n, d)),
    [120000, 130000, 30000, 30000]
  );
});

test("D23 (E77): twice-monthly pay, every intermediate deadline checked up to March's rent after February's tax", () => {
  // B 100000 (Dec 15 pay before the first day of use); pay 110000 on the
  // 1st and 15th; rent 150000 on the 3rd; utilities 30000 on the 20th;
  // property tax 100000 yearly on Feb 16. P = Jan 1; E_min = Feb 1.
  //   cash: Dec 17 100000; Dec 20 70000; Jan 1 180000; Jan 3 30000; Jan 15
  //   140000; Jan 20 110000; Feb 1 220000; Feb 3 70000; Feb 15 180000; Feb
  //   16 80000; Feb 20 50000; Mar 1 160000; Mar 3-14 10000; Mar 15 120000;
  //   then +40000 a month.
  //   d* = Mar 14 -> H = Mar 15; A = 10000; DueBeforeP 30000;
  //   Ahead = cash(Dec 31) 70000 - 10000 = 60000. Check H: 100000 = 10000 + 30000 + 60000.
  const s = dec17(
    100000,
    [payT("pay", "Pay", 110000, { kind: "twiceMonthly", days: [1, 15] }, "2026-12-17")],
    [
      billT("rent", "Rent", 150000, { kind: "monthly", day: 3 }, "2026-12-17"),
      billT("util", "Electric", 30000, { kind: "monthly", day: 20 }, "2026-12-17"),
      billT("tax", "Insurance", 100000, yearly(16, 2), "2026-12-17"),
    ]
  );
  const n = numbersAt(s, READ);
  assert.deepEqual(pick(n, ["P", "H", "A", "Ahead", "DueBeforeP"]), { P: "2027-01-01", H: "2027-03-15", A: 10000, Ahead: 60000, DueBeforeP: 30000 });
  assert.deepEqual(
    ["2027-01-03", "2027-02-16", "2027-02-20", "2027-03-03", "2027-03-14"].map((d) => cashOn(n, d)),
    [30000, 80000, 50000, 10000, 10000]
  );
});

test("D23 (E78): monthly pay, the February insurance a month past the next payday", () => {
  // B 120000; pay 300000 on the 25th; rent 200000 on the 1st; car 50000 on
  // the 10th; insurance 120000 yearly on Feb 20. P = Dec 25; E_min = Jan 25.
  //   cash: Dec 17-24 120000; Dec 25 420000; Jan 1 220000; Jan 10 170000;
  //   Jan 25 470000; Feb 1 270000; Feb 10 220000; Feb 20-24 100000; Feb 25
  //   400000; Mar 1 200000; Mar 10 150000; then +50000 a month.
  //   d* = Feb 24 -> H = Feb 25; A = 100000; Ahead = 120000 - 100000 = 20000.
  const s = dec17(
    120000,
    [payT("pay", "Pay", 300000, { kind: "monthly", day: 25 }, "2026-12-17")],
    [
      billT("rent", "Rent", 200000, { kind: "monthly", day: 1 }, "2026-12-17"),
      billT("car", "Car loan", 50000, { kind: "monthly", day: 10 }, "2026-12-17"),
      billT("ins", "Insurance", 120000, yearly(20, 2), "2026-12-17"),
    ]
  );
  const n = numbersAt(s, READ);
  assert.deepEqual(pick(n, ["P", "H", "A", "Ahead", "DueBeforeP"]), { P: "2026-12-25", H: "2027-02-25", A: 100000, Ahead: 20000, DueBeforeP: 0 });
  assert.deepEqual(["2027-01-10", "2027-02-20", "2027-02-24"].map((d) => cashOn(n, d)), [170000, 100000, 100000]);
});

test("D23 (E79), revised by P-5 (the user's decision of 2026-12-21): irregular income (no repeating pay) plans over one month; later bills are a projected gap, not today's shortfall", () => {
  // B 200000; rent 150000 on the 1st; phone 5000 on the 20th; no repeating
  // pay; no expected income date. Π = Dec 17 .. Jan 17, 2027 (today ⊕ 1 month).
  //   cash: Dec 20 195000; Jan 1 45000 = A. Every bill in Π is covered first.
  //   G over (Jan 17, Mar 17]: lowest cash Mar 1 = -265000, so G = 265000 (Plan only).
  //   Today: the Jan 1 rent is a deadline of the even spread (D13): 45000
  //   over the 16 days Dec 17 .. Jan 1 = 2812.5 → 2813 a day; money no bill
  //   needs is shared over the month as before (E80).
  //   (Before P-5, D23's 13-month cap gave A -1815000: test-changes.md, P-5 row.)
  const s = dec17(200000, [], [billT("rent", "Rent", 150000, { kind: "monthly", day: 1 }, "2026-12-17"), billT("phone", "Phone", 5000, { kind: "monthly", day: 20 }, "2026-12-17")]);
  const n = numbersAt(s, READ);
  assert.deepEqual(pick(n, ["A", "Short", "G"]), { A: 45000, Short: 0, G: 265000 });
  const shown = appTodayAmount(stateAt(s, READ), READ);
  assert.deepEqual({ kind: shown.kind, amount: shown.amount }, { kind: "today", amount: 2813 });
});

// =========================================================================
// D24: the graph - a dragged day never moves earlier days (README §5.5, E80)
// =========================================================================

const noon = (day: number, month = 11) => new Date(2026, month, day, 12).getTime();
const at = (day: number, hour: number, month = 11) => new Date(2026, month, day, hour);
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `d${n++}`,
  type,
  amount,
  date,
  createdAt: date,
  description: "x",
  category: type === "income" ? "Salary" : "Food",
  userId: "u",
  isManual: true,
  ...extra,
});
const repeating = (name: string, type: string, amount: number, start: number, extra: any = {}) => ({
  id: `r-${name}`,
  type,
  amount,
  name,
  description: name,
  category: type === "income" ? "Salary" : "Bills",
  frequency: "monthly",
  startDate: start,
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
  ...extra,
});
const tickOf = (item: any, day: number) =>
  entry(item.type, item.amount, noon(day), { recurringTransactionId: item.id, scheduledFor: noon(day), paidByCheck: true, description: item.name, category: item.category });
const graphOf = (txs: any[], rec: any[], now: Date, tried?: { ahead: number; amount: number }) => {
  const f = monthFigures(txs, rec, 0, now, 0);
  return graphDays(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, f.carry, 31, tried, f.later, f.card);
};
const aheadOf = (txs: any[], rec: any[], now: Date, tried?: { ahead: number; amount: number }) => {
  const f = monthFigures(txs, rec, 0, now, 0);
  return daysAhead(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, f.carry, 31, tried, f.later, f.card);
};
const shown = (days: any[]) => days.map((d) => ({ day: new Date(d.date).getDate(), amount: d.amount, short: !!d.short, over: !!d.over }));
/** E80: 3,100.00 for December, 100.00 spent on each of Dec 1-9; today Thu Dec 10 09:00, nothing spent yet. */
const e80 = () => [entry("income", 3100, noon(1)), ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => entry("expense", 100, noon(d)))];

test("D24 (E80): a spend dragged onto a coming day leaves today and every day before it exactly as they were", () => {
  const txs = e80();
  const now = at(10, 9);
  // Month money left 2,200 over the 22 days Dec 10-31: 100 a day; each day
  // unspent rolls over. Untried: Dec 10 100, Dec 11 200, Dec 12 300, ...,
  // Dec 31 2,200.
  const plain = shown(graphOf(txs, [], now));
  assert.deepEqual(plain.slice(0, 4).map((d) => d.amount), [100, 200, 300, 400]);
  assert.equal(plain.at(-1)!.amount, 2200);
  // 50 dragged onto Dec 12 (2 ahead): Dec 10 100 and Dec 11 200 unchanged;
  // Dec 12 = 300 - 50 = 250; within the day's amount, so the later days
  // carry 50 less: Dec 13 350, ..., Dec 31 2,150. (The withdrawn reading
  // gave today 100 - 50 / 22 = 97.73 and Dec 11 200 - 2 x 50 / 22 = 195.45.)
  const two = shown(graphOf(txs, [], now, { ahead: 2, amount: 50 }));
  assert.deepEqual(two.slice(0, 4).map((d) => d.amount), [100, 200, 250, 350]);
  assert.equal(two.at(-1)!.amount, 2150);
  // 300 dragged onto Dec 11 (1 ahead, 100 over that day's 200): Dec 10 100
  // unchanged; Dec 11 = 200 - 300 = -100 (over today, not short, the month
  // not over: L = 2,200 - 300 = 1,900); the overspend is shared kindly from
  // Dec 12: (2,200 - 300) / 20 = 95 a day: Dec 12 95, Dec 13 190, Dec 31 1,900.
  const one = shown(graphOf(txs, [], now, { ahead: 1, amount: 300 }));
  assert.deepEqual(one.slice(0, 4), [
    { day: 10, amount: 100, short: false, over: false },
    { day: 11, amount: -100, short: false, over: false },
    { day: 12, amount: 95, short: false, over: false },
    { day: 13, amount: 190, short: false, over: false },
  ]);
  assert.equal(one.at(-1)!.amount, 1900);
  // 50 dragged onto Dec 15 (5 ahead): Dec 10-14 unchanged (100 ... 500);
  // Dec 15 = 600 - 50 = 550; Dec 31 2,150.
  const five = shown(graphOf(txs, [], now, { ahead: 5, amount: 50 }));
  assert.deepEqual(five.slice(0, 6).map((d) => d.amount), [100, 200, 300, 400, 500, 550]);
  assert.equal(five.at(-1)!.amount, 2150);
  // Dragging today (d = today) is entering it today (E47): 50, 150, 250, ...
  const zero = shown(graphOf(txs, [], now, { ahead: 0, amount: 50 }));
  assert.deepEqual(zero.slice(0, 3).map((d) => d.amount), [50, 150, 250]);
  // daysAhead (the coming days alone) agrees, day for day.
  assert.deepEqual(shown(aheadOf(txs, [], now, { ahead: 2, amount: 50 })), two.slice(1));
  assert.deepEqual(shown(aheadOf(txs, [], now, { ahead: 1, amount: 300 })), one.slice(1));
  assert.deepEqual(shown(aheadOf(txs, [], now, { ahead: 5, amount: 50 })), five.slice(1));
});

test("D24 with a payday and short days in range: every day before the dragged day equals the untried graph exactly", () => {
  // E46/E47's budget: pay A 2,000 ticked Dec 1, rent 1,000 ticked Dec 1,
  // 400 spent Dec 3, 700 spent today Dec 10 14:00; pay B 2,000 on the 15th.
  // Read Dec 10 15:00: B = 2,000 - 1,000 - 400 - 700 = -100, so Dec 10-14
  // read "short 100 until Dec 15", and Dec 15 is payday.
  setIncomeConfirmedFrom(noon(1, 9));
  const payA = repeating("PayA", "income", 2000, noon(1, 10));
  const payB = repeating("PayB", "income", 2000, noon(15, 10));
  const rent = repeating("Rent", "expense", 1000, noon(1, 10));
  const txs = [tickOf(payA, 1), tickOf(rent, 1), entry("expense", 400, noon(3)), entry("expense", 700, at(10, 14).getTime())];
  const rec = [payA, payB, rent];
  const now = at(10, 15);
  const plain = shown(graphOf(txs, rec, now));
  assert.deepEqual(plain.slice(0, 5).map((d) => [d.amount, d.short]), [[-100, true], [-100, true], [-100, true], [-100, true], [-100, true]], "setup: short days before payday");
  for (const ahead of [1, 2, 5]) {
    const x = 50;
    const tried = shown(graphOf(txs, rec, now, { ahead, amount: x }));
    const coming = shown(aheadOf(txs, rec, now, { ahead, amount: x }));
    // Today and every day before the dragged day: exactly the untried graph.
    assert.deepEqual(tried.slice(0, ahead), plain.slice(0, ahead), `drag on +${ahead}: the days before it`);
    assert.deepEqual(coming.slice(0, ahead - 1), plain.slice(1, ahead), `daysAhead, drag on +${ahead}: the days before it`);
    // The dragged day shows what Today would show on it after spending x
    // there: its amount less x (a short day gets x shorter: -100 - 50 = -150).
    assert.equal(tried[ahead].amount, Math.round((plain[ahead].amount - x) * 100) / 100, `drag on +${ahead}: the day itself`);
    assert.equal(coming[ahead - 1].amount, tried[ahead].amount, `daysAhead, drag on +${ahead}: the day itself`);
    // Spending more never raises a later day.
    for (let d = ahead; d < tried.length; d++) assert.ok(tried[d].amount <= plain[d].amount, `drag on +${ahead}: day +${d} not raised`);
  }
});

// =========================================================================
// MR-64 (open half): a bill settled below its planned amount (E23)
// =========================================================================

test("MR-64: a bill that 'varies' settled lower is new money from that day on, never handed to past days", () => {
  // E23 "amount varies" variant on the base budget (examples.md E20-E29):
  // pay 1 2,000 ticked Dec 1; pay 2 2,000 on Dec 21 (P); phone 80 on Dec 18
  // (amount varies); rent 1,200 on Dec 26; groceries 600 Dec 10; goal 240.
  // Dec 16 10:00 the phone is paid 70: settled in full; the 10 is new money.
  //   L = 1,880 + 10 = 1,890; Due 1,200; A = 1,330 - 120 = 1,210
  //   Month run: s = 80 + 10 / 16 = 80.625; money left 1,880 + 10 = 1,890;
  //   today = 1,890 - 80.625 x 15 = 680.625 -> 680.63
  //   (payday run: s = 90 + 10 / 5 = 92; 1,210 - 92 x 4 = 842, higher)
  //   Dec 17, nothing spent: 1,890 - 80.625 x 14 = 761.25
  // Today's code spreads the 10 over all 31 days: 685.16 today.
  setIncomeConfirmedFrom(noon(20, 10));
  const pay1 = repeating("Pay1", "income", 2000, noon(1, 10));
  const pay2 = repeating("Pay2", "income", 2000, noon(21, 10));
  const phone = repeating("Phone", "expense", 80, noon(18, 10), { amountVaries: true });
  const rentB = repeating("Rent", "expense", 1200, noon(26, 10));
  const paid = entry("expense", 70, at(16, 10).getTime(), {
    recurringTransactionId: phone.id,
    scheduledFor: noon(18),
    paidByCheck: true,
    description: "Phone",
    category: "Bills",
    paymentType: "debit",
  });
  const txs = [tickOf(pay1, 1), entry("expense", 600, noon(10), { paymentType: "debit" }), paid];
  const rec = [pay1, pay2, phone, rentB];
  const f = monthFigures(txs, rec, 240, at(16, 20));
  assert.equal(Math.round(f.left * 100), 189000, `L ${f.left}`);
  assert.equal(Math.round(f.available * 100), 121000, `A ${f.available}`);
  assert.equal(Math.round(f.today!.left * 100), 68063, `today ${f.today!.left}`);
  const next = monthFigures(txs, rec, 240, at(17, 10)).today!;
  assert.equal(Math.round(next.left * 100), 76125, `tomorrow ${next.left}`);
});

// =========================================================================
// How Today: "Spent" is computed from entries, never a filler (MR-20 audit)
// =========================================================================

// Activated by fix-residue (2026-12-17): explainToday uses DueBeforeP; no filler line.
test("How Today (until payday, balance given): every line is computed from entries; nothing spent means no 'Spent' line", () => {
  // Found by scanning generated budgets (seed 20261216 #7, shrunk): set up
  // Sat Oct 31, 2026 12:29 with 23,291.08; salary 6,762.45 by direct
  // deposit on the 30th; phone 37.76 on the 25th. Read Oct 31 18:00.
  //   P = Nov 30; DueBeforeP = the Nov 25 phone 3776
  //   B = 2329108; A = 2329108 - 3776 = 2325332
  // README §3 check H: the lines are the bank, less the bills before
  // payday: 2329108 - 3776 = 2325332 = the total. Nothing was spent, so no
  // "Spent" line. Today's code leaves the Nov 25 phone out of "bills before
  // payday" (it looks at October's bills only) and fills the gap with a
  // made-up "Spent -37.76".
  const s = scenario({
    start: mo("2026-10-31", 749),
    openingBalance: 2329108,
    pay: [{ ...payT("pay1", "Salary", 676245, { kind: "monthly", day: 30 }, "2026-10-31"), directDeposit: true }],
    bills: [billT("bill5", "Phone", 3776, { kind: "monthly", day: 25 }, "2026-10-31")],
  });
  const read = mo("2026-10-31", 1080);
  const st = stateAt(s, read);
  prepareApp(s);
  const now = new Date(readTime(read));
  const carried = carryOf(st.transactions, st.recurringTransactions, st.plan.saving, carryStartOf(st.plan, now), monthIndexOf(now), now);
  const f = monthFigures(st.transactions, st.recurringTransactions, st.plan.saving, now, carried);
  // As HowTodayScreen passes them (useBudgetMonth: behind = R, carried, card, jar).
  const how = explainToday(f.today, { income: f.month.income, expenses: f.month.expenses, setAside: f.saving, behind: f.rollover, now, carried, owed: f.card, held: 0 })!;
  const cents = (x: number) => Math.round(x * 100);
  assert.equal(how.have.kind, "hand");
  assert.deepEqual(
    how.have.lines.map((l) => [l.key, cents(l.amount)]),
    [
      ["how.in_bank", 2329108],
      ["how.bills_before", -3776],
    ]
  );
  assert.equal(cents(how.have.total), 2325332);
});

// =========================================================================
// P6: one purchase entered another way gives the same numbers (principle 7)
// =========================================================================
// The 110,000-scenario run (seed 20261216) found 11 failing scenarios
// (partner 11, applePay 10). Each was found again with the run's own
// generator, shrunk, and saved in tests/money/found/ (P6_*_cardExcessOrder*).
// All share one root cause: a card payment above what is owed and a card
// purchase on the same day. A manual purchase is dated when it is typed
// (after the payment); an Apple Pay import or a partner's entry keeps its
// purchase time (before the payment). Under the withdrawn D15 default the
// unanswered extra was "older balance", measured against what was owed at
// the payment's moment, so the order decided C. Under D21 the unanswered
// extra is a credit, and C = purchases - refunds - payments in any order
// (README §8.5 class D).

const METHODS = ["manual", "quickAdd", "receipt", "applePay", "partner"] as const;
const withMethod = (s: Scenario, i: number, method: (typeof METHODS)[number]): Scenario => ({
  ...s,
  events: s.events.map((e, j) => (j === i ? { ...e, body: { ...(e.body as any), method } } : e)),
});

test("P6 (seed 20261216 #15280, shrunk): a card purchase and a larger card payment the same day give one C, whichever way it was entered", () => {
  // GBP. Set up Jan 5, 2028 16:09 with 1,687.69. Jan 23: card payment
  // 939.14 at 15:03; a card purchase of 43.25 made at 14:55, entered at
  // 15:06. No card set, no pay, no bills, goal 0. Read Jan 30 00:05.
  //   C = 4325 - 93914 = -89589 (the unanswered extra is a credit, D21)
  //   B = 168769 - 93914 = 74855
  //   L = 168769 - 4325 = 164444; check M: 74855 = 164444 + (-89589)
  //   A = B - max(C, 0) = 74855 (a credit is not cash)
  const s = scenario({
    currency: { code: "GBP", digits: 2 },
    start: mo("2028-01-05", 969),
    openingBalance: 168769,
    events: [
      late(mo("2028-01-23", 889), mo("2028-01-23", 903), { type: "cardPayment", amount: 93914 }),
      late(mo("2028-01-23", 895), mo("2028-01-23", 906), { type: "cardSpend", amount: 4325, name: "Groceries", category: "Food", method: "manual" }),
    ],
  });
  const read = mo("2028-01-30", 5);
  for (const method of METHODS)
    expectNumbers(withMethod(s, 1, method), read, { C: -89589, B: 74855, L: 164444, A: 74855 }, `entered by ${method}`);
});

test("P6 (seed 20261216 #8815, shrunk): the same in a 3-decimal currency, with the purchase entered by a partner", () => {
  // KWD (3 decimals). Set up Nov 1, 2027 08:30 with 131.489. Nov 24: card
  // payment 112.672 at 21:37; a card purchase of 13.032 made at 11:41 and
  // entered at 21:43. Read Nov 27 23:59.
  //   C = 13032 - 112672 = -99640; B = 131489 - 112672 = 18817
  //   L = 131489 - 13032 = 118457; check M: 18817 = 118457 + (-99640)
  //   A = 18817
  const s = scenario({
    currency: { code: "KWD", digits: 3 },
    start: mo("2027-11-01", 510),
    openingBalance: 131489,
    events: [
      ev("2027-11-24", 1297, { type: "cardPayment", amount: 112672 }),
      late(mo("2027-11-24", 701), mo("2027-11-24", 1303), { type: "cardSpend", amount: 13032, name: "Groceries", category: "Food", method: "partner" }),
    ],
  });
  const read = mo("2027-11-27", 1439);
  for (const method of METHODS)
    expectNumbers(withMethod(s, 1, method), read, { C: -99640, B: 18817, L: 118457, A: 18817 }, `entered by ${method}`);
});

test("P6 (seed 20261216 #78342, shrunk): a card purchase made just before a card 'set' but entered after it counts the same whoever entered it", () => {
  // The other root cause of the 11 (partner only). Set up Tue Dec 29, 2026
  // 07:32 with 5,737.89. Jan 5, 2027 18:17: the card's own figure is given,
  // 13.11 owed (a set above the 0 known: older card debt, lowers L). A card
  // purchase of 5.15 made at 18:12 is entered at 18:19, after the set.
  // README §3 ruling (A.1.4, D7): an entry dated before a set but entered
  // after it is cautiously not inside the set until answered. Read Jan 12 09:00.
  //   C = 1311 + 515 = 1826; B = 573789 (the card never touches B)
  //   R (December: correction 573789) = 573789
  //   L(Jan) = 573789 - older card debt 1311 - card purchase 515 = 571963
  //   Check M: 573789 = 571963 + 1826. A = B - max(C, 0) = 571963.
  // (A partner's entry keeps its 18:12 purchase time and the app puts it
  // inside the set: C 1311.)
  const s = scenario({
    start: mo("2026-12-29", 452),
    openingBalance: 573789,
    events: [
      ev("2027-01-05", 1097, { type: "cardSet", owed: 1311 }),
      late(mo("2027-01-05", 1092), mo("2027-01-05", 1099), { type: "cardSpend", amount: 515, name: "Haircut", category: "Personal Care", method: "receipt" }),
    ],
  });
  const read = mo("2027-01-12", 540);
  for (const method of METHODS)
    expectNumbers(withMethod(s, 1, method), read, { C: 1826, B: 573789, L: 571963, A: 571963 }, `entered by ${method}`);
});

// =========================================================================
// Time zones: the same hand figures in Honolulu, Auckland, New York and UTC
// =========================================================================
// Days are local calendar days (README §2.2) and scenario moments are local,
// so every figure above is the same in any zone. A few of them, again in
// four zones (the app reads the zone when it is called).

test("time zones: D19, D22, D23 and D24 figures are the same in Honolulu, Auckland, New York and UTC", () => {
  const zones = ["Pacific/Honolulu", "Pacific/Auckland", "America/New_York", "UTC"];
  try {
    for (const zone of zones) {
      process.env.TZ = zone;
      // D19 E70 case Y (see above).
      expectNumbers(e70(230000, true), K1_READ, { B: 230000, Rcv: 200000, Exp: 0, L: 205000, A: 85000 }, `${zone} D19`);
      // D22 E74, rent tick deleted (see above).
      expectNumbers(e74(), mo("2026-12-14", 721), { B: 45000, Due: 50000, L: 195000, A: -5000 }, `${zone} D22`);
      // D23 E78 (see above).
      const s = dec17(
        120000,
        [payT("pay", "Pay", 300000, { kind: "monthly", day: 25 }, "2026-12-17")],
        [
          billT("rent", "Rent", 200000, { kind: "monthly", day: 1 }, "2026-12-17"),
          billT("car", "Car loan", 50000, { kind: "monthly", day: 10 }, "2026-12-17"),
          billT("ins", "Insurance", 120000, yearly(20, 2), "2026-12-17"),
        ]
      );
      expectNumbers(s, READ, { P: "2026-12-25", H: "2027-02-25", A: 100000 }, `${zone} D23`);
      // D24 E80: 50 dragged onto Dec 12 leaves Dec 10 and Dec 11 as they were.
      const two = shown(graphOf(e80(), [], at(10, 9), { ahead: 2, amount: 50 }));
      assert.deepEqual(two.slice(0, 4).map((d) => d.amount), [100, 200, 250, 350], `${zone} D24`);
    }
  } finally {
    process.env.TZ = "America/New_York";
  }
});

// =========================================================================
// P3: app-only invariant failures of the 110,000-scenario run, one test per
// distinct root cause (each found again with the run's generator, seed
// 20261216, and shrunk; the shrunk scenarios are in tests/money/found/).
// =========================================================================

test("P3 balanceB (seed 20261216 #1052, shrunk): Update balance to X gives B = X when an autopay is due that day and unanswered", () => {
  // Set up Aug 4, 2027 13:01 with 972.43. A twice-monthly autopay of
  // 41.76 on the 29th and 31st (Nov: the 29th and the 30th, the 31st
  // clamped). Tue Nov 30 20:59: balance typed -1,254.43, no D19 answer.
  //   D22: B(tau_K) = X_K = -125443. D19 point 4: the Nov 30 autopay is
  //   still due (Due 4176), not taken from B while unanswered, so B is still
  //   -125443 at 23:59. (The app takes it again: -129619.)
  const s = scenario({
    start: mo("2027-08-04", 781),
    openingBalance: 97243,
    bills: [billT("bill3", "Phone", 4176, { kind: "twiceMonthly", days: [29, 31] }, "2027-08-04", true)],
    events: [ev("2027-11-30", 1259, { type: "updateBalance", typed: -125443 })],
  });
  expectNumbers(s, mo("2027-11-30", 1260), { B: -125443, Due: 4176 }, "after the balance");
  expectNumbers(s, mo("2027-11-30", 1439), { B: -125443 }, "end of the day");
});

// Activated by fix-residue (2026-12-17): Plan's tick of a rest row saves paidRest (useBillPayment).
test("P3 tickL (seed 20261216 #255, shrunk): ticking the rest on Plan after a partner's part payment leaves L unchanged and the bill not overpaid", () => {
  // JPY. Set up Apr 30, 2028 18:43 with 833,942. Rent 18,461 on the 6th
  // (first May 6; not "amount varies"). May 6: my partner ticks it for
  // 6,957. Plan then shows the rest, 11,504, still to pay. May 12 00:05 I
  // tick that row on Plan (togglePaid; the P3 probe withBillTicked).
  //   L(May) = R (April: correction 833942, nothing else) - the bill 18461
  //   (paid or due) = 815481, before and after my tick: ticking a bill at
  //   its amount leaves L unchanged (README §4.1, E23).
  //   Before: paid 6957, Due 11504. After, whichever reading of the two
  //   ticks applies (paying the rest: 6957 + 11504 = 18461, Due 0; or the
  //   partners' duplicate rule, the larger 11504, Due 6957), paid + Due =
  //   18461, so L stays 815481. (The app counts the rent at 11504 in all:
  //   L 822438, 6957 of the bill gone.)
  const s = scenario({
    currency: { code: "JPY", digits: 0 },
    start: mo("2028-04-30", 1123),
    openingBalance: 833942,
    bills: [billT("bill3", "Rent", 18461, { kind: "monthly", day: 6 }, "2028-04-30")],
    events: [late(mo("2028-05-06", 864), mo("2028-05-06", 870), { type: "tickBill", templateId: "bill3", occurrence: "2028-05-06", amount: 6957, method: "partner" })],
  });
  const read = mo("2028-05-12", 5);
  const st = stateAt(s, read);
  const before = appNumbersAt(st, read, { most: false });
  assert.deepEqual(pick(before, ["L", "Due"]), { L: 815481, Due: 11504 }, "before my tick");
  const ticked = withBillTicked(st, read);
  assert.ok(ticked, "Plan shows the rest of the rent to tick");
  assert.equal(ticked.amount, 11504, "the row's amount is the rest");
  const after = appNumbersAt(ticked.state, read, { most: false });
  assert.equal(after.L, 815481, "L after my tick");
});

// Activated by fix-residue (2026-12-17): spendableToday's `held`: short until P with no repeating pay.
test("P3 todayLeft (seed 20261216 #681 and #335, shrunk): with income entered ahead still to come, a shortfall is shown, never 0", () => {
  // #681, KWD. Set up May 5, 2028 10:06 with 108.113. Aug 2 16:15: balance
  // typed -281.364. Aug 2 20:14: a tax return of 343.220 entered ahead for
  // Aug 6, never confirmed (it stays expected, README §2.3). No pay, no
  // bills. Read Aug 29 18:00.
  //   B = -281364; A = B = -281364 (nothing else to hold); Short 281364.
  //   R = 108113 (May's correction); correction(Aug) = -281364 - 108113 =
  //   -389477. Round 4 decision 2 (the user's, 2026-12-24; r4-1): the tax
  //   return, dated Aug 6 and not confirmed by Aug 29, is overdue: not in
  //   Exp, so L = -389477 + 108113 = -281364 (check M: -281364 + 0 =
  //   -281364; before round 4 L counted it: 61856). min(L, A) = -281364:
  //   Today shows "short 281.364".
  const s681 = scenario({
    currency: { code: "KWD", digits: 3 },
    start: mo("2028-05-05", 606),
    openingBalance: 108113,
    events: [
      ev("2028-08-02", 975, { type: "updateBalance", typed: -281364 }),
      late(mo("2028-08-06", 990), mo("2028-08-02", 1214), { type: "income", amount: 343220, name: "Tax return", method: "quickAdd" }),
    ],
  });
  const r681 = mo("2028-08-29", 1080);
  expectNumbers(s681, r681, { B: -281364, A: -281364, L: -281364, Exp: 0 }, "#681");
  const t681 = appTodayAmount(stateAt(s681, r681), r681);
  // Round 4: with the overdue tax return out of L, L = A = -281.364: the
  // month is over by exactly the shortfall, so Today says it as the month
  // ("over by 281.364", the shortfall before payday is not deeper: README
  // §4.2, MR-10). Never 0, never hidden (it was "short 281.364" while L
  // still counted the tax return).
  assert.deepEqual({ kind: t681.kind, amount: t681.amount, short: t681.short }, { kind: "month", amount: -281364, short: true }, "#681 today");
  // #335, USD. Set up Jan 27, 2027 13:52 with 4,504.47. A bill of 3,095.67
  // on the 31st (by hand, never ticked). Feb 20: 2,358.52 "Sold bike"
  // entered ahead for Feb 22, not confirmed. Read Feb 24 09:00.
  //   B = 450447 (nothing paid). No repeating pay: P-5 (the user's decision
  //   of 2026-12-21; was D23's window to Mar 23, 2028, A -3883491): Π = Feb
  //   24 .. Mar 24: the overdue Jan 31 bill and the Feb 28 bill (the 31st in
  //   February) = 2 x 309567 = 619134. A = 450447 - 619134 = -168687.
  //   Today shows "short 1,686.87" (not 0).
  const s335 = scenario({
    start: mo("2027-01-27", 832),
    openingBalance: 450447,
    bills: [billT("bill1", "Rent", 309567, { kind: "monthly", day: 31 }, "2027-01-27")],
    events: [late(mo("2027-02-22", 731), mo("2027-02-20", 716), { type: "income", amount: 235852, name: "Sold bike", method: "quickAdd" })],
  });
  const r335 = mo("2027-02-24", 540);
  const t335 = appTodayAmount(stateAt(s335, r335), r335);
  // Round 4 decision 2: "Sold bike", dated Feb 22 and not confirmed, is
  // overdue on Feb 24: out of L, so L = 450,447 - 619,134 = -168,687 = A:
  // over by exactly the shortfall, said as the month (as #681). Never 0.
  expectNumbers(s335, r335, { L: -168687, A: -168687, Exp: 0 }, "#335");
  assert.deepEqual({ kind: t335.kind, amount: t335.amount, short: t335.short }, { kind: "month", amount: -168687, short: true }, "#335 today");
});

test("P3 addThenDelete (seed 20261216 #2042, shrunk): a card payment added and deleted leaves no trace on C", () => {
  // Set up Jan 1, 2028 10:51 with 2,144.44; nothing owed known. Jan 16:
  // a card payment of 56.81 entered ahead for Jan 21. Jan 20: a payment of
  // 22.90, deleted an hour later. Jan 21 22:12: "a credit on your card".
  // Read Jan 29 23:59. With or without the added-and-deleted payment:
  //   C = -5681 (the whole payment is above the 0 owed: a credit, D21,
  //   answered or not); B = 214444 - 5681 = 208763; L = 214444 (a transfer);
  //   A = 208763. (The app binds the answer to the deleted payment, so the
  //   56.81 becomes an older balance: C 0, L 208763.)
  const events: Event[] = [
    late(mo("2028-01-21", 1331), mo("2028-01-16", 698), { type: "cardPayment", amount: 5681 }),
    ev("2028-01-20", 754, { type: "cardPayment", amount: 2290 }),
    ev("2028-01-20", 812, { type: "delete", eventIndex: 1 }),
    ev("2028-01-21", 1332, { type: "cardExcessIs", answer: "credit" }),
  ];
  const base = { start: mo("2028-01-01", 651), openingBalance: 214444 };
  const want = { C: -5681, B: 208763, L: 214444, A: 208763 };
  const read = mo("2028-01-29", 1439);
  expectNumbers(scenario({ ...base, events }), read, want, "added and deleted");
  expectNumbers(scenario({ ...base, events: [events[0], events[3]] }), read, want, "never added");
});

test("P3 cardPayL (seed 20261216 #63, shrunk): a card payment while the card is in credit is all credit and leaves L unchanged (D21)", () => {
  // Set up Feb 15, 2028 07:00 with 446.22. Feb 22: a refund of 29.49 to
  // the card; Feb 24: a card purchase of 5.11; Feb 25 13:30: a card
  // payment of 7.03, not answered.
  //   Before: C = 511 - 2949 = -2438 (a credit, never clamped);
  //     L = 44622 + 2949 - 511 = 47060; B 44622; A 44622.
  //   After: verified debt max(-2438, 0) = 0, so all 703 is extra, a credit
  //     by default: C = -3141; B = 43919; L = 47060 (a transfer); A = 43919.
  //     Check M: 43919 = 47060 + (-3141).
  //   (The app measures the extra against purchases only, 703 - 511 = 192,
  //   and books it as an older balance: L 46868.)
  const s = scenario({
    start: mo("2028-02-15", 420),
    openingBalance: 44622,
    events: [
      late(mo("2028-02-22", 525), mo("2028-02-22", 540), { type: "refund", amount: 2949, to: "card", name: "Refund", method: "manual" }),
      late(mo("2028-02-24", 813), mo("2028-02-24", 814), { type: "cardSpend", amount: 511, name: "Groceries", category: "Food", method: "manual" }),
      ev("2028-02-25", 810, { type: "cardPayment", amount: 703 }),
    ],
  });
  expectNumbers(s, mo("2028-02-25", 809), { C: -2438, B: 44622, L: 47060, A: 44622 }, "before the payment");
  expectNumbers(s, mo("2028-02-25", 811), { C: -3141, B: 43919, L: 47060, A: 43919 }, "after the payment");
});

test("P3 checkM / checkH (seed 20261216 #6146, shrunk): deleting a move into savings made before a balance keeps both balance checks", () => {
  // KWD. Set up Fri Jul 7, 2028 10:14 with -54.460. Jul 31 22:17: 46.319
  // moved into savings. Aug 1 13:00: balance typed 647.903. Aug 2: the move
  // is deleted. No pay, no bills, goal 0. Read Aug 15 18:00.
  // A move has no bank effect (README §2.3), so deleting it changes S and R
  // only, never a correction or B (D22):
  //   July: result 0; correction(K0) = -54460 - 0 = -54460; no moves now
  //     -> R = -54460 (Behind), S = 0
  //   correction(K1) = 647903 - (-54460) = 702363; B = 647903
  //   L(Aug) = 702363 + R (-54460) = 647903
  //   Check M: 647903 + 0 = 647903 + 0 + 0 + 0 + 0 + 0
  //   A = B = 647903 (nothing to hold); check H: 647903 = 647903
  const s = scenario({
    currency: { code: "KWD", digits: 3 },
    start: mo("2028-07-07", 614),
    openingBalance: -54460,
    events: [
      ev("2028-07-31", 1337, { type: "moveToSavings", amount: 46319 }),
      ev("2028-08-01", 780, { type: "updateBalance", typed: 647903 }),
      ev("2028-08-02", 364, { type: "delete", eventIndex: 0 }),
    ],
  });
  const read = mo("2028-08-15", 1080);
  const n = numbersAt(s, read);
  assert.deepEqual(pick(n, ["B", "S", "R", "L", "C", "Due", "Exp", "A"]), { B: 647903, S: 0, R: -54460, L: 647903, C: 0, Due: 0, Exp: 0, A: 647903 });
  const gapM = n.B + n.Exp - (n.L + n.Due + n.SaveM + n.S + n.C + n.U);
  const gapH = n.B - (n.A + n.DueBeforeP + n.Ahead + n.SaveHeld + Math.max(n.C, 0) + Math.max(n.S, 0) + n.U - n.LB);
  assert.equal(gapM, 0, "check M");
  assert.ok(!Number.isFinite(gapH) || gapH === 0, `check H ${gapH}`);
});
