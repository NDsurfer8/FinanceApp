// Regression tests for the money bugs MR-01 .. MR-09 (docs/money-rules/bugs.md),
// each asserting what README v3 (docs/money-rules/README.md) says is right.
// Expected figures are worked out by hand in whole cents (shown in the
// comments) and compared in dollars, the unit the app stores.
//
// They are marked todo until fixed, so `npm test` stays green. To see them
// fail on today's code:
//   REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressions1.test.mts
//
// Some fixes need a pure function that does not exist yet. Those are
// imported inside the test (await import), so this file still loads, and
// each is named in the test's comment.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { monthFigures, summarizeMonth } from "../src/services/monthSummary.ts";
import { overdueOf, paymentsFor, planCorrection } from "../src/services/correction.ts";
import { findBillMatch, isOccurrence, setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { budgetStatusOf, budgetMessage } from "../src/services/budgetStatus.ts";
import { affordCheck } from "../src/services/afford.ts";
import { savingsJar } from "../src/services/savings.ts";
import { formatMoney } from "../src/utils/money.ts";

const strict = (id: string) => ({ todo: process.env.REGRESSION_STRICT ? undefined : `${id}: not fixed yet` });

afterEach(() => setIncomeConfirmedFrom(null));

// ---------------------------------------------------------------- helpers

const DEC = 11;
/** Cents to the dollars the app stores. */
const $ = (cents: number) => cents / 100;
const noon = (day: number, month = DEC, year = 2026) => new Date(year, month, day, 12).getTime();
const at = (day: number, hour: number, minute = 0, month = DEC, year = 2026) =>
  new Date(year, month, day, hour, minute);
const startOf = (day: number, month = DEC, year = 2026) => new Date(year, month, day).getTime();
/** Repeating pay waits for a tick from before December on. */
const payWaitsForTicks = () => setIncomeConfirmedFrom(noon(20, 10));

let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `r1-${n++}`,
  type,
  amount,
  date,
  createdAt: date,
  description: type === "income" ? "Income" : "Spending",
  category: "Other",
  userId: "u",
  ...extra,
});
/** A repeating bill or pay as the Plan screen saves it (set up in October). */
const repeating = (id: string, type: string, name: string, amount: number, start: number, extra: any = {}) => ({
  id,
  type,
  name,
  amount,
  category: type === "income" ? "Salary" : "Bills",
  frequency: "monthly",
  startDate: start,
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
  ...extra,
});
/** A tick of a repeating item, as Plan saves it. */
const tick = (template: any, amount: number, date: number, extra: any = {}) =>
  entry(template.type, amount, date, {
    description: template.name,
    category: template.category,
    recurringTransactionId: template.id,
    paidByCheck: true,
    isManual: true,
    ...extra,
  });
/** An entry linked the way the add screens save a findBillMatch result:
 * the template's id plus whatever else the match names (occurrenceKey, or
 * whatever field the fix adds to say which occurrence is paid). */
const linkedTo = (match: any, item: any) => {
  const { template, ...which } = match;
  return { ...item, recurringTransactionId: template.id, ...which };
};
/** Unpaid occurrences of one repeating item in a month, in dollars. */
const unpaidOf = (txs: any[], rec: any[], id: string, year: number, month: number) =>
  summarizeMonth(txs, rec, year, month)
    .expenses.filter((tx: any) => isOccurrence(tx) && tx.recurringTransactionId === id)
    .reduce((sum: number, tx: any) => sum + tx.amount, 0);
/** A balance typed on Update balance, saved as the app saves it. */
const typedBalance = (txs: any[], rec: any[], balance: number, now: Date, carried = 0) => {
  const plan = planCorrection({ transactions: txs, recurringTransactions: rec, goal: 0, now, balance, carried, uid: "u" });
  return plan.entry ? [...txs, { ...plan.entry, id: `bal-${n++}` }] : txs;
};

// ---------------------------------------------------------------- MR-01

