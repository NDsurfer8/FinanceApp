// Permanent regression tests for the user's round-4 decisions of 2026-12-24
// (docs/money-rules/decisions-needed.md, round 4; model-changes r4-1..r4-10):
//   R4-1  overdue income is in neither L nor A nor the month's saving, and is
//         shown on its own ("Pay not received yet")
//   R4-2  this month's saving is never let go because of overspending: the
//         unfunded part (SaveBehind) stays held in A; only the funded part can
//         be taken out; it lapses at month end
//   R4-3  a balance lower (or higher) than the entries say is a balance
//         adjustment, not spending, applied once
//   R4-4  "Review savings" when protected savings are more than the bank
//   R4-5  gap rulings: tick and skip of one occurrence, the newest wins
//   R4-5b a tick made after a skip, then deleted: the skip stands again
//   R4-6  a duplicate answer can be changed (round 4 decision 1)
// Each case is worked by hand, then asserted in the app and in both
// reference calculators, in four time zones.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsRound4.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appFiguresAt, appNumbersAt, buildAppState } from "./money/toApp.ts";
import { numbersAt as model1 } from "./money/model.ts";
import { numbersAt2 as model2 } from "./money/model2.ts";
import type { Event, EventBody, Moment, Numbers, Scenario } from "./money/types.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";
import { countedEntries, withDuplicateAnswer, withDupKeep } from "../src/services/duplicates.ts";
import { monthMoney } from "../src/services/monthResult.ts";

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
const scenario = (s: Partial<Scenario> & Pick<Scenario, "start" | "openingBalance">): Scenario => ({
  seed: 0,
  index: 0,
  currency: { code: "USD", digits: 2 },
  goal: 0,
  pay: [],
  bills: [],
  events: [],
  checkDays: [],
  note: "regressionsRound4",
  ...s,
});
const stateAt = (s: Scenario, at: Moment) => buildAppState({ ...s, checkDays: [at] }, at);
/** The fields asked for, the same in the app and both calculators. */
const allThree = (s: Scenario, at: Moment, want: Partial<Record<keyof Numbers, unknown>>, label: string) => {
  const pick = (n: Numbers) => Object.fromEntries(Object.keys(want).map((k) => [k, (n as any)[k]]));
  const withDay = { ...s, checkDays: [at] };
  assert.deepEqual(pick(appNumbersAt(stateAt(s, at), at, { most: false })), want, `${label}: app, ${process.env.TZ}`);
  assert.deepEqual(pick(model1(withDay, at)), want, `${label}: model.ts, ${process.env.TZ}`);
  assert.deepEqual(pick(model2(withDay, at)), want, `${label}: model2.ts, ${process.env.TZ}`);
};

const pay = (id: string, amount: number, rhythm: any) => ({ id, name: "Salary", amount, rhythm, directDeposit: false, from: "2026-12-01" }) as any;
const bill = (id: string, name: string, amount: number, day: number, autoPay = false) =>
  ({ id, name, amount, rhythm: { kind: "monthly", day }, autoPay, amountVaries: false, from: "2026-12-01" }) as any;
const START = mo("2026-11-30", 540);

// Two paychecks a month (check-by-hand cases 2 and 7): $2,000 on the 1st
// and the 15th, $100 at setup on Nov 30, rent $1,500 on the 20th; the Dec 1
// pay ticked that day. No saving.
const TWO = { start: START, openingBalance: 10000, pay: [pay("p1", 200000, { kind: "twiceMonthly", days: [1, 15] })], bills: [bill("b1", "Rent", 150000, 20)] };
const tick1 = ev("2026-12-01", 600, { type: "tickPay", templateId: "p1", occurrence: "2026-12-01", amount: 200000, method: "manual" });

