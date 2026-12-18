// Regression tests for bugs MR-28 to MR-36 (docs/money-rules/bugs.md),
// each asserting the rule in docs/money-rules/README.md (v3). Expected
// figures are worked out by hand in whole cents in the comments.
//
// Each test is marked "todo" until its bug is fixed, so `npm test` stays
// green. To see them fail (or pass, once fixed):
//   REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressions4.test.mts
//
// Some fixes need a pure function that does not exist yet. Those tests load
// it with `await import(...)` inside the test (so this file always loads)
// and name it in a comment: "expects <file> export <name>".
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { balanceByEntries, monthFigures, summarizeMonth } from "../src/services/monthSummary.ts";
import { planCorrection } from "../src/services/correction.ts";
import { cardEntry, cardOwed } from "../src/services/creditCard.ts";
import { carryInto } from "../src/services/savings.ts";
import { findEarlyBillMatch, setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { buildExport } from "../src/services/exportData.ts";
import { cleanPlan, EMPTY_PLAN, setRolloverFrom } from "../src/services/savingsPlan.ts";
import { roundMoney, setActiveCurrency } from "../src/utils/money.ts";

const todo = (id: string) => (process.env.REGRESSION_STRICT ? undefined : `${id}: not fixed yet`);
afterEach(() => {
  setIncomeConfirmedFrom(null);
  setRolloverFrom(null);
});

const DEC = 11;
const NOV = 10;
const at = (day: number, hour = 12, month = DEC, year = 2026) => new Date(year, month, day, hour);
const noon = (day: number, month = DEC, year = 2026) => at(day, 12, month, year).getTime();
/** A money figure in whole cents, so comparisons are exact. */
const cents = (value: number) => Math.round(value * 100);
const monthNo = (year: number, month: number) => year * 12 + month;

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
const credit = (amount: number, date: number) => entry("expense", amount, date, { paymentType: "credit" });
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
/** What ticking a repeating item saves (with the occurrence it settles, if by days). */
const tick = (template: any, date: number, extra: any = {}) => ({
  id: `t${n++}`,
  type: template.type,
  amount: template.amount,
  description: template.name,
  category: template.category,
  date,
  createdAt: date,
  userId: "u",
  recurringTransactionId: template.id,
  paidByCheck: true,
  isManual: true,
  ...extra,
});

/** Update balance: the correction it saves, applied to the entries. */
const typeBalance = (txs: any[], rec: any[], now: Date, balance: number, carried = 0) => {
  const plan = planCorrection({
    transactions: txs,
    recurringTransactions: rec,
    goal: 0,
    now,
    balance,
    carried,
    uid: "u",
  });
  const after = [...txs.filter((tx) => !plan.replaced.includes(tx)), ...(plan.entry ? [{ ...plan.entry, id: `c${n++}` }] : [])];
  return { plan, txs: after, left: monthFigures(after, rec, 0, now, carried).left };
};

// ------------------------------------------------------------------ MR-28

test(
  "MR-28: card debt from before card tracking (Dec 1) is asked about once, so a typed balance does not turn it into spending money",
  async () => {
    // Premise (README §8.5 "Which applies to the MR-28 test", D20 with D3):
    // November is a LEGACY month, as it is for every real budget, which is
    // migrated when version 2 first opens it (rolloverFrom = December). So
    // November's 800 stays protected savings (S 800, D20 point 4) and the
    // expected L 3,000 is unchanged. The other premise (rules from November,
    // D3: R 800, L 3,800) is asserted by "found (MR-28 under D3)" in
    // tests/regressionsFound.test.mts. Activated by fix-residue, 2026-12-17;
    // logged in docs/money-rules/test-changes.md.
    setRolloverFrom(new Date(2026, DEC, 1).getTime());
    // expects src/services/creditCard.ts export needsCardBalance(transactions, recurringTransactions, now): boolean
    // D17: on first card use, or the first balance after tracking began,
    // ask for the card's current balance. True while that has never been
    // given (no "set" entry) and the card has been used.
    //
    // Nov: pay 1,000, shoes 200 on the card (still unpaid). Dec: pay 3,000.
    // Real bank on Dec 10 = 1,000 + 3,000 = 4,000 (the 200 has not left it).
    // Nov result 1,000 − 200 = 800 (carried). Under README §3:
    //   B 4,000 = L + Due 0 + SaveM 0 + S 800 + C 200  →  L = 3,000.
    // Today the 200 is invisible: typing 4,000 books +200 and L = 3,200.
    const now = at(10, 15);
    const txs = [entry("income", 1000, noon(1, NOV)), credit(200, noon(5, NOV)), entry("income", 3000, noon(1))];
    const carried = carryInto(txs, [], monthNo(2026, NOV), monthNo(2026, DEC), now);
    assert.equal(cents(carried), 80000, "setup: November carried 800");

    const card = (await import("../src/services/creditCard.ts")) as any;
    assert.equal(
      typeof card.needsCardBalance,
      "function",
      "expects src/services/creditCard.ts export needsCardBalance (the D17 one-time card balance question)"
    );
    assert.equal(card.needsCardBalance(txs, [], now), true, "card used before tracking, never set: ask once");

    // The answer is saved as a "set" of 200; the question is not asked again.
    const answered = [...txs, cardEntry("set", 200, at(10, 14), "u")];
    assert.equal(card.needsCardBalance(answered, [], now), false, "answered: not asked again");
    // Now the typed 4,000 books nothing: L = 3,000 (not 3,200).
    assert.equal(cents(typeBalance(answered, [], now, 4000, carried).left), 300000);
  }
);

// ------------------------------------------------------------------ MR-29

test(
  "MR-29: a card payment above what the app knows is owed lowers the bank figure and Left to spend at once",
  () => {
    // Pay 3,000 on Dec 1. Dec 10: 400 paid to the card; the app knows of no
    // card debt, and the person answers "No, I owed more" (D21: older
    // debt): the money has left the bank, it is not a credit, and it is
    // not spending.
    //   B = 3,000 − 400 = 2,600; C = 0; Exp = Due = SaveM = S = 0.
    //   Check M: B + Exp = L + Due + SaveM + S + C  →  L = 2,600.
    // Today the 400 goes to `beyond`, which no figure uses: L 3,000, B 3,000.
    const now = at(16, 10);
    const paid = [entry("income", 3000, noon(1)), { ...cardEntry("paid", 400, at(10, 15), "u"), cardExcess: "older" }];
    assert.equal(cents(monthFigures(paid, [], 0, now).left), 260000, "Left to spend = 3,000 − 400");
    assert.equal(cents(planCorrection({ transactions: paid, recurringTransactions: [], goal: 0, now }).appBalance), 260000, "In your bank = 2,600");
    assert.equal(cents(summarizeMonth(paid, [], 2026, DEC).spent), 0, "it is not spending in Spent");
    // Not answered (D21): the 400 is a credit on the card, never spending
    // and never bank cash. B = 2,600, C = −400, so check M gives
    // L = B − C = 3,000 (a transfer leaves L as it was).
    const open = [entry("income", 3000, noon(1)), cardEntry("paid", 400, at(10, 15), "u")];
    assert.equal(cents(cardOwed(open, [], now).owed), -40000, "a 400 credit on the card");
    assert.equal(cents(monthFigures(open, [], 0, now).left), 300000, "Left to spend stays 3,000");
    assert.equal(cents(planCorrection({ transactions: open, recurringTransactions: [], goal: 0, now }).appBalance), 260000, "In your bank = 2,600");
    assert.equal(cents(summarizeMonth(open, [], 2026, DEC).spent), 0, "not spending");

    // The same debt told by raising the card's owed amount by hand ("set"
    // 400): nothing left the bank, so B = 3,000, C = 400 and
    // check M gives L = 3,000 − 400 = 2,600. Today: L 3,000, B 3,400.
    const set = [entry("income", 3000, noon(1)), cardEntry("set", 400, at(10, 15), "u")];
    assert.equal(cents(cardOwed(set, [], now).owed), 40000, "setup: owed 400");
    assert.equal(cents(monthFigures(set, [], 0, now).left), 260000, "Left to spend = 3,000 − 400 owed");
    assert.equal(cents(planCorrection({ transactions: set, recurringTransactions: [], goal: 0, now }).appBalance), 300000, "In your bank stays 3,000");
  }
);

// ------------------------------------------------------------------ MR-30

test(
  "MR-30: a bill paid early in the last week of a month keeps its real date and settles next month's bill; a bonus is not taken for pay 17 days away",
  () => {
    // Fix (bugs.md MR-30, also MR-07/MR-24): the entry keeps its real date
    // and records which occurrence it pays in `paidFor` (the occurrence
    // day, D10: template id + occurrence day). The screens (QuickAdd,
    // AddTransaction) must save { date: <real day>, recurringTransactionId,
    // paidFor } instead of moving `date` to the due date.
    //
    // Rent 1,200 monthly on the 1st. Dec 1: pay 1,500, December rent ticked.
    // Dec 28: January's rent paid (bank 300 → −900).
    const rent = repeating("Rent", "expense", 1200, noon(1));
    const now = at(28, 18);
    const txs = [
      entry("income", 1500, noon(1)),
      tick(rent, noon(1)),
      tick(rent, noon(28), { paidFor: "2027-01-01" }),
    ];
    const dec = summarizeMonth(txs, [rent], 2026, DEC);
    // B on Dec 28 = 1,500 − 1,200 − 1,200 = −900.
    assert.equal(cents(balanceByEntries(dec.income, dec.expenses, now)), -90000, "the bank shows −900 on Dec 28");
    // January's rent is settled by it: nothing more is due in January.
    const jan = summarizeMonth(txs, [rent], 2027, 0);
    assert.equal(cents(jan.totalExpenses), 0, "January's rent is not expected again (it was paid Dec 28)");

    // Income: pay 3,000 on the 15th, December's received. A 2,900 "salary"
    // logged Dec 29 is 17 days before Jan 15: not early pay (only "within a
    // few days of that payday"), so it must not be filed as January's pay.
    // Today it is moved to Jan 15 and replaces January's real 3,000.
    const salary = repeating("Salary", "income", 3000, noon(15, NOV));
    const paid = [tick(salary, noon(15))];
    const bonus = { description: "salary", amount: 2900, date: noon(29), type: "income" as const };
    assert.equal(findEarlyBillMatch([salary], paid, bonus), undefined, "a bonus 17 days before payday is not that pay");
  }
);

// ------------------------------------------------------------------ MR-31

test(
  "MR-31: an unnamed entry whose amount fits two items' open occurrences is offered as a choice between them, not counted on top of both",
  async () => {
    // expects src/services/recurring.ts export findBillMatches(templates, monthEntries, entry): { template, occurrenceKey? }[]
    // README D10 (wins over the register's "link to the nearest"): link
    // automatically only when exactly one open occurrence fits on name AND
    // amount AND date; when more than one fits, ask ("Is this Job A for
    // Dec 15?"). So the matcher must return every fitting open occurrence.
    //
    // Job A and Job B each pay 1,000 on the 1st and 15th. Dec 1 both ticked.
    // Dec 15: "1000" logged with no name. Open: Job A Dec 15, Job B Dec 15.
    const jobA = repeating("Job A", "income", 1000, noon(1, NOV), { semiDays: [1, 15] });
    const jobB = repeating("Job B", "income", 1000, noon(1, NOV), { semiDays: [1, 15] });
    const rec = [jobA, jobB];
    const ticks = [
      tick(jobA, noon(1), { occurrenceKey: "2026-12-01" }),
      tick(jobB, noon(1), { occurrenceKey: "2026-12-01" }),
    ];
    const typed = { description: "", amount: 1000, date: noon(15), type: "income" as const };

    const recurring = (await import("../src/services/recurring.ts")) as any;
    assert.equal(
      typeof recurring.findBillMatches,
      "function",
      "expects src/services/recurring.ts export findBillMatches (every open occurrence that fits, for the D10 question)"
    );
    const choices = recurring
      .findBillMatches(rec, ticks, typed)
      .map((match: any) => `${match.template.id} ${match.occurrenceKey}`)
      .sort();
    assert.deepEqual(choices, ["job-a 2026-12-15", "job-b 2026-12-15"]);

    // Answered "Job A": L = 1,000 × 4 = 4,000 (not 5,000).
    const linked = [...ticks, { ...entry("income", 1000, noon(15), { description: "" }), recurringTransactionId: jobA.id, occurrenceKey: "2026-12-15" }];
    assert.equal(cents(monthFigures(linked, rec, 0, at(16, 10)).left), 400000);
  }
);

// ------------------------------------------------------------------ MR-32

test(
  "MR-32: a card autopay bill dated before the day it was added is owed on the card, not taken from the bank",
  () => {
    // Gym 20 on the card, autopay, day 5, added to the app on Dec 10.
    // Pay 3,000 on Dec 1. Real bank Dec 16 = 3,000 (the card has not been
    // paid). The Dec 5 charge is a card purchase (README §2.3):
    //   C = 20; B = 3,000; L = 3,000 − 20 = 2,980.
    // Today card charges start on the day the bill was added (Dec 10), so
    // C = 0 and the app's bank figure is 2,980; typing 3,000 books +20: L 3,000.
    const gym = repeating("Gym", "expense", 20, noon(5), {
      paymentType: "credit",
      autoPay: true,
      createdAt: at(10, 9).getTime(),
    });
    const now = at(16, 10);
    const txs = [entry("income", 3000, noon(1))];
    assert.equal(cents(cardOwed(txs, [gym], now).owed), 2000, "the Dec 5 charge is owed on the card");
    assert.equal(cents(planCorrection({ transactions: txs, recurringTransactions: [gym], goal: 0, now }).appBalance), 300000, "In your bank = 3,000");
    assert.equal(cents(typeBalance(txs, [gym], now, 3000).left), 298000, "typing the real 3,000 leaves L at 2,980");
  }
);

// ------------------------------------------------------------------ MR-33

test(
  "MR-33: a refund to the card before the card is paid leaves a credit on the card, not unseen debt",
  () => {
    // Pay 3,000 Dec 1. Dec 2: 100 on the card. Dec 5: 30 refunded to the
    // card. Dec 8: card paid 100.
    //   C = 100 − 30 − 100 = −30 (a credit; README §3 lets C go below 0).
    //   Payments never exceeded charges (100 ≤ 100), so nothing is unseen debt.
    //   Real bank = 3,000 − 100 = 2,900.
    //   L = 3,000 + 30 refund − 100 spent = 2,930.
    //   Check M: B 2,900 = L 2,930 + C (−30) ✓.
    // Today the payment is clamped at 70 owed: C = 0, beyond = 30, and
    // typing 2,900 books 30 of "Spending not tracked": L 2,900.
    const now = at(10, 10);
    const txs = [
      entry("income", 3000, noon(1)),
      credit(100, noon(2)),
      entry("income", 30, noon(5), { refund: true, paymentType: "credit", category: "Food" }),
      cardEntry("paid", 100, at(8, 15), "u"),
    ];
    const owed = cardOwed(txs, [], now);
    assert.equal(cents(owed.owed), -3000, "a 30 credit on the card");
    assert.equal(cents(owed.beyond), 0, "no unseen card debt");
    assert.equal(cents(typeBalance(txs, [], now, 2900).left), 293000, "typing the real 2,900 leaves L at 2,930");
  }
);

// ------------------------------------------------------------------ MR-34

test(
  "MR-34: setting savings to an amount keeps an earlier overspend and never changes the bank figure",
  async () => {
    // expects src/services/savings.ts export previewSavingsSet({ transactions,
    //   recurringTransactions, goal, carryStart, now, amount }):
    //   { savings: { from, to }, left: { from, to }, bank: { from, to } }
    // README D18: "Reset savings" becomes "Set savings to an amount"; the
    // screen shows "Savings: $X → $Y. Left to spend this month: $A → $B"
    // before confirming. The difference between the old S and the new
    // amount moves to or from rollover R; Behind is kept; B never changes.
    // (README wins over the register's "keeps savings reserved".)
    const savings = (await import("../src/services/savings.ts")) as any;
    assert.equal(
      typeof savings.previewSavingsSet,
      "function",
      "expects src/services/savings.ts export previewSavingsSet (D18 preview)"
    );
    const now = at(16, 10);
    const figures = (preview: any) => ({
      savings: [cents(preview.savings.from), cents(preview.savings.to)],
      left: [cents(preview.left.from), cents(preview.left.to)],
      bank: [cents(preview.bank.from), cents(preview.bank.to)],
    });

    // Case 1 (the register's example): November overspent 400 (pay 1,000,
    // spent 1,400). December pay 3,000. S = 0, R = −400 (Behind).
    //   B = −400 + 3,000 = 2,600; L = 3,000 − 400 = 2,600.
    // Set savings to 0: S 0 → 0, nothing moves to R, Behind stays:
    //   L 2,600 → 2,600, B 2,600 → 2,600. (Today a reset drops the −400: L 3,000.)
    const behind = [entry("income", 1000, noon(1, NOV)), entry("expense", 1400, noon(10, NOV)), entry("income", 3000, noon(1))];
    assert.deepEqual(
      figures(savings.previewSavingsSet({ transactions: behind, recurringTransactions: [], goal: 0, carryStart: monthNo(2026, NOV), now, amount: 0 })),
      { savings: [0, 0], left: [260000, 260000], bank: [260000, 260000] }
    );

    // Case 2: December pay 3,000, 1,000 moved into savings on Dec 5.
    //   S = Moved = 1,000; B = 3,000; L = 3,000 − 1,000 = 2,000.
    // Set savings to 0: the 1,000 moves from S to R:
    //   S 1,000 → 0, L 2,000 → 3,000, B 3,000 → 3,000 (a later typed 3,000 books nothing).
    const moved = [entry("income", 3000, noon(1)), entry("expense", 1000, noon(5), { toSavings: true, category: "Savings" })];
    assert.deepEqual(
      figures(savings.previewSavingsSet({ transactions: moved, recurringTransactions: [], goal: 0, carryStart: monthNo(2026, DEC), now, amount: 0 })),
      { savings: [100000, 0], left: [200000, 300000], bank: [300000, 300000] }
    );
  }
);

// ------------------------------------------------------------------ MR-35

test(
  "MR-35: the export counts moves into and out of savings as neither income nor spending",
  () => {
    // Dec: pay 3,000, groceries 500, 400 moved into savings, 100 taken out,
    // shoes 200 on the card. D12: moves to savings are transfers.
    //   Income   = 3,000 (Spent's "earned")
    //   Expenses = 500 + 200 = 700 (Spent's "spent")
    // Today the export shows income 3,100 and expenses 1,100.
    const txs = [
      entry("income", 3000, noon(1), { description: "Paycheck" }),
      entry("expense", 500, noon(3)),
      entry("expense", 400, noon(5), { toSavings: true, category: "Savings" }),
      entry("income", 100, noon(8), { fromSavings: true, category: "Savings" }),
      credit(200, noon(9)),
    ];
    const month = summarizeMonth(txs, [], 2026, DEC);
    assert.deepEqual([cents(month.earned), cents(month.spent)], [300000, 70000], "setup: Spent shows 3,000 and 700");

    const labels: any = new Proxy(
      {
        period: (from: string, to: string) => `${from} – ${to}`,
        categoryName: (stored: string) => stored,
        formatDay: (time: number) => new Date(time).toISOString().slice(0, 10),
        monthName: (time: number) => `M${new Date(time).getMonth() + 1}`,
      },
      { get: (target: any, key: string) => target[key] ?? key }
    );
    const book = buildExport(txs, [], { labels, currencySymbol: "$", now: noon(16) })!;
    const value = (cell: any) => (cell && typeof cell === "object" ? cell.value : cell);
    const rows = book.sheets[0].rows.map((row: any[]) => row.map(value));
    const header = rows.findIndex((row: any[]) => row[0] === "month");
    const december = rows[header + 1];
    const column = (name: string) => rows[header].indexOf(name);
    assert.deepEqual(
      [cents(december[column("income")]), cents(december[column("expenses")])],
      [300000, 70000],
      "export income 3,000 and expenses 700, as Spent shows"
    );
  }
);

// ------------------------------------------------------------------ MR-36

test(
  "MR-36: the currency belongs to the budget, so a partner's phone set to another currency uses the budget's",
  async () => {
    // expects src/services/savingsPlan.ts: BudgetPlan.currency kept by cleanPlan,
    // and export budgetCurrency(plan: BudgetPlan, phoneCurrency: string): string
    // (the budget's currency; the phone's only while the budget has none).
    // README §2.1 and D11: "Currency belongs to the budget, not the phone."
    //
    // The owner uses USD; the partner's phone is in Japanese (JPY).
    const plan = cleanPlan({ ...EMPTY_PLAN, rev: 3, currency: "USD" }) as any;
    assert.equal(plan.currency, "USD", "the budget plan keeps its currency");

    const module = (await import("../src/services/savingsPlan.ts")) as any;
    assert.equal(
      typeof module.budgetCurrency,
      "function",
      "expects src/services/savingsPlan.ts export budgetCurrency"
    );
    const partner = module.budgetCurrency(plan, "JPY");
    assert.equal(partner, "USD", "the partner sees the budget's USD, not the phone's JPY");
    assert.equal(module.budgetCurrency(EMPTY_PLAN, "JPY"), "JPY", "before the budget has one, the phone's is used");

    // So the partner's phone rounds in cents: 12.34 stays 12.34 (with JPY it would be 12).
    try {
      setActiveCurrency(partner, "en-US");
      assert.equal(cents(roundMoney(12.34)), 1234);
    } finally {
      setActiveCurrency("USD", "en-US");
    }
  }
);
