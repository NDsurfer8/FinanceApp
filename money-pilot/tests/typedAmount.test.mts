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

