// Regression tests for round 3, Part D3 (2026-12-21): the user's decisions
// on the rest of a bill after a Yes, Q-B for pay ticked early, the update-day
// "ask once", and the fixes MR-85 to MR-87 (docs/money-rules/decisions-needed.md,
// fixlog-round3D3.md). Each figure is worked by hand in
// whole minor units from docs/money-rules/README.md. Every test checks the
// app and both reference calculators, in the four zones of the big runs.
// Each test that pins a change failed on the code before Part D3.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsRound3D3.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import type { Event, EventBody, Moment, Numbers, Scenario } from "./money/types.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";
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
const ev = (day: string, minute: number, body: EventBody, entered?: Moment): Event => ({
  at: mo(day, minute),
  enteredAt: entered ?? mo(day, minute),
  body,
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
  note: "regressionsRound3D3",
  ...s,
});
type Key = keyof Numbers;
const appAt = (s: Scenario, at: Moment) => appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
/** The app, model.ts and model2.ts all give `want` at `at`. */
const allThree = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const pick = (n: Numbers) => Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]]));
  const where = `${label} ${process.env.TZ} at ${at.day} ${at.minute}`;
  assert.deepEqual(pick(appAt(s, at)), want, `app: ${where}`);
  assert.deepEqual(pick(model1.numbersAt(s, at)), want, `model.ts: ${where}`);
  assert.deepEqual(pick(model2.numbersAt2(s, at)), want, `model2.ts: ${where}`);
};

const pay = (amount: number, days: [number, number] = [1, 15]) => ({ id: "pay1", name: "Salary", amount, rhythm: { kind: "twiceMonthly" as const, days }, directDeposit: false, from: "2026-11-01" });
const rent = (amount: number, autoPay = false) => ({ id: "bill1", name: "Rent", amount, rhythm: { kind: "monthly" as const, day: 1 }, autoPay, amountVaries: false, from: "2026-11-01" });

