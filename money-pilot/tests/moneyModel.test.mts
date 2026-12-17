// Hand-worked checks of the independent reference model (tests/money/model.ts).
// Every expected value is worked by hand from docs/money-rules/README.md, in
// minor units, in the comments next to it. Every nums() call also checks
// balance checks M and H, L against its §4.1 definition (checkL) and the §6
// identity for L − A (checkSixIdentity).
import { test } from "node:test";
import assert from "node:assert/strict";
import { occurrences, numbersAt, numbersFrom, replay, checkM, checkH, checkL, checkSixIdentity, planL, savingsTotal } from "./money/model.ts";
import type { Scenario, Event, EventBody, EntryMethod, Moment, Numbers, PayTemplate, BillTemplate, Rhythm } from "./money/types.ts";

const at = (day: string, minute = 720): Moment => ({ day, minute });
const ev = (day: string, body: EventBody, entered: Moment = at(day)): Event => ({ at: at(day), enteredAt: entered, body });
const spend = (amount: number): EventBody => ({ type: "spend", amount, name: "x", category: "Food", method: "manual" });
const cardSpend = (amount: number): EventBody => ({ type: "cardSpend", amount, name: "x", category: "Food", method: "manual" });
const pay = (id: string, amount: number, rhythm: Rhythm, directDeposit = false, from = "2026-12-01"): PayTemplate => ({
  id, name: id, amount, rhythm, directDeposit, from,
});
const bill = (id: string, amount: number, rhythm: Rhythm, extra: Partial<BillTemplate> = {}): BillTemplate => ({
  id, name: id, amount, rhythm, autoPay: false, amountVaries: false, from: "2026-12-01", ...extra,
});
const scen = (p: Partial<Scenario>): Scenario => ({
  seed: 0, index: 0, currency: { code: "USD", digits: 2 }, start: at("2026-12-01", 540),
  openingBalance: 100000, goal: 0, pay: [], bills: [], events: [], checkDays: [], ...p,
});
/** The numbers at a moment + both balance checks, checkL and the §6 identity. */
function nums(s: Scenario, m: Moment): Numbers {
  const st = replay(s, m);
  const n = numbersFrom(st);
  assert.equal(checkM(n), 0, `check M fails at ${m.day}: ${JSON.stringify(n)}`);
  assert.equal(checkH(n), 0, `check H fails at ${m.day}`);
  assert.equal(checkL(n, st), 0, `L differs from its §4.1 definition at ${m.day}: ${JSON.stringify(planL(st))}`);
  assert.equal(checkSixIdentity(n), 0, `§6 L − A identity fails at ${m.day}`);
  assert.equal(n.Short, Math.max(0, -n.A));
  assert.equal(n.most, Math.max(0, Math.min(n.L, n.A)));
  return n;
}
const pick = <T extends object>(n: T, ...keys: (keyof T)[]) => Object.fromEntries(keys.map((k) => [k, n[k]]));

// ---------------------------------------------------------------- rhythms

test("1. monthly on the 31st clamps to month end, Feb 2028 is a leap year", () => {
  const t = { rhythm: { kind: "monthly", day: 31 } as Rhythm, from: "2028-01-01" };
  assert.deepEqual(occurrences(t, "2028-01-01", "2028-04-30"), ["2028-01-31", "2028-02-29", "2028-03-31", "2028-04-30"]);
  // 2027 is a common year: Feb 28
  assert.deepEqual(occurrences({ ...t, from: "2027-02-01" }, "2027-02-01", "2027-02-28"), ["2027-02-28"]);
});

test("2. twice monthly: clamps, and same-day collision moves the earlier one back a day", () => {
  const r = (a: number, b: number) => ({ rhythm: { kind: "twiceMonthly", days: [a, b] } as Rhythm, from: "2027-01-01" });
  // [15, 31] in Feb 2027: 15th and 28th; in Feb 2028: 15th and 29th
  assert.deepEqual(occurrences(r(15, 31), "2027-02-01", "2027-02-28"), ["2027-02-15", "2027-02-28"]);
  assert.deepEqual(occurrences(r(15, 31), "2028-02-01", "2028-02-29"), ["2028-02-15", "2028-02-29"]);
  // [29, 30] in Feb 2027: both clamp to 28 -> earlier moves to 27
  assert.deepEqual(occurrences(r(29, 30), "2027-02-01", "2027-02-28"), ["2027-02-27", "2027-02-28"]);
  // [30, 31] in Feb 2028: both clamp to 29 -> 28 and 29; March keeps 30 and 31
  assert.deepEqual(occurrences(r(30, 31), "2028-02-01", "2028-03-31"), ["2028-02-28", "2028-02-29", "2028-03-30", "2028-03-31"]);
});

test("3. weekly counts whole days across Dec -> Jan", () => {
  const t = { rhythm: { kind: "weekly", start: "2026-12-28" } as Rhythm, from: "2026-12-01" };
  // 12-28, +7 = 01-04, 01-11, 01-18 (01-25 is past the range)
  assert.deepEqual(occurrences(t, "2026-12-20", "2027-01-20"), ["2026-12-28", "2027-01-04", "2027-01-11", "2027-01-18"]);
  // from mid-range: Dec 1 start -> 1, 8, 15, 22, 29; window Dec 10..25 -> 15, 22
  const t2 = { rhythm: { kind: "weekly", start: "2026-12-01" } as Rhythm, from: "2026-12-01" };
  assert.deepEqual(occurrences(t2, "2026-12-10", "2026-12-25"), ["2026-12-15", "2026-12-22"]);
});

test("4. every two weeks respects template.from; across Feb 2028", () => {
  const t = { rhythm: { kind: "biweekly", start: "2027-02-12" } as Rhythm, from: "2027-02-01" };
  assert.deepEqual(occurrences(t, "2027-02-01", "2027-03-31"), ["2027-02-12", "2027-02-26", "2027-03-12", "2027-03-26"]);
  assert.deepEqual(occurrences({ ...t, from: "2027-02-20" }, "2027-02-01", "2027-03-31"), ["2027-02-26", "2027-03-12", "2027-03-26"]);
  // 2028-02-17 + 14 = 2028-03-02 (Feb 2028 has 29 days: 17 + 14 = 31 -> Mar 2)
  const t3 = { rhythm: { kind: "biweekly", start: "2028-02-03" } as Rhythm, from: "2028-01-01" };
  assert.deepEqual(occurrences(t3, "2028-02-01", "2028-03-05"), ["2028-02-03", "2028-02-17", "2028-03-02"]);
});

// ---------------------------------------------------------------- basics

test("5. spending only: B, L, A, P = 1st of next month with no pay", () => {
  const s = scen({ events: [ev("2026-12-05", spend(2500))] });
  const n = nums(s, at("2026-12-10"));
  // B = 100000 − 2500; corrections(Dec) = 97500 − (−2500) = 100000; L = 100000 − 2500
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "Due", "C", "L", "A", "P", "H", "DueBeforeP", "Ahead", "most", "runOut"), {
    B: 97500, Rcv: 0, Exp: 0, Due: 0, C: 0, L: 97500, A: 97500, P: "2027-01-01", H: "2027-01-01",
    DueBeforeP: 0, Ahead: 0, most: 97500, runOut: null,
  });
  assert.equal(n.cash.length, 22); // Dec 10 .. Dec 31
});

const payRent = () =>
  scen({
    pay: [pay("job", 300000, { kind: "monthly", day: 15 })],
    bills: [bill("rent", 150000, { kind: "monthly", day: 20 })],
  });

test("6. pay expected later in the month: in L, not in A", () => {
  const n = nums(payRent(), at("2026-12-10"));
  // P = Dec 15, H = max(Jan 15, Jan 15). cash: Dec10-14 100000; Dec15 400000; Dec20 250000 -> A = 100000
  // L = Exp 300000 + corr 100000 − Due 150000 = 250000; most = min(250000, 100000)
  assert.deepEqual(pick(n, "B", "Exp", "Due", "L", "P", "H", "DueBeforeP", "Ahead", "A", "most"), {
    B: 100000, Exp: 300000, Due: 150000, L: 250000, P: "2026-12-15", H: "2027-01-15",
    DueBeforeP: 0, Ahead: 0, A: 100000, most: 100000,
  });
});

test("7. D1: pay due today and not ticked is not money in hand; P moves to the next payday", () => {
  const n = nums(payRent(), at("2026-12-15"));
  // P = Jan 15, H = max(Jan 15, Feb 15) = Feb 15. cash: Dec15-19 100000; Dec20 −50000; Jan15 +300000 -> 250000; Jan20 100000
  // DueBeforeP = Dec 20 rent 150000; Ahead = max(0, −150000 − min(150000, 0)) = 0; A = 100000 − 150000 = −50000
  assert.deepEqual(pick(n, "Exp", "P", "H", "DueBeforeP", "Ahead", "A", "Short", "most", "runOut", "L"), {
    Exp: 300000, P: "2027-01-15", H: "2027-02-15", DueBeforeP: 150000, Ahead: 0, A: -50000, Short: 50000,
    most: 0, runOut: "2026-12-20", L: 250000,
  });
});

test("8. D1: late pay (two days after its day, unticked) still is not counted", () => {
  const n = nums(payRent(), at("2026-12-17"));
  assert.deepEqual(pick(n, "Exp", "P", "A", "Short"), { Exp: 300000, P: "2027-01-15", A: -50000, Short: 50000 });
});

test("9. ticking the pay on its day makes it money in hand", () => {
  const s = payRent();
  s.events.push(ev("2026-12-15", { type: "tickPay", templateId: "job", occurrence: "2026-12-15", amount: 300000, method: "manual" }, at("2026-12-15", 600)));
  const n = nums(s, at("2026-12-15"));
  // B = 400000; cash: Dec15-19 400000; Dec20 250000; Jan15 550000; Jan20 400000 -> A = 250000
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "Due", "L", "P", "H", "DueBeforeP", "A", "most"), {
    B: 400000, Rcv: 300000, Exp: 0, Due: 150000, L: 250000, P: "2027-01-15", H: "2027-02-15",
    DueBeforeP: 150000, A: 250000, most: 250000,
  });
});

test("10. D2: protection crosses month end; Ahead holds next month's rent before it", () => {
  const s = scen({
    openingBalance: 50000,
    pay: [pay("job", 200000, { kind: "monthly", day: 28 })],
    bills: [bill("rent", 230000, { kind: "monthly", day: 2 }, { from: "2027-01-01" })],
  });
  const n = nums(s, at("2026-12-20"));
  // P = Dec 28, H = Jan 28. cash: ..Dec27 50000; Dec28 250000; Jan2 20000 -> Ahead = 50000 − 20000 = 30000, A = 20000
  // L (December plan) = Exp 200000 + corr 50000 = 250000 (January rent is not in December's Due)
  assert.deepEqual(pick(n, "P", "H", "DueBeforeP", "Ahead", "A", "L", "Due", "most"), {
    P: "2026-12-28", H: "2027-01-28", DueBeforeP: 0, Ahead: 30000, A: 20000, L: 250000, Due: 0, most: 20000,
  });
});

test("11. Ahead is a running total over every later deadline", () => {
  const s = scen({
    openingBalance: 30000,
    pay: [pay("job", 100000, { kind: "monthly", day: 28 })],
    bills: [
      bill("a", 80000, { kind: "monthly", day: 3 }, { from: "2027-01-01" }),
      bill("b", 50000, { kind: "monthly", day: 10 }, { from: "2027-01-01" }),
      bill("c", 10000, { kind: "monthly", day: 20 }, { from: "2027-01-01" }),
    ],
  });
  const n = nums(s, at("2026-12-20"));
  // cash: ..Dec27 30000; Dec28 130000; Jan3 50000; Jan10 0; Jan20 −10000 (H = Jan 28)
  // Ahead = 30000 − (−10000) = 40000; A = −10000; first negative day Jan 20
  assert.deepEqual(pick(n, "Ahead", "A", "Short", "runOut"), { Ahead: 40000, A: -10000, Short: 10000, runOut: "2027-01-20" });
  assert.deepEqual(n.cash.find((c) => c.day === "2027-01-10"), { day: "2027-01-10", amount: 0 });
});

