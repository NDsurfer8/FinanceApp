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
  // From November on (the app tracks cards from December: see below).
  assert.equal(cardOwed(txs, [], clock(10), 0).owed, 30);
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

test("paying more than is owed: a credit on the card, unless the person says it paid older debt (D21)", () => {
  // Not answered: the 20 above the 30 owed is a credit; the next purchase uses it.
  const open = cardOwed([spend(30, 3), card("paid", 50, 4)], [], clock(10));
  assert.equal(open.owed, -20);
  assert.equal(open.beyond, 0);
  assert.equal(cardOwed([spend(30, 3), card("paid", 50, 4), spend(25, 6)], [], clock(10)).owed, 5);
  // Answered "No, I owed more": nothing owed, no credit on the card.
  const older = { ...card("paid", 50, 4), cardExcess: "older" };
  const paidMore = cardOwed([spend(30, 3), older], [], clock(10));
  assert.equal(paidMore.owed, 0);
  assert.equal(paidMore.beyond, 20, "the 20 the app never saw");
  // Later purchases are owed in full: nothing was put aside on the card.
  assert.equal(cardOwed([spend(30, 3), older, spend(25, 6)], [], clock(10)).owed, 25);
});

test("a purchase entered late, dated before the payment, is no longer 'older debt'", () => {
  const late = cardOwed([spend(30, 3), card("paid", 50, 4), spend(20, 2)], [], clock(10));
  assert.equal(late.owed, 0);
  assert.equal(late.beyond, 0, "the 50 paid exactly what was bought");
});

test("payments come off in the order things happened", () => {
  // Paid 40 on the 4th with 30 owed (10 beyond, said to be older debt,
  // D21), then 25 bought and 25 paid.
  const txs = [spend(30, 3), { ...card("paid", 40, 4), cardExcess: "older" }, spend(25, 6), card("paid", 25, 7)];
  const owed = cardOwed(txs, [], clock(10));
  assert.equal(owed.owed, 0);
  assert.equal(owed.beyond, 10);
  // Not answered, the 10 is a credit and the order no longer matters:
  // 30 - 40 + 25 - 25 = -10.
  const open = cardOwed([spend(30, 3), card("paid", 40, 4), spend(25, 6), card("paid", 25, 7)], [], clock(10));
  assert.equal(open.owed, -10);
  assert.equal(open.beyond, 0);
});

test("refunds and a credit set from the card's app still leave a credit", () => {
  const refund = { ...spend(50, 4), type: "income", refund: true, category: "Refund" };
  assert.equal(cardOwed([spend(30, 3), refund], [], clock(10)).owed, -20);
  // Paying while in credit is all extra (D21 point 4): not answered, it
  // adds to the credit; answered "older debt", the credit is kept as it was.
  const credit = card("set", -60, 5);
  const paidOnCredit = cardOwed([credit, card("paid", 20, 6)], [], clock(10));
  assert.equal(paidOnCredit.owed, -80);
  assert.equal(paidOnCredit.beyond, 0);
  const paidOlder = cardOwed([credit, { ...card("paid", 20, 6), cardExcess: "older" }], [], clock(10));
  assert.equal(paidOlder.owed, -60);
  assert.equal(paidOlder.beyond, 20);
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
  assert.equal(cardOwed([], [gym], clock(10), 0).owed, 80);
  assert.equal(cardOwed([], [gym], clock(7), 0).owed, 40);
  // Counted from December 2026, when the app began keeping what is owed:
  // November's charge was only labelled "credit" then.
  assert.equal(cardOwed([], [gym], clock(10)).owed, 40);
});

