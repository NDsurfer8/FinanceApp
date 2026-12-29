// Regression tests for round 3, Part D1 (2026-12-21): P-4 (approved by the
// user 2026-12-21: late pay and overdue bills asked "Already in this
// balance?" at a balance; docs/money-rules/decisions-needed.md,
// round3-design.md §3, fixlog-round3D1.md). Each figure is worked by hand in
// whole minor units from docs/money-rules/README.md; each test checks the
// app and both reference calculators, in the four zones of the big runs.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsRound3D1.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import type { Event, EventBody, Moment, Numbers, Scenario } from "./money/types.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";
import { answersOf, isLateItem, LATE_ASKED_MAX } from "../src/services/correction.ts";
const model1: any = await import("./money/model.ts");
const model2: any = await import("./money/model2.ts");

afterEach(() => {
  setIncomeConfirmedFrom(null);
  setRolloverFrom(null);
});

const ZONES = ["America/New_York", "Pacific/Auckland", "Pacific/Honolulu", "UTC"];
const inZones = (run: () => void) => {
  const was = process.env.TZ;
  try {
    for (const tz of ZONES) {
      process.env.TZ = tz;
      run();
    }
  } finally {
    process.env.TZ = was;
  }
};
const mo = (day: string, minute: number): Moment => ({ day, minute });
const ev = (day: string, minute: number, body: EventBody): Event => ({ at: mo(day, minute), enteredAt: mo(day, minute), body });
type Key = keyof Numbers;
const appAt = (s: Scenario, at: Moment) => appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
const allThree = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const pick = (n: Numbers) => Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]]));
  const where = `${label} ${process.env.TZ} at ${at.day} ${at.minute}`;
  assert.deepEqual(pick(appAt(s, at)), want, `app: ${where}`);
  assert.deepEqual(pick(model1.numbersAt(s, at)), want, `model.ts: ${where}`);
  assert.deepEqual(pick(model2.numbersAt2(s, at)), want, `model2.ts: ${where}`);
};

