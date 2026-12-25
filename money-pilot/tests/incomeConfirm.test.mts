// Expected and received income: repeating pay is part of the plan until it
// is marked as received, and history from before that was so is left as it
// was. Run with: npm test
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  dayHasCome,
  isExpectedIncome,
  isLateIncome,
  setIncomeConfirmedFrom,
} from "../src/services/recurring";
import {
  balanceByEntries,
  cashInHand,
  monthFigures,
  summarizeMonth,
} from "../src/services/monthSummary";
import { carryInto } from "../src/services/savings";
import { budgetStatusOf } from "../src/services/budgetStatus";
import { planCheckIns } from "../src/services/checkIn";
import { entriesToExport } from "../src/services/exportData";

afterEach(() => setIncomeConfirmedFrom(null));

const DEC = 11;
const noon = (day: number, month = DEC, year = 2026) =>
  new Date(year, month, day, 12).getTime();
const clock = (day: number, hour = 10, month = DEC, year = 2026) =>
  new Date(year, month, day, hour);

let nextId = 1;
/** Pay every two weeks: December 2026 has the 4th and the 18th. */
const paycheck = (amount = 1000, extra: any = {}) => ({
  id: `pay${nextId++}`,
  type: "income",
  name: "Salary",
  amount,
  category: "Salary",
  frequency: "biweekly",
  everyDays: 14,
  startDate: noon(6, 10), // Friday 6 November 2026
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
  ...extra,
});
/** What ticking a paycheck saves. */
const ticked = (template: any, day: string, date: number, amount = template.amount) => ({
  id: `t${nextId++}`,
  type: "income",
  amount,
  description: template.name,
  category: template.category,
  date,
  userId: "u",
  recurringTransactionId: template.id,
  occurrenceKey: day,
  paidByCheck: true,
  isManual: true,
  createdAt: date,
});
const spend = (amount: number, day: number) => ({
  id: `s${nextId++}`,
  type: "expense",
  amount,
  description: "x",
  date: noon(day),
  createdAt: noon(day),
  userId: "u",
});
/** The changeover happened before December began. */
const confirmFromNovember = () => setIncomeConfirmedFrom(noon(20, 10));

const december = (transactions: any[], recurring: any[]) =>
  summarizeMonth(transactions, recurring, 2026, DEC);

test("a budget with no changeover date behaves as it always has", () => {
  const pay = paycheck();
  const { income, expenses } = december([], [pay]);
  // The 10th: the pay of the 4th counts, by its date alone.
  assert.equal(balanceByEntries(income, expenses, clock(10)), 1000);
  assert.ok(!income.some((tx) => tx.awaitsConfirming));
});

test("after the changeover, pay counts only once it is marked as received", () => {
  confirmFromNovember();
  const pay = paycheck();
  const { income, expenses, totalIncome } = december([], [pay]);
  const now = clock(10);
  // Both paychecks are in the month's plan...
  assert.equal(totalIncome, 2000);
  // ...and neither is money in hand: the 4th has not been confirmed.
  assert.equal(balanceByEntries(income, expenses, now), 0);
  const fourth = income.find((tx) => tx.occurrenceKey === "2026-12-04");
  assert.ok(isExpectedIncome(fourth, now));
  assert.ok(isLateIncome(fourth, now));

  // Ticked: it is received.
  const after = december([ticked(pay, "2026-12-04", noon(10))], [pay]);
  assert.equal(balanceByEntries(after.income, after.expenses, now), 1000);
  assert.equal(after.totalIncome, 2000, "the plan is the same either way");
});

