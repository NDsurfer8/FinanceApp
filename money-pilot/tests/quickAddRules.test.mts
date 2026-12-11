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
import {
  nextAmountOf,
  occurrencesForMonth,
  withAmountFromNext,
  withDueDay,
} from "../src/services/recurring.ts";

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

test("the same bill at a new amount is a change of that bill, not a second one", () => {
  const { keep, alreadyThere } = sortUnderstood(
    [{ ...said("Netflix"), amount: 22 }],
    [bill("Netflix", { amount: 15.99 })]
  );
  assert.equal(alreadyThere.length, 0);
  assert.equal(keep.length, 1);
  assert.equal(keep[0].templateId, "Netflix");
  assert.equal(keep[0].was, 15.99);
});

test("the same bill at the same amount is left out", () => {
  const { keep, alreadyThere } = sortUnderstood(
    [{ ...said("Netflix"), amount: 15.99 }],
    [bill("Netflix", { amount: 15.99 })]
  );
  assert.equal(keep.length, 0);
  assert.equal(alreadyThere.length, 1);
});

test("two bills with the name: neither is changed", () => {
  const { keep, alreadyThere } = sortUnderstood(
    [{ ...said("Insurance"), amount: 150 }],
    [
      { ...bill("Insurance", { amount: 100 }), id: "car" },
      { ...bill("Insurance", { amount: 60 }), id: "home" },
    ]
  );
  assert.equal(keep.length, 0);
  assert.equal(alreadyThere.length, 1);
});

test("the amount compared is what the bill will next be, when that is given", () => {
  const { keep } = sortUnderstood(
    [{ ...said("Netflix"), amount: 22 }],
    [bill("Netflix", { amount: 15.99 })],
    { amountOf: () => 22 }
  );
  assert.equal(keep.length, 0);
});

test("a payment is never a change of the bill's amount", () => {
  const { keep } = sortUnderstood(
    [{ ...said("Netflix", "none"), amount: 22 }],
    [bill("Netflix", { amount: 15.99 })]
  );
  assert.equal(keep.length, 1);
  assert.equal(keep[0].templateId, undefined);
});

test("a monthly saving: new, changed, and the same as now", () => {
  const save = { ...said("Savings", "monthly", "saving"), amount: 1000 };
  const fresh = sortUnderstood([save], []);
  assert.equal(fresh.keep.length, 1);
  assert.equal(fresh.keep[0].was, undefined);

  const changed = sortUnderstood([save], [], { saving: 400 });
  assert.equal(changed.keep[0].was, 400);

  const unchanged = sortUnderstood([save], [], { saving: 1000 });
  assert.equal(unchanged.keep.length, 0);
  assert.equal(unchanged.alreadyThere.length, 1);
});

test("a bill named Savings is not the monthly saving", () => {
  const { keep } = sortUnderstood(
    [{ ...said("Savings", "monthly", "saving"), amount: 1000 }],
    [bill("Savings", { amount: 50 })]
  );
  assert.equal(keep[0].templateId, undefined);
});

// --- a new amount from the next time a bill comes round (services/recurring)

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

test("a new amount: a bill still to come this month changes from this month", () => {
  const now = new Date(2026, 11, 10, 9);
  const template = monthly(20, 15.99);
  assert.equal(nextAmountOf(template, now), 15.99);
  const next = withAmountFromNext(template, 22, now);
  assert.equal(amountIn(next, 2026, 10), 15.99);
  assert.equal(amountIn(next, 2026, 11), 22);
  assert.equal(amountIn(next, 2027, 3), 22);
  assert.equal(nextAmountOf(next, now), 22);
});

test("a new amount: a bill whose day has passed changes from next month", () => {
  const now = new Date(2026, 11, 10, 9);
  const next = withAmountFromNext(monthly(4, 15.99), 22, now);
  assert.equal(amountIn(next, 2026, 11), 15.99);
  assert.equal(amountIn(next, 2027, 0), 22);
});

test("a new amount: pay every two weeks changes from the next payday", () => {
  const now = new Date(2026, 11, 10, 9);
  const template = {
    ...monthly(1, 3000),
    type: "income",
    frequency: "biweekly",
    everyDays: 14,
    // Fridays: Dec 4 and Dec 18 2026.
    startDate: new Date(2026, 10, 20, 12).getTime(),
  };
  const next = withAmountFromNext(template, 3200, now);
  const december = occurrencesForMonth([next], [], 2026, 11);
  assert.deepEqual(
    december.map((row: any) => [row.occurrenceKey, row.amount]),
    [
      ["2026-12-04", 3000],
      ["2026-12-18", 3200],
    ]
  );
  assert.equal(occurrencesForMonth([next], [], 2027, 0)[0].amount, 3200);
});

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
