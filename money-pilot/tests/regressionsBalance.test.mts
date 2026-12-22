// Regression tests of the fix-balance stage (round 2, 2026-12-17): the
// typed balance is authoritative at its moment and its correction is worked
// out when read (README D22, MR-25, validation-report class E), and the pay,
// bills and entries due on a balance's own day follow the answer to
// "Already in this balance?" (D19). Each was found by the property run
// (seed 20261216; P10 and P11) or by hand while fixing, shrunk, and its
// expected figures worked out by hand from README.md in whole minor units
// (the arithmetic is in the comment above each assertion). None is taken
// from the app or from a reference model.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import type { Event, EventBody, Moment, Numbers, Scenario } from "./money/types.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";

afterEach(() => setIncomeConfirmedFrom(null));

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
  note: "regressionsBalance",
  ...s,
});
type Key = keyof Numbers;
const numbersAt = (s: Scenario, at: Moment) =>
  appNumbersAt(buildAppState({ ...s, checkDays: s.checkDays.length ? s.checkDays : [at] }, at), at, { most: false });
const expectNumbers = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const n = numbersAt(s, at);
  assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]])), want, `${label} at ${at.day} ${at.minute}`);
};

// ------------------------------------------------------------------ D22

test("D22 / D7 (seed 20261216 #8, shrunk): a late pay tick made days after a balance, for a day before it, leaves B at the typed figure", () => {
  // Set up Sun Dec 5, 2027 10:10 with 3,078.39. Pay 1,272.85 weekly from
  // Thu Dec 9 (waits for a tick). Mon Dec 20 12:53: balance typed 4,513.34.
  // Thu Dec 23 07:31: the Dec 16 pay ticked (made after the balance, for a
  // day before it, unanswered: pay is cautiously inside it, D7).
  //   Before: B = 451334. Exp = Dec 9, 16 (late), 23 (today), 30 =
  //   4 x 127285 = 509140; corrections(Dec) = 451334; L = 509140 + 451334 =
  //   960474.
  //   After: B = 451334 (inside: the correction takes it back out). Rcv
  //   127285, Exp 3 x 127285 = 381855, corrections 451334 - 127285 =
  //   324049; L = 127285 + 381855 + 324049 = 833189.
  //   (The app counted the tick on top: B 578619.)
  // README §8.5 P-4 (approved 2026-12-21; test-changes.md D1-1): the Dec 20
  // balance asks about the late Dec 9 and Dec 16 pay ("Already in this
  // balance?"), left unanswered: both are in question, not expected.
  //   Before: B = 451334; Exp = Dec 23 (today), 30 = 2 x 127285 = 254570;
  //   L = B + Exp = 451334 + 254570 = 705904.
  //   After: the Dec 16 tick, unanswered, is cautiously inside (D19 point 5):
  //   B = 451334, Rcv 127285, Exp 254570 (Dec 9 still in question);
  //   L = B + Exp = 705904.
  const s = scenario({
    start: mo("2027-12-05", 610),
    openingBalance: 307839,
    pay: [{ id: "pay1", name: "Paycheck", amount: 127285, rhythm: { kind: "weekly", start: "2027-12-09" }, directDeposit: false, from: "2027-12-05" }],
    events: [
      ev("2027-12-20", 773, { type: "updateBalance", typed: 451334 }),
      late(mo("2027-12-16", 388), mo("2027-12-23", 451), { type: "tickPay", templateId: "pay1", occurrence: "2027-12-16", amount: 127285, method: "manual" }),
    ],
  });
  expectNumbers(s, mo("2027-12-23", 450), { B: 451334, L: 705904 }, "before the tick");
  expectNumbers(s, mo("2027-12-23", 452), { B: 451334, Rcv: 127285, L: 705904 }, "after the tick");
});

