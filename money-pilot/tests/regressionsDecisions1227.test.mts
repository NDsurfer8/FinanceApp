// The user's three decisions of 2026-12-27, each a permanent test.
//   J-1 A move into savings can't be deleted when what was taken out since
//       leaves less in the jar than the move (the jar would fall below zero).
//       The app, both reference calculators and the test adapter refuse it.
//   J-2 Every "until <date>" with no regular pay is P from the planning
//       period (P-5): Spent, Update balance / Catch up, How Today, the widget.
//   J-3 The payday party hat shows only once the pay is received.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { dayShownOf, graphDays, monthFigures, monthOnDaysFor } from "../src/services/monthSummary.ts";
import { canDeleteMove, jarAfterRemoving, savingsJar } from "../src/services/savings.ts";
import { headlineOf } from "../src/services/spentLeft.ts";
import { planCorrection } from "../src/services/correction.ts";
import { dayExtraOf, isPaydayToday } from "../src/services/dayExtra.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { generate, scenarioEnd } from "./money/gen.ts";
import { replay, numbersAt } from "./money/model.ts";
import { numbersAt2 } from "./money/model2.ts";

afterEach(() => setIncomeConfirmedFrom(null));

const noon = (d: number, m = 11) => new Date(2026, m, d, 12).getTime();
const clock = (d: number, h: number, m = 11) => new Date(2026, m, d, h);
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `j${n++}`,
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
const jar = (direction: "in" | "out", amount: number, day: number) =>
  entry(direction === "in" ? "expense" : "income", amount, clock(day, 13).getTime(), {
    category: "Savings",
    ...(direction === "in" ? { toSavings: true } : { fromSavings: true }),
  });

test("J-1 a move in can't be deleted when the take-outs since would leave the jar below zero", () => {
  // 3,100 on the 1st. 500 moved in on the 5th; 200 taken out on the 20th.
  const pay = entry("income", 3100, noon(1));
  const move = jar("in", 500, 5);
  const take = jar("out", 200, 20);
  const now = clock(20, 15);
  assert.equal(monthFigures([pay, move, take], [], 0, now, 0).savingsTotal, 300);
  assert.equal(savingsJar([pay, move, take], [], null, 0, now).total, 300, "the Savings screen's total is the same figure");
  // No goal: deleting the 500 would leave −200 in the jar: refused.
  const after = jarAfterRemoving([pay, move, take], [], 0, null, move.id, now);
  assert.equal(after, -200);
  assert.equal(canDeleteMove(after), false);
  // Without the take-out the jar is back to 0: allowed.
  assert.equal(canDeleteMove(jarAfterRemoving([pay, move], [], 0, null, move.id, now)), true);
  // With a goal of 300 funded this month, the 200 came out of this month's
  // saving: the jar would hold 100. Allowed.
  const funded = jarAfterRemoving([pay, move, take], [], 300, null, move.id, now);
  assert.equal(funded, 100);
  assert.equal(canDeleteMove(funded), true);
  // To the cent: 0 is allowed, one cent below is not.
  assert.equal(canDeleteMove(0), true);
  assert.equal(canDeleteMove(-0.01), false);
});

test("J-1 the reference calculators refuse the same delete (generated scenario #1864, seed 20261216)", () => {
  // A move of 134.45 deleted after take-outs: on it12 both calculators let
  // the jar fall to −95.28 (S); now the delete is refused.
  const s = generate(20261216, 1864);
  const end = { day: scenarioEnd(s), minute: 1439 };
  const flags = ((replay(s, end) as any).flags as any[]).filter((f) => f.kind === "moveDeleteRefused");
  assert.equal(flags.length, 1);
  assert.equal(flags[0].amount, 13445);
  assert.ok(flags[0].total < 0, `the jar it would leave: ${flags[0].total}`);
  const a = numbersAt(s, end);
  const b = numbersAt2(s, end);
  assert.equal(a.S, 3917);
  assert.ok(a.S >= 0, "the jar never falls below zero");
  assert.deepEqual([b.S, b.SaveHeld, b.L, b.A], [a.S, a.SaveHeld, a.L, a.A], "the two calculators agree");
});

