// Regression tests for corrections ("this is what I really have").
// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cashInHand,
  spendableToday,
  summarizeMonth,
  toCents,
} from "../src/services/monthSummary";
import { buildCorrection, correctionBase } from "../src/services/correction";

const at = (month: number, day: number, year = 2026) =>
  new Date(year, month, day, 12).getTime();
const DEC = 11;
const noon = (day: number, month = DEC, year = 2026) =>
  new Date(year, month, day, 10);

let nextId = 1;
const entry = (
  type: "income" | "expense",
  amount: number,
  date: number,
  extra: object = {}
) => ({ id: `e${nextId++}`, type, amount, date, description: "x", ...extra });
const repeating = (
  type: "income" | "expense",
  amount: number,
  startDate: number,
  name = "Pay"
) => ({
  id: `r${nextId++}`,
  type,
  amount,
  name,
  category: "Other",
  frequency: "monthly",
  startDate,
  isActive: true,
  userId: "u",
});

/** What the Budget card works from, for the month `now` is in. */
const reading = (txs: any[], rec: any[], goal: number, now: Date) => {
  const month = summarizeMonth(txs, rec, now.getFullYear(), now.getMonth());
  const left = toCents(
    month.totalIncome - month.totalExpenses - (month.totalIncome > 0 ? goal : 0)
  );
  return {
    month,
    left,
    today: spendableToday(month.income, month.expenses, left, now),
    cash: cashInHand(month.income, month.expenses, now),
  };
};

/** Does what the correction screen does on Save. */
const correct = (
  txs: any[],
  rec: any[],
  goal: number,
  now: Date,
  basis: "month" | "hand",
  target: number
) => {
  const base = correctionBase(txs, rec, goal, now);
  const made = buildCorrection({
    basis,
    base,
    target,
    goal,
    uid: "u",
    at: now.getTime(),
    date: now.getTime(),
    labels: { less: "Spending not tracked", more: "Balance adjustment" },
  });
  return [
    ...txs.filter((tx) => !base.replaced.includes(tx)),
    ...(made ? [{ ...made, id: `c${nextId++}` }] : []),
  ];
};
/** Does what "Reset to the calculated amount" does. */
const reset = (txs: any[], rec: any[], goal: number, now: Date) => {
  const base = correctionBase(txs, rec, goal, now);
  return txs.filter((tx) => !base.replaced.includes(tx));
};

test("a correction downwards lands on the amount and is not spending", () => {
  const now = noon(9);
  const txs = [entry("income", 3000, at(DEC, 1)), entry("expense", 200, at(DEC, 9))];
  const before = reading(txs, [], 0, now);
  assert.equal(before.left, 2800);
  const after = reading(correct(txs, [], 0, now, "month", 2650), [], 0, now);
  assert.equal(after.left, 2650);
  assert.equal(after.month.adjustment, -150);
  // Spending statistics and today's spending are untouched.
  assert.equal(after.month.spent, 200);
  assert.equal(after.month.earned, 3000);
  assert.equal(after.today!.spentToday, 200);
  assert.equal(after.month.adjustments.length, 1);
});

test("a correction upwards lands on the amount and is not income earned", () => {
  const now = noon(9);
  const txs = [entry("income", 3000, at(DEC, 1)), entry("expense", 200, at(DEC, 5))];
  const after = reading(correct(txs, [], 0, now, "month", 3000), [], 0, now);
  assert.equal(after.left, 3000);
  assert.equal(after.month.adjustment, 200);
  assert.equal(after.month.earned, 3000);
  assert.equal(after.month.spent, 200);
});

test("correcting again replaces the first, measured from the entries alone", () => {
  const now = noon(9);
  let txs: any[] = [entry("income", 3000, at(DEC, 1)), entry("expense", 200, at(DEC, 5))];
  txs = correct(txs, [], 0, now, "month", 2500);
  txs = correct(txs, [], 0, now, "month", 2700);
  txs = correct(txs, [], 0, now, "month", 2600);
  const after = reading(txs, [], 0, now);
  assert.equal(after.left, 2600);
  assert.equal(after.month.adjustments.length, 1);
  assert.equal(after.month.adjustment, -200);
  // Typing what the entries already add up to leaves no correction at all.
  txs = correct(txs, [], 0, now, "month", 2800);
  assert.equal(reading(txs, [], 0, now).month.adjustments.length, 0);
});

