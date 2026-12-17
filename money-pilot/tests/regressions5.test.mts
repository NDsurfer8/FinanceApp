// Regression tests for bugs MR-37 to MR-45 of docs/money-rules/bugs.md,
// checked against the money rules in docs/money-rules/README.md (v3).
// Each test says what must be true and works the expected figure out by
// hand in the comments (amounts in whole minor units: cents, or yen).
//
// Until a bug is fixed its test is marked "todo", so `npm test` stays
// green. To see which still fail:
//   REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressions5.test.mts
//
// Where a fix needs a pure function that does not exist yet, the test
// imports it inside the test (await import(...)), so this file still loads;
// the comment above the test names the export it expects.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  balanceByEntries,
  monthFigures,
  summarizeMonth,
} from "../src/services/monthSummary.ts";
import { planCorrection } from "../src/services/correction.ts";
import { carryInto } from "../src/services/savings.ts";
import { affordCheck } from "../src/services/afford.ts";
import { cardOwed } from "../src/services/creditCard.ts";
import { dayReader } from "../src/services/monthDays.ts";
import { explainToday } from "../src/services/explainToday.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setActiveCurrency } from "../src/utils/money.ts";

afterEach(() => {
  setIncomeConfirmedFrom(null);
  setActiveCurrency("USD", "en-US");
});

const NOV = 10;
const DEC = 11;
const noon = (day: number, month = DEC, year = 2026) => new Date(year, month, day, 12).getTime();
const at = (day: number, hour: number, minute = 0, month = DEC) =>
  new Date(2026, month, day, hour, minute);
/** Whole cents, so floating-point slivers never decide a test. */
const cents = (value: number) => Math.round(value * 100);

let n = 1;
/** An entry as Quick add / Add transaction saves it. */
const entry = (type: "income" | "expense", amount: number, date: number, extra: any = {}) => ({
  id: `r5-${n++}`,
  type,
  amount,
  date,
  createdAt: date - 3600000,
  description: "x",
  category: "Other",
  userId: "u",
  isManual: true,
  ...extra,
});
/** A repeating bill or pay, as the Plan tab saves it. */
const repeating = (id: string, type: "income" | "expense", amount: number, name: string, start: number, extra: any = {}) => ({
  id,
  type,
  amount,
  name,
  category: type === "income" ? "Salary" : "Other",
  frequency: "monthly",
  startDate: start,
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
  ...extra,
});
/** What ticking a repeating item saves (see useBillPayment). */
const tick = (template: any, due: number, on: number, amount = template.amount) => ({
  id: `tick-${template.id}-${on}`,
  type: template.type,
  amount,
  description: template.name,
  category: template.category,
  date: on,
  scheduledFor: due,
  userId: "u",
  recurringTransactionId: template.id,
  isManual: true,
  paidByCheck: true,
  createdAt: on + 3600000,
});

// ---------------------------------------------------------------- MR-37

// README §2.1: every amount is a whole number of the currency's minor unit,
// and sums are exact. After a switch to a currency with fewer decimals the
// entries are shown rounded one by one (0.50 shows as ¥1), so the month's
// total must be the sum of those rows, as the export already adds them.
test("MR-37: after a switch to yen, the month's total is the sum of the rows as shown (3 × ¥1 = ¥3, not ¥2)", { todo: process.env.REGRESSION_STRICT ? undefined : "MR-37: not fixed yet" }, () => {
  const txs = [
    entry("expense", 0.5, noon(2)),
    entry("expense", 0.5, noon(3)),
    entry("expense", 0.5, noon(4)),
  ];
  setActiveCurrency("JPY", "ja-JP");
  // Each row: 0.50 rounded half away from zero to whole yen = ¥1.
  // Rows add up to 1 + 1 + 1 = ¥3. Adding first and rounding after gives
  // round(1.5) = ¥2, which matches neither the rows nor the export (¥3).
  const month = summarizeMonth(txs, [], 2026, DEC);
  assert.equal(month.totalExpenses, 3, "total of the rows as shown");
  assert.equal(month.spent, 3, "Spent agrees with the rows");
});

