// Regression tests for the failures found by stage six-checks
// (docs/money-rules/fixlog-R2-six-checks.md, 2026-12-18): the counted
// suite for the user's six checks (tests/money/finalChecks.ts) found them
// on seeds 20261216 and 762764649. Each is written out here with its
// figures worked by hand in whole minor units from docs/money-rules/README.md
// and runs in the four zones of the big runs. Each was seen failing on the
// code before its fix (REGRESSION_STRICT=1 on the code of the start of the
// stage) and is active now that its fix has landed.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsSixChecks.test.mts
// REGRESSION_STRICT=1: a test whose fix has not landed fails instead of
// being a todo.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { AppReplay, appNumbersAt, appPastDays, buildAppState } from "./money/toApp.ts";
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
  note: "regressionsSixChecks",
  ...s,
});
type Key = keyof Numbers;
const numbersAt = (s: Scenario, at: Moment) => appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
const expectNumbers = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const n = numbersAt(s, at);
  const got = Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]]));
  assert.deepEqual(got, want, `${label} ${process.env.TZ} at ${at.day} ${at.minute}`);
};

test("SC-1: a second balance in a month leaves the calendar's earlier days as they were shown (README §5.5, D22 point 4; MR-78)", () => {
  // Seed 20261216 #1 (C-3 past days), shrunk to 4 events: found
  // P7_frozen_sc1-pastDaysLaterBalance.json. JPY (no decimals).
  // Set up Tue Mar 14, 2028 13:11 with 471,977. No pay, no bills, goal 0.
  // Mar 17 18:35: Update balance 468,477 (K1).
  // Mar 17 20:10: Dinner out 9,379, dated Mar 14, entered after K1 and
  //   answered "Yes, already in the balance" (D7): inside K1, its correction
  //   absorbs it (D22), B stays 468,477.
  // Mar 19 12:43: Update balance 468,477 again (K2).
  // The calendar (README §5.5, past days frozen): no repeating pay, so P is
  //   Apr 1 (D23) and the money is shared over Mar 17-31, 15 days:
  //   468,477 / 15 = 31,231.8 -> Mar 17: 31,232 to spend, nothing spent.
  //   Mar 18: its own 31,232 plus Mar 17's unspent 31,232 rolled over
  //   (§5.2 rule 2): 62,464.
  // Before the fix, K2 re-read Mar 17 from its steps with its own pins:
  //   the dinner counted a second time, 30,607 = (468,477 - 9,379) / 15.
  const s = scenario({
    currency: { code: "JPY", digits: 0 },
    start: mo("2028-03-14", 791),
    openingBalance: 471977,
    events: [
      ev("2028-03-17", 1115, { type: "updateBalance", typed: 468477 }),
      late(mo("2028-03-14", 860), mo("2028-03-17", 1210), { type: "spend", amount: 9379, name: "Dinner out", category: "Food", method: "manual" }),
      ev("2028-03-17", 1211, { type: "wasInBalance", eventIndex: 1, answer: true }),
      ev("2028-03-19", 763, { type: "updateBalance", typed: 468477 }),
    ],
  });
  const want = [
    { day: "2028-03-17", allowance: 31232, spent: 0, leftover: 31232, rolledOver: 0, short: 0, until: null },
    { day: "2028-03-18", allowance: 62464, spent: 0, leftover: 62464, rolledOver: 31232, short: 0, until: null },
  ];
  inZones(() => {
    const at = mo("2028-03-19", 763);
    const rp = new AppReplay({ ...s, checkDays: [at] });
    rp.step();
    rp.step();
    rp.step();
    const before = rp.snapshot(at);
    rp.step();
    const after = rp.snapshot(at);
    assert.deepEqual(appPastDays(before, at, ["2028-03-17", "2028-03-18"]), want, `${process.env.TZ}: before K2`);
    assert.deepEqual(appPastDays(after, at, ["2028-03-17", "2028-03-18"]), want, `${process.env.TZ}: after K2 (unchanged)`);
    expectNumbers(s, at, { B: 468477 }, "after K2");
  });
});

