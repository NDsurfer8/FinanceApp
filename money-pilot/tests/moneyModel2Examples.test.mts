// Reference model 2 (tests/money/model2.ts) against the hand-worked examples
// of docs/money-rules/examples.md for the user's decisions of 2026-12-17
// (E70-E79, README §8.4 D19-D23). Every expected figure below is copied from
// examples.md; none was taken from a model run. E80 (D24, the graph) is not a
// figure of `Numbers` and is checked by property P7, not here.
//
// Run: node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyModel2Examples.test.mts
process.env.TZ = process.env.MODEL2_TZ || "America/New_York";

import { test } from "node:test";
import assert from "node:assert/strict";
import { numbersAt2, checkH2, checkM2 } from "./money/model2.ts";
import type { BillTemplate, Event, EventBody, Moment, Numbers, PayTemplate, Rhythm, Scenario } from "./money/types.ts";

const at = (day: string, minute = 720): Moment => ({ day, minute });
const ev = (day: string, minute: number, body: EventBody, entered?: Moment): Event => ({ at: at(day, minute), enteredAt: entered ?? at(day, minute), body });
const spend = (day: string, amount: number, minute = 720, entered?: Moment): Event =>
  ev(day, minute, { type: "spend", amount, name: "x", category: "Food", method: "manual" }, entered);
const pay = (id: string, amount: number, rhythm: Rhythm, from: string, directDeposit = false): PayTemplate => ({ id, name: id, amount, rhythm, directDeposit, from });
const bill = (id: string, amount: number, rhythm: Rhythm, from: string, autoPay = false): BillTemplate => ({ id, name: id, amount, rhythm, autoPay, amountVaries: false, from });
const monthly = (day: number): Rhythm => ({ kind: "monthly", day });
const yearly = (day: number, anchorMonth: number): Rhythm => ({ kind: "monthly", day, interval: 12, anchorMonth });

const scenario = (p: Partial<Scenario> & Pick<Scenario, "start" | "openingBalance">): Scenario => ({
  seed: 0,
  index: 0,
  currency: { code: "USD", digits: 2 },
  goal: 0,
  pay: [],
  bills: [],
  events: [],
  checkDays: [],
  ...p,
});

/** Assert the listed fields, and both balance checks, at one moment. */
const expect = (s: Scenario, when: Moment, want: Partial<Record<keyof Numbers, unknown>>, label: string) => {
  const n = numbersAt2(s, when);
  for (const [k, v] of Object.entries(want)) assert.deepEqual((n as any)[k], v, `${label}: ${k}`);
  assert.equal(checkM2(n), 0, `${label}: check M`);
  assert.equal(checkH2(n), 0, `${label}: check H`);
  return n;
};

// ---------------------------------------------------------------- E70
const e70 = (typed: number, answer: boolean | undefined, extra: Event[] = []): Scenario => {
  const events: Event[] = [];
  for (let d = 3; d <= 9; d++) events.push(spend(`2026-12-0${d}`, 10000)); // 70000 in all, Dec 2-14
  events.push(ev("2026-12-15", 480, { type: "updateBalance", typed, ...(answer === undefined ? {} : { sameDay: [{ templateId: "payA", occurrence: "2026-12-15", inBalance: answer }] }) }));
  events.push(...extra);
  return scenario({
    start: at("2026-12-02", 420),
    openingBalance: 100000,
    goal: 20000,
    pay: [pay("payA", 200000, monthly(15), "2026-12-02")],
    bills: [bill("rent", 120000, monthly(1), "2026-12-02"), bill("phone", 5000, monthly(20), "2026-12-02")],
    events,
  });
};
const tickA = (minute = 720): Event => ev("2026-12-15", minute, { type: "tickPay", templateId: "payA", occurrence: "2026-12-15", amount: 200000, method: "manual" });
const after = at("2026-12-15", 540);
const later = at("2026-12-15", 780);

test("E70 Case Y: pay due on the balance's day, answered Yes", () => {
  const n = expect(e70(230000, true), after, { B: 230000, Rcv: 200000, Exp: 0, Due: 5000, L: 205000, SaveNow: 20000, SaveHeld: 20000, A: 85000, Ahead: 0, DueBeforeP: 125000, P: "2027-01-15", H: "2027-02-16", Short: 0 }, "E70 Y");
  assert.equal(n.cash[0].amount, 210000);
  assert.equal(n.cash.find((c) => c.day === "2026-12-20")!.amount, 205000);
  assert.equal(n.cash.find((c) => c.day === "2027-01-14")!.amount, 85000);
  assert.equal(n.cash.find((c) => c.day === "2027-01-15")!.amount, 265000);
  assert.equal(n.cash.find((c) => c.day === "2027-02-15")!.amount, 320000);
});

test("E70 Case N: answered No, then ticked at 12:00 (new money)", () => {
  expect(e70(30000, false), after, { B: 30000, Rcv: 0, Exp: 200000, L: 205000, SaveNow: 0, A: -95000, Short: 95000, runOut: "2027-01-01" }, "E70 N");
  expect(e70(30000, false, [tickA()]), later, { B: 230000, Rcv: 200000, Exp: 0, L: 205000, SaveHeld: 20000, A: 85000 }, "E70 N ticked");
});

test("E70 Case U1: no answer, typed 230000 (the pay was inside)", () => {
  expect(e70(230000, undefined), after, { B: 230000, Rcv: 0, Exp: 0, L: 205000, SaveNow: 20000, SaveHeld: 20000, A: 85000 }, "E70 U1");
  expect(e70(230000, undefined, [tickA()]), later, { B: 230000, Rcv: 200000, L: 205000, A: 85000 }, "E70 U1 ticked");
});