test("D22 / D7 (seed 20261216 #79, shrunk): a tick made next month for a pay due before a month-end balance leaves B at the typed figure", () => {
  // GBP. Set up Mon Mar 1, 2027 10:31 with -201.47; wages 2,012.50 every two
  // weeks from Mar 1 (waits for a tick; Mar 1 ticked at setup). Wed Mar 31
  // 20:48: balance typed -1,895.98. Fri Apr 2 06:18: the Mar 29 pay ticked
  // (made after the balance, for a day before it: cautiously inside it).
  //   B = -189598 before and after: nothing else moved money after the
  //   balance (the next pay is Apr 12). (The app counted the tick, dated
  //   Apr 2, on top: B 11652.)
  const s = scenario({
    currency: { code: "GBP", digits: 2 },
    start: mo("2027-03-01", 631),
    openingBalance: -20147,
    pay: [{ id: "pay1", name: "Wages", amount: 201250, rhythm: { kind: "biweekly", start: "2027-03-01" }, directDeposit: false, from: "2027-03-01" }],
    events: [
      late(mo("2027-03-01", 601), mo("2027-03-01", 631), { type: "tickPay", templateId: "pay1", occurrence: "2027-03-01", amount: 201250, method: "manual" }),
      ev("2027-03-31", 1248, { type: "updateBalance", typed: -189598 }),
      late(mo("2027-04-02", 366), mo("2027-04-02", 378), { type: "tickPay", templateId: "pay1", occurrence: "2027-03-29", amount: 201250, method: "manual" }),
    ],
  });
  expectNumbers(s, mo("2027-04-02", 377), { B: -189598 }, "before the tick");
  expectNumbers(s, mo("2027-04-02", 379), { B: -189598 }, "after the tick");
});

test("D22 (seed 20261216 #5, shrunk): deleting last month's spending after this month's balance moves R by it; B and L stay", () => {
  // Set up Wed Aug 12, 2026 12:53 with 5,536.82. Aug 25: cinema 70.99.
  // Tue Sep 1 12:39: balance typed 2,575.77. Fri Sep 4 12:06: the cinema
  // deleted. Goal 0, nothing repeating.
  //   Before: R = result(Aug) + corrections(Aug) = -7099 + 553682 = 546583;
  //     correction(Sep) = 257577 - 546583 = -289006; L = -289006 + 546583 =
  //     257577; B = 257577.
  //   After: R = 0 + 553682 = 553682 (moved by +7099: Aug's spending history
  //     changed); correction(Sep) = 257577 - 553682 = -296105; L = 257577;
  //     B = 257577. (The app kept R at 546583.)
  const s = scenario({
    start: mo("2026-08-12", 773),
    openingBalance: 553682,
    events: [
      late(mo("2026-08-25", 1187), mo("2026-08-25", 1218), { type: "spend", amount: 7099, name: "Cinema", category: "Entertainment", method: "manual" }),
      ev("2026-09-01", 759, { type: "updateBalance", typed: 257577 }),
      ev("2026-09-04", 726, { type: "delete", eventIndex: 0 }),
    ],
  });
  expectNumbers(s, mo("2026-09-04", 725), { B: 257577, R: 546583, L: 257577 }, "before the delete");
  expectNumbers(s, mo("2026-09-04", 727), { B: 257577, R: 553682, L: 257577 }, "after the delete");
});

test("D22 / D7 (seed 20261216 #268, shrunk): a late pay typed in Quick add after a balance is linked to its day, inside the balance", () => {
  // JPY. Set up Tue Nov 7, 2028 14:06 with 762,282; salary 452,503 every two
  // weeks from Sun Nov 12 (waits for a tick): Nov 12, 26, Dec 10, 24.
  // Mon Dec 25 09:42: balance typed 769,804. Thu Dec 28 08:40: "Salary
  // 452503" typed in Quick add; D10 links it to the Dec 24 occurrence (its
  // money moved Dec 24, before the balance: pay, unanswered, is cautiously
  // inside it, D7).
  //   B = 769804 before and after. (The app dated its money Dec 28, after
  //   the balance, and counted it on top: B 1222307.)
  const s = scenario({
    currency: { code: "JPY", digits: 0 },
    start: mo("2028-11-07", 846),
    openingBalance: 762282,
    pay: [{ id: "pay1", name: "Salary", amount: 452503, rhythm: { kind: "biweekly", start: "2028-11-12" }, directDeposit: false, from: "2028-11-07" }],
    events: [
      ev("2028-12-25", 582, { type: "updateBalance", typed: 769804 }),
      late(mo("2028-12-28", 375), mo("2028-12-28", 520), { type: "tickPay", templateId: "pay1", occurrence: "2028-12-24", amount: 452503, method: "quickAdd" }),
    ],
  });
  expectNumbers(s, mo("2028-12-28", 519), { B: 769804 }, "before");
  expectNumbers(s, mo("2028-12-28", 521), { B: 769804 }, "after");
});

