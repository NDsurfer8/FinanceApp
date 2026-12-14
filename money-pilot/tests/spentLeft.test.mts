import { test } from "node:test";
import assert from "node:assert/strict";
import { planCorrection } from "../src/services/correction.ts";
import { summarizeMonth, isCorrection, isRefund, toCents } from "../src/services/monthSummary.ts";
import { isExpectedIncome, isOccurrence, isAutoPaid } from "../src/services/recurring.ts";

const noon = (d: number) => new Date(2026, 11, d, 12).getTime();
let n = 0;
const e = (type: string, amount: number, day: number, extra: any = {}) => ({ id: `x${++n}`, type, amount, date: noon(day), createdAt: noon(day), description: type, category: type === "income" ? "Salary" : "Food", ...extra });
const now = new Date(2026, 11, 10, 15);

// Spent's "Left", worked out as ExpensesScreen does (keep the two in step).
const spentLeft = (txs: any[], rec: any[]) => {
  const month = summarizeMonth(txs, rec, 2026, 11);
  const received = month.income.filter((tx: any) => !isCorrection(tx) && !isRefund(tx) && !isExpectedIncome(tx, now)).reduce((s: number, tx: any) => s + tx.amount, 0);
  const expenses = [...month.expenses.filter((tx: any) => !tx.isAdjustment && (!isOccurrence(tx) || isAutoPaid(tx))), ...month.income.filter(isRefund)];
  const spent = expenses.reduce((s: number, tx: any) => s + (isRefund(tx) ? -1 : 1) * tx.amount, 0);
  return toCents(received - spent + month.adjustment);
};
const update = (txs: any[], balance: number, carried = 0) => {
  const plan = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now, balance, carried, uid: "u" });
  return [...txs.filter((tx) => !tx.isAdjustment), ...(plan.entry ? [{ ...plan.entry, id: "c" }] : [])];
};

test("Spent's Left follows a balance update", () => {
  const txs = [e("income", 3000, 1), e("expense", 500, 5)];
  assert.equal(spentLeft(txs, []), 2500);
  assert.equal(spentLeft(update(txs, 2000), []), 2000, "less in the bank than the entries say");
  assert.equal(spentLeft(update(txs, 2750), []), 2750, "more in the bank");
  // Given again: the new balance, not the two added up.
  assert.equal(spentLeft(update(update(txs, 2000), 2200), []), 2200);
  // Savings are in the bank too, but not this month's money.
  assert.equal(spentLeft(update(txs, 2300, 300), []), 2000);
  // Card purchases not yet paid off are still in the bank, but already spent.
  const card = [...txs, e("expense", 200, 6, { paymentType: "credit" })];
  assert.equal(spentLeft(update(card, 2500), []), 2300);
});
