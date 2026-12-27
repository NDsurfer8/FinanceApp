// The three defects the review of the it11 freeze found (2026-12-26), each a
// permanent test. Each fails on it11 (d8f69e35…, commit ee984ef).
//   D-1 How Today's month view listed overdue pay under "To come", so its
//       total was one paycheck above min(A, L) (round 4 decision 2; customer
//       #304: 16,553.19 shown, 13,806.69 right).
//   D-2 With no repeating pay the widget's second line said L "this month"
//       even when A was smaller (README D4, D5: "Left to spend" = min(A, L)).
//       The widget reads A from today's "hand" basis; pinned here.
//   D-3 The saving cap's planned gap (it11 fix 3) grouped a version-1 late
//       tick by the month it was saved in, not the occurrence it pays, so a
//       bill counted twice (A 40 too high) or a gap went negative (A 50 too low).
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { explainToday } from "../src/services/explainToday.ts";
import { cashInHand, carryParts, jarHeldNow, laterMonthsOf, monthFigures, summarizeMonth } from "../src/services/monthSummary.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";

afterEach(() => setIncomeConfirmedFrom(null));

const noon = (y: number, m: number, d: number) => new Date(y, m, d, 12).getTime();

test("D-1 How Today leaves overdue pay out of 'To come': its total is min(A, L)", () => {
  // Pay 1,000 every other Tuesday from Dec 1 (ticked); the Dec 15 pay is not
  // ticked and is overdue on Dec 17 (round 4 decision 2). 300 spent Dec 3;
  // rent 1,500 due Dec 30, after the next payday (Dec 29), so L is below A
  // and How Today shows the month view.
  setIncomeConfirmedFrom(noon(2026, 10, 20));
  const pay = { id: "pay", type: "income", amount: 1000, name: "pay", category: "Salary", frequency: "biweekly", everyDays: 14, startDate: noon(2026, 11, 1), createdAt: noon(2026, 10, 25), isActive: true, userId: "u" };
  const txs = [
    { id: "t1", type: "income", amount: 1000, date: noon(2026, 11, 1), createdAt: noon(2026, 11, 1), recurringTransactionId: "pay", scheduledFor: noon(2026, 11, 1), paidByCheck: true, occurrenceKey: "2026-12-01", userId: "u", category: "Salary" },
    { id: "e1", type: "expense", amount: 300, date: noon(2026, 11, 3), createdAt: noon(2026, 11, 3), userId: "u", category: "Food", isManual: true },
  ];
  const now = new Date(2026, 11, 17, 9);
  const rentT = { id: "rent", type: "expense", amount: 1500, name: "rent", category: "Bills", frequency: "monthly", startDate: noon(2026, 10, 30), createdAt: noon(2026, 10, 25), isActive: true, userId: "u" };
  const f = monthFigures(txs, [pay, rentT], 0, now, 0);
  assert.equal(f.month.overdue.length, 1, "the Dec 15 pay is overdue");
  const behind = carryParts(f.month.income, f.month.expenses, 0 as any, now).rollover;
  const held = jarHeldNow(txs, f.month.income, f.month.expenses, now, 0 as any);
  const base = { income: f.month.income, expenses: f.month.expenses, setAside: f.saving, behind, now, carried: 0 as any, owed: f.card, held };
  const how = explainToday(f.today, { ...base, overdue: f.month.overdue })!;
  // L = 1,000 received + 1,000 (Dec 29) to come − 300 − 1,500 = 200. A =
  // 700 in hand, and the Dec 29 pay (1,000) leaves rent short of nothing,
  // so A holds the rent past payday (D2): 700 − 1,500 + 1,000 = 200.
  assert.equal(f.left, 200);
  assert.equal(f.available, 200);
  assert.equal(how.have.kind, "month");
  assert.equal(Math.round(how.have.total * 100), Math.round(Math.min(f.left, f.available) * 100));
  // it11 counted the overdue 1,000 as still to come as well.
  const old = explainToday(f.today, base)!;
  assert.equal(Math.round((old.have.total - how.have.total) * 100), 100000, "without the overdue rows the total is one paycheck (1,000) higher");
});

