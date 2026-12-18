// Regression tests for the failures found by stage big-runs
// (docs/money-rules/runs-r2.md, docs/money-rules/fixlog-R2-big-runs.md),
// 2026-12-18: the rerun of the original 110,000 budgets (seed 20261216) and
// the fresh 100,000 (seed 762764649). Each was found in a run, shrunk, and is
// written out here with its figures worked by hand in whole minor units from
// docs/money-rules/README.md. Each test runs in the four zones of the runs.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsBigRuns.test.mts
// REGRESSION_STRICT=1: a test whose fix has not landed fails instead of
// being a todo.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import type { Event, EventBody, Moment, Numbers, Scenario } from "./money/types.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";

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
const late = (at: Moment, enteredAt: Moment, body: EventBody): Event => ({ at, enteredAt, body });
const scenario = (s: Partial<Scenario> & Pick<Scenario, "start" | "openingBalance">): Scenario => ({
  seed: 0,
  index: 0,
  currency: { code: "USD", digits: 2 },
  goal: 0,
  pay: [],
  bills: [],
  events: [],
  checkDays: [],
  note: "regressionsBigRuns",
  ...s,
});
type Key = keyof Numbers;
const numbersAt = (s: Scenario, at: Moment) => appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
const expectNumbers = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const n = numbersAt(s, at);
  const got = Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]]));
  assert.deepEqual(got, want, `${label} ${process.env.TZ} at ${at.day} ${at.minute}`);
};

test("BR-1: a bill answered 'Yes, already in this balance' and then paid with another amount dated the month before is counted once; B stays the typed balance (#7771; D19 point 5, D22)", () => {
  // Run A (seed 20261216, #7771, New York), P11 B:billYes, shrunk to 2 events.
  // BHD (3 decimals). Set up Jan 29, 2027 12:36 with -73.354 (infeasible
  //   on purpose). Streaming 50.566 on the 1st of every month, not autopay,
  //   from Jan 29. Feb 1 and Mar 1 are never paid (still due, D8).
  // Apr 1 08:56: Update balance -40.864. "Is Streaming already in this
  //   balance?" Yes (sameDayIn).
  // Apr 2 12:59: Streaming for Apr 1 paid with 51.566, dated Mar 30 (typed
  //   with its name; D10 asks "Is this Streaming for April?" Yes).
  // D19 point 5: "Answered Yes: the tick is the same money. It counts once;
  //   its amount replaces the scheduled amount; B does not change." D22:
  //   "B at and after tau_K does not move".
  //   Apr 2 after the payment: B = -40,864 (the typed balance).
  //   Due = Feb 1 + Mar 1 = 50,566 + 50,566 = 101,132 (April's is paid).
  //   L = B - Due = -40,864 - 101,132 = -141,996.
  // Before the fix the payment was counted on top of the balance (dated a
  // month before it, it came on top of the balance's pin, D7's cautious
  // reading) while the answer it replaced was taken out of the balance's
  // correction: B -92,430 (51,566 too low, counted twice).
  const s = scenario({
    currency: { code: "BHD", digits: 3 },
    start: mo("2027-01-29", 756),
    openingBalance: -73354,
    bills: [{ id: "bill4", name: "Streaming", amount: 50566, rhythm: { kind: "monthly", day: 1 }, autoPay: false, amountVaries: false, from: "2027-01-29" }],
    events: [
      ev("2027-04-01", 536, { type: "updateBalance", typed: -40864, sameDay: [{ templateId: "bill4", occurrence: "2027-04-01", inBalance: true }] }),
      late(mo("2027-03-30", 1000), mo("2027-04-02", 779), { type: "tickBill", templateId: "bill4", occurrence: "2027-04-01", amount: 51566, method: "manual" }),
    ],
  });
  inZones(() => {
    expectNumbers(s, mo("2027-04-01", 600), { B: -40864, Due: 101132, L: -141996 }, "after the balance");
    expectNumbers(s, mo("2027-04-02", 800), { B: -40864, Due: 101132, L: -141996 }, "after the payment");
  });
});

test("BR-2: a second balance in a month keeps the first one's anchor in its steps, so a later migration run writes nothing (#72404; README §10.2 M3, §11 balanceSteps, D20 idempotency)", async () => {
  // Run A (seed 20261216, #72404, New York), P9 rerun, shrunk to 2 events.
  // USD. A new budget (version 2) set up Oct 11, 2027 10:15 with 1,641.89.
  // Dec 1 20:48: Update balance 3,240.74. Dec 3 19:17: Update balance
  //   3,171.43. The second balance replaces the first in the month and keeps
  //   it as an earlier step (balanceSteps "at:change").
  // README §11: each step of balanceSteps is "at:change:anchor"; M3 writes
  //   the anchor of a step that has none (a balance the released app saved).
  //   A step saved by this version already has its anchor: the typed figure
  //   of the balance given then, 3,240.74. So running the migration steps
  //   again (the generator's migration run at Dec 3 19:17) writes nothing
  //   (D20: "versioned, backward compatible and idempotent").
  // Before the fix the save path wrote the earlier step without its anchor
  //   ("…:1598.85"), and every later run wrote "…:1598.85:3240.74" into a
  //   version-2 budget's stored data. No figure moved.
  const { appMigrate } = await import("./money/toApp.ts");
  const s = scenario({
    start: mo("2027-10-11", 615),
    openingBalance: 164189,
    events: [ev("2027-12-01", 1248, { type: "updateBalance", typed: 324074 }), ev("2027-12-03", 1157, { type: "updateBalance", typed: 317143 })],
  });
  inZones(() => {
    const at = mo("2027-12-03", 1157);
    const st = buildAppState({ ...s, checkDays: [at] }, at);
    const latest = st.transactions.find((tx: any) => tx.adjustmentTo === 3171.43);
    assert.ok(latest, `${process.env.TZ}: the Dec 3 balance is stored`);
    const steps = String(latest.balanceSteps).split(";").map((part) => part.split(":"));
    assert.equal(steps.length, 1, `${process.env.TZ}: one earlier step`);
    assert.equal(steps[0][2], "3240.74", `${process.env.TZ}: the earlier step keeps its anchor (the Dec 1 balance)`);
    const again = appMigrate(st, at);
    assert.equal(JSON.stringify(again.transactions), JSON.stringify(st.transactions), `${process.env.TZ}: a migration run writes nothing`);
    expectNumbers(s, at, { B: 317143 }, "after the second balance");
  });
});