test("card entries never change the month's income or spending; a set above what was known is older card balance", () => {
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
  assert.equal(b.month.spent, a.month.spent);
  // The 100 paid was known; the set of 400 on the 6th, with nothing owed
  // then, is 400 of older card balance (README §3 ruling, D15, MR-29): it
  // lowers the month and today (off rollover first), but is not spending.
  assert.equal(b.month.totalExpenses, a.month.totalExpenses + 400);
  assert.equal(b.left, a.left - 400);
  assert.equal(b.today?.left, a.today!.left - 400);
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

import { withPaymentType } from "../src/services/creditCard.ts";
import { withAutoPay } from "../src/services/recurring.ts";

const gymOnCard = (extra: any = {}) => ({
  id: "gym",
  type: "expense",
  amount: 40,
  name: "Gym",
  category: "Health",
  frequency: "monthly",
  startDate: noon(8, 8), // Sep 8
  createdAt: noon(1, 8),
  isActive: true,
  autoPay: true,
  paymentType: "credit",
  userId: "u",
  ...extra,
});

test("switching autopay off keeps what was already charged to the card", () => {
  // Charged Sep 8 to Dec 8; autopay then switched off on Dec 9.
  const off = withAutoPay(gymOnCard(), false, new Date(2026, DEC, 9, 9).getTime());
  assert.equal(cardOwed([], [off], clock(10), 0).owed, 160);
});

test("a bill moved onto the card owes from that day only, never for months before", () => {
  const rent = gymOnCard({ id: "rent", amount: 1500, startDate: noon(1, 0), createdAt: noon(1, 0), paymentType: "debit" });
  const now = new Date(2026, DEC, 10, 9);
  const moved = withPaymentType(rent, "credit", now.getTime());
  // Nothing owed for January to December: those were paid from the bank.
  assert.equal(cardOwed([], [moved], clock(10)).owed, 0);
  // From January on, each charge goes on the card.
  assert.equal(cardOwed([], [moved], new Date(2027, 0, 5, 12)).owed, 1500);
  // Moved back to debit later: what was charged on the card stays owed.
  const back = withPaymentType(moved, "debit", new Date(2027, 0, 20).getTime());
  assert.equal(cardOwed([], [back], new Date(2027, 1, 5, 12)).owed, 1500);
});

test("a bill added today with an earlier start owes its charges from its start, never before card tracking", () => {
  // MR-32: the bank side counts it from its start date, so the card does
  // too; card tracking (Dec 1) still leaves out the months before.
  const added = gymOnCard({ startDate: noon(8, 0), createdAt: noon(9, DEC) });
  assert.equal(cardOwed([], [added], clock(10)).owed, 40);
});

test("credit, then debit, then credit again: charges from the first stretch stay owed", async () => {
  const { cardOwed: owed, withPaymentType: switchTo } = await import("../src/services/creditCard.ts");
  const at = (d: number, m: number, y = 2027) => new Date(y, m, d, 12);
  const bill: any = {
    id: "b", type: "expense", amount: 80, name: "Gym", category: "Health", frequency: "monthly",
    startDate: at(3, 11, 2026).getTime(), createdAt: at(1, 11, 2026).getTime(), isActive: true,
    autoPay: true, paymentType: "credit", userId: "u",
  };
  const back = switchTo(switchTo(bill, "debit", at(10, 0).getTime()), "credit", at(20, 0).getTime());
  assert.equal(owed([], [back], at(25, 0)).owed, 160);
  assert.equal(owed([], [back], at(5, 1)).owed, 240);
});

test("a credit bill whose frequency changed keeps the charges already made", async () => {
  const { cardOwed: owed } = await import("../src/services/creditCard.ts");
  const at = (d: number, m = 11, y = 2026) => new Date(y, m, d, 12).getTime();
  const base: any = {
    type: "expense", amount: 80, name: "Gym", category: "Health", frequency: "monthly",
    isActive: true, autoPay: true, paymentType: "credit", userId: "u",
  };
  const old = { ...base, id: "o", startDate: at(3), createdAt: at(1), endDay: "2026-12-04", endDate: at(4) };
  // The new series (every two weeks from the 5th, made on the 8th) carries
  // over when the old one went on the card.
  const fresh = { ...base, id: "n", everyDays: 14, startDate: at(5), createdAt: at(8), creditFrom: at(3) };
  assert.equal(owed([], [old, fresh], new Date(2026, 11, 10, 12)).owed, 160);
});