test("MR-01: Update balance asks about pay and bills due today, so they are not counted twice", () => {
  // Wed Dec 16, 9:00. Pay 2,000 and rent 900 are both due today. The bank
  // shows 2,300: the pay is already in, the rent has not gone out.
  payWaitsForTicks();
  const pay = repeating("pay", "income", "Salary", 2000, noon(16, 10));
  const rent = repeating("rent", "expense", "Rent", 900, noon(16, 10));
  const rec = [pay, rent];
  const now = at(16, 9);

  // D6: both are questions on Update balance (today, not only overdue days).
  const questions = overdueOf([], rec, now);
  assert.deepEqual(
    questions.map((item: any) => [item.recurringTransactionId, new Date(item.date).getDate()]).sort(),
    [["pay", 16], ["rent", 16]],
    "pay and rent due today are asked about"
  );

  // The user answers: pay "arrived", rent "not yet".
  const ticks = paymentsFor(questions.filter((item: any) => item.type === "income"), "u", now.getTime());
  const saved = typedBalance(ticks, rec, 2300, now);
  // B = 230000. Rcv = 200000, correction = 230000 − 200000 = +30000,
  // Exp = 0, Due = rent 90000. L = 200000 + 30000 − 90000 = 140000
  // (the bug: the pay stays expected on top of the balance, L = 340000).
  assert.equal(monthFigures(saved, rec, 0, now).left, $(140000));
  // P = Jan 16, H = Feb 16: cash(today..Jan 15) = 230000 − 90000 = 140000,
  // Jan 16 +200000 − 90000 → 250000. A = 140000. Left to spend
  // = min(L, A) = 140000.
  const preview = planCorrection({ transactions: ticks, recurringTransactions: rec, goal: 0, now, balance: 2300, carried: 0, uid: "u" });
  assert.equal(preview.result, $(140000));
});

// ---------------------------------------------------------------- MR-02

test("MR-02: before payday the jar holds none of this month's saving, so it cannot be taken out as cash", async () => {
  // Expects a new pure function: src/services/savings.ts export
  //   savedThisMonth(transactions, recurringTransactions, goal, now, carried)
  // returning SaveHeld (README §3), the jar's "This month" line; the Savings
  // screen then passes it to savingsJar instead of month.saving − used.
  //
  // Dec 16: bank 279 (typed), pay 4,800 due Dec 20 (not here yet), saving 500.
  const savings: any = await import("../src/services/savings.ts");
  assert.equal(typeof savings.savedThisMonth, "function", "savings.ts exports savedThisMonth");
  payWaitsForTicks();
  const pay = repeating("pay", "income", "Salary", 4800, noon(20, 10));
  const rec = [pay];
  const before = at(16, 10);
  const txs = typedBalance([], rec, 279, before);

  // SaveM = min(50000, 480000) = 50000. Rcv = 0, so every share is 0:
  // SaveNow = 0, S = 0, SaveHeld = max(0, 0 + min(0, 0)) = 0.
  const held = savings.savedThisMonth(txs, rec, 500, before, 0);
  assert.equal(held, 0, "no pay received yet: nothing saved so far");
  // The jar total S + SaveHeld = 0 + 0, so nothing can be taken out.
  assert.equal(savingsJar(txs, rec, null, held, before).total, 0);

  // Dec 20, pay ticked: share = 50000 × 480000 ÷ 480000 = 50000. Caps:
  // SaveM + min(L, 0) = 50000; B − DueBeforeP − Ahead − C − S
  // = 27900 + 480000 = 507900. SaveNow = SaveHeld = 50000.
  const after = at(20, 10);
  const paid = [...txs, tick(pay, 4800, noon(20), { scheduledFor: noon(20) })];
  assert.equal(savings.savedThisMonth(paid, rec, 500, after, 0), $(50000));
});

// ---------------------------------------------------------------- MR-03

test("MR-03: a late paycheck is not counted as arriving tomorrow; bills before the next on-time payday are held", () => {
  // examples.md E8. Pay 2,000 every other Tuesday: Dec 1 ticked, Dec 15 late
  // (not ticked), Dec 29 to come, then Jan 12. Phone 60 autopay Dec 10, rent
  // 1,200 Dec 20, internet 80 Dec 26. Saving 300. Spent 160 Dec 5 and Dec 12.
  // Today is Thu Dec 17.
  payWaitsForTicks();
  const pay = repeating("pay", "income", "Salary", 2000, noon(1), { frequency: "biweekly", everyDays: 14 });
  const phone = repeating("phone", "expense", "Phone", 60, noon(10, 10), { autoPay: true });
  const rent = repeating("rent", "expense", "Rent", 1200, noon(20, 10));
  const internet = repeating("internet", "expense", "Internet", 80, noon(26, 10));
  const rec = [pay, phone, rent, internet];
  const txs = [
    tick(pay, 2000, noon(1), { occurrenceKey: "2026-12-01" }),
    entry("expense", 160, noon(5)),
    entry("expense", 160, noon(12)),
  ];
  const now = at(17, 10);
  const { left, today } = monthFigures(txs, rec, 300, now);

  // Round 4 decision 2 (the user's, 2026-12-24; r4-1): the Dec 15 pay is
  // overdue (due before today, not received), so it is out of L:
  // L = 400000 − 134000 − 32000 − 30000 = 204000. (Before round 4 the plan
  // still counted the late pay: 404000.)
  assert.equal(left, $(204000));
  // D1: P is the next on-time payday, Dec 29 (not "tomorrow", Dec 18).
  assert.equal(today!.waiting!.until, startOf(29), "money in hand runs to Dec 29");
  // B = 200000 − 6000 − 32000 = 162000. SaveHeld: Dec 1 share (round 4:
  // the overdue Dec 15 pay has no share) = 30000 × 200000 ÷ 400000 = 15000.
  // DueBeforeP = 120000 + 8000 = 128000. Ahead (H = Jan 12): Dec 29 +200000
  // − 15000 share − Jan 10 phone 6000 > 0 → 0.
  // A = 162000 − 128000 − 0 − 15000 = 19000 (the bug: 152000, rent not held).
  assert.equal(today!.waiting!.inHand, $(19000));
  assert.equal(today!.waiting!.short, 0);
  // Today ≤ min(L, A) = 19000 (README §5.4; E8 gives 4071 with the re-spread).
  assert.ok(today!.left <= $(19000), `today ${today!.left} is more than the 190.00 safe until Dec 29`);
});

