// The two legacy budgets whose figures before the D20 update differed from
// both reference models after the MR-84 fix (sample seed 20261216, #1620 and
// #1685), and the user's decision of 2026-12-21 for balances the released
// app (App Store 1.1.1) saved:
//
//   "Preserve the original reconciled bank balance and all verified
//    historical financial facts. Apply the updated financial rules to
//    derived calculations, including available spending, bill
//    reservations, payday protection and daily allowances. Do not preserve
//    incorrect legacy calculations simply for backward compatibility."
//
// Worked out in docs/money-rules/legacy-balance-cases.md (inputs, the App
// Store code's result, the app's, both models', and a hand calculation).
// Both scenarios are shrunk from the sample (seed 20261216, New York) and
// give the same figures in Honolulu. Amounts are minor units.
//
// All tests are active since Part D2 (2026-12-21): §10.2 M3 (a) keeps the
// released app's "on top" reading for money out only (and for money in
// whose own date is a later day than the balance's), and the adapter stores
// ticks made before the update as App Store 1.1.1 dated them. The three that
// were todos fail on the code before D2 and pass after it.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsLegacyBalance.test.mts
process.env.TZ = "Pacific/Honolulu";

import { test } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import { localDate } from "./money/days.ts";
import { numbersAt } from "./money/model.ts";
import { numbersAt2 } from "./money/model2.ts";
import type { Moment, Scenario } from "./money/types.ts";


/** Seed 20261216 #1620, shrunk (KWD, 3 digits). */
const CASE_1620: Scenario = {
  seed: 20261216,
  index: 1620,
  currency: { code: "KWD", digits: 3 },
  start: { day: "2028-11-14", minute: 1058 },
  openingBalance: 1216674,
  goal: 0,
  pay: [{ id: "pay1", name: "Wages", amount: 619656, rhythm: { kind: "biweekly", start: "2028-11-02" }, directDeposit: false, from: "2028-11-01" }],
  bills: [],
  events: [
    // Setup's answer: the Nov 2 pay, before the first day of use (history, inside the opening balance).
    { at: { day: "2028-11-02", minute: 540 }, enteredAt: { day: "2028-11-14", minute: 1058 }, body: { type: "tickPay", templateId: "pay1", occurrence: "2028-11-02", amount: 619656, method: "manual" } },
    // Update balance, saved by the released app (before the update of Dec 18).
    { at: { day: "2028-12-01", minute: 1240 }, enteredAt: { day: "2028-12-01", minute: 1240 }, body: { type: "updateBalance", typed: 400818 } },
    // The Nov 30 pay ticked on Dec 2, 07:12, after that balance; nobody said whether the balance held it.
    { at: { day: "2028-12-02", minute: 347 }, enteredAt: { day: "2028-12-02", minute: 432 }, body: { type: "tickPay", templateId: "pay1", occurrence: "2028-11-30", amount: 619656, method: "manual" } },
  ],
  checkDays: [{ day: "2028-12-09", minute: 1439 }],
  note: "budget=feasible; style=normal; end=2028-12-31; card=no; olderDebt=0; setupAutoItems=in-opening-balance; legacy; rolloverFrom=2028-12",
  rolloverFrom: "2028-12",
  migratedAt: { day: "2028-12-18", minute: 754 },
} as unknown as Scenario;

/** Seed 20261216 #1685, shrunk (USD). */
const CASE_1685: Scenario = {
  seed: 20261216,
  index: 1685,
  currency: { code: "USD", digits: 2 },
  start: { day: "2028-02-25", minute: 871 },
  openingBalance: 2168604,
  goal: 0,
  pay: [{ id: "pay1", name: "Paycheck", amount: 172396, rhythm: { kind: "twiceMonthly", days: [30, 31] }, directDeposit: false, from: "2028-02-25" }],
  bills: [],
  events: [
    // Update balance, saved by the released app (before the update of Apr 1).
    { at: { day: "2028-03-01", minute: 1271 }, enteredAt: { day: "2028-03-01", minute: 1271 }, body: { type: "updateBalance", typed: 2253845 } },
    // The partner types the Feb 29 pay, 1 cent above the plan, dated Mar 4 (synced Mar 6). D10 links it to Feb 29.
    { at: { day: "2028-03-04", minute: 1032 }, enteredAt: { day: "2028-03-06", minute: 679 }, body: { type: "tickPay", templateId: "pay1", occurrence: "2028-02-29", amount: 172397, method: "partner" } },
  ],
  checkDays: [{ day: "2028-03-09", minute: 5 }],
  note: "budget=feasible; style=rich; end=2028-03-31; card=no; olderDebt=0; setupAutoItems=in-opening-balance; legacy; rolloverFrom=2028-04",
  rolloverFrom: "2028-04",
  migratedAt: { day: "2028-04-01", minute: 0 },
} as unknown as Scenario;