/** No regular pay: 1,000 on Dec 1, 500 of one-off income entered Dec 20 for Dec 29, 900 spent Dec 20. */
const noPay = () => {
  setIncomeConfirmedFrom(noon(20, 10));
  return [
    entry("income", 1000, noon(1), { isManual: false }),
    entry("income", 500, noon(29), { createdAt: noon(20) }),
    entry("expense", 900, noon(20)),
  ];
};

test("J-2 with no regular pay, Spent, Update balance, How Today and the widget all say the same until-day (P-5)", () => {
  const txs = noPay();
  const now = clock(26, 13);
  const f = monthFigures(txs, [], 0, now, 0);
  const p = new Date(2027, 0, 26).getTime(); // today ⊕ 1 month
  assert.equal(f.planning!.until, p, "P-5: the planning period runs to Jan 26");
  assert.equal((f.today!.basis as any).until, p, "How Today and the widget (today's 'hand' basis)");
  const h = headlineOf(f, now);
  assert.equal(h.amount, 100);
  assert.equal(h.until, p, "Spent (it said Jan 1 before)");
  const plan = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now, balance: 100, uid: "u" }) as any;
  assert.equal(new Date(plan.until).toDateString(), new Date(p).toDateString(), "Update balance / Catch up (it said Jan 1 before)");
});

/** Pay every other Tuesday from Dec 1, ticked by hand (no direct deposit). */
const payTemplate = (extra: any = {}) => ({
  id: "pay",
  type: "income",
  amount: 1000,
  name: "pay",
  category: "Salary",
  frequency: "biweekly",
  everyDays: 14,
  startDate: noon(1),
  createdAt: noon(20, 10),
  isActive: true,
  userId: "u",
  ...extra,
});

test("J-3 the party hat waits for the pay to be received", () => {
  setIncomeConfirmedFrom(noon(20, 10));
  const now = clock(15, 9); // a payday (Dec 15), a Tuesday
  const tpl = payTemplate();
  const waiting = monthFigures([], [tpl], 0, now, 0).month.income;
  assert.equal(isPaydayToday(waiting, now), false, "pay due today, not ticked: no hat");
  const tick = entry("income", 1000, noon(15), { recurringTransactionId: "pay", scheduledFor: noon(15), paidByCheck: true, occurrenceKey: "2026-12-15", isManual: false });
  const ticked = monthFigures([tick], [tpl], 0, clock(15, 10), 0).month.income;
  assert.equal(isPaydayToday(ticked, clock(15, 10)), true, "ticked: party");
  assert.equal(dayExtraOf({ income: ticked, now: clock(15, 10), isThisMonth: true, streak: 0 }), "party");
  // Without the hat the day's usual extra shows (December: the Santa hat).
  assert.equal(dayExtraOf({ income: waiting, now, isThisMonth: true, streak: 0 }), "santa");
  // Pay in question at a balance (README D19) is not received either.
  assert.equal(isPaydayToday([{ ...tick, inQuestion: true }], clock(15, 10)), false);
  // A direct deposit is received on its day without a tick.
  const deposit = monthFigures([], [payTemplate({ autoPay: true })], 0, now, 0).month.income;
  assert.equal(isPaydayToday(deposit, now), true, "direct deposit on its day: party");
});

