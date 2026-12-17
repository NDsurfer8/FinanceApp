// Regression tests for bugs MR-19 to MR-27 (docs/money-rules/bugs.md), each
// asserting the rule as docs/money-rules/README.md (v3) states it. Expected
// values are worked out by hand in whole cents (shown in dollars in the
// comments; every sum is exact in minor units).
//
// These are marked todo until the bug is fixed. To see them fail:
//   REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressions3.test.mts
process.env.TZ = "America/New_York";

import { test } from "node:test";
import assert from "node:assert/strict";
import { monthFigures, daysAhead } from "../src/services/monthSummary.ts";
import { explainToday } from "../src/services/explainToday.ts";
import { affordCheck } from "../src/services/afford.ts";
import { planCorrection, overdueOf } from "../src/services/correction.ts";
import { carryInto, savingsJar } from "../src/services/savings.ts";
import { cardOwed } from "../src/services/creditCard.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";

const todo = (id: string) => ({ todo: process.env.REGRESSION_STRICT ? undefined : `${id}: not fixed yet` });

// December 2026 unless a month is given (0 = January).
const noon = (day: number, month = 11, year = 2026) => new Date(year, month, day, 12).getTime();
const at = (day: number, hour: number, month = 11, year = 2026) => new Date(year, month, day, hour);
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `e${n++}`,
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
const repeating = (type: string, amount: number, start: number, extra: any = {}) => ({
  id: `r${n++}`,
  type,
  amount,
  name: type === "income" ? "Pay" : "Bill",
  category: type === "income" ? "Salary" : "Bills",
  frequency: "monthly",
  startDate: start,
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
  ...extra,
});
/** A tick of a repeating item, on its own day. */
const tick = (item: any, day: number, month = 11) =>
  entry(item.type, item.amount, noon(day, month), {
    recurringTransactionId: item.id,
    scheduledFor: noon(day, month),
    paidByCheck: true,
  });

/** Repeating pay waits for a tick (as every budget does since the changeover). */
const confirmMode = () => setIncomeConfirmedFrom(noon(1, 9));
const plainMode = () => setIncomeConfirmedFrom(null);

// ---------------------------------------------------------------- MR-19

test(
  "MR-19: Spent's 'Left to spend' is the same number as How Today's: min(A, L), until payday",
  todo("MR-19"),
  async () => {
    // Expects src/services/spentLeft.ts export
    //   leftToSpendHeadline(transactions, recurringTransactions, goal, now, carried?)
    //     => { amount: number; until: number | null }
    // (README D5: one "Left to spend" everywhere, the smaller of A and L,
    // labelled "until <P>" when A is the smaller, "this month" otherwise).
    // Today Spent shows balanceByEntries (the bank figure) under the words
    // "Left this month" while reminders use the same words for L.
    confirmMode();
    try {
      const pay1 = repeating("income", 2000, noon(1, 10));
      const pay2 = repeating("income", 2000, noon(21, 10));
      const phone = repeating("expense", 80, noon(18, 10));
      const rent = repeating("expense", 1200, noon(26, 10));
      const txs = [tick(pay1, 1), entry("expense", 600, noon(10))];
      const rec = [pay1, pay2, phone, rent];
      const now = at(16, 19);
      // B   = 2,000 − 600 = 1,400 (Spent shows this today, as "Left this month")
      // L   = 2,000 + 2,000 − 600 − 80 − 1,200 = 2,120
      // P   = Dec 21 (pay 2), H = Jan 1. cash(t): Dec 16 1,400; Dec 18 1,320;
      //       Dec 21 +2,000 = 3,320; Dec 26 −1,200 = 2,120. A = min = 1,320
      // Headline = min(1,320, 2,120) = 1,320, "until Dec 21"
      const { leftToSpendHeadline } = await import("../src/services/spentLeft.ts");
      const headline = leftToSpendHeadline(txs, rec, 0, now, 0);
      assert.equal(headline.amount, 1320);
      assert.ok(headline.until !== null, "A < L, so it reads 'until <P>'");
      assert.equal(new Date(headline.until).getDate(), 21);
    } finally {
      plainMode();
    }
  }
);