// Opening 1,000.00 (Nov 30). Salary 1,000.00 on the 1st and 15th (by hand,
// not a direct deposit); Rent 500.00 on the 10th (by hand). Dec 1's pay is
// ticked. Dec 10's rent and Dec 15's pay are never ticked. Dec 18: balance
// typed 2,100.00. Read Dec 20, noon.
const salary = { id: "pay1", name: "Salary", amount: 100000, rhythm: { kind: "twiceMonthly" as const, days: [1, 15] as [number, number] }, directDeposit: false, from: "2026-11-01" };
const rent = { id: "bill1", name: "Rent", amount: 50000, rhythm: { kind: "monthly" as const, day: 10 }, autoPay: false, amountVaries: false, from: "2026-11-01" };
const late = (sameDay?: { templateId: string; occurrence: string; inBalance: boolean }[], extra: Event[] = []): Scenario => ({
  seed: 0, index: 0, currency: { code: "USD", digits: 2 }, goal: 0, checkDays: [], note: "regressionsRound3D1",
  start: mo("2026-11-30", 540), openingBalance: 100000, pay: [salary], bills: [rent],
  events: [
    ev("2026-12-01", 600, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-01", amount: 100000, method: "manual" }),
    ev("2026-12-18", 600, { type: "updateBalance", typed: 210000, ...(sameDay ? { sameDay } : {}) }),
    ...extra,
  ],
});
const AT = mo("2026-12-20", 720);
/** REGRESSION_STRICT=1: a test waiting for a rule fails instead of being a todo. */
const todo = (why: string) => ({ todo: process.env.REGRESSION_STRICT ? undefined : why });
const payYes = { templateId: "pay1", occurrence: "2026-12-15", inBalance: true };
const payNo = { templateId: "pay1", occurrence: "2026-12-15", inBalance: false };
const rentYes = { templateId: "bill1", occurrence: "2026-12-10", inBalance: true };
const tickLate = ev("2026-12-19", 600, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-15", amount: 100000, method: "manual" });

test("P-4: late pay asked at a balance and left unanswered is in question: L = B 2,100.00 − Due 500.00 = 1,600.00 (before P-4 the Dec 15 pay was still expected on top of the balance: L 2,600.00)", () =>
  inZones(() => allThree(late(), AT, { B: 210000, L: 160000, A: 160000, Rcv: 100000, Exp: 0, Due: 50000 }, "unanswered")));

test("P-4: late pay answered Yes is received on its day, inside the balance: B stays 2,100.00, Rcv 2,000.00, L 1,600.00", () =>
  inZones(() => allThree(late([payYes]), AT, { B: 210000, L: 160000, A: 160000, Rcv: 200000, Exp: 0, Due: 50000 }, "Yes")));

// Round 4 (the user's answer of 2026-12-24; r4-9, r4-10): pay answered No
// is overdue once its day has passed unticked: not still to come, not in L
// (before round 4: Exp 1,000.00, L 2,600.00; with the bill Yes, L 3,100.00).
test("P-4: late pay answered No is overdue (round 4): Exp 0, L = 2,100.00 − 500.00 = 1,600.00, A 1,600.00 (no pay counted before it comes)", () =>
  inZones(() => allThree(late([payNo]), AT, { B: 210000, L: 160000, A: 160000, Rcv: 100000, Exp: 0, Due: 50000 }, "No")));

test("P-4: an overdue bill answered Yes is paid inside the balance and leaves Due: L = 2,100.00 with the pay answered No (overdue, round 4)", () =>
  inZones(() => allThree(late([payNo, rentYes]), AT, { B: 210000, L: 210000, A: 210000, Due: 0 }, "bill Yes")));

test("P-4 with D19 point 5: late pay in question, then ticked, is the money already in the balance (pay, cautious): B stays 2,100.00, Rcv 2,000.00", () =>
  inZones(() => allThree(late(undefined, [tickLate]), AT, { B: 210000, L: 160000, Rcv: 200000, Exp: 0 }, "in question, ticked")));

test("P-4 with D19 point 5: late pay answered No, then ticked, is new money: B = 2,100.00 + 1,000.00 = 3,100.00, L 2,600.00", () =>
  inZones(() => allThree(late([payNo], [tickLate]), AT, { B: 310000, L: 260000, Rcv: 200000, Exp: 0 }, "No, ticked")));

test("P-4: answersOf keeps late pay as asked (lateAsked) with its answer, a late bill's Yes only, and the Yes ticks dated on the due day", () => {
  const now = new Date(2026, 11, 18, 10).getTime();
  const pay15 = { id: "projected-pay1-2026-12-15", recurringTransactionId: "pay1", type: "income", amount: 1000, date: new Date(2026, 11, 15, 12).getTime(), description: "Salary" };
  const pay1 = { ...pay15, id: "projected-pay1-2026-12-01", date: new Date(2026, 11, 1, 12).getTime() };
  const rent10 = { id: "projected-bill1-2026-12-10", recurringTransactionId: "bill1", type: "expense", amount: 500, date: new Date(2026, 11, 10, 12).getTime(), description: "Rent" };
  assert.ok([pay15, pay1, rent10].every((x) => isLateItem({ ...x, isOccurrence: true }) || isLateItem(x)));
  const answers: Record<string, boolean | undefined> = { [pay15.id]: undefined, [pay1.id]: false, [rent10.id]: true };
  const asked: any = answersOf([pay15, pay1, rent10], (item: any) => answers[item.id], "me", now);
  assert.deepEqual(asked.sameDayIn, { "tick-pay1-2026-12-01": false, "tick-bill1-2026-12-10": true });
  assert.deepEqual(asked.lateAsked.split(";").sort(), ["tick-pay1-2026-12-01", "tick-pay1-2026-12-15"]);
  assert.equal(asked.payments.length, 1);
  assert.equal(asked.payments[0].sameDayTick, true);
  assert.equal(new Date(asked.payments[0].date).getDate(), 10);
  assert.ok(LATE_ASKED_MAX * 26 <= 500, "lateAsked fits the database's 500-character plain field");
});

// ------------------------------------------------ P-13 "Change answer" (Part C's list, Part D1 events)
// Opening 1,000.00 (Nov 30); Dec 1 pay ticked; Rent 500.00 due Dec 10 unpaid.
// Dec 15 10:00: balance typed 2,100.00 with the Dec 15 pay answered "No"
// (wrongly: it was in). 10:30: "Already in this balance: No · Change" → Yes.
const changed = (withChange: boolean): Scenario => ({
  ...late(),
  events: [
    ev("2026-12-01", 600, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-01", amount: 100000, method: "manual" }),
    ev("2026-12-15", 600, { type: "updateBalance", typed: 210000, sameDay: [{ templateId: "pay1", occurrence: "2026-12-15", inBalance: false }] }),
    ...(withChange ? [ev("2026-12-15", 630, { type: "changeSameDay", eventIndex: 1, templateId: "pay1", occurrence: "2026-12-15", answer: true })] : []),
  ],
});

test("P-13 Change answer: the Dec 15 pay answered No (still to come: Exp 1,000.00, L = 2,100.00 + 1,000.00 − 500.00 = 2,600.00), then changed to Yes: received inside the balance, Exp 0, L 1,600.00; B stays 2,100.00 throughout", () =>
  inZones(() => {
    allThree(changed(false), mo("2026-12-15", 720), { B: 210000, L: 260000, Rcv: 100000, Exp: 100000 }, "No");
    allThree(changed(true), mo("2026-12-15", 620), { B: 210000, L: 260000, Rcv: 100000, Exp: 100000 }, "before the change");
    allThree(changed(true), mo("2026-12-15", 720), { B: 210000, L: 160000, Rcv: 200000, Exp: 0 }, "after the change");
  }));

test("P-4 friction: late pay left unanswered at a balance is not asked again each time the app opens (only today's items are, D19 point 4); it is listed again at the next balance", async () => {
  const { openSameDayQuestionsOf, overdueOf } = await import("../src/services/correction.ts");
  process.env.TZ = "America/New_York";
  const snap: any = buildAppState({ ...late(), checkDays: [AT] }, AT);
  const now = new Date(2026, 11, 20, 12);
  const open = openSameDayQuestionsOf(snap.transactions, snap.recurringTransactions ?? snap.recurring ?? [], now, now.getTime());
  assert.equal(open.filter((q: any) => q.id === "tick-pay1-2026-12-15").length, 0);
  const listed = overdueOf(snap.transactions, snap.recurringTransactions ?? snap.recurring ?? [], now);
  assert.ok(listed.some((item: any) => item.recurringTransactionId === "pay1" && new Date(item.date).getDate() === 15 && item.inQuestion === true));
});

// Found by D1's sample (seed 20261216 #163, New York; README gap, not a D1
// regression: the models mark it "AMBIGUITY" in restMovements). Daycare
// 109.09 due Feb 1 (2027), asked late at the Feb 2 balance and answered Yes;
// Feb 5 the partner ticks it at 68.38 (D19 point 5: the same money, its
// amount replaces the scheduled one); Feb 11 the rest, 40.71, is typed with
// the item's name, dated Feb 11. The models read the rest as new money after
// the balance (B − 40.71); the app reads a typed payment dated after the
// balance that holds the item as moved on its due day (Part A's P-2 reading,
// triage-2 R2), inside the balance (B unchanged). The user decided (2026-12-21): the same money;
// both models now read it so (model-changes r3-21, r3-22).
test("D3 (the user's decision of 2026-12-21; D1 sample #163): the rest of a bill answered 'Yes, already in this balance', paid after that balance with a lower partner tick in between, is the same money: B does not move (app and both models)", async () => {
  const { generate } = await import("./money/gen.ts");
  const full = generate(20261216, 163);
  const upTo = full.events.findIndex((e: any) => e.body.type === "payRest" && e.body.templateId === "bill6" && e.body.occurrence === "2027-02-01");
  assert.ok(upTo > 0);
  const s: Scenario = { ...full, events: full.events.slice(0, upTo + 1), checkDays: [] };
  process.env.TZ = "America/New_York";
  const before = mo("2027-02-11", 1095), after = mo("2027-02-11", 1097);
  const d = (f: (s: Scenario, m: Moment) => Numbers) => f(s, after).B - f(s, before).B;
  assert.equal(d((x, m) => model1.numbersAt(x, m)), 0);
  assert.equal(d((x, m) => model2.numbersAt2(x, m)), 0);
  assert.equal(d((x, m) => appAt(x, m)), 0, "app");
});