test("D-2 with no repeating pay, today's 'hand' basis carries A and its day (the widget's second line)", () => {
  // 1,000 on Dec 1; 500 of one-off income entered Dec 20 for Dec 29; 900
  // spent Dec 20. Read Dec 26: L = 600, A = 100 over the planning period,
  // to Jan 26 (P-5: today ⊕ 1 month).
  setIncomeConfirmedFrom(noon(2026, 10, 20));
  const at = (d: number) => noon(2026, 11, d);
  const txs = [
    { id: "i1", type: "income", amount: 1000, date: at(1), createdAt: at(1), description: "pay", category: "Salary", userId: "u" },
    { id: "i2", type: "income", amount: 500, date: at(29), createdAt: at(20), description: "gig", category: "Salary", userId: "u" },
    { id: "e1", type: "expense", amount: 900, date: at(20), createdAt: at(20), description: "x", category: "Food", userId: "u" },
  ];
  const now = new Date(2026, 11, 26, 13);
  const f = monthFigures(txs, [], 0, now, 0);
  assert.equal(f.left, 600);
  assert.equal(f.available, 100);
  assert.equal(f.today!.waiting, null);
  const basis = f.today!.basis as any;
  assert.equal(basis.kind, "hand");
  assert.equal(Math.round((basis.pool - f.today!.spentToday) * 100), 10000, "A = 100: the widget says 100 until Jan 26, not 600 this month");
  assert.equal(basis.until, new Date(2027, 0, 26).getTime());
});

const rent = { id: "R", type: "expense", amount: 100, description: "Rent", category: "Housing", isActive: true, frequency: "monthly", startDate: noon(2026, 10, 28), dayOfMonth: 28, createdAt: noon(2026, 10, 1), userId: "u" };
const payT = { id: "P", type: "income", amount: 150, description: "Pay", category: "Salary", isActive: true, frequency: "monthly", startDate: noon(2026, 10, 15), dayOfMonth: 15, createdAt: noon(2026, 10, 1), userId: "u" };

test("D-3a a version-1 late tick paid below the bill is not counted twice in the saving cap", () => {
  // Rent 100; December's paid 60 by a version-1 late tick saved Jan 3 (no
  // paidFor); December's pay ticked late Jan 4; another pay on the 30th
  // (autopay); goal 300. December's rent is 60 paid + 40 still owed (its
  // rest row): 100, not 60 + 40 + a planned gap of 40.
  const pay2 = { ...payT, id: "P2", startDate: noon(2026, 10, 30), dayOfMonth: 30, autoPay: true };
  const lateDec = { id: "t1", type: "expense", amount: 60, recurringTransactionId: "R", paidByCheck: true, scheduledFor: noon(2026, 11, 28), date: noon(2027, 0, 3), createdAt: noon(2027, 0, 3), userId: "u", description: "Rent" };
  const latePay = { id: "p1", type: "income", amount: 150, recurringTransactionId: "P", paidByCheck: true, paidFor: "2026-12-15", scheduledFor: noon(2026, 11, 15), date: noon(2027, 0, 4), createdAt: noon(2027, 0, 4), userId: "u", description: "Pay" };
  const now = new Date(2027, 0, 5, 8);
  const all = [lateDec, latePay];
  const T = [rent, payT, pay2];
  const m = summarizeMonth(all, T, 2027, 0, { now });
  const later = laterMonthsOf(all, T, () => 200, now);
  const r = cashInHand(m.income, m.expenses, now, 1000, { saving: 300, left: 800, later })!;
  assert.equal(r.available, 1040, "it11: 1,080");
  assert.equal(r.savingNow, 50);
});

test("D-3b a version-1 late tick and this month's tick of one bill do not make a negative gap", () => {
  const pay = { ...payT, autoPay: true };
  const pay2 = { ...pay, id: "P2", startDate: noon(2026, 10, 30), dayOfMonth: 30 };
  const lateDec = { id: "t1", type: "expense", amount: 100, recurringTransactionId: "R", paidByCheck: true, scheduledFor: noon(2026, 11, 28), date: noon(2027, 0, 3), createdAt: noon(2027, 0, 3), userId: "u", description: "Rent" };
  const janTick = { id: "t2", type: "expense", amount: 100, recurringTransactionId: "R", paidByCheck: true, paidFor: "2027-01-28", scheduledFor: noon(2027, 0, 28), date: noon(2027, 0, 20), createdAt: noon(2027, 0, 20), userId: "u", description: "Rent" };
  const now = new Date(2027, 0, 21, 8);
  const m = summarizeMonth([lateDec, janTick], [rent, pay, pay2], 2027, 0, { now });
  const r = cashInHand(m.income, m.expenses, now, 1000, { saving: 200, left: 500 })!;
  assert.equal(r.available, 900, "it11: 850");
  assert.equal(r.savingNow, 50);
});
