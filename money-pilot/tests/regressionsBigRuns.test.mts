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

// ---------------------------------------------------------------------------
// Stage finish-fixes (2026-12-18, docs/money-rules/fixlog-R2-finish-fixes.md):
// the failures of Run A left open when stage big-runs was stopped. Each was
// replayed on triage-3's final code, Run A's code and the code of the start
// of this stage, shrunk, and is written out here with its figures worked by
// hand. Each was seen failing (REGRESSION_STRICT=1, as a todo) on the code
// of the start of this stage and is active now that its fix has landed.

test("BR-3: an Apple Pay purchase bought on a balance's own day before it was typed, arriving after it and answered 'Yes, already in this balance', is counted once (#70915; README D7, D22)", () => {
  // Run A (seed 20261216, #70915, New York), P2 B, shrunk to 3 events.
  // OMR (3 decimals). Set up Dec 21, 2026 08:26 with 539.276.
  // Dec 29 09:36: Update balance 565.093.
  // Dec 29 11:12: an Apple Pay purchase, Hardware 38.311, bought Dec 29 07:32
  //   (before the balance), reaches the budget (a delayed import).
  // D7: "Delayed Apple Pay imports and partner entries that arrive later
  //   carry their own purchase time. The same question applies": "Was this
  //   already in the balance you gave on Dec 29?" Yes (inBalance).
  // D22 point 1: it is inside the balance (money moment 07:32 <= 09:36,
  //   created after it, answered in the balance), so B(t) = X_K:
  //   Dec 31 09:00: B = 565,093; nothing else happened: L = 565,093.
  // Unanswered (or "No"), the cautious reading holds: spending not in the
  //   balance, B = 565,093 - 38,311 = 526,782 (checked below, unchanged).
  // Before the fix the app never asked for a purchase that reached the budget
  // on its own day (only one made on a later day), and read the answer as
  // after the balance: B 526,782, the purchase taken twice.
  const base = scenario({
    currency: { code: "OMR", digits: 3 },
    start: mo("2026-12-21", 506),
    openingBalance: 539276,
    events: [
      ev("2026-12-29", 576, { type: "updateBalance", typed: 565093 }),
      late(mo("2026-12-29", 452), mo("2026-12-29", 672), { type: "spend", amount: 38311, name: "Hardware", category: "Shopping", method: "applePay" }),
    ],
  });
  const yes = { ...base, events: [...base.events, ev("2026-12-29", 673, { type: "wasInBalance", eventIndex: 1, answer: true })] };
  const no = { ...base, events: [...base.events, ev("2026-12-29", 673, { type: "wasInBalance", eventIndex: 1, answer: false })] };
  inZones(() => {
    expectNumbers(yes, mo("2026-12-31", 540), { B: 565093, L: 565093 }, "answered Yes");
    expectNumbers(no, mo("2026-12-31", 540), { B: 526782, L: 526782 }, "answered No");
    expectNumbers(base, mo("2026-12-31", 540), { B: 526782, L: 526782 }, "not answered");
  });
});

test("BR-3b: the same with a direct deposit answered Yes on the balance's day (#12303; README D7, D19, D22)", () => {
  // Run A (seed 20261216, #12303, New York), P2 B, shrunk to 3 events.
  // USD. Set up Jul 29, 2027 13:51 with 3,534.86. Wages 1,171.55 every two
  //   weeks from Jul 29, direct deposit.
  // Jul 29 18:22: Update balance 3,408.20; "Wages already in this balance?"
  //   Yes (D19).
  // Jul 29 20:40: Apple Pay Books 126.66, bought 16:03, arrives; answered
  //   "already in the balance" Yes (D7).
  // Jul 31 09:00: B = X_K = 340,820 (inside, D22); L = 340,820 (no bill, no
  //   saving; next pay Aug 12). Before the fix: 328,154 (126.66 twice).
  const s = scenario({
    start: mo("2027-07-29", 831),
    openingBalance: 353486,
    pay: [{ id: "pay1", name: "Wages", amount: 117155, rhythm: { kind: "biweekly", start: "2027-07-29" }, directDeposit: true, from: "2027-07-29" }],
    events: [
      ev("2027-07-29", 1102, { type: "updateBalance", typed: 340820, sameDay: [{ templateId: "pay1", occurrence: "2027-07-29", inBalance: true }] }),
      late(mo("2027-07-29", 963), mo("2027-07-29", 1240), { type: "spend", amount: 12666, name: "Books", category: "Entertainment", method: "applePay" }),
      ev("2027-07-29", 1241, { type: "wasInBalance", eventIndex: 1, answer: true }),
    ],
  });
  inZones(() => expectNumbers(s, mo("2027-07-31", 540), { B: 340820, L: 340820 }, "after the answer"));
});