test("D19 / D22 (seed 20261216 #223, shrunk): a balance deleted takes its 'already paid' answer with it; the bill ticked later is paid once", () => {
  // KRW. Set up Tue Feb 29, 2028 07:09 with 5,348,193; phone 184,931 monthly
  // on the 1st (by hand). Sat Apr 1 15:31: balance typed 697,633, the phone
  // answered "already in this balance". Mon Apr 3 12:03: that balance
  // deleted. Thu Apr 6 15:54: the Apr 1 phone ticked.
  //   With the balance gone, nothing says the phone was paid: Apr 6 15:53
  //   B = 5348193 (setup's figure: the Mar 1 and Apr 1 phone bills are not
  //   ticked, still due, D8), and the Apr 6 tick takes 184931 from B.
  //   B after - B before = -184931. (The app kept the answer's tick, so
  //   the phone was already taken off and the later tick added nothing.)
  const s = scenario({
    currency: { code: "KRW", digits: 0 },
    start: mo("2028-02-29", 429),
    openingBalance: 5348193,
    bills: [{ id: "bill5", name: "Phone", amount: 184931, rhythm: { kind: "monthly", day: 1 }, autoPay: false, amountVaries: false, from: "2028-02-29" }],
    events: [
      ev("2028-04-01", 931, { type: "updateBalance", typed: 697633, sameDay: [{ templateId: "bill5", occurrence: "2028-04-01", inBalance: true }] }),
      ev("2028-04-03", 723, { type: "delete", eventIndex: 0 }),
      late(mo("2028-04-01", 536), mo("2028-04-06", 954), { type: "tickBill", templateId: "bill5", occurrence: "2028-04-01", amount: 184931, method: "manual" }),
    ],
  });
  const before = numbersAt(s, mo("2028-04-06", 953)).B;
  const after = numbersAt(s, mo("2028-04-06", 955)).B;
  assert.equal(before, 5348193, "B with the balance deleted: setup's figure, nothing paid since");
  assert.equal(after - before, -184931, "the tick pays the phone once");
});

// ------------------------------------------------------------------ D19

/**
 * Set up Tue Dec 1, 2026 07:00 with 1,000.00; nothing repeating, goal 0.
 * Thu Dec 3 12:00: 300.00 "Tax return" entered ahead (Quick add) for Thu
 * Dec 10. Dec 10 09:00: Update balance (K1), asked "Already in this
 * balance?" about the tax return (README D19 point 1: income entered ahead
 * for that day). Dec 10 15:00: the tax return confirmed (300.00).
 */
const taxReturn = (typed: number, answer: boolean | undefined, confirm = true): Scenario =>
  scenario({
    start: mo("2026-12-01", 420),
    openingBalance: 100000,
    events: [
      late(mo("2026-12-10", 720), mo("2026-12-03", 720), { type: "income", amount: 30000, name: "Tax return", method: "quickAdd" }),
      ev("2026-12-10", 540, { type: "updateBalance", typed, ...(answer === undefined ? {} : { sameDay: [{ eventIndex: 0, inBalance: answer }] }) }),
      ...(confirm ? [ev("2026-12-10", 900, { type: "confirmIncome", eventIndex: 0, amount: 30000 })] : []),
    ],
  });

test("D19 (seed 20261216 #13, shrunk): income entered ahead for the balance's day, answered 'not yet', is new money when confirmed", () => {
  // Typed 1,000.00, answered No: still to come.
  //   Before: B 100000; Exp 30000; corrections(Dec) = 100000 + 0; L = 30000
  //     + 100000 = 130000.
  //   After the confirmation: B 130000 (new money); Rcv 30000; Exp 0; L
  //     130000. (The app read it as inside the balance: B stayed 100000.)
  const s = taxReturn(100000, false);
  expectNumbers(s, mo("2026-12-10", 541), { B: 100000, Exp: 30000, L: 130000 }, "before the confirmation");
  expectNumbers(s, mo("2026-12-10", 901), { B: 130000, Rcv: 30000, Exp: 0, L: 130000 }, "after the confirmation");
});

test("D19: income entered ahead for the balance's day, answered Yes, is received inside the typed figure", () => {
  // Typed 1,300.00, answered Yes: received Dec 10, inside K1.
  //   B 130000; Rcv 30000; Exp 0; correction(K1) = 130000 - (100000 +
  //   30000) = 0; L = 30000 + 100000 = 130000.
  expectNumbers(taxReturn(130000, true, false), mo("2026-12-10", 541), { B: 130000, Rcv: 30000, Exp: 0, L: 130000 });
});