test("E70 Case U2: no answer, typed 30000, ticked, then answered 'No, it came after'", () => {
  // Round 4 decision 3 (the user's, 2026-12-24; r4-4): the pay's saving
  // share (20000) is held though the cap funds none of it: A −115000 (was −95000).
  expect(e70(30000, undefined), after, { B: 30000, Rcv: 0, Exp: 0, L: 5000, SaveNow: 0, SaveBehind: 20000, A: -115000 }, "E70 U2");
  expect(e70(30000, undefined, [tickA()]), later, { B: 30000, Rcv: 200000, L: 5000, A: -115000 }, "E70 U2 ticked");
  // the tick is event 8 (seven spends, the balance, then the tick)
  const answered = e70(30000, undefined, [tickA(), ev("2026-12-15", 730, { type: "wasInBalance", eventIndex: 8, answer: false })]);
  assert.equal(answered.events[8].body.type, "tickPay");
  expect(answered, later, { B: 230000, L: 205000, A: 85000, Rcv: 200000 }, "E70 U2 answered No");
});

// ---------------------------------------------------------------- E71
const e71 = (typed: number, gym: boolean | undefined, internet: boolean | undefined): Scenario => {
  const sameDay = [
    ...(gym === undefined ? [] : [{ templateId: "gym", occurrence: "2026-12-15", inBalance: gym }]),
    ...(internet === undefined ? [] : [{ templateId: "internet", occurrence: "2026-12-15", inBalance: internet }]),
  ];
  return scenario({
    start: at("2026-12-01", 420),
    openingBalance: 80000,
    pay: [pay("pay", 100000, monthly(28), "2026-12-01")],
    bills: [bill("gym", 3000, monthly(15), "2026-12-01"), bill("internet", 6000, monthly(15), "2026-12-01", true)],
    events: [spend("2026-12-02", 11000), spend("2026-12-10", 10000), ev("2026-12-15", 540, { type: "updateBalance", typed, ...(sameDay.length ? { sameDay } : {}) })],
  });
};
const dec15 = at("2026-12-15", 600);
const dec16 = at("2026-12-16", 600);

test("E71: bills due on the balance's day, Yes / No / no answer", () => {
  expect(e71(50000, true, true), dec15, { B: 50000, Due: 0, L: 150000, A: 50000 }, "E71 yes");
  expect(e71(59000, false, false), dec15, { B: 59000, Due: 9000, L: 150000, A: 50000 }, "E71 no");
  expect(e71(59000, false, false), dec16, { B: 53000, Due: 3000 }, "E71 no, Dec 16 (autopay paid at the end of Dec 15)");
  expect(e71(50000, undefined, undefined), dec15, { B: 50000, Due: 9000, L: 141000, A: 41000 }, "E71 unanswered");
  expect(e71(50000, undefined, undefined), dec16, { B: 50000, Due: 9000, L: 141000, A: 41000 }, "E71 unanswered, Dec 16 (autopay not taken)");
});

// ---------------------------------------------------------------- E72
const e72 = (extra: Event[] = []): Scenario => {
  const tick = (day: string) => ev(day, 600, { type: "tickPay", templateId: "pay", occurrence: day, amount: 300000, method: "manual" });
  const events: Event[] = [
    ev("2026-09-01", 481, { type: "setGoal", amount: 0 }),
    tick("2026-09-05"),
    spend("2026-09-10", 240000),
    tick("2026-10-05"),
    spend("2026-10-08", 4000),
    spend("2026-10-12", 196000),
    ev("2026-10-15", 600, { type: "tickBill", templateId: "internet", occurrence: "2026-10-15", amount: 10000, method: "manual" }),
    ev("2026-10-20", 600, { type: "updateBalance", typed: 158500 }),
    spend("2026-10-22", 116000),
    ev("2026-10-25", 600, { type: "moveToSavings", amount: 5000 }),
    spend("2026-10-26", 4000),
    ev("2026-12-01", 480, { type: "setGoal", amount: 20000 }),
    tick("2026-12-05"),
    spend("2026-12-08", 90000),
    ...extra,
  ];
  return scenario({
    start: at("2026-09-01", 480),
    openingBalance: 20000,
    pay: [pay("pay", 300000, monthly(5), "2026-09-01")],
    bills: [bill("internet", 10000, monthly(15), "2026-09-01")],
    events,
    rolloverFrom: "2026-12",
    migratedAt: at("2026-12-10", 540),
    migrationRuns: [at("2026-12-10", 545)],
  });
};

test("E72: a legacy budget migrated (netted legacy months, LB = 0), then migrated again", () => {
  const want = { B: 248500, Rcv: 300000, Exp: 0, Due: 10000, SaveM: 20000, SaveHeld: 20000, S: 38500, R: 0, L: 180000, P: "2027-01-05", A: 180000, LB: 0 };
  expect(e72(), at("2026-12-10", 541), want, "E72 run 1");
  expect(e72(), at("2026-12-10", 546), want, "E72 run 2 (nothing changes)");
  // "B at the end of Oct = 158500 − 120000 = 38500 = S_legacy": read on Nov 30
  // (November has nothing entered; its own L is a current-month plan, not v1)
  expect(e72(), at("2026-11-30", 1200), { B: 38500, S: 38500, R: 0 }, "E72 November");
});