test("income from before the changeover is not reinterpreted", () => {
  // The budget changed over on 10 December; the pay of the 4th had already
  // been counted by its date and stays counted. The pay of the 18th waits.
  setIncomeConfirmedFrom(new Date(2026, DEC, 10, 15).getTime());
  const pay = paycheck();
  const { income, expenses } = december([], [pay]);
  assert.equal(balanceByEntries(income, expenses, clock(12)), 1000);
  assert.equal(balanceByEntries(income, expenses, clock(20)), 1000, "the 18th is not counted unconfirmed");
  const fourth = income.find((tx) => tx.occurrenceKey === "2026-12-04");
  const eighteenth = income.find((tx) => tx.occurrenceKey === "2026-12-18");
  assert.ok(!fourth.awaitsConfirming);
  assert.ok(eighteenth.awaitsConfirming);
  // Earlier months are untouched too.
  const november = summarizeMonth([], [pay], 2026, 10);
  assert.ok(!november.income.some((tx) => tx.awaitsConfirming));
});

test("pay added after the changeover is ticked from the month it was added in", () => {
  // The budget changed over on 10 December. A paycheck added on the 12th,
  // with paydays on 4 and 18 December and back into November.
  setIncomeConfirmedFrom(new Date(2026, DEC, 10, 15).getTime());
  const pay = paycheck(1000, { createdAt: noon(12) });
  const { income, expenses } = december([], [pay]);
  const fourth = income.find((tx) => tx.occurrenceKey === "2026-12-04");
  // The 4th has a circle to tick, and is not money in hand until it is.
  assert.ok(fourth.awaitsConfirming);
  assert.equal(balanceByEntries(income, expenses, clock(12)), 0);
  const after = december([ticked(pay, "2026-12-04", noon(12))], [pay]);
  assert.equal(balanceByEntries(after.income, after.expenses, clock(12)), 1000);
  // The month before it was added stays as history.
  const november = summarizeMonth([], [pay], 2026, 10);
  assert.ok(!november.income.some((tx) => tx.awaitsConfirming));
});

test("a delayed paycheck: today's amount stays held to what is really in hand", () => {
  confirmFromNovember();
  const pay = paycheck();
  const first = ticked(pay, "2026-12-04", noon(4));
  // The 20th: the pay of the 18th has not arrived and is not ticked.
  const now = clock(20);
  const late = monthFigures([first, spend(400, 10)], [pay], 0, now);
  const waiting = late.today!.waiting!;
  assert.ok(waiting, "still waiting for the pay");
  assert.equal(waiting.late, true);
  assert.equal(waiting.received, 1000);
  assert.equal(waiting.inHand, 600, "only the first paycheck, less what was spent");
  assert.ok(late.today!.perDay <= 600 + 0.001, "never more than is in hand");
  // Late pay never sets payday (D1): money in hand runs to the next
  // on-time payday, Jan 1.
  assert.equal(new Date(waiting.until).getTime(), new Date(2027, 0, 1).getTime());

  // Had it simply been assumed to arrive on its day (the old behaviour),
  // the second 1000 would have been called money in hand.
  setIncomeConfirmedFrom(null);
  const assumed = monthFigures([first, spend(400, 10)], [pay], 0, now);
  // (Protection then runs to January's first payday, D2.)
  assert.equal(assumed.today!.waiting!.late, false);
  assert.ok(assumed.today!.perDay > late.today!.perDay);
});

test("a paycheck that arrives early counts from the day it is ticked", () => {
  confirmFromNovember();
  const pay = paycheck();
  const first = ticked(pay, "2026-12-04", noon(4));
  const early = ticked(pay, "2026-12-18", noon(16));
  const { income, expenses } = december([first, early], [pay]);
  const now = clock(16);
  assert.equal(balanceByEntries(income, expenses, now), 2000);
  assert.equal(cashInHand(income, expenses, now), null, "nothing more to wait for");
  // Not counted twice: the occurrence it settled is gone.
  assert.equal(income.length, 2);
});

test("a partial paycheck counts for what arrived", () => {
  confirmFromNovember();
  const pay = paycheck();
  const partial = ticked(pay, "2026-12-04", noon(4), 650);
  const { income, expenses, totalIncome } = december([partial], [pay]);
  assert.equal(balanceByEntries(income, expenses, clock(10)), 650);
  assert.equal(totalIncome, 1650, "the month's plan follows what really came in");
});

