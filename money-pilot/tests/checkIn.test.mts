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
  title: "Morning",
  paydayTitle: "Payday",
  headsUpTitle: "Heads-up",
  today: (amount: string) => `Spend ${amount}.`,
  todayCarried: (amount: string, carried: string) => `Spend ${amount}, carried ${carried}.`,
  estimate: (amount: string) => `Estimate ${amount}.`,
  untilPayday: (amount: string, day: string) => `Have ${amount} until ${day}.`,
  nothingToday: "Nothing today.",
  over: (amount: string) => `Over ${amount}.`,
  intoSavings: (amount: string) => `Savings ${amount}.`,
  payday: (name: string, amount: string) => `${name} ${amount} planned.`,
  paydayToday: (amount: string) => `With it ${amount}.`,
  privateToday: "Private today.",
  privateHeadsUp: "Private heads-up.",
  privatePayday: "Private payday.",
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

test("the first morning is the figure itself; later ones are marked as estimates", () => {
  const spent = [...month, ...[1, 2, 3, 4, 5, 6, 7, 8].map((day) => entry("expense", 100, at(2026, 8, day))), entry("expense", 60, at(2026, 8, 9))];
  const now = at(2026, 8, 9, 20);
  const mornings = plan(now, {}, spent);
  // $40 not spent on the 9th is carried into the 10th.
  assert.equal(mornings[0].body, "Spend $140.00, carried $40.00.");
  assert.equal(mornings[0].title, "Morning");
  assert.equal(mornings[1].body, "Estimate $240.00.");
  assert.equal(mornings[2].body, "Estimate $340.00.");
  mornings.forEach((item) => {
    const status = budgetStatusOf(spent, [], 0, at(item.year, item.month - 1, item.day, 8));
    assert.ok(item.body.includes(`$${status.todayAmount.toFixed(2)}`));
  });
});

test("over, into the savings, and nothing left are warnings", () => {
  const over = [...month, entry("expense", 3400, at(2026, 8, 5))];
  const first = plan(at(2026, 8, 9, 20), {}, over)[0];
  assert.equal(first.body, "Over $400.00.");
  assert.equal(first.title, "Heads-up");
  const saving = [...month, entry("expense", 2900, at(2026, 8, 5))];
  assert.equal(plan(at(2026, 8, 9, 20), { goal: 300 }, saving)[0].body, "Savings $200.00.");
});

test("payday: planned pay is never called received", () => {
  const recurring = [
    { id: "pay", isActive: true, type: "income", name: "Paycheck", amount: 1500, category: "Salary", everyDays: 14, startDate: at(2026, 8, 4).getTime() },
  ];
  const now = at(2026, 8, 15, 20);
  // Paydays only: the 18th, then two weeks on. Just the plan, no figure.
  const paydays = plan(now, { daily: false, payday: true, days: 2 }, month, recurring);
  assert.deepEqual(paydays.map((item) => `${item.month}-${item.day}`), ["9-18", "10-2"]);
  assert.ok(paydays.every((item) => item.payday && item.title === "Payday"));
  assert.equal(paydays[0].body, "Paycheck $1500.00 planned.");
  // With the daily one too: one notification that morning, not two, and
  // the day's figure is said to depend on the pay.
  const both = plan(now, { payday: true }, month, recurring);
  assert.equal(both.length, 7);
  assert.equal(both.filter((item) => item.payday).length, 1);
  const payday = both.find((item) => item.payday)!;
  assert.equal(payday.day, 18);
  assert.match(payday.body, /^Paycheck \$1500\.00 planned\. With it \$[\d.]+\.$/);
  // Daily only: the 18th is an ordinary morning.
  assert.ok(plan(now, {}, month, recurring).every((item) => !item.payday));
  // Before that pay, the morning is held to what is in hand until then.
  assert.match(plan(now, {}, month, recurring)[0].body, /^Have \$[\d.]+ until d18\. Spend \$[\d.]+\.$/);
  const status = budgetStatusOf(month, recurring, 0, at(2026, 8, 16, 8));
  assert.ok(status.untilPayday && status.todayAmount <= status.untilPayday.amount);
});