test("E72: later edits of a legacy month (D22 with D20)", () => {
  // delete the Oct 8 spend (entered before K1): V, S and B unchanged
  expect(e72([ev("2026-12-12", 600, { type: "delete", eventIndex: 4 })]), at("2026-12-12", 700), { B: 248500, S: 38500, L: 180000 }, "E72 delete before K1");
  // delete the Oct 26 spend (after K1): B 252500, S 42500, L 180000, A 180000
  expect(e72([ev("2026-12-12", 600, { type: "delete", eventIndex: 10 })]), at("2026-12-12", 700), { B: 252500, S: 42500, L: 180000, A: 180000 }, "E72 delete after K1");
});

// ---------------------------------------------------------------- E73
const e73 = (answer?: "olderBalance" | "credit"): Scenario =>
  scenario({
    start: at("2026-12-01", 420),
    openingBalance: 100000,
    events: [
      ev("2026-12-01", 421, { type: "cardSet", owed: 0 }),
      ev("2026-12-03", 600, { type: "cardSpend", amount: 10000, name: "x", category: "Shopping", method: "manual" }),
      ev("2026-12-05", 600, { type: "refund", amount: 3000, to: "card", name: "x", method: "manual" }),
      ev("2026-12-08", 600, { type: "cardPayment", amount: 10000 }),
      ...(answer ? [ev("2026-12-08", 601, { type: "cardExcessIs", answer })] : []),
      ev("2026-12-10", 600, { type: "cardSpend", amount: 5000, name: "y", category: "Shopping", method: "manual" }),
    ],
  });

test("E73: refund to the card, payment above what is owed (credit by default), the credit used later", () => {
  const s = e73();
  expect(s, at("2026-12-03", 700), { C: 10000, B: 100000, L: 90000, A: 90000 }, "E73 Dec 3");
  expect(s, at("2026-12-05", 700), { C: 7000, B: 100000, L: 93000, A: 93000 }, "E73 Dec 5");
  expect(s, at("2026-12-08", 700), { C: -3000, B: 90000, L: 93000, A: 90000 }, "E73 Dec 8");
  expect(s, at("2026-12-10", 700), { C: 2000, B: 90000, L: 88000, A: 88000 }, "E73 Dec 10");
  expect(e73("credit"), at("2026-12-08", 700), { C: -3000, L: 93000, A: 90000 }, "E73 answered credit");
  const older = e73("olderBalance");
  expect(older, at("2026-12-08", 700), { C: 0, B: 90000, L: 90000, A: 90000 }, "E73 older, Dec 8");
  expect(older, at("2026-12-10", 700), { C: 5000, L: 85000, A: 85000 }, "E73 older, Dec 10");
});

test("E73 class C (MR-33): typing the real balance after a credit books nothing", () => {
  const s = scenario({
    start: at("2026-12-01", 420),
    openingBalance: 0,
    events: [
      ev("2026-12-02", 600, { type: "income", amount: 300000, name: "gig", method: "manual" }),
      ev("2026-12-03", 600, { type: "cardSpend", amount: 10000, name: "x", category: "Shopping", method: "manual" }),
      ev("2026-12-04", 600, { type: "refund", amount: 3000, to: "card", name: "x", method: "manual" }),
      ev("2026-12-05", 600, { type: "cardPayment", amount: 10000 }),
      ev("2026-12-06", 600, { type: "updateBalance", typed: 290000 }),
    ],
  });
  expect(s, at("2026-12-06", 700), { C: -3000, B: 290000, L: 293000 }, "MR-33");
});

// ---------------------------------------------------------------- E74
const e74 = (extra: Event[]): Scenario =>
  scenario({
    start: at("2026-12-01", 420),
    openingBalance: 100000,
    pay: [pay("pay", 200000, monthly(28), "2026-12-01")],
    bills: [bill("rent", 50000, monthly(5), "2026-12-01")],
    events: [
      spend("2026-12-03", 2000),
      ev("2026-12-05", 600, { type: "tickBill", templateId: "rent", occurrence: "2026-12-05", amount: 50000, method: "manual" }),
      ev("2026-12-10", 540, { type: "updateBalance", typed: 45000 }),
      ...extra,
    ],
  });

test("E74: entries dated before a balance deleted, edited and added (D22)", () => {
  const delCoffee = ev("2026-12-12", 600, { type: "delete", eventIndex: 0 });
  const editRent = ev("2026-12-13", 600, { type: "edit", eventIndex: 1, amount: 48000 });
  const delRent = ev("2026-12-14", 600, { type: "delete", eventIndex: 1 });
  const lunch = ev("2026-12-08", 720, { type: "spend", amount: 1500, name: "lunch", category: "Food", method: "manual" }, at("2026-12-15", 600));
  expect(e74([]), at("2026-12-10", 600), { B: 45000, Due: 0, L: 245000, A: 45000 }, "E74 Dec 10");
  expect(e74([delCoffee]), at("2026-12-12", 700), { B: 45000, Due: 0, L: 245000, A: 45000 }, "E74 Dec 12");
  expect(e74([delCoffee, editRent]), at("2026-12-13", 700), { B: 45000, Due: 2000, L: 243000, A: 43000 }, "E74 Dec 13");
  expect(e74([delCoffee, editRent, delRent]), at("2026-12-14", 700), { B: 45000, Due: 50000, L: 195000, A: -5000, Short: 5000, runOut: "2026-12-14" }, "E74 Dec 14");
  expect(e74([delCoffee, editRent, delRent, lunch]), at("2026-12-15", 700), { B: 43500, L: 193500 }, "E74 lunch unanswered");
  const yes = ev("2026-12-15", 601, { type: "wasInBalance", eventIndex: 6, answer: true });
  expect(e74([delCoffee, editRent, delRent, lunch, yes]), at("2026-12-15", 700), { B: 45000, L: 195000 }, "E74 lunch answered Yes");
});