// ---------------------------------------------------------------- MR-38

// Shared budget, README §2.3 and D11: a balance correction sets the bank
// figure to the typed balance. Two phones that each save a balance before
// seeing the other's must not add their corrections together: the newest
// balance of the month (by createdAt) is the one that counts.
test("MR-38: two partners typing the same balance at once give that balance, not twice the correction", { todo: process.env.REGRESSION_STRICT ? undefined : "MR-38: not fixed yet" }, () => {
  const pay = entry("income", 2500, noon(1), { description: "Pay" });
  // Each phone sees only the pay: entries say 2,500, the bank says 2,400,
  // so each saves a −100 "Spending not tracked".
  const fromPhone = (when: Date, id: string) => {
    const plan = planCorrection({ transactions: [pay], recurringTransactions: [], goal: 0, now: when, balance: 2400, uid: "u" });
    return { ...plan.entry, id };
  };
  const first = fromPhone(at(10, 10, 0), "bal-a");
  const second = fromPhone(at(10, 10, 5), "bal-b");
  assert.equal(first.type, "expense");
  assert.equal(first.amount, 100);
  const both = [pay, first, second];
  const now = at(10, 15);
  const month = summarizeMonth(both, [], 2026, DEC);
  // Newest correction only: 250,000 − 10,000 = 240,000 cents = 2,400.
  // (Both added: 250,000 − 20,000 = 230,000 = 2,300, a bank figure nobody typed.)
  assert.equal(balanceByEntries(month.income, month.expenses, now), 2400, "bank figure");
  assert.equal(monthFigures(both, [], 0, now).left, 2400, "Left to spend this month");
});

// ---------------------------------------------------------------- MR-39

// README §3 and §4.2 (D3, D9): protected savings S are never cash, and a
// take-out can only release what savings really hold. Here November's
// leftover is taken out, and then a forgotten November expense is entered,
// so the take-out was bigger than savings turned out to be. The bank holds
// 2,000 and nothing more is coming: today's money must not be more.
test("MR-39: a take-out that savings could not cover (back-dated expense) is not spendable: Dec 31 offers the 2,000 in the bank, not 2,500", { todo: process.env.REGRESSION_STRICT ? undefined : "MR-39: not fixed yet" }, () => {
  const plan = { [String(2026 * 12 + NOV)]: { amount: 500, seq: 1 }, [String(2026 * 12 + DEC)]: { amount: 0, seq: 2 } };
  const txs = [
    entry("income", 3000, noon(1, NOV)),
    entry("expense", 2500, noon(10, NOV)),
    entry("income", 2000, noon(1), { description: "Pay" }),
    // Dec 5: November's 500 taken out of savings.
    entry("income", 500, noon(5), { fromSavings: true, category: "Savings", description: "Taken out of savings" }),
    // Dec 10: a forgotten November purchase, dated Nov 20.
    entry("expense", 500, noon(20, NOV), { createdAt: noon(10) }),
  ];
  const now = at(31, 12);
  const carried = carryInto(txs, [], 2026 * 12 + NOV, 2026 * 12 + DEC, now);
  // November: 300,000 − 250,000 − 50,000 = 0 left; kept 0, so S from
  // November is 0, and Moved = −50,000: S = −50,000.
  assert.equal(carried, 0);
  // Bank B: Nov 0, Dec +200,000 = 200,000 (moves don't change the bank).
  // A = B − SaveHeld 0 − card 0 − max(S, 0) 0 = 200,000. Dec 31 is the last
  // day, so today's amount = min(L, A) ≤ 200,000 = 2,000.00.
  // (Today's code: L = 200,000 + 50,000 take-out = 250,000, all offered.)
  const today = monthFigures(txs, [], plan, now, carried).today;
  assert.ok(today, "a figure for today");
  assert.equal(cents(today!.left), 200000, "today's left on Dec 31");
});

// ---------------------------------------------------------------- MR-40

