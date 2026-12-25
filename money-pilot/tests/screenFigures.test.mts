// Figures as they are shown: rounding, "over by $0.00", and income dated
// later. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { monthFigures, toCents } from "../src/services/monthSummary.ts";
import { isExpectedIncome, setIncomeConfirmedFrom } from "../src/services/recurring.ts";

const DEC = 11;
const noon = (day: number) => new Date(2026, DEC, day, 12).getTime();
const clock = (day: number, hour = 10) => new Date(2026, DEC, day, hour);
let id = 1;
const entry = (type: string, amount: number, day: number, made = noon(day) - 3600000) => ({
  id: `e${id++}`,
  type,
  amount,
  date: noon(day),
  createdAt: made,
  description: "x",
  userId: "u",
});

test("money rounds half a cent up, as it is shown, and never to -0", () => {
  assert.equal(toCents(9.995), 10);
  assert.equal(toCents(1.005), 1.01);
  assert.equal(toCents(0.1 + 0.2), 0.3);
  assert.ok(Object.is(toCents(-0.001), 0), "no -0");
  assert.equal(toCents(-12.345), -12.35, "as the display rounds it");
});

test("spending exactly today's amount leaves 0, not 'over by $0.00'", () => {
  setIncomeConfirmedFrom(null);
  // $1,000 from the 11th: $47.619… a day, shown as $47.62.
  const txs = [entry("income", 1000, 11)];
  const before = monthFigures(txs, [], 0, clock(11)).today!;
  const shown = toCents(before.perDay);
  const after = monthFigures([...txs, entry("expense", shown, 11, clock(11, 9).getTime())], [], 0, clock(11)).today!;
  assert.ok(Object.is(after.left, 0), `left is ${after.left}`);
});

test("income entered for a later day is expected, not money in hand yet", () => {
  const bonus = entry("income", 500, 20);
  assert.equal(isExpectedIncome(bonus, clock(11)), true);
  assert.equal(isExpectedIncome(bonus, clock(20)), false, "it counts from its day");
  const correction = { ...entry("income", 50, 20), isAdjustment: true };
  assert.equal(isExpectedIncome(correction, clock(11)), false);
});

import { readingOn, summarizeMonth } from "../src/services/monthSummary.ts";

const template = (id: string, type: string, amount: number, start: number, extra: any = {}) => ({
  id,
  type,
  amount,
  name: id,
  category: "Other",
  frequency: "monthly",
  startDate: start,
  createdAt: new Date(2026, 9, 1).getTime(),
  isActive: true,
  userId: "u",
  ...extra,
});
const ticked = (bill: any, day: number, key?: string) => ({
  id: `t${id++}`,
  type: bill.type,
  amount: bill.amount,
  description: bill.name,
  recurringTransactionId: bill.id,
  ...(key ? { occurrenceKey: key } : {}),
  date: noon(day),
  createdAt: noon(day),
  userId: "u",
});

test("logging a small income before payday never lowers today's amount", () => {
  // Salary on the 15th, ticked when it arrives; rent paid on the 1st from
  // last month's money; a little spending; a saving of 300.
  setIncomeConfirmedFrom(new Date(2026, 9, 1).getTime());
  const salary = template("salary", "income", 4000, new Date(2026, 10, 15, 12).getTime());
  const rent = template("rent", "expense", 1500, new Date(2026, 10, 1, 12).getTime());
  const base = [ticked(rent, 1), entry("expense", 40, 2), entry("expense", 40, 3), entry("expense", 40, 4)];
  const before = monthFigures(base, [salary, rent], 300, clock(5)).today!;
  const after = monthFigures([...base, entry("income", 20, 5)], [salary, rent], 300, clock(5)).today!;
  setIncomeConfirmedFrom(null);
  assert.ok(after.left >= before.left, `${after.left} < ${before.left}`);
  // With no history and no balance given, rent paid on the 1st leaves the
  // month short until payday; the income makes it less short, never more.
  // Round 4 decision 3 (the user's, 2026-12-24): its saving share, 300 x 20
  // / (20 + 4,000) = 1.49, is held though no money covers it, so it is
  // 20 − 1.49 = 18.51 less short (it was 20 while the share was let go).
  assert.equal(Math.round((before.waiting!.short - after.waiting!.short) * 100), 1851);
});