/** #1685 with the partner's entry dated Mar 1, 10:00, before the 21:11 balance (entered Mar 6): an income the balance may hold. */
const CASE_1685_BEFORE: Scenario = {
  ...CASE_1685,
  events: [CASE_1685.events[0], { ...CASE_1685.events[1], at: { day: "2028-03-01", minute: 600 } }],
} as Scenario;

const BEFORE_1620: Moment = { day: "2028-12-09", minute: 1439 };
const AFTER_1620: Moment = { day: "2028-12-20", minute: 600 };
const BEFORE_1685: Moment = { day: "2028-03-09", minute: 5 };
const AFTER_1685: Moment = { day: "2028-04-08", minute: 540 };

const FIELDS = ["B", "L", "S", "A"] as const;
const pick = (n: any) => Object.fromEntries(FIELDS.map((k) => [k, n[k]]));

/**
 * The app's numbers with the budget stored as App Store 1.1.1 stored it: a
 * tick made before the update for an occurrence of another month is dated
 * its due day (useBillPayment.ts at 86b2dd4: `date: sameMonth ? today :
 * bill.date`). The test adapter stores every tick as version 2 does (the day
 * it was confirmed), so this re-dates those ticks first.
 */
const appAsStored = (s: Scenario, at: Moment) => {
  const st: any = buildAppState({ ...s, checkDays: [at] } as Scenario, at);
  const update = s.migratedAt ? localDate(s.migratedAt).getTime() : Infinity;
  st.transactions = st.transactions.map((tx: any) => {
    const due = Number(tx.scheduledFor);
    const made = Number(tx.createdAt);
    if (!(due > 0) || !tx.recurringTransactionId || !(made < update)) return tx;
    const d = new Date(due);
    const c = new Date(made);
    if (d.getFullYear() === c.getFullYear() && d.getMonth() === c.getMonth()) return tx;
    const { localDate: _day, ...rest } = tx;
    return { ...rest, date: due };
  });
  return pick(appNumbersAt(st, at, { most: false }));
};
const model1 = (s: Scenario, at: Moment) => pick(numbersAt(s, at));
const model2 = (s: Scenario, at: Moment) => pick(numbersAt2(s, at));

// ---------------------------------------------------------------- #1620

test("Legacy balance #1620: with the budget stored as App Store 1.1.1 stored it, the app and both models agree before and after the update, and the update moves no figure (KWD; the Nov 30 pay ticked on Dec 2 after a released-app balance of 400.818)", () => {
  const before = appAsStored(CASE_1620, BEFORE_1620);
  const after = appAsStored(CASE_1620, AFTER_1620);
  assert.deepEqual(before, model1(CASE_1620, BEFORE_1620), "app vs model 1 before the update");
  assert.deepEqual(before, model2(CASE_1620, BEFORE_1620), "app vs model 2 before the update");
  assert.deepEqual(after, model1(CASE_1620, AFTER_1620), "app vs model 1 after the update");
  assert.deepEqual(after, model2(CASE_1620, AFTER_1620), "app vs model 2 after the update");
  // No pay arrives between the two moments, so the update itself moves
  // nothing. Round 4 decision 2 (the user's, 2026-12-24; r4-1): the Dec 14
  // pay, due between them and not ticked, is overdue by Dec 20, so it has
  // left L by then (exactly its 619.656), and nothing else differs.
  assert.deepEqual(after, { ...before, L: before.L - 619656 }, "the update moves nothing; only the overdue Dec 14 pay leaves L");
});

