// The monthly saving: kept with the budget by month, and shared out between
// a month's paychecks. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_PLAN,
  applyEdit,
  applyEdits,
  carryStartOf,
  cleanAmount,
  cleanPlan,
  goalFor,
  goalIn,
  migrate,
  monthIndexOf,
} from "../src/services/savingsPlan";
import type { BudgetPlan, SavingsPlan } from "../src/services/savingsPlan";
import { monthFigures, toCents } from "../src/services/monthSummary";
import { budgetStatusOf } from "../src/services/budgetStatus";
import { planCorrection } from "../src/services/correction";
import { carryInto } from "../src/services/savings";

const DEC = 11;
const DEC_2026 = 2026 * 12 + DEC;
const noon = (day: number, month = DEC, year = 2026) =>
  new Date(year, month, day, 12).getTime();
const clock = (day: number, hour = 10, month = DEC, year = 2026) =>
  new Date(year, month, day, hour);

let nextId = 1;
const entry = (type: "income" | "expense", amount: number, date: number, extra: any = {}) => ({
  id: `e${nextId++}`,
  type,
  amount,
  date,
  description: "x",
  category: "Other",
  createdAt: date - 5 * 3600 * 1000,
  ...extra,
});
const spend = (amount: number, day: number) => entry("expense", amount, noon(day));
const repeating = (type: "income" | "expense", amount: number, startDate: number, extra: any = {}) => ({
  id: `r${nextId++}`,
  type,
  amount,
  name: "Item",
  category: "Other",
  frequency: "monthly",
  startDate,
  isActive: true,
  userId: "u",
  ...extra,
});
const every = (days: 7 | 14, amount: number, start: number) =>
  repeating("income", amount, start, { everyDays: days });
const isCents = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;

// ---------------------------------------------------------------------------
// The plan: one saving per month, history kept
// ---------------------------------------------------------------------------

/** A plan after saving changes made in this order: [month, amount]. */
const planOf = (...changes: [number, number][]): BudgetPlan =>
  applyEdits(
    EMPTY_PLAN,
    changes.map(([month, amount]) => ({ kind: "saving" as const, month, amount })),
    "u"
  );
const change = (month: number, amount: number, seq: number): SavingsPlan => ({
  [String(month)]: { amount, seq },
});

test("no plan: no saving", () => {
  assert.equal(goalFor({}, DEC_2026), 0);
  assert.equal(goalFor(undefined, DEC_2026), 0);
});

test("a change applies from its month on; earlier months keep what they had", () => {
  const { saving } = planOf([DEC_2026 - 2, 100], [DEC_2026, 200]);
  assert.equal(goalFor(saving, DEC_2026 - 3), 0); // September: before any saving
  assert.equal(goalFor(saving, DEC_2026 - 2), 100);
  assert.equal(goalFor(saving, DEC_2026 - 1), 100); // November unchanged
  assert.equal(goalFor(saving, DEC_2026), 200);
  assert.equal(goalFor(saving, DEC_2026 + 5), 200);
});

test("changing a month ahead leaves this month and earlier alone", () => {
  const { saving } = planOf([DEC_2026, 200], [DEC_2026 + 2, 350]);
  assert.equal(goalFor(saving, DEC_2026), 200);
  assert.equal(goalFor(saving, DEC_2026 + 1), 200);
  assert.equal(goalFor(saving, DEC_2026 + 2), 350);
  assert.equal(goalFor(saving, DEC_2026 + 9), 350);
});

test("a later change from this month on replaces one planned for later", () => {
  const { saving } = planOf([DEC_2026 + 2, 350], [DEC_2026, 250]);
  assert.equal(goalFor(saving, DEC_2026 + 2), 250);
  assert.equal(goalFor(saving, DEC_2026 + 1), 250);
});

test("stopping saves nothing from that month on, earlier months unchanged", () => {
  const { saving } = planOf([DEC_2026 - 1, 200], [DEC_2026, 0]);
  assert.equal(goalFor(saving, DEC_2026 - 1), 200);
  assert.equal(goalFor(saving, DEC_2026), 0);
});

test("amounts are kept in whole cents, never below zero", () => {
  assert.equal(cleanAmount(199.999), 200);
  assert.equal(cleanAmount(12.345), 12.35);
  assert.equal(cleanAmount(-5), 0);
  assert.equal(cleanAmount(NaN), 0);
  assert.equal(planOf([DEC_2026, 12.345]).saving[String(DEC_2026)].amount, 12.35);
  assert.equal(goalIn(80.004, new Date()), 80);
});

