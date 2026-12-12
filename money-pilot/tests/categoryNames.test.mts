import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  CATEGORY_NAMES,
  isCreditCardCategory,
  isRefundCategory,
} from "../src/utils/categoryNames.ts";

const dir = new URL("../src/locales/", import.meta.url);
const locales = readdirSync(dir).filter((file) => file.endsWith(".json"));

test("every language's Credit Card and Refund names are known", () => {
  assert.ok(locales.length >= 10);
  for (const file of locales) {
    const json = JSON.parse(readFileSync(new URL(file, dir), "utf8"));
    const card = json.categories.credit_card;
    const refund = json.add_transaction.income_categories.refund;
    assert.ok(CATEGORY_NAMES.CREDIT_CARD.includes(card), `${file}: ${card}`);
    assert.ok(CATEGORY_NAMES.REFUND.includes(refund), `${file}: ${refund}`);
  }
});

test("names match whatever language they were saved in", () => {
  assert.equal(isCreditCardCategory("Tarjeta de Crédito"), true);
  assert.equal(isCreditCardCategory("credit card"), true);
  assert.equal(isCreditCardCategory("Credit"), false);
  assert.equal(isCreditCardCategory(""), false);
  assert.equal(isRefundCategory("Reembolso"), true);
  assert.equal(isRefundCategory("返金"), true);
  assert.equal(isRefundCategory("Salary"), false);
  assert.equal(isRefundCategory(undefined), false);
});