test("R4-1: overdue pay (due before today, not received) is in neither Left this month nor Safe until payday, and is shown on its own (round 4 decision 2; check-by-hand case 7)", () => {
  // Dec 15 12:00, the pay due today and not ticked: not overdue yet. B =
  //   100 + 2,000 = 2,100; Exp 2,000; L = 2,100 + 2,000 − 1,500 = 2,600; A
  //   = 2,100 − 1,500 = 600 (D1: pay due today is not money in hand).
  // Dec 17 12:00, still not ticked: overdue. Exp 0; L = 2,100 − 1,500 =
  //   600 (it was 2,600 before round 4); A 600; "Pay not received yet:
  //   $2,000". P is the next on-time payday, Jan 1 (D1).
  // Ticked on Dec 18: B 4,100, L = A = 4,100 − 1,500 = 2,600.
  // Answered "No, not in this balance" at a balance on Dec 16 (P-4): its
  //   day has passed unticked, so it is overdue too (the user's answer of
  //   2026-12-24): Exp 0, L 600, shown as not received.
  // Skipped on Dec 16: neither (it did not come): L 600, nothing shown.
  inZones(() => {
    const s = scenario({ ...TWO, events: [tick1] });
    allThree(s, mo("2026-12-15", 720), { B: 210000, Exp: 200000, L: 260000, A: 60000, P: "2027-01-01" }, "due today");
    allThree(s, mo("2026-12-17", 720), { B: 210000, Exp: 0, L: 60000, A: 60000, P: "2027-01-01" }, "overdue");
    assert.equal(appFiguresAt(stateAt(s, mo("2026-12-15", 720)), mo("2026-12-15", 720)).overdueIncome, 0, "due today: nothing overdue");
    assert.equal(appFiguresAt(stateAt(s, mo("2026-12-17", 720)), mo("2026-12-17", 720)).overdueIncome, 2000, "Pay not received yet: $2,000");
    const ticked = scenario({ ...TWO, events: [tick1, ev("2026-12-18", 600, { type: "tickPay", templateId: "p1", occurrence: "2026-12-15", amount: 200000, method: "manual" })] });
    allThree(ticked, mo("2026-12-18", 720), { B: 410000, Exp: 0, L: 260000, A: 260000 }, "ticked late");
    assert.equal(appFiguresAt(stateAt(ticked, mo("2026-12-18", 720)), mo("2026-12-18", 720)).overdueIncome, 0, "ticked: the line goes");
    const no = scenario({ ...TWO, events: [tick1, ev("2026-12-16", 600, { type: "updateBalance", typed: 210000, sameDay: [{ templateId: "p1", occurrence: "2026-12-15", inBalance: false }] })] });
    allThree(no, mo("2026-12-17", 720), { B: 210000, Exp: 0, L: 60000, A: 60000 }, "answered No at a balance");
    assert.equal(appFiguresAt(stateAt(no, mo("2026-12-17", 720)), mo("2026-12-17", 720)).overdueIncome, 2000, "answered No: shown as not received");
    const skipped = scenario({ ...TWO, events: [tick1, ev("2026-12-16", 600, { type: "skip", templateId: "p1", occurrence: "2026-12-15" })] });
    allThree(skipped, mo("2026-12-17", 720), { B: 210000, Exp: 0, L: 60000, A: 60000 }, "skipped");
    assert.equal(appFiguresAt(stateAt(skipped, mo("2026-12-17", 720)), mo("2026-12-17", 720)).overdueIncome, 0, "skipped: not shown");
  });
});

test("R4-1b: overdue pay has no saving share: the month's saving is kept back from the pay received and still to come (round 4 decision 2)", () => {
  // Biweekly $2,000 from Dec 1 (Dec 1 ticked, Dec 15 late, Dec 29); phone
  //   $60 autopay Dec 10, rent $1,200 Dec 20, internet $80 Dec 26; $160 spent
  //   Dec 5 and Dec 12; saving $300 (E8, MR-03).
  // Dec 17: Dec 15 overdue. SaveM = min(300, 2,000 + 2,000) = 300, shared
  //   over Dec 1 and Dec 29: 150 each (was 100 with three paychecks).
  //   B = 2,000 − 60 − 320 = 1,620; L = 4,000 − 60 − 1,200 − 80 − 320 − 300
  //   = 2,040; A = 1,620 − 1,280 − 150 = 190.
  inZones(() => {
    const s = scenario({
      start: START,
      openingBalance: 0,
      goal: 30000,
      pay: [pay("p1", 200000, { kind: "biweekly", start: "2026-12-01" })],
      bills: [bill("b1", "Phone", 6000, 10, true), bill("b2", "Rent", 120000, 20), bill("b3", "Internet", 8000, 26)],
      events: [
        tick1,
        ev("2026-12-05", 600, { type: "spend", amount: 16000, name: "Food", category: "Food", method: "manual" }),
        ev("2026-12-12", 600, { type: "spend", amount: 16000, name: "Food", category: "Food", method: "manual" }),
      ],
    });
    allThree(s, mo("2026-12-17", 600), { B: 162000, Exp: 200000, SaveM: 30000, SaveNow: 15000, SaveHeld: 15000, SaveBehind: 0, L: 204000, A: 19000 }, "E8 Dec 17");
  });
});

