// The widget's later days, worked out cheaply (widgetFigures.laterDaysOf,
// the audit of the it8 freeze, 2026-12-24), must equal Today read on each
// day with nothing more entered or ticked, and the morning check-in at
// 09:00 that day. Fields: L, the saving, the day's amount, short, until,
// perDay (and in hand, A). Generated budgets in two time zones, every
// later day of the month at each sampled moment. Also a timing bound:
// the timeline for a long-used budget (3,200 entries) stays cheap.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsWidgetDays.test.mts
// WIDGET_DAYS_COUNT=150 runs the audit's full probe size (about 4 minutes a zone).
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { generate } from "./money/gen.ts";
import { buildAppState, prepareApp, appFiguresAt } from "./money/toApp.ts";
import { localDate, addDays } from "./money/days.ts";
import { widgetLaterDays, widgetMonthOf, widgetReadingOn, widgetSlice } from "../src/services/widgetFigures.ts";
import { laterMonthsOf, monthFigures } from "../src/services/monthSummary.ts";
import { budgetStatusOf } from "../src/services/budgetStatus.ts";
import { carryOf } from "../src/services/savings.ts";
import { carryStartOf, monthIndexOf, goalIn, setExpectedIncomeOn, expectedIncomeOnOf } from "../src/services/savingsPlan.ts";
import { withBalancesAnchored } from "../src/services/migrations.ts";
import { cardOwed } from "../src/services/creditCard.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { roundMoney } from "../src/utils/money.ts";

afterEach(() => setIncomeConfirmedFrom(null));

const SEED = 20261225;
const COUNT = Number(process.env.WIDGET_DAYS_COUNT ?? 24);
const MOMENTS = process.env.WIDGET_DAYS_COUNT ? Infinity : 2;

// The audit of the it9 freeze: the stored entries, and the same with the
// cases a derived shortcut got wrong, added to every generated budget.
const VARIANTS = ["stored", "madeLater", "p10"] as const;
type Variant = (typeof VARIANTS)[number];
const withVariant = (entries: any[], templates: any[], now: Date, variant: Variant) => {
  if (variant === "stored") return entries;
  const hour = 3600000;
  if (variant === "madeLater") {
    // Spending for the 5th of next month: one made an hour before the
    // reading moment (made today), one made three hours after it (Today was
    // first read earlier in the day), and one dated later this month made
    // after the reading moment (a partner's clock ahead).
    const next5 = new Date(now.getFullYear(), now.getMonth() + 1, 5, 12).getTime();
    // Made later the same day (never past its end: an entry is not made tomorrow).
    const sameDay = (time: number) => Math.min(time, new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59).getTime());
    const later = new Date(now.getFullYear(), now.getMonth(), Math.min(now.getDate() + 2, 28), 12).getTime();
    return [
      ...entries,
      { id: "wd-next-before", type: "expense", amount: 37, date: next5, createdAt: now.getTime() - hour, description: "Ahead", category: "Shopping", userId: "me" },
      { id: "wd-next-after", type: "expense", amount: 41, date: next5, createdAt: sameDay(now.getTime() + 3 * hour), description: "Ahead", category: "Shopping", userId: "me" },
      { id: "wd-later-after", type: "expense", amount: 13, date: later, createdAt: sameDay(now.getTime() + 5 * 60000), description: "Partner", category: "Food", userId: "partner" },
    ];
  }
  // P-10: a direct deposit of this month due after now whose early tick a
  // balance held and which was then deleted: in question from its day
  // (balanceMoment.isWithdrawnAhead, read at that day).
  const dd = templates.find((t: any) => t.type === "income" && t.autoPay);
  if (!dd) return entries;
  const due = new Date(now.getFullYear(), now.getMonth(), Math.min(now.getDate() + 3, 28));
  const key = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`;
  return [
    ...entries,
    { id: "wd-p10", type: "income", amount: 0, isAdjustment: true, date: now.getTime() - hour, createdAt: now.getTime() - hour, userId: "me", aheadIn: [`tick-${dd.id}-${key}`], description: "Balance" },
  ];
};

for (const tz of ["America/New_York", "Pacific/Auckland"]) {
  test(`widget later days = Today read that day = the check-in at 09:00 (${tz}, ${COUNT} budgets)`, () => {
    const was = process.env.TZ;
    process.env.TZ = tz;
    try {
      let checked = 0;
      const bad: string[] = [];
      for (let i = 0; i < COUNT; i++) {
        const s = generate(SEED, i);
        for (const M of s.checkDays.slice(0, MOMENTS)) {
          const st = buildAppState(s, M);
          prepareApp(s);
          setExpectedIncomeOn(expectedIncomeOnOf(st.plan));
          const now = new Date(localDate(M).getTime() + 59_999);
          const stored = withBalancesAnchored({ plan: st.plan, transactions: st.transactions, recurringTransactions: st.recurringTransactions } as any, now.getTime());
          for (const variant of VARIANTS) {
          const entries = withVariant(stored, st.recurringTransactions, now, variant);
          const carried = carryOf(entries, st.recurringTransactions, st.plan.saving, carryStartOf(st.plan, now), monthIndexOf(now), now);
          const card = cardOwed(entries, st.recurringTransactions, now).owed;
          const later = laterMonthsOf(entries, st.recurringTransactions, (d: Date) => goalIn(st.plan.saving, d), now);
          const w = widgetMonthOf(entries, st.recurringTransactions, st.plan.saving, now, carried, card, later);
          const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
          for (let d = now.getDate() + 1; d <= lastDay; d++) {
            const at = new Date(now.getFullYear(), now.getMonth(), d);
            const day = addDays(M.day, d - now.getDate());
            const r = widgetReadingOn(w, at, false);
            const cX = carryOf(entries, st.recurringTransactions, st.plan.saving, carryStartOf(st.plan, at), monthIndexOf(at), at);
            const t = variant === "stored" ? appFiguresAt(st, { day, minute: 0 }) : monthFigures(entries, st.recurringTransactions, st.plan.saving, at, cX);
            const key = (o: any) =>
              JSON.stringify(o && { left: o.left, short: o.held?.short ?? null, inHand: o.held?.inHand ?? null, until: o.held?.until ?? null, perDay: o.perDay, available: o.waiting?.available ?? null });
            checked++;
            if (r.left !== t.left || r.saving !== t.saving || key(r.reading) !== key(t.today))
              bad.push(`${s.seed}#${s.index} ${variant} at ${M.day}, ${day}: widget L ${r.left} saving ${r.saving} ${key(r.reading)} | Today L ${t.left} saving ${t.saving} ${key(t.today)}`);
            const at9 = new Date(now.getFullYear(), now.getMonth(), d, 9);
            const c9 = carryOf(entries, st.recurringTransactions, st.plan.saving, carryStartOf(st.plan, at9), monthIndexOf(at9), at9);
            const bs = budgetStatusOf(entries, st.recurringTransactions, st.plan.saving, at9, c9);
            const shown = r.reading ? Math.max(roundMoney(r.reading.left), 0) : 0;
            const short = r.reading?.held ? Math.max(roundMoney(r.reading.held.short), 0) : null;
            if (bs.remainingBudget !== r.left || Math.abs(bs.todayAmount - shown) > 1e-9 || (bs.untilPayday?.short ?? null) !== short)
              bad.push(`${s.seed}#${s.index} ${variant} ${day}: widget L ${r.left} today ${shown} short ${short} | check-in L ${bs.remainingBudget} today ${bs.todayAmount} short ${bs.untilPayday?.short}`);
          }
          }
        }
      }
      assert.ok(checked > 100, `${checked} later days checked`);
      assert.deepEqual(bad.slice(0, 10), [], `${bad.length} of ${checked} later widget days differ`);
    } finally {
      process.env.TZ = was;
    }
  });
}