test("a missed paycheck never becomes savings", () => {
  confirmFromNovember();
  const pay = paycheck();
  // December: the first paycheck was ticked, the second never came and was
  // never ticked. 300 was spent.
  const first = ticked(pay, "2026-12-04", noon(4));
  const entries = [first, spend(300, 12)];
  const january = new Date(2027, 0, 5, 10);
  const carryStart = 2026 * 12 + DEC;
  assert.equal(carryInto(entries, [pay], carryStart, 2027 * 12, january), 700);

  // Without confirmation the unarrived 1000 would have been counted.
  setIncomeConfirmedFrom(null);
  assert.equal(carryInto(entries, [pay], carryStart, 2027 * 12, january), 1700);
});

test("the monthly saving is shared out by pay received, not pay assumed", () => {
  confirmFromNovember();
  const pay = paycheck();
  const first = ticked(pay, "2026-12-04", noon(4));
  const now = clock(20);
  const { today, saving } = monthFigures([first], [pay], 200, now);
  assert.equal(saving, 200);
  // Round 4 decision 2 (the user's, 2026-12-24; r4-1): on Dec 20 the
  // month's second pay (Dec 18) is overdue, so it is no longer in the
  // month's pay: the saving (200) is kept back from the pay received, all
  // of it (it was half, 100, while the late pay still counted). Still kept
  // back from pay received only, never from pay assumed.
  assert.equal(today!.waiting!.saving, 200);
  assert.equal(today!.waiting!.inHand, 800);
});

test("reminders and the widget read the same figures", () => {
  confirmFromNovember();
  const pay = paycheck();
  const first = ticked(pay, "2026-12-04", noon(4));
  const now = clock(20);
  const figures = monthFigures([first, spend(400, 10)], [pay], 0, now);
  const status = budgetStatusOf([first, spend(400, 10)], [pay], 0, now);
  assert.equal(status.untilPayday!.amount, figures.today!.waiting!.inHand);
  // Late pay is not said to be coming "on" a day that has gone: the
  // next on-time payday, Jan 1 (D1).
  assert.equal(new Date(status.untilPayday!.date).getTime(), new Date(2027, 0, 1).getTime());
  assert.equal(status.todayAmount, Math.round(figures.today!.left * 100) / 100);
});

test("the payday notification asks for pay to be marked, and does not count it", () => {
  confirmFromNovember();
  const pay = paycheck();
  const first = ticked(pay, "2026-12-04", noon(4));
  const words = {
    money: (amount: number) => `$${amount.toFixed(2)}`,
    day: (timestamp: number) => `d${new Date(timestamp).getDate()}`,
    title: "Morning",
    paydayTitle: "Payday",
    headsUpTitle: "Heads-up",
    today: (amount: string) => `Spend ${amount}.`,
    todayCarried: (amount: string) => `Spend ${amount}.`,
    estimate: (amount: string) => `Estimate ${amount}.`,
    untilPayday: (amount: string, day: string) => `Have ${amount} until ${day}.`,
    nothingToday: "Nothing today.",
    over: (amount: string) => `Over ${amount}.`,
    intoSavings: (amount: string) => `Savings ${amount}.`,
    payday: (name: string, amount: string) => `${name} ${amount} now counts.`,
    paydayConfirm: (name: string, amount: string) => `${name} ${amount} planned, tick it.`,
    paydayToday: (amount: string) => `With it ${amount}.`,
    privateToday: "Private today.",
    privateHeadsUp: "Private heads-up.",
    privatePayday: "Private payday.",
  };
  const mornings = planCheckIns({
    transactions: [first],
    recurringTransactions: [pay],
    goal: 0,
    now: new Date(2026, DEC, 17, 9),
    hour: 8,
    minute: 0,
    daily: true,
    payday: true,
    words,
  });
  const payday = mornings.find((morning) => morning.day === 18)!;
  assert.ok(payday.payday);
  assert.match(payday.body, /planned, tick it\./);
  assert.doesNotMatch(payday.body, /now counts|With it/);
});

