// The spending graph and every per-day surface show what Today shows or will
// show on that day (README §4.2, §5.5; MR-21, MR-60). Amounts in dollars;
// every sum is exact in cents.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  daysAhead,
  dayShownOf,
  graphDays,
  monthFigures,
  readingOn,
} from "../src/services/monthSummary.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";

afterEach(() => setIncomeConfirmedFrom(null));

const noon = (day: number, month = 11) => new Date(2026, month, day, 12).getTime();
const at = (day: number, hour: number) => new Date(2026, 11, day, hour);
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `g${n++}`,
  type,
  amount,
  date,
  createdAt: date,
  description: "x",
  category: type === "income" ? "Salary" : "Food",
  userId: "u",
  isManual: true,
  ...extra,
});
const repeating = (type: string, amount: number, start: number) => ({
  id: `gr${n++}`,
  type,
  amount,
  name: type === "income" ? "Pay" : "Bill",
  category: type === "income" ? "Salary" : "Bills",
  frequency: "monthly",
  startDate: start,
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
});
const graphOf = (txs: any[], rec: any[], now: Date, tried?: { ahead: number; amount: number }) => {
  const f = monthFigures(txs, rec, 0, now, 0);
  return graphDays(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, f.carry, 31, tried, f.later, f.card);
};
const pick = (days: any[]) => days.map((d) => ({ amount: d.amount, short: d.short, over: !!d.over }));

test("spending already entered for a coming day is taken off that day, as Today will show it then", () => {
  // 3,100 for December; on the 10th a 300 repair is entered for the 20th.
  const now = at(10, 9);
  const repair = entry("expense", 300, noon(20), { createdAt: now.getTime() });
  const txs = [entry("income", 3100, noon(1)), repair];
  const days = graphOf(txs, [], now);
  const dec20 = days.find((d) => new Date(d.date).getDate() === 20)!;
  // Today on the 20th, nothing else spent: what is left of the day.
  const then = monthFigures(txs, [], 0, at(20, 9), 0);
  assert.equal(dec20.amount, then.today!.left);
  assert.equal(dec20.spent, 300);
  assert.equal(dec20.share + dec20.fromEarlier - 300, dec20.amount);
});

test("a tried spend on a coming day changes that day and the days after it only: today and the days before it keep their figures (D24)", () => {
  // 3,100 for December (100 a day), kept to it to the 9th; trying 50 on the 12th.
  // README §5.5 and D24 (the user's report: pulling a day down must never
  // pull down the day before it): the drag is a purchase made on the 12th.
  const txs = [entry("income", 3100, noon(1)), ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => entry("expense", 100, noon(d)))];
  const now = at(10, 9);
  const plain = graphOf(txs, [], now);
  const tried = graphOf(txs, [], now, { ahead: 2, amount: 50 });
  // Today and tomorrow: exactly as before the drag (100, 200).
  assert.deepEqual(pick(tried.slice(0, 2)), pick(plain.slice(0, 2)));
  assert.equal(tried[0].amount, 100);
  assert.equal(tried[0].isToday, true);
  assert.equal(tried[1].amount, 200);
  // The 12th: 300 − 50 = 250; the later days carry 50 less (E80).
  assert.equal(tried[2].amount, 250);
  assert.equal(tried[2].spent, 50);
  assert.equal(tried[3].amount, 350);
  assert.equal(tried.at(-1)!.amount, 2150);
});

test("a try that puts the month over shows every day below zero by the month's shortfall, not 0", () => {
  const txs = [entry("income", 3100, noon(1)), ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => entry("expense", 100, noon(d)))];
  const now = at(10, 9);
  // L = 3,100 − 900 = 2,200; trying 2,500 today: over by 300.
  const tried = graphOf(txs, [], now, { ahead: 0, amount: 2500 });
  assert.ok(tried.every((d) => d.amount === -300 && d.over && !d.short), JSON.stringify(tried.slice(0, 3)));
  const entered = graphOf([...txs, entry("expense", 2500, noon(10), { createdAt: now.getTime() })], [], now);
  assert.deepEqual(pick(tried), pick(entered));
  // The same state Today reads: no daily number, over by 300.
  const f = monthFigures([...txs, entry("expense", 2500, noon(10), { createdAt: now.getTime() })], [], 0, now, 0);
  assert.equal(f.today, null);
  assert.deepEqual(dayShownOf(f.today, f.left, f.saving), { amount: -300, short: false, over: true, share: 0, fromEarlier: 0, spent: 0 });
});

test("a short day reads 'short X until P' on the graph, the day reading and in dayShownOf, the same as Today", () => {
  // E46/E47: 600 in hand on Dec 10, 700 spent today; pay 2,000 on the 15th.
  setIncomeConfirmedFrom(noon(1, 9));
  const payA = repeating("income", 2000, noon(1, 10));
  const payB = repeating("income", 2000, noon(15, 10));
  const rent = repeating("expense", 1000, noon(1, 10));
  const tick = (item: any, day: number) =>
    entry(item.type, item.amount, noon(day), { recurringTransactionId: item.id, scheduledFor: noon(day), paidByCheck: true });
  const txs = [tick(payA, 1), tick(rent, 1), entry("expense", 400, noon(3)), entry("expense", 700, at(10, 14).getTime())];
  const rec = [payA, payB, rent];
  const now = at(10, 15);
  const f = monthFigures(txs, rec, 0, now, 0);
  assert.equal(f.today!.waiting!.short, 100);
  const shown = dayShownOf(f.today, f.left, f.saving);
  assert.equal(shown.amount, -100);
  assert.equal(shown.short, true);
  assert.equal(new Date(shown.until!).getDate(), 15);
  // The graph's today, and the calendar's reading of the day.
  const g = graphOf(txs, rec, now);
  assert.equal(g[0].amount, -100);
  assert.equal(g[0].short, true);
  const day = readingOn(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, f.carry, f.later, f.card);
  assert.equal(day.short, 100);
  assert.equal(new Date(day.until!).getDate(), 15);
  // A day that is not short has no "until".
  const before = readingOn(f.month.income, f.month.expenses, f.left, new Date(2026, 11, 5), f.month.usedBefore, f.saving, f.carry, f.later, f.card);
  assert.equal(before.short, 0);
  assert.equal(before.until, null);
});

test("the card can be given per day: each coming day reads what is owed on it", () => {
  const txs = [entry("income", 3100, noon(1))];
  const now = at(10, 9);
  const f = monthFigures(txs, [], 0, now, 0);
  const args = [f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, f.carry, 31, undefined, f.later] as const;
  const seen: number[] = [];
  const perDay = daysAhead(...args, (day: Date) => {
    seen.push(day.getDate());
    return 200;
  });
  assert.deepEqual(pick(perDay), pick(daysAhead(...args, 200)));
  assert.deepEqual(seen, Array.from({ length: 21 }, (_, i) => 11 + i));
});
