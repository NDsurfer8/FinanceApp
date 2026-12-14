import { test } from "node:test";
import assert from "node:assert/strict";
import { monthFigures, behindOf, jarHeldNow } from "../src/services/monthSummary.ts";
import { planCorrection } from "../src/services/correction.ts";
import { explainToday } from "../src/services/explainToday.ts";
import { carryInto } from "../src/services/savings.ts";

const noon = (d: number, m = 11) => new Date(2026, m, d, 12).getTime();
let n = 0;
const e = (type: string, amount: number, day: number, m = 11, extra: any = {}) => ({
  id: `p${++n}`, type, amount, date: noon(day, m), createdAt: noon(day, m), category: "Food", description: type, ...extra,
});
const now = new Date(2026, 11, 10, 15);
const NOV = 2026 * 12 + 10, DEC = 2026 * 12 + 11;

test("a November jar move changed after a December balance: the bank still says what was given", () => {
  // November: 2000 in, 1000 spent, 300 moved to the jar (700 left over).
  // December: 2000 in, 500 spent. The bank really has 2500.
  const move = e("expense", 300, 20, 10, { toSavings: true, category: "Savings" });
  let txs: any[] = [e("income", 2000, 1, 10), e("expense", 1000, 5, 10), move, e("income", 2000, 1), e("expense", 500, 5)];
  const carried = carryInto(txs, [], NOV, DEC, now);
  const given = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now, balance: 2500, carried, uid: "u" });
  txs = [...txs, { ...(given.entry ?? given.pin), id: "c" }];

  // The November move is deleted afterwards: nothing left the bank.
  const after = txs.filter((tx) => tx !== move);
  const carried2 = carryInto(after, [], NOV, DEC, now);
  const shown = planCorrection({ transactions: after, recurringTransactions: [], goal: 0, now, carried: carried2 });
  assert.equal(shown.appBalance, 2500, "Update balance's figure");
  const f = monthFigures(after, [], 0, now, carried2);
  const how = explainToday(f.today, {
    income: f.month.income, expenses: f.month.expenses, setAside: 0,
    behind: behindOf(f.month.income, f.month.expenses, carried2), now, carried: carried2, owed: 0,
    held: jarHeldNow(after, f.month.income, f.month.expenses, now),
  })!;
  assert.equal(how.have.lines.find((line) => line.key === "how.in_bank")!.amount, 2500, "In your bank");
  // Typing the same balance again changes nothing.
  const again = planCorrection({ transactions: after, recurringTransactions: [], goal: 0, now, carried: carried2, balance: 2500, uid: "u" });
  assert.equal(again.entry?.amount ?? 0, 0);
});

test("a move this month after the balance was given: the bank is unchanged", () => {
  let txs: any[] = [e("income", 2000, 1), e("expense", 500, 5)];
  const given = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now, balance: 1500, carried: 0, uid: "u" });
  txs = [...txs, { ...(given.entry ?? given.pin), id: "c" }];
  const moved = [...txs, e("expense", 200, 10, 11, { toSavings: true, category: "Savings" })];
  assert.equal(planCorrection({ transactions: moved, recurringTransactions: [], goal: 0, now, carried: 0 }).appBalance, 1500);
});