test("an export lists income that arrived, not pay still expected", () => {
  confirmFromNovember();
  const pay = paycheck();
  const first = ticked(pay, "2026-12-04", noon(4));
  const rows = entriesToExport([first], [pay], clock(20).getTime());
  const december = rows.filter(
    (row) => row.type === "income" && new Date(row.date).getMonth() === DEC
  );
  assert.equal(december.length, 1);
  assert.equal(december[0].id, first.id);
});

test("pay on direct deposit counts on its day without being ticked", () => {
  confirmFromNovember();
  const pay = paycheck(1000, { autoPay: true });
  const { income, expenses } = december([], [pay]);
  const now = clock(10);
  const fourth = income.find((tx) => tx.date === noon(4));
  const eighteenth = income.find((tx) => tx.date === noon(18));
  assert.ok(fourth && eighteenth);
  assert.ok(!fourth.awaitsConfirming);
  // The 4th has come: it is money in hand. The 18th has not.
  assert.ok(!isExpectedIncome(fourth, now));
  assert.ok(isExpectedIncome(eighteenth, now));
  assert.equal(balanceByEntries(income, expenses, now), 1000);
});

test("switching direct deposit off does not undo pay it had already counted", async () => {
  const { withAutoPay, autoPayOn } = await import("../src/services/recurring");
  confirmFromNovember();
  const pay = paycheck(1000, { autoPay: true });
  // The 18th did not arrive: switched off from that occurrence on.
  const off = withAutoPay(pay, false, noon(18));
  assert.equal(off.autoPay, false);
  assert.ok(autoPayOn(off, noon(4)), "the 4th stays automatic");
  assert.ok(!autoPayOn(off, noon(18)), "the 18th is now ticked by hand");

  const { income, expenses } = december([], [off]);
  const now = clock(20);
  const fourth = income.find((tx) => tx.date === noon(4));
  const eighteenth = income.find((tx) => tx.date === noon(18));
  assert.ok(!fourth.awaitsConfirming);
  assert.ok(eighteenth.awaitsConfirming);
  assert.equal(balanceByEntries(income, expenses, now), 1000);

  // November, counted automatically at the time, is not reinterpreted.
  const november = summarizeMonth([], [off], 2026, 10);
  assert.ok(!november.income.some((tx) => tx.awaitsConfirming));
});

test("switching direct deposit on does not count pay missed before that day", async () => {
  const { withAutoPay, autoPayOn } = await import("../src/services/recurring");
  confirmFromNovember();
  const on = withAutoPay(paycheck(), true, noon(10));
  assert.ok(!autoPayOn(on, noon(4)), "the 4th still waits to be ticked");
  assert.ok(autoPayOn(on, noon(18)));
  // Off again later, then on: both earlier periods are remembered.
  const offAgain = withAutoPay(on, false, noon(20));
  assert.ok(autoPayOn(offAgain, noon(18)));
  assert.ok(!autoPayOn(offAgain, noon(25)));
  const onAgain = withAutoPay(offAgain, true, noon(28));
  assert.ok(autoPayOn(onAgain, noon(18)));
  assert.ok(!autoPayOn(onAgain, noon(25)));
  assert.ok(autoPayOn(onAgain, noon(29)));
});

test("pay ticked in the morning has arrived: it leaves Coming up at once", () => {
  // Ticking dates the pay noon today; at 9 am that is still hours away.
  const morning = new Date(2026, 11, 16, 9);
  const tickedAtNoon = { type: "income", date: new Date(2026, 11, 16, 12).getTime() };
  assert.equal(dayHasCome(tickedAtNoon, morning), true);
  // Tomorrow's pay has not.
  const tomorrow = { type: "income", date: new Date(2026, 11, 17, 12).getTime() };
  assert.equal(dayHasCome(tomorrow, morning), false);
  // Late at night today, still today.
  assert.equal(dayHasCome(tickedAtNoon, new Date(2026, 11, 16, 23, 59)), true);
});