test("hidden amounts: no figure appears anywhere", () => {
  const recurring = [
    { id: "pay", isActive: true, type: "income", name: "Paycheck", amount: 1500, category: "Salary", everyDays: 14, startDate: at(2026, 8, 4).getTime() },
  ];
  const over = [...month, entry("expense", 3400, at(2026, 8, 5))];
  const all = [
    ...plan(at(2026, 8, 15, 20), { payday: true, hideAmounts: true }, month, recurring),
    ...plan(at(2026, 8, 15, 20), { daily: false, payday: true, hideAmounts: true }, month, recurring),
    ...plan(at(2026, 8, 9, 20), { hideAmounts: true }, over),
  ];
  assert.ok(all.length > 10);
  assert.ok(all.every((item) => !/\d/.test(item.body) && !/\d/.test(item.title)));
  assert.ok(all.some((item) => item.body === "Private payday."));
  assert.ok(all.some((item) => item.body === "Private heads-up."));
  assert.ok(all.some((item) => item.body === "Private today."));
});

test("planning twice gives the same mornings: nothing to duplicate", () => {
  const now = at(2026, 8, 9, 20);
  assert.deepEqual(plan(now), plan(now));
  const keys = plan(now).map((item) => `${item.year}-${item.month}-${item.day}`);
  assert.equal(new Set(keys).size, keys.length);
});

test("daylight saving and time zones: always the chosen time on the phone's clock", () => {
  const original = process.env.TZ;
  try {
    for (const zone of ["America/New_York", "Europe/Berlin", "Australia/Sydney", "Asia/Kolkata", "Pacific/Auckland", "UTC"]) {
      process.env.TZ = zone;
      // Across the March and autumn clock changes of 2026 and 2027.
      for (const start of [at(2026, 2, 5, 20), at(2026, 2, 26, 20), at(2026, 9, 1, 20), at(2026, 9, 22, 20), at(2026, 9, 29, 20), at(2027, 3, 1, 20)]) {
        const income = [entry("income", 3000, new Date(start.getFullYear(), start.getMonth(), 1, 7)), entry("income", 3000, new Date(start.getFullYear(), start.getMonth() + 1, 1, 7))];
        const mornings = plan(start, {}, income);
        assert.equal(mornings.length, 7, zone);
        mornings.forEach((item, index) => {
          const when = new Date(item.year, item.month - 1, item.day, item.hour, item.minute);
          // One per calendar day, each at 8:00 by the local clock.
          assert.equal(when.getHours(), 8, zone);
          assert.equal(when.getMinutes(), 0, zone);
          const expected = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1 + index);
          assert.equal(when.toDateString().slice(0, 15), new Date(expected.getFullYear(), expected.getMonth(), expected.getDate(), 8).toDateString().slice(0, 15), zone);
        });
      }
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test("midnight: just before and just after give the right first morning", () => {
  assert.equal(plan(at(2026, 8, 10, 23, 59))[0].day, 11);
  assert.equal(plan(at(2026, 8, 11, 0, 0))[0].day, 11);
  assert.equal(plan(at(2026, 8, 11, 7, 59))[0].day, 11);
  assert.equal(plan(at(2026, 8, 11, 8, 0))[0].day, 12);
  // The last evening of a month: the first morning is the new month's.
  const two = [...month, entry("income", 3100, at(2026, 9, 1, 7))];
  const first = plan(at(2026, 8, 30, 23), {}, two)[0];
  assert.deepEqual([first.month, first.day], [10, 1]);
  assert.equal(first.body, "Spend $100.00.");
});

test("nothing is planned when it is switched off or there is no budget", () => {
  assert.deepEqual(plan(at(2026, 8, 10), { daily: false }), []);
  assert.deepEqual(plan(at(2026, 8, 10), {}, []), []);
  assert.deepEqual(plan(at(2026, 8, 10), { daily: false, payday: true }), []);
});

import { setIncomeConfirmedFrom } from "../src/services/recurring";
test("two paychecks on one day: each said as what it is, neither named for both", () => {
  // Salary on direct deposit and a side gig to tick, both on the 18th.
  setIncomeConfirmedFrom(at(2026, 7, 1).getTime());
  const created = at(2026, 7, 1).getTime();
  const recurring = [
    { id: "salary", isActive: true, type: "income", name: "Salary", amount: 3000, category: "Salary", everyDays: 14, startDate: at(2026, 8, 4).getTime(), createdAt: created, autoPay: true },
    { id: "gig", isActive: true, type: "income", name: "Side gig", amount: 500, category: "Salary", everyDays: 14, startDate: at(2026, 8, 4).getTime(), createdAt: created },
  ];
  const confirmWords = { ...words, paydayConfirm: (name: string, amount: string) => `${name} ${amount} tick it.` };
  const paydays = plan(at(2026, 8, 15, 20), { daily: false, payday: true, days: 1, words: confirmWords }, month, recurring);
  setIncomeConfirmedFrom(null);
  assert.equal(paydays[0].body, "Salary $3000.00 planned. Side gig $500.00 tick it.");
});
