// "Can I afford it?": the answer comes from the same figures as the Budget
// card. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { affordCheck } from "../src/services/afford.ts";
import { monthFigures } from "../src/services/monthSummary.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";

const DEC = 11;
const noon = (day: number, month = DEC) => new Date(2026, month, day, 12).getTime();
const clock = (day: number, hour = 10, month = DEC) => new Date(2026, month, day, hour);
let id = 1;
const entry = (type: string, amount: number, day: number) => ({
  id: `e${id++}`,
  type,
  amount,
  date: noon(day),
  createdAt: noon(day) - 3600000,
  description: "x",
  userId: "u",
});

// $3,100 in on the 1st, and a $1,000 rent bill on the 1st, not yet paid:
// $2,100 for December's 31 days.
const budget = () => [entry("income", 3100, 1)];
const rent = {
  id: "rent",
  type: "expense",
  amount: 1000,
  name: "Rent",
  category: "Rent",
  frequency: "monthly",
  startDate: noon(1, 10),
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
};

// D23 (README §4.2, E79): with no repeating pay, every bill up to 13 months
// on is held against today's money, so the one-off 3,100 above cannot pay
// a year of rent and nothing fits (checked below). The verdict checks use
// the same 3,100 as a monthly paycheck, received on the 1st: each later
// paycheck covers its own month's rent, and December has 2,100 as before.
const salary = {
  id: "salary",
  type: "income",
  amount: 3100,
  name: "Pay",
  category: "Salary",
  frequency: "monthly",
  startDate: noon(1, 10),
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
};
const paid = () => [{ ...entry("income", 3100, 1), recurringTransactionId: "salary", scheduledFor: noon(1), paidByCheck: true }];

test("a price that fits in today says what is left today", () => {
  setIncomeConfirmedFrom(null);
  const now = clock(1);
  const today = monthFigures(paid(), [salary, rent], 0, now).today!;
  const answer = affordCheck(paid(), [salary, rent], 0, now, 20);
  assert.equal(answer?.kind, "today");
  assert.equal((answer as any).leftToday, Math.round((today.left - 20) * 100) / 100);
});

test("a bigger price is spread over the days after today", () => {
  const now = clock(1);
  const answer = affordCheck(paid(), [salary, rent], 0, now, 300) as any;
  assert.equal(answer.kind, "spread");
  assert.ok(answer.after < answer.before, `${answer.after} < ${answer.before}`);
  // $2,100 less $300, over the 30 days after the 1st, give or take today's
  // unspent amount rolling in.
  assert.ok(answer.after > 55 && answer.after < 62, String(answer.after));
});

test("more than the month has left: no, and the most that would fit", () => {
  const now = clock(1);
  const answer = affordCheck(paid(), [salary, rent], 0, now, 5000) as any;
  assert.equal(answer.kind, "no");
  // README §6 (MR-40): most = max(0, min(L, A)) exactly: 2,100.00.
  assert.equal(answer.most, 2100);
  // The most that fits really does fit, and a cent more does not.
  assert.notEqual(affordCheck(paid(), [salary, rent], 0, now, answer.most)?.kind, "no");
  assert.equal(affordCheck(paid(), [salary, rent], 0, now, answer.most + 0.01)?.kind, "no");
  // The same 3,100 as one-off income (no repeating pay). P-5 (the user's
  // decision of 2026-12-21; was D23's 13-month window, A −9,900, most 0):
  // the planning period Dec 1 .. Jan 1 holds the Dec 1 and Jan 1 rents:
  // A = 3,100 − 2,000 = 1,100 < L 2,100, so most = 1,100 and 5,000 is "no".
  const irregular = affordCheck(budget(), [rent], 0, now, 5000) as any;
  assert.equal(irregular.kind, "no");
  assert.equal(irregular.most, 1100);
});

test("on the last day of the month only today's money counts", () => {
  const now = clock(31);
  const today = monthFigures(paid(), [salary, rent], 0, now).today!;
  assert.equal(affordCheck(paid(), [salary, rent], 0, now, today.left)?.kind, "today");
  const answer = affordCheck(paid(), [salary, rent], 0, now, today.left + 1) as any;
  assert.equal(answer.kind, "no");
  assert.equal(answer.most, Math.round(today.left * 100) / 100);
});

test("the monthly saving is kept back", () => {
  const now = clock(1);
  const without = affordCheck(paid(), [salary, rent], 0, now, 5000) as any;
  const withSaving = affordCheck(paid(), [salary, rent], 500, now, 5000) as any;
  assert.ok(Math.abs(without.most - withSaving.most - 500) < 1, `${without.most} vs ${withSaving.most}`);
});

test("pay not arrived yet is not money to spend", () => {
  // A paycheck of $2,000 on the 20th still to come, ticked when it lands.
  setIncomeConfirmedFrom(noon(1, 10));
  const pay = {
    id: "pay",
    type: "income",
    amount: 2000,
    name: "Pay",
    category: "Salary",
    frequency: "monthly",
    startDate: noon(20, 10),
    createdAt: noon(1, 9),
    isActive: true,
    userId: "u",
  };
  const now = clock(5);
  const answer = affordCheck(budget(), [rent, pay], 0, now, 3000) as any;
  setIncomeConfirmedFrom(null);
  // $2,100 is in hand until the 20th; $3,000 does not fit before then.
  // README §6 (MR-40): most = min(L 4,100, A 2,100) = 2,100.00 exactly.
  assert.equal(answer.kind, "no");
  assert.equal(answer.most, 2100);
});

test("nothing to check: no amount; no budget: nothing fits yet", () => {
  assert.equal(affordCheck(budget(), [rent], 0, clock(1), 0), null);
  // README §6: never blank. With no money there is nothing that fits.
  assert.deepEqual(affordCheck([], [rent], 0, clock(1), 10), { kind: "no", most: 0 });
});

test("the day before payday: no, if buying it leaves anything short until the pay", () => {
  // Pay of 2000 every two weeks on direct deposit (Dec 4, 18); rent of 1700
  // ticked on the 5th. On the 17th, 300 is in hand until tomorrow.
  setIncomeConfirmedFrom(noon(1, 9));
  const pay = {
    id: "pay",
    type: "income",
    amount: 2000,
    name: "Pay",
    category: "Salary",
    frequency: "biweekly",
    everyDays: 14,
    autoPay: true,
    startDate: noon(6, 10),
    createdAt: noon(1, 8),
    isActive: true,
    userId: "u",
  };
  const bill = { ...rent, id: "rent2", amount: 1700, startDate: noon(5, 0) };
  const paidRent = {
    id: "paid-rent",
    type: "expense",
    amount: 1700,
    description: "Rent",
    recurringTransactionId: "rent2",
    date: noon(5),
    createdAt: noon(5),
    userId: "u",
  };
  const now = clock(17);
  const answer = affordCheck([paidRent], [pay, bill], 0, now, 600) as any;
  setIncomeConfirmedFrom(null);
  assert.equal(answer.kind, "no");
  assert.equal(answer.most, 300);
});