// ---------------------------------------------------------------- E75-E79 (D23)
const today = at("2026-12-17", 480);
const d23 = (openingBalance: number, payT: PayTemplate[], bills: BillTemplate[]): Scenario =>
  scenario({ start: at("2026-12-17", 420), openingBalance, pay: payT, bills });

test("E75 D23: weekly pay", () => {
  const s = d23(60000, [pay("p", 50000, { kind: "weekly", start: "2026-12-18" }, "2026-12-17")], [bill("rent", 180000, monthly(1), "2026-12-17"), bill("car", 60000, yearly(10, 2), "2026-12-17")]);
  const n = expect(s, today, { P: "2026-12-18", H: "2027-03-05", A: 10000, Ahead: 50000, DueBeforeP: 0 }, "E75");
  assert.equal(n.cash.find((c) => c.day === "2027-01-01")!.amount, 30000);
  assert.equal(n.cash.find((c) => c.day === "2027-02-10")!.amount, 40000);
  assert.equal(n.cash.find((c) => c.day === "2027-03-04")!.amount, 10000);
});

test("E76 D23: biweekly pay", () => {
  const s = d23(120000, [pay("p", 100000, { kind: "biweekly", start: "2026-12-18" }, "2026-12-17")], [bill("rent", 200000, monthly(1), "2026-12-17"), bill("car", 90000, yearly(15, 3), "2026-12-17")]);
  expect(s, today, { P: "2026-12-18", H: "2027-07-02", A: 30000, Ahead: 90000, DueBeforeP: 0 }, "E76");
});

test("E77 D23: twice-monthly pay (1st and 15th)", () => {
  const s = d23(
    100000,
    [pay("p", 110000, { kind: "twiceMonthly", days: [1, 15] }, "2026-12-17")],
    [bill("rent", 150000, monthly(3), "2026-12-17"), bill("util", 30000, monthly(20), "2026-12-17"), bill("tax", 100000, yearly(16, 2), "2026-12-17")]
  );
  expect(s, today, { P: "2027-01-01", H: "2027-03-15", A: 10000, DueBeforeP: 30000, Ahead: 60000 }, "E77");
});

test("E78 D23: monthly pay", () => {
  const s = d23(
    120000,
    [pay("p", 300000, monthly(25), "2026-12-17")],
    [bill("rent", 200000, monthly(1), "2026-12-17"), bill("car", 50000, monthly(10), "2026-12-17"), bill("ins", 120000, yearly(20, 2), "2026-12-17")]
  );
  expect(s, today, { P: "2026-12-25", H: "2027-02-25", A: 100000, Ahead: 20000, DueBeforeP: 0 }, "E78");
});

test("E79, revised by P-5 (the user's decision of 2026-12-21): irregular income (no repeating pay) plans over one month; later bills are the projected gap", () => {
  // Π = Dec 17 .. Jan 17 = P (no expected date); H Jan 18. cash: Dec 20 195000, Jan 1 45000 = A.
  // DueBeforeP = phone 5000 + rent 150000 = 155000; Ahead 0 (nothing on Jan 17).
  // G over (Jan 17, Mar 17]: Mar 1 −265000 → 265000. (Was D23's strict reading: A −1815000.)
  const s = d23(200000, [], [bill("rent", 150000, monthly(1), "2026-12-17"), bill("phone", 5000, monthly(20), "2026-12-17")]);
  const n = expect(s, today, { P: "2027-01-17", H: "2027-01-18", A: 45000, Short: 0, DueBeforeP: 155000, Ahead: 0, runOut: null, G: 265000 }, "E79");
  assert.equal(n.cash.find((c) => c.day === "2027-01-01")!.amount, 45000);
});

// ---------------------------------------------------------------- README rules not covered by E70-E79
// Each figure below is a hand calculation from the README section named in
// the test (written before running the model).

test("§10.2 M3 (b): an autopay due on a balance saved before the migration is inside it (the released app's reading)", () => {
  // Opening 50000 Nov 2; autopay 6000 on Nov 10; Nov 10 09:00 typed 44000 (the
  // autopay had left). v1 balance: B⁻ = 50000 − 6000 = 44000, correction 0, B 44000, Due 0.
  const base = {
    start: at("2026-11-02", 480),
    openingBalance: 50000,
    bills: [bill("net", 6000, monthly(10), "2026-11-02", true)],
    events: [ev("2026-11-10", 540, { type: "updateBalance", typed: 44000 })],
  };
  expect(scenario({ ...base, rolloverFrom: "2026-12" }), at("2026-11-10", 600), { B: 44000, Due: 0, L: 44000 }, "v1 balance");
  expect(scenario({ ...base, rolloverFrom: "2026-12" }), at("2026-11-11", 600), { B: 44000, Due: 0 }, "v1 balance, next day");
  // The same balance given in version 2 with no answer (D19 point 4): still due, never taken from B.
  // B⁻ = 50000 (not inside), correction −6000, B 44000, Due 6000, L = 50000 − 6000 − 6000 = 38000.
  expect(scenario(base), at("2026-11-10", 600), { B: 44000, Due: 6000, L: 38000 }, "v2 balance, unanswered");
  expect(scenario(base), at("2026-11-11", 600), { B: 44000, Due: 6000, L: 38000 }, "v2 balance, unanswered, next day");
});