// README §6: most = max(0, min(L, A)) exactly, in minor units. A price of
// exactly `most` is "Yes, if you go easier" (it leaves 0 a day).
test("MR-40: Can I afford it's 'most' is exactly what is left (2,100.00, not 2,099.70)", { todo: process.env.REGRESSION_STRICT ? undefined : "MR-40: not fixed yet" }, () => {
  const txs = [entry("income", 3100, noon(1), { description: "Pay" })];
  const rent = repeating("rent", "expense", 1000, "Rent", noon(1), { createdAt: at(1, 8).getTime() });
  const now = at(1, 10);
  // L = 310,000 − 100,000 rent = 210,000. No repeating pay, so P = Jan 1 and
  // A = min over Dec 1–31 of cash(t) = 310,000 − 100,000 = 210,000.
  // most = min(210,000, 210,000) = 210,000 = 2,100.00.
  assert.equal(monthFigures(txs, [rent], 0, now).left, 2100);
  const tooMuch = affordCheck(txs, [rent], 0, now, 2100.01) as any;
  assert.equal(tooMuch?.kind, "no");
  assert.equal(cents(tooMuch.most), 210000, "most");
  const exactly = affordCheck(txs, [rent], 0, now, 2100) as any;
  assert.equal(exactly?.kind, "spread", "a price of exactly `most` fits if you go easier");
});

// ---------------------------------------------------------------- MR-41

// README §5.2 rules 5–6 and §7 (E48): money that comes in is shared from its
// own day on; only a received paycheck starts a new run, carrying in what
// the last run left. Pay A (1,400) is due Dec 16 and 4,800 lands that day.
// Ticked as Pay A, Today is 279 + 4,800 ÷ 14 = 621.86. Typed as a new income
// with Pay A left open, Today must never be more than that: the month plan's
// rollover, built from pay that never arrived, must not be released at once.
test("MR-41: 4,800 typed by hand on a late payday doesn't release built-up rollover: Today ≤ 621.86 (the ticked figure)", { todo: process.env.REGRESSION_STRICT ? undefined : "MR-41: not fixed yet" }, () => {
  setIncomeConfirmedFrom(noon(20, NOV));
  const setUp = at(10, 9).getTime();
  const payA = repeating("payA", "income", 1400, "Pay A", noon(16), { createdAt: setUp });
  const payB = repeating("payB", "income", 1400, "Pay B", noon(30), { createdAt: setUp });
  const recurring = [payA, payB];
  const balance = {
    ...planCorrection({ transactions: [], recurringTransactions: recurring, goal: 0, now: at(10, 9, 5), balance: 279, uid: "u" }).entry,
    id: "balance",
  };
  const now = at(16, 15);
  const ticked = [balance, tick(payA, noon(16), noon(16), 4800)];
  const typed = [balance, entry("income", 4800, noon(16), { description: "Money in", category: "Other Income" })];
  // Ticked: run Dec 10–15 left 27,900 (46.50 a day, unspent), carried in
  // whole; s = 480,000 ÷ 14 days (Dec 16–29) = 34,285.71…;
  // today = 27,900 + 34,285.71… = 62,185.71… → 62,186 = 621.86.
  const tickedToday = monthFigures(ticked, recurring, 0, now).today!;
  assert.ok(cents(tickedToday.left) <= 62186, `ticked: ${tickedToday.left}`);
  // Typed, Pay A still open: under D1 it is not counted, P = Dec 30, and the
  // 4,800 is new money from Dec 16: today = 507,900 ÷ 14 = 36,278.57… →
  // 362.79 (E48). If D10 links it to Pay A, it is the ticked 621.86. Either
  // way never more than the ticked figure. (Today's code: 1,279.68.)
  const typedToday = monthFigures(typed, recurring, 0, now).today!;
  assert.ok(
    cents(typedToday.left) <= cents(tickedToday.left),
    `typed ${typedToday.left} must not exceed ticked ${tickedToday.left}`
  );
});

// ---------------------------------------------------------------- MR-42