test("12. Feb 2028: pay on the 31st falls on Feb 29; H crosses into March", () => {
  const s = scen({
    start: at("2028-02-01", 540),
    pay: [pay("job", 100000, { kind: "monthly", day: 31 }, false, "2028-02-01")],
  });
  const n = nums(s, at("2028-02-20"));
  // P = 2028-02-29; H = max(first payday >= Mar 1 = Mar 31, after P = Mar 31); cash Feb 20 .. Mar 30 = 10 + 30 days
  assert.deepEqual(pick(n, "P", "H", "Exp", "L", "A"), { P: "2028-02-29", H: "2028-03-31", Exp: 100000, L: 200000, A: 100000 });
  assert.equal(n.cash.length, 40);
});

// ---------------------------------------------------------------- bills

const rentOnly = (extra: Partial<BillTemplate> = {}) =>
  scen({ openingBalance: 200000, bills: [bill("rent", 100000, { kind: "monthly", day: 5 }, extra)] });
const tickRent = (amount: number, entered = at("2026-12-05"), method: EntryMethod = "manual", day = "2026-12-05"): Event =>
  ev(day, { type: "tickBill", templateId: "rent", occurrence: "2026-12-05", amount, method }, entered);

test("13. bill due today, not ticked: still to pay and held now", () => {
  const n = nums(rentOnly(), at("2026-12-05"));
  // Due 100000; DueBeforeP (P = Jan 1) 100000; A = 200000 − 100000; L = 200000 − 100000
  assert.deepEqual(pick(n, "B", "Due", "DueBeforeP", "A", "L"), { B: 200000, Due: 100000, DueBeforeP: 100000, A: 100000, L: 100000 });
});

test("14. D10: a partial payment leaves the rest due", () => {
  const s = rentOnly();
  s.events.push(tickRent(60000));
  const n = nums(s, at("2026-12-10"));
  // B = 140000; Due = 40000 rest; L = corr 200000 − paid 60000 − Due 40000 = 100000; A = 140000 − 40000
  assert.deepEqual(pick(n, "B", "Due", "L", "A"), { B: 140000, Due: 40000, L: 100000, A: 100000 });
});

test("15. D10: amount varies -> a lower payment settles the bill", () => {
  const s = rentOnly({ amountVaries: true });
  s.events.push(tickRent(60000));
  const n = nums(s, at("2026-12-10"));
  assert.deepEqual(pick(n, "B", "Due", "L", "A"), { B: 140000, Due: 0, L: 140000, A: 140000 });
});

test("16. D11: partners tick with different amounts: cautious (bill: the larger) until answered", () => {
  const s = rentOnly();
  s.events.push(tickRent(100000, at("2026-12-05", 600)), tickRent(90000, at("2026-12-05", 660), "partner"));
  const n = nums(s, at("2026-12-06"));
  // Ruling (D11): the ticks disagree, so until answered the bill counts the larger, 100000:
  // B = 200000 − 100000 = 100000; Due 0; L = corr 200000 − paid 100000 = 100000
  assert.deepEqual(pick(n, "B", "Due", "L"), { B: 100000, Due: 0, L: 100000 });
  // answered: the 90000 tick (index 1) is right -> paid 90000, B 110000, rest 10000 due,
  // L = 200000 − 90000 − 10000 = 100000
  s.events.push(ev("2026-12-06", { type: "tickConflictIs", eventIndex: 1 }, at("2026-12-06", 800)));
  assert.deepEqual(pick(nums(s, at("2026-12-06", 900)), "B", "Due", "L"), { B: 110000, Due: 10000, L: 100000 });
});

test("17. spending entered for a later day is in Due and in cash on its day only", () => {
  const s = scen({ events: [ev("2026-12-20", spend(20000), at("2026-12-10"))] });
  const n = nums(s, at("2026-12-12"));
  // B unchanged 100000; Due 20000; L 80000; cash: Dec12-19 100000, Dec20.. 80000 -> A = 80000
  assert.deepEqual(pick(n, "B", "Due", "L", "A", "DueBeforeP"), { B: 100000, Due: 20000, L: 80000, A: 80000, DueBeforeP: 20000 });
  assert.equal(n.cash[0].amount, 100000);
});

// ---------------------------------------------------------------- card

test("18. card purchase then payment: payment is a transfer, not spending", () => {
  const s = scen({ events: [ev("2026-12-03", cardSpend(30000)), ev("2026-12-06", { type: "cardPayment", amount: 30000 })] });
  // Dec 5: C = 30000, B = 100000, L = 100000 − 30000, A = 100000 − 30000
  assert.deepEqual(pick(nums(s, at("2026-12-05")), "B", "C", "L", "A"), { B: 100000, C: 30000, L: 70000, A: 70000 });
  // Dec 7: C = 0, B = 70000, L = corr 100000 − purchase 30000 = 70000, A = 70000
  assert.deepEqual(pick(nums(s, at("2026-12-07")), "B", "C", "L", "A"), { B: 70000, C: 0, L: 70000, A: 70000 });
});

test("19. D15: excess card payment is cautious until answered; 'credit' makes C negative", () => {
  const s = scen({ events: [ev("2026-12-03", cardSpend(30000)), ev("2026-12-06", { type: "cardPayment", amount: 50000 })] });
  // unanswered: extra 20000 = older balance paid; C = 0; B = 50000; L = 100000 − 30000 − 20000
  assert.deepEqual(pick(nums(s, at("2026-12-07")), "B", "C", "L", "A"), { B: 50000, C: 0, L: 50000, A: 50000 });
  const older = structuredClone(s);
  older.events.push(ev("2026-12-07", { type: "cardExcessIs", answer: "olderBalance" }, at("2026-12-07", 780)));
  assert.deepEqual(pick(nums(older, at("2026-12-07", 840)), "B", "C", "L", "A"), { B: 50000, C: 0, L: 50000, A: 50000 });
  s.events.push(ev("2026-12-07", { type: "cardExcessIs", answer: "credit" }, at("2026-12-07", 780)));
  // credit: C = −20000; L = 100000 − 30000 = 70000; A = 50000 − max(C,0) = 50000 (credit is not cash); most = 50000
  assert.deepEqual(pick(nums(s, at("2026-12-07", 840)), "B", "C", "L", "A", "most"), { B: 50000, C: -20000, L: 70000, A: 50000, most: 50000 });
});

test("20. D16: card refund lowers C, beyond what is owed it is a credit", () => {
  const refundCard = (amount: number): EventBody => ({ type: "refund", amount, to: "card", name: "x", method: "manual" });
  const s = scen({ events: [ev("2026-12-03", cardSpend(30000)), ev("2026-12-04", refundCard(10000))] });
  // C = 20000; L = 100000 − 30000 + 10000 = 80000; A = 100000 − 20000
  assert.deepEqual(pick(nums(s, at("2026-12-05")), "B", "C", "L", "A"), { B: 100000, C: 20000, L: 80000, A: 80000 });
  const s2 = scen({ events: [ev("2026-12-03", cardSpend(30000)), ev("2026-12-04", refundCard(40000))] });
  // C = −10000; L = 100000 − 30000 + 40000 = 110000; A = 100000; most = 100000
  assert.deepEqual(pick(nums(s2, at("2026-12-05")), "C", "L", "A", "most"), { C: -10000, L: 110000, A: 100000, most: 100000 });
});

test("21. D16: a bank refund resolves the shortfall first", () => {
  const s = scen({ openingBalance: 50000, bills: [bill("rent", 80000, { kind: "monthly", day: 20 })] });
  // Dec 10: A = 50000 − 80000 = −30000; L = −30000; runs out Dec 20
  assert.deepEqual(pick(nums(s, at("2026-12-10")), "A", "Short", "L", "most", "runOut"), {
    A: -30000, Short: 30000, L: -30000, most: 0, runOut: "2026-12-20",
  });
  s.events.push(ev("2026-12-11", { type: "refund", amount: 40000, to: "bank", name: "x", method: "manual" }));
  // B = 90000; A = 10000; L = 10000; nothing runs out
  assert.deepEqual(pick(nums(s, at("2026-12-12")), "B", "A", "Short", "L", "most", "runOut"), {
    B: 90000, A: 10000, Short: 0, L: 10000, most: 10000, runOut: null,
  });
});

// ---------------------------------------------------------------- savings

test("22. move into savings and take out", () => {
  const s = scen({ events: [ev("2026-12-03", { type: "moveToSavings", amount: 20000 }), ev("2026-12-06", { type: "takeFromSavings", amount: 5000 })] });
  // Dec 5: S 20000, L 80000, B 100000, A 80000
  assert.deepEqual(pick(nums(s, at("2026-12-05")), "B", "S", "L", "A"), { B: 100000, S: 20000, L: 80000, A: 80000 });
  // Dec 7: S 15000, L 85000, A 85000
  assert.deepEqual(pick(nums(s, at("2026-12-07")), "B", "S", "L", "A"), { B: 100000, S: 15000, L: 85000, A: 85000 });
});

const savingPlan = () =>
  scen({
    goal: 50000,
    pay: [pay("job", 300000, { kind: "monthly", day: 10 })],
    events: [ev("2026-12-10", { type: "tickPay", templateId: "job", occurrence: "2026-12-10", amount: 300000, method: "manual" })],
  });

test("23. this month's saving is held once the pay is in", () => {
  const n = nums(savingPlan(), at("2026-12-12"));
  // SaveM = min(50000, 300000); share = 50000 × 300000 / 300000; L = 300000 + 100000 − 50000
  // A = 400000 − SaveHeld 50000. Jan 10 pay nets 250000 after its share; no dip -> Ahead 0
  assert.deepEqual(pick(n, "B", "Rcv", "SaveM", "SaveNow", "SaveHeld", "L", "A", "P", "H"), {
    B: 400000, Rcv: 300000, SaveM: 50000, SaveNow: 50000, SaveHeld: 50000, L: 350000, A: 350000,
    P: "2027-01-10", H: "2027-02-10",
  });
});

test("24. taking out this month's saving: S < 0 and SaveHeld shrinks", () => {
  const s = savingPlan();
  s.events.push(ev("2026-12-13", { type: "takeFromSavings", amount: 30000 }));
  const n = nums(s, at("2026-12-14"));
  // S = −30000; SaveHeld = max(0, 50000 − 30000) = 20000; L = 350000 + 30000; A = 400000 − 20000
  assert.deepEqual(pick(n, "S", "SaveNow", "SaveHeld", "L", "A"), { S: -30000, SaveNow: 50000, SaveHeld: 20000, L: 380000, A: 380000 });
});

test("25. month end: kept saving goes to S, the rest rolls over as R (Dec -> Jan)", () => {
  const s = savingPlan();
  s.events.push(ev("2026-12-20", spend(100000)));
  const st = replay(s, at("2027-01-05"));
  // Dec result = 300000 − 100000 = 200000; kept = min(50000, 200000); corrections(Dec) = 100000
  // R = 200000 + 100000 − 50000 = 250000; S = 50000
  assert.deepEqual(pick(st.finished[0], "result", "kept", "corrections", "R", "S"), {
    result: 200000, kept: 50000, corrections: 100000, R: 250000, S: 50000,
  });
  const n = nums(s, at("2027-01-05"));
  // Jan: Rcv 0, Exp 300000, SaveM 50000; L = 300000 − 50000 + 250000 = 500000; B = 300000
  // A = 300000 − S 50000 = 250000; P = Jan 10; H = Feb 10
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "SaveM", "SaveNow", "R", "S", "L", "A", "most", "P", "H"), {
    B: 300000, Rcv: 0, Exp: 300000, SaveM: 50000, SaveNow: 0, R: 250000, S: 50000, L: 500000, A: 250000,
    most: 250000, P: "2027-01-10", H: "2027-02-10",
  });
});

