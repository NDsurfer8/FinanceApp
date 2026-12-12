// Regression tests for the money rules, in plain cases. Every figure is
// worked out by the same functions the screens, widget and reminders use.
// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { cardOwed, cardEntry } from "../src/services/creditCard.ts";
import { monthFigures, summarizeMonth } from "../src/services/monthSummary.ts";
import { planCorrection } from "../src/services/correction.ts";
import { carryInto } from "../src/services/savings.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { withMonthFromServer } from "../src/services/liveMerge.ts";

const noon = (day: number, month = 11, year = 2026) => new Date(year, month, day, 12).getTime();
const clock = (day: number, hour = 10, month = 11, year = 2026) => new Date(year, month, day, hour);
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `e${n++}`,
  type,
  amount,
  date,
  createdAt: date - 3600000 + n,
  description: "x",
  category: "Other",
  userId: "u",
  ...extra,
});
const credit = (amount: number, day: number, month = 11) =>
  entry("expense", amount, noon(day, month), { paymentType: "credit" });
const refund = (amount: number, day: number, paymentType = "credit") =>
  entry("income", amount, noon(day), { refund: true, paymentType });
const card = (action: "paid" | "set", amount: number, day: number, month = 11) =>
  cardEntry(action, amount, new Date(2026, month, day, 15), "u");
const pay = (amount: number, day: number, month = 11) => entry("income", amount, noon(day, month));
const repeating = (type: string, amount: number, start: number, extra: any = {}) => ({
  id: `r${n++}`,
  type,
  amount,
  name: "Item",
  category: "Other",
  frequency: "monthly",
  startDate: start,
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
  ...extra,
});

// ---------------------------------------------------------------- cards

test("credit purchase then paying the card: spent once, owed to zero", () => {
  const txs = [pay(3000, 1), credit(200, 3), card("paid", 200, 8)];
  assert.equal(cardOwed(txs, [], clock(10)).owed, 0);
  const month = summarizeMonth(txs, [], 2026, 11);
  assert.equal(month.spent, 200, "the payment is not a second expense");
  assert.equal(month.earned, 3000);
});

test("full and partial refunds to the card: owed and spending go down, income does not go up", () => {
  const full = [pay(3000, 1), credit(100, 3), refund(100, 5)];
  assert.equal(cardOwed(full, [], clock(10)).owed, 0);
  const fullMonth = summarizeMonth(full, [], 2026, 11);
  assert.equal(fullMonth.spent, 0);
  assert.equal(fullMonth.earned, 3000);
  const partial = [pay(3000, 1), credit(100, 3), refund(40, 5)];
  assert.equal(cardOwed(partial, [], clock(10)).owed, 60);
  assert.equal(summarizeMonth(partial, [], 2026, 11).spent, 60);
});

test("a refund after the statement was paid leaves a credit on the card", () => {
  const txs = [pay(3000, 1), credit(100, 2), card("paid", 100, 5), refund(30, 7)];
  assert.equal(cardOwed(txs, [], clock(10)).owed, -30);
  // The credit is used up by the next purchases.
  assert.equal(cardOwed([...txs, credit(50, 9)], [], clock(10)).owed, 20);
});

test("a refund to the bank lowers spending but not what is owed", () => {
  const txs = [pay(3000, 1), credit(100, 3), refund(100, 5, "debit")];
  assert.equal(cardOwed(txs, [], clock(10)).owed, 100);
  assert.equal(summarizeMonth(txs, [], 2026, 11).spent, 0);
});

test("partial payments: the rest carries over months and statement cycles", () => {
  const txs = [
    credit(500, 10, 10),
    card("paid", 200, 25, 10), // November: 300 left
    credit(150, 4), // December
    card("paid", 100, 20), // December: 350 left
  ];
  assert.equal(cardOwed(txs, [], new Date(2026, 10, 30, 12)).owed, 300);
  assert.equal(cardOwed(txs, [], clock(21)).owed, 350);
  assert.equal(cardOwed(txs, [], new Date(2027, 0, 5, 12)).owed, 350);
});

test("correcting what is owed changes no income, spending or savings figure", () => {
  const txs = [pay(3000, 1), credit(100, 3)];
  const before = summarizeMonth(txs, [], 2026, 11);
  const after = summarizeMonth([...txs, card("set", 900, 6)], [], 2026, 11);
  assert.equal(after.earned, before.earned);
  assert.equal(after.spent, before.spent);
  assert.equal(after.totalIncome, before.totalIncome);
  assert.equal(after.totalExpenses, before.totalExpenses);
  assert.equal(cardOwed([...txs, card("set", 900, 6)], [], clock(10)).owed, 900);
});