test("SC-2: an autopay answered 'not yet' at a balance on a month's last day is paid at the end of that day, in its month (README D19 point 2; MR-79)", () => {
  // Seed 20261216 #0 (C-4 flip), shrunk: found P2_B_d19-autopayNoMonthEnd.json.
  // EUR. Set up Mon Feb 7, 2028 18:54 with 3,233.80. Phone 40.61, autopay,
  //   twice a month on the 28th and the 31st (Feb 2028: the 28th and 29th).
  // Tue Feb 29 12:00: Update balance 2,263.22; "Is Phone already in this
  //   balance?" No.
  // D19 point 2: "An autopay answered No is paid at the end of day(K), as
  //   autopay always is."
  //   Feb 29 12:01: B 226,322; Due 4,061 (the phone, still to go out);
  //     L = 226,322 - 4,061 = 222,261.
  //   Mar 1 00:00: B = 226,322 - 4,061 = 222,261; Due = Mar 28 + Mar 31 =
  //     8,122; L = 222,261 - 8,122 = 214,139.
  // Before the fix the payment fell after February's result was read and
  //   was neither paid nor owed: Mar 1 B 226,322 (4,061 too high).
  const s = scenario({
    currency: { code: "EUR", digits: 2 },
    start: mo("2028-02-07", 1134),
    openingBalance: 323380,
    bills: [{ id: "bill3", name: "Phone", amount: 4061, rhythm: { kind: "twiceMonthly", days: [28, 31] }, autoPay: true, amountVaries: true, from: "2028-02-07" }],
    events: [ev("2028-02-29", 720, { type: "updateBalance", typed: 226322, sameDay: [{ templateId: "bill3", occurrence: "2028-02-29", inBalance: false }] })],
  });
  inZones(() => {
    expectNumbers(s, mo("2028-02-29", 721), { B: 226322, Due: 4061, L: 222261 }, "after the balance");
    expectNumbers(s, mo("2028-03-01", 0), { B: 222261, Due: 8122, L: 214139 }, "the next morning");
  });
  // The same on a month's last day mid-year (USD, Mar 31, 2027; rent 500.00 autopay on the 31st):
  //   Apr 1 00:00 B = 1,000.00 - 500.00 = 500.00; Due = April's rent (Apr 30) 500.00; L 0.
  const t = scenario({
    start: mo("2027-03-01", 480),
    openingBalance: 100000,
    bills: [{ id: "b1", name: "Rent", amount: 50000, rhythm: { kind: "monthly", day: 31 }, autoPay: true, amountVaries: false, from: "2027-03-01" }],
    events: [ev("2027-03-31", 540, { type: "updateBalance", typed: 100000, sameDay: [{ templateId: "b1", occurrence: "2027-03-31", inBalance: false }] })],
  });
  inZones(() => expectNumbers(t, mo("2027-04-01", 0), { B: 50000, Due: 50000, L: 0 }, "Mar 31 autopay answered No, next morning"));
});

test("SC-3: deleting a card purchase made before card tracking began (a bank purchase) after a balance leaves B at the typed balance (README §3 rulings, D22; MR-80)", () => {
  // Seed 20261216 #4 (C-5 delete), shrunk: found P10_B_d22-pretrackingCardDeleted.json.
  // JPY. Set up Tue Sep 1, 2026 11:36 with 192,163. Sep 4 22:57: Cinema
  //   1,707 on the card (Apple Pay): before Dec 1, 2026, so paid from the
  //   bank (README §3 rulings: lowers B, not in C). Sep 6 07:25: Update
  //   balance 318,215. Sep 6 07:26: the purchase deleted.
  // D22: "Adding, editing or deleting an entry inside K changes
  //   correction(K) by the opposite amount. B at and after tau_K does not
  //   move." B 318,215 (before the fix 319,922, +1,707).
  const s = scenario({
    currency: { code: "JPY", digits: 0 },
    start: mo("2026-09-01", 696),
    openingBalance: 192163,
    events: [
      late(mo("2026-09-04", 1377), mo("2026-09-04", 1378), { type: "cardSpend", amount: 1707, name: "Cinema", category: "Entertainment", method: "applePay" }),
      ev("2026-09-06", 445, { type: "updateBalance", typed: 318215 }),
      ev("2026-09-06", 446, { type: "delete", eventIndex: 0 }),
    ],
  });
  inZones(() => expectNumbers(s, mo("2026-09-06", 446), { B: 318215, C: 0, L: 318215 }, "after the delete"));
  // An existing customer's budget (the reachable case): made by the released
  // app on Oct 1, 2026 with 1,000.00; Nov 5 a 100.00 purchase marked Credit
  // (before tracking: from the bank); Nov 10 Update balance 800.00 (released
  // app, anchored by M3 when version 2 first opens the budget on Dec 19);
  // Dec 20 the Nov 5 purchase deleted. B stays 800.00 (before the fix 900.00).
  const t = scenario({
    start: mo("2026-10-01", 480),
    openingBalance: 100000,
    rolloverFrom: "2026-12",
    migratedAt: mo("2026-12-19", 600),
    events: [
      ev("2026-11-05", 600, { type: "cardSpend", amount: 10000, name: "Shoes", category: "Shopping", method: "manual" }),
      ev("2026-11-10", 540, { type: "updateBalance", typed: 80000 }),
      ev("2026-12-20", 600, { type: "delete", eventIndex: 0 }),
    ],
  });
  inZones(() => {
    const before = numbersAt(t, mo("2026-12-19", 601));
    expectNumbers(t, mo("2026-12-19", 601), { B: 80000, C: 0 }, "after the migration");
    expectNumbers(t, mo("2026-12-20", 601), { B: 80000, C: 0, L: before.L }, "after the delete");
  });
});