test("26. D18: set savings to an amount moves the difference to R, B unchanged", () => {
  const s = scen({ events: [ev("2026-12-03", { type: "moveToSavings", amount: 30000 }), ev("2026-12-05", { type: "setSavings", amount: 10000 })] });
  const n = nums(s, at("2026-12-06"));
  // S 30000 -> 10000; R += 20000; L = 100000 − 30000 + 20000 = 90000; A = 100000 − 10000
  assert.deepEqual(pick(n, "B", "S", "R", "L", "A"), { B: 100000, S: 10000, R: 20000, L: 90000, A: 90000 });
});

// ---------------------------------------------------------------- balances

test("27. D7: an entry dated before a balance but made after it is cautious until answered", () => {
  const s = scen({
    events: [
      ev("2026-12-10", { type: "updateBalance", typed: 80000 }),
      ev("2026-12-09", spend(5000), at("2026-12-11", 600)), // index 1
    ],
  });
  // unanswered: spending lowers B: 80000 − 5000; L = corr 80000 − 5000 = 75000 (corr = B − flow = 75000 + 5000)
  assert.deepEqual(pick(nums(s, at("2026-12-11", 660)), "B", "L"), { B: 75000, L: 75000 });
  s.events.push(ev("2026-12-11", { type: "wasInBalance", eventIndex: 1, answer: true }, at("2026-12-11", 700)));
  // "Yes": the correction absorbs it: B = 80000; L = corr 85000 − 5000 = 80000
  assert.deepEqual(pick(nums(s, at("2026-12-11", 710)), "B", "L"), { B: 80000, L: 80000 });
});

test("28. D7: income dated before a balance but made after it is assumed already in", () => {
  const inc: EventBody = { type: "income", amount: 7000, name: "gift", method: "manual" };
  const s = scen({ events: [ev("2026-12-10", { type: "updateBalance", typed: 80000 }), ev("2026-12-09", inc, at("2026-12-11"))] });
  // B = 80000; Rcv 7000; L = 7000 + corr (80000 − 7000) = 80000
  assert.deepEqual(pick(nums(s, at("2026-12-12")), "B", "Rcv", "L"), { B: 80000, Rcv: 7000, L: 80000 });
  s.events.push(ev("2026-12-12", { type: "wasInBalance", eventIndex: 1, answer: false }, at("2026-12-12", 800)));
  assert.deepEqual(pick(nums(s, at("2026-12-12", 900)), "B", "L"), { B: 87000, L: 87000 });
});

test("29. D14: an unconfirmed automatic-only month holds its positive result as U until a balance", () => {
  const s = scen({
    pay: [pay("job", 200000, { kind: "monthly", day: 5 }, true)],
    bills: [bill("loan", 50000, { kind: "monthly", day: 8 }, { autoPay: true })],
    events: [ev("2026-12-12", spend(10000))],
  });
  // Dec (counted): result = 200000 − 50000 − 10000 = 140000; corr 100000 -> R 240000 (goal 0).
  // Jan has only automatic entries and no later balance: the Jan 5 deposit is NOT dropped,
  // B keeps it; Jan's result 200000 − 50000 = 150000 > 0 is held as U.
  // Feb 3: B = 240000 + 150000 = 390000; Exp = Feb 5 deposit 200000; Due = Feb 8 autopay 50000
  // L = 200000 − 50000 + R 240000 = 390000 (U is not in L)
  // cash: base = 390000 − U 150000 = 240000; Feb 5 +200000; Feb 8 −50000 -> A = 240000
  // check M: 390000 + 200000 = 390000 + 50000 + 0 + 0 + 0 + 150000
  const n = nums(s, at("2027-02-03"));
  assert.deepEqual(pick(n, "B", "R", "S", "U", "Exp", "Due", "L", "A", "P"), {
    B: 390000, R: 240000, S: 0, U: 150000, Exp: 200000, Due: 50000, L: 390000, A: 240000, P: "2027-02-05",
  });
  // A balance typed Feb 2 reconciles January: it counts and U is released into R; B = 385000
  s.events.push(ev("2027-02-02", { type: "updateBalance", typed: 385000 }));
  const n2 = nums(s, at("2027-02-03"));
  // Jan result 150000 -> R = 240000 + 150000 = 390000; corr(Feb) = 385000 − 390000 = −5000
  // L = 200000 − 50000 − 5000 + 390000 = 535000
  assert.deepEqual(pick(n2, "B", "R", "U", "L"), { B: 385000, R: 390000, U: 0, L: 535000 });
});

test("30. D7: a late tick of pay due before a later balance doesn't raise B (the $4,800 case)", () => {
  const s = scen({
    openingBalance: 27900,
    pay: [pay("A", 140000, { kind: "monthly", day: 16 })],
    events: [
      ev("2026-12-16", { type: "updateBalance", typed: 507900 }, at("2026-12-16", 600)),
      ev("2026-12-16", { type: "tickPay", templateId: "A", occurrence: "2026-12-16", amount: 480000, method: "manual" }, at("2026-12-16", 660)),
    ],
  });
  // money date = due day (before the balance), made after it: income assumed already in -> B = 507900
  // Rcv 480000; corr = 507900 − 480000 = 27900 (no drift); L = 480000 + 27900 = 507900
  assert.deepEqual(pick(nums(s, at("2026-12-16", 700)), "B", "Rcv", "Exp", "L", "A"), {
    B: 507900, Rcv: 480000, Exp: 0, L: 507900, A: 507900,
  });
});

// ---------------------------------------------------------------- currencies

test("31. JPY (0 digits): saving share rounds half away from zero to whole yen", () => {
  const s = scen({
    currency: { code: "JPY", digits: 0 },
    openingBalance: 50000,
    goal: 10001,
    pay: [pay("job", 33333, { kind: "twiceMonthly", days: [10, 25] })],
    events: [ev("2026-12-10", { type: "tickPay", templateId: "job", occurrence: "2026-12-10", amount: 33333, method: "manual" })],
  });
  const n = nums(s, at("2026-12-12"));
  // SaveM = min(10001, 66666); share = 10001 × 33333 / 66666 = 5000.5 -> 5001
  // L = 33333 + 33333 + 50000 − 10001 = 106665; A = 83333 − 5001 = 78332
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "SaveM", "SaveNow", "SaveHeld", "L", "A", "P", "H"), {
    B: 83333, Rcv: 33333, Exp: 33333, SaveM: 10001, SaveNow: 5001, SaveHeld: 5001, L: 106665, A: 78332,
    P: "2026-12-25", H: "2027-01-10",
  });
});

test("32. KWD (3 digits): fils add up exactly", () => {
  const s = scen({
    currency: { code: "KWD", digits: 3 },
    openingBalance: 1234567,
    events: [ev("2026-12-02", spend(333)), ev("2026-12-03", spend(333)), ev("2026-12-04", spend(334)), ev("2026-12-04", cardSpend(1))],
  });
  const n = nums(s, at("2026-12-05"));
  // B = 1234567 − 1000; C = 1; L = 1234567 − 1000 − 1; A = 1233567 − 1
  assert.deepEqual(pick(n, "B", "C", "L", "A"), { B: 1233567, C: 1, L: 1233566, A: 1233566 });
});

test("33. events entered after the moment don't exist yet; deleting leaves no trace", () => {
  const s = scen({ events: [ev("2026-12-05", spend(2500), at("2026-12-08")), ev("2026-12-09", { type: "delete", eventIndex: 0 })] });
  assert.equal(nums(s, at("2026-12-07")).B, 100000); // not entered yet
  assert.equal(nums(s, at("2026-12-08", 800)).B, 97500);
  assert.deepEqual(pick(nums(s, at("2026-12-10")), "B", "L"), { B: 100000, L: 100000 });
});

test("34. D1: pay ticked early arrives that day and settles the occurrence", () => {
  const s = payRent();
  s.events.push(ev("2026-12-13", { type: "tickPay", templateId: "job", occurrence: "2026-12-15", amount: 300000, method: "manual" }));
  const n = nums(s, at("2026-12-13"));
  // received Dec 13: B 400000, Exp 0, P skips the settled Dec 15 -> Jan 15; H = Feb 15
  // cash: Dec13-19 400000; Dec20 250000; Jan15 550000; Jan20 400000 -> A = 250000
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "P", "A", "L"), { B: 400000, Rcv: 300000, Exp: 0, P: "2027-01-15", A: 250000, L: 250000 });
});

test("35. §10 legacy months: a positive result is protected savings; LB bridges the update month", () => {
  const s = savingPlan();
  s.rolloverFrom = "2027-01";
  s.events.push(ev("2026-12-20", spend(100000)));
  const n = nums(s, at("2027-01-05"));
  // Dec (legacy): v = result 200000 + corr 100000 − moves 0 = 300000 > 0 -> S = 300000, R = 0
  // Jan is the update month and no payday has come yet: LB = min(legacy 300000, S 300000) = 300000
  // L = Exp 300000 − SaveM 50000 + R 0 = 250000; B = 300000
  // cash = 300000 − S 300000 + LB 300000 = 300000 (Jan 10 pay nets 250000 later) -> A = 300000
  // most = min(250000, 300000); check H: 300000 = 300000 + 0 + 0 + 0 + 0 + 300000 + 0 − 300000
  assert.deepEqual(pick(n, "B", "R", "S", "LB", "L", "A", "most"), {
    B: 300000, R: 0, S: 300000, LB: 300000, L: 250000, A: 300000, most: 250000,
  });
  // From the first payday received after rolloverFrom, LB = 0 and S is never cash again.
  s.events.push(ev("2027-01-10", { type: "tickPay", templateId: "job", occurrence: "2027-01-10", amount: 300000, method: "manual" }));
  const n2 = nums(s, at("2027-01-12"));
  // B = 600000; SaveNow = 50000 (share of 300000 of 300000); A = 600000 − 50000 − S 300000 = 250000
  assert.deepEqual(pick(n2, "B", "LB", "SaveHeld", "L", "A"), { B: 600000, LB: 0, SaveHeld: 50000, L: 250000, A: 250000 });
});

// ------------------------------------------- rules as of the first framework run

const tickPayEv = (id: string, occ: string, amount: number, day = occ, entered: Moment = at(day), method: EntryMethod = "manual"): Event =>
  ev(day, { type: "tickPay", templateId: id, occurrence: occ, amount, method }, entered);

test("36. month end: R = result + corrections − net moves − kept; S = kept + net moves", () => {
  const s = savingPlan(); // opening 100000, goal 50000, pay 300000 ticked Dec 10
  s.events.push(
    ev("2026-12-15", { type: "moveToSavings", amount: 20000 }),
    ev("2026-12-18", { type: "takeFromSavings", amount: 5000 }),
    ev("2026-12-20", spend(100000)),
    // before it, B = 100000 + 300000 − 100000 = 300000; the bank shows 270000: correction −30000
    ev("2026-12-28", { type: "updateBalance", typed: 270000 }),
  );
  // Dec: result = 300000 − 100000 = 200000; corrections = 100000 (opening) − 30000 = 70000
  // net moves = 20000 − 5000 = 15000; kept = min(50000, 200000) = 50000
  // R = 200000 + 70000 − 15000 − 50000 = 205000; S = 50000 + 15000 = 65000 (R + S = B = 270000)
  assert.deepEqual(pick(replay(s, at("2027-01-05")).finished[0], "result", "corrections", "movesNet", "kept", "R", "S"), {
    result: 200000, corrections: 70000, movesNet: 15000, kept: 50000, R: 205000, S: 65000,
  });
  // Jan 5: L = Exp 300000 − SaveM 50000 + R 205000 = 455000; A = 270000 − S 65000 = 205000
  // check M: 270000 + 300000 = 455000 + 0 + 50000 + 65000
  assert.deepEqual(pick(nums(s, at("2027-01-05")), "B", "R", "S", "L", "A"), { B: 270000, R: 205000, S: 65000, L: 455000, A: 205000 });
});

