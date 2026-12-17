// Paying a card: what it does to the money to spend, and how Update balance
// catches card debt the app never saw. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { planCorrection } from "../src/services/correction.ts";
import { cardEntry, cardOwed, showsUnseenDebt } from "../src/services/creditCard.ts";
import { balanceByEntries, summarizeMonth } from "../src/services/monthSummary.ts";

const now = new Date(2026, 11, 14, 15);
const noon = (day: number) => new Date(2026, 11, day, 12).getTime();
let n = 0;
const entry = (type: string, amount: number, day: number, extra: any = {}) => ({
  id: `p${++n}`,
  type,
  amount,
  date: noon(day),
  createdAt: noon(day),
  description: type,
  category: type === "income" ? "Salary" : "Food",
  ...extra,
});
const paid = (amount: number, day: number) => cardEntry("paid", amount, now, "u", new Date(noon(day)));
/** A payment the person said covered older debt too ("No, I owed more", D21). */
const paidOlder = (amount: number, day: number) => ({ ...paid(amount, day), cardExcess: "older" });
const set = (amount: number, day: number) => cardEntry("set", amount, now, "u", new Date(noon(day)));

/** Money to spend by the entries, and what Update balance would save. */
const after = (txs: any[], bank: number) => {
  const month = summarizeMonth(txs, [], 2026, 11);
  const update = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now, carried: 0, balance: bank, uid: "u" });
  // A new balance replaces this month's earlier ones, as the app saves it.
  const kept = txs.filter((tx) => !update.replaced.includes(tx));
  const withUpdate = update.entry ? [...kept, { ...update.entry, id: "c" }] : kept;
  const fixed = summarizeMonth(withUpdate, [], 2026, 11);
  return {
    toSpend: balanceByEntries(month.income, month.expenses, now),
    afterUpdate: balanceByEntries(fixed.income, fixed.expenses, now),
    owed: cardOwed(withUpdate, [], now).owed,
  };
};

const pay = entry("income", 1000, 1);
const bought = entry("expense", 200, 5, { paymentType: "credit" });

test("a purchase on the card counts as spent the day it is made", () => {
  assert.equal(after([pay], 1000).toSpend, 1000);
  assert.deepEqual(after([pay, bought], 1000), { toSpend: 800, afterUpdate: 800, owed: 200 });
});

test("paying what the app knew was owed changes nothing to spend", () => {
  assert.deepEqual(after([pay, bought, paid(200, 10)], 800), { toSpend: 800, afterUpdate: 800, owed: 0 });
});

test("paying older debt too: it comes off what can be spent at once, and Update balance agrees", () => {
  // The statement was 500: 200 the app knew about, 300 from before, and
  // the person says so ("No, I owed more", D21): the 300 is "Older card
  // balance paid" on the payment day (MR-29).
  const txs = [pay, bought, paidOlder(500, 10)];
  assert.deepEqual(after(txs, 500), { toSpend: 500, afterUpdate: 500, owed: 0 });
  // And the next purchase is owed in full, not "already paid".
  const next = [...txs, entry("expense", 100, 12, { paymentType: "credit" })];
  assert.equal(cardOwed(next, [], now).owed, 100);
  // Not answered (D21): the 300 is a credit on the card. B = 1000 - 500 =
  // 500, C = 200 - 500 = -300, so L = B - C = 800 (a transfer leaves L as
  // it was) and Update balance with the real 500 changes nothing. The next
  // purchase of 100 uses the credit: C = -200.
  const open = [pay, bought, paid(500, 10)];
  assert.deepEqual(after(open, 500), { toSpend: 800, afterUpdate: 800, owed: -300 });
  assert.equal(cardOwed([...open, entry("expense", 100, 12, { paymentType: "credit" })], [], now).owed, -200);
});

test("setting what is owed higher: the difference comes off at once, and Update balance agrees", () => {
  // README §3 ruling: a set above what the app knew is older card debt (MR-29).
  assert.deepEqual(after([pay, bought, set(500, 10)], 1000), { toSpend: 500, afterUpdate: 500, owed: 500 });
});

test("a purchase entered late, before Update balance, makes it 'bought', not 'older debt'", () => {
  // Paid the 500 statement (saying it covered older debt, D21), then the
  // forgotten 100 of groceries (on the 3rd, on the card) is entered: it was
  // part of what was paid.
  const groceries = entry("expense", 100, 3, { paymentType: "credit" });
  const txs = [pay, bought, paidOlder(500, 10), groceries];
  assert.equal(cardOwed(txs, [], now).owed, 0);
  assert.equal(cardOwed(txs, [], now).beyond, 200, "only 200 is older debt now");
  // Only that 200 is taken off as older card balance (D21), and Update
  // balance with the real 500 agrees.
  assert.deepEqual(after(txs, 500), { toSpend: 500, afterUpdate: 500, owed: 0 });
});

test("entered after Update balance, it counts once more, as any purchase does; updating again puts it right", () => {
  const groceries = (method: string) => entry("expense", 100, 3, { paymentType: method });
  for (const method of ["credit", "debit"]) {
    // The 500 statement covered older debt, as the person said (D21).
    const txs = [pay, bought, paidOlder(500, 10)];
    const first = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now, carried: 0, balance: method === "credit" ? 500 : 400, uid: "u" });
    const later = [...txs, { ...first.entry, id: "c1" }, groceries(method)];
    // The bank: 500 (card) or 400 (paid from the bank). Updating again
    // with it gives exactly that, whatever came before.
    const bank = method === "credit" ? 500 : 400;
    const again = after(later, bank);
    assert.equal(again.afterUpdate, bank, method);
  }
});

test("the nudge: only when the card shows debt the app had not counted", () => {
  const txs = [pay, bought];
  const asks = (entry: any, list = txs) => showsUnseenDebt(list, [...list, entry], [], entry, now);
  assert.equal(asks(paid(200, 10)), false, "paying what was known");
  assert.equal(asks(paid(150, 10)), false, "paying part of it");
  // D21: the part above what was owed is asked about when the payment is
  // saved and is a credit on the card until answered, so it is no unseen
  // debt and needs no new bank balance.
  assert.equal(asks(paid(500, 10)), false, "paying more than was known");
  assert.equal(asks(paidOlder(500, 10)), false, "paying older debt too, said so");
  assert.equal(asks(set(500, 10)), true, "more owed than the app had");
  assert.equal(asks(set(150, 10)), false, "less owed (a payment not entered)");
  assert.equal(asks(entry("expense", 50, 10, { paymentType: "credit" })), false, "a purchase is not a card entry");
  // Editing a payment from 200 up to 500.
  const first = { ...paid(200, 10), id: "pay1" };
  const raised = { ...first, amount: 500 };
  assert.equal(showsUnseenDebt([...txs, first], [...txs, raised], [], raised, now), false);
});