test("§10.2 M3 (a) with the legacy-balance decision: money in made after a pre-migration balance and dated before it is inside it; money out counts on top", () => {
  // Opening 50000 Nov 2; Nov 10 09:00 typed 50000; Nov 12 a gift of 10000 dated Nov 9 is typed.
  const base = {
    start: at("2026-11-02", 480),
    openingBalance: 50000,
    events: [ev("2026-11-10", 540, { type: "updateBalance", typed: 50000 }), ev("2026-11-09", 720, { type: "income", amount: 10000, name: "gift", method: "manual" }, at("2026-11-12", 600))],
  };
  // v1: the released app counted it on top (B 60000). Under the user's legacy-balance decision of
  // 2026-12-21 (test-changes D2-3) money in follows D7's cautious reading: already inside. B 50000.
  expect(scenario({ ...base, rolloverFrom: "2026-12" }), at("2026-11-12", 700), { B: 50000, Rcv: 10000, L: 50000 }, "v1 balance");
  // v2: D7's cautious reading for money in: already inside. B 50000.
  expect(scenario(base), at("2026-11-12", 700), { B: 50000, Rcv: 10000, L: 50000 }, "v2 balance");
  // Money out keeps the released app's reading, D7's cautious one too: a spend of 10000 dated Nov 9
  // typed Nov 12 is not yet in the balance: B = 50000 − 10000 = 40000 under both.
  const spend = { ...base, events: [base.events[0], ev("2026-11-09", 720, { type: "spend", amount: 10000, name: "x", category: "Food", method: "manual" }, at("2026-11-12", 600))] };
  expect(scenario({ ...spend, rolloverFrom: "2026-12" }), at("2026-11-12", 700), { B: 40000 }, "v1 balance, money out");
  expect(scenario(spend), at("2026-11-12", 700), { B: 40000 }, "v2 balance, money out");
});

test("§10.2 M3, P-8: a balance a version-1 phone saves after the migration follows the D19 defaults", () => {
  // Direct deposit 100000 on Dec 10; migrated Dec 1. Dec 10 09:00 the partner's
  // old phone saves 250000 (no answers): the deposit is in question: not in Rcv or Exp, B = 250000.
  const s = scenario({
    start: at("2026-11-02", 480),
    openingBalance: 150000,
    pay: [pay("dd", 100000, monthly(10), "2026-11-02", true)],
    events: [ev("2026-11-03", 600, { type: "spend", amount: 100000, name: "x", category: "Food", method: "manual" }), ev("2026-12-10", 540, { type: "updateBalance", typed: 250000, v1Phone: true })],
    rolloverFrom: "2026-12",
    migratedAt: at("2026-12-01", 0),
  });
  expect(s, at("2026-12-10", 600), { B: 250000, Rcv: 0, Exp: 0 }, "v1 phone");
});

const ahead = (answer: boolean | undefined, typed: number): Scenario =>
  scenario({
    start: at("2026-12-01", 420),
    openingBalance: 100000,
    events: [
      ev("2026-12-05", 720, { type: "spend", amount: 3000, name: "x", category: "Food", method: "manual" }, at("2026-12-02", 600)),
      ev("2026-12-05", 540, { type: "updateBalance", typed, ...(answer === undefined ? {} : { sameDay: [{ eventIndex: 0, inBalance: answer }] }) }),
    ],
  });

test("D19: spending entered ahead for the balance's own day (Yes / No / unanswered)", () => {
  // Yes, typed 97000: inside; B⁻ = 97000, correction 0; L = 100000 − 3000 = 97000.
  expect(ahead(true, 97000), at("2026-12-05", 600), { B: 97000, Due: 0, L: 97000, A: 97000 }, "yes");
  // No, typed 100000: it lowers B at the end of Dec 5; until then it is spending dated later (Due).
  expect(ahead(false, 100000), at("2026-12-05", 600), { B: 100000, Due: 3000, L: 97000, A: 97000 }, "no, Dec 5");
  expect(ahead(false, 100000), at("2026-12-06", 600), { B: 97000, Due: 0, L: 97000, A: 97000 }, "no, Dec 6");
  // Unanswered, typed 100000: a bill still due, not taken from B, on Dec 5 and after.
  expect(ahead(undefined, 100000), at("2026-12-05", 600), { B: 100000, Due: 3000, L: 97000, A: 97000 }, "unanswered");
  expect(ahead(undefined, 100000), at("2026-12-06", 600), { B: 100000, Due: 3000, L: 97000, A: 97000 }, "unanswered, Dec 6");
});

test("D19: one-off income entered ahead for the balance's own day, unanswered, is in question", () => {
  const s = (answer: boolean | undefined, typed: number) =>
    scenario({
      start: at("2026-12-01", 420),
      openingBalance: 10000,
      goal: 5000,
      events: [
        ev("2026-12-05", 600, { type: "income", amount: 20000, name: "gig", method: "manual" }, at("2026-12-02", 600)),
        ev("2026-12-05", 540, { type: "updateBalance", typed, ...(answer === undefined ? {} : { sameDay: [{ eventIndex: 0, inBalance: answer }] }) }),
      ],
    });
  // Unanswered, typed 30000: Rcv 0, Exp 0, SaveM min(5000, 20000) = 5000; corrections 10000 + 20000;
  // L = 30000 − 5000 = 25000; its share 5000 is held: SaveHeld 5000, A = 30000 − 5000 = 25000.
  expect(s(undefined, 30000), at("2026-12-05", 600), { B: 30000, Rcv: 0, Exp: 0, SaveM: 5000, L: 25000, SaveHeld: 5000, A: 25000 }, "unanswered");
  // Yes, typed 30000: Rcv 20000, corrections 10000; L = 20000 + 10000 − 5000 = 25000.
  expect(s(true, 30000), at("2026-12-05", 600), { B: 30000, Rcv: 20000, Exp: 0, L: 25000, SaveHeld: 5000, A: 25000 }, "yes");
  // No, typed 10000: Exp 20000; L = 20000 + 10000 − 5000 = 25000; nothing received, so nothing held: A 10000.
  expect(s(false, 10000), at("2026-12-05", 600), { B: 10000, Rcv: 0, Exp: 20000, L: 25000, SaveHeld: 0, A: 10000 }, "no");
});

