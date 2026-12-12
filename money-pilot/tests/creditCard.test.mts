// What is owed on credit cards. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { cardOwed, cardEntry } from "../src/services/creditCard.ts";
import { monthFigures } from "../src/services/monthSummary.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";

const DEC = 11;
const noon = (day: number, month = DEC) => new Date(2026, month, day, 12).getTime();
const clock = (day: number, hour = 10, month = DEC) => new Date(2026, month, day, hour);
let id = 1;
const spend = (amount: number, day: number, paymentType = "credit", month = DEC) => ({
  id: `e${id++}`,
  type: "expense",
  amount,
  paymentType,
  date: noon(day, month),
  createdAt: noon(day, month) - 3600000 + id,
  description: "x",
  userId: "u",
});
const card = (action: "paid" | "set", amount: number, day: number, hour = 15) =>
  cardEntry(action, amount, new Date(2026, DEC, day, hour), "u");

test("credit purchases add up to what is owed; debit ones do not", () => {
  setIncomeConfirmedFrom(null);
  const owed = cardOwed([spend(20, 3), spend(45.5, 5), spend(30, 6, "debit")], [], clock(10));
  assert.equal(owed.owed, 65.5);
  assert.equal(owed.inUse, true);
});

test("paying the card lowers what is owed, and part of it rolls on", () => {
  const txs = [spend(100, 3), spend(50, 20, "credit", 10), card("paid", 120, 8)];
  assert.equal(cardOwed(txs, [], clock(10)).owed, 30);
});

test("a set amount starts again from there; later purchases add to it", () => {
  const txs = [spend(100, 3), card("set", 900, 5), spend(25, 6), card("paid", 200, 7)];
  assert.equal(cardOwed(txs, [], clock(10)).owed, 725);
});

test("a purchase made the same day after a set counts, one before it does not", () => {
  const before = { ...spend(40, 5), createdAt: new Date(2026, DEC, 5, 9).getTime() };
  const laterOnDay = { ...spend(10, 5), createdAt: new Date(2026, DEC, 5, 18).getTime() };
  const txs = [before, card("set", 500, 5, 12), laterOnDay];
  assert.equal(cardOwed(txs, [], clock(10)).owed, 510);
});

test("purchases dated in the future are not owed yet", () => {
  assert.equal(cardOwed([spend(30, 20)], [], clock(10)).owed, 0);
});

test("never below zero when more is paid than owed", () => {
  assert.equal(cardOwed([spend(30, 3), card("paid", 50, 4)], [], clock(10)).owed, 0);
});

test("an autopay bill charged to the card is owed from its day", () => {
  const gym = {
    id: "gym",
    type: "expense",
    amount: 40,
    name: "Gym",
    category: "Health",
    frequency: "monthly",
    startDate: noon(8, 10),
    createdAt: noon(1, 10),
    isActive: true,
    autoPay: true,
    paymentType: "credit",
    userId: "u",
  };
  // November 8 and December 8 have both been charged by December 10.
  assert.equal(cardOwed([], [gym], clock(10)).owed, 80);
  assert.equal(cardOwed([], [gym], clock(7)).owed, 40);
});

test("card entries never change the month's income, spending or today's amount", () => {
  const income = {
    id: "in",
    type: "income",
    amount: 3100,
    date: noon(1),
    createdAt: noon(1),
    description: "Pay",
    userId: "u",
  };
  const base = [income, spend(100, 3)];
  const withCard = [...base, card("paid", 100, 5), card("set", 400, 6)];
  const a = monthFigures(base, [], 0, clock(10));
  const b = monthFigures(withCard, [], 0, clock(10));
  assert.equal(b.month.totalIncome, a.month.totalIncome);
  assert.equal(b.month.totalExpenses, a.month.totalExpenses);
  assert.equal(b.left, a.left);
  assert.equal(b.today?.left, a.today?.left);
});

import { planCorrection } from "../src/services/correction.ts";
test("updating the balance does not hand credit spending back", () => {
  // 4000 in; 300 spent on debit and 500 on credit, the card not paid yet:
  // the bank shows 3700, and the entries already say that.
  const pay = { id: "in", type: "income", amount: 4000, date: noon(1), createdAt: noon(1), description: "Pay", userId: "u" };
  const txs = [pay, spend(300, 3, "debit"), spend(500, 4)];
  const plan = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now: clock(10), balance: 3700 });
  assert.equal(plan.entry, null);
  assert.equal(plan.owed, 500);
  assert.equal(plan.result, 3200);
  // Once the card is paid, the bank shows 3200 and nothing is owed.
  const paid = [...txs, card("paid", 500, 9)];
  const after = planCorrection({ transactions: paid, recurringTransactions: [], goal: 0, now: clock(10), balance: 3200 });
  assert.equal(after.entry, null);
  assert.equal(after.result, 3200);
});