// README §5.5: past days are frozen as shown. Pay B (3,000) is due Dec 15
// and is only ticked on Dec 17. The calendar's Dec 15 must keep what Today
// showed on Dec 15, so a day won then is not turned into a day lost later.
test("MR-42: ticking late pay later doesn't rewrite the calendar's day it was due (Dec 15 stays as Today showed it)", { todo: process.env.REGRESSION_STRICT ? undefined : "MR-42: not fixed yet" }, () => {
  setIncomeConfirmedFrom(noon(20, NOV));
  const payA = repeating("payA", "income", 1000, "Pay A", noon(1, NOV), { createdAt: noon(1, NOV) });
  const payB = repeating("payB", "income", 3000, "Pay B", noon(15, NOV), { createdAt: noon(1, NOV) });
  const recurring = [payA, payB];
  const before = [tick(payA, noon(1), noon(1)), entry("expense", 950, noon(15), { createdAt: noon(15) })];
  const after = [...before, tick(payB, noon(15), noon(17))];
  const dec15 = new Date(2026, DEC, 15);
  // What Today showed on the evening of Dec 15, Pay B still unticked.
  const shown = monthFigures(before, recurring, 0, at(15, 22)).today!.perDay;
  const calendarThen = dayReader({ transactions: before, recurringTransactions: recurring, plan: null, carryStart: null, now: at(15, 22) }).read(dec15);
  assert.equal(cents(calendarThen.allowance!), cents(shown), "the calendar on the day matches Today");
  // After the Dec 17 tick the day must read the same. (Today's code: Dec 15
  // showed 100,000 = 1,000.00, all 1,000 in hand, the pay taken as arriving
  // "tomorrow"; the replay instead takes the pay as due Dec 17, a run of
  // Dec 1–16, and reads 100,000 − 100,000 ÷ 16 = 93,750 = 937.50, so the
  // 950 spent turns a day won by 50 into a day lost by 12.50.)
  const calendarLater = dayReader({ transactions: after, recurringTransactions: recurring, plan: null, carryStart: null, now: at(17, 15) }).read(dec15);
  assert.equal(cents(calendarLater.allowance!), cents(shown), "Dec 15 after the late tick");
  assert.equal(cents(calendarLater.leftover!), cents(shown) - 95000, "what Dec 15 left");
});

// ---------------------------------------------------------------- MR-43

// Plan's "Still to pay" band lists the Credit card row under it, so its
// total must include it: Due + max(C, 0) when the card row is shown
// (README §3: Due and C; same fix as MR-61).
// Expects src/services/planFigures.ts export
//   stillToPay(expenses: any[], now: Date, card: { owed: number; inUse: boolean }): number
// = billsStillDue(expenses, now) + (card.inUse ? max(card.owed, 0) : 0),
// for Plan to show instead of useBudgetMonth's unpaidTotal.
test("MR-43: Plan's 'Still to pay' total includes the Credit card row listed under it (1,500 + 120 = 1,620)", { todo: process.env.REGRESSION_STRICT ? undefined : "MR-43: not fixed yet" }, async () => {
  // Starts in December, so no November rent is owed (D8) to muddy the sum.
  const rent = repeating("rent", "expense", 1500, "Rent", noon(20), { createdAt: noon(1) });
  const txs = [
    entry("income", 3000, noon(1), { description: "Pay" }),
    entry("expense", 120, noon(5), { paymentType: "credit", description: "Shoes" }),
  ];
  const now = at(16, 10);
  const month = summarizeMonth(txs, [rent], 2026, DEC);
  const card = cardOwed(txs, [rent], now);
  assert.equal(card.owed, 120);
  assert.equal(card.inUse, true, "the Credit card row is shown");
  const mod: any = await import("../src/services/planFigures.ts").catch(() => ({}));
  assert.equal(typeof mod.stillToPay, "function", "src/services/planFigures.ts exports stillToPay");
  // Rent 150,000 unpaid (due Dec 20) + card 12,000 = 162,000 = 1,620.00.
  assert.equal(cents(mod.stillToPay(month.expenses, now, card)), 162000);
});