test("D19 point 4: income entered ahead for the balance's day, unanswered, is 'in question': not counted twice when confirmed", () => {
  // Typed 1,300.00 (it had come), no answer: in question, not received and
  // not still to come. corrections(Dec) = 100000 + (130000 - 100000) = 130000
  // (the correction holds its money); L = 0 + 0 + 130000 = 130000; B 130000.
  // Confirmed at 15:00, no answer: it has arrived (Rcv 30000) and is
  // cautiously inside K1 (D19 point 5): B 130000, L 130000.
  const s = taxReturn(130000, undefined);
  expectNumbers(s, mo("2026-12-10", 541), { B: 130000, Rcv: 0, Exp: 0, L: 130000 }, "before the confirmation");
  expectNumbers(s, mo("2026-12-10", 901), { B: 130000, Rcv: 30000, Exp: 0, L: 130000 }, "after the confirmation");
});

test("D19 point 5 (seed 20261216 #93, shrunk): pay answered Yes, then the same pay typed in Quick add, counts once", () => {
  // Set up Tue Dec 1, 2026 07:00 with 1,000.00. Pay 2,000.00 monthly on the
  // 10th (waits for a tick). Thu Dec 10 09:00: balance typed 3,000.00, the
  // pay answered "already in this balance". 11:00: "Pay 2000" typed in
  // Quick add (D10 links it to the open occurrence: the answer's tick is
  // that answer, not a payment of its own, so the typed one replaces it).
  //   B = 300000 before and after; Rcv 200000; L = 200000 + 100000 = 300000.
  //   (The app counted the typed pay on top: B 500000.)
  const s = scenario({
    start: mo("2026-12-01", 420),
    openingBalance: 100000,
    pay: [{ id: "pay", name: "Pay", amount: 200000, rhythm: { kind: "monthly", day: 10 }, directDeposit: false, from: "2026-12-01" }],
    events: [
      ev("2026-12-10", 540, { type: "updateBalance", typed: 300000, sameDay: [{ templateId: "pay", occurrence: "2026-12-10", inBalance: true }] }),
      ev("2026-12-10", 660, { type: "tickPay", templateId: "pay", occurrence: "2026-12-10", amount: 200000, method: "quickAdd" }),
    ],
  });
  expectNumbers(s, mo("2026-12-10", 541), { B: 300000, Rcv: 200000, L: 300000 }, "after the balance");
  expectNumbers(s, mo("2026-12-10", 661), { B: 300000, Rcv: 200000, L: 300000 }, "after the typed pay");
});

test("D19 (seed 20261216 #29, shrunk): spending entered ahead for the balance's day, answered 'not yet', leaves the bank at the end of that day", () => {
  // Set up Tue Dec 1, 2026 07:00 with 1,000.00. Thu Dec 3: rent 200.00
  // typed ahead for Thu Dec 10. Dec 10 09:00: balance typed 1,000.00, the
  // rent answered "not yet in this balance" (README D19 point 2: it lowers
  // B at the end of Dec 10).
  //   Dec 10 09:01: B = 100000 (the typed figure, D22); Due 20000 (still to
  //   pay); L = corrections(Dec) 100000 - 20000 = 80000.
  //   Fri Dec 11 09:00: B = 100000 - 20000 = 80000; Due 0; L 80000.
  //   (The app read it as inside the balance: B stayed 100000.)
  // Answered Yes instead (typed 800.00, the rent already out): B 80000 from
  // the balance on, L 80000.
  const rent = (typed: number, answer: boolean): Scenario =>
    scenario({
      start: mo("2026-12-01", 420),
      openingBalance: 100000,
      events: [
        late(mo("2026-12-10", 720), mo("2026-12-03", 720), { type: "spend", amount: 20000, name: "Rent", category: "Housing", method: "manual" }),
        ev("2026-12-10", 540, { type: "updateBalance", typed, sameDay: [{ eventIndex: 0, inBalance: answer }] }),
      ],
    });
  expectNumbers(rent(100000, false), mo("2026-12-10", 541), { B: 100000, Due: 20000, L: 80000 }, "No");
  expectNumbers(rent(100000, false), mo("2026-12-11", 540), { B: 80000, Due: 0, L: 80000 }, "No, next day");
  expectNumbers(rent(80000, true), mo("2026-12-10", 541), { B: 80000, L: 80000 }, "Yes");
  expectNumbers(rent(80000, true), mo("2026-12-11", 540), { B: 80000, L: 80000 }, "Yes, next day");
});
