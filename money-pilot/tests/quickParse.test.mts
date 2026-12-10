// The on-phone reading of a quick add. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { quickParse } from "../src/services/quickParse";

const history = [
  { description: "Coffee", category: "Food", type: "expense", date: 2 },
  { description: "coffee", category: "Dining", type: "expense", date: 5 },
  { description: "Gas", category: "Transportation", type: "expense", date: 3 },
  { description: "Dinner out", category: "Food", type: "expense", date: 4 },
  { description: "Side job", category: "Freelance", type: "income", date: 1 },
  { description: "Balance adjustment", category: "Other Income", type: "income", date: 9, isAdjustment: true },
];
const read = (text: string, ignoreWords?: string[]) =>
  quickParse(text, { history, today: "2026-12-09", ignoreWords });

test("a known name and an amount, either way round", () => {
  assert.deepEqual(read("coffee 4.50"), [
    { type: "expense", amount: 4.5, description: "coffee", category: "Dining", date: "2026-12-09", repeats: "none" },
  ]);
  assert.equal(read("4,50 Coffee")![0].amount, 4.5);
  assert.equal(read("  $40 gas ")![0].category, "Transportation");
  assert.equal(read("dinner   out 62")![0].description, "Dinner out");
  assert.equal(read("side job 300")![0].type, "income");
});

test("several at once, and how it was paid", () => {
  const found = read("coffee 4.50, gas 40\ndinner out 62")!;
  assert.deepEqual(found.map((item) => item.amount), [4.5, 40, 62]);
  assert.equal(read("coffee 4.50 credit", ["credit", "debit"])![0].description, "coffee");
});

test("anything uncertain is left for the full reading", () => {
  // A name not entered before.
  assert.equal(read("sushi 30"), null);
  // One unknown part sends the whole thing.
  assert.equal(read("coffee 4.50, sushi 30"), null);
  // Dates, repeats and sentences are not names seen before.
  assert.equal(read("coffee 4.50 yesterday"), null);
  assert.equal(read("gas 40 every month"), null);
  assert.equal(read("I bought coffee for 4.50"), null);
  // No amount, two amounts, nothing at all.
  assert.equal(read("coffee"), null);
  assert.equal(read("coffee 4.50 2"), null);
  assert.equal(read("   "), null);
  assert.equal(read("coffee 0"), null);
  // A correction's name is never reused.
  assert.equal(read("balance adjustment 50"), null);
  // No history: nothing is known.
  assert.equal(quickParse("coffee 4.50", { history: [], today: "2026-12-09" }), null);
});

import { typedStart } from "../src/services/quickParse";

test("what was typed goes into the full form, and nothing is thrown away", () => {
  assert.deepEqual(typedStart("coffee 4.50"), { description: "coffee", amount: "4.50" });
  assert.deepEqual(typedStart("  $12 lunch with Sam "), { description: "lunch with Sam", amount: "12" });
  assert.deepEqual(typedStart("taxi 7,5"), { description: "taxi", amount: "7.5" });
  assert.deepEqual(typedStart("40"), { description: "", amount: "40" });
  // No amount, or several: the words are kept, the amount is left open.
  assert.deepEqual(typedStart("new shoes"), { description: "new shoes", amount: "" });
  assert.deepEqual(typedStart("coffee 4.50, gas 40"), { description: "coffee 4.50, gas 40", amount: "" });
  assert.deepEqual(typedStart("   "), { description: "", amount: "" });
});
