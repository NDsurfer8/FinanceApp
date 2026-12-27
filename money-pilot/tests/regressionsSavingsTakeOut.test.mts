// The user's decisions of 2026-12-26, each a permanent test.
//   1. Money taken out of savings comes into that day's amount in full, the
//      mirror of a move in (README §5.2 rule 7). The user's report: "when I
//      put all daily in savings then took it out it said 3 when it should
//      show the 8.75 it said initially". Moving money in and taking it back
//      out leaves today exactly as it was; so does deleting either.
//   2. The graph never assumes one-off income entered ahead: it counts only
//      once it is received (README §5.5), as Today will have it.
// Amounts in major units, worked by hand in whole cents.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { dayShownOf, graphDays, monthFigures, monthOnDaysFor } from "../src/services/monthSummary.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";

afterEach(() => setIncomeConfirmedFrom(null));

const DEC = 11;
const noon = (day: number, month = DEC) => new Date(2026, month, day, 12).getTime();
const clock = (day: number, hour: number, month = DEC) => new Date(2026, month, day, hour);
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `st${n++}`,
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
/** A move into the jar, or a take-out, made at `hour` on `day` (useSavingsJar: dated when made). */
const jar = (direction: "in" | "out", amount: number, day: number, hour: number) =>
  entry(direction === "in" ? "expense" : "income", amount, clock(day, hour).getTime(), {
    category: "Savings",
    ...(direction === "in" ? { toSavings: true } : { fromSavings: true }),
  });
const todayLeft = (txs: any[], rec: any[], now: Date, goal = 0) => monthFigures(txs, rec, goal, now, 0).today!.left;

// 3,100 on the 1st: 100 a day, nothing spent.
const pay = () => entry("income", 3100, noon(1));

test("T-1 the user's report: moving all of today into savings and taking it back out shows today's amount again", () => {
  // On the 10th nothing has been spent: 1,000 (900 rolled over + 100).
  const base = [pay()];
  assert.equal(todayLeft(base, [], clock(10, 9)), 1000);
  const moved = [...base, jar("in", 1000, 10, 10)];
  assert.equal(todayLeft(moved, [], clock(10, 11)), 0, "all of today moved in");
  const back = [...moved, jar("out", 1000, 10, 12)];
  assert.equal(todayLeft(back, [], clock(10, 13)), 1000, "taken back out: the full 1,000 again (before: 1,000 / 22 days, 45.45)");
  // Unspent, it rolls into tomorrow like any leftover: 1,100, as if nothing had moved.
  assert.equal(todayLeft(back, [], clock(11, 9)), 1100);
  assert.equal(todayLeft(base, [], clock(11, 9)), 1100);
});

test("T-2 a move on an earlier day taken back out today leaves today as if it had never moved", () => {
  const base = [pay()];
  // Without the move: 2,000 on the 20th. With 500 moved on the 5th: 1,500.
  assert.equal(todayLeft(base, [], clock(20, 15)), 2000);
  const moved = [...base, jar("in", 500, 5, 13)];
  assert.equal(todayLeft(moved, [], clock(20, 15)), 1500);
  // 500 taken back on the 20th: 2,000; part of it, 200: 1,700.
  assert.equal(todayLeft([...moved, jar("out", 500, 20, 13)], [], clock(20, 15)), 2000);
  assert.equal(todayLeft([...moved, jar("out", 200, 20, 13)], [], clock(20, 15)), 1700);
});

test("T-3 deleting a move or a take-out puts today back exactly", () => {
  const base = [pay()];
  const move = jar("in", 500, 5, 13);
  const take = jar("out", 200, 20, 13);
  const both = [...base, move, take];
  assert.equal(todayLeft(both, [], clock(20, 15)), 1700);
  // The take-out deleted: 1,500 (the move alone).
  assert.equal(todayLeft(both.filter((tx) => tx !== take), [], clock(20, 15)), 1500);
  // (The move deleted while its take-out stands leaves the jar below zero:
  // that money does not exist, A does not rise. Known edge, listed in
  // calculator-gaps.md "Open after it11"; only the bound is pinned here.)
  const f = monthFigures(both.filter((tx) => tx !== move), [], 0, clock(20, 15), 0);
  assert.ok(f.today!.left <= Math.min(f.left, f.available) + 0.005);
  // Both deleted: 2,000.
  assert.equal(todayLeft(base, [], clock(20, 15)), 2000);
});

