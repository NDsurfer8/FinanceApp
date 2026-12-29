// Regression tests for the independent audit of the it6 freeze (2026-12-24):
//   R4-A1  the widget and Quick add's "left today" read the month as Today
//          does (overdue income in no total), through the same functions
//          (widgetFigures, used by useMonthData, TodayScreen and
//          QuickAddScreen); a later widget day reads pay due today as
//          overdue from tomorrow
//   R4-A2  the same-day saving-share order of README §3 (#6328) in the app:
//          money in the bank or held first, pay still expected last
//   R4-A3  a past day of the strip is judged as it stood: pay ticked only
//          after that day was overdue on it
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsRound4Audit.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { monthFigures } from "../src/services/monthSummary.ts";
import { monthDataOf, widgetMonthOf, widgetReadingOn } from "../src/services/widgetFigures.ts";
import { dayReader, recentDays } from "../src/services/monthDays.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import { numbersAt as model1 } from "./money/model.ts";
import { numbersAt2 as model2 } from "./money/model2.ts";
import type { Event, EventBody, Moment, Scenario } from "./money/types.ts";
import { generate } from "./money/gen.ts";

afterEach(() => setIncomeConfirmedFrom(null));

const ZONES = ["America/New_York", "Pacific/Auckland", "Pacific/Honolulu", "UTC"];
const inZones = (run: () => void) => {
  const was = process.env.TZ;
  try {
    for (const tz of ZONES) {
      process.env.TZ = tz;
      run();
    }
  } finally {
    process.env.TZ = was;
  }
};
const DEC = 11;
const noon = (day: number) => new Date(2026, DEC, day, 12).getTime();
const at = (day: number, hour = 12) => new Date(2026, DEC, day, hour);
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `e${n++}`, type, amount, date, createdAt: date - 3600000, description: "x", category: "Other", userId: "u", ...extra,
});
const template = (id: string, type: string, amount: number, start: number, extra: any = {}) => ({
  id, type, amount, name: id, category: "Other", frequency: "monthly", startDate: start, createdAt: noon(1) - 86400000 * 5, isActive: true, userId: "u", ...extra,
});
const tick = (t: any, day: number, made = noon(day)) => ({
  id: `t${n++}`, type: t.type, amount: t.amount, description: t.name, recurringTransactionId: t.id, scheduledFor: noon(day), date: noon(day), createdAt: made, userId: "u",
});

test("R4-A1: the widget and Quick add read overdue income as Today does (audit probe: $2,000 received, $500 gift entered ahead for Dec 10 and not confirmed, $300 spent, Dec 20)", () => {
  // By hand, Dec 20: the gift is overdue (round 4 decision 2): L = 2,000 −
  //   300 = 1,700 (the widget gave 2,200 before the fix, reading the month
  //   with no `now`). Today's amount: the month's 1,700 over its days, as
  //   Today works it (spendableToday): the widget shows the same number.
  setIncomeConfirmedFrom(noon(1) - 86400000 * 10);
  const txs = [
    entry("income", 2000, noon(1)),
    entry("income", 500, noon(10), { createdAt: noon(3) }),
    entry("expense", 300, noon(5)),
  ];
  const now = at(20);
  const today = monthFigures(txs, [], 0, now, 0);
  assert.equal(today.left, 1700, "Today: L 1,700");
  const widget = widgetMonthOf(txs, [], 0, now, 0, 0);
  assert.equal(widget.left, today.left, "widget: L as Today");
  assert.equal(widgetReadingOn(widget, now, true).reading!.left, today.today!.left, "widget: today's amount as Today");
  // Quick add's month (useMonthData with now) is the same month.
  const quick = monthDataOf(txs, [], now, now);
  assert.equal(quick.totalIncome, 2000, "Quick add: the overdue gift is in no total");
  assert.equal(monthDataOf(txs, [], now).totalIncome, 2500, "the Spent list (no now) still lists every entry");
});