test("resetting takes the correction back out", () => {
  const now = noon(9);
  const start = [entry("income", 3000, at(DEC, 1)), entry("expense", 200, at(DEC, 5))];
  const corrected = correct(start, [], 0, now, "month", 1000);
  const after = reading(reset(corrected, [], 0, now), [], 0, now);
  assert.equal(after.left, 2800);
  assert.equal(after.month.adjustments.length, 0);
  assert.deepEqual(reset(corrected, [], 0, now), start);
});

test("the monthly saving is kept back once, before and after a correction", () => {
  const now = noon(9);
  const txs = [entry("income", 3000, at(DEC, 1)), entry("expense", 200, at(DEC, 5))];
  assert.equal(reading(txs, [], 300, now).left, 2500);
  const corrected = correct(txs, [], 300, now, "month", 2400);
  assert.equal(reading(corrected, [], 300, now).left, 2400);
  // Changing the saving afterwards moves what is left by exactly the change.
  assert.equal(reading(corrected, [], 350, now).left, 2350);
  assert.equal(reading(corrected, [], 0, now).left, 2700);
});

test("with no income entered, a correction upwards still lands on the amount with a saving set", () => {
  const now = noon(9);
  const txs = [entry("expense", 50, at(DEC, 5))];
  const after = reading(correct(txs, [], 300, now, "month", 500), [], 300, now);
  assert.equal(after.left, 500);
  assert.equal(after.month.earned, 0);
});

test("before a payday, the correction is about money in hand and never counts pay to come", () => {
  const now = noon(9);
  const rec = [repeating("income", 1500, at(DEC, 16)), repeating("expense", 400, at(DEC, 12), "Rent")];
  const txs = [entry("income", 1500, at(DEC, 1)), entry("expense", 300, at(DEC, 3))];
  const before = reading(txs, rec, 0, now);
  // 1500 in, 300 spent, 400 due before the 16th. The 1500 to come is not in it.
  assert.equal(before.today!.waiting!.inHand, 800);
  assert.equal(before.left, 2300);

  const corrected = correct(txs, rec, 0, now, "hand", 650);
  const after = reading(corrected, rec, 0, now);
  assert.equal(after.today!.waiting!.inHand, 650);
  // The same real difference moves the month by the same amount.
  assert.equal(after.left, 2150);
  assert.equal(after.month.adjustment, -150);
  assert.equal(after.month.adjustments[0].adjustmentBasis, "hand");

  // Upwards: more in hand, but not more income earned.
  const up = reading(correct(txs, rec, 0, now, "hand", 1000), rec, 0, now);
  assert.equal(up.today!.waiting!.inHand, 1000);
  assert.equal(up.month.earned, 3000);
  assert.equal(up.today!.waiting!.received, 1500);
});

test("short before payday: correcting to a real amount in hand lands on it", () => {
  const now = noon(9);
  const rec = [repeating("income", 1500, at(DEC, 16)), repeating("expense", 400, at(DEC, 12), "Rent")];
  const txs = [entry("income", 1500, at(DEC, 1)), entry("expense", 1300, at(DEC, 3))];
  const before = reading(txs, rec, 0, now);
  assert.equal(before.cash!.untilPayday, -200);
  assert.equal(before.today!.waiting!.inHand, 0);
  const after = reading(correct(txs, rec, 0, now, "hand", 100), rec, 0, now);
  assert.equal(after.today!.waiting!.inHand, 100);
  assert.equal(after.month.adjustment, 300);
});

test("early in the month, before any pay: a correction upwards does not pass for pay arriving", () => {
  const now = noon(5);
  const rec = [repeating("income", 3000, at(DEC, 15))];
  const txs = [entry("expense", 100, at(DEC, 2))];
  const before = reading(txs, rec, 0, now);
  assert.equal(before.cash, null);
  assert.equal(before.left, 2900);
  const corrected = correct(txs, rec, 0, now, "month", 3000);
  const after = reading(corrected, rec, 0, now);
  assert.equal(after.left, 3000);
  // Still the month's plan: the correction is not "income received".
  assert.equal(after.cash, null);
  assert.equal(after.today!.waiting, null);
  // Asking for "in hand" when there is no such figure falls back to the month.
  const fallback = reading(correct(txs, rec, 0, now, "hand", 2500), rec, 0, now);
  assert.equal(fallback.left, 2500);
});