test("D20: legacy months are netted (V < 0 is Behind; a positive month is not split off as savings)", () => {
  // Sep v = 100000 − 70000 = 30000; Oct v = 50000 − 100000 = −50000; V = −20000:
  // S = max(V, 0) = 0, R = min(V, 0) = −20000 (the per-month split would give S 30000, R −50000).
  const s = scenario({
    start: at("2026-09-01", 480),
    openingBalance: 0,
    events: [
      ev("2026-09-02", 600, { type: "income", amount: 100000, name: "a", method: "manual" }),
      spend("2026-09-03", 70000),
      ev("2026-10-02", 600, { type: "income", amount: 50000, name: "b", method: "manual" }),
      spend("2026-10-03", 100000),
    ],
    rolloverFrom: "2026-11",
  });
  expect(s, at("2026-11-02", 600), { B: -20000, S: 0, R: -20000, L: -20000, LB: 0 }, "netted");
  // Read during October (Sep finished, netted alone): S 30000, R 0, and LB 0 (D20 point 4).
  expect(s, at("2026-10-02", 700), { S: 30000, R: 0, LB: 0 }, "October");
});

test("D21: a payment while the card is in credit is all extra (credit by default; older debt when confirmed)", () => {
  const s = (answer?: "olderBalance") =>
    scenario({
      start: at("2026-12-01", 420),
      openingBalance: 100000,
      events: [
        ev("2026-12-01", 421, { type: "cardSet", owed: 0 }),
        ev("2026-12-02", 600, { type: "refund", amount: 2000, to: "card", name: "x", method: "manual" }),
        ev("2026-12-03", 600, { type: "cardPayment", amount: 5000 }),
        ...(answer ? [ev("2026-12-03", 601, { type: "cardExcessIs", answer })] : []),
      ],
    });
  // Credit: C = −2000 − 5000 = −7000; B 95000; L = 100000 + 2000 = 102000 (a transfer); A = B = 95000.
  expect(s(), at("2026-12-03", 700), { C: -7000, B: 95000, L: 102000, A: 95000 }, "credit");
  // Older: extra 5000 (verified debt max(−2000, 0) = 0), C = min(−2000, 0) = −2000, L = 102000 − 5000.
  expect(s("olderBalance"), at("2026-12-03", 700), { C: -2000, B: 95000, L: 97000, A: 95000 }, "older debt");
});

test("D22: editing a card purchase dated before a balance changes C, not B", () => {
  const s = scenario({
    start: at("2026-12-01", 420),
    openingBalance: 100000,
    events: [
      ev("2026-12-01", 421, { type: "cardSet", owed: 0 }),
      ev("2026-12-02", 600, { type: "cardSpend", amount: 5000, name: "x", category: "Shopping", method: "manual" }),
      ev("2026-12-03", 600, { type: "updateBalance", typed: 100000 }),
      ev("2026-12-04", 600, { type: "edit", eventIndex: 1, amount: 4000 }),
    ],
  });
  expect(s, at("2026-12-03", 700), { B: 100000, C: 5000, L: 95000 }, "before the edit");
  expect(s, at("2026-12-04", 700), { B: 100000, C: 4000, L: 96000, A: 96000 }, "after the edit");
});

test("D19 point 1 / §11: an item answered Yes is inside that balance and every later one (a later tick moves nothing)", () => {
  // Found by the oracle comparison (seed 20261216 #414), shrunk by hand. Opening
  // 100000 Dec 1; gym 3000 on Dec 5 answered Yes at the Dec 5 balance (typed 97000);
  // another balance Dec 6 typed 97000; the gym tick entered Dec 7. The tick is the
  // same money inside the Dec 5 balance, so inside Dec 6's too: B stays 97000.
  const s = scenario({
    start: at("2026-12-01", 420),
    openingBalance: 100000,
    bills: [bill("gym", 3000, monthly(5), "2026-12-01")],
    events: [
      ev("2026-12-05", 600, { type: "updateBalance", typed: 97000, sameDay: [{ templateId: "gym", occurrence: "2026-12-05", inBalance: true }] }),
      ev("2026-12-06", 600, { type: "updateBalance", typed: 97000 }),
      ev("2026-12-05", 500, { type: "tickBill", templateId: "gym", occurrence: "2026-12-05", amount: 3000, method: "manual" }, at("2026-12-07", 600)),
    ],
  });
  expect(s, at("2026-12-07", 700), { B: 97000, Due: 0, L: 97000 }, "Yes, then later balances, then the tick");
});