// ---------------------------------------------------------------- MR-20

test(
  "MR-20: How Today's until-payday lines include refunds and jar take-outs and add up to the money in hand",
  todo("MR-20"),
  () => {
    confirmMode();
    try {
      const pay1 = repeating("income", 2000, noon(1, 10));
      const pay2 = repeating("income", 2000, noon(21, 10));
      const txs = [
        tick(pay1, 1),
        entry("expense", 1500, noon(5)),
        entry("expense", 200, noon(6), { toSavings: true, category: "Savings" }),
        entry("income", 100, noon(8), { refund: true, paymentType: "debit", category: "Food" }),
        entry("income", 100, noon(9), { fromSavings: true, category: "Savings" }),
      ];
      const now = at(16, 19);
      // B     = 2,000 − 1,500 + 100 refund = 600 (moves into and out of
      //         savings do not touch the bank)
      // S     = Moved = 200 − 100 = 100, protected, not cash
      // A     = B − DueBeforeP 0 − Ahead 0 − SaveHeld 0 − C 0 − S 100 = 500
      // L     = 4,000 − 1,500 + 100 + 100 − 200 = 2,500, so A < L: hand basis
      // The breakdown must total 500. Today it lists received 2,000 and
      // spent −1,700 (the move inside it) and leaves out the refund and the
      // take-out: 300.
      const figures = monthFigures(txs, [pay1, pay2], 0, now, 0);
      assert.equal(figures.today?.basis.kind, "hand", "setup: A < L, so the until-payday view");
      const how = explainToday(figures.today, {
        income: figures.month.income,
        expenses: figures.month.expenses,
        setAside: figures.saving,
        behind: 0,
        now,
        carried: 0,
        owed: 0,
        held: 100,
      })!;
      assert.equal(how.have.total, 500);
    } finally {
      plainMode();
    }
  }
);

// ---------------------------------------------------------------- MR-21

test(
  "MR-21: the graph's coming days show what Today will show then, short days below zero",
  todo("MR-21"),
  () => {
    // E46/E47 (examples.md): trying 700 today with 600 in hand.
    confirmMode();
    try {
      const payA = repeating("income", 2000, noon(1, 10));
      const payB = repeating("income", 2000, noon(15, 10));
      const rent = repeating("expense", 1000, noon(1, 10));
      const utilities = repeating("expense", 300, noon(20, 10));
      const txs = [tick(payA, 1), tick(rent, 1), entry("expense", 400, noon(3))];
      const rec = [payA, payB, rent, utilities];
      const now = at(10, 15);
      const figures = monthFigures(txs, rec, 0, now, 0);
      const days = daysAhead(
        figures.month.income,
        figures.month.expenses,
        figures.left,
        now,
        figures.month.usedBefore,
        figures.saving,
        0,
        31,
        { ahead: 0, amount: 700 }
      );
      // With 700 entered today: B = 2,000 − 1,000 − 400 − 700 = −100.
      // Dec 11–14: cash(t) = −100 until pay B on Dec 15, so A = −100 and
      // Today would say "short 100 until Dec 15" on each of those days:
      // the graph must draw −100, not 0.
      assert.deepEqual(
        days.slice(0, 4).map((day) => ({ day: new Date(day.date).getDate(), amount: day.amount, short: day.short })),
        [11, 12, 13, 14].map((day) => ({ day, amount: -100, short: true }))
      );
      // Dec 15 (payday): the −100 is taken from the new run first:
      // (2,000 − 300 utilities − 100) ÷ 17 days = 94.117… → 94.12
      assert.equal(days[4].amount, 94.12);
    } finally {
      plainMode();
    }
  }
);

// ---------------------------------------------------------------- MR-22