test("T-4 a take-out after an overspend first makes up the day that ran behind", () => {
  // The 10th: 1,000 to spend; 1,200 spent, so 200 behind, shared over the
  // 22 days left from the 11th: 2,100 − 1,200 = 900 left on the 11th, 900 ÷ 21 days ...
  const base = [pay(), entry("expense", 1200, noon(10))];
  const before = todayLeft(base, [], clock(11, 9));
  const after = todayLeft([...base, jar("in", 300, 3, 9), jar("out", 300, 11, 10)], [], clock(11, 11));
  // The 300 moved on the 3rd took 300 off the days from the 3rd; taken back
  // on the 11th it is in that day whole, on top of what the 11th had.
  assert.ok(after > before, `taking money out raises today (${before} -> ${after})`);
  // Never more than the month or the money in hand (README §5.4).
  const f = monthFigures([...base, jar("in", 300, 3, 9), jar("out", 300, 11, 10)], [], 0, clock(11, 11), 0);
  assert.ok(f.today!.left <= Math.min(f.left, f.available) + 0.005);
});

test("T-5 with pay and bills: in and back out is exact, and today never passes min(L, A)", () => {
  setIncomeConfirmedFrom(noon(20, 10));
  const rec = [
    { id: "pay", type: "income", amount: 1000, name: "pay", category: "Salary", frequency: "biweekly", everyDays: 14, startDate: noon(1), createdAt: noon(1, 10), isActive: true, userId: "u" },
    { id: "rent", type: "expense", amount: 900, name: "rent", category: "Bills", frequency: "monthly", startDate: noon(20, 10), createdAt: noon(1, 10), isActive: true, userId: "u" },
    { id: "phone", type: "expense", amount: 60, name: "phone", category: "Bills", frequency: "monthly", startDate: noon(30, 10), createdAt: noon(1, 10), isActive: true, userId: "u" },
  ];
  const tick = (id: string, amount: number, day: number, type: string) =>
    entry(type, amount, noon(day), { recurringTransactionId: id, scheduledFor: noon(day), paidByCheck: true, occurrenceKey: `2026-12-${String(day).padStart(2, "0")}` });
  const base = [tick("pay", 1000, 1, "income"), tick("pay", 1000, 15, "income"), tick("rent", 900, 20, "expense"), entry("expense", 700, noon(5)), entry("expense", 150, noon(22))];
  const now = clock(27, 13);
  const plain = monthFigures(base, rec, 100, now, 0).today!.left;
  assert.ok(plain > 0);
  const all = jar("in", plain, 27, 10);
  assert.equal(todayLeft([...base, all], rec, now, 100), 0);
  assert.equal(todayLeft([...base, all, jar("out", plain, 27, 11)], rec, now, 100), plain);
  // Yesterday's move taken back today: as if it never moved.
  assert.equal(todayLeft([...base, jar("in", 20, 26, 10), jar("out", 20, 27, 11)], rec, now, 100), plain);
  for (const txs of [[...base, jar("out", 20, 27, 11)], [...base, jar("in", 60, 23, 10), jar("out", 60, 27, 11)]]) {
    const f = monthFigures(txs, rec, 100, now, 0);
    assert.ok(f.today!.left <= Math.min(f.left, f.available) + 0.005, `today ${f.today!.left} <= min(L ${f.left}, A ${f.available})`);
  }
});

/** The chart as Today draws it (TodayScreen.pathWith). */
const graph = (txs: any[], rec: any[], now: Date) => {
  const f = monthFigures(txs, rec, 0, now, 0);
  return graphDays(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, f.carry, 31, undefined, f.later, f.card, monthOnDaysFor(txs, rec, 0, now, 0));
};
/** Today's number on a day, as the chart shows a day. */
const shownOn = (txs: any[], rec: any[], now: Date) => {
  const f = monthFigures(txs, rec, 0, now, 0);
  const t = f.today;
  if (t?.held && t.held.inHand <= 0) return t.held.short > 0 ? -t.held.short : 0;
  return dayShownOf(t, f.left, f.saving).amount;
};

test("G-1 the graph leaves one-off income entered ahead out until it is received", () => {
  // 3,100 on the 1st, 2,000 spent on the 2nd; 500 of one-off income entered
  // on the 10th for the 20th, not confirmed. Read on the 15th. (A budget
  // made after income confirming came in: D1.)
  setIncomeConfirmedFrom(noon(1, 10));
  const gift = entry("income", 500, noon(20), { createdAt: noon(10), category: "Other Income" });
  const txs = [pay(), entry("expense", 2000, noon(2)), gift];
  const now = clock(15, 9);
  const days = graph(txs, [], now);
  const confirmed = txs.map((tx) => (tx === gift ? { ...tx, paidByCheck: true } : tx));
  let differs = false;
  for (const d of days.filter((x: any) => new Date(x.date).getDate() >= 20)) {
    const day = new Date(d.date).getDate();
    // Each coming day is what Today will show on it if nobody confirms the 500.
    assert.equal(d.amount, shownOn(txs, [], clock(day, 0)), `Dec ${day}`);
    if (shownOn(confirmed, [], clock(day, 0)) !== d.amount) differs = true;
  }
  assert.ok(differs, "the 500, had it been received, would have shown: the graph does not assume it");
});
