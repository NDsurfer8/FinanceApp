// The spending graph's tried spend (README §5.5, D24, E47, E80) and the
// round-3 graph verification (D4, 2026-12-22): the user's requirements,
// each a permanent test.
//   - today and earlier days never move when a coming day is dragged;
//   - the preview equals recording the identical purchase under identical
//     conditions (with pay, with no repeating pay and bill deadlines, an
//     overspend, a refund dated ahead; JPY, USD, KWD);
//   - bill deadline protection: a drag never releases money a bill needs;
//   - conservation: the month loses exactly what was spent, no more;
//   - currency rounding: no minor-unit drift across the month;
//   - a tried spend never changes saved data.
// Amounts in major units; every sum is exact in the currency's minor unit.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { dayShownOf, graphDays, monthFigures, monthOnDaysFor } from "../src/services/monthSummary.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setActiveCurrency } from "../src/utils/money.ts";

afterEach(() => {
  setIncomeConfirmedFrom(null);
  setActiveCurrency("USD", "en-US");
});

const noon = (day: number, month = 11) => new Date(2026, month, day, 12).getTime();
const at = (day: number, hour = 9, month = 11) => new Date(2026, month, day, hour);
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `rg${n++}`,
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
const bill = (amount: number, day: number) => ({
  id: `rgb${n++}`,
  type: "expense",
  amount,
  name: "Rent",
  category: "Bills",
  frequency: "monthly",
  startDate: noon(day, 10),
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
});

/** The chart as Today draws it (TodayScreen.pathWith): with the month as Today will read it on each later day. */
const graph = (txs: any[], rec: any[], now: Date, tried?: { ahead: number; amount: number }) => {
  const f = monthFigures(txs, rec, 0, now, 0);
  return graphDays(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, f.carry, 31, tried, f.later, f.card, monthOnDaysFor(txs, rec, 0, now, 0));
};
/** Today's number on a day (TodayScreen: short until payday, or what is left of the day), as the chart shows a day. */
const todayOn = (txs: any[], rec: any[], now: Date) => {
  const f = monthFigures(txs, rec, 0, now, 0);
  const t = f.today;
  if (t?.held && t.held.inHand <= 0) return { amount: t.held.short > 0 ? -t.held.short : 0, short: true };
  const shown = dayShownOf(t, f.left, f.saving);
  return { amount: shown.amount, short: shown.short };
};
/** The purchase recorded on its own day (made at the start of it, README §5.5 D24): what the drag tries. */
const recordedOn = (txs: any[], day: number, amount: number) => [
  ...txs,
  entry("expense", amount, noon(day), { createdAt: at(day, 0).getTime(), id: "tried" }),
];
const dayOf = (d: any) => new Date(d.date).getDate();

/** Checks every day from the dragged one on: the preview equals Today on that day with the purchase recorded. */
const previewIsRecorded = (txs: any[], rec: any[], now: Date, ahead: number, amount: number) => {
  const t = graph(txs, rec, now, { ahead, amount });
  const dragged = now.getDate() + ahead;
  const withIt = recordedOn(txs, dragged, amount);
  for (const g of t.filter((d) => dayOf(d) >= dragged)) {
    const then = todayOn(withIt, rec, at(dayOf(g), 0, now.getMonth()));
    assert.deepEqual({ day: dayOf(g), amount: g.amount, short: g.short }, { day: dayOf(g), ...then }, `day ${dayOf(g)}`);
  }
  return t;
};

test("D24: today and every day before the dragged one never move during a simulated future spend", () => {
  const now = at(10);
  const txs = [entry("income", 3100, noon(1)), ...Array.from({ length: 9 }, (_, i) => entry("expense", 100, noon(i + 1)))];
  const before = graph(txs, [], now);
  for (const ahead of [1, 2, 5, 12]) {
    for (const amount of [50, 500, 5000]) {
      const after = graph(txs, [], now, { ahead, amount });
      for (let d = 0; d < ahead; d++) assert.deepEqual(after[d].amount, before[d].amount, `drag ${amount} on +${ahead}: day +${d}`);
    }
  }
});

test("preview = recorded purchase, with pay received: the dragged and every later day", () => {
  const now = at(10);
  const txs = [entry("income", 3100, noon(1)), ...Array.from({ length: 9 }, (_, i) => entry("expense", 100, noon(i + 1)))];
  for (const [ahead, amount] of [[2, 50], [2, 150], [6, 2500]] as const) previewIsRecorded(txs, [], now, ahead, amount);
});

test("preview = recorded purchase with no repeating pay and bill deadlines (P-5 daily spread, #1065 class)", () => {
  // One-off income only; rent on the 30th and the 5th of next month: the
  // month's spread with each bill in the planning period as a deadline.
  const now = at(18);
  const txs = [entry("income", 2400, noon(2)), entry("expense", 300, noon(10))];
  const rec = [bill(900, 30), bill(400, 5)];
  for (const [ahead, amount] of [[2, 20], [3, 60], [5, 900]] as const) previewIsRecorded(txs, rec, now, ahead, amount);
});