test("D19 point 3-4: asked again at a newer balance the same day and left unanswered there: the D19 default", () => {
  // Found by the oracle comparison (seed 20261216 #112), shrunk by hand. Opening
  // 100000 Dec 1; car loan 50000 autopay on Dec 10. Dec 10 09:00 typed 100000,
  // answered No; Dec 10 13:00 a partner's version-1 phone types 100000 (no answer).
  // The newest balance's answer counts, and it has none: still due, never taken
  // from B (point 4). Dec 11: B 100000, Due 50000, L 50000. (No repeating pay, so
  // A holds 13 months of the loan under D23; not asserted here.)
  // (Had the 13:00 balance answered No too: paid at the end of Dec 10, B 50000, Due 0, L 50000.)
  const s = (second: { sameDay?: { templateId: string; occurrence: string; inBalance: boolean }[]; v1Phone?: true }) =>
    scenario({
      start: at("2026-12-01", 420),
      openingBalance: 100000,
      bills: [bill("car", 50000, monthly(10), "2026-12-01", true)],
      rolloverFrom: "2026-12",
      migratedAt: at("2026-12-01", 0),
      events: [
        ev("2026-12-10", 540, { type: "updateBalance", typed: 100000, sameDay: [{ templateId: "car", occurrence: "2026-12-10", inBalance: false }] }),
        ev("2026-12-10", 780, { type: "updateBalance", typed: 100000, ...second }),
      ],
    });
  expect(s({ v1Phone: true }), at("2026-12-11", 600), { B: 100000, Due: 50000, L: 50000 }, "newest unanswered");
  expect(s({ sameDay: [{ templateId: "car", occurrence: "2026-12-10", inBalance: false }] }), at("2026-12-11", 600), { B: 50000, Due: 0, L: 50000 }, "newest No");
});

test("D19 point 5: an unanswered bill due on the balance's day, ticked later, moves money at the tick's moment (its month)", () => {
  // Found by the oracle comparison (seed 20261216 #4591), shrunk by hand. Set up
  // Nov 30 18:00 with 50000; phone 7000 due Nov 30, not answered at Setup; ticked
  // Dec 1 10:00. B 43000 from the tick; November's result is the opening 50000
  // (the phone is not a November bill), so R = 50000 on Dec 1. Due 7000 is
  // December's own phone (Dec 30); L = R 50000 − the ticked 7000 − Due 7000 = 36000.
  const s = scenario({
    start: at("2026-11-30", 1080),
    openingBalance: 50000,
    bills: [bill("phone", 7000, monthly(30), "2026-11-30")],
    events: [ev("2026-12-01", 600, { type: "tickBill", templateId: "phone", occurrence: "2026-11-30", amount: 7000, method: "applePay" })],
  });
  expect(s, at("2026-11-30", 1200), { B: 50000, Due: 7000, L: 43000 }, "Nov 30, unanswered");
  expect(s, at("2026-12-01", 700), { B: 43000, Due: 7000, R: 50000, L: 36000 }, "Dec 1, ticked");
});

test("D11 / D19 point 6: partners' ticks of one bill are one payment, so an answer on either one counts for it", () => {
  // Found by the oracle comparison (seed 20261216 #4418, there before round 2), shrunk
  // by hand. Opening 100000 Dec 1; rent 50000 due Dec 5. Dec 6 balance 50000 (the rent
  // had left). Dec 7 the partner ticks it 50010, then I tick it 50000 and answer "it was
  // in that balance". No D11 answer, so the larger bill payment (50010) counts (A.1.9),
  // and it is inside the Dec 6 balance: B⁻ 49990, correction +10, B 50000,
  // L = 100010 − 50010 = 50000, Due 0.
  const s = scenario({
    start: at("2026-12-01", 420),
    openingBalance: 100000,
    bills: [bill("rent", 50000, monthly(5), "2026-12-01")],
    events: [
      ev("2026-12-06", 600, { type: "updateBalance", typed: 50000 }),
      ev("2026-12-05", 600, { type: "tickBill", templateId: "rent", occurrence: "2026-12-05", amount: 50010, method: "partner" }, at("2026-12-07", 600)),
      ev("2026-12-05", 600, { type: "tickBill", templateId: "rent", occurrence: "2026-12-05", amount: 50000, method: "manual" }, at("2026-12-07", 700)),
      ev("2026-12-07", 701, { type: "wasInBalance", eventIndex: 2, answer: true }),
    ],
  });
  expect(s, at("2026-12-07", 800), { B: 50000, Due: 0, L: 50000 }, "answer shared across partners' ticks");
});

test("§3 rulings: a take-out is judged with what the app knows now, never with later knowledge", () => {
  // Found by the oracle comparison (seed 20261216 #3918, there before round 2; FW NEEDS
  // 2b), shrunk by hand. Opening 100000 Dec 1; move 50000 Dec 2; on Dec 3 a take-out of
  // 70000 is entered for Dec 5 20:00; on Dec 5 15:00 another 30000 is moved. Read Dec 5
  // 12:00: the savings total known is 50000 < 70000, so the take-out is refused: S 50000,
  // L 50000. Read Dec 6: judged at Dec 5 20:00, the total was 80000: S 10000, L 90000.
  const s = scenario({
    start: at("2026-12-01", 420),
    openingBalance: 100000,
    events: [
      ev("2026-12-02", 600, { type: "moveToSavings", amount: 50000 }),
      ev("2026-12-05", 1200, { type: "takeFromSavings", amount: 70000 }, at("2026-12-03", 600)),
      ev("2026-12-05", 900, { type: "moveToSavings", amount: 30000 }),
    ],
  });
  expect(s, at("2026-12-05", 720), { B: 100000, S: 50000, L: 50000 }, "Dec 5 12:00");
  expect(s, at("2026-12-06", 600), { B: 100000, S: 10000, L: 90000 }, "Dec 6");
});