test("a past day in the week strip reads as the card did that day", () => {
  // Pay every two weeks (Dec 4, 18), ticked on its days; a loan due on the
  // 21st, ticked on the 21st; $30 spent a day.
  setIncomeConfirmedFrom(new Date(2026, 9, 1).getTime());
  const pay = template("pay", "income", 2000, new Date(2026, 10, 20, 12).getTime(), {
    frequency: "biweekly",
    everyDays: 14,
  });
  const loan = template("loan", "expense", 900, new Date(2026, 10, 21, 12).getTime());
  const daily = (upTo: number) =>
    Array.from({ length: upTo }, (_, i) => entry("expense", 30, i + 1));
  const onThe16th = [ticked(pay, 4, "2026-12-04"), ...daily(16)];
  const card = monthFigures(onThe16th, [pay, loan], 0, clock(16, 20)).today!;
  const later = [
    ticked(pay, 4, "2026-12-04"),
    ticked(pay, 18, "2026-12-18"),
    ticked(loan, 21),
    ...daily(22),
  ];
  const month = summarizeMonth(later, [pay, loan], 2026, DEC);
  const left = toCents(month.totalIncome - month.totalExpenses);
  const strip = readingOn(month.income, month.expenses, left, new Date(2026, DEC, 16), month.usedBefore, 0);
  setIncomeConfirmedFrom(null);
  assert.equal(toCents(strip.allowance), toCents(card.perDay));
});

import { shortfallOf, keptBack } from "../src/services/monthSummary.ts";
test("a saving larger than income: nothing spent is not 'into your savings'", () => {
  // Income 3000, 1000 spent, saving set to 5000.
  const kept = keptBack(5000, 3000);
  assert.equal(kept, 3000);
  const left = 3000 - 1000 - kept;
  const shortfall = shortfallOf(left, kept);
  // The 1000 spent is what came out of the saving, not 3000.
  assert.equal(shortfall?.amount, 1000);
  assert.equal(keptBack(500, 0), 0, "no income, nothing kept back");
});

import { setActiveCurrency, minorDigitsOf } from "../src/utils/money.ts";
import { normalizeNumber } from "../src/utils/typedAmount.ts";
test("each currency is rounded to its own smallest unit", () => {
  assert.equal(minorDigitsOf("JPY"), 0);
  assert.equal(minorDigitsOf("KWD"), 3);
  assert.equal(minorDigitsOf("USD"), 2);
  try {
    // Yen: ¥100,000 over 21 days is ¥4,761.90 a day, shown as ¥4,762.
    // Spending exactly that leaves ¥0, not "over by ¥0".
    setActiveCurrency("JPY", "ja-JP");
    assert.equal(toCents(4761.9), 4762);
    setIncomeConfirmedFrom(null);
    const txs = [entry("income", 100000, 11)];
    const shown = monthFigures(txs, [], 0, clock(11)).today!.perDay;
    const after = monthFigures(
      [...txs, entry("expense", toCents(shown), 11, clock(11, 9).getTime())],
      [],
      0,
      clock(11)
    ).today!;
    assert.ok(Object.is(after.left, 0), `left ${after.left}`);
    // Dinars: thousandths kept, and "1.235" typed is 1.235.
    setActiveCurrency("KWD", "ar-KW");
    assert.equal(toCents(1.2345), 1.235);
    assert.equal(normalizeNumber("1.235"), "1.235");
  } finally {
    setActiveCurrency("USD", "en-US");
  }
  assert.equal(normalizeNumber("1.235"), "1235", "in dollars, thousands");
});