test("R4-A1b: a later widget day reads pay due today and not received as overdue from tomorrow, as Today will", () => {
  // Salary $2,000 on the 1st (ticked) and $1,000 on the 20th (not ticked);
  // nothing else. Dec 20: the 20th's pay is due today: L 3,000. Dec 21 (no
  // tick): overdue, L 2,000. The widget's Dec 21 entry gives Today's Dec 21.
  setIncomeConfirmedFrom(noon(1) - 86400000 * 10);
  const pay1 = template("salary", "income", 2000, noon(1));
  const pay2 = template("bonus", "income", 1000, noon(20));
  const txs = [tick(pay1, 1)];
  const widget = widgetMonthOf(txs, [pay1, pay2], 0, at(20), 0, 0);
  assert.equal(widget.left, 3000, "Dec 20: due today, still counts");
  const dec21 = widgetReadingOn(widget, new Date(2026, DEC, 21), false);
  const todayDec21 = monthFigures(txs, [pay1, pay2], 0, new Date(2026, DEC, 21), 0);
  assert.equal(todayDec21.left, 2000, "Today on Dec 21: overdue, out of L");
  assert.equal(dec21.left, todayDec21.left, "widget's Dec 21 entry: as Today on Dec 21");
});

test("R4-A1c: every later widget day is Today read on that day, nothing more entered or ticked (the audit of the it7 freeze: $2,000 ticked Dec 1, $1,000 pay due Dec 21, rent $500 Dec 28, saving $300, $1,500 spent; Dec 20)", () => {
  // By hand. Dec 20: B = 2,000 − 1,500 = 500. L = 2,000 + 1,000 − 500 −
  //   1,500 − 300 = 700. Dec 21: the pay is due that day, still counts:
  //   L 700. Dec 22 on (still unticked): overdue, out of L and SaveM (300
  //   still, kept from the Dec 1 pay): L = 2,000 − 500 − 1,500 − 300 =
  //   −300 (the widget said L 700, "short 300", before the fix).
  inZones(() => {
    setIncomeConfirmedFrom(noon(1) - 86400000 * 10);
    const pay1 = template("salary", "income", 2000, noon(1));
    const pay2 = template("bonus", "income", 1000, noon(21));
    const rent = template("rent", "expense", 500, noon(28));
    const rec = [pay1, pay2, rent];
    const txs = [tick(pay1, 1), entry("expense", 1500, noon(5))];
    const widget = widgetMonthOf(txs, rec, 300, at(20), 0, 0);
    const want: Record<number, number> = { 21: 700, 22: -300, 31: -300 };
    for (const day of [21, 22, 25, 28, 29, 31]) {
      const on = new Date(2026, DEC, day);
      const w = widgetReadingOn(widget, on, false);
      const t = monthFigures(txs, rec, 300, on, 0);
      if (want[day] !== undefined) assert.equal(t.left, want[day], `Today on Dec ${day}: L, ${process.env.TZ}`);
      assert.equal(w.left, t.left, `widget Dec ${day}: L as Today then, ${process.env.TZ}`);
      assert.equal(w.saving, t.saving, `widget Dec ${day}: saving, ${process.env.TZ}`);
      assert.deepEqual(
        w.reading && { left: w.reading.left, held: w.reading.held, perDay: w.reading.perDay },
        t.today && { left: t.today.left, held: t.today.held, perDay: t.today.perDay },
        `widget Dec ${day}: the day's reading as Today then, ${process.env.TZ}`
      );
    }
    setIncomeConfirmedFrom(null);
  });
});

// ---------------------------------------------------------------- #6328
const mo = (day: string, minute: number): Moment => ({ day, minute });
const ev = (day: string, minute: number, body: EventBody): Event => ({ at: mo(day, minute), enteredAt: mo(day, minute), body });
const scenario = (s: Partial<Scenario> & Pick<Scenario, "start" | "openingBalance">): Scenario => ({
  seed: 0, index: 0, currency: { code: "USD", digits: 2 }, goal: 0, pay: [], bills: [], events: [], checkDays: [], note: "regressionsRound4Audit", ...s,
});

