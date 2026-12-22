// Round 3, Part B: P-5 (irregular income) as the user decided it on
// 2026-12-21 (docs/money-rules/decisions-needed.md, round3-design.md §7).
//
// With no repeating pay waiting at all, the 13-month window of D23 is
// replaced by a planning period Π = today .. max(expected income day,
// today ⊕ 1 month), never past the D23 cap. A is the lowest cash(t) in Π
// (a real shortfall there is shown, never clamped); the bills of the two
// months after Π are the projected gap G (Plan only, never taken off A).
// The expected day is a date only: never an amount, never received, and it
// can only lengthen the period. Budgets with repeating pay keep D23.
//
// Every figure below was worked by hand first (minor units), then checked
// against the app (toApp.ts), model.ts and model2.ts, which must all agree.

import { test } from "node:test";
import assert from "node:assert/strict";
import { numbersAt } from "./money/model.ts";
import { numbersAt2 } from "./money/model2.ts";
import { appNumbersAt, appTodayAmount, buildAppState } from "./money/toApp.ts";
import type { Event, Moment, Numbers, Scenario } from "./money/types.ts";
import { planningPeriodEnd } from "../src/services/monthSummary.ts";
import { cleanPlan, expectedIncomeOnOf } from "../src/services/savingsPlan.ts";
import { createPlanStore } from "../src/services/savingsPlanStore.ts";
import type { BudgetPlan } from "../src/services/savingsPlan.ts";

process.env.TZ = "America/New_York";

const bill = (id: string, name: string, amount: number, day: number) => ({
  id,
  name,
  amount,
  rhythm: { kind: "monthly" as const, day },
  autoPay: false,
  amountVaries: false,
  from: "2026-12-17",
});
/** E79's data: Dec 17, 2026; B 2,000.00; rent 1,500.00 on the 1st; phone 50.00 on the 20th; no pay; goal 0. */
const e79 = (events: Event[] = [], pay: any[] = []): Scenario => ({
  seed: 0,
  index: 0,
  currency: { code: "USD", digits: 2 },
  start: { day: "2026-12-17", minute: 480 },
  openingBalance: 200000,
  goal: 0,
  pay,
  bills: [bill("rent", "Rent", 150000, 1), bill("phone", "Phone", 5000, 20)],
  events,
  checkDays: [],
});
const READ: Moment = { day: "2026-12-17", minute: 1200 };
const expecting = (on: string | null, at: Moment = { day: "2026-12-17", minute: 600 }): Event => ({ at, enteredAt: at, body: { type: "expectedIncome", on } });
const KEYS: (keyof Numbers)[] = ["B", "Rcv", "Exp", "L", "P", "H", "A", "Short", "DueBeforeP", "Ahead", "runOut", "G"];
const pick = (n: Numbers) => Object.fromEntries(KEYS.map((k) => [k, n[k]]));
/** The app and both models give exactly `want` (and agree on every key). */
const allThree = (s: Scenario, at: Moment, want: Partial<Record<keyof Numbers, unknown>>, label: string) => {
  const app = pick(appNumbersAt(buildAppState(s, at), at));
  const m1 = pick(numbersAt(s, at));
  const m2 = pick(numbersAt2(s, at));
  for (const [name, got] of [["app", app], ["model.ts", m1], ["model2.ts", m2]] as const) {
    assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, (got as any)[k]])), want, `${label}: ${name}`);
  }
  assert.deepEqual(app, m1, `${label}: app = model.ts`);
  assert.deepEqual(m1, m2, `${label}: model.ts = model2.ts`);
};

test("P-5 (E79, no expected day): Π = Dec 17 .. Jan 17; A 450.00; the Jan 1 rent is a deadline of the spread; G 2,650.00 to Mar 17", () => {
  // cash(t): Dec 17 200000; Dec 20 195000; Jan 1 45000 (lowest in Π) = A.
  // DueBeforeP (before Jan 17) = 5000 + 150000; Ahead 0; nothing runs out in Π.
  // (Jan 17, Mar 17]: Jan 20 40000; Feb 1 -110000; Feb 20 -115000; Mar 1 -265000 → G = 265000 - 0.
  allThree(e79(), READ, { B: 200000, L: 195000, P: "2027-01-17", H: "2027-01-18", A: 45000, Short: 0, DueBeforeP: 155000, Ahead: 0, runOut: null, G: 265000 }, "no date");
  // Today: the 45000 is shared over the 16 days Dec 17 .. Jan 1 (the rent's day), D13:
  // 45000 / 16 = 2812.5 → 2813 (half away from zero); money no bill needs is not spread past the month.
  const today = appTodayAmount(buildAppState(e79(), READ), READ);
  assert.deepEqual({ kind: today.kind, amount: today.amount }, { kind: "today", amount: 2813 });
});

test("P-5: an expected day inside the first month changes nothing (it can only lengthen the period)", () => {
  allThree(e79([expecting("2027-01-10")]), READ, { P: "2027-01-17", H: "2027-01-18", A: 45000, Short: 0, G: 265000 }, "Jan 10");
});