test("BR-4: deleting or editing a card entry of an earlier month after a balance does not move B; the month's result and the card do (#2217; README D22 points 1-3)", () => {
  // Run A (seed 20261216, #2217, Auckland), P10 B, shrunk to 3 events.
  // USD. Set up Apr 23, 2028 13:08 with 1,919.40. Card tracked.
  // Apr 30 12:01: a card purchase, Pharmacy 299.55.
  // May 1 15:42: Update balance -4,157.65.
  // Before the delete (May 1 16:00): C = 29,955; R (April's result, D3 with
  //   no saving) = 191,940 - 29,955 = 161,985; B = -415,765 (the typed
  //   balance); L = B - C = -445,720 (Check M: B + Exp 0 = L + Due 0 + S 0
  //   + C 29,955).
  // May 1 18:22: the Apr 30 card purchase is deleted.
  // D22: "B at and after tau_K does not move"; a card entry has no bank
  //   effect; what changes legitimately is the month's result (R) and the
  //   card balance (C). After: B = -415,765; C = 0; R = 191,940;
  //   L = -415,765 (Check M: -415,765 = L + 0).
  // Editing it to 100.00 instead: C = 10,000, R = 181,940, B = -415,765,
  //   L = -425,765.
  // A card payment of 299.55 on Apr 30 (nothing owed: unanswered, a credit,
  //   D21: C = -29,955) deleted the same way: it left the bank before the
  //   balance, so the bank figure stands, B = -415,765; the credit goes,
  //   C = 0; L = B - C = -415,765.
  // Before the fix B moved by the card change: -445,720 after the delete
  //   (-435,720 after the edit, -385,810 after the payment's delete).
  const s = (first: EventBody, last: EventBody) =>
    scenario({
      start: mo("2028-04-23", 788),
      openingBalance: 191940,
      note: "card=yes",
      events: [ev("2028-04-30", 721, first), ev("2028-05-01", 942, { type: "updateBalance", typed: -415765 }), ev("2028-05-01", 1102, last)],
    });
  const purchase: EventBody = { type: "cardSpend", amount: 29955, name: "Pharmacy", category: "Health", method: "manual" };
  inZones(() => {
    const del = s(purchase, { type: "delete", eventIndex: 0 });
    expectNumbers(del, mo("2028-05-01", 960), { B: -415765, C: 29955, R: 161985, L: -445720 }, "before the delete");
    expectNumbers(del, mo("2028-05-01", 1200), { B: -415765, C: 0, R: 191940, L: -415765 }, "after the delete");
    expectNumbers(s(purchase, { type: "edit", eventIndex: 0, amount: 10000 }), mo("2028-05-01", 1200), { B: -415765, C: 10000, R: 181940, L: -425765 }, "after the edit");
    expectNumbers(s({ type: "cardPayment", amount: 29955 }, { type: "delete", eventIndex: 0 }), mo("2028-05-01", 1200), { B: -415765, C: 0, L: -415765 }, "after a payment's delete");
  });
});

