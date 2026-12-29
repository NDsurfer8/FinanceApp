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


import { capDecimals, groupTyped, plainFromField, readTypedAmount, ungroupTyped } from "../src/utils/typedAmount.ts";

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
  const de = { group: ".", decimal: "," };
  // Typing on, one key at a time, against what the field showed.
  assert.equal(readTypedAmount("1,2345", "1,234", us, 2), "12345");
  assert.equal(readTypedAmount("1,23", "1,234", us, 2), "123"); // a digit deleted
  assert.equal(readTypedAmount("1,234.", "1,234", us, 2), "1234.");
  assert.equal(readTypedAmount("1,234.567", "1,234.56", us, 2), "1234.56");
  assert.equal(readTypedAmount("1.234,5", "1.234,", de, 2), "1234.5");
  assert.equal(readTypedAmount("1,500.5", "1,500.", us, 0), "1500");
  assert.equal(readTypedAmount("0001", "000", us, 2), "1"); // no leading zeros
  assert.equal(readTypedAmount("0.5", "0.", us, 2), "0.5");
  // A "." typed on a German phone's keypad (some Android ones offer only
  // "."), or a "," on a US one: the decimal point, never a thousands mark.
  assert.equal(readTypedAmount("12.", "12", de, 2), "12.");
  // The field then shows it as "12," and typing goes on from there.
  assert.equal(groupTyped("12.", de), "12,");
  assert.equal(readTypedAmount("12,5", "12,", de, 2), "12.5");
  assert.equal(readTypedAmount("12,", "12", us, 2), "12.");
  assert.equal(readTypedAmount("1.234.", "1.234", de, 2), "1234.");
  // Pasted: read as written, either way round.
  assert.equal(readTypedAmount("12,50", "", us, 2), "12.50");
  assert.equal(readTypedAmount("12.5", "", de, 2), "12.5");
  assert.equal(readTypedAmount("1,234.56", "", de, 2), "1234.56");
  assert.equal(readTypedAmount("$ 40", "", us, 2), "40");
  assert.equal(readTypedAmount("", "4", us, 2), "");
});

test("a sum field: typed marks are decimals, the field's own grouping is dropped", () => {
  const us = { group: ",", decimal: "." };
  const de = { group: ".", decimal: "," };
  assert.deepEqual(plainFromField("1,200+3", "1,200+", us), { text: "1200+3", pasted: false });
  assert.deepEqual(plainFromField("1.200+3.", "1.200+3", de), { text: "1200+3.", pasted: false });
  assert.equal(plainFromField("12,50+3", "", us).pasted, true);
});

test("typed sums keep each number to the currency's decimals (a third decimal is never thousands)", () => {
  assert.equal(capDecimals("1.250", 2), "1.25");
  assert.equal(capDecimals("9.995", 2), "9.99");
  assert.equal(capDecimals("2.5+1.125", 2), "2.5+1.12");
  assert.equal(capDecimals("1.5.2", 2), "1.52");
  assert.equal(capDecimals("1500.5", 0), "1500");
  assert.equal(capDecimals("1200+30", 2), "1200+30");
});

test("backspace over a thousands mark takes the digit before it", () => {
  const us = { group: ",", decimal: "." };
  // "1,234" with the cursor after the comma: backspace leaves "1234".
  assert.equal(readTypedAmount("1234", "1,234", us, 2), "234");
  assert.equal(readTypedAmount("12,345", "12,345", us, 2), "12345");
  // An ordinary digit deleted is just that.
  assert.equal(readTypedAmount("1,23", "1,234", us, 2), "123");
  const fr = { group: "\u202f", decimal: "," };
  assert.equal(readTypedAmount("1234", "1\u202f234", fr, 2), "234");
});
