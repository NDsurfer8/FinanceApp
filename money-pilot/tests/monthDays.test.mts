import { test } from "node:test";
import assert from "node:assert/strict";
import { monthDays, recentDays, streakOf, yesterdayOf } from "../src/services/monthDays.ts";
import { monthFigures } from "../src/services/monthSummary.ts";

const noon = (day: number, month = 11, year = 2026) => new Date(year, month, day, 12).getTime();
const clock = (day: number, hour = 20, month = 11) => new Date(2026, month, day, hour);
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `e${n++}`,
  type,
  amount,
  date,
  createdAt: date - 3600000,
  description: "x",
  category: "Food",
  userId: "u",
  ...extra,
});
const repeating = (type: string, amount: number, start: number, extra: any = {}) => ({
  id: `r${n++}`,
  type,
  amount,
  name: type === "income" ? "Salary" : "Rent",
  category: "Other",
  frequency: "monthly",
  startDate: start,
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
  ...extra,
});

const source = (transactions: any[], recurringTransactions: any[] = [], now = clock(10)) => ({
  transactions,
  recurringTransactions,
  plan: null,
  carryStart: null,
  now,
});

test("every day of the month, with past, today and days ahead", () => {
  const days = monthDays(source([entry("income", 3100, noon(1))]), 2026, 11);
  assert.equal(days.length, 31);
  assert.equal(days[0].day, 1);
  assert.equal(days[8].when, "past");
  assert.equal(days[9].when, "today");
  assert.equal(days[10].when, "future");
  assert.equal(days[10].allowance, null);
  // February has its own length.
  assert.equal(monthDays(source([]), 2027, 1).length, 28);
});

test("each day shows what was spent against what there was for it", () => {
  const txs = [entry("income", 3100, noon(1)), entry("expense", 40, noon(3)), entry("expense", 600, noon(5))];
  const days = monthDays(source(txs), 2026, 11);
  assert.equal(days[2].spent, 40);
  assert.equal(days[2].logged, true);
  assert.equal(days[3].logged, false);
  // 3,100 over 31 days is 100 a day. What was not spent rolls on (the 5th
  // had 460), and 600 that day went over.
  assert.equal(days[0].allowance, 100);
  assert.equal(days[4].allowance, 460);
  assert.ok(days[4].spent > (days[4].allowance ?? 0));
  // The day's entries are listed on it.
  assert.equal(days[4].entries.length, 1);
});

test("today on the calendar matches today's amount on the card", () => {
  const txs = [entry("income", 3100, noon(1)), entry("expense", 40, noon(3)), entry("expense", 12, noon(10))];
  const today = monthDays(source(txs), 2026, 11)[9];
  const card = monthFigures(txs, [], 0, clock(10)).today!;
  assert.equal(today.allowance, card.perDay);
  assert.equal(today.spent, card.spentToday);
});

test("the week strip and the calendar read days the same way", () => {
  const txs = [entry("income", 3100, noon(1)), entry("expense", 40, noon(3)), entry("expense", 70, noon(8))];
  const week = recentDays(source(txs));
  const month = monthDays(source(txs), 2026, 11);
  assert.equal(week.length, 7);
  week.forEach((day) => {
    const same = month.find((item) => item.date === day.date)!;
    assert.equal(same.allowance, day.allowance);
    assert.equal(same.spent, day.spent);
  });
  // Across the start of a month too.
  const early = recentDays(source(txs, [], clock(2)));
  assert.equal(new Date(early[0].date).getMonth(), 10);
});

test("bills and paydays sit on their days, paid or still due", () => {
  const rent = repeating("expense", 1200, noon(20, 10));
  const salary = repeating("income", 3000, noon(15, 10));
  const days = monthDays(source([entry("income", 500, noon(1))], [rent, salary]), 2026, 11);
  assert.equal(days[19].bills.length, 1);
  assert.equal(days[19].bills[0].paid, false);
  assert.equal(days[14].income.length, 1);
  assert.equal(days[14].income[0].expected, true);
  // Repeating items are not counted again as the day's own entries.
  assert.equal(days[19].entries.length, 0);
});

test("a refund the same day takes that day's spending back", () => {
  const txs = [
    entry("income", 3100, noon(1)),
    entry("expense", 50, noon(4)),
    entry("income", 50, noon(4), { refund: true, category: "Refund" }),
  ];
  const day = monthDays(source(txs), 2026, 11)[3];
  assert.equal(day.spent, 0);
  // Both are listed on the day.
  assert.equal(day.entries.length, 2);
});

test("each day shows what came in from earlier days and what it passes on", () => {
  const txs = [entry("income", 3100, noon(1)), entry("expense", 40, noon(3)), entry("expense", 600, noon(5))];
  const days = monthDays(source(txs), 2026, 11);
  // Nothing spent on the 1st: all 100 rolls to the 2nd.
  assert.equal(days[0].leftover, 100);
  assert.equal(days[1].rolledOver, 100);
  // The 3rd had 300 and spent 40: 260 rolls on.
  assert.equal(days[2].allowance, 300);
  assert.equal(days[2].leftover, 260);
  assert.equal(days[3].rolledOver, 260);
  // The 5th had 460 and spent 600: 140 over, taken from the days ahead,
  // so nothing rolls into the 6th.
  assert.equal(days[4].leftover, -140);
  assert.equal(days[5].rolledOver, 0);
  assert.ok((days[5].allowance ?? 0) < 100);
  // Days to come have nothing to pass on yet.
  assert.equal(days[20].leftover, null);
});

test("bills on autopay show as paid once their day has come", () => {
  const gym = repeating("expense", 40, noon(5, 10), { autoPay: true, name: "Gym" });
  const days = monthDays(source([entry("income", 3100, noon(1))], [gym]), 2026, 11);
  assert.equal(days[4].bills.length, 1);
  assert.equal(days[4].bills[0].paid, true);
});

test("the streak counts days in a row kept within their amount, up to yesterday", () => {
  // 3,100 for December: 100 a day. Day 4 went over; days 5 to 9 did not.
  const txs = [
    entry("income", 3100, noon(1)),
    entry("expense", 50, noon(2)),
    entry("expense", 900, noon(4)),
    entry("expense", 30, noon(6)),
  ];
  assert.equal(streakOf(source(txs)), 5);
  // Today's spending does not break it: today is still being played.
  assert.equal(streakOf(source([...txs, entry("expense", 2000, noon(10))])), 5);
});

test("a new budget's streak starts at nought, not with the month's earlier days", () => {
  // Set up on the 9th with pay from the 1st: only the 9th counts.
  const pay = { ...entry("income", 3100, noon(1)), createdAt: noon(9) };
  assert.equal(streakOf(source([pay])), 1);
  assert.equal(streakOf(source([])), 0);
});

test("yesterday: kept within its amount by how much, or over by how much", () => {
  const under = yesterdayOf(source([entry("income", 3100, noon(1)), entry("expense", 30, noon(9))]));
  assert.ok(under?.won);
  // The 9th had 900 (100 a day, with the 8 days before it rolled in).
  assert.equal(under?.by, 870);
  const over = yesterdayOf(source([entry("income", 3100, noon(1)), entry("expense", 1000, noon(9))]));
  assert.equal(over?.won, false);
  assert.equal(over?.by, 100);
  // Nothing set up yet: nothing to say.
  assert.equal(yesterdayOf(source([])), null);
});