test("BR-5: a D21 answer given after a card payment was added and deleted belongs to the payment before it; add-then-delete leaves no trace (#6351; README D21, Appendix A.2.1, §9 P3)", () => {
  // Run A (seed 20261216, #6351, New York), P3 addThenDelete, shrunk to 4
  //   events. KWD (3 decimals). Set up Dec 1, 2026 09:57 with 2,585.598.
  // Dec 18 14:41: a card payment of 483.903, typed in Quick add for Dec 23.
  //   The app knew of nothing owed: all of it is above what was owed (D21).
  // Dec 19 20:49: a card payment of 21.696; deleted at 21:19.
  // Dec 23 08:11: the D21 answer for the 483.903: "No, I owed more" (older
  //   debt confirmed).
  // D21: confirmed older debt is "Older card balance paid", not a credit:
  //   C = 0. Dec 31 18:00: B = 2,585,598 - 483,903 = 2,101,695;
  //   L = 2,101,695 (Check M: B + Exp 0 = L + Due 0 + S 0 + C 0).
  // Without the added-and-deleted payment the figures are the same (P3:
  //   add-then-delete leaves no trace). Before the fix the adapter gave the
  //   answer to the deleted payment (the one entered just before it), so it
  //   was lost: C = -483,903 (a credit), L = 2,585,598. Appendix A.2.1: the
  //   answer belongs to the card payment entered just before it; in the app
  //   it is asked when that payment is saved, so a payment deleted before
  //   the answer was never the one asked about.
  const pair = scenario({
    currency: { code: "KWD", digits: 3 },
    start: mo("2026-12-01", 597),
    openingBalance: 2585598,
    note: "card=yes",
    events: [
      late(mo("2026-12-23", 490), mo("2026-12-18", 881), { type: "cardPayment", amount: 483903 }),
      ev("2026-12-19", 1249, { type: "cardPayment", amount: 21696 }),
      ev("2026-12-19", 1279, { type: "delete", eventIndex: 1 }),
      ev("2026-12-23", 491, { type: "cardExcessIs", answer: "olderBalance" }),
    ],
  });
  const without = { ...pair, events: [pair.events[0], pair.events[3]] };
  inZones(() => {
    expectNumbers(without, mo("2026-12-31", 1080), { B: 2101695, C: 0, L: 2101695 }, "without the pair");
    expectNumbers(pair, mo("2026-12-31", 1080), { B: 2101695, C: 0, L: 2101695 }, "with the pair");
  });
});

test("BR-6: spending entered ahead for a balance's day and answered 'No, not yet' is still to pay on that day and leaves the bank at its end: before a payday the next day it is held, and it counts in its own month (#50768; README D19 point 2)", () => {
  // Run A (seed 20261216, #50768, New York), P2 A / DueBeforeP / cash,
  //   shrunk to 2 events. KRW (no decimals). Set up Aug 25, 2027 16:10 with
  //   11,543,884. Paycheck 4,825,377 every two weeks from Aug 4, direct
  //   deposit (next: Sep 1).
  // Aug 25 19:36: Coffee 307,999 typed in Quick add for Aug 31 (entered
  //   ahead).
  // Aug 31 09:35: Update balance 11,312,179; "Is Coffee already in this
  //   balance?" No.
  // README D19 point 2, entered-ahead spending answered No: "as spending
  //   dated later: spending lowers B at the end of day(K)". So on Aug 31 it
  //   is still to pay, before the payday of Sep 1:
  //   Aug 31 23:59: B = 11,312,179; Due = DueBeforeP = 307,999;
  //   A = 11,312,179 - 307,999 = 11,004,180; L = 11,004,180.
  //   Sep 1 10:00: B = 11,312,179 - 307,999 + 4,825,377 = 15,829,557; it is
  //   August's spending: R (August's result, no saving goal) = 11,004,180.
  // Before the fix the answer moved it to the next day's start (Sep 1, the
  //   payday): not before P (DueBeforeP 0, in Ahead), A = 11,312,179, too
  //   high by the whole purchase.
  const s = scenario({
    currency: { code: "KRW", digits: 0 },
    start: mo("2027-08-25", 970),
    openingBalance: 11543884,
    pay: [{ id: "pay1", name: "Paycheck", amount: 4825377, rhythm: { kind: "biweekly", start: "2027-08-04" }, directDeposit: true, from: "2027-08-01" }],
    events: [
      late(mo("2027-08-31", 737), mo("2027-08-25", 1176), { type: "spend", amount: 307999, name: "Coffee", category: "Food", method: "manual" }),
      ev("2027-08-31", 575, { type: "updateBalance", typed: 11312179, sameDay: [{ eventIndex: 0, inBalance: false }] }),
    ],
  });
  inZones(() => {
    expectNumbers(s, mo("2027-08-31", 1439), { B: 11312179, Due: 307999, DueBeforeP: 307999, A: 11004180, L: 11004180 }, "end of the balance's day");
    expectNumbers(s, mo("2027-09-01", 600), { B: 15829557, R: 11004180, Due: 0 }, "the next day");
  });
});