// ---------------------------------------------------------------- MR-04

test("MR-04: payday protection crosses month end, holding pay back for the Jan 1 rent", () => {
  // examples.md E61. First used Dec 15. Pay 2,000 by direct deposit on the
  // 15th and the last day; rent 2,400 by autopay on the 1st, first one Jan 1.
  // No saving, no card.
  const used = noon(15) - 4 * 3600000; // Dec 15, 8:00
  const pay = repeating("pay", "income", "Salary", 2000, noon(15), { semiDays: [15, 31], autoPay: true, createdAt: used });
  const rent = repeating("rent", "expense", "Rent", 2400, noon(1, 0, 2027), { autoPay: true, createdAt: used });
  const rec = [pay, rent];

  // Dec 15, 9:00. B = 200000. P = Dec 31, H = Jan 15.
  // cash(Dec 15..30) = 200000; cash(Dec 31) = 400000; cash(Jan 1..14)
  // = 400000 − 240000 = 160000. A = min = 160000, so Ahead = 40000.
  const dec15 = monthFigures([], rec, 0, at(15, 9)).today!;
  assert.equal(dec15.waiting?.inHand, $(160000), "400.00 of the Dec 15 pay is held for the Jan 1 rent");
  // Today ≤ A ÷ 16 days (Dec 15..30) = 10000; with D13's horizon share it is
  // 160000 ÷ 31 = 5161. The bug shows 12500.
  assert.ok(dec15.left <= $(10000), `Dec 15 today ${dec15.left} is more than 100.00`);

  // Dec 31, 9:00, after spending exactly 100 a day Dec 15..30 (160000).
  // B = 200000 − 160000 + 200000 = 240000. P = Jan 15, H = Jan 31.
  // DueBeforeP = Jan 1 rent 240000. A = 240000 − 240000 = 0.
  const spent = Array.from({ length: 16 }, (_, i) => entry("expense", 100, noon(15 + i)));
  const dec31 = monthFigures(spent, rec, 0, at(31, 9)).today;
  assert.ok(dec31, "Dec 31 still has a number to show");
  assert.equal(dec31!.waiting?.until, startOf(15, 0, 2027), "money in hand runs to Jan 15");
  assert.equal(dec31!.waiting?.inHand, 0);
  assert.equal(dec31!.waiting?.short, 0);
  // Today = 0 (the bug offers the whole 240000 in one day).
  assert.equal(dec31!.left, 0);
});

// ---------------------------------------------------------------- MR-05

test("MR-05: reminders say how short the money is until payday, never $0.00 to last", () => {
  // examples.md E41. Dec 1: set up, balance typed 600. Rent 1,500 on the
  // 10th, pay 2,400 on the 15th (waits for a tick). Dec 5, 15:00.
  payWaitsForTicks();
  const setUp = at(1, 9).getTime();
  const pay = repeating("pay", "income", "Salary", 2400, noon(15), { createdAt: setUp });
  const rent = repeating("rent", "expense", "Rent", 1500, noon(10), { createdAt: setUp });
  const rec = [pay, rent];
  const txs = typedBalance([], rec, 600, at(1, 9, 5));
  const now = at(5, 15);

  // A = B − DueBeforeP = 60000 − 150000 = −90000: short 90000 until Dec 15.
  const status: any = budgetStatusOf(txs, rec, 0, now);
  assert.equal(status.untilPayday?.date, startOf(15));
  assert.equal(status.untilPayday?.short, $(90000), "the status carries the shortfall");
  const { body } = budgetMessage("monthly", status);
  assert.ok(body.includes(formatMoney(900)) && /short/i.test(body), `reminder: "${body}"`);
  assert.ok(!body.includes(formatMoney(0)), `reminder hides the shortfall: "${body}"`);
});