test(
  "MR-22: a typed balance is not income for the monthly saving",
  todo("MR-22"),
  () => {
    // No pay entered; the starting balance 279 is typed; saving goal 500.
    const now = at(16, 10);
    const plan = planCorrection({ transactions: [], recurringTransactions: [], goal: 500, now, balance: 279, uid: "u" });
    const txs = [{ ...plan.entry, id: "balance" }];
    const figures = monthFigures(txs, [], 500, now, 0);
    // SaveM = min(Goal 500, pay + one-off income 0) = 0 (D9: corrections
    // never count). L = correction 279 − SaveM 0 = 279.
    // Today the 279 is taken as saving: saving 279, L 0.
    assert.equal(figures.saving, 0);
    assert.equal(figures.left, 279);
  }
);

// ---------------------------------------------------------------- MR-23

test(
  "MR-23: Can I afford it answers 'Not right now', most 0, when the month has nothing left",
  todo("MR-23"),
  () => {
    // E45 (examples.md): pay 2,400 on Dec 1 (ticked), bills 1,800 (Dec 5),
    // 500 (Dec 15), 300 (Dec 25); read on Dec 2.
    confirmMode();
    try {
      const pay = repeating("income", 2400, noon(1, 10));
      const rent = repeating("expense", 1800, noon(5, 10));
      const car = repeating("expense", 500, noon(15, 10));
      const phone = repeating("expense", 300, noon(25, 10));
      const txs = [tick(pay, 1)];
      // L = 2,400 − 2,600 = −200. A = 2,400 − 2,600 − Ahead 200 = −400.
      // most = max(0, min(−200, −400)) = 0 → "Not right now", most 0.
      // Today affordCheck returns null: no answer at all.
      const answer = affordCheck(txs, [pay, rent, car, phone], 0, at(2, 10), 100, 0);
      assert.deepEqual(answer, { kind: "no", most: 0 });
    } finally {
      plainMode();
    }
  }
);

// ---------------------------------------------------------------- MR-24

test(
  "MR-24: a bill left unticked in an ended month stays owed: asked about, not counted as paid",
  todo("MR-24"),
  () => {
    // November: 3,000 income typed on Nov 1; rent 1,000 due Nov 20, never
    // ticked. The real bank on Dec 5 is 3,000 (the rent never left it).
    const rent = repeating("expense", 1000, noon(20, 10));
    const txs = [entry("income", 3000, noon(1, 10))];
    const now = at(5, 10);
    // D8: the unpaid November rent appears as overdue on Update balance.
    const overdue = overdueOf(txs, [rent], now);
    assert.ok(
      overdue.some((tx: any) => tx.recurringTransactionId === rent.id && new Date(tx.date).getMonth() === 10),
      "November's unpaid rent is asked about"
    );
    // result(Nov) = income received 3,000 − bills paid 0 = 3,000 (README §3:
    // an unpaid bill is not an expense of its month; it stays Due).
    const carried = carryInto(txs, [rent], 2026 * 12 + 10, 2026 * 12 + 11, now);
    assert.equal(carried, 3000);
    // B by the app's record = 3,000, so typing the real 3,000 books no
    // correction. Today the app expects 2,000 and books +1,000 of
    // spendable money while the rent is still owed.
    const plan = planCorrection({ transactions: txs, recurringTransactions: [rent], goal: 0, now, balance: 3000, carried, uid: "u" });
    assert.equal(plan.appBalance, 3000);
    assert.equal(plan.entry, null);
  }
);

// ---------------------------------------------------------------- MR-25

