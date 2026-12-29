// Regression tests of stage customer-fix-1 (docs/money-rules/fixlog-R2-customer-fix-1.md):
// the cases next to the customer audit's own (tests/regressionsCustomers.test.mts)
// that its fixes touch, worked by hand in whole minor units from
// docs/money-rules/README.md.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsCustomerFix.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, appTodayAmount, buildAppState, readTime } from "./money/toApp.ts";
import type { Moment, Scenario } from "./money/types.ts";
import { numbersAt } from "./money/model.ts";
import { numbersAt2 } from "./money/model2.ts";
import { explainToday } from "../src/services/explainToday.ts";
import { carryParts, jarHeldNow, monthFigures } from "../src/services/monthSummary.ts";
import { carryOf } from "../src/services/savings.ts";
import { carryStartOf, monthIndexOf, setRolloverFrom } from "../src/services/savingsPlan.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";

afterEach(() => {
  setIncomeConfirmedFrom(null);
  setRolloverFrom(null);
  process.env.TZ = "America/New_York";
});

const usd = (s: Partial<Scenario>): Scenario => ({
  seed: 0,
  index: 0,
  currency: { code: "USD", digits: 2 },
  start: { day: "2027-03-01", minute: 540 },
  openingBalance: 0,
  goal: 0,
  pay: [],
  bills: [],
  events: [],
  checkDays: [],
  ...s,
});

/** How Today with the inputs HowTodayScreen gets from useBudgetMonth, in minor units. */
const howToday = (s: Scenario, m: Moment) => {
  const st = buildAppState(s, m);
  const unit = 10 ** s.currency.digits;
  const now = new Date(readTime(m));
  const carried = carryOf(st.transactions, st.recurringTransactions, st.plan.saving, carryStartOf(st.plan, now), monthIndexOf(now), now);
  const fig = monthFigures(st.transactions, st.recurringTransactions, st.plan.saving, now, carried);
  const how = explainToday(fig.today, {
    income: fig.month.income,
    expenses: fig.month.expenses,
    setAside: fig.saving,
    behind: carryParts(fig.month.income, fig.month.expenses, carried as any, now).rollover,
    now,
    carried: carried as any,
    owed: fig.card,
    held: jarHeldNow(st.transactions, fig.month.income, fig.month.expenses, now, carried as any),
  })!;
  const c = (x: number) => Math.round(Number((x * unit).toFixed(4)));
  return {
    today: fig.today,
    kind: how.have.kind,
    untilPay: how.have.untilPay,
    total: c(how.have.total),
    lines: how.have.lines.reduce((sum, line) => sum + c(line.amount), 0),
    spent: c(how.today.spent),
    share: c(how.today.share),
    fromEarlier: c(how.today.fromEarlier),
    left: c(how.today.left),
  };
};

const pick3 = (n: { B: number; L: number; A: number }) => ({ B: n.B, L: n.L, A: n.A });