// One paycheck a month (check-by-hand base): set up Nov 30 with $500;
// Salary $3,000 on the 1st (ticked), rent $1,200 on the 3rd (ticked), phone
// $60 autopay on the 10th, internet $80 on the 20th; goal $200; groceries
// $300 on Dec 5.
const ONE = {
  start: START,
  openingBalance: 50000,
  goal: 20000,
  pay: [pay("p1", 300000, { kind: "monthly", day: 1 })],
  bills: [bill("b1", "Rent", 120000, 3), bill("b2", "Phone", 6000, 10, true), bill("b3", "Internet", 8000, 20)],
};
const BASE = [
  ev("2026-12-01", 600, { type: "tickPay", templateId: "p1", occurrence: "2026-12-01", amount: 300000, method: "manual" }),
  ev("2026-12-03", 600, { type: "tickBill", templateId: "b1", occurrence: "2026-12-03", amount: 120000, method: "manual" }),
  ev("2026-12-05", 600, { type: "spend", amount: 30000, name: "Groceries", category: "Food", method: "manual" }),
];
const LAPTOP = ev("2026-12-08", 600, { type: "spend", amount: 250000, name: "Laptop", category: "Shopping", method: "manual" });
const AT = mo("2026-12-16", 720);

test("R4-2: overspending never lets this month's saving go: the unfunded part stays held in A, is never in the Savings total, and lapses at month end (round 4 decision 3; check-by-hand case 8)", () => {
  // Laptop $2,500 on Dec 8. Dec 16: B = 500 + 3,000 − 1,200 − 60 − 300 −
  //   2,500 = −560. L = −560 − 80 − 200 = −840. The saving's share of the
  //   Dec 1 pay is 200; no money covers it: SaveNow (funded) 0, SaveBehind
  //   (unfunded) 200. A = −560 − 80 − 200 = −840, Short 840 (it was −640:
  //   the saving was let go). Savings total = max(S, 0) + SaveHeld = 0:
  //   nothing can be taken out.
  // Jan 1 09:00, the new month before its pay: Dec kept min(200, max(result,
  //   0)) = 0, so nothing became protected savings and no unfunded saving
  //   is carried: SaveBehind 0, S 0.
  // A TV of $1,500 instead: B = 440, A before saving = 440 − 80 = 360 ≥ 200:
  //   the saving is funded, SaveHeld 200, SaveBehind 0, A = L = 160.
  inZones(() => {
    const s = scenario({ ...ONE, events: [...BASE, LAPTOP] });
    allThree(s, AT, { B: -56000, L: -84000, SaveM: 20000, SaveNow: 0, SaveHeld: 0, SaveBehind: 20000, A: -84000, Short: 84000 }, "overspent");
    const f = appFiguresAt(stateAt(s, AT), AT);
    assert.equal(f.savingsTotal, 0, "the unfunded saving is not in the Savings total (can't be taken out)");
    assert.equal(f.savingBehind, 200, "Savings: $200 of it isn't covered yet");
    allThree(s, mo("2027-01-01", 540), { B: -56000, S: 0, SaveBehind: 0 }, "the month after");
    const tv = scenario({ ...ONE, events: [...BASE, ev("2026-12-08", 600, { type: "spend", amount: 150000, name: "TV", category: "Shopping", method: "manual" })] });
    allThree(tv, AT, { B: 44000, SaveNow: 20000, SaveHeld: 20000, SaveBehind: 0, L: 16000, A: 16000 }, "funded");
  });
});