test("SC-4: a bill's payment typed ahead for a balance's day and not answered there is not inside that balance, so deleting it leaves B (README D19 point 4, D22; MR-81)", () => {
  // Seed 762764649 #75007 (UTC, C-5 delete), shrunk: found
  // P10_B_d22-aheadBillPaymentDeleted.json. KWD (3 decimals).
  // Set up Tue Feb 29, 2028 17:01 with -63.313. Internet 16.135 monthly on
  //   the 29th, by hand. Feb 29 (setup day, not answered) and Mar 29 are
  //   never paid: still due (D19 point 4, D8).
  // Apr 25 18:00: Internet for Apr 29 typed ahead (dated Apr 29 09:08).
  // Apr 29 19:58: Update balance 994.506; the typed payment not answered
  //   ("spending entered ahead": still to pay, D19 point 4; the app reads
  //   it as paid at the next day's start). B 994,506; Due = Feb + Mar + the
  //   held Apr payment = 3 x 16,135 = 48,405.
  // Apr 29 19:59: the typed payment deleted. It was not inside the balance,
  //   so B stays 994,506 (before the fix 978,371: the balance had counted it
  //   inside while the month read it as the next day's). Apr 29's Internet
  //   is open again: Due 48,405, L = 994,506 - 48,405 = 946,101. Apr 30
  //   00:00: nothing goes out (the payment is gone): B 994,506.
  const s = scenario({
    currency: { code: "KWD", digits: 3 },
    start: mo("2028-02-29", 1021),
    openingBalance: -63313,
    bills: [{ id: "bill2", name: "Internet", amount: 16135, rhythm: { kind: "monthly", day: 29 }, autoPay: false, amountVaries: false, from: "2028-02-29" }],
    events: [
      late(mo("2028-04-29", 548), mo("2028-04-25", 1080), { type: "tickBill", templateId: "bill2", occurrence: "2028-04-29", amount: 16135, method: "manual" }),
      ev("2028-04-29", 1198, { type: "updateBalance", typed: 994506 }),
      ev("2028-04-29", 1199, { type: "delete", eventIndex: 0 }),
    ],
  });
  inZones(() => {
    expectNumbers({ ...s, events: s.events.slice(0, 2) }, mo("2028-04-29", 1198), { B: 994506, Due: 48405 }, "after the balance");
    expectNumbers(s, mo("2028-04-29", 1199), { B: 994506, Due: 48405, L: 946101 }, "after the delete");
    expectNumbers(s, mo("2028-04-30", 0), { B: 994506, Due: 48405 }, "the next morning");
  });
});

