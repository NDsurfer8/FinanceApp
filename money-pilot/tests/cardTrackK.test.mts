// Card rules from the money-rules review (track K): D15 answers, the order
// of a "set" entered on a later day, and the older card balance lines the
// month's sums read. Run with: npm test
process.env.TZ = "America/New_York";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cardEntry,
  cardOwed,
  isOlderCardBalance,
  needsCardBalance,
  olderCardEntries,
  OLDER_CARD_PAID,
  OLDER_CARD_BALANCE,
  paymentExcess,
} from "../src/services/creditCard.ts";

const DEC = 11;
const at = (day: number, hour = 12, month = DEC) => new Date(2026, month, day, hour);
const noon = (day: number, month = DEC) => at(day, 12, month).getTime();
const cents = (value: number) => Math.round(value * 100);
let n = 0;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `k${++n}`,
  type,
  amount,
  date,
  createdAt: date,
  description: type,
  category: "Food",
  userId: "u",
  ...extra,
});
const credit = (amount: number, date: number, extra: any = {}) =>
  entry("expense", amount, date, { paymentType: "credit", ...extra });

test("a 'set' entered the next day for an earlier day holds the purchases entered before it", () => {
  // Dec 10 09:00: 100 on the card. Dec 11: "I owed 100 on Dec 10".
  const bought = credit(100, noon(10), { createdAt: at(10, 9).getTime() });
  const set = { ...cardEntry("set", 100, at(11, 9), "u", at(10)), id: "s1" };
  const owed = cardOwed([bought, set], [], at(12));
  assert.equal(cents(owed.owed), 10000, "100 owed, not 200");
  assert.deepEqual(olderCardEntries([bought, set], [], 2026, DEC), [], "no older card balance");
});

test("D7: a purchase dated before a set but entered after it counts on top of the set", () => {
  const set = { ...cardEntry("set", 100, at(10, 15), "u"), id: "s1" };
  const late = credit(40, noon(9), { createdAt: at(11, 9).getTime() });
  assert.equal(cents(cardOwed([set, late], [], at(12)).owed), 14000);
});

test("D21: a payment above what was known is asked about; not answered or 'credit' leaves a credit, 'older' books the extra", () => {
  const pay = entry("income", 3000, noon(1));
  const bought = credit(100, noon(2));
  const paid = { ...cardEntry("paid", 250, at(8, 15), "u"), id: "p1" };
  const list = [pay, bought, paid];
  assert.equal(cents(paymentExcess(list, [], paid, at(9))), 15000, "150 above the 100 known");

  // Not answered (D21): a 150 credit on the card, no older balance; still
  // to be asked.
  const open = cardOwed(list, [], at(9));
  assert.equal(cents(open.owed), -15000);
  assert.equal(cents(open.beyond), 0);
  assert.equal(open.unanswered.length, 1);
  assert.deepEqual(olderCardEntries(list, [], 2026, DEC), []);

  // Answered "older balance" ("No, I owed more"): the extra is a line of
  // older card balance paid, nothing is owed, nothing left to ask.
  const older = { ...paid, cardExcess: "older" };
  const asOlder = [pay, bought, older];
  assert.equal(paymentExcess(asOlder, [], older, at(9)), 0);
  assert.equal(cents(cardOwed(asOlder, [], at(9)).owed), 0);
  const lines = olderCardEntries(asOlder, [], 2026, DEC);
  assert.equal(lines.length, 1);
  assert.equal(cents(lines[0].amount), 15000);
  assert.equal(lines[0].description, OLDER_CARD_PAID);
  assert.equal(lines[0].type, "expense");
  assert.ok(isOlderCardBalance(lines[0]), "flagged: not spending in Spent, Year or export");

  // Answered "credit": a 150 credit on the card, no older balance.
  const asCredit = { ...paid, cardExcess: "credit" };
  const creditList = [pay, bought, asCredit];
  assert.equal(cents(cardOwed(creditList, [], at(9)).owed), -15000);
  assert.equal(cents(cardOwed(creditList, [], at(9)).beyond), 0);
  assert.deepEqual(olderCardEntries(creditList, [], 2026, DEC), []);
  // The credit pays the next purchase.
  const next = [...creditList, credit(100, noon(10))];
  assert.equal(cents(cardOwed(next, [], at(11)).owed), -5000);
});

test("a set above what was known is an older card balance; one below it is a negative line", () => {
  const bought = credit(100, noon(2));
  const up = { ...cardEntry("set", 400, at(10, 15), "u"), id: "s1" };
  const lines = olderCardEntries([bought, up], [], 2026, DEC);
  assert.equal(lines.length, 1);
  assert.equal(cents(lines[0].amount), 30000);
  assert.equal(lines[0].description, OLDER_CARD_BALANCE);
  const down = { ...cardEntry("set", 60, at(10, 15), "u"), id: "s2" };
  assert.equal(cents(olderCardEntries([bought, down], [], 2026, DEC)[0].amount), -4000);
});

test("older card balance lines are the month's own, and a list added to is read again", () => {
  const none: any[] = [];
  // A payment the person said covered older debt (D21).
  const list: any[] = [{ ...cardEntry("paid", 300, at(8, 15), "u"), id: "p1", cardExcess: "older" }];
  assert.equal(cents(olderCardEntries(list, none, 2026, DEC)[0].amount), 30000);
  list.push(credit(100, noon(2)));
  assert.equal(cents(olderCardEntries(list, none, 2026, DEC)[0].amount), 20000);
  assert.deepEqual(olderCardEntries(list, none, 2027, 0), [], "nothing in January");
});

test("D17: asked once when the card is used and its balance was never given", () => {
  assert.equal(needsCardBalance([], [], at(10)), false, "no card use");
  const used = [credit(50, noon(3))];
  assert.equal(needsCardBalance(used, [], at(10)), true);
  const given = [...used, { ...cardEntry("set", 50, at(10, 9), "u"), id: "s1" }];
  assert.equal(needsCardBalance(given, [], at(10)), false);
});
