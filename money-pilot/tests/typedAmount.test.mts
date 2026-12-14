import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanTypedAmount } from "../src/utils/typedAmount.ts";

test("typed amounts become plain numbers", () => {
  const cases: [string, string][] = [
    ["12.50", "12.50"],
    ["12,50", "12.50"],
    ["1,234.56", "1234.56"],
    ["1,234", "1234"],
    ["2.450", "2450"],
    ["1.234,56", "1234.56"],
    ["1,234,567", "1234567"],
    ["4.5", "4.5"],
    ["0,125", "0.125"],
    [",125", ".125"],
    ["$ 40", "40"],
    ["-250", "250"],
    ["", ""],
  ];
  for (const [typed, clean] of cases) assert.equal(cleanTypedAmount(typed), clean, typed);
});

import { cleanSum, evaluateSum } from "../src/utils/sum.ts";
test("sums: thousands commas with points, decimal commas without", () => {
  assert.equal(evaluateSum("1,234.56+10"), 1244.56);
  assert.equal(evaluateSum("12,50+3"), 15.5);
  assert.equal(cleanSum("1,234.56"), "1234.56");
});

test("while typing a sum, a trailing mark is kept", () => {
  assert.equal(cleanSum("12,"), "12.");
  assert.equal(cleanSum("12,5"), "12.5");
  assert.equal(evaluateSum("1,000+50"), 1050);
});


import { groupTyped, readTypedAmount, ungroupTyped } from "../src/utils/typedAmount.ts";

test("amount fields show thousands grouped while typing, in the phone's marks", () => {
  const us = { group: ",", decimal: "." };
  const de = { group: ".", decimal: "," };
  const fr = { group: " ", decimal: "," };
  assert.equal(groupTyped("", us), "");
  assert.equal(groupTyped("123", us), "123");
  assert.equal(groupTyped("1234", us), "1,234");
  assert.equal(groupTyped("1234567.5", us), "1,234,567.5");
  assert.equal(groupTyped("1234.", us), "1,234.");
  assert.equal(groupTyped(".5", us), ".5");
  assert.equal(groupTyped("1200+30.5", us), "1,200+30.5");
  assert.equal(groupTyped("1234.5", de), "1.234,5");
  assert.equal(groupTyped("1234.5", fr), "1 234,5");
  // Back again, typing on: a digit after a group, a deleted digit.
  assert.equal(ungroupTyped("1,2345", us), "12345");
  assert.equal(ungroupTyped("1,23", us), "123");
  assert.equal(ungroupTyped("1.234,5", de), "1234.5");
  assert.equal(ungroupTyped("1 234,5", fr), "1234.5");
  assert.equal(ungroupTyped("1,200+30.5", us), "1200+30.5");
});

test("one typed amount reads back as a plain number with the currency's decimals", () => {
  const us = { group: ",", decimal: "." };
  assert.equal(readTypedAmount("1,234.567", us, 2), "1234.56");
  assert.equal(readTypedAmount("1,234.", us, 2), "1234.");
  assert.equal(readTypedAmount("12.5.", us, 2), "12.5");
  assert.equal(readTypedAmount("$ 40", us, 2), "40");
  assert.equal(readTypedAmount("1,500.5", us, 0), "1500");
  assert.equal(readTypedAmount("1.234,5", { group: ".", decimal: "," }, 2), "1234.5");
});