test("R4-3: a balance lower or higher than the entries say is a balance adjustment, not spending, counted once (round 4 decision 4; D22; check-by-hand case 10)", () => {
  // Expected on Dec 15: 1,940. Typed $1,840: B 1,840; L = 1,660 − 100 =
  //   1,560; A 1,560. Typed $2,040: B 2,040; L = A = 1,760. Either way the
  //   month's spending (Spent) stays $300 + $1,200 + $60 = $1,560: the
  //   difference is an adjustment, named "Balance adjustment", and is in no
  //   spending total.
  inZones(() => {
    for (const [typed, B, L] of [[184000, 184000, 156000], [204000, 204000, 176000]] as const) {
      const s = scenario({ ...ONE, events: [...BASE, ev("2026-12-15", 600, { type: "updateBalance", typed, sameDay: [] })] });
      allThree(s, AT, { B, L, A: L }, `typed ${typed}`);
      const st = stateAt(s, AT);
      // The Dec 15 balance's adjustment (setup's opening balance is its own).
      const dec15 = new Date(2026, 11, 15).getTime();
      const adj = st.transactions.filter((tx: any) => tx.isAdjustment && Number(tx.amount) !== 0 && Number(tx.date) >= dec15);
      assert.equal(adj.length, 1, "one adjustment");
      assert.equal(adj[0].description, "Balance adjustment");
      const now = new Date(2026, 11, 16, 12);
      const spent = monthMoney(st.transactions, st.recurringTransactions, 2026, 11, now).spent;
      const without = stateAt(scenario({ ...ONE, events: BASE }), AT);
      assert.equal(spent, monthMoney(without.transactions, without.recurringTransactions, 2026, 11, now).spent, "Spent does not count the adjustment");
      // Read twice: the same (worked out when read, D22: once).
      assert.deepEqual(appNumbersAt(st, AT, { most: false }).L, L);
    }
  });
});

test("R4-4: 'Review savings' when protected savings are more than the bank; nothing is lowered (round 4 decision 5)", () => {
  // $300 moved into savings on Dec 6, then the laptop: B −560, S 300 > 0 =
  //   max(B, 0): the notice shows. S stays 300 (never lowered on its own);
  //   the shortfall is shown in full: L = A = −560 − 80 − 300 − 200 = −1,140.
  // Without the laptop: B 1,940 > 300: no notice.
  inZones(() => {
    const s = scenario({ ...ONE, events: [...BASE, ev("2026-12-06", 600, { type: "moveToSavings", amount: 30000 }), LAPTOP] });
    allThree(s, AT, { B: -56000, S: 30000, L: -114000, A: -114000 }, "savings above the bank");
    assert.equal(appFiguresAt(stateAt(s, AT), AT).reviewSavings, true, "Review savings shown");
    const fine = scenario({ ...ONE, events: [...BASE, ev("2026-12-06", 600, { type: "moveToSavings", amount: 30000 })] });
    assert.equal(appFiguresAt(stateAt(fine, AT), AT).reviewSavings, false, "no notice");
  });
});

test("R4-5: a tick and a skip of the same occurrence: the newest action wins (the user's ruling on gap #4378, 2026-12-24)", () => {
  // Dec 15 pay ticked at 10:00, then skipped at 11:40: the skip wins, no pay
  //   (B 2,100, L = A = 600). Skipped at 10:00, then ticked at 11:40: the
  //   tick wins (B 4,100, L = A = 2,600).
  inZones(() => {
    const tick15 = (minute: number) => ev("2026-12-15", minute, { type: "tickPay", templateId: "p1", occurrence: "2026-12-15", amount: 200000, method: "manual" });
    const skip15 = (minute: number) => ev("2026-12-15", minute, { type: "skip", templateId: "p1", occurrence: "2026-12-15" });
    allThree(scenario({ ...TWO, events: [tick1, tick15(600), skip15(700)] }), mo("2026-12-15", 900), { B: 210000, Rcv: 200000, L: 60000, A: 60000 }, "tick, then skip");
    allThree(scenario({ ...TWO, events: [tick1, skip15(600), tick15(700)] }), mo("2026-12-15", 900), { B: 410000, Rcv: 400000, L: 260000, A: 260000 }, "skip, then tick");
  });
});

