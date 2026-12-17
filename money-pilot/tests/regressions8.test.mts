// Regression tests for bugs MR-64 to MR-72 (docs/money-rules/bugs.md),
// each asserting the rule in docs/money-rules/README.md (v3). Expected
// figures are worked out by hand in whole cents in the comments.
//
// Each test is marked "todo" until its bug is fixed, so `npm test` stays
// green. To see them fail (or pass, once fixed):
//   REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressions8.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { balanceByEntries, monthFigures, summarizeMonth } from "../src/services/monthSummary.ts";
import { explainToday } from "../src/services/explainToday.ts";
import { planCorrection } from "../src/services/correction.ts";
import { cardDueDate, cardDueDay, cardEntry } from "../src/services/creditCard.ts";
import { isExpectedIncome, setIncomeConfirmedFrom } from "../src/services/recurring.ts";

const todo = (id: string) => (process.env.REGRESSION_STRICT ? undefined : `${id}: not fixed yet`);
afterEach(() => setIncomeConfirmedFrom(null));

const DEC = 11;
const at = (day: number, hour = 12, month = DEC, year = 2026) => new Date(year, month, day, hour);
const noon = (day: number, month = DEC, year = 2026) => at(day, 12, month, year).getTime();
const dayOf = (time: number) => {
  const d = new Date(time);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
/** A money figure in whole cents, so comparisons are exact. */
const cents = (value: number) => Math.round(value * 100);

let n = 1;
/** Something entered by hand: spending (debit unless said), income, a refund. */
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `m${n++}`,
  type,
  amount,
  date,
  createdAt: date,
  description: type,
  category: type === "income" ? "Other Income" : "Food",
  userId: "u",
  ...extra,
});
/** A repeating item, set up in October (so December is not the budget's first month). */
const repeating = (name: string, type: string, amount: number, start: number, extra: any = {}) => ({
  id: name.toLowerCase().replace(/\s+/g, "-"),
  type,
  amount,
  name,
  category: type === "income" ? "Salary" : "Bills",
  frequency: "monthly",
  startDate: start,
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
  ...extra,
});
/** What ticking a repeating item saves. */
const tick = (template: any, day: number) => ({
  id: `t${n++}`,
  type: template.type,
  amount: template.amount,
  description: template.name,
  category: template.category,
  date: noon(day),
  createdAt: noon(day),
  userId: "u",
  recurringTransactionId: template.id,
  paidByCheck: true,
  isManual: true,
});

/**
 * The "base budget" of examples.md E20-E29. Pay waits for a tick (D1); the
 * changeover was in November.
 *   Pay 1  2,000 monthly on the 1st, ticked Dec 1 (received)
 *   Pay 2  2,000 monthly on the 21st (Dec 21 still to come, so P = Dec 21)
 *   Phone     80 on Dec 18 (before payday, not autopay)
 *   Rent   1,200 on Dec 26
 *   Groceries 600 (debit) on Dec 10. Monthly saving 240.
 * By hand, in cents (Dec 16):
 *   B   = 200000 - 60000 = 140000
 *   L   = 400000 - 60000 - (8000 + 120000) - 24000 = 188000
 *   SaveNow = 24000 x 200000 / (200000 received + 200000 expected) = 12000
 *   A   = 140000 - 8000 (DueBeforeP) - 0 (Ahead) - 12000 = 120000
 *   Month run: s = (188000 + 60000) / 31 = 8000; today = 188000 - 8000 x 15 = 68000
 *   Payday run Dec 1-20: s = (120000 + 60000) / 20 = 9000; 120000 - 9000 x 4 = 84000
 *   So today's amount is 68000 (month plan, the lower).
 */
const GOAL = 240;
const base = () => {
  setIncomeConfirmedFrom(noon(20, 10));
  const pay1 = repeating("Pay 1", "income", 2000, noon(1, 10));
  const pay2 = repeating("Pay 2", "income", 2000, noon(21, 10));
  const phone = repeating("Phone", "expense", 80, noon(18, 10));
  const rent = repeating("Rent", "expense", 1200, noon(26, 10));
  return {
    recurring: [pay1, pay2, phone, rent],
    transactions: [tick(pay1, 1), entry("expense", 600, noon(10), { paymentType: "debit" })],
  };
};