test("SC-5: a refund to the card dated before a card 'set' and entered after a balance of the next month moves neither the card nor the bank (README §3 rulings, D21, D22; MR-82)", () => {
  // Seed 762764649 #50103 (Honolulu, C-5 add), shrunk: found
  // P10_delta_d22-cardRefundBeforeSetAdded.json. Worked here in USD:
  // Set up Mon Feb 1, 2027 08:00 with 1,000.00. Feb 10: TV 200.00 on the
  //   card (C 200.00). Feb 27 17:00: the card app says 150.00 is owed (a
  //   "set": C 150.00, the 50.00 less is new money). Mar 1 09:00: Update
  //   balance 900.00. Mar 1 09:01: a 50.00 refund to the card, dated Feb 27
  //   12:00, entered now.
  // Dated before the set and entered after it, a refund is cautiously in the
  //   set (README §3 ruling on sets, creditCard D7): C stays 150.00. It has
  //   no bank effect (D16, D21), and B stays the typed 900.00 (D22).
  //   L = B - C = 900.00 - 150.00 = 750.00, before and after.
  // Before the fix its result came on top of the balance's pin as bank
  //   money: B 950.00, L 800.00.
  const s = scenario({
    start: mo("2027-02-01", 480),
    openingBalance: 100000,
    events: [
      ev("2027-02-10", 600, { type: "cardSpend", amount: 20000, name: "TV", category: "Shopping", method: "manual" }),
      ev("2027-02-27", 1020, { type: "cardSet", owed: 15000 }),
      ev("2027-03-01", 540, { type: "updateBalance", typed: 90000 }),
      late(mo("2027-02-27", 720), mo("2027-03-01", 541), { type: "refund", amount: 5000, to: "card", name: "Back", method: "manual" }),
    ],
  });
  inZones(() => {
    expectNumbers({ ...s, events: s.events.slice(0, 3) }, mo("2027-03-01", 541), { B: 90000, C: 15000, L: 75000 }, "before the refund");
    expectNumbers(s, mo("2027-03-01", 541), { B: 90000, C: 15000, L: 75000 }, "after the refund");
  });
});

test("SC-6: the migration cut off part-way and finished by the next run stores what one whole run stores; the anchors are what the released app showed (README §10.2 M3, §10.5, §10.6; MR-83)", async () => {
  // Seed 762764649 #194 (C-2 interrupted, New York), shrunk to 3 events:
  // found P9_interrupted_d20-m3AnchorsChain.json. BHD (3 decimals).
  // A legacy budget: the released app, set up Tue Feb 1, 2028 14:36 with
  //   2,033.552; Side job 158.509 every week from Feb 6, by hand.
  //   Wed Mar 1 08:15: Update balance 2,194.856. Mar 1 14:54: the Feb 27
  //   Side job ticked (made after the balance, for a day before it: the
  //   released app counted it on top, M3 (a) records "not in it").
  //   Mon Mar 20 11:12: Update balance 2,373.407.
  // Version 2 first opens it Tue Apr 18 16:39 (M1-M4).
  // M3 (c): each anchor is B just after its balance as the released app
  //   showed it: Mar 1 2,194.856, Mar 20 2,373.407; B at the update
  //   2,373.407 (§10.5: unchanged).
  // §10.6: cut off after any number of its single writes (each entry is its
  //   own database write) and run again, the stored data is exactly that
  //   of one whole run. Before the fix, a run cut off after its Mar 1
  //   records anchored Mar 20 at 2,531.916 (it read the "not in it" record
  //   the whole run does not read).
  const { readFileSync } = await import("node:fs");
  const { appMigrate, appMigrateCut } = await import("./money/toApp.ts");
  const f = JSON.parse(readFileSync(new URL("./money/found/P9_interrupted_d20-m3AnchorsChain.json", import.meta.url), "utf8"));
  const s: Scenario = f.scenario;
  inZones(() => {
    const mig = mo("2028-04-18", 999);
    const rp = new AppReplay(s);
    rp.advanceTo(mo("2028-04-18", 998));
    const st0 = rp.snapshot(mo("2028-04-18", 998));
    const once = appMigrate(st0, mig);
    const anchors = once.transactions.filter((tx: any) => tx.isAdjustment).map((tx: any) => tx.balanceAnchor);
    assert.deepEqual(anchors, [2033.552, 2194.856, 2373.407], `${process.env.TZ}: the anchors`);
    assert.equal(appNumbersAt(once, mig, { most: false }).B, 2373407, "B at the update");
    const { total } = appMigrateCut(st0, mig, 0);
    for (let k = 1; k < total; k++) {
      const resumed = appMigrate(appMigrateCut(st0, mig, k).state, mig);
      assert.equal(JSON.stringify(resumed.transactions), JSON.stringify(once.transactions), `${process.env.TZ}: cut after ${k} of ${total} writes`);
      assert.equal(JSON.stringify(resumed.plan), JSON.stringify(once.plan), `${process.env.TZ}: the plan, cut after ${k}`);
    }
  });
});

