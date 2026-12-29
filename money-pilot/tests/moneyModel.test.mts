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
  // P-5 (decided 2026-12-21; was D23's 13-month window, P Jan 1, H Jan 10 2028): no repeating pay,
  // so P = the planning period's end, Dec 10 ⊕ 1 month = Jan 10 2027, H = Jan 11
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "Due", "C", "L", "A", "P", "H", "DueBeforeP", "Ahead", "most", "runOut"), {
    B: 97500, Rcv: 0, Exp: 0, Due: 0, C: 0, L: 97500, A: 97500, P: "2027-01-10", H: "2027-01-11",
    DueBeforeP: 0, Ahead: 0, most: 97500, runOut: null,
  });
  assert.equal(n.cash.length, 32); // Dec 10 2026 .. Jan 10 2027
});

const payRent = () =>
  scen({
    pay: [pay("job", 300000, { kind: "monthly", day: 15 })],
    bills: [bill("rent", 150000, { kind: "monthly", day: 20 })],
  });

test("6. pay expected later in the month: in L, not in A", () => {
  const n = nums(payRent(), at("2026-12-10"));
  // P = Dec 15; D23: E_min = Jan 15, d* = Dec 14 (lowest 100000) -> H = Jan 16.
  // cash: Dec10-14 100000; Dec15 400000; Dec20 250000 -> A = 100000
  // L = Exp 300000 + corr 100000 − Due 150000 = 250000; most = min(250000, 100000)
  assert.deepEqual(pick(n, "B", "Exp", "Due", "L", "P", "H", "DueBeforeP", "Ahead", "A", "most"), {
    B: 100000, Exp: 300000, Due: 150000, L: 250000, P: "2026-12-15", H: "2027-01-16",
    DueBeforeP: 0, Ahead: 0, A: 100000, most: 100000,
  });
});

test("7. D1: pay due today and not ticked is not money in hand; P moves to the next payday", () => {
  const n = nums(payRent(), at("2026-12-15"));
  // P = Jan 15; D23: E_min = Feb 15 and nothing dips below Jan 14 later -> H = Feb 16.
  // cash: Dec15-19 100000; Dec20 −50000; Jan15 +300000 -> 250000; Jan20 100000
  // DueBeforeP = Dec 20 rent 150000; Ahead = max(0, −150000 − min(150000, 0)) = 0; A = 100000 − 150000 = −50000
  assert.deepEqual(pick(n, "Exp", "P", "H", "DueBeforeP", "Ahead", "A", "Short", "most", "runOut", "L"), {
    Exp: 300000, P: "2027-01-15", H: "2027-02-16", DueBeforeP: 150000, Ahead: 0, A: -50000, Short: 50000,
    most: 0, runOut: "2026-12-20", L: 250000,
  });
});

test("8. D1: late pay (two days after its day, unticked) still is not counted", () => {
  const n = nums(payRent(), at("2026-12-17"));
  // Round 4 decision 2 (the user's, 2026-12-24; r4-1): overdue (due before
  // today, not received), so it is not still to come either: Exp 0 (it was
  // 300000 while late pay stayed in the plan). A and P as D1 had them.
  assert.deepEqual(pick(n, "Exp", "P", "A", "Short"), { Exp: 0, P: "2027-01-15", A: -50000, Short: 50000 });
});

test("9. ticking the pay on its day makes it money in hand", () => {
  const s = payRent();
  s.events.push(ev("2026-12-15", { type: "tickPay", templateId: "job", occurrence: "2026-12-15", amount: 300000, method: "manual" }, at("2026-12-15", 600)));
  const n = nums(s, at("2026-12-15"));
  // B = 400000; cash: Dec15-19 400000; Dec20 250000; Jan15 550000; Jan20 400000 -> A = 250000
  // D23: E_min = Feb 15, d* = Jan 14 -> H = Feb 16
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "Due", "L", "P", "H", "DueBeforeP", "A", "most"), {
    B: 400000, Rcv: 300000, Exp: 0, Due: 150000, L: 250000, P: "2027-01-15", H: "2027-02-16",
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
  // P = Dec 28. cash: ..Dec27 50000; Dec28 250000; Jan2 20000; then each month −30000 (pay 200000, rent 230000).
  // D23 (a yearly deficit, point 4): the window runs to Cap = (Dec 20 ⊕ 13 months) − 1 = Jan 19 2028.
  // Lowest: Jan 2–19 2028 = 50000 + 13 pays (Dec 28 2026 .. Dec 28 2027) × 200000 − 13 rents
  // (Jan 2027 .. Jan 2028) × 230000 = −340000 -> H = Jan 20 2028; Ahead = 50000 − (−340000) = 390000
  // (under D2, H = Jan 28 2027, A 20000: next month's rent held, the rest of the year not)
  // L (December plan) = Exp 200000 + corr 50000 = 250000 (January rent is not in December's Due)
  assert.deepEqual(pick(n, "P", "H", "DueBeforeP", "Ahead", "A", "L", "Due", "most"), {
    P: "2026-12-28", H: "2028-01-20", DueBeforeP: 0, Ahead: 390000, A: -340000, L: 250000, Due: 0, most: 0,
  });
  assert.equal(n.cash.find((c) => c.day === "2027-01-02")!.amount, 20000);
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
  // cash: ..Dec27 30000; Dec28 130000; Jan3 50000; Jan10 0; Jan20 −10000; then −40000 a month.
  // D23: Cap = Jan 19 2028. Lowest: Jan 10–19 2028 = 30000 + 13 pays × 100000 − (12 × 140000 + 80000
  // + 50000) = −480000. Ahead = 30000 − (−480000) = 510000; A = −480000; first negative day Jan 20 2027
  assert.deepEqual(pick(n, "Ahead", "A", "Short", "runOut"), { Ahead: 510000, A: -480000, Short: 480000, runOut: "2027-01-20" });
  assert.deepEqual(n.cash.find((c) => c.day === "2027-01-10"), { day: "2027-01-10", amount: 0 });
});

test("12. Feb 2028: pay on the 31st falls on Feb 29; H crosses into March", () => {
  const s = scen({
    start: at("2028-02-01", 540),
    pay: [pay("job", 100000, { kind: "monthly", day: 31 }, false, "2028-02-01")],
  });
  const n = nums(s, at("2028-02-20"));
  // P = 2028-02-29; D23: E_min = P ⊕ 1 month = Mar 29 (day 29 of March); nothing dips -> H = Mar 30
  // cash Feb 20 .. Mar 29 = 10 + 29 days
  assert.deepEqual(pick(n, "P", "H", "Exp", "L", "A"), { P: "2028-02-29", H: "2028-03-30", Exp: 100000, L: 200000, A: 100000 });
  assert.equal(n.cash.length, 39);
});

// ---------------------------------------------------------------- bills

const rentOnly = (extra: Partial<BillTemplate> = {}) =>
  scen({ openingBalance: 200000, bills: [bill("rent", 100000, { kind: "monthly", day: 5 }, extra)] });
const tickRent = (amount: number, entered = at("2026-12-05"), method: EntryMethod = "manual", day = "2026-12-05"): Event =>
  ev(day, { type: "tickBill", templateId: "rent", occurrence: "2026-12-05", amount, method }, entered);

test("13. bill due today, not ticked: still to pay and held now", () => {
  const n = nums(rentOnly(), at("2026-12-05"));
  // Due 100000; L = 200000 − 100000. P-5 (no repeating pay; was D23's 13 rents, A −1100000): Π = Dec 5 ..
  // Jan 5 = P: the Dec 5 and Jan 5 rents are held: A = 200000 − 200000 = 0; DueBeforeP (before Jan 5) 100000
  assert.deepEqual(pick(n, "B", "Due", "DueBeforeP", "A", "L"), { B: 200000, Due: 100000, DueBeforeP: 100000, A: 0, L: 100000 });
  assert.equal(n.cash[0].amount, 100000);
});

test("14. D10: a partial payment leaves the rest due", () => {
  const s = rentOnly();
  s.events.push(tickRent(60000));
  const n = nums(s, at("2026-12-10"));
  // B = 140000; Due = 40000 rest; L = corr 200000 − paid 60000 − Due 40000 = 100000
  // cash(today) = 140000 − 40000 = 100000; P-5 (was D23's 13 rents, A −1200000): Π Dec 10 .. Jan 10 holds
  // the Jan 5 rent: A = 100000 − 100000 = 0
  assert.deepEqual(pick(n, "B", "Due", "L", "A"), { B: 140000, Due: 40000, L: 100000, A: 0 });
  assert.equal(n.cash[0].amount, 100000);
});