test("every change raises the revision and is numbered by it, not by a clock", () => {
  let plan = planOf([DEC_2026, 150]);
  assert.equal(plan.rev, 1);
  assert.equal(plan.saving[String(DEC_2026)].seq, 1);
  plan = applyEdit(plan, { kind: "saving", month: DEC_2026, amount: 300 }, "v");
  assert.equal(plan.rev, 2);
  assert.deepEqual(plan.saving[String(DEC_2026)], { amount: 300, seq: 2, by: "v" });
  plan = applyEdit(plan, { kind: "carry", value: "off" });
  assert.equal(plan.rev, 3);
  assert.equal(goalFor(plan.saving, DEC_2026), 300);
});

test("leftover into savings: always, from last month until a month is fixed", () => {
  const now = clock(10);
  assert.equal(carryStartOf(EMPTY_PLAN, now), DEC_2026 - 1);
  // "off", stored by older versions: no earlier month was kept apart, so
  // from this month (a balance given this month must not count twice).
  assert.equal(carryStartOf({ ...EMPTY_PLAN, carry: "off" }, now), DEC_2026);
  assert.equal(carryStartOf({ ...EMPTY_PLAN, carry: DEC_2026 - 7 }, now), DEC_2026 - 7);
});

test("a stored plan that cannot be read in part: the unreadable part is left out", () => {
  const plan = cleanPlan({
    rev: 4,
    carry: "soon",
    incomeFrom: "x",
    saving: { x: { amount: 5, seq: 1 }, [String(DEC_2026)]: { amount: NaN, seq: 1 }, [String(DEC_2026 + 1)]: { amount: 40, seq: 2 } },
  });
  assert.deepEqual(plan, { rev: 4, carry: null, incomeFrom: null, saving: { [String(DEC_2026 + 1)]: { amount: 40, seq: 2 } } });
  assert.deepEqual(cleanPlan(null), EMPTY_PLAN);
});

test("moving settings kept only on the phone: only by the owner, only where the budget has none", () => {
  const now = clock(10);
  const own = { ownBudget: true, now, by: "u" };
  const moved = migrate(EMPTY_PLAN, { goal: 200, carry: "off" }, own)!;
  assert.deepEqual(moved.saving, { [String(DEC_2026 - 1)]: { amount: 200, seq: 0, by: "u" } }); // from last month on
  assert.equal(moved.carry, DEC_2026); // an old "off": fixed from this month
  assert.equal(moved.rev, 1);
  // A saving already there (another phone, a partner) is newer: kept.
  const existing = planOf([DEC_2026, 50]);
  const kept = migrate({ ...existing, carry: DEC_2026 - 3 }, { goal: 200, carry: "off" }, own);
  assert.equal(kept, null);
  // On a partner's budget, one's own old settings are not theirs.
  assert.equal(migrate(EMPTY_PLAN, { goal: 200, carry: "off" }, { ...own, ownBudget: false }), null);
  // Nothing on the phone: leftover into savings is fixed at its default.
  assert.equal(migrate(EMPTY_PLAN, { goal: null, carry: null }, own)!.carry, DEC_2026 - 1);
  // Any real change, made anywhere, comes after the moved amount.
  const later = applyEdit(moved, { kind: "saving", month: DEC_2026, amount: 75 });
  assert.equal(goalFor(later.saving, DEC_2026), 75);
  assert.equal(goalFor(later.saving, DEC_2026 - 1), 200);
});

// ---------------------------------------------------------------------------
// Sharing the saving between a month's paychecks
// ---------------------------------------------------------------------------

/** Today's figures for a budget, with and without a saving. */
const compare = (txs: any[], rec: any[], goal: number, now: Date) => ({
  without: monthFigures(txs, rec, 0, now),
  with: monthFigures(txs, rec, goal, now),
});

