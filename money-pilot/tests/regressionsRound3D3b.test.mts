// Regression tests for round 3, Part D3b (2026-12-21): the last money fixes
// before the freeze (docs/money-rules/fixlog-round3D3b.md): the early-pay
// one-day bound the user confirmed, MR-88 (spending entered ahead for a
// released-app balance's day lowers B), #1974 as the released app could
// store it (MR-85 there is the adapter's), the person's own answer over a
// released-app reading (r3-26, r3-27), and P-1's principle for bank entries
// in both calculators (#771, r3-28, r3-29). Every figure is worked by hand in
// whole minor units from docs/money-rules/README.md and checked in the app
// and both reference calculators. Each test that pins a change failed on the
// code before Part D3b (the tree of scratchpad/d3b/before).
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsRound3D3b.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import { generate } from "./money/gen.ts";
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
  note: "regressionsRound3D3b",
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

// ------------------------------------------- the early-pay one-day bound
// The user confirmed (2026-12-21) that only a balance given on the day the
// pay is marked early, or the day before, is asked about. Hand figures
// (minor units, USD): Setup Dec 1 with 1,000.00; the Dec 1 Salary 2,000.00
// ticked on its day (B 3,000.00). Balance typed Dec 11 21:00: 1,200.00.
// Dec 13 09:00 the Dec 15 pay is ticked early with the circle. The Dec 11
// balance is two days before the mark: not asked, it cannot hold pay that
// came early, so the pay came after it: B = 1,200.00 + 2,000.00 = 3,200.00.
test("D3b, the early-pay one-day bound (confirmed by the user): a balance two days before the early mark is not asked about, and the pay counts after it (B 3,200.00, not 1,200.00)", () =>
  inZones(() => {
    const s = scenario({
      start: mo("2026-12-01", 540), openingBalance: 100000, pay: [pay(200000)],
      events: [
        ev("2026-12-01", 600, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-01", amount: 200000, method: "manual" }),
        ev("2026-12-11", 1260, { type: "updateBalance", typed: 120000 }),
        ev("2026-12-13", 540, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-15", amount: 200000, method: "manual" }),
      ],
    });
    allThree(s, mo("2026-12-13", 720), { B: 320000 }, "two days before");
  }));
test("D3b, the early-pay one-day bound: the app does not ask about a balance two days before the mark", async () => {
  const { balanceQuestionOf } = await import("../src/services/balanceMoment.ts");
  const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
  const twoDaysBefore = { id: "b1", isAdjustment: true, type: "income", amount: 0, date: at(11, 21), createdAt: at(11, 21) };
  const tick = { id: "t1", type: "income", amount: 2000, paidByCheck: true, recurringTransactionId: "pay1", paidFor: "2026-12-15", scheduledFor: at(15, 12), date: at(13, 12), createdAt: at(13, 9) };
  assert.equal(balanceQuestionOf(tick, [twoDaysBefore]), null);
});

// ------------------------------------------- generated budgets (seed 20261216, New York)
// Figures of the app and both calculators at moments after the update.
const gen = (index: number) => generate(20261216, index);
const at3 = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label: string) => {
  process.env.TZ = "America/New_York";
  allThree(s, at, want, label);
};

// MR-88 (the user's decision of 2026-12-21: spending entered ahead for a
// released-app balance's own day is not inside it). #691 (JPY): Hardware
// 1,602 entered Feb 15 for Feb 25; the released app's balance typed Feb 25
// 19:08: 334,019; the update Mar 7. By hand, Mar 8 10:00: the released
// app's figure there is 300,913 (the Hardware inside the Feb 25 balance);
// with it out of the bank at the end of Feb 25, after the balance:
// B = 300,913 − 1,602 = 299,311. Before D3b the app showed 300,913.
test("D3b, MR-88 (#691 JPY): spending entered ahead for a released-app balance's day lowers B after it (Mar 8: B 299,311 = 300,913 − 1,602), in the app and both calculators", () => {
  const s = gen(691);
  at3(s, mo("2027-03-08", 600), { B: 299311, S: 348012 }, "#691");
  // Round 4 decision 2 (the user's, 2026-12-24; r4-1): the Gift 7,875
  // entered ahead for Mar 25 and confirmed only on Mar 29 is overdue on
  // Mar 26: out of L, L = -4,209 - 7,875 = -12,084 (B, S and SaveNow as before).
  at3(s, mo("2027-03-26", 1080), { B: 590042, L: -12084, S: 383908, SaveNow: 9998 }, "#691");
});

// #1974 as the released app could have stored it: its event 40, a
// "confirmation" of the one-off Bonus made before the update, is left out
// (1.1.1 had no confirmation for one-off income: it counted it on its date).
// The released app's Apr 12 balance typed 1,247,453; the update Apr 14.
// By hand, Apr 14 16:40: 1,247,453 − Hardware 11,640 (Apr 13) − Pet food
// 10,996 (Apr 14 14:34) = 1,224,817 (the anchor is B just after the
// balance, §10.2 M3 (c), as D22 point 5 with D20 needs; with event 40 the
// adapter's replay of a version-2 confirmation is MR-85's harness item).
// Round 3 D3c (MR-90, the user's decision of 2026-12-22): the Bonus 10,521
// the released app saved Apr 6 for Apr 8 is received on its date, as that
// app counted it (so the Apr 12 balance holds it); it is no longer expected,
// so L is 10,521 lower than D3b pinned (144,576 → 134,055; Apr 20 109,591 →
// 99,070). B and S do not change (test-changes D3c-1).
const faithful1974 = () => {
  const s = gen(1974);
  return { ...s, events: s.events.map((e, i) => (i === 40 ? { ...e, body: { type: "delete", eventIndex: -1 } as EventBody } : e)) };
};
test("D3b, #1974 JPY as the released app could store it: from the update the app and both calculators keep the typed balance (Apr 14: B 1,224,817)", () => {
  at3(faithful1974(), mo("2028-04-14", 1000), { B: 1224817, L: 134055, S: 659612 }, "#1974 faithful");
});

// r3-26, r3-27 (the user's legacy-balance decision and P-13): #1974, the
// Internet bill 3,119 due Apr 12, the released app's balance that day (its
// recorded reading "not in"); Apr 18 the bill is ticked and answered "Yes,
// already in the balance" (D7), and the partner ticks the same occurrence
// (D11: one payment). The person's answer is a fact over the released
// app's reading: B does not move for the ticks. By hand, Apr 20 10:00:
// B 1,224,817 (Apr 14 16:40) − Taxi 4,809 (Apr 16) − Fuel 13,258 (Apr 19)
// − card payment 71,321 (Apr 19) = 1,135,429; card purchases and the refund
// to the card leave B alone, and both Apr 12 Internet ticks are inside the
// balance. Both calculators gave 1,132,310 (= 1,135,429 − 3,119) before.
test("D3b, r3-26/r3-27 (#1974 JPY): over a released-app reading, the person's own answer on a tick decides (Apr 20: B 1,135,429 in the app and both calculators)", () => {
  at3(faithful1974(), mo("2028-04-20", 600), { B: 1135429, L: 99070, S: 659612 }, "#1974 faithful");
});

// P-1's principle for bank entries (r3-28, r3-29): #771 (USD). Setup May 16
// 17:39 with 8,313.44; Haircut 22.08 at 21:06 (made 21:25, after the
// setup); a Tax return 141.89 typed May 17 00:05 for May 16 (no time told:
// made after the setup for its day, unanswered money in: inside, D7). By
// hand, May 17 01:40: B = 831,344 − 2,208 = 829,136. Before D3b model2
// placed the Tax return at the scenario's hidden 23:46 (after the setup):
// 843,325.
test("D3b, P-1 for bank entries (#771 USD): an entry typed on a later day for a balance's day is ordered by what the app is told, not the hidden minute (May 17: B 829,136 in the app and both calculators)", () => {
  const s = gen(771);
  at3(s, mo("2028-05-17", 100), { B: 829136 }, "#771");
  at3(s, mo("2028-05-20", 5), { B: 751447, A: 736728 }, "#771");
});

// ------------------------------------------- open findings of D3b (todo; REGRESSION_STRICT=1 fails them)
const strict = (why: string) => ({ todo: process.env.REGRESSION_STRICT ? undefined : why });

// MR-90 (found in D3b, real data; the test adapter cannot produce it): the
// released app counted one-off income entered ahead on its date with no
// confirmation (recurring.isExpectedIncome at 86b2dd4), and a balance it
// saved stored its difference against that figure. Stored data as 1.1.1
// keeps it: Setup Sep 1 2026 08:00 with 200.00 (+200.00); a Bonus 300.00
// entered Nov 28 for Dec 3, never confirmed (1.1.1 counted it Dec 3);
// balance typed Dec 5 10:00: 450.00 (1.1.1's figure 500.00, stored
// −50.00). Version 2 first opens the budget Dec 10 09:00. The reconciled
// bank at Dec 5 is the typed 450.00 (the legacy-balance decision), so the
// update's anchor must be 450.00. The app reads the Bonus with version 2's
// rule (entered ahead after incomeFrom: waits to be confirmed), so B just
// after the balance is 200.00 − 50.00 = 150.00 and the anchor 150.00.
// Fixed in round 3 D3c (the user's decision of 2026-12-22; fails on the
// pre-D3c tree: anchor 150).
test("D3c (MR-90): a released-app balance after one-off income entered ahead that the released app counted on its date keeps its typed figure at the update (anchor 450.00, not 150.00)", async () => {
  const { runMigrations } = await import("../src/services/migrations.ts");
  const { setActiveCurrency } = await import("../src/utils/money.ts");
  setActiveCurrency("USD", "en-US");
  const was = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
    const noon = (y: number, m: number, d: number) => at(y, m, d, 12);
    const bal = (id: string, made: number, difference: number, typed: number) => ({ id, type: difference >= 0 ? "income" : "expense", amount: Math.abs(difference), description: "Balance adjustment", category: difference >= 0 ? "Other Income" : "Other Expenses", date: noon(new Date(made).getFullYear(), new Date(made).getMonth() + 1, new Date(made).getDate()), createdAt: made, updatedAt: made, userId: "me", isManual: true, isAdjustment: true, adjustmentBasis: "balance", adjustmentTo: typed });
    const plan = { rev: 3, saving: {}, carry: 2026 * 12 + 8, incomeFrom: at(2026, 9, 1, 7, 50) };
    setIncomeConfirmedFrom(plan.incomeFrom);
    const data = {
      plan,
      transactions: [
        bal("k0", at(2026, 9, 1, 8), 200, 200),
        { id: "bonus", type: "income", amount: 300, description: "Bonus", category: "Other Income", date: noon(2026, 12, 3), createdAt: at(2026, 11, 28, 9), updatedAt: at(2026, 11, 28, 9), userId: "me", isManual: true },
        bal("k1", at(2026, 12, 5, 10), -50, 450),
      ],
      recurringTransactions: [],
    };
    const UPDATE = at(2026, 12, 10, 9);
    const out = runMigrations(data as any, { now: UPDATE, stamp: UPDATE }).data;
    assert.equal(out.transactions.find((t: any) => t.id === "k1").balanceAnchor, 450);
  } finally {
    process.env.TZ = was;
  }
});

// MR-89 (#1593 USD, a question for the user): February 2028 is a legacy
// month (the update Mar 13). Rent 734.13 due Feb 28 was ticked with the
// circle on Mar 2 (the released app dated it Feb 28, its due day); a
// released-app balance on Mar 5 holds it. The app counts it in February
// (the released app's protected savings, D20); both calculators count it
// when it was confirmed, March (P-2's fallback with closed-month
// integrity: no balance stood between its due day and the tick). After the
// update S differs by 73,413 (app 376,385, calculators 449,798 on Mar 31)
// and L the other way. Which rule governs the month of a late tick made in
// the released app: D20 (as that app showed it) or P-2 (closed months)?
// The user's decision of 2026-12-22: March, the month the money moved (P-2),
// as every other late tick. Fixed in round 3 D3c (fails on the pre-D3c tree:
// app S 376,385, L −216,111).
test("D3c (MR-89, #1593): after the update the app and both calculators agree on the month of a late tick the released app dated on its due day (March, P-2)", () => {
  at3(gen(1593), mo("2028-03-31", 1200), { S: 449798, L: -289524 }, "#1593");
});