test("CF1-1: no repeating pay, the month over and the money short deeper still: How Today totals A, Today's shortfall, with P and the run-out day (README D4, §4.2; CUST-2's other branch)", () => {
  // USD, New York. Set up Wed Mar 10 2027 09:00 with 1,000.00; no pay; Rent
  // 600.00 on the 20th (not autopay). Mar 10 10:00: 500.00 spent.
  // Mar 10 12:00:
  //   B = 100,000 - 50,000 = 50,000.
  //   L = 50,000 - 60,000 (Mar 20 rent) = -10,000: over by 100.00.
  //   No repeating pay. P-5 (the user's decision of 2026-12-21; was D23's
  //   13 rents to Apr 2028, A -730,000): Π = Mar 10 .. Apr 10 = P holds the
  //   Mar 20 rent only: A = 50,000 - 60,000 = -10,000 = L, no deeper than
  //   "over by 100.00", so Today shows the month (README §4.2).
  const rent = { id: "rent", name: "Rent", amount: 60000, rhythm: { kind: "monthly" as const, day: 20 }, autoPay: false, amountVaries: false, from: "2027-03-10" };
  const spend = { at: { day: "2027-03-10", minute: 600 }, enteredAt: { day: "2027-03-10", minute: 600 }, body: { type: "spend" as const, amount: 50000, name: "Groceries", category: "Food", method: "manual" as const } };
  const m = { day: "2027-03-10", minute: 720 };
  const plain = usd({ start: { day: "2027-03-10", minute: 540 }, openingBalance: 100000, bills: [rent], events: [spend] });
  assert.deepEqual(pick3(appNumbersAt(buildAppState(plain, m), m)), { B: 50000, L: -10000, A: -10000 });
  assert.deepEqual(pick3(numbersAt(plain, m)), { B: 50000, L: -10000, A: -10000 }, "model.ts");
  assert.deepEqual(pick3(numbersAt2(plain, m)), { B: 50000, L: -10000, A: -10000 }, "model2.ts");
  assert.equal(appTodayAmount(buildAppState(plain, m), m).kind, "month");
  // The branch (P-5 keeps it reachable): add a Car loan of 500.00 on the
  // 5th from Mar 10, so its first payment, Apr 5, is inside Π but after the
  // month: L is still -10,000; A = 50,000 - 60,000 - 50,000 = -60,000:
  //   short 600.00 until Apr 10 (P), deeper than "over by 100.00", so
  //   Today shows it (README §4.2). D4: How Today's total = min(A, L) =
  //   -60,000, Today's shortfall. Run-out: cash(Mar 20) = 50,000 - 60,000
  //   < 0: Mar 20, Rent.
  const car = { id: "car", name: "Car", amount: 50000, rhythm: { kind: "monthly" as const, day: 5 }, autoPay: false, amountVaries: false, from: "2027-03-10" };
  const s = usd({ start: { day: "2027-03-10", minute: 540 }, openingBalance: 100000, bills: [rent, car], events: [spend] });
  const n = appNumbersAt(buildAppState(s, m), m);
  assert.deepEqual({ B: n.B, L: n.L, A: n.A }, { B: 50000, L: -10000, A: -60000 });
  assert.deepEqual({ A: numbersAt(s, m).A, L: numbersAt(s, m).L }, { A: -60000, L: -10000 }, "model.ts");
  assert.deepEqual({ A: numbersAt2(s, m).A, L: numbersAt2(s, m).L }, { A: -60000, L: -10000 }, "model2.ts");
  const today = appTodayAmount(buildAppState(s, m), m);
  assert.deepEqual({ kind: today.kind, amount: today.amount }, { kind: "short", amount: -60000 });
  const how = howToday(s, m);
  assert.equal(how.kind, "hand");
  // No pay is coming: the month's wording ("Left this month"), never
  // "until payday ... more comes in on payday".
  assert.equal(how.untilPay, false);
  assert.equal(how.total, -60000, "How Today's total = min(A, L) = A");
  assert.equal(how.lines, how.total, "its lines add up");
  // useBudgetMonth's "until <date>" and How Today's "Money runs out".
  const basis = how.today!.basis as { until?: number; runsOut?: { date: number; name: string | null } | null };
  assert.equal(basis.until, new Date(2027, 3, 10).getTime(), "P = Apr 10, the planning period's end (P-5)");
  assert.equal(basis.runsOut?.date, new Date(2027, 2, 20).getTime());
  assert.equal(basis.runsOut?.name, "Rent");
});

test("CF1-2: older card debt set in the middle of a pay period is not today's spending: it comes off what earlier days left (README §3 ruling 'not spending', §5.1; CUST-1 mid-run)", () => {
  // USD, New York. Set up Mon Mar 1 2027 09:00 with 3,000.00; pay 1,000.00
  // every two weeks from Fri Mar 12 (direct deposit); no bills, no goal.
  // Nothing is spent. Fri Mar 5 10:00: the card is set to 200.00 owed
  // (older card debt: it lowers L and A, and is not spending).
  //   The run starts Mar 1 (day 0); P = Mar 12; E_min = Apr 12; cash(t)
  //   only rises after today, so H = Apr 13. cash(t), in cents, from day 0:
  //   300,000 to Mar 11, 400,000 Mar 12-25, 500,000 Mar 26-Apr 8, 600,000
  //   Apr 9-12. s = min(300,000/11, 400,000/25, 500,000/39, 600,000/43)
  //   = 500,000/39 = 12,820.51...; day 0's amount = 500,000 - 38s = s.
  //   Mar 5 (day 4), before the set: 5s = 64,102.56 (each quiet day
  //   rolls in whole). The set is less money that day (as a balance below
  //   the entries): 64,102.56 - 20,000 = 44,102.56, still above s, so no
  //   re-spread. Today = 44,103 (half away from zero), and How Today says
  //   nothing was spent today: share 12,821 + from earlier 31,282 = 44,103.
  //   (Month plan: (500,000 - 20,000 + ... ) is higher; A = 280,000.)
  const s = usd({
    openingBalance: 300000,
    pay: [{ id: "pay", name: "Paycheck", amount: 100000, rhythm: { kind: "biweekly", start: "2027-03-12" }, directDeposit: true, from: "2027-03-01" }],
    events: [{ at: { day: "2027-03-05", minute: 600 }, enteredAt: { day: "2027-03-05", minute: 600 }, body: { type: "cardSet", owed: 20000 } }],
  });
  const m = { day: "2027-03-05", minute: 720 };
  const st = buildAppState(s, m);
  const n = appNumbersAt(st, m);
  assert.deepEqual({ B: n.B, C: n.C, A: n.A }, { B: 300000, C: 20000, A: 280000 });
  const today = appTodayAmount(st, m);
  assert.deepEqual({ kind: today.kind, amount: today.amount }, { kind: "today", amount: 44103 });
  const how = howToday(s, m);
  assert.equal(how.spent, 0, "How Today: nothing was spent today");
  assert.equal(how.untilPay, how.kind === "hand", "pay is coming: 'until payday' whenever the money until payday is shown");
  assert.equal(how.left, 44103);
  assert.equal(how.share + how.fromEarlier, how.left, "its share + what earlier days left");
});
