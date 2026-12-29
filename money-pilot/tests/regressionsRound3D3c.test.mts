// Regression tests for round 3, Part D3c (2026-12-22): the user's decisions
// on MR-89 and MR-90 (docs/money-rules/fixlog-round3D3c.md). Every figure is
// worked by hand in whole minor units and checked in the app and both
// reference calculators. Each test failed on the code before Part D3c (the
// tree of scratchpad/d3c/before). The MR-89 (#1593) and MR-90 (runMigrations
// anchor) tests are in regressionsRound3D3b.test.mts.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsRound3D3c.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import type { Moment, Numbers, Scenario } from "./money/types.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";
const model1: any = await import("./money/model.ts");
const model2: any = await import("./money/model2.ts");

afterEach(() => {
  setIncomeConfirmedFrom(null);
  setRolloverFrom(null);
});

const ZONES = ["America/New_York", "Pacific/Auckland", "Pacific/Honolulu", "UTC"];
const mo = (day: string, minute: number): Moment => ({ day, minute });
type Key = keyof Numbers;
const allThree = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>) => {
  const pick = (n: Numbers) => Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]]));
  const where = `${process.env.TZ} at ${at.day} ${at.minute}`;
  const app = appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
  assert.deepEqual(pick(app), want, `app: ${where}`);
  assert.deepEqual(pick(model1.numbersAt(s, at)), want, `model.ts: ${where}`);
  assert.deepEqual(pick(model2.numbersAt2(s, at)), want, `model2.ts: ${where}`);
};

// MR-90 (the user's decision of 2026-12-22). A legacy budget: set up
// Nov 2 2026 with 200.00 (November is a legacy month: protected savings
// S = V = 200.00). The released app saved a Bonus 300.00 on Nov 28 for
// Dec 3, never confirmed (that app counted it on its date); balance typed
// Dec 5: 450.00. Version 2 first opens the budget Dec 10 09:00.
// By hand: Dec 3 B = 200.00 + 300.00 = 500.00 (received on its date);
// Dec 5 the balance: B = 450.00 (correction −50.00), the Bonus inside it.
// L = B − S = 450.00 − 200.00 = 250.00; A = 250.00 (no bills); Exp 0.
// Before D3c the Bonus was read with version 2's "waits to be confirmed"
// rule: Exp 300.00 and L 550.00, counting it twice (once inside the typed
// balance, once still to come).
const mr90: Scenario = {
  seed: 0,
  index: 0,
  currency: { code: "USD", digits: 2 },
  goal: 0,
  pay: [],
  bills: [],
  checkDays: [],
  note: "regressionsRound3D3c MR-90",
  start: mo("2026-11-02", 480),
  openingBalance: 20000,
  rolloverFrom: "2026-12",
  migratedAt: mo("2026-12-10", 540),
  events: [
    { at: mo("2026-12-03", 720), enteredAt: mo("2026-11-28", 540), body: { type: "income", amount: 30000, name: "Bonus", method: "manual" } },
    { at: mo("2026-12-05", 600), enteredAt: mo("2026-12-05", 600), body: { type: "updateBalance", typed: 45000 } },
  ],
} as Scenario;

test("D3c (MR-90): one-off income the released app saved ahead and dated before the update is received on its date, before and after the update, in the app and both calculators (L 250.00, not 550.00)", () => {
  const was = process.env.TZ;
  try {
    for (const tz of ZONES) {
      process.env.TZ = tz;
      allThree(mr90, mo("2026-12-04", 720), { B: 50000, Rcv: 30000, Exp: 0, S: 20000 });
      allThree(mr90, mo("2026-12-05", 700), { B: 45000, L: 25000, A: 25000, Exp: 0 });
      allThree(mr90, mo("2026-12-10", 720), { B: 45000, L: 25000, A: 25000, Exp: 0, S: 20000 });
      allThree(mr90, mo("2026-12-20", 720), { B: 45000, L: 25000, A: 25000, Exp: 0 });
    }
  } finally {
    process.env.TZ = was;
  }
});

// MR-90's bound: dated after the update, the same entry follows version 2's
// rule (it waits to be confirmed; cautious): the Bonus moved to Dec 12.
// By hand, Dec 12: B = 200.00 (nothing received; the Dec 5 balance typed
// 200.00, as the bank showed), Exp 300.00.
test("D3c (MR-90 bound): one-off income the released app saved ahead but dated after the update waits to be confirmed (Exp 300.00)", () => {
  const s: Scenario = {
    ...mr90,
    events: [
      { at: mo("2026-12-12", 720), enteredAt: mo("2026-11-28", 540), body: { type: "income", amount: 30000, name: "Bonus", method: "manual" } },
      { at: mo("2026-12-05", 600), enteredAt: mo("2026-12-05", 600), body: { type: "updateBalance", typed: 20000 } },
    ],
  } as Scenario;
  allThree(s, mo("2026-12-12", 900), { B: 20000, Exp: 30000, Rcv: 0 });
});