test("37. §10 legacy rule with moves and take-outs: v = result + corr − net moves (E3)", () => {
  // E3a: a move into savings in a legacy month
  const a = scen({
    openingBalance: 0, rolloverFrom: "2027-01",
    pay: [pay("job", 100000, { kind: "monthly", day: 5 })],
    events: [tickPayEv("job", "2026-12-05", 100000), ev("2026-12-10", { type: "moveToSavings", amount: 20000 })],
  });
  // Dec: result 100000, corr 0, net moves 20000 -> v = 80000 > 0 -> S = 80000 + Moved 20000 = 100000, R = 0
  // Jan 2: B = 100000; LB = min(100000, 100000); A = 100000 − S 100000 + LB 100000 = 100000
  // L = Exp 100000 − SaveM 0 + R 0 = 100000
  assert.deepEqual(pick(nums(a, at("2027-01-02")), "B", "S", "R", "LB", "L", "A"), {
    B: 100000, S: 100000, R: 0, LB: 100000, L: 100000, A: 100000,
  });
  // E3b: a take-out in a legacy month that is never spent goes back to savings
  const b = scen({
    start: at("2026-11-01", 540), openingBalance: 0, rolloverFrom: "2027-01",
    events: [
      ev("2026-11-05", { type: "income", amount: 100000, name: "gig", method: "manual" }),
      ev("2026-12-10", { type: "takeFromSavings", amount: 30000 }),
    ],
  });
  // Nov: v = 100000 -> S 100000. Dec: result 0, net moves −30000 -> v = 30000 -> S = 100000 + 30000 − 30000
  // Jan 2: S 100000, R 0, B 100000; LB = 100000; A = 100000; L = 0 (no income planned, R 0)
  assert.deepEqual(pick(nums(b, at("2027-01-02")), "B", "S", "R", "LB", "L", "A"), {
    B: 100000, S: 100000, R: 0, LB: 100000, L: 0, A: 100000,
  });
});

test("38. §10 LB: a move in the update month is new savings; a take-out uses legacy savings first", () => {
  const s = savingPlan();
  s.rolloverFrom = "2027-01";
  s.events.push(ev("2026-12-20", spend(100000)), ev("2027-01-06", { type: "moveToSavings", amount: 10000 }));
  // legacy S = 300000 (test 35). Jan 7: S = 310000; LB = min(300000, 310000) = 300000
  // A = 300000 − 310000 + 300000 = 290000; L = 300000 − 50000 − 10000 = 240000
  // check M: 300000 + 300000 = 240000 + 0 + 50000 + 310000; check H: 300000 = 290000 + 310000 − 300000
  assert.deepEqual(pick(nums(s, at("2027-01-07")), "S", "LB", "A", "L"), { S: 310000, LB: 300000, A: 290000, L: 240000 });
  s.events.push(ev("2027-01-08", { type: "takeFromSavings", amount: 40000 }));
  // Jan 8: S = 270000; LB = min(300000, 270000) = 270000; A = 300000 − 270000 + 270000 = 300000
  // L = 240000 + 40000 = 280000; check M: 600000 = 280000 + 50000 + 270000
  assert.deepEqual(pick(nums(s, at("2027-01-08")), "S", "LB", "A", "L"), { S: 270000, LB: 270000, A: 300000, L: 280000 });
});

test("39. D14: U is never savings; a negative automatic-only month counts in R", () => {
  const s = scen({
    goal: 30000,
    pay: [pay("job", 200000, { kind: "monthly", day: 5 }, true)],
    bills: [bill("loan", 50000, { kind: "monthly", day: 8 }, { autoPay: true })],
    events: [ev("2026-12-12", spend(10000))],
  });
  // Dec: result 140000, kept min(30000, 140000) = 30000; R = 140000 + 100000 − 30000 = 210000; S = 30000
  // Jan (unconfirmed): +150000 held as U, nothing kept. Feb 3: B = 390000
  // SaveM(Feb) = min(30000, 200000) = 30000; L = 200000 − 50000 − 30000 + 210000 = 330000
  // cash = 390000 − S 30000 − U 150000 = 210000; Feb 5 +170000 (net of share 30000); Feb 8 −50000 -> A = 210000
  // check M: 390000 + 200000 = 330000 + 50000 + 30000 + 30000 + 0 + 150000
  assert.deepEqual(pick(nums(s, at("2027-02-03")), "B", "R", "S", "U", "SaveM", "L", "A"), {
    B: 390000, R: 210000, S: 30000, U: 150000, SaveM: 30000, L: 330000, A: 210000,
  });
  const neg = scen({ bills: [bill("loan", 50000, { kind: "monthly", day: 8 }, { autoPay: true })], events: [ev("2026-12-12", spend(10000))] });
  // Dec: result −60000, corr 100000 -> R 40000. Jan (autopay only): −50000 -> R = −10000, U = 0
  // Feb 3: B = −10000; L = −Due 50000 + R −10000 = −60000; cash: −10000, Feb 8 −60000 -> A = −60000
  assert.deepEqual(pick(nums(neg, at("2027-02-03")), "B", "R", "U", "L", "A", "runOut"), {
    B: -10000, R: -10000, U: 0, L: -60000, A: -60000, runOut: "overdrawn",
  });
});

test("40. ruling: a card purchase before card tracking began is bank spending, not in C", () => {
  const s = scen({
    start: at("2026-11-01", 540),
    events: [ev("2026-11-20", cardSpend(20000)), ev("2026-12-05", cardSpend(10000))],
  });
  // Nov 25: B = 100000 − 20000 = 80000; C 0; L = 80000; A = 80000
  assert.deepEqual(pick(nums(s, at("2026-11-25")), "B", "C", "L", "A"), { B: 80000, C: 0, L: 80000, A: 80000 });
  // Dec 6: Nov result −20000 + corr 100000 -> R 80000; the Dec 5 purchase is on the card: C 10000
  // L = R 80000 − card purchases 10000 = 70000; A = 80000 − 10000 = 70000
  assert.deepEqual(pick(nums(s, at("2026-12-06")), "B", "C", "R", "L", "A"), { B: 80000, C: 10000, R: 80000, L: 70000, A: 70000 });
});

test("41. ruling: pay and bills before the first day of use are history, direct deposit or ticked (E4)", () => {
  const mk = (directDeposit: boolean) =>
    scen({
      start: at("2026-12-16", 540), openingBalance: 250000, goal: 30000,
      pay: [pay("job", 200000, { kind: "monthly", day: 1 }, directDeposit)],
      bills: [bill("rent", 100000, { kind: "monthly", day: 5 })],
      events: directDeposit
        ? []
        : [
            ev("2026-12-16", { type: "tickPay", templateId: "job", occurrence: "2026-12-01", amount: 200000, method: "manual" }, at("2026-12-16", 540)),
            ev("2026-12-16", { type: "tickBill", templateId: "rent", occurrence: "2026-12-05", amount: 100000, method: "manual" }, at("2026-12-16", 540)),
          ],
    });
  // Dec 1 pay and Dec 5 rent are in the opening balance: Rcv 0, Exp 0, SaveM 0, Due 0, L 250000.
  // P = Jan 1, H = Feb 1: Jan 1 +200000 − share 30000 = 170000; Jan 5 −100000 -> no dip; A = 250000
  const want = { B: 250000, Rcv: 0, Exp: 0, SaveM: 0, SaveNow: 0, Due: 0, L: 250000, A: 250000, Ahead: 0 };
  const keys = Object.keys(want) as (keyof Numbers)[];
  assert.deepEqual(pick(nums(mk(true), at("2026-12-17")), ...keys), want);
  assert.deepEqual(pick(nums(mk(false), at("2026-12-17")), ...keys), want);
});

test("42. ruling: a card set raising C is older debt; one lowering C is new money", () => {
  const s = scen({ events: [ev("2026-12-03", cardSpend(30000)), ev("2026-12-05", { type: "cardSet", owed: 50000 })] });
  // set raises C 30000 -> 50000: 20000 older debt, lowers L and the result, not spending
  // L = 100000 − 30000 − 20000 = 50000; A = 100000 − 50000
  assert.deepEqual(pick(nums(s, at("2026-12-06")), "B", "C", "L", "A"), { B: 100000, C: 50000, L: 50000, A: 50000 });
  s.events.push(ev("2026-12-07", { type: "cardSet", owed: 40000 }));
  // set lowers C 50000 -> 40000: 10000 new money. L = 50000 + 10000 = 60000; A = 100000 − 40000
  assert.deepEqual(pick(nums(s, at("2026-12-08")), "B", "C", "L", "A"), { B: 100000, C: 40000, L: 60000, A: 60000 });
  // Dec result = −30000 purchases − (20000 − 10000) set changes = −40000 (Jan 2: R = 100000 − 40000)
  assert.deepEqual(pick(replay(s, at("2027-01-02")).finished[0], "result", "cardPurchases", "cardSetAdjust", "R"), {
    result: -40000, cardPurchases: 30000, cardSetAdjust: 10000, R: 60000,
  });
});

test("43. ruling: a card purchase dated before a set but entered after it is not in the set until answered", () => {
  const s = scen({
    events: [
      ev("2026-12-10", { type: "cardSet", owed: 50000 }), // index 0, Dec 10 12:00
      ev("2026-12-09", cardSpend(8000), at("2026-12-11", 600)), // index 1, entered after the set
    ],
  });
  // cautious: the purchase comes on top of the set: set adjust 50000 − 0, then C = 58000
  // L = 100000 − 8000 − 50000 = 42000; A = 100000 − 58000
  assert.deepEqual(pick(nums(s, at("2026-12-11", 700)), "C", "L", "A"), { C: 58000, L: 42000, A: 42000 });
  s.events.push(ev("2026-12-11", { type: "wasInBalance", eventIndex: 1, answer: true }, at("2026-12-11", 800)));
  // "Yes, it was in the set": C 8000 then set 50000 (adjust 42000); L = 100000 − 8000 − 42000 = 50000
  assert.deepEqual(pick(nums(s, at("2026-12-11", 900)), "C", "L", "A"), { C: 50000, L: 50000, A: 50000 });
});

test("44. ruling: an occurrence received early does not set P (E8)", () => {
  const s = payRent();
  s.events.push(tickPayEv("job", "2026-12-15", 300000, "2026-12-13"));
  // P = Jan 15 (Dec 15 is settled), H = Feb 15; Dec 20 rent is before P: DueBeforeP 150000
  // from P: Jan 15 +300000, Jan 20 −150000 -> no dip, Ahead 0; A = 400000 − 150000
  assert.deepEqual(pick(nums(s, at("2026-12-13")), "P", "H", "DueBeforeP", "Ahead", "A"), {
    P: "2027-01-15", H: "2027-02-15", DueBeforeP: 150000, Ahead: 0, A: 250000,
  });
});

test("45. ruling: saving shares are rounded cumulatively and add up to SaveM exactly (E7)", () => {
  const s = scen({ openingBalance: 0, goal: 10001, pay: [pay("job", 33333, { kind: "twiceMonthly", days: [10, 25] })] });
  const n = nums(s, at("2026-12-02"));
  // SaveM = min(10001, 66666); share 1 = round(5000.5) = 5001; share 2 = round(10001) − 5001 = 5000
  // cash(Dec 10) = 33333 − 5001 = 28332; cash(Dec 25) = 28332 + 33333 − 5000 = 56665 (= L)
  assert.equal(n.cash.find((c) => c.day === "2026-12-10")!.amount, 28332);
  assert.equal(n.cash.find((c) => c.day === "2026-12-25")!.amount, 56665);
  assert.deepEqual(pick(n, "SaveM", "L", "A", "H"), { SaveM: 10001, L: 56665, A: 0, H: "2027-01-10" });
  s.events.push(tickPayEv("job", "2026-12-10", 33333), tickPayEv("job", "2026-12-25", 33333));
  // both in: SaveNow = 5001 + 5000 = 10001 = SaveM; A = 66666 − 10001 = 56665 = L
  assert.deepEqual(pick(nums(s, at("2026-12-26")), "SaveNow", "SaveHeld", "A", "L"), { SaveNow: 10001, SaveHeld: 10001, A: 56665, L: 56665 });
});