test("15. D10: amount varies -> a lower payment settles the bill", () => {
  const s = rentOnly({ amountVaries: true });
  s.events.push(tickRent(60000));
  const n = nums(s, at("2026-12-10"));
  // cash(today) = 140000; P-5 (was D23's 13 rents, A −1160000): Π Dec 10 .. Jan 10 holds the Jan 5 rent:
  // A = 140000 − 100000 = 40000
  assert.deepEqual(pick(n, "B", "Due", "L", "A"), { B: 140000, Due: 0, L: 140000, A: 40000 });
  assert.equal(n.cash[0].amount, 140000);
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

test("19. D21: an excess card payment is a credit until the user confirms older debt", () => {
  const s = scen({ events: [ev("2026-12-03", cardSpend(30000)), ev("2026-12-06", { type: "cardPayment", amount: 50000 })] });
  // unanswered (D21 point 3, the default): extra 20000 above the verified debt 30000 is a card credit:
  // C = −20000; B = 50000; L = 100000 − 30000 = 70000 (a transfer); A = 50000 − max(C, 0) = 50000
  // (under D15 the unanswered extra was an older balance paid: C 0, L 50000)
  assert.deepEqual(pick(nums(s, at("2026-12-07")), "B", "C", "L", "A"), { B: 50000, C: -20000, L: 70000, A: 50000 });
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
  // Dec 10: L = 50000 − 80000 = −30000; runs out Dec 20 (cash −30000). P-5 (no repeating pay; was D23's
  // 13 rents, A −990000): Π = Dec 10 .. Jan 10 holds the Dec 20 rent only: A = 50000 − 80000 = −30000
  assert.deepEqual(pick(nums(s, at("2026-12-10")), "A", "Short", "L", "most", "runOut"), {
    A: -30000, Short: 30000, L: -30000, most: 0, runOut: "2026-12-20",
  });
  s.events.push(ev("2026-12-11", { type: "refund", amount: 40000, to: "bank", name: "x", method: "manual" }));
  // B = 90000; L = 10000; the refund resolves the month's shortfall first (Dec 20 now 10000).
  // P-5 (was A −950000, run-out Jan 20): Π = Dec 12 .. Jan 12 ends before the Jan 20 rent, which is
  // the projected gap: (Jan 12, Mar 12] dips to 10000 − 2 × 80000 = −150000 on Feb 20, G = 150000: A = 10000
  assert.deepEqual(pick(nums(s, at("2026-12-12")), "B", "A", "Short", "L", "most", "runOut", "G"), {
    B: 90000, A: 10000, Short: 0, L: 10000, most: 10000, runOut: null, G: 150000,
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
  // D23: E_min = Jan 10 ⊕ 1 month = Feb 10; d* = Jan 9 -> H = Feb 11
  assert.deepEqual(pick(n, "B", "Rcv", "SaveM", "SaveNow", "SaveHeld", "L", "A", "P", "H"), {
    B: 400000, Rcv: 300000, SaveM: 50000, SaveNow: 50000, SaveHeld: 50000, L: 350000, A: 350000,
    P: "2027-01-10", H: "2027-02-11",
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
  // A = 300000 − S 50000 = 250000; P = Jan 10; D23: H = E_min (Feb 10) + 1 = Feb 11
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "SaveM", "SaveNow", "R", "S", "L", "A", "most", "P", "H"), {
    B: 300000, Rcv: 0, Exp: 300000, SaveM: 50000, SaveNow: 0, R: 250000, S: 50000, L: 500000, A: 250000,
    most: 250000, P: "2027-01-10", H: "2027-02-11",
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
  // D23: P = Dec 25, E_min = Jan 25, d* = Dec 24 -> H = Jan 26
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "SaveM", "SaveNow", "SaveHeld", "L", "A", "P", "H"), {
    B: 83333, Rcv: 33333, Exp: 33333, SaveM: 10001, SaveNow: 5001, SaveHeld: 5001, L: 106665, A: 78332,
    P: "2026-12-25", H: "2027-01-26",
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

test("35. §10 legacy months: a positive result is protected savings, never cash (D20: LB = 0)", () => {
  const s = savingPlan();
  s.rolloverFrom = "2027-01";
  s.events.push(ev("2026-12-20", spend(100000)));
  const n = nums(s, at("2027-01-05"));
  // Dec (legacy): v = result 200000 + corr 100000 − moves 0 = 300000; V = 300000 > 0 -> S = 300000, R = 0
  // D20 point 4: the update-month bridge is retired: LB = 0 (it counted protected savings as cash)
  // L = Exp 300000 − SaveM 50000 + R 0 = 250000; B = 300000
  // cash = 300000 − S 300000 = 0 to Jan 9 (Jan 10 pay nets 250000 later) -> A = 0; most = 0
  // check H: 300000 = 0 + 0 + 0 + 0 + 0 + 300000 + 0 − 0 (under the bridge: A 300000, most 250000)
  assert.deepEqual(pick(n, "B", "R", "S", "LB", "L", "A", "most"), {
    B: 300000, R: 0, S: 300000, LB: 0, L: 250000, A: 0, most: 0,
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
  // Dec: result 100000, corr 0, net moves 20000 -> v = 80000 = V > 0 -> S = 80000 + Moved 20000 = 100000, R = 0
  // Jan 2: B = 100000; LB = 0 (D20); A = 100000 − S 100000 = 0 until the Jan 5 pay
  // L = Exp 100000 − SaveM 0 + R 0 = 100000
  assert.deepEqual(pick(nums(a, at("2027-01-02")), "B", "S", "R", "LB", "L", "A"), {
    B: 100000, S: 100000, R: 0, LB: 0, L: 100000, A: 0,
  });
  // E3b: a take-out in a legacy month that is never spent goes back to savings
  const b = scen({
    start: at("2026-11-01", 540), openingBalance: 0, rolloverFrom: "2027-01",
    events: [
      ev("2026-11-05", { type: "income", amount: 100000, name: "gig", method: "manual" }),
      ev("2026-12-10", { type: "takeFromSavings", amount: 30000 }),
    ],
  });
  // Nov: v = 100000. Dec: result 0, net moves −30000 -> v = 30000. V = 130000 (netted, D20);
  // Moved = −30000 -> S = 130000 − 30000 = 100000, R 0
  // Jan 2: S 100000, R 0, B 100000; LB = 0 (D20); A = 100000 − 100000 = 0; L = 0 (no income planned, R 0)
  assert.deepEqual(pick(nums(b, at("2027-01-02")), "B", "S", "R", "LB", "L", "A"), {
    B: 100000, S: 100000, R: 0, LB: 0, L: 0, A: 0,
  });
});

test("38. §10 (D20): a move in the update month is new savings; a take-out releases savings; LB = 0", () => {
  const s = savingPlan();
  s.rolloverFrom = "2027-01";
  s.events.push(ev("2026-12-20", spend(100000)), ev("2027-01-06", { type: "moveToSavings", amount: 10000 }));
  // legacy S = 300000 (test 35). Jan 7: S = 310000; LB = 0 (D20 point 4)
  // A = 300000 − 310000 = −10000 (the move took money the bank does not have beyond the savings);
  // L = 300000 − 50000 − 10000 = 240000
  // check M: 300000 + 300000 = 240000 + 0 + 50000 + 310000; check H: 300000 = −10000 + 310000
  assert.deepEqual(pick(nums(s, at("2027-01-07")), "S", "LB", "A", "L"), { S: 310000, LB: 0, A: -10000, L: 240000 });
  s.events.push(ev("2027-01-08", { type: "takeFromSavings", amount: 40000 }));
  // Jan 8: S = 270000; A = 300000 − 270000 = 30000
  // L = 240000 + 40000 = 280000; check M: 600000 = 280000 + 50000 + 270000
  assert.deepEqual(pick(nums(s, at("2027-01-08")), "S", "LB", "A", "L"), { S: 270000, LB: 0, A: 30000, L: 280000 });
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
  // Feb 3: B = −10000; L = −Due 50000 + R −10000 = −60000; cash: −10000, Feb 8 −60000
  // P-5 (no repeating pay; was D23's 13 loans, A −660000): Π = Feb 3 .. Mar 3 holds the Feb 8 loan:
  // A = −10000 − 50000 = −60000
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
  // P = Jan 15 (Dec 15 is settled), H = E_min Feb 15 + 1 = Feb 16 (D23); Dec 20 rent is before P: DueBeforeP 150000
  // from P: Jan 15 +300000, Jan 20 −150000 -> no dip, Ahead 0; A = 400000 − 150000
  assert.deepEqual(pick(nums(s, at("2026-12-13")), "P", "H", "DueBeforeP", "Ahead", "A"), {
    P: "2027-01-15", H: "2027-02-16", DueBeforeP: 150000, Ahead: 0, A: 250000,
  });
});

test("45. ruling: saving shares are rounded cumulatively and add up to SaveM exactly (E7)", () => {
  const s = scen({ openingBalance: 0, goal: 10001, pay: [pay("job", 33333, { kind: "twiceMonthly", days: [10, 25] })] });
  const n = nums(s, at("2026-12-02"));
  // SaveM = min(10001, 66666); share 1 = round(5000.5) = 5001; share 2 = round(10001) − 5001 = 5000
  // cash(Dec 10) = 33333 − 5001 = 28332; cash(Dec 25) = 28332 + 33333 − 5000 = 56665 (= L)
  assert.equal(n.cash.find((c) => c.day === "2026-12-10")!.amount, 28332);
  assert.equal(n.cash.find((c) => c.day === "2026-12-25")!.amount, 56665);
  // P = Dec 10; D23: E_min = Jan 10, d* = Dec 9 (cash 0) -> H = Jan 11
  assert.deepEqual(pick(n, "SaveM", "L", "A", "H"), { SaveM: 10001, L: 56665, A: 0, H: "2027-01-11" });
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
  // Dec 5: paid 50000, rest 50000 due: B 250000, Due 50000, L = 300000 − 50000 − 50000, cash(today) = 250000 − 50000
  // P-5 (no repeating pay; was D23's 13 rents, A −1100000): Π = Dec 5 .. Jan 5 holds the Jan 3 rent:
  // A = 200000 − 100000 = 100000
  const n5 = nums(s, at("2026-12-05"));
  assert.deepEqual(pick(n5, "B", "Due", "L", "A"), { B: 250000, Due: 50000, L: 200000, A: 100000 });
  assert.equal(n5.cash[0].amount, 200000);
  // Dec 11: the rest is paid: B 200000, Due 0, L = 300000 − 100000, cash(today) 200000; Π to Jan 11
  // holds the Jan 3 rent (P-5; was 13 rents): A = 200000 − 100000 = 100000
  const n11 = nums(s, at("2026-12-11"));
  assert.deepEqual(pick(n11, "B", "Due", "L", "A"), { B: 200000, Due: 0, L: 200000, A: 100000 });
  assert.equal(n11.cash[0].amount, 200000);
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
  // corr(Dec) = 0 − (−100000) = 100000; L = 100000 − 100000 = 0; cash(today) = 0
  // P-5 (no repeating pay; was D23's 13 rents, A −1300000): Π = Dec 7 .. Jan 7 holds the Jan 5 rent:
  // A = 0 − 100000 = −100000
  const b1 = nums(b, at("2026-12-07", 700));
  assert.deepEqual(pick(b1, "B", "Due", "L", "A"), { B: 0, Due: 0, L: 0, A: -100000 });
  assert.equal(b1.cash[0].amount, 0);
  b.events.push(ev("2026-12-07", { type: "wasInBalance", eventIndex: 1, answer: true }, at("2026-12-07", 800)));
  // "Yes": absorbed. B = 100000; corr = 100000 − (−100000) = 200000; L = 200000 − 100000 = 100000
  // cash(today) = 100000; P-5: A = 100000 − the Jan 5 rent 100000 = 0
  const b2 = nums(b, at("2026-12-07", 900));
  assert.deepEqual(pick(b2, "B", "Due", "L", "A"), { B: 100000, Due: 0, L: 100000, A: 0 });
  assert.equal(b2.cash[0].amount, 100000);
});

test("50. confirmIncome makes one-off income entered ahead received, counted once (E5)", () => {
  const gift: EventBody = { type: "income", amount: 50000, name: "gift", method: "manual" };
  const s = scen({ events: [ev("2026-12-10", gift, at("2026-12-03"))] }); // index 0, entered ahead
  // Dec 12, not confirmed, after its date: overdue (round 4 decision 2, the
  // user's of 2026-12-24; r4-1): in neither Exp nor L: Exp 0, B 100000,
  // L 100000, A 100000 (before round 4: Exp 50000, L 150000).
  assert.deepEqual(pick(nums(s, at("2026-12-12")), "B", "Rcv", "Exp", "L", "A"), { B: 100000, Rcv: 0, Exp: 0, L: 100000, A: 100000 });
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
  // L = Exp 300000 + corr 100000 − paid 100000 = 300000; P Dec 15
  // D23: E_min = P ⊕ 1 month = Jan 15 (P's own day number); d* = Dec 14 -> H = Jan 16
  // cash: Dec 12–14 0; Dec 15 300000; Jan 5 rent 110000 -> 190000. A = 0
  assert.deepEqual(pick(nums(s, at("2026-12-12")), "B", "Exp", "L", "P", "H", "A", "Ahead"), {
    B: 0, Exp: 300000, L: 300000, P: "2026-12-15", H: "2027-01-16", A: 0, Ahead: 0,
  });
  // Jan 6: R = Dec result 200000 + corr 100000 = 300000; B 300000; Jan 5 rent 110000 unpaid (Due)
  // Exp = Jan 20 pay 320000; L = 320000 − 110000 + 300000 = 510000; P Jan 20, H = E_min Feb 20 + 1 (D23)
  // cash: Jan 6 300000 − 110000 = 190000; Jan 20 +320000; Feb 5 −110000 -> A = 190000
  assert.deepEqual(pick(nums(s, at("2027-01-06")), "B", "Exp", "Due", "L", "P", "H", "DueBeforeP", "A"), {
    B: 300000, Exp: 320000, Due: 110000, L: 510000, P: "2027-01-20", H: "2027-02-21", DueBeforeP: 110000, A: 190000,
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
  const k = nums(l, at("2027-01-05")); // test 35: LB = 0 (D20 point 4: the bridge is retired)
  assert.equal(k.LB, 0);
  assert.equal(checkH({ ...k, LB: 300000 }), 300000); // LB is still a term of check H
  // A is min cash(t), never forced: check H holds because DueBeforeP and Ahead (worked on their own) agree
  assert.equal(k.A, Math.min(...k.cash.map((c) => c.amount)));
});

// ------------------------------------------- second round of rulings (README §3)

test("56. ticks by the same person add up; a partner's tick of the same payment counts once", () => {
  // (a) one person pays rent in two parts: 40000 on Dec 5, 60000 on Dec 8
  const a = rentOnly(); // opening 200000, rent 100000 on Dec 5
  a.events.push(tickRent(40000, at("2026-12-05", 600)), tickRent(60000, at("2026-12-08"), "manual", "2026-12-08"));
  // Dec 6: paid 40000, rest 60000 due: B = 200000 − 40000 = 160000; L = 200000 − 40000 − 60000 = 100000
  // P-5 (no repeating pay; was D23's 13 rents, A −1200000): P = Jan 6 (Dec 6 ⊕ 1 month); DueBeforeP = the
  // rest 60000 + the Jan 5 rent 100000 = 160000; A = 160000 − 160000 = 0
  const a6 = nums(a, at("2026-12-06"));
  assert.deepEqual(pick(a6, "B", "Due", "DueBeforeP", "L", "A"), { B: 160000, Due: 60000, DueBeforeP: 160000, L: 100000, A: 0 });
  assert.equal(a6.cash[0].amount, 100000);
  // Dec 9: 40000 + 60000 = 100000 paid: B = 100000; Due 0; L = 200000 − 100000 = 100000; cash(today) 100000
  // P-5: Π = Dec 9 .. Jan 9 holds the Jan 5 rent: A = 100000 − 100000 = 0 (was 13 rents, −1200000)
  const a9 = nums(a, at("2026-12-09"));
  assert.deepEqual(pick(a9, "B", "Due", "L", "A"), { B: 100000, Due: 0, L: 100000, A: 0 });
  assert.equal(a9.cash[0].amount, 100000);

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
  // L = 200000 − 90000 − 10000 = 100000; cash(today) = 110000 − 10000 = 100000; P-5 (was 13 later rents,
  // −1200000): Π = Dec 6 .. Jan 6 holds the Jan 5 rent: A = 100000 − 100000 = 0
  const c6 = nums(c, at("2026-12-06", 900));
  assert.deepEqual(pick(c6, "B", "Due", "L", "A"), { B: 110000, Due: 10000, L: 100000, A: 0 });
  assert.equal(c6.cash[0].amount, 100000);

  // (d) pay: the same person's two ticks of one paycheck never add up. The user's decision of
  // 2026-12-23 ("Ask once, hold it"; test-changes.md): the second, typed the day the first was
  // made, is a possible duplicate whatever its amount: held until answered, so the first stands.
  const d = payRent(); // opening 100000, pay 300000 on Dec 15, rent 150000 on Dec 20
  d.events.push(tickPayEv("job", "2026-12-15", 300000, "2026-12-15", at("2026-12-15", 600)), tickPayEv("job", "2026-12-15", 290000, "2026-12-15", at("2026-12-15", 660)));
  // unanswered: Rcv 300000 (not 590000): B = 400000; L = 300000 + 100000 − Due 150000 = 250000
  assert.deepEqual(pick(nums(d, at("2026-12-16")), "B", "Rcv", "L"), { B: 400000, Rcv: 300000, L: 250000 });
  // answered "Yes, the one I already ticked", no amount chosen: one pay, the smaller (D11, cautious):
  // Rcv 290000: B = 390000; L = 290000 + 100000 − 150000 = 240000 (this test's earlier figure)
  d.events.push(ev("2026-12-15", { type: "answerDuplicate", eventIndex: d.events.length - 1, answer: "same" }, at("2026-12-15", 670)));
  assert.deepEqual(pick(nums(d, at("2026-12-16")), "B", "Rcv", "L"), { B: 390000, Rcv: 290000, L: 240000 });
});

test("57. ruling: a negative S at month end (this month's saving taken out, then spent) moves into R", () => {
  const s = savingPlan(); // opening 100000, goal 50000, pay 300000 ticked Dec 10
  s.events.push(ev("2026-12-13", { type: "takeFromSavings", amount: 30000 }), ev("2026-12-20", spend(360000)));
  // Dec 13: Savings total = max(0, 0) + SaveHeld 50000 = 50000 >= 30000: accepted
  // Dec 21: B = 100000 + 300000 − 360000 = 40000; S = −30000
  // L = 300000 + take-out 30000 + corr 100000 − 360000 − SaveM 50000 = 20000
  // SaveNow = min(share 50000, 50000 + 0, cap 40000 − 0) = 40000; SaveHeld = max(0, 40000 − 30000) = 10000
  // Round 4 decision 3 (the user's, 2026-12-24; r4-2): the share the cap
  // could not fund is still held: SaveBehind = 50000 − 40000 = 10000.
  // A = 40000 − 10000 − 10000 = 20000 (Jan 10 pay nets 250000 later; it was
  // 30000 when overspending let the unfunded part go); most = 20000
  // check M: 40000 = 20000 + 0 + 50000 − 30000; check H: 40000 = 20000 + 10000 + 10000
  assert.deepEqual(pick(nums(s, at("2026-12-21")), "B", "S", "L", "SaveNow", "SaveHeld", "SaveBehind", "A", "most"), {
    B: 40000, S: -30000, L: 20000, SaveNow: 40000, SaveHeld: 10000, SaveBehind: 10000, A: 20000, most: 20000,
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

test("58. D20: legacy months v = result + corrections − net moves, netted: a positive V is savings, a negative V is Behind", () => {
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
  // Nov: result 100000 − 20000 = 80000; corr = opening 50000 − 10000 = 40000; v = 120000 -> V = 120000: S 120000
  // Dec: result −150000; corr −5000; v = −155000 -> V = 120000 − 155000 = −35000 (netted, D20 point 3):
  // S = max(V, 0) = 0, R = min(V, 0) = −35000 (the per-month split, now replaced, gave S 120000, R −155000)
  assert.deepEqual(st.finished.map((f) => pick(f, "legacy", "result", "corrections", "R", "S")), [
    { legacy: true, result: 80000, corrections: 40000, R: 0, S: 120000 },
    { legacy: true, result: -150000, corrections: -5000, R: -35000, S: 0 },
  ]);
  // Jan 2: LB = 0 (D20); B = −35000 = R + S. L = R −35000; cash = −35000 -> A −35000, Short 35000
  // check H: −35000 = −35000 + 0; §6: L − A = 0
  assert.deepEqual(pick(nums(s, at("2027-01-02")), "B", "R", "S", "LB", "L", "A", "Short", "most", "runOut"), {
    B: -35000, R: -35000, S: 0, LB: 0, L: -35000, A: -35000, Short: 35000, most: 0, runOut: "overdrawn",
  });
});

test("59. ruling: one-off income entered ahead and never confirmed is dropped at month end; a later confirmation counts on its day", () => {
  const gift: EventBody = { type: "income", amount: 50000, name: "gift", method: "manual" };
  const s = scen({ events: [ev("2026-12-20", gift, at("2026-12-03"))] }); // index 0, entered ahead
  // Dec 21, not confirmed, after its day: overdue (round 4 decision 2, the
  // user's of 2026-12-24; r4-1): Exp 0; L = 100000; A = B = 100000 (before
  // round 4: Exp 50000, L 150000)
  assert.deepEqual(pick(nums(s, at("2026-12-21")), "B", "Rcv", "Exp", "L", "A"), { B: 100000, Rcv: 0, Exp: 0, L: 100000, A: 100000 });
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
  // D23: P = Dec 10, E_min = Jan 10, d* = Dec 9 -> H = Jan 11
  assert.deepEqual(pick(nb, "SaveNow", "SaveHeld", "L", "A", "P", "H"), { SaveNow: 5001, SaveHeld: 5001, L: 56665, A: 28332, P: "2026-12-10", H: "2027-01-11" });
  assert.equal(nb.cash.find((c) => c.day === "2026-12-10")!.amount, 56665);

  // (c) the same day: income typed Dec 10, the Dec 10 pay due today and unticked. Pay first:
  // pay share 5001, income share 5000 -> SaveNow 5000; P = Jan 10 (D1), H = Feb 11 (D23: E_min Feb 10, d* Jan 9)
  // A = 33333 − 5000 = 28333; L 56665; check H: 33333 = 28333 + 5000
  const c = scen({
    openingBalance: 0, goal: 10001,
    pay: [pay("job", 33333, { kind: "monthly", day: 10 })],
    events: [ev("2026-12-10", { type: "income", amount: 33333, name: "gig", method: "manual" })],
  });
  assert.deepEqual(pick(nums(c, at("2026-12-10", 800)), "Rcv", "Exp", "SaveNow", "SaveHeld", "L", "A", "P", "H"), {
    Rcv: 33333, Exp: 33333, SaveNow: 5000, SaveHeld: 5000, L: 56665, A: 28333, P: "2027-01-10", H: "2027-02-11",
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
  // P = Feb 20, H = E_min Mar 20 + 1 = Mar 21 (D23); DueBeforeP = Feb 8 rent 110000; Feb 20 +320000, Mar 8 −110000 -> Ahead 0
  // A = 600000 − 110000 = 490000
  assert.deepEqual(pick(nums(mk(100000), at("2027-01-11")), "B", "Rcv", "Exp", "Due", "L", "P", "H", "DueBeforeP", "Ahead", "A"), {
    B: 600000, Rcv: 300000, Exp: 0, Due: 0, L: 600000, P: "2027-02-20", H: "2027-03-21", DueBeforeP: 110000, Ahead: 0, A: 490000,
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
  // cash(today) = 245000; P-5 (no repeating pay; was D23's 13 rents, A −795000): Π = Dec 17 .. Jan 17
  // holds the Jan 10 rent: A = 245000 − 80000 = 165000
  const n17 = nums(s, at("2026-12-17", 780));
  assert.deepEqual(pick(n17, "B", "Due", "L", "A"), { B: 245000, Due: 0, L: 245000, A: 165000 });
  assert.equal(n17.cash[0].amount, 245000);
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
  // §10 / D20: test 35 now has LB 0 (the bridge is retired). L − A = 250000 − 0 = 300000 − 0 − 50000 − 0 + 0 − 0
  const l = savingPlan();
  l.rolloverFrom = "2027-01";
  l.events.push(ev("2026-12-20", spend(100000)));
  const k = nums(l, at("2027-01-05"));
  assert.equal(k.LB, 0);
  assert.equal(checkSixIdentity(k), 0);
  assert.equal(checkSixIdentity({ ...k, LB: 300000 }), 300000); // LB is still a term of the identity
});

test("66. D15/D21 binding: an answer belongs to the payment entered just before it, never re-books an earlier one", () => {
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
  // reach back to Dec 6 either. D21: unanswered, the 20000 is a card credit (the D15 default, an older
  // balance paid, gave C 25000, L 10000): C = −20000 + 40000 − 15000 = 5000; L = 100000 − 70000 = 30000;
  // A = 35000 − 5000 = 30000
  const t = scen({
    events: [
      ev("2026-12-03", cardSpend(30000)),
      ev("2026-12-06", { type: "cardPayment", amount: 50000 }),
      ev("2026-12-10", cardSpend(40000)),
      ev("2026-12-12", { type: "cardPayment", amount: 15000 }),
      ev("2026-12-12", { type: "cardExcessIs", answer: "credit" }, at("2026-12-12", 721)),
    ],
  });
  assert.deepEqual(pick(nums(t, at("2026-12-13")), "B", "C", "L", "A"), { B: 35000, C: 5000, L: 30000, A: 30000 });
  // ... and a stray "olderBalance" must not reach back to the unanswered Dec 6 credit (it would
  // book 20000 of older debt the user never confirmed: C 25000, L 10000). Same figures as above.
  const t2 = structuredClone(t);
  (t2.events[4].body as { answer: string }).answer = "olderBalance";
  assert.deepEqual(pick(nums(t2, at("2026-12-13")), "B", "C", "L", "A"), { B: 35000, C: 5000, L: 30000, A: 30000 });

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

test("67. saving shares: two paychecks on one day go in the order their money moved, as the app knows it (P-2, 2026-12-21: when each was confirmed)", () => {
  // Goal 50006. Dec 5: pay A 100000 (money at 07:00, entered first) and pay B 300000 (money at
  // 06:00, entered 07:10); pay C 600000 expected Dec 20. Rent 150000 on Dec 10 is in the pay
  // period of Dec 5 (to Dec 19): A's cap = max(0, 100000 − 150000) = 0, B's = 150000.
  // D = 1000000; exact shares: A 5000.6, B 15001.8, C 30003.6.
  // Both are ticked with the circle, so the app knows only when each was
  // confirmed: A at 07:00, B at 07:10 (README §8.5 P-2, decided 2026-12-21: the
  // calculators use what the app is told, never the hidden 06:00). Order A, B, C:
  // A = min(round(5000.6), cap 0) → its share is 5001 of the cumulative 5001;
  // B = round(20002.4) − 5001 = 15001; C = 50006 − 20002 = 30004.
  // (Earlier expectation, by the hidden money minute, B first: B 15002;
  // test-changes.md.)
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
  // SaveNow = min(15001, 50006, 1400000 − DueBeforeP 150000 − Ahead 0) = 15001 = SaveHeld
  // P = Dec 20, H = E_min Jan 20 + 1 = Jan 21 (D23); cash: 1400000 − 15001 = 1384999, Dec 10 −150000 -> 1234999,
  // Dec 20 + (600000 − 30004) -> 1804995. A = 1234999
  assert.deepEqual(pick(nums(s, at("2026-12-06")), "B", "SaveM", "L", "SaveNow", "SaveHeld", "P", "H", "A"), {
    B: 1400000, SaveM: 50006, L: 1799994, SaveNow: 15001, SaveHeld: 15001, P: "2026-12-20", H: "2027-01-21", A: 1234999,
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

// =========================================================================
// Round 2 (2026-12-17): the user's decisions D19–D23 (README §8.4, §10, §11).
// Every expected value below was worked by hand from the README (and agrees
// with the worked examples E70–E79 of docs/money-rules/examples.md, which
// were themselves worked by hand by the rules stage). Amounts in minor units.
// =========================================================================

const ub = (typed: number, sameDay?: { templateId: string; occurrence: string; inBalance: boolean }[] | { eventIndex: number; inBalance: boolean }[]): EventBody =>
  ({ type: "updateBalance", typed, ...(sameDay ? { sameDay } : {}) }) as EventBody;
const corrOf = (s: Scenario, m: Moment, month: string) => replay(s, m).corrections.get(month);

// ---------------------------------------------------------------- D19

/**
 * E70. Set up Wed Dec 2 07:00 with 100000 (K0). Pay A 200000 monthly on the
 * 15th (waits for a tick); rent 120000 on the 1st (Dec 1 is before the first
 * day of use: history); phone 5000 on the 20th; Goal 20000. Spending Dec 2–14:
 * 70000 in all. Tue Dec 15 08:00: Update balance K1 (Pay A due
 * that day, so D19 asks "Is Pay A already in this balance?").
 */
const e70 = (typed: number, answer?: boolean): Scenario =>
  scen({
    start: at("2026-12-02", 420), openingBalance: 100000, goal: 20000,
    pay: [pay("payA", 200000, { kind: "monthly", day: 15 })],
    bills: [bill("rent", 120000, { kind: "monthly", day: 1 }), bill("phone", 5000, { kind: "monthly", day: 20 })],
    events: [
      // Dec 2–14: 10000 on Dec 2, then 5000 a day (12 days) = 70000
      ...Array.from({ length: 13 }, (_, i) => ev(`2026-12-${String(i + 2).padStart(2, "0")}`, spend(i === 0 ? 10000 : 5000))),
      { at: at("2026-12-15", 480), enteredAt: at("2026-12-15", 480),
        body: ub(typed, answer === undefined ? undefined : [{ templateId: "payA", occurrence: "2026-12-15", inBalance: answer }]) },
    ],
  });
const tickA = (minute = 720): Event =>
  ({ at: at("2026-12-15", minute), enteredAt: at("2026-12-15", minute), body: { type: "tickPay", templateId: "payA", occurrence: "2026-12-15", amount: 200000, method: "manual" } });
const cashOn = (n: Numbers, day: string) => n.cash.find((c) => c.day === day)?.amount;

test("70. D19 (E70 Y): pay due on the balance's day answered Yes is received, inside the balance, counted once", () => {
  const s = e70(230000, true);
  const n = nums(s, at("2026-12-15", 540));
  // B⁻(K1) = 30000 + Pay A 200000 (inside) = 230000 -> correction(K1) 0; B = X_K1 = 230000
  // corrections(Dec) = K0 100000 + K1 0 = 100000; Rcv 200000, Exp 0; Due = phone Dec 20 5000
  // SaveM = min(20000, 200000) = 20000; L = 200000 + 100000 − (70000 + 5000) − 20000 = 205000
  // share = 20000 × 200000 ÷ 200000 = 20000 (cap: 200000 − bills to Jan 14 (5000 + 120000) = 75000)
  // P = Jan 15 (Dec 15 is today). cash: 230000 − 20000 = 210000; Dec 20 205000; Jan 1 85000;
  // Jan 15 +180000 (net of Jan's share) = 265000; then +55000 a month. m* = 85000, d* = Jan 14
  // E = max(E_min Feb 15, Jan 14) = Feb 15 -> H = Feb 16. DueBeforeP = 5000 + 120000; Ahead 0; A 85000
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "Due", "SaveM", "SaveNow", "SaveHeld", "L", "P", "H", "DueBeforeP", "Ahead", "A", "Short"), {
    B: 230000, Rcv: 200000, Exp: 0, Due: 5000, SaveM: 20000, SaveNow: 20000, SaveHeld: 20000, L: 205000,
    P: "2027-01-15", H: "2027-02-16", DueBeforeP: 125000, Ahead: 0, A: 85000, Short: 0,
  });
  assert.equal(corrOf(s, at("2026-12-15", 540), "2026-12"), 100000);
  assert.equal(cashOn(n, "2026-12-15"), 210000);
  assert.equal(cashOn(n, "2027-01-01"), 85000);
  assert.equal(cashOn(n, "2027-01-15"), 265000);
  // A later tick of the same pay (answered Yes) is the same money: B and every figure stay.
  s.events.push(tickA());
  assert.deepEqual(pick(nums(s, at("2026-12-15", 780)), "B", "Rcv", "L", "A"), { B: 230000, Rcv: 200000, L: 205000, A: 85000 });
});

test("71. D19 (E70 N): answered No, the pay is still to come; its later tick is new money", () => {
  const s = e70(30000, false);
  const n = nums(s, at("2026-12-15", 540));
  // B = 30000 (correction 0). Exp 200000 (plan only), Rcv 0; due today and unticked -> not in cash (D1)
  // L = 0 + 200000 + 100000 − 75000 − 20000 = 205000 (the same plan as Yes); SaveNow 0 (nothing received)
  // cash: 30000 Dec 15–19; 25000 Dec 20; −95000 Jan 1–14; Jan 15 +180000 = 85000 -> A = −95000
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "L", "SaveNow", "A", "Short", "runOut", "P"), {
    B: 30000, Rcv: 0, Exp: 200000, L: 205000, SaveNow: 0, A: -95000, Short: 95000, runOut: "2027-01-01", P: "2027-01-15",
  });
  // 12:00 tick: new money at its own moment: B = 230000, Rcv 200000 -> Case Y's figures
  s.events.push(tickA());
  assert.deepEqual(pick(nums(s, at("2026-12-15", 780)), "B", "Rcv", "Exp", "L", "SaveHeld", "A"), {
    B: 230000, Rcv: 200000, Exp: 0, L: 205000, SaveHeld: 20000, A: 85000,
  });
});

test("72. D19 (E70 U1): unanswered, typed 230000: pay in question, the correction holds it, never counted twice", () => {
  const s = e70(230000);
  const m = at("2026-12-15", 540);
  const n = nums(s, m);
  // in question: not in Rcv, not in Exp, adds nothing to B⁻: correction(K1) = 230000 − 30000 = 200000
  // corrections(Dec) = 300000; SaveM = min(20000, pay of the month 200000 (in question counts)) = 20000
  // L = 0 + 0 + 300000 − 75000 − 20000 = 205000 (counting Pay A as expected too would give 405000: twice)
  // its share 20000 × 200000 ÷ (0 + 0 + 200000) = 20000 is held now; cap B − DueBeforeP = 105000 -> SaveNow 20000
  // A = 230000 − 20000 − 125000 = 85000, as Case Y
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "SaveM", "SaveNow", "SaveHeld", "L", "A"), {
    B: 230000, Rcv: 0, Exp: 0, SaveM: 20000, SaveNow: 20000, SaveHeld: 20000, L: 205000, A: 85000,
  });
  assert.equal(corrOf(s, m, "2026-12"), 300000);
  // 12:00 tick, no answer: arrived (Rcv 200000), cautiously inside K1: B⁻ 230000, correction 0. Nothing moves.
  s.events.push(tickA());
  const m2 = at("2026-12-15", 780);
  assert.deepEqual(pick(nums(s, m2), "B", "Rcv", "Exp", "L", "A"), { B: 230000, Rcv: 200000, Exp: 0, L: 205000, A: 85000 });
  assert.equal(corrOf(s, m2, "2026-12"), 100000);
});

test("73. D19 (E70 U2): unanswered, typed 30000: cautious until answered, then counted once", () => {
  const s = e70(30000);
  // L = 0 + 0 + 100000 − 75000 − 20000 = 5000 (below the truth 205000: cautious)
  // SaveNow: share 20000 but cap B − DueBeforeP − Ahead = 30000 − 125000 -> 0.
  // Round 4 decision 3 (the user's, 2026-12-24; r4-2): the unfunded share is
  // still held (SaveBehind 20000), so A = 30000 − 125000 − 20000 = −115000
  // (short 115000, of which 20000 is this month's saving; it was −95000).
  assert.deepEqual(pick(nums(s, at("2026-12-15", 540)), "B", "Rcv", "Exp", "L", "SaveNow", "SaveBehind", "A"), {
    B: 30000, Rcv: 0, Exp: 0, L: 5000, SaveNow: 0, SaveBehind: 20000, A: -115000,
  });
  // 12:00 tick, no answer: cautiously inside K1: B stays 30000; correction 30000 − 230000 = −200000
  // corrections(Dec) = 100000 − 200000 = −100000; L = 200000 − 100000 − 75000 − 20000 = 5000; A −115000 (round 4: SaveBehind 20000)
  s.events.push(tickA());
  const m2 = at("2026-12-15", 780);
  assert.deepEqual(pick(nums(s, m2), "B", "Rcv", "L", "A"), { B: 30000, Rcv: 200000, L: 5000, A: -115000 });
  assert.equal(corrOf(s, m2, "2026-12"), -100000);
  // "No, it came after" (the tick's inBalance false): B + 200000 at the tick's moment -> Case Y's figures
  s.events.push(ev("2026-12-15", { type: "wasInBalance", eventIndex: s.events.length - 1, answer: false }, at("2026-12-15", 800)));
  const m3 = at("2026-12-15", 840);
  assert.deepEqual(pick(nums(s, m3), "B", "Rcv", "L", "SaveHeld", "A"), { B: 230000, Rcv: 200000, L: 205000, SaveHeld: 20000, A: 85000 });
  assert.equal(corrOf(s, m3, "2026-12"), 100000);
});

/**
 * E71. Set up Tue Dec 1 07:00 with 80000. Gym 3000 on the 15th (by hand);
 * internet 6000 on the 15th (autopay); pay 100000 monthly on the 28th; Goal 0.
 * Spending Dec 1–14: 1500 a day = 21000. Dec 15 09:00: balance K1. Before K1
 * the entries give 80000 − 21000 = 59000. P = Dec 28; Exp(Dec) = 100000.
 */
const e71 = (typed: number, answer?: boolean): Scenario =>
  scen({
    start: at("2026-12-01", 420), openingBalance: 80000,
    pay: [pay("job", 100000, { kind: "monthly", day: 28 })],
    bills: [bill("gym", 3000, { kind: "monthly", day: 15 }), bill("internet", 6000, { kind: "monthly", day: 15 }, { autoPay: true })],
    events: [
      ...Array.from({ length: 14 }, (_, i) => ev(`2026-12-${String(i + 1).padStart(2, "0")}`, spend(1500))),
      { at: at("2026-12-15", 540), enteredAt: at("2026-12-15", 540),
        body: ub(typed, answer === undefined ? undefined : [
          { templateId: "gym", occurrence: "2026-12-15", inBalance: answer },
          { templateId: "internet", occurrence: "2026-12-15", inBalance: answer },
        ]) },
    ],
  });

test("74. D19 (E71): bills due on the balance's day: Yes, No, and unanswered (autopay never taken twice)", () => {
  const m = at("2026-12-15", 600);
  const next = at("2026-12-16", 600);
  // Yes (typed 50000): both paid inside K1: B⁻ 50000, correction 0, bills paid 9000, Due 0
  // L = 100000 (Exp) + 80000 (corrections) − 21000 − 9000 = 150000; A = cash(Dec 15) = 50000
  assert.deepEqual(pick(nums(e71(50000, true), m), "B", "Due", "L", "A"), { B: 50000, Due: 0, L: 150000, A: 50000 });
  // No (typed 59000): both still due: B 59000, Due 9000, L 150000, cash(Dec 15) = 59000 − 9000 = 50000
  const no = e71(59000, false);
  assert.deepEqual(pick(nums(no, m), "B", "Due", "L", "A"), { B: 59000, Due: 9000, L: 150000, A: 50000 });
  // Dec 16: the internet autopay answered No was paid at the end of Dec 15: B 53000, Due 3000 (the gym)
  assert.deepEqual(pick(nums(no, next), "B", "Due", "L", "A"), { B: 53000, Due: 3000, L: 150000, A: 50000 });
  // No answer (typed 50000, both were in fact out): still due, not taken from B: B⁻ 59000, correction −9000
  // L = 100000 + (80000 − 9000) − 21000 − 9000 = 141000; A = 50000 − 9000 = 41000
  const un = e71(50000);
  assert.deepEqual(pick(nums(un, m), "B", "Due", "L", "A"), { B: 50000, Due: 9000, L: 141000, A: 41000 });
  assert.equal(corrOf(un, m, "2026-12"), 71000);
  // Dec 16: an unanswered autopay is not paid automatically (taking it would count it twice): B stays 50000
  assert.deepEqual(pick(nums(un, next), "B", "Due", "L", "A"), { B: 50000, Due: 9000, L: 141000, A: 41000 });
  // A later tick of the unanswered gym (no answer): cautiously not inside K1: B − 3000 at its moment
  un.events.push({ at: at("2026-12-16", 720), enteredAt: at("2026-12-16", 720), body: { type: "tickBill", templateId: "gym", occurrence: "2026-12-15", amount: 3000, method: "manual" } });
  // B = 47000; Due 6000 (internet); L = 100000 + 71000 − 21000 − 3000 − 6000 = 141000; A = 47000 − 6000
  assert.deepEqual(pick(nums(un, at("2026-12-16", 780)), "B", "Due", "L", "A"), { B: 47000, Due: 6000, L: 141000, A: 41000 });
});

test("75. D19: spending entered ahead for the balance's day: Yes, No, unanswered", () => {
  // Set up Dec 1 09:00 with 100000. On Dec 5 the user enters 3000 of spending for Dec 10.
  // Dec 10 10:00: balance K1 asks "Is it already in this balance?". No pay: P = Jan 1.
  const mk = (typed: number, answer?: boolean): Scenario =>
    scen({
      events: [
        { at: at("2026-12-10", 600), enteredAt: at("2026-12-05", 600), body: spend(3000) },
        { at: at("2026-12-10", 600), enteredAt: at("2026-12-10", 600), body: ub(typed, answer === undefined ? undefined : [{ eventIndex: 0, inBalance: answer }]) },
      ],
    });
  const m = at("2026-12-10", 660);
  const next = at("2026-12-11", 600);
  // Before K1 (Dec 10 09:00) it is ordinary spending of the day: B 97000
  assert.deepEqual(pick(nums(mk(100000, false), at("2026-12-10", 540)), "B", "Due", "L"), { B: 97000, Due: 0, L: 97000 });
  // Yes (typed 97000): spending done, inside K1: correction 0; B 97000; L = 100000 − 3000; Due 0
  assert.deepEqual(pick(nums(mk(97000, true), m), "B", "Due", "L", "A"), { B: 97000, Due: 0, L: 97000, A: 97000 });
  assert.deepEqual(pick(nums(mk(97000, true), next), "B", "Due", "L", "A"), { B: 97000, Due: 0, L: 97000, A: 97000 });
  // No (typed 100000): lowers B at the end of Dec 10: Dec 10 B 100000, Due 3000, L 97000, A 97000
  const no = mk(100000, false);
  assert.deepEqual(pick(nums(no, m), "B", "Due", "L", "A"), { B: 100000, Due: 3000, L: 97000, A: 97000 });
  // Dec 11: B 97000, Due 0
  assert.deepEqual(pick(nums(no, next), "B", "Due", "L", "A"), { B: 97000, Due: 0, L: 97000, A: 97000 });
  // Unanswered (typed 100000): as a bill still due: held in Due and cash, never taken from B
  const un = mk(100000);
  assert.deepEqual(pick(nums(un, m), "B", "Due", "L", "A"), { B: 100000, Due: 3000, L: 97000, A: 97000 });
  assert.deepEqual(pick(nums(un, next), "B", "Due", "L", "A"), { B: 100000, Due: 3000, L: 97000, A: 97000 });
  // Unanswered, typed 97000 (it was in fact out): correction −3000, still held once more: L = 97000 − 3000
  assert.deepEqual(pick(nums(mk(97000), next), "B", "Due", "L", "A"), { B: 97000, Due: 3000, L: 94000, A: 94000 });
});

test("76. D19: one-off income entered ahead for the balance's day: Yes, No, unanswered (as pay in question)", () => {
  // Set up Dec 1 09:00 with 100000, Goal 10000. On Dec 5 the user enters a 50000 gift due Dec 10.
  // Dec 10 10:00: balance K1 asks about it. No repeating pay.
  const mk = (typed: number, answer?: boolean): Scenario =>
    scen({
      goal: 10000,
      events: [
        { at: at("2026-12-10", 600), enteredAt: at("2026-12-05", 600), body: { type: "income", amount: 50000, name: "gift", method: "manual" } },
        { at: at("2026-12-10", 600), enteredAt: at("2026-12-10", 600), body: ub(typed, answer === undefined ? undefined : [{ eventIndex: 0, inBalance: answer }]) },
      ],
    });
  const m = at("2026-12-10", 660);
  // Yes (typed 150000): received inside K1: Rcv 50000, correction 0, corrections(Dec) 100000
  // SaveM = min(10000, 50000) = 10000; L = 50000 + 100000 − 10000 = 140000; share 10000; A = 150000 − 10000
  assert.deepEqual(pick(nums(mk(150000, true), m), "B", "Rcv", "Exp", "SaveM", "SaveHeld", "L", "A"), {
    B: 150000, Rcv: 50000, Exp: 0, SaveM: 10000, SaveHeld: 10000, L: 140000, A: 140000,
  });
  // No (typed 100000): still expected (waits for its confirmation): Exp 50000; no saving funded yet
  // L = 50000 + 100000 − 10000 = 140000; A = 100000
  const no = mk(100000, false);
  assert.deepEqual(pick(nums(no, m), "B", "Rcv", "Exp", "SaveHeld", "L", "A"), { B: 100000, Rcv: 0, Exp: 50000, SaveHeld: 0, L: 140000, A: 100000 });
  // its confirmation at 15:00 is new money: B 150000, Rcv 50000
  no.events.push({ at: at("2026-12-10", 900), enteredAt: at("2026-12-10", 900), body: { type: "confirmIncome", eventIndex: 0, amount: 50000 } });
  assert.deepEqual(pick(nums(no, at("2026-12-10", 960)), "B", "Rcv", "Exp", "L", "A"), { B: 150000, Rcv: 50000, Exp: 0, L: 140000, A: 140000 });
  // Unanswered, typed 150000: in question: Rcv 0, Exp 0; correction 150000 − 100000 = 50000
  // SaveM = min(10000, 50000 in question) = 10000; L = 150000 − 10000 = 140000; its share 10000 held; A 140000
  assert.deepEqual(pick(nums(mk(150000), m), "B", "Rcv", "Exp", "SaveM", "SaveHeld", "L", "A"), {
    B: 150000, Rcv: 0, Exp: 0, SaveM: 10000, SaveHeld: 10000, L: 140000, A: 140000,
  });
  // Unanswered, typed 100000 (it had not come): L = 100000 − 10000 = 90000, A = 100000 − 10000 = 90000
  // (below the true figures 140000 / 100000: cautious)
  const un = mk(100000);
  assert.deepEqual(pick(nums(un, m), "B", "Rcv", "Exp", "SaveHeld", "L", "A"), { B: 100000, Rcv: 0, Exp: 0, SaveHeld: 10000, L: 90000, A: 90000 });
  // its confirmation, no answer: arrived, cautiously inside K1 (B unchanged); correction −50000
  // Rcv 50000; L = 50000 + (100000 − 50000) − 10000 = 90000; A 90000
  un.events.push({ at: at("2026-12-10", 900), enteredAt: at("2026-12-10", 900), body: { type: "confirmIncome", eventIndex: 0, amount: 50000 } });
  assert.deepEqual(pick(nums(un, at("2026-12-10", 960)), "B", "Rcv", "L", "A"), { B: 100000, Rcv: 50000, L: 90000, A: 90000 });
});

test("77. D19 at Setup: a direct deposit due on the setup day is asked about", () => {
  // Set up Tue Dec 15 08:00 with 50000. Salary 100000 monthly on the 15th, direct deposit. Goal 0.
  const mk = (answer?: boolean): Scenario =>
    scen({
      start: at("2026-12-15", 480), openingBalance: 50000,
      pay: [pay("job", 100000, { kind: "monthly", day: 15 }, true)],
      ...(answer === undefined ? {} : { openingSameDay: [{ templateId: "job", occurrence: "2026-12-15", inBalance: answer }] }),
    });
  const m = at("2026-12-15", 600);
  // Yes: received inside the opening balance: Rcv 100000, correction 50000 − 100000; L = 100000 − 50000
  assert.deepEqual(pick(nums(mk(true), m), "B", "Rcv", "Exp", "L", "A"), { B: 50000, Rcv: 100000, Exp: 0, L: 50000, A: 50000 });
  // No: not assumed to arrive later that day: still to come (Exp 100000), counted only when ticked
  // L = 100000 + 50000 = 150000; A = 50000 (due today, unticked: not cash)
  const no = mk(false);
  assert.deepEqual(pick(nums(no, m), "B", "Rcv", "Exp", "L", "A"), { B: 50000, Rcv: 0, Exp: 100000, L: 150000, A: 50000 });
  // ... the next day it is not assumed to have arrived either; its day has
  // passed unticked, so it is overdue (round 4, the user's answer of
  // 2026-12-24; r4-9): not still to come (Exp 0; it was 100000)
  assert.deepEqual(pick(nums(no, at("2026-12-16")), "B", "Rcv", "Exp"), { B: 50000, Rcv: 0, Exp: 0 });
  // Unanswered: in question: Rcv 0, Exp 0, B 50000; L = 50000; A 50000
  assert.deepEqual(pick(nums(mk(), m), "B", "Rcv", "Exp", "L", "A"), { B: 50000, Rcv: 0, Exp: 0, L: 50000, A: 50000 });
});

test("78. D19 point 3: a newer balance the same day asks again about an item answered No; the newest answer counts", () => {
  // E70's budget: K1 at 08:00 answered No (typed 30000); K2 at 10:00 typed 230000 answered Yes.
  const s = e70(30000, false);
  s.events.push({ at: at("2026-12-15", 600), enteredAt: at("2026-12-15", 600), body: ub(230000, [{ templateId: "payA", occurrence: "2026-12-15", inBalance: true }]) });
  // Pay A is inside K2: received, correction(K2) = 230000 − (30000 + 200000) = 0 -> Case Y's figures
  assert.deepEqual(pick(nums(s, at("2026-12-15", 660)), "B", "Rcv", "Exp", "L", "SaveHeld", "A"), {
    B: 230000, Rcv: 200000, Exp: 0, L: 205000, SaveHeld: 20000, A: 85000,
  });
  // K2 left unanswered instead: the newest balance has no answer, so Pay A is in question (U1's figures)
  const t = e70(30000, false);
  t.events.push({ at: at("2026-12-15", 600), enteredAt: at("2026-12-15", 600), body: ub(230000) });
  assert.deepEqual(pick(nums(t, at("2026-12-15", 660)), "B", "Rcv", "Exp", "L", "SaveHeld", "A"), {
    B: 230000, Rcv: 0, Exp: 0, L: 205000, SaveHeld: 20000, A: 85000,
  });
});

// ---------------------------------------------------------------- D20

/**
 * E72. A legacy budget (rules version 1) set up Tue Sep 1 08:00 with 20000.
 * Pay 300000 monthly on the 5th (ticked); internet 10000 monthly on the 15th
 * (by hand). From Dec the monthly saving is 20000. Sep: pay ticked, spending
 * 240000, internet never ticked. Oct: pay and internet ticked, spending
 * 200000 by Oct 19 (Oct 8 4000 + Oct 12 196000); Oct 20 10:00 balance typed
 * 158500 (K1); spending 120000 after it (Oct 22 116000 + Oct 26 4000); a jar
 * move of 5000 on Oct 25. Nov: nothing. Dec: pay Dec 5 ticked; spending 90000
 * by Dec 9. Version 2 first opens it Thu Dec 10 09:00 (rolloverFrom Dec).
 */
const e72 = (): Scenario =>
  scen({
    start: at("2026-09-01", 480), openingBalance: 20000, goal: 0,
    rolloverFrom: "2026-12", migratedAt: at("2026-12-10", 540), migrationRuns: [at("2026-12-10", 545)],
    pay: [pay("job", 300000, { kind: "monthly", day: 5 }, false, "2026-09-01")],
    bills: [bill("internet", 10000, { kind: "monthly", day: 15 }, { from: "2026-09-01" })],
    events: [
      tickPayEv("job", "2026-09-05", 300000),
      ev("2026-09-10", spend(240000)),
      tickPayEv("job", "2026-10-05", 300000),
      ev("2026-10-08", spend(4000)), // index 3
      ev("2026-10-12", spend(196000)),
      ev("2026-10-15", { type: "tickBill", templateId: "internet", occurrence: "2026-10-15", amount: 10000, method: "manual" }),
      { at: at("2026-10-20", 600), enteredAt: at("2026-10-20", 600), body: ub(158500) },
      ev("2026-10-22", spend(116000)),
      ev("2026-10-25", { type: "moveToSavings", amount: 5000 }),
      ev("2026-10-26", spend(4000)), // index 9
      ev("2026-12-01", { type: "setGoal", amount: 20000 }),
      tickPayEv("job", "2026-12-05", 300000),
      ev("2026-12-08", spend(90000)),
    ],
  });

test("79. D20 (E72): legacy months are netted (V), legacy savings are never cash (LB = 0)", () => {
  const s = e72();
  const m = at("2026-12-10", 600);
  const st = replay(s, m);
  // v1(Sep) = pay 300000 + correction 20000 − spending 240000 − internet 10000 (unpaid, spent) = 70000
  // v1(Oct) = 300000 − (320000 + 10000) + correction (158500 − 160000 = −1500) − net moves 5000 = −36500
  // v1(Nov) = 0 (nothing entered or ticked). V = 33500 netted: S = 33500 + Moved 5000 = 38500, R = 0
  // (the per-month split this replaces would give S 75000, R −36500)
  assert.deepEqual(st.finished.map((f) => f.month), ["2026-09", "2026-10", "2026-11"]);
  const n = nums(s, m);
  // B = 38500 + 300000 − 90000 = 248500; Due = internet Dec 15 10000; SaveM 20000 (Dec 5 share)
  // L = 300000 − 90000 − 10000 − 20000 + R 0 = 180000; cash = 248500 − 20000 − 38500 = 190000 to Dec 14,
  // 180000 Dec 15 – Jan 4, Jan 5 +280000 ... A = 180000 (the retired bridge would show 218500)
  assert.deepEqual(pick(n, "B", "Rcv", "Exp", "Due", "SaveM", "SaveHeld", "S", "R", "L", "P", "A", "LB"), {
    B: 248500, Rcv: 300000, Exp: 0, Due: 10000, SaveM: 20000, SaveHeld: 20000, S: 38500, R: 0, L: 180000,
    P: "2027-01-05", A: 180000, LB: 0,
  });
  // B at the end of October = 158500 − 120000 = 38500 = S_legacy
  assert.equal(st.bankAt("2026-10-31"), 38500);
  // Idempotency (D20 point 8): the migration runs (Dec 10 09:05) change no number at any moment
  const noRuns = e72();
  delete noRuns.migrationRuns;
  for (const k of [at("2026-12-10", 546), at("2026-12-10", 600), at("2026-12-20")]) assert.deepEqual(numbersAt(s, k), numbersAt(noRuns, k));
});

test("80. D20 + D22 (E72): deleting a legacy entry before a balance moves nothing; after it changes V", () => {
  // Dec 12: delete the Oct 8 spend of 4000 (entered Oct 8, inside K1): correction(K1) = 158500 − 164000
  // = −5500; v1(Oct) = 300000 − (316000 + 10000) − 5500 − 5000 = −36500: V, S and B unchanged
  const a = e72();
  a.events.push(ev("2026-12-12", { type: "delete", eventIndex: 3 }));
  assert.deepEqual(pick(nums(a, at("2026-12-12", 780)), "B", "S", "R", "L", "A"), { B: 248500, S: 38500, R: 0, L: 180000, A: 180000 });
  // Instead delete the Oct 26 spend (after K1): B = 252500; v1(Oct) = −32500; V = 37500; S = 42500
  // L = 180000; A = 252500 − 20000 − 42500 − 10000 = 180000; check M: 252500 = 180000 + 10000 + 20000 + 42500
  const b = e72();
  b.events.push(ev("2026-12-12", { type: "delete", eventIndex: 9 }));
  assert.deepEqual(pick(nums(b, at("2026-12-12", 780)), "B", "S", "R", "L", "A"), { B: 252500, S: 42500, R: 0, L: 180000, A: 180000 });
});

test("81. D20 §10.2 M3: a version-1 balance keeps the released app's readings (a) and (b)", () => {
  // Legacy budget set up Oct 1 09:00 with 100000; rolloverFrom Dec (migratedAt Dec 1 00:00).
  // Internet 5000 on autopay on Oct 20. Oct 20 10:00: balance typed 95000 (version 1, no answers).
  const s = scen({
    start: at("2026-10-01", 540), rolloverFrom: "2026-12",
    bills: [bill("internet", 5000, { kind: "monthly", day: 20 }, { autoPay: true, from: "2026-10-01" })],
    events: [{ at: at("2026-10-20", 600), enteredAt: at("2026-10-20", 600), body: ub(95000) }],
  });
  // (b): the autopay due that day is "already in" (the released app counted it from midnight):
  // B⁻ = 100000 − 5000 = 95000, correction 0; B 95000; paid, nothing due. L = 100000 − 5000 = 95000
  assert.deepEqual(pick(nums(s, at("2026-10-21")), "B", "Due", "L"), { B: 95000, Due: 0, L: 95000 });
  // (a): income dated Oct 15 entered Oct 22 (after K1, before the migration), unanswered. The
  // released app counted it on top of the balance (B 98000); under the user's legacy-balance
  // decision of 2026-12-21 (D2, test-changes D2-1) money in follows D7's cautious reading, already
  // inside K1: B⁻(K1) = 100000 − 5000 + 3000 = 98000; correction(K1) = 95000 − 98000 = −3000;
  // B = 95000 (the reconciled balance); Rcv 3000; L = 100000 − 5000 + 3000 − 3000 = 95000
  s.events.push({ at: at("2026-10-15"), enteredAt: at("2026-10-22"), body: { type: "income", amount: 3000, name: "gift", method: "manual" } });
  assert.deepEqual(pick(nums(s, at("2026-10-23")), "B", "Rcv", "L"), { B: 95000, Rcv: 3000, L: 95000 });
  // Money out keeps the released app's reading (on top), which is D7's cautious one too: a spend of
  // 2000 dated Oct 16 entered Oct 22: B = 95000 − 2000 = 93000; L = 95000 − 2000 = 93000
  const out = structuredClone(s);
  out.events.push({ at: at("2026-10-16"), enteredAt: at("2026-10-22", 60), body: { type: "spend", amount: 2000, name: "x", category: "Food", method: "manual" } });
  assert.deepEqual(pick(nums(out, at("2026-10-23")), "B", "L"), { B: 93000, L: 93000 });
  const v2 = structuredClone(s);
  delete v2.rolloverFrom;
  // the same as a version-2 budget: the autopay is unanswered (still due, not taken), the income inside
  // B = 95000; correction(K1) = 95000 − 100000 = −5000; Due 5000; Rcv 3000;
  // corrections(Oct) = 100000 − 5000 − 3000 (the income is inside) = 92000; L = 3000 + 92000 − 5000 = 90000
  assert.deepEqual(pick(nums(v2, at("2026-10-23")), "B", "Rcv", "Due", "L"), { B: 95000, Rcv: 3000, Due: 5000, L: 90000 });
});

// ---------------------------------------------------------------- D21

test("82. D21 (E73): refunds reduce what is owed first; a payment above it is a card credit unless confirmed", () => {
  const refundCard = (amount: number): EventBody => ({ type: "refund", amount, to: "card", name: "x", method: "manual" });
  // Set up Dec 1 07:00 with 100000; card question answered "nothing owed" (a set of 0). No pay, no bills.
  const base = (): Scenario =>
    scen({
      start: at("2026-12-01", 420),
      events: [
        { at: at("2026-12-01", 425), enteredAt: at("2026-12-01", 425), body: { type: "cardSet", owed: 0 } },
        ev("2026-12-03", cardSpend(10000)),
        ev("2026-12-05", refundCard(3000)),
        ev("2026-12-08", { type: "cardPayment", amount: 10000 }),
        ev("2026-12-10", cardSpend(5000)),
      ],
    });
  const s = base();
  // Dec 3: C 10000, L 90000, A 90000. Dec 5: C 7000 (refund off the debt), L 93000, A 93000
  assert.deepEqual(pick(nums(s, at("2026-12-04")), "B", "C", "L", "A"), { B: 100000, C: 10000, L: 90000, A: 90000 });
  assert.deepEqual(pick(nums(s, at("2026-12-06")), "B", "C", "L", "A"), { B: 100000, C: 7000, L: 93000, A: 93000 });
  // Dec 8, unanswered: verified debt 7000, extra 3000 is a credit: C −3000; B 90000; L 93000 (a transfer);
  // A = 90000 − max(C, 0) = 90000 (a credit is not cash); L − A = 3000 = max(−C, 0)
  assert.deepEqual(pick(nums(s, at("2026-12-09")), "B", "C", "L", "A", "most"), { B: 90000, C: -3000, L: 93000, A: 90000, most: 90000 });
  // Dec 10: the credit pays for the purchase first: C 2000, L 88000, A 88000
  assert.deepEqual(pick(nums(s, at("2026-12-11")), "B", "C", "L", "A"), { B: 90000, C: 2000, L: 88000, A: 88000 });
  // "No, I owed more" on Dec 8: older card balance paid 3000 (lowers L, not spending); C = 0
  const older = base();
  older.events.splice(4, 0, ev("2026-12-08", { type: "cardExcessIs", answer: "olderBalance" }, at("2026-12-08", 730)));
  assert.deepEqual(pick(nums(older, at("2026-12-09")), "B", "C", "L", "A"), { B: 90000, C: 0, L: 90000, A: 90000 });
  assert.deepEqual(pick(nums(older, at("2026-12-11")), "B", "C", "L", "A"), { B: 90000, C: 5000, L: 85000, A: 85000 });
});

test("83. D21 class C (MR-33): typing the real balance after a refund and a full payment books nothing", () => {
  const s = scen({
    openingBalance: 0,
    events: [
      ev("2026-12-02", { type: "income", amount: 300000, name: "pay", method: "manual" }),
      ev("2026-12-03", cardSpend(10000)),
      ev("2026-12-04", { type: "refund", amount: 3000, to: "card", name: "x", method: "manual" }),
      ev("2026-12-05", { type: "cardPayment", amount: 10000 }),
      ev("2026-12-06", ub(290000)),
    ],
  });
  // C = 10000 − 3000 − 10000 = −3000 (credit); B before = 300000 − 10000 = 290000 -> correction 0
  // L = 300000 + refund 3000 − card purchases 10000 = 293000; A = 290000; check M: 290000 = 293000 − 3000
  assert.deepEqual(pick(nums(s, at("2026-12-07")), "B", "C", "L", "A"), { B: 290000, C: -3000, L: 293000, A: 290000 });
});

// ---------------------------------------------------------------- D22

test("84. D22 (E74): deleting, editing and adding entries before a balance never moves B at the balance", () => {
  // Set up Dec 1 07:00 with 100000 (K0). Rent 50000 monthly on the 5th (by hand); pay 200000 on the 28th.
  // Dec 3 coffee 2000; Dec 5 rent ticked 50000; Thu Dec 10 09:00 balance typed 45000 (K1).
  const s = scen({
    start: at("2026-12-01", 420),
    pay: [pay("job", 200000, { kind: "monthly", day: 28 })],
    bills: [bill("rent", 50000, { kind: "monthly", day: 5 })],
    events: [
      ev("2026-12-03", spend(2000)), // 0
      ev("2026-12-05", { type: "tickBill", templateId: "rent", occurrence: "2026-12-05", amount: 50000, method: "manual" }), // 1
      { at: at("2026-12-10", 540), enteredAt: at("2026-12-10", 540), body: ub(45000) }, // 2
    ],
  });
  // Dec 10: B⁻ 48000, correction −3000; L = 200000 + 97000 − 2000 − 50000 = 245000; A 45000
  assert.deepEqual(pick(nums(s, at("2026-12-10", 600)), "B", "Due", "L", "A"), { B: 45000, Due: 0, L: 245000, A: 45000 });
  // Dec 12: delete the coffee: B⁻ 50000, correction −5000; B 45000; L = 200000 + 95000 − 50000 = 245000
  s.events.push(ev("2026-12-12", { type: "delete", eventIndex: 0 }));
  assert.deepEqual(pick(nums(s, at("2026-12-12", 780)), "B", "Due", "L", "A"), { B: 45000, Due: 0, L: 245000, A: 45000 });
  // Dec 13: edit the rent tick to 48000: B⁻ 52000, correction −7000; Due 2000 (the rest)
  // L = 200000 + 93000 − 48000 − 2000 = 243000; A = 45000 − 2000 = 43000
  s.events.push(ev("2026-12-13", { type: "edit", eventIndex: 1, amount: 48000 }));
  assert.deepEqual(pick(nums(s, at("2026-12-13", 780)), "B", "Due", "L", "A"), { B: 45000, Due: 2000, L: 243000, A: 43000 });
  // Dec 14: delete the rent tick: B⁻ 100000, correction −55000; Due 50000; L = 200000 + 45000 − 50000
  // A = 45000 − 50000 = −5000: short 50.00 until Dec 28; runs out today
  s.events.push(ev("2026-12-14", { type: "delete", eventIndex: 1 }));
  assert.deepEqual(pick(nums(s, at("2026-12-14", 780)), "B", "Due", "L", "A", "Short", "runOut", "P"), {
    B: 45000, Due: 50000, L: 195000, A: -5000, Short: 5000, runOut: "2026-12-14", P: "2026-12-28",
  });
  // Dec 15: lunch 1500 dated Dec 8, created after K1. Unanswered: cautiously not inside: B 43500, L 193500
  s.events.push({ at: at("2026-12-08"), enteredAt: at("2026-12-15"), body: spend(1500) });
  const lunch = s.events.length - 1;
  assert.deepEqual(pick(nums(s, at("2026-12-15", 780)), "B", "L"), { B: 43500, L: 193500 });
  // Answered Yes: inside K1: B⁻ 98500, correction −53500; B 45000; L = 200000 + 46500 − 1500 − 50000
  s.events.push(ev("2026-12-15", { type: "wasInBalance", eventIndex: lunch, answer: true }, at("2026-12-15", 800)));
  assert.deepEqual(pick(nums(s, at("2026-12-15", 840)), "B", "L"), { B: 45000, L: 195000 });
});

test("85. D22: an edit after a balance of an entry made after it moves B from its date (counted after)", () => {
  // Set up Dec 1 with 100000; Dec 5 balance 100000; Dec 6 spend 3000 typed as 30000; edited Dec 8 to 3000.
  const s = scen({
    events: [ev("2026-12-05", ub(100000)), ev("2026-12-06", spend(30000)), ev("2026-12-08", { type: "edit", eventIndex: 1, amount: 3000 })],
  });
  // Dec 7: B 70000, L 70000. Dec 8: B 97000, L 97000 (the entry counts after K1 with its new amount)
  assert.deepEqual(pick(nums(s, at("2026-12-07")), "B", "L"), { B: 70000, L: 70000 });
  assert.deepEqual(pick(nums(s, at("2026-12-08", 780)), "B", "L"), { B: 97000, L: 97000 });
});

// ---------------------------------------------------------------- D23

test("86. D23 point 5: quarterly and yearly items (monthly with an interval) fall only in their months", () => {
  const q = { rhythm: { kind: "monthly", day: 15, interval: 3, anchorMonth: 2 } as Rhythm, from: "2026-12-01" };
  assert.deepEqual(occurrences(q, "2026-12-01", "2027-12-31"), ["2027-02-15", "2027-05-15", "2027-08-15", "2027-11-15"]);
  const y = { rhythm: { kind: "monthly", day: 31, interval: 12, anchorMonth: 2 } as Rhythm, from: "2026-12-01" };
  // Feb 31 clamps to Feb 28 2027 and Feb 29 2028
  assert.deepEqual(occurrences(y, "2026-12-01", "2028-12-31"), ["2027-02-28", "2028-02-29"]);
  const every = { rhythm: { kind: "monthly", day: 5, interval: 1 } as Rhythm, from: "2026-12-01" };
  assert.deepEqual(occurrences(every, "2026-12-01", "2027-02-28"), ["2026-12-05", "2027-01-05", "2027-02-05"]);
});

/** Today Thu Dec 17 2026, set up today at 07:00 with B (earlier items are history). Goal 0. */
const d23 = (B: number, pays: PayTemplate[], bills: BillTemplate[]): Scenario =>
  scen({ start: at("2026-12-17", 420), openingBalance: B, pay: pays, bills });
const yearly = (id: string, amount: number, day: number, month: number) =>
  bill(id, amount, { kind: "monthly", day, interval: 12, anchorMonth: month });

test("87. D23 (E75): weekly pay; the window reaches March, where the yearly bill and rent dip lowest", () => {
  const s = d23(60000, [pay("job", 50000, { kind: "weekly", start: "2026-12-18" })],
    [bill("rent", 180000, { kind: "monthly", day: 1 }), yearly("car", 60000, 10, 2)]);
  const n = nums(s, at("2026-12-17", 720));
  // cash: Dec 17 60000; Dec 18 110000; Dec 25 160000; Jan 1 30000; Jan 29 230000; Feb 1 50000;
  // Feb 5 100000; Feb 10 40000; Feb 26 190000; Mar 1–4 10000 (lowest); Mar 5 60000; Apr 1 30000; May 1 100000
  // E_min = Jan 18; d* = Mar 4 -> E = Mar 4, H = Mar 5. A = 10000; Ahead = cash(Dec 17) 60000 − 10000
  assert.deepEqual(pick(n, "P", "H", "A", "DueBeforeP", "Ahead"), { P: "2026-12-18", H: "2027-03-05", A: 10000, DueBeforeP: 0, Ahead: 50000 });
  assert.deepEqual(["2027-01-01", "2027-02-10", "2027-03-01", "2027-03-04"].map((d) => cashOn(n, d)), [30000, 40000, 10000, 10000]);
  assert.equal(n.cash.at(-1)!.day, "2027-03-04");
});

test("88. D23 (E76): biweekly pay; the March insurance is only replaced by July's third payday", () => {
  const s = d23(120000, [pay("job", 100000, { kind: "biweekly", start: "2026-12-18" })],
    [bill("rent", 200000, { kind: "monthly", day: 1 }), yearly("car", 90000, 15, 3)]);
  const n = nums(s, at("2026-12-17", 720));
  // cash: Jan 1 120000; Mar 15 130000; Apr 1, May 1, Jun 1, Jul 1: 30000 (lowest, latest Jul 1);
  // Jul 30 330000 (three paydays in July). E_min Jan 18; d* Jul 1 -> H = Jul 2; A 30000; Ahead 90000
  assert.deepEqual(pick(n, "P", "H", "A", "DueBeforeP", "Ahead"), { P: "2026-12-18", H: "2027-07-02", A: 30000, DueBeforeP: 0, Ahead: 90000 });
  assert.deepEqual(["2027-03-15", "2027-04-01", "2027-07-01"].map((d) => cashOn(n, d)), [130000, 30000, 30000]);
});

test("89. D23 (E77): twice-monthly pay; every intermediate deadline, the lowest is March's rent", () => {
  const s = d23(100000, [pay("job", 110000, { kind: "twiceMonthly", days: [1, 15] })],
    [bill("rent", 150000, { kind: "monthly", day: 3 }), bill("utilities", 30000, { kind: "monthly", day: 20 }), yearly("tax", 100000, 16, 2)]);
  const n = nums(s, at("2026-12-17", 720));
  // cash: Dec 20 70000; Jan 3 30000; Feb 16 80000; Feb 20 50000; Mar 3–14 10000; then +40000 a month
  // P = Jan 1; E_min Feb 1; d* Mar 14 -> H Mar 15; A 10000; DueBeforeP 30000; Ahead = 70000 − 10000
  assert.deepEqual(pick(n, "P", "H", "A", "DueBeforeP", "Ahead"), { P: "2027-01-01", H: "2027-03-15", A: 10000, DueBeforeP: 30000, Ahead: 60000 });
  assert.deepEqual(["2026-12-20", "2027-01-03", "2027-02-16", "2027-02-20", "2027-03-03"].map((d) => cashOn(n, d)), [70000, 30000, 80000, 50000, 10000]);
});

test("90. D23 (E78): monthly pay; the yearly insurance in February is held from today", () => {
  const s = d23(120000, [pay("job", 300000, { kind: "monthly", day: 25 })],
    [bill("rent", 200000, { kind: "monthly", day: 1 }), bill("car", 50000, { kind: "monthly", day: 10 }), yearly("ins", 120000, 20, 2)]);
  const n = nums(s, at("2026-12-17", 720));
  // cash: Dec 17–24 120000; Dec 25 420000; Jan 1 220000; Jan 10 170000; Feb 20–24 100000; Feb 25 400000
  // P = Dec 25; E_min Jan 25; d* Feb 24 -> H Feb 25; A 100000; Ahead 20000
  assert.deepEqual(pick(n, "P", "H", "A", "DueBeforeP", "Ahead"), { P: "2026-12-25", H: "2027-02-25", A: 100000, DueBeforeP: 0, Ahead: 20000 });
  assert.deepEqual(["2027-01-10", "2027-02-20"].map((d) => cashOn(n, d)), [170000, 100000]);
});

test("91. P-5 (E79, revised by the user's decision of 2026-12-21): irregular income plans over Π = [today, today ⊕ 1 month]; later bills are the projected gap", () => {
  const s = d23(200000, [], [bill("rent", 150000, { kind: "monthly", day: 1 }), bill("phone", 5000, { kind: "monthly", day: 20 })]);
  const n = nums(s, at("2026-12-17", 720));
  // No repeating pay, no expected date: planEnd = Dec 17 ⊕ 1 month = Jan 17 2027 = P; H = Jan 18.
  // cash: Dec 20 195000; Jan 1 45000 = A (lowest in Π); DueBeforeP = phone 5000 + rent 150000 = 155000; Ahead 0.
  // G over (Jan 17, Mar 17]: Jan 20 40000, Feb 1 −110000, Feb 20 −115000, Mar 1 −265000 → G = 265000 − 0.
  // (Before P-5, D23's 13-month cap gave A −1815000, Short 1815000: test-changes.md, P-5 decision row.)
  assert.deepEqual(pick(n, "P", "H", "A", "Short", "DueBeforeP", "Ahead", "runOut", "most", "G"), {
    P: "2027-01-17", H: "2027-01-18", A: 45000, Short: 0, DueBeforeP: 155000, Ahead: 0, runOut: null, most: 45000, G: 265000,
  });
});

test("92. D23: E_min = P ⊕ 1 month clamps to the shorter month (pay on the 31st)", () => {
  // Today Jan 20 2027; pay 100000 on the 31st -> P = Jan 31; E_min = Feb 28 2027. Nothing dips: H = Mar 1.
  const s = scen({ start: at("2027-01-20", 420), openingBalance: 10000, pay: [pay("job", 100000, { kind: "monthly", day: 31 })] });
  assert.deepEqual(pick(nums(s, at("2027-01-20", 720)), "P", "H", "A"), { P: "2027-01-31", H: "2027-03-01", A: 10000 });
});

// ------------------------- found while cross-checking the two oracles (2026-12-17)

test("93. D20 §10.3 with the legacy-balance decision: a late pay tick after the setup balance of a legacy budget is read as already inside it (D7's cautious reading), not on top", () => {
  // Legacy budget set up Mon Oct 26 2026 09:00 with 100000; rolloverFrom Dec (migratedAt Dec 1 00:00).
  // Pay 50000 monthly on the 10th (by tick). Oct 27 (after setup, before the migration): the user
  // ticks the Oct 10 pay, dated before the first day of use. Goal 0.
  const mk = (legacy: boolean) =>
    scen({
      start: at("2026-10-26", 540), ...(legacy ? { rolloverFrom: "2026-12" } : {}),
      pay: [pay("job", 50000, { kind: "monthly", day: 10 }, false, "2026-10-01")],
      events: [tickPayEv("job", "2026-10-10", 50000, "2026-10-10", at("2026-10-27"))],
    });
  // Legacy: the tick was made after the setup balance K0 (version 1) and before the migration,
  // unanswered. The released app counted it on top of K0 (B 150000, test-changes D2-2: the old
  // expectation). Under the user's legacy-balance decision of 2026-12-21 (preserve the reconciled
  // balance; the updated rules for derived figures) money in follows D7's cautious reading: already
  // inside K0. Oct 28: B = 100000 (the typed setup balance); Rcv 50000; B⁻(K0) = 50000, so
  // corrections(Oct) = 100000 − 50000 = 50000; L = 50000 + 50000 = 100000
  const legacy = mk(true);
  assert.deepEqual(pick(nums(legacy, at("2026-10-28")), "B", "Rcv", "L"), { B: 100000, Rcv: 50000, L: 100000 });
  // Dec 2: v1(Oct) = 50000 + 50000 = 100000; v1(Nov) = 0 (nothing entered) -> V = 100000: S 100000, R 0
  // L = Exp (Dec 10 pay) 50000; A = 100000 − S 100000 = 0 to Dec 9
  assert.deepEqual(pick(nums(legacy, at("2026-12-02")), "B", "S", "R", "L", "A"), { B: 100000, S: 100000, R: 0, L: 50000, A: 0 });
  // The same budget made by version 2: the Oct 10 pay is history (before the first day of use, §3
  // ruling): its tick is left out. Dec 2: B 100000; Oct: corr 100000 -> R 100000; L = 50000 + 100000
  assert.deepEqual(pick(nums(mk(false), at("2026-12-02")), "B", "S", "R", "L", "A"), { B: 100000, S: 0, R: 100000, L: 150000, A: 100000 });
});

test("94. D19 point 3/4: the newest balance that day has no answer (a partner's version-1 phone): the item is unanswered", () => {
  // E71's budget: K1 Dec 15 09:00 typed 59000, both bills answered No. K2 Dec 15 11:00 typed 50000 from a
  // partner's phone still on version 1 (no question shown): both bills had gone out by then.
  const s = e71(59000, false);
  s.events.push({ at: at("2026-12-15", 660), enteredAt: at("2026-12-15", 660), body: { type: "updateBalance", typed: 50000, v1Phone: true } });
  // K2 asks again about both (answered No at K1, D19 point 3) and gives no answer: the D19 defaults
  // apply (point 4): the autopay is still due and is NOT taken at the end of the day (it may be inside
  // X_K2; here it is). Dec 16: B = X_K2 = 50000; Due 9000; correction(K2) = 50000 − 59000 = −9000
  // L = 100000 + (80000 − 9000) − 21000 − 9000 = 141000; A = 50000 − 9000 = 41000
  // (keeping K1's "No" would take the internet out again at the end of Dec 15: B 44000, counted twice)
  assert.deepEqual(pick(nums(s, at("2026-12-16")), "B", "Due", "L", "A"), { B: 50000, Due: 9000, L: 141000, A: 41000 });
});

test("95. D19 point 5/6: a later tick of an item answered Yes is the same money, also after a later balance", () => {
  // E71 answered Yes at K1 (typed 50000). Dec 18 10:00: K2 typed 50000 (nothing new). Dec 19: an Apple
  // Pay import of the Dec 15 internet payment arrives, 6200 (the bank took 6200, not 6000).
  const s = e71(50000, true);
  s.events.push(
    { at: at("2026-12-18", 600), enteredAt: at("2026-12-18", 600), body: ub(50000) },
    { at: at("2026-12-15", 300), enteredAt: at("2026-12-19", 600), body: { type: "tickBill", templateId: "internet", occurrence: "2026-12-15", amount: 6200, method: "applePay" } },
  );
  const m = at("2026-12-19", 660);
  // Inside K1 (answered Yes), so inside K2 too: B stays 50000. Its amount replaces the scheduled one:
  // bills paid 3000 + 6200; B⁻(K1) = 59000 − 9200 = 49800 -> correction(K1) = +200; corrections(Dec) 80200
  // L = 100000 + 80200 − 21000 − 9200 = 150000; Due 0; A = 50000
  // (counting the tick after K2 would give B 43800: the payment counted twice)
  assert.deepEqual(pick(nums(s, m), "B", "Due", "L", "A"), { B: 50000, Due: 0, L: 150000, A: 50000 });
  assert.equal(corrOf(s, m, "2026-12"), 80200);
});

test("96. D19 point 5: an unanswered bill due on a balance's day, ticked in the next month, moves money at the tick's moment", () => {
  // Set up Tue Dec 1 2026 07:00 with 80000. Gym 3000 monthly on the 31st (by hand). Dec 31 09:00: balance
  // typed 80000, the gym left unanswered (still due, not taken from B). Sat Jan 2 2027: the gym is ticked.
  const s = scen({
    start: at("2026-12-01", 420), openingBalance: 80000,
    bills: [bill("gym", 3000, { kind: "monthly", day: 31 })],
    events: [
      { at: at("2026-12-31", 540), enteredAt: at("2026-12-31", 540), body: ub(80000) },
      ev("2027-01-02", { type: "tickBill", templateId: "gym", occurrence: "2026-12-31", amount: 3000, method: "manual" }),
    ],
  });
  // Unanswered: cautiously not inside K1, so B − 3000 "at the tick's moment" (Jan 2): a January payment.
  // Dec: result 0, corrections 80000 + 0 -> R 80000; Dec bills paid 0.
  // Jan 3: B = 77000; L = − bills paid 3000 − Due (Jan 31 gym) 3000 + R 80000 = 74000
  const st = replay(s, at("2027-01-03"));
  assert.deepEqual(pick(st.finished[0], "billsPaid", "result", "R"), { billsPaid: 0, result: 0, R: 80000 });
  assert.deepEqual(pick(nums(s, at("2027-01-03")), "B", "Due", "R", "L"), { B: 77000, Due: 3000, R: 80000, L: 74000 });
});

test("97. D7 with D11: an answer on one partner's tick is the answer for the other partner's tick of the same payment", () => {
  // Rent 100000 on Dec 5 (opening 200000). Dec 6 10:00: balance typed 100000 (the rent had cleared).
  // Dec 7: I tick the rent (dated Dec 5) and answer "yes, it was in that balance". Dec 8: my partner
  // ticks the same rent for 100500 (the bank's figure), with no answer.
  const s = rentOnly();
  s.events.push(
    { at: at("2026-12-06", 600), enteredAt: at("2026-12-06", 600), body: ub(100000) }, // 0
    tickRent(100000, at("2026-12-07", 600)), // 1
    ev("2026-12-07", { type: "wasInBalance", eventIndex: 1, answer: true }, at("2026-12-07", 630)), // 2
    tickRent(100500, at("2026-12-08", 600), "partner"), // 3
  );
  // One payment (D11); the amounts differ, so the cautious bill amount counts: 100500. My answer is
  // about the same payment, so it is inside the balance: B stays 100000 (counting the partner's tick
  // after it would make B −500: the rent counted twice). correction = 100000 − (200000 − 100500) = 500;
  // L = 200000 + 500 − 100500 = 100000; Due 0; cash(today) 100000 (13 later rents are held by D23)
  const n = nums(s, at("2026-12-08", 720));
  assert.deepEqual(pick(n, "B", "Due", "L"), { B: 100000, Due: 0, L: 100000 });
  assert.equal(n.cash[0].amount, 100000);
});