// ---------------------------------------------------------------------------
// C-6 (every finding has a permanent test): a saved customer failure that no
// test replayed (tests/money/customers-found/CUST_lateTickSharePeriod.json,
// customer audit, 2026-12-17). Traced here: the same rule question as CUST-6
// (Q4, customer-outcomes.md, open), so it is written out as a rule outcome
// with both readings, as CUST-6 is.

test("CUST_lateTickSharePeriod (Q4, decided 2026-12-24): a paycheck's saving share is capped by its period's bills at the amount paid, in the app and both models (seed 20261217 #405; README §3 SaveNow; r4-7, r4-8)", async () => {
  // USD, Honolulu. Set up Wed Apr 28, 2027 09:51 with 4,133.30. Goal
  //   5,549.64. Wages 1,014.00 every Friday from Apr 30, by hand. Water
  //   323.67 on the 21st, autopay, amount varies.
  // May 21 07:10: the May 21 pay ticked 1,014.00. 07:13: Water ticked
  //   258.45 (lower; amount varies: settled in full, D10).
  // May: four paydays (7, 14, 21, 28) x 1,014.00 = 4,056.00 = SaveM
  //   (min(goal, pay)); each share 1,014.00 before its cap. Only May 21 is
  //   received (May 7 and 14 are not ticked).
  // The May 21 share is capped by its pay period's bills (May 21 - May 27:
  //   Water):
  //     Water as paid (258.45):      1,014.00 - 258.45 = 755.55 -> SaveHeld 755.55 (app)
  //     Water as scheduled (323.67): 1,014.00 - 323.67 = 690.33 -> SaveHeld 690.33 (models)
  //   A differs by the share difference only: 65.22.
  const { readFileSync } = await import("node:fs");
  const { numbersAt: modelAt } = await import("./money/model.ts");
  const { numbersAt2 } = await import("./money/model2.ts");
  const f = JSON.parse(readFileSync(new URL("./money/customers-found/CUST_lateTickSharePeriod.json", import.meta.url), "utf8"));
  const was = process.env.TZ;
  process.env.TZ = f.from.tz;
  try {
    const m = f.moment as Moment;
    const n = numbersAt(f.scenario, m);
    const a = modelAt(f.scenario, m);
    const b = numbersAt2(f.scenario, m);
    // Round 4 decision 2 (the user's, 2026-12-24; r4-1): May 7 and 14, not
    // ticked, are overdue: out of SaveM, which is now May 21 + May 28 =
    // 2,028.00 (it was 4,056.00 with all four). L does not move: Exp and
    // SaveM both drop by the same 2,028.00. SaveHeld is the capped share.
    assert.deepEqual({ SaveM: n.SaveM, SaveHeld: n.SaveHeld, B: n.B, L: n.L }, { SaveM: 202800, SaveHeld: 75555, B: 488885, L: 387485 }, "app");
    // Water as paid (258.45) since the user's ruling on Q4 (the models held
    // 690.33, the scheduled amount, before r4-7/r4-8).
    assert.equal(a.SaveHeld, 75555, "model.ts");
    assert.equal(b.SaveHeld, 75555, "model2.ts");
    assert.equal(n.A, a.A, "A: app = model.ts");
    assert.equal(b.A, a.A, "A: model2.ts = model.ts");
  } finally {
    process.env.TZ = was;
  }
});

// ---------------------------------------------------------------------------
// Open (README gap, needs the user's ruling): found by the suite, saved and
// written out, a todo until the rule is decided.

const todo = (why: string) => ({ todo: process.env.REGRESSION_STRICT ? undefined : why });