// ------------------------------------------ Q-B for pay ticked early (D3)
// The user's decision of 2026-12-21: the time it was marked decides. Hand
// figures (minor units, USD): Setup Dec 1 with 1,000.00. Salary 2,000.00 on
// the 1st and 15th; the Dec 1 pay ticked on its day (B 3,000.00). Balance
// typed Dec 12 21:00: 1,200.00. Dec 13 09:00 the Dec 15 pay is ticked with
// the circle, early. Was it already in the 1,200.00?
//   unanswered: inside (cautious): B = 1,200.00;
//   Yes:        inside:            B = 1,200.00;
//   No:         after the balance: B = 1,200.00 + 2,000.00 = 3,200.00.
const earlyBase = () => [
  ev("2026-12-01", 600, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-01", amount: 200000, method: "manual" }),
  ev("2026-12-12", 1260, { type: "updateBalance", typed: 120000 }),
  ev("2026-12-13", 540, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-15", amount: 200000, method: "manual" }),
];
const earlyAt = mo("2026-12-13", 720);

test("D3, Q-B for pay ticked early: a pay ticked with the circle before its day, after a balance of its month, is inside that balance until answered (B 1,200.00, not 3,200.00)", () =>
  inZones(() => {
    const s = scenario({ start: mo("2026-12-01", 540), openingBalance: 100000, pay: [pay(200000)], events: earlyBase() });
    allThree(s, earlyAt, { B: 120000 }, "unanswered");
  }));

test("D3, Q-B for pay ticked early: answered Yes it stays inside (B 1,200.00); answered No it came after the balance (B 3,200.00)", () =>
  inZones(() => {
    const yes = scenario({ start: mo("2026-12-01", 540), openingBalance: 100000, pay: [pay(200000)],
      events: [...earlyBase(), ev("2026-12-13", 541, { type: "wasInBalance", eventIndex: 2, answer: true })] });
    allThree(yes, earlyAt, { B: 120000 }, "Yes");
    const no = scenario({ start: mo("2026-12-01", 540), openingBalance: 100000, pay: [pay(200000)],
      events: [...earlyBase(), ev("2026-12-13", 541, { type: "wasInBalance", eventIndex: 2, answer: false })] });
    allThree(no, earlyAt, { B: 320000 }, "No");
  }));

test("D3, Q-B for pay ticked early: the app asks D7's question about the newest balance of its month given before the tick, on the day it was marked or the day before (not an older one, and not for a pay ticked on or after its day)", async () => {
  const { balanceQuestionOf } = await import("../src/services/balanceMoment.ts");
  const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
  const balance = { id: "b1", isAdjustment: true, type: "income", amount: 0, date: at(12, 21), createdAt: at(12, 21) };
  const older = { id: "b0", isAdjustment: true, type: "income", amount: 0, date: at(5, 9), createdAt: at(5, 9) };
  const tick = { id: "t1", type: "income", amount: 2000, paidByCheck: true, recurringTransactionId: "pay1", paidFor: "2026-12-15", scheduledFor: at(15, 12), date: at(13, 12), createdAt: at(13, 9) };
  assert.equal(balanceQuestionOf(tick, [older, balance])?.id, "b1");
  assert.equal(balanceQuestionOf({ ...tick, inBalance: true }, [older, balance]), null, "answered: not asked again");
  assert.equal(balanceQuestionOf({ ...tick, scheduledFor: at(13, 12) }, [older, balance]), null, "on its day: not early");
  // Made before the Dec 12 balance: the newest before it is Dec 5's, too old to hold pay that came early (more than a day before it was marked).
  assert.equal(balanceQuestionOf({ ...tick, createdAt: at(12, 20) }, [older, balance]), null, "an older balance is not asked about");
  const lastNight = { id: "b2", isAdjustment: true, type: "income", amount: 0, date: at(12, 8), createdAt: at(12, 8) };
  assert.equal(balanceQuestionOf({ ...tick, createdAt: at(12, 20) }, [older, lastNight])?.id, "b2", "a balance given the day before: asked");
});

// ------------------------------------- the update-day "ask once" (D3)
// The user's decision of 2026-12-21: after the update, ask once about money
// in marked after the released app's newest balance, for a day on or before
// it (at most 3). Unanswered: inside (D2's reading); Yes: inside; No: on top
// of that balance. The six budgets D2's measurement found dropping at the
// update (seed 20261216, Honolulu). #50 by hand (USD): the released app's
// balance of 474.00 (Dec 11), the Dec 10 pay of 1,091.89 ticked after it:
// unanswered and Yes L = −758.96; No L = −758.96 + 1,091.89 = 332.93.
// Round 3 D3c (MR-90, the user's decision of 2026-12-22): the Bonus 145.22
// the released app saved Dec 1 for Dec 5 is received on its date, inside the
// Dec 11 balance, and no longer also expected: unanswered and Yes L =
// −758.96 − 145.22 = −904.18; No L = −904.18 + 1,091.89 = 187.71
// (test-changes D3c-2).
const updateCase = async (index: number) => {
  const { generate } = await import("./money/gen.ts");
  const { updateQuestionsOf } = await import("../src/services/updateQuestions.ts");
  const full: Scenario = generate(20261216, index);
  const mig = full.migratedAt!;
  // The scenario without the generator's own update-day answers, so each case sets them.
  const base = (full.events as Event[]).filter((e) => !(e.body.type === "wasInBalance" && e.enteredAt.day === mig.day && e.enteredAt.minute > mig.minute && e.enteredAt.minute <= mig.minute + 3));
  const s0: Scenario = { ...full, events: base, checkDays: [] };
  const after = mo(mig.day, mig.minute + 5);
  const st = buildAppState({ ...s0, checkDays: [after] }, after);
  const asked = updateQuestionsOf(st.transactions, st.plan as any);
  // The event each asked entry came from (the adapter's ids: "e<event>-<n>").
  const events = asked.map((q: any) => Number(/^e(\d+)/.exec(String(q.entry.id))![1]));
  const total = asked.reduce((sum: number, q: any) => sum + Math.round(Number(q.entry.amount) * 10 ** full.currency.digits), 0);
  const answered = (answer: boolean): Scenario => ({
    ...s0,
    events: [...base, ...events.map((eventIndex, k) => ev(mig.day, mig.minute + 1 + k, { type: "wasInBalance", eventIndex, answer }))],
  });
  return { s0, after, asked, events, total, answered };
};

// The answer's effect on B, in the app and in each model: Yes = unanswered
// (inside); No = unanswered + the items asked (on top). Where the app and the
// models agree on the update-day figures (#50, #649, #112, #2762), all three
// are also compared field by field each way. #1593 and #1995 differ already
// unanswered, before D3 as after it, in their legacy savings split (S, R:
// open finding MR-89); only B's answer effect is pinned for them.
const AGREE = new Set([50, 649, 112, 2762]);
for (const index of [50, 649, 1593, 1995, 112, 2762]) {
  test(`D3, the update-day question (#${index}, Honolulu): the app lists the money in marked after the released app's newest balance; unanswered and Yes leave B as D2 reads it (inside); No counts it on top (B + the items); app and both models${AGREE.has(index) ? " agree field by field each way" : ": the same effect on B"}`, async () => {
    const was = process.env.TZ;
    process.env.TZ = "Pacific/Honolulu";
    try {
      const c = await updateCase(index);
      assert.ok(c.asked.length >= 1 && c.asked.length <= 3, `asked ${c.asked.length}`);
      const yes = c.answered(true), no = c.answered(false);
      for (const [name, at] of [["app", (x: Scenario) => appAt(x, c.after)], ["model.ts", (x: Scenario) => model1.numbersAt(x, c.after)], ["model2.ts", (x: Scenario) => model2.numbersAt2(x, c.after)]] as const) {
        const b0 = (at as any)(c.s0).B;
        assert.equal((at as any)(yes).B, b0, `${name}: Yes keeps B`);
        assert.equal((at as any)(no).B, b0 + c.total, `${name}: No adds the items to B`);
      }
      if (AGREE.has(index)) {
        const pick = (n: Numbers) => ({ B: n.B, L: n.L, A: n.A, S: n.S });
        for (const x of [c.s0, yes, no]) allThree(x, c.after, pick(model1.numbersAt(x, c.after)), "each way");
      }
      if (index === 50) {
        assert.equal(model1.numbersAt(c.s0, c.after).L, -90418, "#50 unanswered L −904.18");
        assert.equal(model1.numbersAt(no, c.after).L, 18771, "#50 No: L 187.71");
      }
    } finally {
      process.env.TZ = was;
    }
  });
}

test("D3, the update-day question lists nothing before the update (rules version below 3 or no rolloverFrom), at most 3 items, and nothing already answered", async () => {
  const { updateQuestionsOf, withUpdateAnswer, updateAnswersOf } = await import("../src/services/updateQuestions.ts");
  const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
  const balance = { id: "b1", isAdjustment: true, type: "income", amount: 0, adjustmentTo: 474, date: at(11, 9), createdAt: at(11, 9) };
  const pays = [1, 2, 3, 4].map((k) => ({ id: `p${k}`, type: "income", amount: 100 * k, description: `Pay ${k}`, date: at(10, 12), createdAt: at(11, 10 + k) }));
  const plan = { rulesVersion: 3, rolloverFrom: at(20, 9) };
  assert.equal(updateQuestionsOf([balance, ...pays], { ...plan, rulesVersion: 2 }).length, 0, "before version 3");
  assert.equal(updateQuestionsOf([balance, ...pays], { rulesVersion: 3, rolloverFrom: null } as any).length, 0, "no rolloverFrom");
  const asked = updateQuestionsOf([balance, ...pays], plan);
  assert.deepEqual(asked.map((q: any) => q.entry.id), ["p4", "p3", "p2"], "newest first, at most 3");
  const answered = withUpdateAnswer(pays[3], false, 1);
  assert.deepEqual(updateQuestionsOf([balance, answered, ...pays.slice(0, 3)], plan).map((q: any) => q.entry.id), ["p3", "p2", "p1"]);
  assert.deepEqual(updateAnswersOf([answered]).map((tx: any) => tx.id), ["p4"]);
  // A pay dated after the balance's day was clearly after it: not asked.
  assert.equal(updateQuestionsOf([balance, { ...pays[0], date: at(12, 12) }], plan).length, 0);
});