test("Legacy balance #1620 under the user's decision of 2026-12-21: the reconciled balance 400.818 stands, the unanswered Nov 30 pay is read as already in it (D7's cautious default), not counted on top as the released app assumed (hand calculation: B 400,818, L -196,200, S 1,836,330, A -1,435,512 before and after the update)", () => {
  // Round 4 decision 2 (the user's, 2026-12-24; r4-1): on Dec 20 the Dec 14
  // pay (619.656, not ticked) is overdue and out of L: L = -196,200 -
  // 619,656 = -815,856; B, S and A as on Dec 9 (A never counted late pay, D1).
  const hand = { B: 400818, L: -196200, S: 1836330, A: -1435512 };
  const handAfter = { ...hand, L: -815856 };
  for (const [at, want] of [[BEFORE_1620, hand], [AFTER_1620, handAfter]] as const) {
    assert.deepEqual(appAsStored(CASE_1620, at), want, `app at ${at.day}`);
    assert.deepEqual(model1(CASE_1620, at), want, `model 1 at ${at.day}`);
    assert.deepEqual(model2(CASE_1620, at), want, `model 2 at ${at.day}`);
  }
});

test("Legacy balance #1620, harness: a tick made before the update for another month's occurrence is stored dated its due day, as App Store 1.1.1 stored it (the adapter dates it the day it was confirmed, as version 2 does, and so made #1620 differ from both models)", () => {
  const st: any = buildAppState({ ...CASE_1620, checkDays: [BEFORE_1620] } as Scenario, BEFORE_1620);
  const tick = st.transactions.find((tx: any) => tx.occurrenceKey === "2028-11-30" && tx.recurringTransactionId === "pay1");
  assert.ok(tick, "the Nov 30 tick is stored");
  assert.equal(Number(tick.date), Number(tick.scheduledFor), "dated its due day, Nov 30");
});

// ---------------------------------------------------------------- #1685

test("Legacy balance #1685: the partner's entry dated Mar 4, after the released app's Mar 1 balance, is new money in March: before the update B 24,262.42, L 6,024.30, S 21,686.04, A 2,576.38 (hand calculation; the App Store code shows the same L and savings)", () => {
  assert.deepEqual(appAsStored(CASE_1685, BEFORE_1685), { B: 2426242, L: 602430, S: 2168604, A: 257638 });
});

test("Legacy balance #1685: after the update March is a legacy month and the app and both models agree with the hand calculation: B 24,262.42, L 3,447.92, S 24,262.42, A 0", () => {
  const hand = { B: 2426242, L: 344792, S: 2426242, A: 0 };
  assert.deepEqual(appAsStored(CASE_1685, AFTER_1685), hand, "app");
  assert.deepEqual(model1(CASE_1685, AFTER_1685), hand, "model 1");
  assert.deepEqual(model2(CASE_1685, AFTER_1685), hand, "model 2");
});

test("Legacy balance #1685: before the update both models count the partner's Mar 4 entry in March (P-2 as approved 2026-12-21: the entry's own date is its actual date), not on the Feb 29 due day", () => {
  const hand = { B: 2426242, L: 602430, S: 2168604, A: 257638 };
  assert.deepEqual(model1(CASE_1685, BEFORE_1685), hand, "model 1");
  assert.deepEqual(model2(CASE_1685, BEFORE_1685), hand, "model 2");
});

test("Legacy balance #1685, entry dated before the balance: under the user's decision the unanswered pay is read as already in the Mar 1 balance (D7's cautious default), it counts in March (its own date, P-2), and the legacy savings figure V follows that reading (hand calculation: before the update B 22,538.45, L 4,300.33, S 21,686.04, A 852.41; after it B 22,538.45, L 3,447.92, S 22,538.45, A 0)", () => {
  const before = { B: 2253845, L: 430033, S: 2168604, A: 85241 };
  const after = { B: 2253845, L: 344792, S: 2253845, A: 0 };
  for (const [at, hand] of [[BEFORE_1685, before], [AFTER_1685, after]] as const) {
    assert.deepEqual(appAsStored(CASE_1685_BEFORE, at), hand, `app at ${at.day}`);
    assert.deepEqual(model1(CASE_1685_BEFORE, at), hand, `model 1 at ${at.day}`);
    assert.deepEqual(model2(CASE_1685_BEFORE, at), hand, `model 2 at ${at.day}`);
  }
});
