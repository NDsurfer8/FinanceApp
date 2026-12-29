import { test } from "node:test";
import assert from "node:assert/strict";
import { planCorrection } from "../src/services/correction.ts";
import { summarizeMonth, isCorrection, isFromSavings, isRefund, isSavingsMove, toCents } from "../src/services/monthSummary.ts";
import { isExpectedIncome, isOccurrence, isAutoPaid } from "../src/services/recurring.ts";

const noon = (d: number) => new Date(2026, 11, d, 12).getTime();
let n = 0;
const e = (type: string, amount: number, day: number, extra: any = {}) => ({ id: `x${++n}`, type, amount, date: noon(day), createdAt: noon(day), description: type, category: type === "income" ? "Salary" : "Food", ...extra });
const now = new Date(2026, 11, 10, 15);

// Spent's "Left", worked out as ExpensesScreen does (keep the two in step).
const spentFigures = (txs: any[], rec: any[]) => {
  const month = summarizeMonth(txs, rec, 2026, 11);
  const received = month.income.filter((tx: any) => !isCorrection(tx) && !isRefund(tx) && !isFromSavings(tx) && !isExpectedIncome(tx, now)).reduce((s: number, tx: any) => s + tx.amount, 0);
  const expenses = [...month.expenses.filter((tx: any) => !tx.isAdjustment && !isSavingsMove(tx) && (!isOccurrence(tx) || isAutoPaid(tx))), ...month.income.filter(isRefund)];
  const endOfToday = new Date(new Date(now).setHours(24, 0, 0, 0)).getTime();
  const spent = expenses.filter((tx: any) => tx.date < endOfToday).reduce((s: number, tx: any) => s + (isRefund(tx) ? -1 : 1) * tx.amount, 0);
  const jarNet = month.income.filter(isFromSavings).reduce((s: number, tx: any) => s + tx.amount, 0) - month.expenses.filter(isSavingsMove).reduce((s: number, tx: any) => s + tx.amount, 0);
  return { received: toCents(received), spent: toCents(spent), left: toCents(received - spent + month.adjustment + jarNet), shared: month.spent };
};
const spentLeft = (txs: any[], rec: any[]) => spentFigures(txs, rec).left;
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

test("the savings jar on Spent: moves are not spending, take-outs not income, and both change what is left", () => {
  const txs = [e("income", 3000, 1), e("expense", 500, 5)];
  const moved = [...txs, e("expense", 100, 6, { toSavings: true, category: "Savings" })];
  const taken = [...moved, e("income", 60, 7, { fromSavings: true, category: "Savings" })];
  assert.deepEqual(
    [spentFigures(taken, []).received, spentFigures(taken, []).spent, spentFigures(taken, []).left],
    [3000, 500, 2460]
  );
  // The same "spent" as Today's (the shared figure; no bills here).
  assert.equal(spentFigures(taken, []).spent, spentFigures(taken, []).shared);
  // The bank still holds the jar's 40 (a label, not an account): typing
  // the true balance changes nothing, and Left stays the bank less the jar.
  assert.equal(spentLeft(update(taken, 2500), []), 2460);
});