// ---------------------------------------------------------------- MR-64

test("MR-64: a refund beyond today's spending is new money from today on, never handed to past days", { todo: todo("MR-64") }, () => {
  // E24. Base budget; Dec 16 11:00 lunch 30 (debit); 13:00 refund 50 to the bank.
  // D16 / README 5.2 rule 5: the refund first cancels today's 3000 of
  // spending (spent today = 0); the other 2000 is new money shared over
  // the 16 days Dec 16-31.
  //   s     = 8000 + 2000 / 16 = 8125
  //   money left in the month run = 188000 + 2000 = 190000
  //   today = 190000 - 8125 x 15 = 190000 - 121875 = 68125
  //   (payday run: s = 9000 + 2000 / 5 = 9400; 122000 - 9400 x 4 = 84400, higher)
  //   Dec 17, nothing more spent: 190000 - 8125 x 14 = 76250 (= 68125 + 8125)
  // Today's code spreads the 2000 over all 31 days, 16 of them gone:
  // 690.32 today and 780.00 tomorrow.
  const { transactions, recurring } = base();
  const txs = [
    ...transactions,
    entry("expense", 30, at(16, 11).getTime(), { paymentType: "debit" }),
    entry("income", 50, at(16, 13).getTime(), { refund: true, paymentType: "debit" }),
  ];
  const today = monthFigures(txs, recurring, GOAL, at(16, 20)).today!;
  assert.equal(cents(today.left), 68125, `today ${today.left}`);
  const tomorrow = monthFigures(txs, recurring, GOAL, at(17, 10)).today!;
  assert.equal(cents(tomorrow.left), 76250, `tomorrow ${tomorrow.left}`);
});

// ---------------------------------------------------------------- MR-65

test("MR-65: How Today's total is the money until payday (A) whenever it is below the month figure (L)", { todo: todo("MR-65") }, () => {
  // Base budget, Dec 16 evening: L = 188000, A = 120000 (see `base`).
  // D4 / README 6: How Today shows min(A, L) = 120000, headed "until <P>"
  // (kind "hand"), so it matches "Can I afford it?". Today's code takes
  // the month basis (68000 < 84000) and totals L, 1,880.00.
  const { transactions, recurring } = base();
  const now = at(16, 20);
  const figures = monthFigures(transactions, recurring, GOAL, now);
  const how = explainToday(figures.today, {
    income: figures.month.income,
    expenses: figures.month.expenses,
    setAside: figures.saving,
    behind: 0,
    now,
    carried: 0,
    owed: 0,
    held: 0,
  })!;
  assert.equal(cents(how.have.total), 120000, `total ${how.have.total} (${how.have.kind})`);
  assert.equal(how.have.kind, "hand");
});

// ---------------------------------------------------------------- MR-66

test("MR-66: Update balance's 'until' date is P, the same date Today shows, never a late paycheck's own day", { todo: todo("MR-66") }, () => {
  // Pay 2,000 on the 1st and the 15th: Dec 1 ticked, Dec 15 not ticked
  // (late). Rent 1,200 on the 1st (ticked), a 300 bill on Dec 22. Read Dec 17.
  // README 4.2: P is the first day after today with repeating pay that is
  // neither late nor due-and-unticked; December has none left, so
  // P = Jan 1 (D2). Every "until <date>" is P, from one function.
  // Today's code: Update balance says Dec 15 (the late pay's own day),
  // Today says Dec 18 (MR-03); the target for both is Jan 1.
  setIncomeConfirmedFrom(noon(20, 10));
  const payA = repeating("Pay A", "income", 2000, noon(1, 10));
  const payB = repeating("Pay B", "income", 2000, noon(15, 10));
  const rent = repeating("Rent", "expense", 1200, noon(1, 10));
  const bill = repeating("Bill", "expense", 300, noon(22, 10));
  const recurring = [payA, payB, rent, bill];
  const transactions = [tick(payA, 1), tick(rent, 1)];
  const now = at(17, 10);
  const plan = planCorrection({ transactions, recurringTransactions: recurring, goal: 0, now });
  const today = monthFigures(transactions, recurring, 0, now).today!;
  assert.ok(plan.until !== null, "Update balance names a date");
  assert.equal(dayOf(plan.until!), dayOf(today.waiting!.until), "the same date as Today");
  assert.equal(dayOf(plan.until!), "2027-1-1");
});