test(
  "MR-25: an earlier-dated purchase confirmed as already in a typed balance is not taken off twice",
  todo("MR-25"),
  () => {
    // E43 (examples.md). Pay 3,000 ticked Dec 1; groceries 200 on Dec 5;
    // lunch 50 on Dec 6 not entered. Dec 9 10:00: balance typed, 2,750.
    confirmMode();
    try {
      const pay = repeating("income", 3000, noon(1, 10));
      const base = [tick(pay, 1), entry("expense", 200, noon(5))];
      const typed = planCorrection({
        transactions: base,
        recurringTransactions: [pay],
        goal: 0,
        now: at(9, 10),
        balance: 2750,
        uid: "u",
      });
      assert.equal(typed.entry?.amount, 50, "setup: 50 'Spending not tracked'");
      const withBalance = [...base, { ...typed.entry, id: "balance" }];
      // Dec 10 10:00: the lunch is entered, dated Dec 6 (before the balance).
      const lunch = { ...entry("expense", 50, noon(6)), createdAt: at(10, 10).getTime() };
      const now = at(10, 11);
      const read = (txs: any[]) => ({
        bank: planCorrection({ transactions: txs, recurringTransactions: [pay], goal: 0, now }).appBalance,
        left: monthFigures(txs, [pay], 0, now, 0).left,
      });
      // D7, unanswered: the cautious reading, spending not yet in the
      // balance: B = 2,750 − 50 = 2,700, L = 2,700.
      assert.deepEqual(read([...withBalance, lunch]), { bank: 2700, left: 2700 });
      // D7, answered "Yes, it was in the balance" (inBalance): the
      // correction absorbs it. B = 2,750 (as typed); L = 3,000 − 200 − 50
      // = 2,750 (the "not tracked" 50 is replaced by the lunch, not added).
      // Today the flag is ignored: 2,700 and 2,700.
      assert.deepEqual(read([...withBalance, { ...lunch, inBalance: true }]), { bank: 2750, left: 2750 });
    } finally {
      plainMode();
    }
  }
);

// ---------------------------------------------------------------- MR-26

test(
  "MR-26: an earlier month's overspend is not also taken out of the savings jar",
  todo("MR-26"),
  () => {
    // November: 700 in, 1,000 spent → result −300 (Behind, inside L).
    // December: 1,000 in on Dec 1, 300 spent on Dec 5, saving goal 500.
    const txs = [
      entry("income", 700, noon(1, 10)),
      entry("expense", 1000, noon(10, 10)),
      entry("income", 1000, noon(1)),
      entry("expense", 300, noon(5)),
    ];
    const now = at(16, 10);
    const carryStart = 2026 * 12 + 10;
    const carried = carryInto(txs, [], carryStart, 2026 * 12 + 11, now);
    assert.equal(carried, -300, "setup: November overspent 300");
    // SaveM = min(500, 1,000) = 500. L = 1,000 − 300 − 500 − 300 = −100.
    // B = −300 + 1,000 − 300 = 400.
    // SaveNow = min(shares received 500, SaveM + min(L, 0) = 400,
    //               B − 0 − 0 − 0 − S 0 = 400) = 400; SaveHeld = 400.
    // (The screen's own "this month" figure, saving − min(−L, saving)
    // = 500 − 100, is already 400 here.)
    const keptSoFar = 400;
    // Savings total (D9) = S + SaveHeld = 0 + 400 = 400. The −300 shows
    // only as Behind inside L, never in the jar. Today the jar lists
    // November at −300 as well: 100.
    const jar = savingsJar(txs, [], carryStart, keptSoFar, now);
    assert.equal(jar.total, 400);
    assert.ok(!jar.entries.some((line) => line.kind === "month" && line.amount < 0), "no negative month in the jar");
  }
);

// ---------------------------------------------------------------- MR-27

test(
  "MR-27: credit purchases in the months before card tracking make the card 'in use'",
  todo("MR-27"),
  () => {
    // 600 bought on credit in November (before CARD_TRACKING_START, Dec 1).
    // In December "Credit card" 600 paid from the bank must be saved as a
    // card payment, not as new spending, so the screens need inUse = true.
    // Today inUse looks only from Dec 1, so with no December card activity
    // the payment is saved as spending and November's 600 counts twice
    // (December Left 1,400 instead of 2,000).
    const txs = [
      entry("income", 3000, noon(1, 10)),
      entry("expense", 600, noon(12, 10), { paymentType: "credit" }),
      entry("income", 2000, noon(1)),
    ];
    assert.equal(cardOwed(txs, [], at(5, 10)).inUse, true);
  }
);