test("G-payTickAhead with D19 No: a partner's pay tick made the day before its day and synced after a balance that answered the pay 'No, not yet' is new money at the tick (seed 762764649 #75024; README D19 point 5)", todo("G-payTickAhead (README gap, triage-1): the app keeps a pay ticked before its day expected until its day is confirmed"), () => {
  // Seed 762764649 #75024 (UTC, P11 B), shrunk to 3 events: found
  // P11_B_d19-partnerPayTickAheadNo.json. USD. Set up Oct 14, 2027 14:31
  //   with 179.24; Wages 1,744.55 on the 1st and the 15th, by hand.
  // Wed Dec 1 08:52: Update balance 3,318.75; "Is Wages already in this
  //   balance?" No.
  // The partner ticks the Dec 1 Wages on their phone on Tue Nov 30 16:47
  //   (the day before), synced Fri Dec 3 16:54.
  // D19 point 5: "Answered No: the tick moves money at its own moment (pay
  //   +a)": B = 3,318.75 + 1,744.55 = 5,063.30 after the sync. The app keeps
  //   B 3,318.75 (G-payTickAhead: a pay ticked before its day stays expected
  //   until its day is confirmed), so the figures understate (cautious).
  const s = scenario({
    start: mo("2027-10-14", 871),
    openingBalance: 17924,
    pay: [{ id: "pay1", name: "Wages", amount: 174455, rhythm: { kind: "twiceMonthly", days: [1, 15] }, directDeposit: false, from: "2027-10-01" }],
    events: [
      late(mo("2027-10-01", 540), mo("2027-10-14", 871), { type: "tickPay", templateId: "pay1", occurrence: "2027-10-01", amount: 174455, method: "manual" }),
      ev("2027-12-01", 532, { type: "updateBalance", typed: 331875, sameDay: [{ templateId: "pay1", occurrence: "2027-12-01", inBalance: false }] }),
      late(mo("2027-11-30", 1007), mo("2027-12-03", 1014), { type: "tickPay", templateId: "pay1", occurrence: "2027-12-01", amount: 174455, method: "partner" }),
    ],
  });
  inZones(() => {
    expectNumbers(s, mo("2027-12-01", 532), { B: 331875 }, "after the balance");
    expectNumbers(s, mo("2027-12-03", 1014), { B: 506330 }, "after the partner's tick");
  });
});

test("P-3 with D11 at a balance: a twice-monthly pay on the 30th and 31st (Feb 28 and 29, 2028) with two people's ticks of Feb 28; the Feb 29 pay answered 'Yes' at the Feb 29 balance is stored with the balance (seed 762764649 #50469, Honolulu; README D19 points 1 and 3)", async () => {
  // Active since round 3, Part C (2026-12-21, README §8.5 Q-A / P-3): the typed
  // Feb 28 pay is a possible duplicate of the partner's tick, never linked on
  // its own to Feb 29, which stays open and is asked at the balance.
  // Seed 762764649 #50469 (C-4 stored and flip), the generated budget up to
  // the balance. Salary 2,227.64 twice a month on the 30th and 31st: in
  // February 2028 the 31st is the 29th and the 30th moves to the 28th
  // (D23 point 5, MR-47). Feb 28: the partner ticks it (2,227.74) and I type
  // it (2,227.64); the D11 question picks mine. Feb 29 13:29: Update balance
  // 5,603.33, "Is Salary (Feb 29) already in this balance?" Yes.
  // D19 point 1: Feb 29 is due on the balance's day and nothing before it
  // paid it, so it is asked; point 3: the answer is stored on the balance
  // (sameDayIn["tick-pay1-2028-02-29"] = true).
  const { generate } = await import("./money/gen.ts");
  const full = generate(762764649, 50469);
  // Up to the Feb 29 balance, found by its day and figure (round 3 D1: the
  // generator's answer events moved its index; test-changes.md D1-2).
  const upTo = full.events.findIndex((e: any) => e.body.type === "updateBalance" && e.body.typed === 560333 && e.enteredAt.day === "2028-02-29");
  assert.ok(upTo > 0, "the Feb 29 balance is generated");
  const s: Scenario = { ...full, events: full.events.slice(0, upTo + 1), checkDays: [] };
  const was = process.env.TZ;
  process.env.TZ = "Pacific/Honolulu";
  try {
    const at = mo("2028-02-29", 809);
    const st = buildAppState({ ...s, checkDays: [at] }, at);
    const bal = st.transactions.find((tx: any) => tx.isAdjustment && tx.adjustmentTo === 5603.33);
    assert.ok(bal, "the balance is stored");
    assert.equal(bal.sameDayIn?.["tick-pay1-2028-02-29"], true, "the Feb 29 answer is stored");
  } finally {
    process.env.TZ = was;
  }
});