// ---------------------------------------------------------------- MR-67

test("MR-67: one-off income entered ahead of its date stays expected after its date until ticked", { todo: todo("MR-67") }, () => {
  // E6 on Dec 23. Balance 650 typed Dec 1; gigs 1,000 (Dec 1) and 600
  // (Dec 12) typed on their days; phone 30 on autopay Dec 8; 420 spent;
  // rent 900 ticked Dec 20. On Dec 16 a promised 400 gig dated Dec 22 is
  // entered; it never pays and is never ticked.
  // README 2.3 / D1: income entered ahead of its date is expected until
  // ticked, also after its date; typed on or after its date, it is received.
  //   B = 65000 + 100000 + 60000 - 3000 - 42000 - 90000 = 90000
  // Today's code counts the gig on Dec 22 without a tick: B = 130000.
  setIncomeConfirmedFrom(noon(20, 10));
  const phone = repeating("Phone", "expense", 30, noon(8, 10), { autoPay: true });
  const rent = repeating("Rent", "expense", 900, noon(20, 10));
  const received = entry("income", 600, noon(12));
  const promised = entry("income", 400, noon(22), { createdAt: at(16, 9).getTime() });
  const transactions = [
    entry("income", 650, at(1, 8).getTime(), { isAdjustment: true, adjustmentBasis: "balance" }),
    entry("income", 1000, noon(1)),
    received,
    entry("expense", 420, noon(15)),
    tick(rent, 20),
    promised,
  ];
  const now = at(23, 10);
  assert.equal(isExpectedIncome(received, now), false, "typed on its day: received");
  assert.equal(isExpectedIncome(promised, now), true, "entered ahead, not ticked: still expected");
  const month = summarizeMonth(transactions, [phone, rent], 2026, DEC);
  assert.equal(cents(balanceByEntries(month.income, month.expenses, now)), 90000);
});

// ---------------------------------------------------------------- MR-68

test("MR-68: expected one-off income does not lower the saving held now", { todo: todo("MR-68") }, () => {
  // Base budget plus a promised 400 gig dated Dec 22, entered Dec 16 09:00.
  // README 3: share(x) = SaveM x x / (Rcv + expected REPEATING pay); expected
  // one-off income funds no saving until it arrives.
  //   SaveNow = 24000 x 200000 / (200000 + 200000) = 12000
  //   A       = 140000 - 8000 - 0 - 12000 = 120000
  // Today's code divides by 440000 (the gig included): 24000 x 200000 /
  // 440000 = 10909, so it holds 109.09 and A reads 1,210.91.
  const { transactions, recurring } = base();
  const gig = entry("income", 400, noon(22), { createdAt: at(16, 9).getTime() });
  const today = monthFigures([...transactions, gig], recurring, GOAL, at(16, 20)).today!;
  assert.equal(cents(today.waiting!.saving), 12000, `saving held ${today.waiting!.saving}`);
  assert.equal(cents(today.waiting!.inHand), 120000, `until payday ${today.waiting!.inHand}`);
});

// ---------------------------------------------------------------- MR-69

test("MR-69: a credit on the card is not cash for bank bills", { todo: todo("MR-69") }, () => {
  // E25 variant. Base budget, nothing owed on the card; Dec 16 13:00 a
  // refund of 40 to the card, so C = -4000 (a credit).
  // README 4.2: A = B - DueBeforeP - Ahead - SaveHeld - max(C, 0) - max(S, 0)
  //   B = 140000 (a card refund does not touch the bank)
  //   A = 140000 - 8000 - 0 - 12000 - max(-4000, 0) - 0 = 120000
  // Today's code counts the card credit as cash: 1,240.00.
  const { transactions, recurring } = base();
  const txs = [...transactions, entry("income", 40, at(16, 13).getTime(), { refund: true, paymentType: "credit" })];
  const today = monthFigures(txs, recurring, GOAL, at(16, 20)).today!;
  assert.equal(cents(today.waiting!.inHand), 120000, `until payday ${today.waiting!.inHand}`);
});