test("the widget's later days are read in slices, none longer than 75 ms for a long-used budget (3,200 entries; about 20-40 ms measured, a day's full reading)", () => {
  setIncomeConfirmedFrom(new Date(2024, 0, 1).getTime());
  const rec: any[] = [];
  for (let i = 0; i < 2; i++) rec.push({ id: `p${i}`, type: "income", amount: 2000, name: `p${i}`, category: "Salary", frequency: "biweekly", startDate: new Date(2024, 0, 2 + i * 3, 12).getTime(), createdAt: new Date(2023, 11, 1).getTime(), isActive: true, userId: "u" });
  for (let i = 0; i < 12; i++) rec.push({ id: `b${i}`, type: "expense", amount: 50 + i * 10, name: `b${i}`, category: "Bills", frequency: "monthly", startDate: new Date(2024, 0, 1 + i * 2, 12).getTime(), createdAt: new Date(2023, 11, 1).getTime(), isActive: true, userId: "u" });
  const txs: any[] = [];
  let n = 0;
  for (let d = new Date(2024, 0, 1); d < new Date(2026, 11, 3); d.setDate(d.getDate() + 1))
    for (let k = 0; k < 3; k++)
      txs.push({ id: `e${n++}`, type: "expense", amount: 7 + k, date: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 10 + k).getTime(), createdAt: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 10 + k).getTime(), category: "Food", description: "x", userId: "u" });
  assert.ok(txs.length >= 3200);
  const now = new Date(2026, 11, 3, 9);
  // What Today hands the widget (useBudgetMonth): the split carry and the later months.
  const carried = carryOf(txs, rec, 300, null, 2026 * 12 + 11, now);
  const later = laterMonthsOf(txs, rec, () => 300, now);
  const longest: number[] = [];
  const totals: number[] = [];
  for (let run = 0; run < 3; run++) {
    const t0 = performance.now();
    const w = widgetMonthOf(txs, rec, 300, now, carried, 0, later);
    // Today's entry, written at once.
    widgetReadingOn(w, now, true);
    let worst = performance.now() - t0;
    const days = widgetLaterDays(now);
    let next = 0;
    while (next < days.length) {
      const s0 = performance.now();
      next = widgetSlice(w, days, next, 8).next;
      worst = Math.max(worst, performance.now() - s0);
    }
    longest.push(worst);
    totals.push(performance.now() - t0);
  }
  longest.sort((a, b) => a - b);
  totals.sort((a, b) => a - b);
  console.log(`widget timeline, 3,200 entries: longest slice ${longest[1].toFixed(1)} ms, total ${totals[1].toFixed(0)} ms (medians of 3)`);
  // The median of three runs, against a loose bound so a busy machine does not fail it.
  assert.ok(longest[1] < 75, `longest slice ${longest[1].toFixed(1)} ms`);
});