test("46. ruling: payRest adds to a partly paid occurrence (E2)", () => {
  const s = scen({
    openingBalance: 300000,
    bills: [bill("rent", 100000, { kind: "monthly", day: 3 })],
    events: [
      ev("2026-12-03", { type: "tickBill", templateId: "rent", occurrence: "2026-12-03", amount: 50000, method: "manual" }),
      ev("2026-12-10", { type: "payRest", templateId: "rent", occurrence: "2026-12-03", amount: 50000, method: "manual" }),
    ],
  });
  // Dec 5: paid 50000, rest 50000 due: B 250000, Due 50000, L = 300000 − 50000 − 50000, A = 250000 − 50000
  assert.deepEqual(pick(nums(s, at("2026-12-05")), "B", "Due", "L", "A"), { B: 250000, Due: 50000, L: 200000, A: 200000 });
  // Dec 11: the rest is paid: B 200000, Due 0, L = 300000 − 100000, A 200000
  assert.deepEqual(pick(nums(s, at("2026-12-11")), "B", "Due", "L", "A"), { B: 200000, Due: 0, L: 200000, A: 200000 });
});

test("47. ruling: a partner's second full tick of a fully paid occurrence is a duplicate and counts once", () => {
  const s = rentOnly();
  s.events.push(tickRent(100000, at("2026-12-05", 600)), tickRent(100000, at("2026-12-05", 660), "partner"));
  // B = 200000 − 100000 (once); Due 0; L = 100000
  assert.deepEqual(pick(nums(s, at("2026-12-06")), "B", "Due", "L"), { B: 100000, Due: 0, L: 100000 });
  const p = payRent();
  p.events.push(tickPayEv("job", "2026-12-15", 300000, "2026-12-15", at("2026-12-15", 600)), tickPayEv("job", "2026-12-15", 300000, "2026-12-15", at("2026-12-15", 660), "partner"));
  // Rcv 300000 once; B 400000
  assert.deepEqual(pick(nums(p, at("2026-12-16")), "B", "Rcv", "Exp"), { B: 400000, Rcv: 300000, Exp: 0 });
});

test("48. D11: pay ticked by partners with different amounts counts the smaller until answered", () => {
  const s = payRent();
  s.events.push(
    tickPayEv("job", "2026-12-15", 300000, "2026-12-15", at("2026-12-15", 600)), // index 0
    tickPayEv("job", "2026-12-15", 290000, "2026-12-15", at("2026-12-15", 660), "partner"), // index 1
  );
  // cautious: 290000. B = 390000; L = 290000 + 100000 − Due 150000 = 240000
  assert.deepEqual(pick(nums(s, at("2026-12-16")), "B", "Rcv", "L"), { B: 390000, Rcv: 290000, L: 240000 });
  s.events.push(ev("2026-12-16", { type: "tickConflictIs", eventIndex: 0 }, at("2026-12-16", 800)));
  // answered 300000: B 400000; L 250000
  assert.deepEqual(pick(nums(s, at("2026-12-16", 900)), "B", "Rcv", "L"), { B: 400000, Rcv: 300000, L: 250000 });
});

test("49. ruling D7 for ticks: due before a balance, entered after it: pay in, bill not, until answered (E1)", () => {
  const p = scen({
    openingBalance: 10000,
    pay: [pay("A", 200000, { kind: "monthly", day: 5 })],
    events: [
      ev("2026-12-06", { type: "updateBalance", typed: 10000 }, at("2026-12-06", 600)), // index 0, at Dec 6 10:00
      { at: at("2026-12-08", 650), enteredAt: at("2026-12-08", 700), body: { type: "tickPay", templateId: "A", occurrence: "2026-12-05", amount: 200000, method: "manual" } }, // index 1
    ],
  });
  // money date = due day Dec 5 (before the balance), entered after it: cautious, already in the balance
  // B = 10000; Rcv 200000; corr = 10000 − 200000 = −190000 -> L = 200000 − 190000 = 10000; A 10000
  assert.deepEqual(pick(nums(p, at("2026-12-09")), "B", "Rcv", "L", "A"), { B: 10000, Rcv: 200000, L: 10000, A: 10000 });
  p.events.push(ev("2026-12-09", { type: "wasInBalance", eventIndex: 1, answer: false }, at("2026-12-09", 800)));
  // "No": it counts. B = 210000; corr = 10000; L = 210000; A = 210000
  assert.deepEqual(pick(nums(p, at("2026-12-09", 900)), "B", "Rcv", "L", "A"), { B: 210000, Rcv: 200000, L: 210000, A: 210000 });

  const b = rentOnly(); // opening 200000, rent 100000 on Dec 5
  b.events.push(
    ev("2026-12-06", { type: "updateBalance", typed: 100000 }), // index 0 (the rent had cleared)
    tickRent(100000, at("2026-12-07", 600)), // index 1: dated Dec 5, entered after the balance
  );
  // cautious: the bill is not yet in the balance: B = 100000 − 100000 = 0; Due 0
  // corr(Dec) = 0 − (−100000) = 100000; L = 100000 − 100000 = 0; A = 0
  assert.deepEqual(pick(nums(b, at("2026-12-07", 700)), "B", "Due", "L", "A"), { B: 0, Due: 0, L: 0, A: 0 });
  b.events.push(ev("2026-12-07", { type: "wasInBalance", eventIndex: 1, answer: true }, at("2026-12-07", 800)));
  // "Yes": absorbed. B = 100000; corr = 100000 − (−100000) = 200000; L = 200000 − 100000 = 100000
  assert.deepEqual(pick(nums(b, at("2026-12-07", 900)), "B", "Due", "L", "A"), { B: 100000, Due: 0, L: 100000, A: 100000 });
});

test("50. confirmIncome makes one-off income entered ahead received, counted once (E5)", () => {
  const gift: EventBody = { type: "income", amount: 50000, name: "gift", method: "manual" };
  const s = scen({ events: [ev("2026-12-10", gift, at("2026-12-03"))] }); // index 0, entered ahead
  // Dec 12, not confirmed: still expected after its date: Exp 50000, B 100000, L 150000, A 100000
  assert.deepEqual(pick(nums(s, at("2026-12-12")), "B", "Rcv", "Exp", "L", "A"), { B: 100000, Rcv: 0, Exp: 50000, L: 150000, A: 100000 });
  s.events.push(ev("2026-12-12", { type: "confirmIncome", eventIndex: 0, amount: 50000 }, at("2026-12-12", 780))); // index 1
  // received Dec 12 13:00: Rcv 50000, Exp 0, B 150000, L 150000, A 150000
  assert.deepEqual(pick(nums(s, at("2026-12-12", 800)), "B", "Rcv", "Exp", "L", "A"), { B: 150000, Rcv: 50000, Exp: 0, L: 150000, A: 150000 });
  s.events.push(ev("2026-12-12", { type: "updateBalance", typed: 150000 }, at("2026-12-12", 840)));
  // the real bank 150000: the gift counts once: L 150000 (not 200000)
  assert.deepEqual(pick(nums(s, at("2026-12-12", 900)), "B", "Rcv", "Exp", "L"), { B: 150000, Rcv: 50000, Exp: 0, L: 150000 });
});

test("51. reimport: the same Apple Pay transaction delivered again counts once", () => {
  const s = scen({
    events: [
      ev("2026-12-05", { type: "spend", amount: 2500, name: "Cafe", category: "Food", method: "applePay" }),
      ev("2026-12-06", { type: "reimport", eventIndex: 0 }),
    ],
  });
  // B = 100000 − 2500 (once); L = 97500
  assert.deepEqual(pick(nums(s, at("2026-12-07")), "B", "L", "A"), { B: 97500, L: 97500, A: 97500 });
});

test("52. editTemplate changes amount and day from a month on; earlier months keep theirs", () => {
  const s = scen({
    pay: [pay("job", 300000, { kind: "monthly", day: 15 })],
    bills: [bill("rent", 100000, { kind: "monthly", day: 5 })],
    events: [
      tickRent(100000),
      ev("2026-12-10", { type: "editTemplate", templateId: "job", fromMonth: "2027-01", amount: 320000, day: 20 }),
      ev("2026-12-10", { type: "editTemplate", templateId: "rent", fromMonth: "2027-01", amount: 110000 }),
      tickPayEv("job", "2026-12-15", 300000),
    ],
  });
  // Dec 12: Dec pay still 300000 on the 15th; B = 100000 − 100000 = 0
  // L = Exp 300000 + corr 100000 − paid 100000 = 300000; P Dec 15; H = Jan 20 (the new day)
  // cash: Dec 12–14 0; Dec 15 300000; Jan 5 rent 110000 -> 190000. A = 0
  assert.deepEqual(pick(nums(s, at("2026-12-12")), "B", "Exp", "L", "P", "H", "A", "Ahead"), {
    B: 0, Exp: 300000, L: 300000, P: "2026-12-15", H: "2027-01-20", A: 0, Ahead: 0,
  });
  // Jan 6: R = Dec result 200000 + corr 100000 = 300000; B 300000; Jan 5 rent 110000 unpaid (Due)
  // Exp = Jan 20 pay 320000; L = 320000 − 110000 + 300000 = 510000; P Jan 20, H Feb 20
  // cash: Jan 6 300000 − 110000 = 190000; Jan 20 +320000; Feb 5 −110000 -> A = 190000
  assert.deepEqual(pick(nums(s, at("2027-01-06")), "B", "Exp", "Due", "L", "P", "H", "DueBeforeP", "A"), {
    B: 300000, Exp: 320000, Due: 110000, L: 510000, P: "2027-01-20", H: "2027-02-20", DueBeforeP: 110000, A: 190000,
  });
});

test("53. D18: setSavings sets the total S + SaveHeld; below SaveHeld the held saving shrinks (E6)", () => {
  const base = () =>
    scen({
      openingBalance: 0, goal: 30000,
      pay: [pay("job", 100000, { kind: "monthly", day: 5 })],
      events: [tickPayEv("job", "2026-12-05", 100000)],
    });
  const z = base();
  z.events.push(ev("2026-12-10", { type: "setSavings", amount: 0 }));
  // SaveNow 30000; S = 0 − 30000 = −30000; SaveHeld = max(0, 30000 − 30000) = 0; total 0
  // R = 0 − (−30000) = 30000; L = 100000 − 30000 + 30000 = 100000; A = 100000
  // check M: 100000 = 100000 + 30000 − 30000
  assert.deepEqual(pick(nums(z, at("2026-12-11")), "S", "SaveNow", "SaveHeld", "R", "L", "A"), {
    S: -30000, SaveNow: 30000, SaveHeld: 0, R: 30000, L: 100000, A: 100000,
  });
  // Jan 2: Dec kept 30000 joins S -> S 0; R = 30000 + (100000 − 30000) = 100000
  assert.deepEqual(pick(nums(z, at("2027-01-02")), "S", "R", "B"), { S: 0, R: 100000, B: 100000 });

  const m = base();
  m.events.push(ev("2026-12-08", { type: "moveToSavings", amount: 40000 }), ev("2026-12-10", { type: "setSavings", amount: 50000 }));
  // before: S 40000 + SaveHeld 30000 = 70000. After: S = 50000 − 30000 = 20000; R = 40000 − 20000 = 20000
  // L = 100000 − 30000 − 40000 + 20000 = 50000; A = 100000 − 30000 − 20000 = 50000
  assert.deepEqual(pick(nums(m, at("2026-12-11")), "S", "SaveHeld", "R", "L", "A"), { S: 20000, SaveHeld: 30000, R: 20000, L: 50000, A: 50000 });
});