test("R4-A2: two pays due the same day, one received: the received one's share is rounded first (README §3, #6328), in the app and both calculators", () => {
  // Two $1,000 pays on Dec 15 (not direct deposits); A ticked Dec 15 10:00;
  //   saving 3¢. Shares (cumulative rounding, 3¢ over 200,000¢): the first
  //   in order gets round(1.5) = 2¢, the second 1¢. The rule: money in the
  //   bank first, so A (received) is first: held 2¢. B = 100,000 + 100,000
  //   = 200,000; L = 300,000 − 3 = 299,997; A = 200,000 − 2 = 199,998 (with
  //   expected pay first the app held 1¢: 199,999).
  inZones(() => {
    const pay = (id: string) => ({ id, name: id, amount: 100000, rhythm: { kind: "monthly", day: 15 }, directDeposit: false, from: "2026-12-01" }) as any;
    const s = scenario({
      start: mo("2026-11-30", 540),
      openingBalance: 100000,
      goal: 3,
      pay: [pay("a"), pay("b")],
      events: [ev("2026-12-15", 600, { type: "tickPay", templateId: "a", occurrence: "2026-12-15", amount: 100000, method: "manual" })],
    });
    const m = mo("2026-12-15", 720);
    const withDay = { ...s, checkDays: [m] };
    const pick = (x: any) => ({ SaveNow: x.SaveNow, A: x.A });
    const want = { SaveNow: 2, A: 199998 };
    assert.deepEqual(pick(appNumbersAt(buildAppState(withDay, m), m, { most: false })), want, `app, ${process.env.TZ}`);
    assert.deepEqual(pick(model1(withDay, m)), want, `model.ts, ${process.env.TZ}`);
    assert.deepEqual(pick(model2(withDay, m)), want, `model2.ts, ${process.env.TZ}`);
  });
});

test("R4-A2b: a direct deposit is there from the start of its day, before a pay ticked that morning (README §3, #6328; seed 20261216 #137, found while fixing R4-A2)", () => {
  // Oct 29 2026: Paycheck 16,991.60 by direct deposit and Side job 1,683.14
  //   ticked 09:51, both due that day; saving 2,750.00. The deposit comes
  //   first (from the start of its day), then the tick: SaveNow 2,564.34,
  //   A 55,309.46 in the app and both calculators (the first fix ordered the
  //   deposit at noon, after the tick: 2,564.33).
  process.env.TZ = "America/New_York";
  const s = generate(20261216, 137);
  const m = s.checkDays.find((c) => c.day === "2026-10-29")!;
  const pick = (x: any) => ({ SaveNow: x.SaveNow, A: x.A });
  const want = { SaveNow: 256434, A: 5530946 };
  assert.deepEqual(pick(appNumbersAt(buildAppState(s, m), m, { most: false })), want, "app");
  assert.deepEqual(pick(model1(s, m)), want, "model.ts");
  assert.deepEqual(pick(model2(s, m)), want, "model2.ts");
});

test("R4-A3: a past day of the strip is judged as it stood: pay due before it and ticked only after it was overdue that day (audit of 2026-12-24)", () => {
  // Salary $2,000 on the 1st (ticked) and $1,000 on the 15th, ticked on the
  //   18th. Dec 16 as it stood (read on Dec 16, before the tick) and as the
  //   strip shows it on Dec 20 (after the tick) must be the same day.
  setIncomeConfirmedFrom(noon(1) - 86400000 * 10);
  const pay1 = template("salary", "income", 2000, noon(1));
  const pay2 = template("bonus", "income", 1000, noon(15));
  const ticked1 = tick(pay1, 1);
  const late = { ...tick(pay2, 15, noon(18)), date: noon(18) };
  const src = (transactions: any[], now: Date) => ({ transactions, recurringTransactions: [pay1, pay2], plan: null, carryStart: null, now });
  const then = recentDays(src([ticked1], at(16, 20)), 1)[0];
  const strip = recentDays(src([ticked1, late], at(20, 20)), 5)[0];
  assert.equal(new Date(strip.date).getDate(), 16);
  assert.equal(strip.allowance, then.allowance, "Dec 16's amount as it was shown that day");
  // The month as Dec 16 read it: the 15th's pay overdue, so L = 2,000 (by
  // today's ticks it looked counted: 3,000). Today on Dec 16 agreed.
  const dec16 = new Date(2026, DEC, 16);
  assert.equal(monthFigures([ticked1], [pay1, pay2], 0, at(16, 20), 0).left, 2000, "Today on Dec 16");
  assert.equal(dayReader(src([ticked1, late], at(20, 20))).leftOn(dec16), 2000, "the strip's Dec 16, read on Dec 20");
});