// ---------------------------------------------------------------- MR-70

test("MR-70: a bill already taken by autopay is paid, not still due before payday", { todo: todo("MR-70") }, () => {
  // Base budget plus Internet 60 on autopay, Dec 10 (taken by the bank).
  // README 2.3: an autopay bill on or after its day is paid; DueBeforeP is
  // only bills not yet paid.
  //   DueBeforeP = 8000 (phone, Dec 18)          (code: 8000 + 6000 = 14000)
  //   paid       = 60000 groceries + 6000 = 66000 (code: 60000)
  //   A          = (140000 - 6000) - 8000 - 0 - 12000 = 114000 (the same either way)
  const { transactions, recurring } = base();
  const internet = repeating("Internet", "expense", 60, noon(10, 10), { autoPay: true });
  const today = monthFigures(transactions, [...recurring, internet], GOAL, at(16, 20)).today!;
  assert.equal(cents(today.waiting!.dueFirst), 8000, `due before payday ${today.waiting!.dueFirst}`);
  assert.equal(cents(today.waiting!.paid), 66000, `paid ${today.waiting!.paid}`);
  assert.equal(cents(today.waiting!.inHand), 114000);
});

// ---------------------------------------------------------------- MR-71

test("MR-71: bill reminders include an overdue bill (once) and the credit card's due date", { todo: todo("MR-71") }, async () => {
  // Expects a new pure function: src/services/billReminderPlan.ts, export
  // billsToRemind(transactions, recurringTransactions, now) returning
  // { name: string; due: number; amount: number; overdue?: boolean }[],
  // the bills billReminders.ts would schedule (that file imports
  // expo-notifications, so Node cannot load it).
  // Read Dec 16: Water 45 was due Dec 10, not ticked (overdue); the card
  // owes 120 (bought Dec 5) and is due on the 20th. Rent 900 Dec 26 as before.
  //   Water: one reminder, amount 4500, overdue
  //   Card:  due Dec 20 (cardDueDate), amount 12000
  //   Rent:  due Dec 26, amount 90000
  const mod: any = await import("../src/services/billReminderPlan.ts");
  const water = repeating("Water", "expense", 45, noon(10, 10));
  const rent = repeating("Rent", "expense", 900, noon(26, 10));
  const now = at(16, 9);
  const transactions = [
    entry("expense", 120, noon(5), { paymentType: "credit" }),
    cardEntry("due", 20, at(2, 9), "u"),
  ];
  const bills: any[] = mod.billsToRemind(transactions, [water, rent], now);
  const named = (name: string) => bills.filter((bill) => bill.name === name);
  assert.equal(named("Water").length, 1, "the overdue bill, once");
  assert.equal(cents(named("Water")[0].amount), 4500);
  assert.equal(named("Water")[0].overdue, true);
  assert.equal(named("Rent").length, 1);
  const cardDue = cardDueDate(now, cardDueDay(transactions));
  const card = bills.filter((bill) => dayOf(bill.due) === dayOf(cardDue) && cents(bill.amount) === 12000);
  assert.equal(card.length, 1, "the card's payment, on its due day");
});

// ---------------------------------------------------------------- MR-72

test("MR-72: the payday notification says the 'with it' amount depends on the pay arriving", { todo: todo("MR-72") }, () => {
  // checkIn.ts adds words.paydayToday(amount) to a payday morning, written
  // ahead from today's entries on the assumption the pay arrives. The words
  // (checkin.payday_today) read today "With it, you can spend up to X
  // today.", as a fact. The fix in bugs.md is wording: "when it arrives".
  const en = JSON.parse(readFileSync(new URL("../src/locales/en.json", import.meta.url), "utf8"));
  const words: string = en.checkin.payday_today;
  assert.match(words, /\b(when|once|if)\b[^.]*\b(arrives|comes in|is in|lands)\b/i, words);
});