test("54. inputs must be whole minor units", () => {
  assert.throws(() => numbersAt(scen({ events: [ev("2026-12-05", spend(100.5))] }), at("2026-12-06")), /integer/);
  assert.throws(() => numbersAt(scen({ openingBalance: 1.5 }), at("2026-12-06")), /integer/);
  assert.throws(() => numbersAt(scen({ pay: [pay("job", 0.1, { kind: "monthly", day: 5 })] }), at("2026-12-06")), /integer/);
});

test("55. checks M and H are real: U and LB are terms, and a wrong A, Ahead or U is caught", () => {
  const s = scen({
    pay: [pay("job", 200000, { kind: "monthly", day: 5 }, true)],
    bills: [bill("loan", 50000, { kind: "monthly", day: 8 }, { autoPay: true })],
    events: [ev("2026-12-12", spend(10000))],
  });
  const n = nums(s, at("2027-02-03")); // test 29: U = 150000
  assert.equal(n.U, 150000);
  assert.equal(checkM({ ...n, U: 0 }), 150000); // leaving U out breaks M by U
  assert.equal(checkH({ ...n, U: 0 }), 150000);
  assert.equal(checkH({ ...n, A: n.A + 1 }), -1);
  assert.equal(checkH({ ...n, Ahead: n.Ahead + 7 }), -7);
  const l = savingPlan();
  l.rolloverFrom = "2027-01";
  l.events.push(ev("2026-12-20", spend(100000)));
  const k = nums(l, at("2027-01-05")); // test 35: LB = 300000
  assert.equal(checkH({ ...k, LB: 0 }), -300000);
  // A is min cash(t), never forced: check H holds because DueBeforeP and Ahead (worked on their own) agree
  assert.equal(k.A, Math.min(...k.cash.map((c) => c.amount)));
});

// ------------------------------------------- second round of rulings (README §3)

test("56. ticks by the same person add up; a partner's tick of the same payment counts once", () => {
  // (a) one person pays rent in two parts: 40000 on Dec 5, 60000 on Dec 8
  const a = rentOnly(); // opening 200000, rent 100000 on Dec 5
  a.events.push(tickRent(40000, at("2026-12-05", 600)), tickRent(60000, at("2026-12-08"), "manual", "2026-12-08"));
  // Dec 6: paid 40000, rest 60000 due: B = 200000 − 40000 = 160000; L = 200000 − 40000 − 60000 = 100000
  // A = 160000 − DueBeforeP 60000 (P = Jan 1) = 100000
  assert.deepEqual(pick(nums(a, at("2026-12-06")), "B", "Due", "DueBeforeP", "L", "A"), { B: 160000, Due: 60000, DueBeforeP: 60000, L: 100000, A: 100000 });
  // Dec 9: 40000 + 60000 = 100000 paid: B = 100000; Due 0; L = 200000 − 100000 = 100000; A = 100000
  assert.deepEqual(pick(nums(a, at("2026-12-09")), "B", "Due", "L", "A"), { B: 100000, Due: 0, L: 100000, A: 100000 });

  // (b) I pay 50000 + 50000; my partner ticks the whole 100000: the same payment, counted once
  const b = rentOnly();
  b.events.push(tickRent(50000, at("2026-12-05", 600)), tickRent(50000, at("2026-12-05", 660)), tickRent(100000, at("2026-12-05", 720), "partner"));
  // my total 100000 = partner's 100000 -> once: B = 200000 − 100000; Due 0; L 100000
  assert.deepEqual(pick(nums(b, at("2026-12-06")), "B", "Due", "L"), { B: 100000, Due: 0, L: 100000 });

  // (c) I pay 50000 + 40000 = 90000; my partner ticks 100000: the totals differ -> cautious (bill: larger)
  const c = rentOnly();
  c.events.push(tickRent(50000, at("2026-12-05", 600)), tickRent(40000, at("2026-12-05", 660)), tickRent(100000, at("2026-12-05", 720), "partner"));
  // until answered: 100000 counts: B 100000; Due 0; L = 200000 − 100000 = 100000
  assert.deepEqual(pick(nums(c, at("2026-12-06")), "B", "Due", "L"), { B: 100000, Due: 0, L: 100000 });
  c.events.push(ev("2026-12-06", { type: "tickConflictIs", eventIndex: 0 }, at("2026-12-06", 800)));
  // answered "mine is right" (index 0 is my tick): my 90000 counts: B = 110000; rest 10000 due
  // L = 200000 − 90000 − 10000 = 100000; A = 110000 − 10000 = 100000
  assert.deepEqual(pick(nums(c, at("2026-12-06", 900)), "B", "Due", "L", "A"), { B: 110000, Due: 10000, L: 100000, A: 100000 });

  // (d) AMBIGUITY (pay): the same person's two ticks of one paycheck do not add up; the smaller counts
  const d = payRent(); // opening 100000, pay 300000 on Dec 15, rent 150000 on Dec 20
  d.events.push(tickPayEv("job", "2026-12-15", 300000, "2026-12-15", at("2026-12-15", 600)), tickPayEv("job", "2026-12-15", 290000, "2026-12-15", at("2026-12-15", 660)));
  // Rcv 290000 (not 590000): B = 390000; L = 290000 + 100000 − Due 150000 = 240000
  assert.deepEqual(pick(nums(d, at("2026-12-16")), "B", "Rcv", "L"), { B: 390000, Rcv: 290000, L: 240000 });
});

test("57. ruling: a negative S at month end (this month's saving taken out, then spent) moves into R", () => {
  const s = savingPlan(); // opening 100000, goal 50000, pay 300000 ticked Dec 10
  s.events.push(ev("2026-12-13", { type: "takeFromSavings", amount: 30000 }), ev("2026-12-20", spend(360000)));
  // Dec 13: Savings total = max(0, 0) + SaveHeld 50000 = 50000 >= 30000: accepted
  // Dec 21: B = 100000 + 300000 − 360000 = 40000; S = −30000
  // L = 300000 + take-out 30000 + corr 100000 − 360000 − SaveM 50000 = 20000
  // SaveNow = min(share 50000, 50000 + 0, cap 40000 − 0) = 40000; SaveHeld = max(0, 40000 − 30000) = 10000
  // A = 40000 − 10000 = 30000 (Jan 10 pay nets 250000 later); most = 20000
  // check M: 40000 = 20000 + 0 + 50000 − 30000
  assert.deepEqual(pick(nums(s, at("2026-12-21")), "B", "S", "L", "SaveNow", "SaveHeld", "A", "most"), {
    B: 40000, S: -30000, L: 20000, SaveNow: 40000, SaveHeld: 10000, A: 30000, most: 20000,
  });
  // Dec end: result = 300000 − 360000 = −60000; kept = min(50000, 0) = 0; corr 100000; net moves −30000
  // v = −60000 + 100000 + 30000 = 70000 -> R 70000; S = 0 + 0 − 30000 = −30000 < 0 -> into R:
  // R = 70000 − 30000 = 40000, S = 0 (R + S = B = 40000)
  assert.deepEqual(pick(replay(s, at("2027-01-02")).finished[0], "result", "kept", "movesNet", "R", "S"), {
    result: -60000, kept: 0, movesNet: -30000, R: 40000, S: 0,
  });
  // Jan 2: L = Exp 300000 − SaveM 50000 + R 40000 = 290000 (not 320000); A = 40000
  // check M: 40000 + 300000 = 290000 + 0 + 50000 + 0
  assert.deepEqual(pick(nums(s, at("2027-01-02")), "B", "R", "S", "SaveHeld", "L", "A"), {
    B: 40000, R: 40000, S: 0, SaveHeld: 0, L: 290000, A: 40000,
  });
});

test("58. ruling: legacy months v = result + corrections − net moves; positive is savings, negative is Behind", () => {
  const s = scen({
    start: at("2026-11-01", 540), openingBalance: 50000, rolloverFrom: "2027-01",
    events: [
      ev("2026-11-05", { type: "income", amount: 100000, name: "gig", method: "manual" }),
      ev("2026-11-10", spend(20000)),
      ev("2026-11-25", { type: "updateBalance", typed: 120000 }), // flow said 130000: correction −10000
      ev("2026-12-10", spend(150000)),
      ev("2026-12-28", { type: "updateBalance", typed: -35000 }), // flow said −30000: correction −5000
    ],
  });
  const st = replay(s, at("2027-01-02"));
  // Nov: result 100000 − 20000 = 80000; corr = opening 50000 − 10000 = 40000; v = 120000 > 0 -> S 120000
  // Dec: result −150000; corr −5000; v = −155000 < 0 -> R −155000 (Behind); S stays 120000
  assert.deepEqual(st.finished.map((f) => pick(f, "legacy", "result", "corrections", "R", "S")), [
    { legacy: true, result: 80000, corrections: 40000, R: 0, S: 120000 },
    { legacy: true, result: -150000, corrections: -5000, R: -155000, S: 120000 },
  ]);
  // Jan 2 (update month, no payday): LB = min(120000, 120000); B = −35000 = R + S
  // L = R −155000; cash = −35000 − S 120000 + LB 120000 = −35000 -> A −35000, Short 35000
  // check H: −35000 = −35000 + 120000 − 120000; §6: L − A = −120000 = 0 − 0 − 0 − 0 + 0 − LB 120000
  assert.deepEqual(pick(nums(s, at("2027-01-02")), "B", "R", "S", "LB", "L", "A", "Short", "most", "runOut"), {
    B: -35000, R: -155000, S: 120000, LB: 120000, L: -155000, A: -35000, Short: 35000, most: 0, runOut: "overdrawn",
  });
});

test("59. ruling: one-off income entered ahead and never confirmed is dropped at month end; a later confirmation counts on its day", () => {
  const gift: EventBody = { type: "income", amount: 50000, name: "gift", method: "manual" };
  const s = scen({ events: [ev("2026-12-20", gift, at("2026-12-03"))] }); // index 0, entered ahead
  // Dec 21, not confirmed: Exp 50000; L = 50000 + 100000 = 150000; A = B = 100000
  assert.deepEqual(pick(nums(s, at("2026-12-21")), "B", "Rcv", "Exp", "L", "A"), { B: 100000, Rcv: 0, Exp: 50000, L: 150000, A: 100000 });
  // Jan 2: dropped. Dec result 0, corr 100000 -> R 100000; Exp 0; L 100000
  const st = replay(s, at("2027-01-02"));
  assert.deepEqual(st.expectedIncome, []);
  assert.deepEqual(st.droppedIncome, [{ day: "2026-12-20", amount: 50000, eventIndex: 0 }]);
  assert.equal(st.finished[0].income, 0);
  assert.deepEqual(pick(nums(s, at("2027-01-02")), "B", "Rcv", "Exp", "R", "L"), { B: 100000, Rcv: 0, Exp: 0, R: 100000, L: 100000 });

  // confirmed on Jan 4, arriving Jan 4: January income. Rcv 50000; B 150000; L = 50000 + R 100000
  const jan = structuredClone(s);
  jan.events.push(ev("2027-01-04", { type: "confirmIncome", eventIndex: 0, amount: 50000 }));
  assert.deepEqual(pick(nums(jan, at("2027-01-05")), "B", "Rcv", "R", "L"), { B: 150000, Rcv: 50000, R: 100000, L: 150000 });
  assert.deepEqual(replay(jan, at("2027-01-05")).droppedIncome, []);

  // confirmed on Jan 4 that it arrived Dec 22: counted on Dec 22. Dec result 50000 -> R = 50000 + 100000
  const dec = structuredClone(s);
  dec.events.push(ev("2026-12-22", { type: "confirmIncome", eventIndex: 0, amount: 50000 }, at("2027-01-04")));
  assert.equal(replay(dec, at("2027-01-05")).finished[0].income, 50000);
  assert.deepEqual(pick(nums(dec, at("2027-01-05")), "B", "Rcv", "R", "L"), { B: 150000, Rcv: 0, R: 150000, L: 150000 });
});