test("P-5: an expected day of Feb 15 lengthens Π to Feb 15: short 1,100.00 by Feb 1, never clamped; G 3,100.00 to Apr 15", () => {
  // Π = Dec 17 .. Feb 15: cash Feb 1 = 40000 - 150000 = -110000 = A (run-out Feb 1, the rent).
  // DueBeforeP (before Feb 15) = 5000 + 150000 + 5000 + 150000 = 310000; Ahead 0 (nothing on Feb 15).
  // (Feb 15, Apr 15]: Feb 20 -115000; Mar 1 -265000; Mar 20 -270000; Apr 1 -420000 → G = 420000 - 110000.
  const s = e79([expecting("2027-02-15")]);
  allThree(s, READ, { P: "2027-02-15", H: "2027-02-16", A: -110000, Short: 110000, DueBeforeP: 310000, Ahead: 0, runOut: "2027-02-01", G: 310000 }, "Feb 15");
  const today = appTodayAmount(buildAppState(s, READ), READ);
  assert.deepEqual({ kind: today.kind, amount: today.amount }, { kind: "short", amount: -110000 }, "a real shortfall inside Π is shown");
});

test("P-5: the expected day is never money: B, Rcv, Exp and L are the same with or without it", () => {
  const without = pick(appNumbersAt(buildAppState(e79(), READ), READ));
  for (const on of ["2027-01-10", "2027-02-15", "2027-06-01"]) {
    const s = e79([expecting(on)]);
    const app = pick(appNumbersAt(buildAppState(s, READ), READ));
    assert.deepEqual({ B: app.B, Rcv: app.Rcv, Exp: app.Exp, L: app.L }, { B: without.B, Rcv: without.Rcv, Exp: without.Exp, L: without.L }, on);
    assert.ok((app.A as number) <= (without.A as number), `${on}: a longer period never raises A`);
  }
});

test("P-5: the newest setting counts, and clearing it goes back to one month", () => {
  const s = e79([expecting("2027-02-15"), expecting(null, { day: "2026-12-17", minute: 700 })]);
  allThree(s, READ, { P: "2027-01-17", A: 45000, G: 265000 }, "cleared");
});

test("P-5 leaves D23 alone when there is repeating pay: an expected day on a budget with pay changes nothing", () => {
  // Pay 3,000.00 monthly on the 25th from Dec 17: P = Dec 25 (D23), whatever the expected day says.
  const pay = [{ id: "pay", name: "Pay", amount: 300000, rhythm: { kind: "monthly" as const, day: 25 }, directDeposit: false, from: "2026-12-17" }];
  const plain = pick(numbersAt(e79([], pay), READ));
  const withDay = pick(numbersAt(e79([expecting("2027-03-01")], pay), READ));
  assert.equal(plain.P, "2026-12-25");
  assert.deepEqual(withDay, plain);
  assert.equal(plain.G, 0);
  assert.deepEqual(pick(appNumbersAt(buildAppState(e79([expecting("2027-03-01")], pay), READ), READ)), plain, "the app agrees");
});

test("P-5: planningPeriodEnd is max(expected, today ⊕ 1 month), never past the D23 cap", () => {
  const today = new Date(2026, 11, 17).getTime();
  assert.equal(planningPeriodEnd(today, null), new Date(2027, 0, 17).getTime());
  assert.equal(planningPeriodEnd(today, new Date(2026, 11, 20).getTime()), new Date(2027, 0, 17).getTime(), "earlier: ignored");
  assert.equal(planningPeriodEnd(today, new Date(2027, 1, 15, 15).getTime()), new Date(2027, 1, 15).getTime(), "its local day");
  assert.equal(planningPeriodEnd(today, new Date(2029, 0, 1).getTime()), new Date(2028, 0, 16).getTime(), "capped at (today ⊕ 13 months) − 1 day");
  // Jan 31 ⊕ 1 month is the shorter month's last day.
  assert.equal(planningPeriodEnd(new Date(2027, 0, 31).getTime(), null), new Date(2027, 1, 28).getTime());
});

test("P-5: the plan field is read only when it is a day; a plan without it (rules not deployed) plans one month ahead", () => {
  assert.equal(expectedIncomeOnOf(cleanPlan({ rev: 3, expectedIncomeOn: new Date(2027, 1, 15).getTime() })), new Date(2027, 1, 15).getTime());
  for (const bad of [undefined, null, -1, 0, "2027-02-15", { amount: 500 }]) {
    assert.equal(expectedIncomeOnOf(cleanPlan({ rev: 3, expectedIncomeOn: bad })), null, String(bad));
  }
});

test("P-5: a refused write of the expected day (database rules not deployed yet) changes nothing and is reported as not saved", async () => {
  const stored: BudgetPlan = cleanPlan({ rev: 4, saving: {}, carry: null, incomeFrom: 1 });
  const store = createPlanStore({
    readCache: async () => null,
    writeCache: async () => {},
    clearCache: async () => {},
    readLegacy: async () => ({ goal: null, carry: null }),
    removeLegacy: async () => {},
    fetchRemote: async () => structuredClone(stored),
    commit: async () => {
      throw Object.assign(new Error("PERMISSION_DENIED"), { code: "PERMISSION_DENIED" });
    },
    clearRemote: async () => {},
  });
  const after = await store.commitChange("owner", (current) => ({ ...current, expectedIncomeOn: new Date(2027, 1, 15).getTime(), rev: current.rev + 1 }));
  assert.equal(after, null, "not saved: PlanScreen leaves the plan on screen as it was");
  assert.equal(expectedIncomeOnOf(stored), null);
  // With nothing saved, the figures plan one month ahead (the E79 figures above).
  allThree(e79(), READ, { P: "2027-01-17", A: 45000 }, "after a refused write");
});
