// The morning check-in and payday notifications. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { planCheckIns } from "../src/services/checkIn";
import { budgetStatusOf } from "../src/services/budgetStatus";

const at = (year: number, month: number, day: number, hour = 12, minute = 0) =>
  new Date(year, month, day, hour, minute);
const words = {
  money: (amount: number) => `$${amount.toFixed(2)}`,
  day: (timestamp: number) => `d${new Date(timestamp).getDate()}`,
  title: "Today",
  paydayTitle: "Payday",
  today: (amount: string) => `Spend ${amount}.`,
  carried: (amount: string) => `Carried ${amount}.`,
  untilPayday: (amount: string, day: string) => `Have ${amount} until ${day}.`,
  over: (amount: string) => `Over ${amount}.`,
  intoSavings: (amount: string) => `Savings ${amount}.`,
  paydayCounted: (name: string, amount: string) => `${name} ${amount}.`,
};
let nextId = 1;
const entry = (type: string, amount: number, date: Date, extra: any = {}) => ({
  id: `c${nextId++}`,
  type,
  amount,
  date: date.getTime(),
  createdAt: date.getTime(),
  description: type,
  category: "Food",
  ...extra,
});
// September 2026 has 30 days: $3,000 in on the 1st is $100 a day.
const month = [entry("income", 3000, at(2026, 8, 1, 7))];
const plan = (now: Date, extra: any = {}, transactions = month, recurring: any[] = []) =>
  planCheckIns({
    transactions,
    recurringTransactions: recurring,
    goal: 0,
    now,
    hour: 8,
    minute: 0,
    daily: true,
    payday: false,
    words,
    ...extra,
  });

test("a week of mornings at the chosen time, on the phone's own clock", () => {
  const before = plan(at(2026, 8, 10, 6, 30));
  assert.equal(before.length, 7);
  // Before 8:00 the first one is today's; after it, tomorrow's.
  assert.deepEqual(
    [before[0].year, before[0].month, before[0].day, before[0].hour, before[0].minute],
    [2026, 9, 10, 8, 0]
  );
  const after = plan(at(2026, 8, 10, 8, 0));
  assert.equal(after[0].day, 11);
  assert.deepEqual(after.map((item) => item.day), [11, 12, 13, 14, 15, 16, 17]);
  // Another time of day.
  assert.deepEqual(
    plan(at(2026, 8, 10, 21), { hour: 21, minute: 30 }).map((item) => [item.day, item.hour, item.minute])[0],
    [10, 21, 30]
  );
  // Across the end of the month and of the year.
  assert.deepEqual(
    plan(at(2026, 11, 29, 9), {}, [entry("income", 3100, at(2026, 11, 1, 7)), entry("income", 3100, at(2027, 0, 1, 7))]).map(
      (item) => `${item.year}-${item.month}-${item.day}`
    ),
    ["2026-12-30", "2026-12-31", "2027-1-1", "2027-1-2", "2027-1-3", "2027-1-4", "2027-1-5"]
  );
});

test("each morning says that morning's figure, the same as the Budget card would", () => {
  const spent = [...month, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((day) => entry("expense", 100, at(2026, 8, day)))];
  const now = at(2026, 8, 9, 20);
  const mornings = plan(now, {}, spent);
  // Nothing carried over on the 10th; each quiet day after adds $100.
  assert.equal(mornings[0].body, "Spend $100.00.");
  assert.equal(mornings[1].body, "Spend $200.00. Carried $100.00.");
  assert.equal(mornings[2].body, "Spend $300.00. Carried $200.00.");
  mornings.forEach((item) => {
    const status = budgetStatusOf(spent, [], 0, at(item.year, item.month - 1, item.day, 8));
    assert.ok(item.body.includes(`$${status.todayAmount.toFixed(2)}`));
    assert.equal(item.title, "Today");
  });
});

test("over, and into the savings, are said as they are", () => {
  const over = [...month, entry("expense", 3400, at(2026, 8, 5))];
  assert.equal(plan(at(2026, 8, 9, 20), {}, over)[0].body, "Over $400.00.");
  const saving = [...month, entry("expense", 2900, at(2026, 8, 5))];
  assert.equal(
    planCheckIns({ transactions: saving, recurringTransactions: [], goal: 300, now: at(2026, 8, 9, 20), hour: 8, minute: 0, daily: true, payday: false, words })[0].body,
    "Savings $200.00."
  );
});

test("payday: said on the morning the pay is counted", () => {
  const recurring = [
    { id: "pay", isActive: true, type: "income", name: "Paycheck", amount: 1500, category: "Salary", everyDays: 14, startDate: at(2026, 8, 4).getTime() },
  ];
  const now = at(2026, 8, 15, 20);
  // Paydays only: the 18th, then two weeks on, and so on.
  const paydays = plan(now, { daily: false, payday: true, days: 2 }, month, recurring);
  assert.deepEqual(paydays.map((item) => `${item.month}-${item.day}`), ["9-18", "10-2"]);
  assert.ok(paydays.every((item) => item.payday && item.title === "Payday"));
  assert.ok(paydays[0].body.startsWith("Paycheck $1500.00. "));
  // With the daily one too: one notification that morning, not two.
  const both = plan(now, { payday: true }, month, recurring);
  assert.equal(both.length, 7);
  assert.equal(both.filter((item) => item.payday).length, 1);
  assert.equal(both.find((item) => item.payday)!.day, 18);
  // Daily only: the 18th is an ordinary morning.
  assert.ok(plan(now, {}, month, recurring).every((item) => !item.payday));
  // While pay is still to come, the morning says what is in hand until then.
  assert.match(plan(now, {}, month, recurring)[0].body, /^Have \$[\d.]+ until d18\. Spend \$[\d.]+\.$/);
});

test("nothing is planned when it is switched off or there is no budget", () => {
  assert.deepEqual(plan(at(2026, 8, 10), { daily: false }), []);
  assert.deepEqual(plan(at(2026, 8, 10), {}, []), []);
  assert.deepEqual(plan(at(2026, 8, 10), { daily: false, payday: true }), []);
});