test("60. ruling: each income's saving share is at most that income; shares are ordered by money date", () => {
  // (a) received 10000 one-off; 100000 one-off still expected. SaveM = min(50000, 10000 + 100000) = 50000
  // den = Rcv 10000 + expected repeating pay 0 = 10000: share = 50000 × 10000 ÷ 10000 = 50000 -> capped at 10000
  const a = scen({
    goal: 50000,
    events: [
      ev("2026-12-05", { type: "income", amount: 10000, name: "gig", method: "manual" }),
      ev("2026-12-20", { type: "income", amount: 100000, name: "bonus", method: "manual" }, at("2026-12-02")),
    ],
  });
  // Dec 6: B 110000; L = 10000 + 100000 + 100000 − 50000 = 160000; SaveNow = min(10000, 50000, 110000) = 10000
  // A = 110000 − 10000 = 100000; check M: 110000 + 100000 = 160000 + 50000
  assert.deepEqual(pick(nums(a, at("2026-12-06")), "B", "Rcv", "Exp", "SaveM", "SaveNow", "SaveHeld", "L", "A"), {
    B: 110000, Rcv: 10000, Exp: 100000, SaveM: 50000, SaveNow: 10000, SaveHeld: 10000, L: 160000, A: 100000,
  });

  // (b) money-date order: one-off 33333 arrives Dec 5, pay 33333 is due Dec 10. SaveM = min(10001, 66666) = 10001
  // income first: share = round(10001 × 33333 ÷ 66666 = 5000.5) = 5001; pay: round(10001) − 5001 = 5000
  const b = scen({
    openingBalance: 0, goal: 10001,
    pay: [pay("job", 33333, { kind: "monthly", day: 10 })],
    events: [ev("2026-12-05", { type: "income", amount: 33333, name: "gig", method: "manual" })],
  });
  const nb = nums(b, at("2026-12-06"));
  // SaveNow 5001; L = 33333 + 33333 − 10001 = 56665; cash Dec 6–9 = 33333 − 5001 = 28332
  // cash Dec 10 = 28332 + 33333 − 5000 = 56665 = L
  assert.deepEqual(pick(nb, "SaveNow", "SaveHeld", "L", "A", "P", "H"), { SaveNow: 5001, SaveHeld: 5001, L: 56665, A: 28332, P: "2026-12-10", H: "2027-01-10" });
  assert.equal(nb.cash.find((c) => c.day === "2026-12-10")!.amount, 56665);

  // (c) the same day: income typed Dec 10, the Dec 10 pay due today and unticked. Pay first:
  // pay share 5001, income share 5000 -> SaveNow 5000; P = Jan 10 (D1), H = Feb 10
  // A = 33333 − 5000 = 28333; L 56665; check H: 33333 = 28333 + 5000
  const c = scen({
    openingBalance: 0, goal: 10001,
    pay: [pay("job", 33333, { kind: "monthly", day: 10 })],
    events: [ev("2026-12-10", { type: "income", amount: 33333, name: "gig", method: "manual" })],
  });
  assert.deepEqual(pick(nums(c, at("2026-12-10", 800)), "Rcv", "Exp", "SaveNow", "SaveHeld", "L", "A", "P", "H"), {
    Rcv: 33333, Exp: 33333, SaveNow: 5000, SaveHeld: 5000, L: 56665, A: 28333, P: "2027-01-10", H: "2027-02-10",
  });
});

test("61. ruling (D9): Savings total = max(S, 0) + SaveHeld; a take-out above it is refused and flagged", () => {
  // test 24's state: S −30000, SaveHeld 20000 -> total 0 + 20000
  const t24 = savingPlan();
  t24.events.push(ev("2026-12-13", { type: "takeFromSavings", amount: 30000 }));
  assert.equal(savingsTotal(nums(t24, at("2026-12-14"))), 20000);

  const base = () => {
    const s = savingPlan(); // index 0: pay 300000 ticked Dec 10; goal 50000; opening 100000
    s.events.push(ev("2026-12-11", { type: "moveToSavings", amount: 20000 })); // index 1
    return s;
  };
  // Dec 12: S 20000; SaveHeld 50000; total 70000; L = 300000 + 100000 − 20000 − 50000 = 330000; A = 400000 − 50000 − 20000
  const n12 = nums(base(), at("2026-12-12"));
  assert.deepEqual(pick(n12, "S", "SaveHeld", "L", "A"), { S: 20000, SaveHeld: 50000, L: 330000, A: 330000 });
  assert.equal(savingsTotal(n12), 70000);

  // 70001 > 70000: refused, ignored, flagged; nothing changes
  const over = base();
  over.events.push(ev("2026-12-13", { type: "takeFromSavings", amount: 70001 })); // index 2
  assert.deepEqual(replay(over, at("2026-12-14")).flags, [{ kind: "takeoutRefused", eventIndex: 2, amount: 70001, total: 70000 }]);
  assert.deepEqual(pick(nums(over, at("2026-12-14")), "S", "SaveHeld", "L", "A"), { S: 20000, SaveHeld: 50000, L: 330000, A: 330000 });

  // exactly 70000: allowed. S = 20000 − 70000 = −50000; SaveHeld = max(0, 50000 − 50000) = 0; total 0
  // L = 330000 + 70000 = 400000; A = 400000; check M: 400000 = 400000 + 50000 − 50000
  const all = base();
  all.events.push(ev("2026-12-13", { type: "takeFromSavings", amount: 70000 })); // index 2
  const n14 = nums(all, at("2026-12-14"));
  assert.deepEqual(pick(n14, "S", "SaveNow", "SaveHeld", "L", "A"), { S: -50000, SaveNow: 50000, SaveHeld: 0, L: 400000, A: 400000 });
  assert.equal(savingsTotal(n14), 0);
  assert.deepEqual(replay(all, at("2026-12-14")).flags, []);
  // one more unit on Dec 15: the total is 0, refused
  all.events.push(ev("2026-12-15", { type: "takeFromSavings", amount: 1 })); // index 3
  assert.deepEqual(replay(all, at("2026-12-16")).flags, [{ kind: "takeoutRefused", eventIndex: 3, amount: 1, total: 0 }]);
  assert.deepEqual(pick(nums(all, at("2026-12-16")), "S", "L"), { S: -50000, L: 400000 });
});

test("62. ruling (D18): money released by setting savings lower nets into R, making up Behind first; history is kept", () => {
  const s = scen({
    start: at("2026-11-01", 540), openingBalance: 0,
    events: [
      ev("2026-11-02", { type: "income", amount: 100000, name: "gig", method: "manual" }),
      ev("2026-11-03", { type: "moveToSavings", amount: 60000 }),
      ev("2026-11-20", spend(70000)),
      ev("2026-12-05", { type: "setSavings", amount: 10000 }),
    ],
  });
  // Nov: result 30000; corr 0; net moves 60000; kept 0 (goal 0) -> R = 30000 − 60000 = −30000 (Behind); S 60000
  // Dec 4: B 30000; L = R −30000; A = 30000 − 60000 = −30000
  assert.deepEqual(pick(nums(s, at("2026-12-04")), "B", "R", "S", "L", "A", "Short"), { B: 30000, R: -30000, S: 60000, L: -30000, A: -30000, Short: 30000 });
  // Dec 5: total 60000 -> 10000: 50000 released into R: R = −30000 + 50000 = 20000; S 10000
  // L = 20000; A = 30000 − 10000 = 20000; check M: 30000 = 20000 + 10000
  assert.deepEqual(pick(nums(s, at("2026-12-06")), "B", "R", "S", "L", "A", "Short"), { B: 30000, R: 20000, S: 10000, L: 20000, A: 20000, Short: 0 });
  // November's result and R are unchanged (the overspend stays in history)
  assert.deepEqual(pick(replay(s, at("2026-12-06")).finished[0], "result", "R", "S"), { result: 30000, R: -30000, S: 60000 });
});

test("63. ruling: editing a template changes only occurrences not yet settled, from the chosen month on", () => {
  const mk = (rentTick: number) =>
    scen({
      pay: [pay("job", 300000, { kind: "monthly", day: 5 }, true)],
      bills: [bill("rent", 100000, { kind: "monthly", day: 8 }, { from: "2027-01-01" })],
      events: [
        ev("2027-01-08", { type: "tickBill", templateId: "rent", occurrence: "2027-01-08", amount: rentTick, method: "manual" }),
        ev("2027-01-10", { type: "editTemplate", templateId: "job", fromMonth: "2027-01", amount: 320000, day: 20 }),
        ev("2027-01-10", { type: "editTemplate", templateId: "rent", fromMonth: "2027-01", amount: 110000 }),
      ],
    });
  // Dec: deposit 300000, corr 100000 -> R 400000.
  // Jan 5 deposit is settled before the edit: it stays 300000 on Jan 5 (no Jan 20 pay); Feb on: 320000 on the 20th.
  // Jan rent paid in full (100000) before the edit: it stays 100000, nothing due; Feb on: 110000.
  // Jan 11: B = 400000 + 300000 − 100000 = 600000; L = 300000 − 100000 + 400000 = 600000
  // P = Feb 20, H = Mar 20; DueBeforeP = Feb 8 rent 110000; Feb 20 +320000, Mar 8 −110000 -> Ahead 0
  // A = 600000 − 110000 = 490000
  assert.deepEqual(pick(nums(mk(100000), at("2027-01-11")), "B", "Rcv", "Exp", "Due", "L", "P", "H", "DueBeforeP", "Ahead", "A"), {
    B: 600000, Rcv: 300000, Exp: 0, Due: 0, L: 600000, P: "2027-02-20", H: "2027-03-20", DueBeforeP: 110000, Ahead: 0, A: 490000,
  });
  // A partly paid rent (60000 of 100000) is not settled: the edit applies, rest = 110000 − 60000 = 50000
  // B = 700000 − 60000 = 640000; Due 50000; L = 300000 − 60000 − 50000 + 400000 = 590000
  // DueBeforeP = 50000 + 110000 = 160000; A = 640000 − 160000 = 480000
  assert.deepEqual(pick(nums(mk(60000), at("2027-01-11")), "B", "Due", "L", "DueBeforeP", "A"), {
    B: 640000, Due: 50000, L: 590000, DueBeforeP: 160000, A: 480000,
  });
});

test("64. ruling: user entries dated before the opening balance follow D7; repeating occurrences before start are history", () => {
  const s = scen({
    start: at("2026-12-16", 540), openingBalance: 250000,
    bills: [bill("rent", 80000, { kind: "monthly", day: 10 })],
    events: [
      ev("2026-11-30", spend(5000), at("2026-12-17", 720)), // index 0: dated before the opening balance
      ev("2026-12-10", { type: "tickBill", templateId: "rent", occurrence: "2026-12-10", amount: 80000, method: "manual" }, at("2026-12-17", 750)), // index 1
    ],
  });
  // spend: cautious, not in the opening balance: B = 250000 − 5000; it joins December (the first month)
  // corr = 245000 − (−5000) = 250000; L = 250000 − 5000 = 245000. The Dec 10 rent is history: no Due, no bank effect
  assert.deepEqual(pick(nums(s, at("2026-12-17", 780)), "B", "Due", "L", "A"), { B: 245000, Due: 0, L: 245000, A: 245000 });
  s.events.push(ev("2026-12-17", { type: "wasInBalance", eventIndex: 0, answer: true }, at("2026-12-17", 800)));
  // "Yes": absorbed. B 250000; corr = 250000 + 5000 = 255000; L = 255000 − 5000 = 250000
  assert.deepEqual(pick(nums(s, at("2026-12-17", 900)), "B", "L"), { B: 250000, L: 250000 });

  const inc = scen({
    start: at("2026-12-16", 540), openingBalance: 250000,
    events: [ev("2026-12-15", { type: "income", amount: 7000, name: "gift", method: "manual" }, at("2026-12-17"))],
  });
  // income: cautious, already in: B 250000; Rcv 7000; L = 7000 + corr 243000 = 250000
  assert.deepEqual(pick(nums(inc, at("2026-12-17", 780)), "B", "Rcv", "L"), { B: 250000, Rcv: 7000, L: 250000 });
  inc.events.push(ev("2026-12-17", { type: "wasInBalance", eventIndex: 0, answer: false }, at("2026-12-17", 800)));
  assert.deepEqual(pick(nums(inc, at("2026-12-17", 900)), "B", "L"), { B: 257000, L: 257000 });
});