/** Every rule a reading must keep. */
const checkReading = (txs: any[], rec: any[], goal: number, now: Date, label: string) => {
  const { without, with: saving } = compare(txs, rec, goal, now);
  const month = saving.month;
  // Never more than the month's income can be kept back.
  const kept = goal > 0 && month.totalIncome > 0 ? Math.min(goal, month.totalIncome) : 0;
  // The month's plan keeps all of it back, exactly once.
  assert.equal(saving.left, toCents(without.left - kept), `${label}: month`);
  const today = saving.today;
  if (!today) return;
  if (today.waiting) {
    const held = today.waiting.saving;
    // Never less than nothing, never more than the month's saving, in cents.
    assert.ok(held >= 0 && held <= kept + 1e-9, `${label}: held ${held}`);
    assert.ok(isCents(held), `${label}: cents`);
    assert.ok(today.waiting.savingAfter >= held - 1e-9, `${label}: after`);
    assert.ok(today.waiting.savingAfter <= kept + 1e-9, `${label}: after max`);
    // Taken off what is in hand exactly once.
    if (without.today?.waiting) {
      assert.equal(
        toCents(without.today.waiting.inHand - today.waiting.inHand),
        toCents(Math.min(held, without.today.waiting.inHand)),
        `${label}: in hand`
      );
    }
  }
  if (today.basis.kind === "hand") {
    const b: any = today.basis;
    // The rows of the card's breakdown add up to its figure.
    assert.equal(
      toCents(b.received - b.paidBefore - b.dueFirst - (b.ahead ?? 0) + b.correction - b.saving),
      toCents(b.pool),
      `${label}: breakdown`
    );
  }
  // With a saving, today's amount is never more than without one.
  if (without.today) assert.ok(today.perDay <= without.today.perDay + 0.005, `${label}: lower`);
};

/** Checks every day of December, at noon. */
const wholeMonth = (txs: any[], rec: any[], goal: number, label: string) => {
  for (let day = 1; day <= 31; day++) checkReading(txs, rec, goal, clock(day, 12), `${label}, day ${day}`);
};

const rent = () => repeating("expense", 900, noon(3));

test("monthly pay: all of the saving is kept back from the month", () => {
  const rec = [repeating("income", 3000, noon(1)), rent()];
  const { without, with: saving } = compare([], rec, 200, clock(10, 12));
  assert.equal(saving.today!.basis.kind, "month");
  assert.ok(saving.today!.perDay < without.today!.perDay);
  wholeMonth([], rec, 200, "monthly");
});

test("semimonthly pay (1st and 15th): half the saving from each", () => {
  const rec = [repeating("income", 1500, noon(1)), repeating("income", 1500, noon(15)), rent()];
  const reading = monthFigures([], rec, 200, clock(10, 12)).today!;
  assert.equal(reading.waiting!.saving, 100);
  assert.equal(reading.waiting!.savingAfter, 200);
  wholeMonth([], rec, 200, "semimonthly");
});

test("every two weeks, two paychecks this month", () => {
  const rec = [every(14, 3000, noon(10)), rent()]; // the 10th and 24th
  const reading = monthFigures([], rec, 200, clock(12, 12)).today!;
  assert.equal(reading.waiting!.saving, 100);
  wholeMonth([], rec, 200, "biweekly x2");
});

test("every two weeks, three paychecks this month: a third from each", () => {
  const rec = [every(14, 1500, noon(3)), rent()]; // the 3rd, 17th and 31st
  const reading = monthFigures([], rec, 300, clock(5, 12)).today!;
  assert.equal(reading.waiting!.saving, 100);
  assert.equal(reading.waiting!.savingAfter, 200);
  const later = monthFigures([], rec, 300, clock(20, 12)).today!;
  assert.equal(later.waiting!.saving, 200);
  wholeMonth([], rec, 300, "biweekly x3");
});

test("weekly pay, four and five paychecks", () => {
  const four = [every(7, 700, noon(2, 1, 2027)), repeating("expense", 600, noon(3, 1, 2027))]; // Feb 2027: 2, 9, 16, 23
  const feb = monthFigures([], four, 200, clock(10, 12, 1, 2027)).today!;
  assert.equal(feb.waiting!.saving, 100); // two of four paid
  const five = [every(7, 700, noon(1)), rent()]; // Dec: 1, 8, 15, 22, 29
  const dec = monthFigures([], five, 250, clock(9, 12)).today!;
  // Two of five paid, 50 each; but the Dec 1 pay (700) can't cover its own
  // period's 900 rent, so its share is 0: bills come before saving (D9).
  assert.equal(dec.waiting!.saving, 50);
  wholeMonth([], five, 250, "weekly x5");
});