// The app's reading of entries saved before the server's stamp: until the
// update moment is known (Infinity), an entry this version saved (`rv`) is
// never read as the released app's.
test("D3c: before the update moment is stamped, an entry this version saved (rv) is not read as the released app's", async () => {
  const { madeByReleasedApp } = await import("../src/services/releasedAppEntries.ts");
  setRolloverFrom(Infinity);
  assert.equal(madeByReleasedApp({ createdAt: 1_000 }), true);
  assert.equal(madeByReleasedApp({ createdAt: 1_000, rv: 3 }), false);
  setRolloverFrom(5_000);
  assert.equal(madeByReleasedApp({ createdAt: 1_000, rv: 3 }), true);
  assert.equal(madeByReleasedApp({ createdAt: 6_000 }), false);
  setRolloverFrom(null);
  assert.equal(madeByReleasedApp({ createdAt: 1_000 }), false);
});

// r3-32/r3-33 (both calculators, §10.2 M3 (b) since MR-88): #720 (USD, seed
// 20261216; legacy April and May 2027, the update Jun 1 00:00). A Side gig of
// 1,290.04 the released app saved May 26 for May 28 (08:11), its May 30
// "confirmation" not stored (1.1.1 had none); the released app's balance
// typed May 28 18:10: 16,815.38. That app counted the Side gig on its date,
// before its balance, so the balance holds it: B = 16,815.38 (not
// 18,105.42, on top). The update-day figures agree in all three.
test("D3c (r3-32/r3-33, #720): money in the released app saved ahead for its balance's own day is inside that balance (B the typed 16,815.38), in the app and both calculators", async () => {
  const { generate } = await import("./money/gen.ts");
  process.env.TZ = "America/New_York";
  const s = generate(20261216, 720);
  allThree(s, mo("2027-05-28", 1100), { B: 1681538, L: -148112, S: 1546296 });
  allThree(s, mo("2027-06-19", 540), { B: 2113933, L: 41719, A: 41719, S: 1788860 });
});

// ------------------------------------------- open finding of D3c (todo; REGRESSION_STRICT=1 fails it)
// MR-91 (found in D3c, an app gap, not fixed): #1995 (USD, seed 20261216;
// March 2027 is a legacy month, the update Apr 7 2027). At March's end the
// app takes out of B, again, bills of that legacy month the released app's
// later balances (Mar 27 typed 1,653.39; Mar 31 typed 1,344.59) already
// hold: the Internet 40.12 due Mar 17 (never ticked) and the unpaid rests of
// two part-paid Insurance ticks (46.04 − 26.47 = 19.57 on Mar 6; 46.04 −
// 36.00 = 10.04 on Mar 20): 40.12 + 19.57 + 10.04 = 69.73. The released app
// treated a legacy month's unpaid bill as paid on its day (§10.3), so its
// balance after that day already reflects it; both calculators read them as
// inside those balances (the legacy-balance decision: the reconciled
// balance stands). From Apr 1 2027 the app's B is 69.73 lower than both
// calculators' (Mar 31 2028: −4,282.71 vs −4,212.98), and S 69.73 lower.
// Fixed in D3d (savings.carryOf, legacy branch). By hand, Apr 1 2027: the
// Mar 31 balance 1,344.59, less the card payment 154.71 made after it =
// 1,189.88; less what is due on that balance's day and not inside it (M3 (b),
// unanswered): Rent 2,753.58 + Internet 40.12 = 2,793.70 → B = −1,603.82.
// The Internet of Mar 17 and the Insurance rests (69.73) are due before the
// newest balance's day: inside it, never taken out again.
test("D3d (MR-91, #1995): bills of a legacy month a later released-app balance holds are not taken out of B again at the month's end", async () => {
  const { generate } = await import("./money/gen.ts");
  process.env.TZ = "America/New_York";
  allThree(generate(20261216, 1995), mo("2027-04-01", 720), { B: -160382 });
  allThree(generate(20261216, 1995), mo("2028-03-31", 1200), { B: -421298, S: 125467 });
});