// ---------------------------------------------------------------- MR-44

// README §2.3 and §5.2 rule 7: a move into savings comes out of that day's
// amount, labelled "Moved to savings", never "Spent". How Today's day
// lines must show it apart from spending, as Spent does.
// Expects explainToday(...).today to carry the move as its own field,
// `moved` (50 here), with `spent` holding spending only.
test("MR-44: a move into savings shows as 'Moved to savings' in How Today, not as 'Spent today'", { todo: process.env.REGRESSION_STRICT ? undefined : "MR-44: not fixed yet" }, () => {
  const now = at(16, 15);
  const txs = [
    entry("income", 3000, noon(1), { description: "Pay" }),
    entry("expense", 50, now.getTime() - 60000, { toSavings: true, category: "Savings", description: "Moved to savings", createdAt: now.getTime() - 60000 }),
  ];
  const figures = monthFigures(txs, [], 0, now);
  // Spent counts no spending this month.
  assert.equal(figures.month.spent, 0);
  const how = explainToday(figures.today, {
    income: figures.month.income,
    expenses: figures.month.expenses,
    setAside: 0,
    behind: 0,
    now,
  })!;
  // Spent today: 0. Moved to savings today: 5,000 = 50.00. Left today is
  // still the day's amount less the move: share + from earlier − 5,000.
  assert.equal(how.today.spent, 0, "Spent today");
  assert.equal((how.today as any).moved, 50, "Moved to savings today");
  assert.equal(cents(how.today.left), cents(how.today.share) + cents(how.today.fromEarlier) - 5000);
});

// ---------------------------------------------------------------- MR-45

// README §4.1 and P5: a shortfall is never hidden. The Undo line on Update
// balance says what undoing would leave; when that is below zero it must
// use the over/short wording with the amount, never "back to $0.00 left".
// Expects src/services/correction.ts export
//   undoBalanceLine(plan): { key: string; amount: number }
// (plan = planCorrection's result): key "home.catch_up_undo" with
// amount = plan.calculated when it is 0 or more; otherwise an over/short
// key (not "home.catch_up_undo") with amount = −plan.calculated.
test("MR-45: the Undo line says 'over by 300' when undoing the balance leaves the month 300 over, not 'back to $0.00 left'", async () => {
  const pay = entry("income", 1000, noon(1), { description: "Pay" });
  const spend = entry("expense", 1300, noon(5));
  // Dec 10: balance typed as 200. Entries say 1,000 − 1,300 = −300, so the
  // correction is +500.
  const typed = planCorrection({ transactions: [pay, spend], recurringTransactions: [], goal: 0, now: at(10, 10), balance: 200, uid: "u" });
  const balance = { ...typed.entry, id: "balance" };
  assert.equal(balance.type, "income");
  assert.equal(balance.amount, 500);
  const plan = planCorrection({ transactions: [pay, spend, balance], recurringTransactions: [], goal: 0, now: at(16, 10) });
  assert.equal(plan.replaced.length, 1, "a balance was given this month: Undo is shown");
  // Without the balance: 100,000 − 130,000 = −30,000: over by 300.00.
  assert.equal(plan.calculated, -300);
  const mod: any = await import("../src/services/correction.ts");
  assert.equal(typeof mod.undoBalanceLine, "function", "src/services/correction.ts exports undoBalanceLine");
  const over = mod.undoBalanceLine(plan);
  assert.notEqual(over.key, "home.catch_up_undo", "over/short wording, not 'back to X left'");
  assert.equal(over.amount, 300);
  // With money left (spending 700): 100,000 − 70,000 = 30,000: "back to 300 left".
  const fine = planCorrection({ transactions: [pay, { ...spend, amount: 700 }, balance], recurringTransactions: [], goal: 0, now: at(16, 10) });
  assert.deepEqual(mod.undoBalanceLine(fine), { key: "home.catch_up_undo", amount: 300 });
});