test("R4-5b: a tick made after a skip, then deleted: the skip is the newest action again (gap #4378 with P3 add-then-delete; found P3_addThenDelete_tickAfterSkipDeleted-*)", () => {
  // Dec 12: Rent's Dec 20 occurrence skipped at 10:00. By hand at 15:00,
  //   skipped: B = 100 + 2,000 = 2,100; Due 0; L = 2,100 + the Dec 15 pay
  //   2,000 = 4,100; A = 2,100 (nothing due before payday).
  // Ticked at 11:40 (newer than the skip, so it counts): B = 600, L = 2,600,
  //   A = 600. That tick deleted at 12:00: as if never made, the skip stands
  //   again (before the fix the app had Rent due again: Due 1,500, L 2,600).
  // Two ticks after the skip, both deleted: skipped again. The skip deleted
  //   instead of the tick: the tick stands.
  inZones(() => {
    const skip20 = ev("2026-12-12", 600, { type: "skip", templateId: "b1", occurrence: "2026-12-20" });
    const tick20 = (minute: number) => ev("2026-12-12", minute, { type: "tickBill", templateId: "b1", occurrence: "2026-12-20", amount: 150000, method: "manual" });
    const del = (minute: number, eventIndex: number) => ev("2026-12-12", minute, { type: "delete", eventIndex });
    const AT = mo("2026-12-12", 900);
    const skipped = { B: 210000, Due: 0, L: 410000, A: 210000 };
    const paid = { B: 60000, Due: 0, L: 260000, A: 60000 };
    allThree(scenario({ ...TWO, events: [tick1, skip20] }), AT, skipped, "skip only");
    allThree(scenario({ ...TWO, events: [tick1, skip20, tick20(700)] }), AT, paid, "skip, then tick");
    allThree(scenario({ ...TWO, events: [tick1, skip20, tick20(700), del(720, 2)] }), AT, skipped, "skip, tick, the tick deleted");
    allThree(scenario({ ...TWO, events: [tick1, skip20, tick20(700), tick20(710), del(720, 2), del(730, 3)] }), AT, skipped, "skip, two ticks, both deleted");
    allThree(scenario({ ...TWO, events: [tick1, skip20, tick20(700), del(720, 1)] }), AT, paid, "skip, tick, the skip deleted");
    allThree(scenario({ ...TWO, events: [tick1, skip20, tick20(700), del(720, 2), tick20(740)] }), AT, paid, "skip, tick deleted, ticked again");
  });
});

test("R4-6: a duplicate answer can be changed: Same one ⇄ Different, and the amount chosen (round 4 decision 1: reviewable and correctable)", () => {
  // Salary $3,000 ticked; the same pay typed again, $3,010. "Same one", no
  // amount chosen: the smaller ($3,000) counts once. Changed to "$3,010 is
  // right": $3,010 counts once. Changed to "Different": both count.
  const tick = { id: "t1", type: "income", amount: 3000, recurringTransactionId: "p1", paidFor: "2026-12-01", date: 1, createdAt: 1, userId: "me" };
  const typed = { id: "t2", type: "income", amount: 3010, date: 2, createdAt: 2, userId: "me", dupOf: "t1", dupKind: "tick" };
  const total = (list: any[]) => countedEntries(list).reduce((sum: number, tx: any) => sum + (Number(tx.amount) || 0), 0);
  const same = withDuplicateAnswer(typed, "same", tick, 10);
  assert.equal(total([tick, same]), 3000, "Same one, not chosen: the smaller");
  const chosen = withDupKeep(same, "this", 20);
  assert.equal(total([tick, chosen]), 3010, "changed: $3,010 chosen");
  const { dupKeep: _k, dupKeptAt: _a, ...unkept } = chosen;
  const different = withDuplicateAnswer(unkept, "different", tick, 30);
  assert.equal(different.dupChangedAt, 30, "the change is recorded");
  assert.equal(total([tick, different]), 6010, "changed to Different: two pays");
  const back = withDuplicateAnswer(different, "same", tick, 40);
  assert.equal(total([tick, back]), 3000, "changed back to Same one: one pay");
});