test("several sources of unequal pay: shared by amount", () => {
  const rec = [
    repeating("income", 2400, noon(1)), // main job
    every(14, 300, noon(5)), // side job: 5th and 19th
    rent(),
  ];
  const reading = monthFigures([], rec, 300, clock(10, 12)).today!;
  // Received 2,700 of 3,000.
  assert.equal(reading.waiting!.saving, 270);
  wholeMonth([], rec, 300, "two sources");
});

test("irregular income (entered as it comes, nothing scheduled): from the month", () => {
  const txs = [entry("income", 1200, noon(2)), entry("income", 640, noon(8)), spend(50, 9)];
  const reading = monthFigures(txs, [], 150, clock(10, 12)).today!;
  assert.equal(reading.basis.kind, "month");
  assert.equal(reading.waiting, null);
  wholeMonth(txs, [], 150, "irregular");
});

test("income received before the saving was set: counted the same", () => {
  const rec = [every(14, 2000, noon(4)), rent()]; // 4th and 18th
  const before = monthFigures([], rec, 0, clock(10, 12)).today!;
  const after = monthFigures([], rec, 400, clock(10, 12)).today!;
  assert.equal(after.waiting!.saving, 200);
  assert.ok(after.perDay < before.perDay);
});

test("changing the saving mid-month changes today's amount at once", () => {
  const rec = [every(14, 2000, noon(4)), rent()];
  let plan: SavingsPlan = change(DEC_2026, 100, 1);
  const first = monthFigures([], rec, plan, clock(15, 12)).today!;
  plan = { ...plan, ...change(DEC_2026, 300, 2) };
  const second = monthFigures([], rec, plan, clock(15, 12)).today!;
  assert.equal(first.waiting!.saving, 50);
  assert.equal(second.waiting!.saving, 150);
  assert.ok(second.perDay < first.perDay);
});

test("a paycheck that is late: its day counts it as come, so no saving is taken twice", () => {
  // Pay due the 4th and 18th; on the 20th, nothing was ticked or edited.
  const rec = [every(14, 2000, noon(4)), rent()];
  const reading = monthFigures([], rec, 200, clock(20, 12));
  // All pay counts as received once its day has come (as for the rest of
  // the budget), so the whole saving is in the month's figure, once.
  // Protection runs past month end (D2): money in hand counts to the next
  // payday, Jan 1, with the whole saving held once.
  assert.equal(reading.today!.waiting!.until, new Date(2027, 0, 1).getTime());
  assert.equal(reading.today!.waiting!.saving, 200);
  assert.equal(reading.left, toCents(4000 - 900 - 200));
  // Moved to a later day instead (edited to when it really comes): the
  // share follows it.
  const moved = [repeating("income", 2000, noon(4)), repeating("income", 2000, noon(23)), rent()];
  assert.equal(monthFigures([], moved, 200, clock(20, 12)).today!.waiting!.saving, 100);
});

test("not enough income for the saving: never shown as being short", () => {
  // In hand until payday covers the bills but not the saving's share.
  const rec = [every(14, 1000, noon(4)), repeating("expense", 980, noon(10))];
  const reading = monthFigures([], rec, 600, clock(8, 12)).today!;
  // 1,000 in, 980 due before payday: 20 in hand; the saving's share (300)
  // is held only up to that, the rest planned from the next pay.
  assert.equal(reading.waiting!.saving, 20);
  assert.equal(reading.waiting!.short, 0);
  // A month that cannot make its saving at all says so the card's way.
  const poor = [repeating("income", 500, noon(1)), repeating("expense", 450, noon(2))];
  const month = monthFigures([], poor, 200, clock(10, 12));
  assert.ok(month.left < 0);
  assert.equal(month.today, null);
  wholeMonth([], rec, 600, "short");
});

test("odd amounts: shares are whole cents and add up to the saving", () => {
  const rec = [every(7, 333.33, noon(1)), rent()]; // five paydays
  for (let day = 1; day <= 31; day++) {
    const reading = monthFigures([], rec, 100.01, clock(day, 12)).today;
    if (reading?.waiting) {
      assert.ok(isCents(reading.waiting.saving), `day ${day}`);
      assert.ok(isCents(reading.waiting.savingAfter), `day ${day}`);
    }
  }
  // Once all of the month's pay is in, the whole saving is kept back.
  const end = monthFigures([], rec, 100.01, clock(30, 12));
  // Protection runs to January's first payday (D2).
  assert.equal(end.today!.waiting!.until, new Date(2027, 0, 5).getTime());
  assert.equal(end.saving, 100.01);
});

