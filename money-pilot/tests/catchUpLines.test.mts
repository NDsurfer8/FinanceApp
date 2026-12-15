import { test } from "node:test";
import assert from "node:assert/strict";
import { planCorrection } from "../src/services/correction.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
const noon = (d: number) => new Date(2026, 11, d, 12).getTime();
let n = 0;
const e = (type: string, amount: number, day: number, extra: any = {}) => ({ id: `x${++n}`, type, amount, date: noon(day), createdAt: noon(day), description: type, category: "Food", userId: "u", ...extra });
const rep = (type: string, amount: number, day: number, extra: any = {}) => ({ id: `r${++n}`, type, amount, name: "Item", description: "Item", category: "Other", frequency: "monthly", startDate: new Date(2026, 10, day, 12).getTime(), createdAt: new Date(2026, 9, 1).getTime(), isActive: true, userId: "u", ...extra });
const now = new Date(2026, 11, 10, 15);
test("Update balance: the lines under the balance always add up to its result", () => {
setIncomeConfirmedFrom(null);
let checked = 0, bad = 0; const shown: string[] = [];
for (const pay2 of [0, 1500]) for (const bill of [0, 400]) for (const card of [0, 120]) for (const move of [0, 300]) for (const take of [0, 100])
for (const carried of [0, 700, -500]) for (const goal of [0, 300, 4000]) for (const balance of [500, 2200]) {
  const txs: any[] = [e("income", 2000, 1), e("expense", 600, 5)];
  if (card) txs.push(e("expense", card, 6, { paymentType: "credit" }));
  if (move) txs.push(e("expense", move, 7, { toSavings: true, category: "Savings" }));
  if (take) txs.push(e("income", take, 8, { fromSavings: true, category: "Savings" }));
  const rec: any[] = [];
  if (pay2) rec.push(rep("income", pay2, 20, { name: "Pay" }));
  if (bill) rec.push(rep("expense", bill, 25, { name: "Rent" }));
  const plan: any = planCorrection({ transactions: txs, recurringTransactions: rec, goal, now, balance, carried, uid: "u" });
  const lines = balance - (!plan.until && plan.carried > 0 ? plan.carried : 0) - plan.held
    + plan.toCome - plan.bills - plan.ahead - plan.owed - plan.saving;
  const sum = Math.round(lines * 100) / 100;
  const result = plan.result < 0 ? plan.result : plan.result;
  checked++;
  // A month that is over shows how far over (the lines then run past zero).
  if (Math.abs(sum - result) > 0.01) { bad++; if (shown.length < 8) shown.push(JSON.stringify({ pay2, bill, card, move, take, carried, goal, balance, until: !!plan.until, sum, result, saving: plan.saving, intoSavings: plan.intoSavings })); }
}
// Mirrors the lines CatchUpScreen shows (keep the two in step).
assert.equal(bad, 0, shown.join("\n"));
assert.ok(checked > 500);
});