test("late in the month, after the pay has come: it is the month that is corrected", () => {
  const now = noon(20);
  const rec = [repeating("income", 3000, at(DEC, 15))];
  const txs = [entry("expense", 100, at(DEC, 2))];
  const before = reading(txs, rec, 0, now);
  assert.equal(before.cash, null);
  assert.equal(before.left, 2900);
  const after = reading(correct(txs, rec, 0, now, "month", 2000), rec, 0, now);
  assert.equal(after.left, 2000);
  assert.equal(after.today!.waiting, null);
});

test("what is entered after a correction comes off the corrected amount", () => {
  const now = noon(9);
  const rec = [repeating("income", 1500, at(DEC, 16))];
  let txs: any[] = [entry("income", 1500, at(DEC, 1)), entry("expense", 300, at(DEC, 3))];
  txs = correct(txs, rec, 0, now, "hand", 1000);
  txs = [...txs, entry("expense", 40, at(DEC, 9))];
  const after = reading(txs, rec, 0, now);
  assert.equal(after.today!.waiting!.inHand, 960);
  assert.equal(after.left, 2460);
  assert.equal(after.today!.spentToday, 40);
});

test("a new month starts without the old month's correction", () => {
  const december = noon(20);
  const rec = [repeating("income", 3000, at(DEC, 1))];
  let txs: any[] = [entry("expense", 500, at(DEC, 5))];
  txs = correct(txs, rec, 0, december, "month", 2000);
  const january = noon(3, 0, 2027);
  const next = reading(txs, rec, 0, january);
  assert.equal(next.month.adjustments.length, 0);
  assert.equal(next.left, 3000);
  // Correcting January leaves December's correction where it was.
  const both = correct(txs, rec, 0, january, "month", 2900);
  assert.equal(reading(both, rec, 0, january).left, 2900);
  const back = reading(both, rec, 0, december);
  assert.equal(back.left, 2000);
  assert.equal(back.month.adjustments.length, 1);
});

test("entries made by earlier versions of the app are read the same way", () => {
  const now = noon(9);
  const legacy = [
    entry("income", 3000, at(DEC, 1)),
    entry("expense", 150, at(DEC, 8), { isAdjustment: true, description: "Spending not tracked" }),
  ];
  const before = reading(legacy, [], 0, now);
  assert.equal(before.left, 2850);
  assert.equal(before.month.spent, 0);
  assert.equal(before.month.adjustment, -150);
  // A new correction replaces the old-style one.
  const after = reading(correct(legacy, [], 0, now, "month", 2900), [], 0, now);
  assert.equal(after.left, 2900);
  assert.equal(after.month.adjustments.length, 1);
});

test("the lines of each breakdown add up to the figure shown", () => {
  const now = noon(9);
  const rec = [
    repeating("income", 1500, at(DEC, 16)),
    repeating("income", 500, at(DEC, 30), "Side"),
    repeating("expense", 400, at(DEC, 12), "Rent"),
    repeating("expense", 600, at(DEC, 20), "Car"),
  ];
  let txs: any[] = [
    entry("income", 1500, at(DEC, 1)),
    entry("expense", 300, at(DEC, 3)),
    entry("expense", 40, at(DEC, 9)),
  ];
  txs = correct(txs, rec, 100, now, "hand", 700);
  const { month, left, today } = reading(txs, rec, 100, now);
  const w = today!.waiting!;
  assert.equal(toCents(w.received - w.paid - w.dueFirst + w.correction), w.inHand);
  // 1500 in + 1500 arriving − 340 spent − 1000 of bills − 60 correction.
  assert.equal(w.correction, -60);
  assert.equal(
    toCents(w.received + w.arriving - w.paid - w.dueByThen + w.correction),
    1600
  );
  assert.equal(w.afterPay, 1600);
  const bills = 1000;
  assert.equal(
    toCents(month.earned - bills - 100 - (month.spent - bills) + month.adjustment),
    left
  );
});