test("preview = recorded purchase past the day's amount with no repeating pay: the day shows Today's shortfall, not the purchase (#1903, round 3 D4 fix)", () => {
  // 1,200 in hand, no repeating pay; rent 500 on the 30th and 400 on Jan 5
  // (inside the planning period, today + 1 month). On the 27th a drag of
  // 700 onto the 29th: A = 1,200 − 500 − 400 − 700 = −400, short until the
  // period's end, while December itself is not over (L = 0).
  const now = at(27);
  const txs = [entry("income", 1200, noon(2))];
  const rec = [
    { ...bill(500, 30), startDate: noon(30, 11) },
    { ...bill(400, 5), startDate: new Date(2027, 0, 5, 12).getTime() },
  ];
  const t = previewIsRecorded(txs, rec, now, 2, 700);
  const d29 = t.find((d) => dayOf(d) === 29)!;
  // Before the fix the day showed −700 (the purchase), not short.
  assert.deepEqual({ amount: d29.amount, short: d29.short }, { amount: -400, short: true });
});

test("preview = recorded purchase after a refund dated ahead: the refund counts on the chart from its own day (#731, round 3 D4 fix)", () => {
  const now = at(10);
  const refund = entry("income", 252.97, noon(14), { createdAt: now.getTime(), refund: true, category: "Refund", description: "Refund" });
  const txs = [entry("income", 1000, noon(1)), entry("expense", 600, noon(5)), refund];
  const g = graph(txs, [], now);
  // The forecast for the 14th on is what Today shows then, refund in.
  for (const day of [13, 14, 20, 31]) assert.deepEqual(
    { day, amount: g.find((d) => dayOf(d) === day)!.amount },
    { day, amount: todayOn(txs, [], at(day, 0)).amount },
    `forecast day ${day}`
  );
  previewIsRecorded(txs, [], now, 6, 40);
});

test("preview = recorded purchase in JPY (0 decimals) and KWD (3 decimals)", () => {
  setActiveCurrency("JPY", "en-US");
  previewIsRecorded([entry("income", 310000, noon(1)), entry("expense", 1234, noon(3))], [bill(80000, 25)], at(12), 4, 7777);
  setActiveCurrency("KWD", "en-US");
  previewIsRecorded([entry("income", 1234.567, noon(1)), entry("expense", 12.345, noon(3))], [bill(300.125, 25)], at(12), 4, 9.999);
});

test("bill deadline protection: a drag never releases money a coming bill needs", () => {
  // 1,000 in hand, rent 600 on the 20th, no pay to come: whatever is dragged
  // on the 12th, no day before the rent shows more than 1,000 − 600 − x.
  const now = at(10);
  const txs = [entry("income", 1000, noon(1))];
  const rec = [bill(600, 20)];
  for (const amount of [10, 150, 400, 650]) {
    const t = graph(txs, rec, now, { ahead: 2, amount });
    for (const g of t.filter((d) => dayOf(d) >= 12 && dayOf(d) < 20 && !d.short)) assert.ok(g.amount <= Math.max(1000 - 600 - amount, 0) + 1e-9, `x ${amount}: day ${dayOf(g)} shows ${g.amount}`);
  }
});

test("conservation: everything unspent rolls to the month's last day, and a drag takes exactly what it spends", () => {
  const now = at(10);
  const txs = [entry("income", 3100, noon(1)), ...Array.from({ length: 9 }, (_, i) => entry("expense", 100, noon(i + 1)))];
  const f = monthFigures(txs, [], 0, now, 0);
  const before = graph(txs, [], now);
  const last = before[before.length - 1];
  // L for December: 3,100 − 900 spent = 2,200, all of it on the 31st if
  // nothing more is spent.
  assert.equal(last.amount, f.left);
  for (const [ahead, amount] of [[1, 75.5], [5, 1000], [20, 2200]] as const) {
    const after = graph(txs, [], now, { ahead, amount });
    assert.equal(Math.round((last.amount - after[after.length - 1].amount) * 100), Math.round(amount * 100), `drag ${amount} on +${ahead}`);
  }
});

test("currency rounding: no minor-unit drift across the month (JPY, USD, KWD)", () => {
  for (const [code, digits, income] of [["JPY", 0, 100000], ["USD", 2, 1000], ["KWD", 3, 1000]] as const) {
    setActiveCurrency(code, "en-US");
    const now = at(1, 8);
    const txs = [entry("income", income, noon(1))];
    const g = graph(txs, [], now);
    const unit = 10 ** digits;
    for (const d of g) assert.ok(Math.abs(d.amount * unit - Math.round(d.amount * unit)) < 1e-6, `${code} day ${dayOf(d)}: ${d.amount}`);
    // Nothing spent: the last day holds the whole month exactly.
    assert.equal(Math.round(g[g.length - 1].amount * unit), Math.round(income * unit), code);
  }
});

test("a simulated spend never changes saved data", () => {
  const now = at(10);
  const txs = [entry("income", 3100, noon(1)), entry("expense", 100, noon(3)), entry("income", 50, noon(15), { createdAt: now.getTime(), refund: true })];
  const rec = [bill(700, 25)];
  const savedTx = structuredClone(txs);
  const savedRec = structuredClone(rec);
  for (const [ahead, amount] of [[0, 30], [3, 400], [20, 5000]] as const) graph(txs, rec, now, { ahead, amount });
  assert.deepEqual(txs, savedTx);
  assert.deepEqual(rec, savedRec);
});