test("random budgets keep every rule", () => {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let run = 0; run < 60; run++) {
    const rec: any[] = [];
    const sources = 1 + Math.floor(random() * 3);
    for (let i = 0; i < sources; i++) {
      const amount = toCents(200 + random() * 3000);
      const kind = random();
      rec.push(
        kind < 0.33
          ? repeating("income", amount, noon(1 + Math.floor(random() * 28)))
          : every(kind < 0.66 ? 7 : 14, amount, noon(1 + Math.floor(random() * 14)))
      );
    }
    rec.push(repeating("expense", toCents(100 + random() * 1500), noon(1 + Math.floor(random() * 28))));
    const txs = Array.from({ length: Math.floor(random() * 8) }, () =>
      spend(toCents(random() * 120), 1 + Math.floor(random() * 28))
    );
    const goal = toCents(random() * 800);
    const day = 1 + Math.floor(random() * 31);
    checkReading(txs, rec, goal, clock(day, 12), `run ${run}`);
  }
});

// ---------------------------------------------------------------------------
// Everything reads the same figure
// ---------------------------------------------------------------------------

test("reminders, corrections and the card agree when the saving changes by month", () => {
  const rec = [every(14, 2000, noon(4)), rent()];
  const plan = { ...change(DEC_2026, 200, 1), ...change(DEC_2026 + 1, 500, 2) };
  // December reads December's saving, January January's.
  const dec = clock(10, 12);
  const jan = clock(10, 12, 0, 2027);
  // December's own figures read December's saving. (The months after it,
  // seen for protection past month end (D2), carry their own goal.)
  // D23 (README §4.2): the window now reaches past January's paychecks, and
  // "a later pay's saving share is its share in its own month": January's
  // pay keeps back 500 under the plan, 200 under a flat 200, so Today's
  // share over the window differs. Every December figure is the same.
  const { later: decLater, today: decToday, ...decFigures } = monthFigures([], rec, plan, dec);
  const { later: decLater200, today: decToday200, ...decFigures200 } = monthFigures([], rec, 200, dec);
  assert.deepEqual(decFigures, decFigures200);
  assert.equal(decToday!.waiting!.saving, decToday200!.waiting!.saving, "December's saving held");
  assert.equal(decToday!.waiting!.available, decToday200!.waiting!.available, "A");
  assert.equal(decToday!.waiting!.until, decToday200!.waiting!.until, "P");
  assert.ok(decToday!.perDay <= decToday200!.perDay, "January keeping back more never raises today");
  assert.equal(decLater[0].goal, 500);
  assert.equal(decLater200[0].goal, 200);
  assert.deepEqual(monthFigures([], rec, plan, jan), monthFigures([], rec, 500, jan));
  assert.deepEqual(budgetStatusOf([], rec, plan, jan), budgetStatusOf([], rec, 500, jan));
  const options = { transactions: [], recurringTransactions: rec, now: dec, balance: 1500, uid: "u" };
  assert.deepEqual(
    planCorrection({ ...options, goal: plan }),
    planCorrection({ ...options, goal: 200 })
  );
});

test("planned saving is not counted as savings until the month is over", () => {
  const rec = [repeating("income", 3000, noon(1)), rent()];
  const txs = [entry("income", 3000, noon(1), { recurringTransactionId: rec[0].id })];
  // During December, nothing has been saved yet.
  assert.equal(carryInto(txs, rec, DEC_2026, DEC_2026, clock(15)), 0);
  // Once it is over, what was left over (the saving included) counts once.
  // Its rent was never ticked: still owed, not spent then (D8).
  assert.equal(carryInto(txs, rec, DEC_2026, DEC_2026 + 1, clock(5, 10, 0, 2027)), 3000);
});

test("month numbers", () => {
  assert.equal(monthIndexOf(new Date(2026, 11, 31, 23, 59)), DEC_2026);
  assert.equal(monthIndexOf(new Date(2027, 0, 1, 0, 0)), DEC_2026 + 1);
});