// ---------------------------------------------------------------- MR-06

test("MR-06: autopay and direct deposit due today are asked about, and Setup ticks only what is before today", async () => {
  // Update balance at 8:00 on Wed Dec 16: rent 900 on autopay and pay 2,000
  // on direct deposit are both due today. The bank may not have moved them
  // yet, so D6 asks (autopay defaulting to "done"), instead of counting them
  // from midnight without asking.
  payWaitsForTicks();
  const rent = repeating("rent", "expense", "Rent", 900, noon(16, 10), { autoPay: true });
  const deposit = repeating("pay", "income", "Salary", 2000, noon(16, 10), { autoPay: true });
  const questions = overdueOf([], [rent, deposit], at(16, 8));
  assert.deepEqual(
    questions.map((item: any) => item.recurringTransactionId).sort(),
    ["pay", "rent"],
    "autopay and direct deposit due today are on Update balance"
  );

  // Setup at 9:00 on payday. Expects a new pure function:
  //   src/services/correction.ts export setupTicksOf(transactions, recurringTransactions, now)
  // the items Setup ticks without asking (today SetupScreen uses
  // overdueOf(…, true)): only those dated before today.
  // Two paychecks of 1,400 are due today; the phone, 50 on Dec 10, was not ticked.
  const correction: any = await import("../src/services/correction.ts");
  assert.equal(typeof correction.setupTicksOf, "function", "correction.ts exports setupTicksOf");
  const payA = repeating("payA", "income", "Pay A", 1400, noon(16, 10));
  const payB = repeating("payB", "income", "Pay B", 1400, noon(16, 10));
  const phone = repeating("phone", "expense", "Phone", 50, noon(10, 10));
  const ticked = correction.setupTicksOf([], [payA, payB, phone], at(16, 9));
  // Ticking 280000 of pay that may not be in the 27900 typed would book
  // −252100 of "Spending not tracked" (−279 + 2,800 − 50 → the bug's figure).
  assert.deepEqual(ticked.map((item: any) => item.recurringTransactionId), ["phone"]);
});

// ---------------------------------------------------------------- MR-07

test("MR-07: last month's bill paid late settles last month's bill, not this month's", () => {
  // Rent 1,200 on the 1st (not autopay). December's rent was never ticked;
  // it is paid on Jan 3, and January's on Jan 10.
  const rent = repeating("rent", "expense", "Rent", 1200, noon(1, 10));
  const rec = [rent];
  let txs: any[] = [entry("income", 3000, noon(1))];

  const late = entry("expense", 1200, noon(3, 0, 2027), { description: "Rent" });
  const first = findBillMatch(rec, txs, { description: "Rent", amount: 1200, date: late.date, type: "expense" });
  assert.equal(first?.template?.id, "rent");
  txs = [...txs, linkedTo(first, late)];
  // December's occurrence is the one paid; January's is still owed.
  assert.equal(unpaidOf(txs, rec, "rent", 2026, DEC), 0, "December's rent is settled by the Jan 3 payment");
  assert.equal(unpaidOf(txs, rec, "rent", 2027, 0), $(120000), "January's rent is still owed");

  const onTime = entry("expense", 1200, noon(10, 0, 2027), { description: "Rent" });
  const second = findBillMatch(rec, txs, { description: "Rent", amount: 1200, date: onTime.date, type: "expense" });
  txs = [...txs, linkedTo(second, onTime)];
  // Both paid: nothing owed, and rent counted once a month across the two:
  // 120000 + 120000 = 240000 (the bug: 360000, December's still "due").
  assert.equal(unpaidOf(txs, rec, "rent", 2026, DEC) + unpaidOf(txs, rec, "rent", 2027, 0), 0);
  const both = summarizeMonth(txs, rec, 2026, DEC).totalExpenses + summarizeMonth(txs, rec, 2027, 0).totalExpenses;
  assert.equal(both, $(240000));
});

// ---------------------------------------------------------------- MR-08