test("65. P1 support: checkL recomputes L from §4.1; checkSixIdentity is README §6 (with LB)", () => {
  const s = savingPlan();
  s.events.push(ev("2026-12-13", { type: "takeFromSavings", amount: 30000 }), ev("2026-12-20", spend(360000)));
  const st = replay(s, at("2026-12-21"));
  const n = numbersFrom(st);
  // test 57: L = 300000 + 30000 + 100000 − 360000 − 50000 = 20000
  assert.deepEqual(pick(planL(st), "Rcv", "Exp", "takeouts", "corrections", "spending", "Due", "SaveM", "R", "L"), {
    Rcv: 300000, Exp: 0, takeouts: 30000, corrections: 100000, spending: 360000, Due: 0, SaveM: 50000, R: 0, L: 20000,
  });
  assert.equal(checkL(n, st), 0);
  assert.equal(checkL({ ...n, L: n.L + 1 }, st), 1);
  // L − A = 20000 − 30000 = −10000 = Exp 0 − 0 − (50000 − 10000) − (−30000) + 0
  assert.equal(checkSixIdentity(n), 0);
  assert.equal(checkSixIdentity({ ...n, A: n.A - 2 }), 2);
  // card credit: test 19 (C −20000): L − A = 70000 − 50000 = 20000 = max(−C, 0)
  const card = scen({
    events: [
      ev("2026-12-03", cardSpend(30000)),
      ev("2026-12-06", { type: "cardPayment", amount: 50000 }),
      ev("2026-12-07", { type: "cardExcessIs", answer: "credit" }, at("2026-12-07", 780)),
    ],
  });
  assert.equal(checkSixIdentity(nums(card, at("2026-12-07", 840))), 0);
  // §10 bridge: test 35 has LB 300000. L − A = 250000 − 300000 = −50000 = 300000 − 0 − 50000 − 0 + 0 − LB 300000
  const l = savingPlan();
  l.rolloverFrom = "2027-01";
  l.events.push(ev("2026-12-20", spend(100000)));
  const k = nums(l, at("2027-01-05"));
  assert.equal(checkSixIdentity(k), 0);
  assert.equal(checkSixIdentity({ ...k, LB: 0 }), -300000); // the README §6 text without LB is off by LB here
});

test("66. D15 binding: an answer belongs to the payment entered just before it, never re-books an earlier answered one", () => {
  // Dec 3 card 30000; Dec 6 pay the card 50000 (owed 30000: 20000 above it), answered "credit"
  // -> C = −20000. Dec 10 card 40000 -> C = 20000. Dec 12 pay 15000: not above what is owed
  // (20000), C = 5000. A second answer "olderBalance" right after it has no excess payment
  // to belong to: it must not turn the Dec 6 credit into an older balance (that gave C 25000).
  const s = scen({
    events: [
      ev("2026-12-03", cardSpend(30000)),
      ev("2026-12-06", { type: "cardPayment", amount: 50000 }),
      ev("2026-12-07", { type: "cardExcessIs", answer: "credit" }, at("2026-12-07", 780)),
      ev("2026-12-10", cardSpend(40000)),
      ev("2026-12-12", { type: "cardPayment", amount: 15000 }),
      ev("2026-12-12", { type: "cardExcessIs", answer: "olderBalance" }, at("2026-12-12", 721)),
    ],
  });
  // B = 100000 − 50000 − 15000 = 35000; L = corr 100000 − purchases 70000 = 30000 (no older balance)
  // A = B − max(C, 0) = 35000 − 5000 = 30000 every day to Jan 1 (no pay, no bills)
  const n = nums(s, at("2026-12-13"));
  assert.deepEqual(pick(n, "B", "C", "L", "A", "most"), { B: 35000, C: 5000, L: 30000, A: 30000, most: 30000 });
  assert.deepEqual(replay(s, at("2026-12-13")).card.excess, [{ eventIndex: 1, excess: 20000, answer: "credit" }]);

  // The same, with the Dec 6 excess left unanswered and the stray answer "credit": it must not
  // reach back to Dec 6 either (cautious: the 20000 stays an older balance paid).
  // C = 0 + 40000 − 15000 = 25000; L = 100000 − 70000 − older 20000 = 10000; A = 35000 − 25000 = 10000
  const t = scen({
    events: [
      ev("2026-12-03", cardSpend(30000)),
      ev("2026-12-06", { type: "cardPayment", amount: 50000 }),
      ev("2026-12-10", cardSpend(40000)),
      ev("2026-12-12", { type: "cardPayment", amount: 15000 }),
      ev("2026-12-12", { type: "cardExcessIs", answer: "credit" }, at("2026-12-12", 721)),
    ],
  });
  assert.deepEqual(pick(nums(t, at("2026-12-13")), "B", "C", "L", "A"), { B: 35000, C: 25000, L: 10000, A: 10000 });

  // An answer right after its own excess payment still applies, and a second answer to the
  // same payment changes nothing (the app asks once): Dec 6 credit, then "olderBalance".
  const u = scen({
    events: [
      ev("2026-12-03", cardSpend(30000)),
      ev("2026-12-06", { type: "cardPayment", amount: 50000 }),
      ev("2026-12-07", { type: "cardExcessIs", answer: "credit" }, at("2026-12-07", 780)),
      ev("2026-12-08", { type: "cardExcessIs", answer: "olderBalance" }),
    ],
  });
  // test 19: C = −20000, L = 70000, A = 50000
  assert.deepEqual(pick(nums(u, at("2026-12-09")), "B", "C", "L", "A"), { B: 50000, C: -20000, L: 70000, A: 50000 });
});

test("67. saving shares: two paychecks on one day go in the order their money moved", () => {
  // Goal 50006. Dec 5: pay A 100000 (money at 07:00, entered first) and pay B 300000 (money at
  // 06:00, entered 07:10); pay C 600000 expected Dec 20. Rent 150000 on Dec 10 is in the pay
  // period of Dec 5 (to Dec 19): A's cap = max(0, 100000 − 150000) = 0, B's = 150000.
  // D = 1000000; exact shares: A 5000.6, B 15001.8, C 30003.6.
  // Money order B, A, C: B = round(15001.8) = 15002; A = min(round(20002.4) − 15002, 0) = 0;
  // C = 50006 − 20002 = 30004. (Ordered A first, B would get 20002 − 5001 = 15001.)
  const s = scen({
    openingBalance: 1000000,
    goal: 50006,
    pay: [
      pay("pA", 100000, { kind: "monthly", day: 5 }),
      pay("pB", 300000, { kind: "monthly", day: 5 }),
      pay("pC", 600000, { kind: "monthly", day: 20 }),
    ],
    bills: [bill("rent", 150000, { kind: "monthly", day: 10 })],
    events: [
      { at: at("2026-12-05", 420), enteredAt: at("2026-12-05", 420), body: { type: "tickPay", templateId: "pA", occurrence: "2026-12-05", amount: 100000, method: "manual" } },
      { at: at("2026-12-05", 360), enteredAt: at("2026-12-05", 430), body: { type: "tickPay", templateId: "pB", occurrence: "2026-12-05", amount: 300000, method: "manual" } },
    ],
  });
  // Dec 6: B = 1400000; SaveM = 50006; L = 400000 + 600000 + 1000000 − 150000 − 50006 = 1799994
  // SaveNow = min(15002, 50006, 1400000 − DueBeforeP 150000 − Ahead 0) = 15002 = SaveHeld
  // P = Dec 20, H = Jan 5; cash: 1400000 − 15002 = 1384998, Dec 10 −150000 -> 1234998,
  // Dec 20 + (600000 − 30004) -> 1804994. A = 1234998
  assert.deepEqual(pick(nums(s, at("2026-12-06")), "B", "SaveM", "L", "SaveNow", "SaveHeld", "P", "H", "A"), {
    B: 1400000, SaveM: 50006, L: 1799994, SaveNow: 15002, SaveHeld: 15002, P: "2026-12-20", H: "2027-01-05", A: 1234998,
  });
});

test("68. D14: a skip is not an entry of money; it never makes an automatic-only month counted", () => {
  // test 29's budget plus a gym bill (3000 on the 15th, from Jan). On Dec 20 the user skips
  // January's gym. January's only entries are still automatic (deposit Jan 5, loan Jan 8):
  // its result 200000 − 50000 = 150000 is held as U, not rolled into R.
  const s = scen({
    pay: [pay("job", 200000, { kind: "monthly", day: 5 }, true)],
    bills: [
      bill("loan", 50000, { kind: "monthly", day: 8 }, { autoPay: true }),
      bill("gym", 3000, { kind: "monthly", day: 15 }, { from: "2027-01-01" }),
    ],
    events: [ev("2026-12-12", spend(10000)), ev("2026-12-20", { type: "skip", templateId: "gym", occurrence: "2027-01-15" })],
  });
  // Feb 3: B = 240000 + 150000 = 390000; R = 240000 (Dec, as test 29); U = 150000
  // Due = Feb 8 loan 50000 + Feb 15 gym 3000 = 53000; L = 200000 − 53000 + 240000 = 387000
  // cash: 390000 − U 150000 = 240000 to Feb 4, then +200000, −50000, −3000 -> A = 240000
  assert.deepEqual(pick(nums(s, at("2027-02-03")), "B", "R", "U", "Due", "L", "A"), {
    B: 390000, R: 240000, U: 150000, Due: 53000, L: 387000, A: 240000,
  });
});

test("69. ruling: a payment entered before an edit but dated after it does not settle the occurrence", () => {
  // Rent 100000 on the 8th from Jan. On Jan 5 the user schedules a 100000 rent payment for
  // Jan 12; on Jan 10 rent becomes 110000 from January. No money had moved for Jan 8 when the
  // edit was made, so the edit applies to it (cautious: the higher amount is still due).
  const s = scen({
    pay: [pay("job", 300000, { kind: "monthly", day: 5 }, true)],
    bills: [bill("rent", 100000, { kind: "monthly", day: 8 }, { from: "2027-01-01" })],
    events: [
      { at: at("2027-01-12"), enteredAt: at("2027-01-05"), body: { type: "tickBill", templateId: "rent", occurrence: "2027-01-08", amount: 100000, method: "manual" } },
      ev("2027-01-10", { type: "editTemplate", templateId: "rent", fromMonth: "2027-01", amount: 110000 }),
    ],
  });
  // Dec: deposit 300000, corr 100000 -> R 400000. Jan 11 (the payment's day has not come):
  // B = 700000; Due = 110000; L = 300000 − 110000 + 400000 = 590000
  // P = Feb 5, H = Mar 5; DueBeforeP = 110000; Feb 5 +300000, Feb 8 −110000 -> Ahead 0; A = 590000
  assert.deepEqual(pick(nums(s, at("2027-01-11")), "B", "Due", "L", "DueBeforeP", "Ahead", "A"), {
    B: 700000, Due: 110000, L: 590000, DueBeforeP: 110000, Ahead: 0, A: 590000,
  });
  // Jan 13: 100000 paid of 110000, rest 10000 due (D10). B = 600000; L = 300000 − 100000 − 10000 + 400000
  assert.deepEqual(pick(nums(s, at("2027-01-13")), "B", "Due", "L", "A"), { B: 600000, Due: 10000, L: 590000, A: 590000 });
});
