// What Quick Add does with what the model understood. The model's answers
// here are written by hand (stand-ins): these tests check the app's own
// decisions, not the model. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import {
  existingItemsFor,
  itemKey,
  sortUnderstood,
} from "../src/services/quickAddRules.ts";
import { occurrencesForMonth, withDueDay } from "../src/services/recurring.ts";

const bill = (name: string, extra: any = {}) => ({
  id: name,
  name,
  type: "expense",
  isActive: true,
  ...extra,
});
const said = (description: string, repeats = "monthly", type = "expense") => ({
  description,
  repeats,
  type,
  amount: 20,
});

test("a name is the same however it is spaced, capitalised or punctuated", () => {
  const key = itemKey("AppleCare");
  for (const other of ["Apple Care", "apple-care", "APPLECARE+", " Apple  Care. "]) {
    assert.equal(itemKey(other), key, other);
  }
  assert.equal(itemKey("Café Crème"), itemKey("cafe creme"));
});

test("words for the kind of thing do not make it a different item", () => {
  assert.equal(itemKey("Netflix subscription"), itemKey("Netflix"));
  assert.equal(itemKey("Gym membership"), itemKey("gym"));
  // ...unless they are all there is.
  assert.notEqual(itemKey("Bill"), "");
  assert.notEqual(itemKey("Phone bill"), itemKey("Internet bill"));
});

test("different things stay different", () => {
  assert.notEqual(itemKey("Apple Music"), itemKey("AppleCare"));
  assert.notEqual(itemKey("Car insurance"), itemKey("Car payment"));
  assert.equal(itemKey(""), "");
  assert.equal(itemKey(undefined), "");
});

test("only active items of the same kind count as already there", () => {
  const templates = [
    bill("Netflix"),
    bill("Spotify", { isActive: false }),
    bill("Salary", { type: "income" }),
  ];
  assert.equal(existingItemsFor(templates, said("netflix")).length, 1);
  assert.equal(existingItemsFor(templates, said("Spotify")).length, 0, "stopped");
  assert.equal(existingItemsFor(templates, said("Salary")).length, 0, "a bill, not the pay");
  assert.equal(existingItemsFor(templates, said("Salary", "monthly", "income")).length, 1);
  assert.equal(existingItemsFor(templates, said("")).length, 0);
});

test("describing a bill the budget has neither adds it again nor pays it", () => {
  const templates = [bill("Apple Care")];
  const { keep, alreadyThere } = sortUnderstood(
    [said("AppleCare"), said("Internet")],
    templates
  );
  assert.deepEqual(keep.map((item) => item.description), ["Internet"]);
  assert.deepEqual(alreadyThere.map((item) => item.description), ["AppleCare"]);
});

test("reporting a payment always goes on, to settle the bill it matches", () => {
  const templates = [bill("Netflix")];
  const { keep, alreadyThere } = sortUnderstood([said("Netflix", "none")], templates);
  assert.equal(keep.length, 1);
  assert.equal(alreadyThere.length, 0);
});

test("a whole budget in one go: every new standing item is kept", () => {
  const found = [
    said("Salary", "monthly", "income"),
    said("Mortgage"),
    said("HOA"),
    said("Internet"),
    said("Netflix"),
  ];
  const { keep, alreadyThere } = sortUnderstood(found, [bill("Netflix")]);
  assert.equal(keep.length, 4);
  assert.deepEqual(alreadyThere.map((item) => item.description), ["Netflix"]);
});

// --- repeating items by the month (services/recurring)

const monthly = (day: number, amount: number) => ({
  id: "n",
  name: "Netflix",
  type: "expense",
  category: "Subscriptions",
  amount,
  frequency: "monthly",
  isActive: true,
  startDate: new Date(2026, 0, day, 12).getTime(),
});
const amountIn = (template: any, year: number, monthIndex: number) =>
  occurrencesForMonth([template], [], year, monthIndex)[0]?.amount;

test("a yearly bill comes round once a year", () => {
  const template = { ...monthly(15, 180), frequency: "yearly" };
  assert.equal(amountIn(template, 2026, 0), 180);
  assert.equal(amountIn(template, 2026, 6), undefined);
  assert.equal(amountIn(template, 2027, 0), 180);
});

// --- moving a bill to another day of the month (services/recurring)

test("a bill moved to another day falls on it every month, short months too", () => {
  const dayIn = (template: any, year: number, monthIndex: number) =>
    new Date(occurrencesForMonth([template], [], year, monthIndex)[0].date).getDate();
  const moved = withDueDay(monthly(10, 50), 31);
  assert.equal(dayIn(moved, 2026, 11), 31);
  assert.equal(dayIn(moved, 2027, 1), 28);
  assert.equal(dayIn(moved, 2027, 2), 31);
  // Still one a month, from the month it started.
  assert.equal(occurrencesForMonth([moved], [], 2026, 0).length, 1);
  assert.equal(occurrencesForMonth([moved], [], 2025, 11).length, 0);
});

test("pay every two weeks is not moved by a day of the month", () => {
  const paycheck = { ...monthly(1, 3000), everyDays: 14 };
  assert.equal(withDueDay(paycheck, 20), paycheck);
});