test("J-4 'Can I afford it?' allows exactly the Left to spend shown (Spent, How Today) when it is not below zero", () => {
  // README D5: the Left to spend shown is min(A, L); most = max(0, min(L, A)).
  // They differ only from the month plan L, when A < L (README §6).
  setIncomeConfirmedFrom(noon(20, 10));
  const tpl = payTemplate();
  const rent = { id: "rent", type: "expense", amount: 700, name: "rent", category: "Bills", frequency: "monthly", startDate: noon(10, 10), createdAt: noon(20, 10), isActive: true, userId: "u" };
  const tick = entry("income", 1000, noon(1), { recurringTransactionId: "pay", scheduledFor: noon(1), paidByCheck: true, occurrenceKey: "2026-12-01", isManual: false });
  const cases: [string, any[], any[], Date][] = [
    ["pay to come, rent before it (A < L)", [tick], [tpl, rent], clock(5, 9)],
    ["no regular pay (A < L)", noPay(), [], clock(26, 13)],
    ["overspent month", [tick, entry("expense", 2600, noon(3))], [tpl, rent], clock(5, 9)],
  ];
  for (const [name, txs, rec, now] of cases) {
    const f = monthFigures(txs, rec, 0, now, 0);
    const h = headlineOf(f, now);
    assert.equal(f.most, Math.max(0, Math.round(h.amount * 100) / 100), `${name}: most ${f.most}, Left to spend ${h.amount}`);
    assert.equal(h.amount, Math.min(f.left, f.available), name);
  }
});

test("J-5 the graph: regular pay arrives on its day, one-off income entered ahead never does until received", () => {
  // Pay 1,000 every other Tuesday (Dec 1 and 15 ticked; Dec 29 to come),
  // rent 900 on Dec 20 (paid), 300 of one-off income entered Dec 10 for
  // Dec 22, not confirmed. Read on Dec 16. Each coming day equals Today on
  // that day with the Dec 29 pay ticked at the start of its day and the 300
  // never confirmed.
  setIncomeConfirmedFrom(noon(20, 10));
  const tpl = payTemplate();
  const rentT = { id: "rent", type: "expense", amount: 900, name: "rent", category: "Bills", frequency: "monthly", startDate: noon(20, 10), createdAt: noon(20, 10), isActive: true, userId: "u" };
  const tick = (day: number, made = noon(day)) =>
    entry("income", 1000, noon(day), { recurringTransactionId: "pay", scheduledFor: noon(day), paidByCheck: true, occurrenceKey: `2026-12-${String(day).padStart(2, "0")}`, createdAt: made, isManual: false });
  const gift = entry("income", 300, noon(22), { createdAt: noon(10), category: "Other Income" });
  const txs = [tick(1), tick(15), entry("expense", 900, noon(20), { recurringTransactionId: "rent", scheduledFor: noon(20), paidByCheck: true, occurrenceKey: "2026-12-20", createdAt: noon(16) }), gift, entry("expense", 400, noon(16))];
  const rec = [tpl, rentT];
  const now = clock(16, 9);
  const f = monthFigures(txs, rec, 0, now, 0);
  const days = graphDays(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, f.carry, 31, undefined, f.later, f.card, monthOnDaysFor(txs, rec, 0, now, 0));
  const shownOn = (list: any[], at: Date) => {
    const g = monthFigures(list, rec, 0, at, 0);
    const t = g.today;
    if (t?.held && t.held.inHand <= 0) return t.held.short > 0 ? -t.held.short : 0;
    return dayShownOf(t, g.left, g.saving).amount;
  };
  let differs = false;
  for (const d of days.filter((x: any) => new Date(x.date).getDate() > 16)) {
    const day = new Date(d.date).getDate();
    const world = day >= 29 ? [...txs, tick(29, new Date(2026, 11, 29, 0).getTime())] : txs;
    assert.equal(d.amount, shownOn(world, clock(day, 0)), `Dec ${day}`);
    const received = world.map((tx) => (tx === gift ? { ...tx, paidByCheck: true } : tx));
    if (day >= 22 && shownOn(received, clock(day, 0)) !== d.amount) differs = true;
  }
  assert.ok(differs, "had the 300 been assumed, the graph would read differently: it is not assumed");
});