test("D18 with a take-out the same day: the nested readings end (FW NEEDS 2e) and the figures hold", () => {
  // Opening 100000 Dec 1; move 50000 Dec 2. Dec 5 10:00 "set savings to 40000"
  // (nothing held this month): S 40000, and 10000 moves to rollover R. Dec 5 15:00 take
  // out 20000 (entered ahead on Dec 4; total 40000, so allowed): S 20000. L = 100000 − 50000 + 20000 + R 10000
  // = 80000; B 100000 = L + S. (The previous model2 recursed without end here.)
  const s = scenario({
    start: at("2026-12-01", 420),
    openingBalance: 100000,
    events: [
      ev("2026-12-02", 600, { type: "moveToSavings", amount: 50000 }),
      ev("2026-12-05", 600, { type: "setSavings", amount: 40000 }),
      // entered ahead on Dec 4 for Dec 5 15:00: this is what made the old readings recurse
      ev("2026-12-05", 900, { type: "takeFromSavings", amount: 20000 }, at("2026-12-04", 600)),
    ],
  });
  expect(s, at("2026-12-05", 1000), { B: 100000, S: 20000, L: 80000 }, "set, then take out");
});

test("§2.3 / D10: a tick of an occurrence a template edit moved away still moves its money, once, and settles nothing (FW NEEDS 2d)", () => {
  // Opening 100000 Dec 1; bill 30000 on the 18th, paid Dec 18. Edited (Dec 5) to the
  // 12th from January, then (Dec 6) to the 17th. On Jan 16 the user ticks "Jan 12"
  // for 30000. B = 100000 − 30000 − 30000 = 40000; the Jan 17 bill is still due:
  // Due 30000; R = 70000 (December), L = 70000 − 30000 − 30000 = 10000.
  const s = scenario({
    start: at("2026-12-01", 420),
    openingBalance: 100000,
    bills: [bill("b", 30000, monthly(18), "2026-12-01")],
    events: [
      ev("2026-12-05", 600, { type: "editTemplate", templateId: "b", fromMonth: "2027-01", day: 12 }),
      ev("2026-12-06", 600, { type: "editTemplate", templateId: "b", fromMonth: "2027-01", day: 17 }),
      ev("2026-12-18", 600, { type: "tickBill", templateId: "b", occurrence: "2026-12-18", amount: 30000, method: "manual" }),
      ev("2027-01-16", 600, { type: "tickBill", templateId: "b", occurrence: "2027-01-12", amount: 30000, method: "manual" }),
    ],
  });
  expect(s, at("2027-01-16", 720), { B: 40000, Due: 30000, R: 70000, L: 10000 }, "moved occurrence ticked");
});

test("A.1.16: editing a template leaves an occurrence already paid in full as it was", () => {
  // Found by the oracle comparison (fresh seed 20261217 #738), shrunk by hand. Opening
  // 100000 Dec 1; bill 3000 on the 10th, paid in full Dec 10. Dec 11: the bill is edited
  // to 5000 from December. The Dec 10 occurrence was settled at the edit, so it stays
  // 3000 (Due 0, L 97000); January's is 5000 (it is in cash(t): Jan 10 = 97000 − 5000).
  const s = scenario({
    start: at("2026-12-01", 420),
    openingBalance: 100000,
    pay: [pay("p", 1000, monthly(28), "2026-12-01")],
    bills: [bill("b", 3000, monthly(10), "2026-12-01")],
    events: [
      ev("2026-12-10", 600, { type: "tickBill", templateId: "b", occurrence: "2026-12-10", amount: 3000, method: "manual" }),
      ev("2026-12-11", 600, { type: "editTemplate", templateId: "b", fromMonth: "2026-12", amount: 5000 }),
    ],
  });
  const n = expect(s, at("2026-12-12", 600), { B: 97000, Due: 0, L: 98000 }, "settled occurrence unchanged");
  assert.equal(n.cash.find((c) => c.day === "2026-12-27")!.amount, 97000);
  assert.equal(n.cash.find((c) => c.day === "2027-01-10")!.amount, 97000 + 1000 - 5000);
});

test("D19 point 6: money answered 'not in this balance' moves after the balance, even when the tick is dated earlier", () => {
  // Found by the oracle comparison (#1071, #4388), shrunk by hand. Opening 100000 Nov 2;
  // bill 5000 due on the 1st from December. Dec 1 10:00 balance 100000, the bill answered
  // No. On Dec 2 it is ticked, dated Nov 30 (paid early). "The explicit answer wins over
  // the purchase time": it moved after the balance, in December. B 95000; November's
  // result is the opening 100000, so R 100000; L = 100000 − 5000 = 95000; Due 0.
  const s = scenario({
    start: at("2026-11-02", 420),
    openingBalance: 100000,
    bills: [bill("b", 5000, monthly(1), "2026-11-02")],
    events: [
      ev("2026-12-01", 600, { type: "updateBalance", typed: 100000, sameDay: [{ templateId: "b", occurrence: "2026-12-01", inBalance: false }] }),
      ev("2026-11-30", 720, { type: "tickBill", templateId: "b", occurrence: "2026-12-01", amount: 5000, method: "manual" }, at("2026-12-02", 600)),
    ],
  });
  expect(s, at("2026-12-02", 700), { B: 95000, R: 100000, L: 95000, Due: 0 }, "No, tick dated before the balance");
});