test("updating the balance with a refund on the card: no money appears from nowhere", () => {
  // 3000 in, 200 on the card, 50 refunded to the card: the bank still
  // shows 3000; 150 is owed.
  const txs = [pay(3000, 1), credit(200, 3), refund(50, 5)];
  const plan = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now: clock(10), balance: 3000 });
  assert.equal(plan.owed, 150);
  assert.equal(plan.entry, null);
});

// ---------------------------------------------------------------- income and cash

test("no starting cash, no history: bills before the first pay show as short until it comes", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  const salary = repeating("income", 3000, noon(15, 10));
  const rent = repeating("expense", 1200, noon(1, 10));
  const today = monthFigures([], [salary, rent], 0, clock(5)).today!;
  setIncomeConfirmedFrom(null);
  assert.equal(today.waiting!.short, 1200);
  assert.equal(today.left, 0);
});

test("money from earlier months that the history records covers bills before payday", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  const salary = repeating("income", 3000, noon(15, 10));
  const rent = repeating("expense", 1200, noon(1, 10));
  // November was tracked: 3000 in, its own 1200 rent: 1800 left over.
  const txs = [pay(3000, 15, 10)];
  const carried = carryInto(txs, [salary, rent], 2026 * 12 + 9, 2026 * 12 + 11, clock(5));
  const today = monthFigures(txs, [salary, rent], 0, clock(5), carried).today!;
  setIncomeConfirmedFrom(null);
  assert.equal(carried, 1800);
  assert.equal(today.waiting!.short, 0);
  assert.ok(today.waiting!.inHand > 0);
});

test("pay confirmed late counts from when it was confirmed, and its scheduled day is kept", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  const salary = repeating("income", 3000, noon(1, 10));
  const nextPay = repeating("income", 1000, noon(20, 10));
  const rent = repeating("expense", 1500, noon(2, 10));
  const paidRent = entry("expense", 1500, noon(2), { recurringTransactionId: rent.id });
  // On the 3rd, before ticking: nothing known in hand, rent paid: short.
  const before = monthFigures([paidRent], [salary, nextPay, rent], 0, clock(3)).today!;
  // Ticked on the 3rd: dated the 3rd, scheduled for the 1st.
  const ticked = entry("income", 3000, noon(3), {
    recurringTransactionId: salary.id,
    scheduledFor: noon(1),
    paidByCheck: true,
  });
  const after = monthFigures([paidRent, ticked], [salary, nextPay, rent], 0, clock(3)).today!;
  setIncomeConfirmedFrom(null);
  assert.equal(before.waiting!.short, 1500);
  assert.equal(after.waiting!.short, 0);
  assert.equal(after.waiting!.received, 3000);
  assert.equal(ticked.scheduledFor, noon(1));
});

test("adding income never lowers today's amount, whatever day it is dated", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  const salary = repeating("income", 4000, noon(15, 10));
  const rent = repeating("expense", 1500, noon(1, 10));
  const base = [entry("expense", 1500, noon(1), { recurringTransactionId: rent.id }), entry("expense", 40, noon(2))];
  const was = monthFigures(base, [salary, rent], 0, clock(5)).today!;
  for (const day of [1, 2, 5]) {
    const now = monthFigures([...base, pay(20, day)], [salary, rent], 0, clock(5)).today!;
    assert.ok(now.left >= was.left, `refund dated the ${day}th`);
    assert.ok(now.waiting!.short <= was.waiting!.short, `short, refund dated the ${day}th`);
  }
  setIncomeConfirmedFrom(null);
});

test("year end: December's leftover is carried into January, and January's bills come round", () => {
  const rent = repeating("expense", 1000, noon(1, 0, 2026), { createdAt: noon(1, 0, 2026) });
  const txs = [pay(3000, 1), entry("expense", 500, noon(10))];
  // December: 3000 − 1000 rent − 500 = 1500 left over.
  const carried = carryInto(txs, [rent], 2026 * 12 + 11, 2027 * 12, new Date(2027, 0, 2));
  assert.equal(carried, 1500);
  const january = summarizeMonth(txs, [rent], 2027, 0);
  assert.equal(january.totalExpenses, 1000);
});

// ---------------------------------------------------------------- shared budget

test("a partner's card payment and a deleted purchase arrive on the other phone", () => {
  const purchase = credit(80, 3);
  const mine = [pay(3000, 1), purchase];
  const fromServer = [pay(3000, 1), card("paid", 80, 9)].map((tx, i) => ({ ...tx, id: `s${i}` }));
  const seenBefore = new Set([String(purchase.id)]);
  const merged = withMonthFromServer(mine, seenBefore, fromServer);
  assert.equal(merged.filter((tx) => tx.id === purchase.id).length, 0, "the deleted purchase goes");
  assert.equal(cardOwed(merged, [], clock(10)).owed, -80, "both phones compute from the same entries");
});
