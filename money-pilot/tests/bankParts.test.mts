// "Left this month" on Spent and the balance Update balance starts from:
// the second is the first plus money in the bank that is not this month's
// (earlier months' leftover, the savings jar, card spending not paid yet),
// to the cent, on every day of a month. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSampleBudget, SAMPLE_GOAL } from "../src/dev/sampleData";
import { planCorrection } from "../src/services/correction";
import {
  balanceByEntries,
  isCorrection,
  isFromSavings,
  isRefund,
  isSavingsMove,
  summarizeMonth,
  toCents,
} from "../src/services/monthSummary";
import { isAutoPaid, isExpectedIncome, isOccurrence, setIncomeConfirmedFrom } from "../src/services/recurring";
import { carryInto } from "../src/services/savings";

const sum = (items: any[]) => items.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

// Spent's "Left" as it was worked out on the screen before it used
// balanceByEntries: received, less spent, plus corrections and the jar.
const spentScreenLeft = (month: any, now: Date) => {
  const received = sum(
    month.income.filter(
      (tx: any) => !isCorrection(tx) && !isRefund(tx) && !isFromSavings(tx) && !isExpectedIncome(tx, now)
    )
  );
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const listed = [
    ...month.expenses.filter(
      (tx: any) => !tx.isAdjustment && !isSavingsMove(tx) && (!isOccurrence(tx) || isAutoPaid(tx, now.getTime()))
    ),
    ...month.income.filter(isRefund),
  ];
  const spent = listed
    .filter((tx) => Number(tx.date) < endOfToday)
    .reduce((total, tx) => total + (isRefund(tx) ? -1 : 1) * (Number(tx.amount) || 0), 0);
  const jarNet = sum(month.income.filter(isFromSavings)) - sum(month.expenses.filter(isSavingsMove));
  return toCents(received - spent + month.adjustment + jarNet);
};

const read = (transactions: any[], recurringTransactions: any[], now: Date) => {
  const index = now.getFullYear() * 12 + now.getMonth();
  const carried = carryInto(transactions, recurringTransactions, index - 1, index, now);
  const plan = planCorrection({ transactions, recurringTransactions, goal: SAMPLE_GOAL, now, carried });
  const month = summarizeMonth(transactions, recurringTransactions, now.getFullYear(), now.getMonth());
  return { plan, month, carried };
};

test("the balance placeholder is Left this month plus the money that is not this month's, every day", () => {
  setIncomeConfirmedFrom(null);
  for (let day = 1; day <= 31; day++) {
    const now = new Date(2026, 11, day, 15);
    const { transactions, recurringTransactions } = buildSampleBudget(now, "u");
    const { plan, month } = read(transactions, recurringTransactions, now);
    const parts = plan.bankParts;
    // Spent shows the same figure it always did, now from one function.
    assert.equal(balanceByEntries(month.income, month.expenses, now), spentScreenLeft(month, now), `day ${day}`);
    assert.equal(parts.month, spentScreenLeft(month, now), `day ${day}: the first line is Spent's figure`);
    // The lines add up to the grey amount, to the cent.
    assert.equal(
      toCents(parts.month + parts.earlier + parts.jar + parts.card),
      plan.appBalance,
      `day ${day}: the lines add up`
    );
  }
});

test("the sample on payday: every line as shown", () => {
  setIncomeConfirmedFrom(null);
  const now = new Date(2026, 11, 16, 15);
  const { transactions, recurringTransactions } = buildSampleBudget(now, "u");
  const { plan } = read(transactions, recurringTransactions, now);
  assert.deepEqual(plan.bankParts, { month: 2257.55, earlier: 1383, jar: 160, card: 142.4 });
  assert.equal(plan.appBalance, 3942.95);
});

test("after a balance is given, the placeholder is that balance and still adds up", () => {
  setIncomeConfirmedFrom(null);
  const now = new Date(2026, 11, 16, 15);
  const { transactions, recurringTransactions } = buildSampleBudget(now, "u");
  const { carried } = read(transactions, recurringTransactions, now);
  const given = planCorrection({ transactions, recurringTransactions, goal: SAMPLE_GOAL, now, carried, balance: 279, uid: "u" });
  const after = [...transactions, { ...given.entry, id: "c1" }];
  const { plan, month } = read(after, recurringTransactions, now);
  assert.equal(plan.appBalance, 279);
  assert.equal(plan.bankParts.month, spentScreenLeft(month, now));
  assert.equal(toCents(plan.bankParts.month + plan.bankParts.earlier + plan.bankParts.jar + plan.bankParts.card), 279);
});
