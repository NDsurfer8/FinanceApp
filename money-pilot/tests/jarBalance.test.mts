import { test } from "node:test";
import assert from "node:assert/strict";
import { planCorrection } from "../src/services/correction.ts";
import { jarHeld, monthFigures } from "../src/services/monthSummary.ts";

// The savings jar is a label, not an account: money moved into it is still
// in the bank. Typing the true bank balance must not turn it back into
// money to spend.
const noon = (d: number, m = 11) => new Date(2026, m, d, 12).getTime();
let n = 0;
const e = (type: string, amount: number, day: number, extra: any = {}) => ({
  id: `j${++n}`, type, amount, date: noon(day, extra.month ?? 11), createdAt: noon(day, extra.month ?? 11),
  description: type, category: "Food", ...extra,
});
const now = new Date(2026, 11, 10, 15);
const plan = (txs: any[], balance: number) =>
  planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now, balance, carried: 0, uid: "u" });
const corrected = (txs: any[], balance: number) => {
  const entry = plan(txs, balance).entry;
  return entry && entry.amount !== 0 ? (entry.type === "income" ? entry.amount : -entry.amount) : 0;
};

test("typing the true bank balance after moving money into the jar: nothing to correct", () => {
  // 3000 in, 500 spent: the bank shows 2500, 100 of it labelled savings.
  const txs = [e("income", 3000, 1), e("expense", 500, 5), e("expense", 100, 6, { toSavings: true, category: "Savings" })];
  assert.equal(jarHeld(txs, now), 100);
  assert.equal(corrected(txs, 2500), 0);
  // Really 2450 in the bank: 50 less, and only that.
  assert.equal(corrected(txs, 2450), -50);
  // Taking 30 back out: still 2500 in the bank, nothing to correct.
  const taken = [...txs, e("income", 30, 7, { fromSavings: true, category: "Savings" })];
  assert.equal(jarHeld(taken, now), 70);
  assert.equal(corrected(taken, 2500), 0);
});

test("a move after the balance was given changes neither the bank nor the correction", () => {
  const txs = [e("income", 3000, 1), e("expense", 500, 5)];
  const entry = plan(txs, 2400).entry; // 100 less than the entries say
  const given = [...txs, { ...entry, id: "c" }];
  const before = monthFigures(given, [], 0, now).today!.left;
  const moved = [...given, e("expense", 200, 10, { toSavings: true, category: "Savings" })];
  // The same balance typed again: nothing new to correct.
  assert.equal(plan(moved, 2400).entry?.amount ?? 0, Math.abs(entry.amount));
  // Today has 200 less to spend (it went into the jar), not more.
  assert.ok(monthFigures(moved, [], 0, now).today!.left < before);
});

test("money moved into the jar in an earlier month is still in the bank too", () => {
  const txs = [e("expense", 300, 15, { month: 10, toSavings: true, category: "Savings" }), e("income", 2000, 1)];
  assert.equal(jarHeld(txs, now), 300);
  // A move dated later than now is not in yet.
  assert.equal(jarHeld([...txs, e("expense", 50, 20, { toSavings: true, category: "Savings" })], now), 300);
});