test("MR-08: a payment named like a bill or pay but of a different amount is linked to it, not counted on top", () => {
  // D10: one open occurrence fits by name but not amount, so the app asks
  // "Is this Rent for December?". findBillMatch must offer it; the user says yes.
  payWaitsForTicks();
  const rent = repeating("rent", "expense", "Rent", 1200, noon(1, 10));
  const salary = repeating("salary", "income", "Salary", 2000, noon(1, 10));

  // Rent 1,200 paid as 600 + 600.
  let txs: any[] = [];
  for (const day of [1, 15]) {
    const part = entry("expense", 600, noon(day), { description: "Rent" });
    const match = findBillMatch([rent], txs, { description: "Rent", amount: 600, date: part.date, type: "expense" });
    assert.equal(match?.template?.id, "rent", `Rent 600 on Dec ${day} is offered as paying Rent`);
    txs = [...txs, linkedTo(match, part)];
    if (day === 1) {
      // Paid 60000 of 120000: the remainder 60000 stays due; expenses 120000.
      assert.equal(unpaidOf(txs, [rent], "rent", 2026, DEC), $(60000));
    }
  }
  // 60000 + 60000 paid, nothing due: expenses 120000 (the bug: 240000).
  assert.equal(unpaidOf(txs, [rent], "rent", 2026, DEC), 0);
  assert.equal(summarizeMonth(txs, [rent], 2026, DEC).totalExpenses, $(120000));

  // Salary 2,000 arrives as 1,400: pay settles at the amount received.
  const arrived = entry("income", 1400, noon(1), { description: "Salary" });
  const match = findBillMatch([salary], [], { description: "Salary", amount: 1400, date: arrived.date, type: "income" });
  assert.equal(match?.template?.id, "salary", "Salary 1,400 is offered as the Salary");
  const figures = monthFigures([linkedTo(match, arrived)], [salary], 0, at(10, 10));
  // Income 140000, L = 140000 (the bug: 140000 + 200000 still expected = 340000).
  assert.equal(figures.month.totalIncome, $(140000));
  assert.equal(figures.left, $(140000));
});

// ---------------------------------------------------------------- MR-09

test("MR-09: a refund first makes up money that ran below zero; only what is left can be spent", () => {
  payWaitsForTicks();
  // (a) Pay 600 ticked Dec 5; a one-time bill of 650 due Dec 20, unpaid;
  // a 60 refund to the bank on Dec 8. Thu Dec 10.
  const pay = repeating("pay", "income", "Pay", 600, noon(5, 10));
  const bill = repeating("bill", "expense", "Bill", 650, noon(20), { endDate: noon(20) });
  const rec = [pay, bill];
  const txs = [
    tick(pay, 600, noon(5), { scheduledFor: noon(5) }),
    entry("income", 60, noon(8), { refund: true, paymentType: "debit", description: "Refund" }),
  ];
  const now = at(10, 10);
  // L = 60000 + 6000 − 65000 = 1000. B = 66000. P = Jan 5, H = Feb 5:
  // cash(Dec 10..19) = 66000, cash(Dec 20..Jan 4) = 1000, cash(Jan 5..) = 61000.
  // A = 1000. The refund first made up the −5000 the month was over (D16).
  const { left, today } = monthFigures(txs, rec, 0, now);
  assert.equal(left, $(1000));
  assert.ok(today!.left <= $(1000), `today ${today!.left} is more than the 10.00 the month has`);
  // most = max(0, min(1000, 1000)) = 1000 < 5000: "Not right now".
  const answer: any = affordCheck(txs, rec, 0, now, 50);
  assert.equal(answer?.kind, "no", `afford 50: ${JSON.stringify(answer)}`);

  // (b) examples.md E41 (short 900 until Dec 15) with a 100 refund to the
  // bank on Dec 3. Dec 5: A = 60000 + 10000 − 150000 = −80000, still short.
  const setUp = at(1, 9).getTime();
  const pay2 = repeating("pay2", "income", "Salary", 2400, noon(15), { createdAt: setUp });
  const rent = repeating("rent", "expense", "Rent", 1500, noon(10), { createdAt: setUp });
  const rec2 = [pay2, rent];
  const short = [
    ...typedBalance([], rec2, 600, at(1, 9, 5)),
    entry("income", 100, noon(3), { refund: true, paymentType: "debit", description: "Refund" }),
  ];
  const dec5 = monthFigures(short, rec2, 0, at(5, 15)).today!;
  assert.equal(dec5.waiting!.short, $(80000));
  assert.ok(dec5.left <= 0, `short 800.00 until Dec 15, but today offers ${dec5.left}`);
  const afford: any = affordCheck(short, rec2, 0, at(5, 15), 50);
  assert.equal(afford?.kind, "no", `afford 50 while short: ${JSON.stringify(afford)}`);
});
