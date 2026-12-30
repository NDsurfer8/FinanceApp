// Apple Pay without internet: the purchases the phone's action keeps, and
// how the app adds them (src/services/applePayInbox.ts). Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
  NOTIFICATION_KEYS,
  OTHER_ACCOUNT_KEEP_MS,
  categoryFor,
  entryOfInboxItem,
  inboxEntryKey,
  parseInboxItem,
  phoneSettingsOf,
  purchaseDate,
  sortInbox,
} from "../src/services/applePayInbox.ts";

const require = createRequire(import.meta.url);
const server = require("../functions/applePay.js");
const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

const kept = (fields: Record<string, unknown> = {}) =>
  JSON.stringify({
    v: 1,
    id: "3f2c9a4e-8b1d-4c6e-9f0a-1b2c3d4e5f60",
    uid: "user-1",
    action: "add",
    reason: "auto",
    amount: 47.82,
    merchant: "Costco",
    card: "Chase Debit",
    cardId: server.cardIdOf("Chase Debit"),
    method: "debit",
    merchantKey: server.merchantKeyOf("Costco"),
    at: Date.UTC(2026, 11, 29, 2, 30),
    day: "2026-12-28",
    offset: -600,
    ...fields,
  });

test("a kept purchase is read field by field; anything else is not one", () => {
  const item = parseInboxItem(kept())!;
  assert.equal(item.amount, 47.82);
  assert.equal(item.method, "debit");
  assert.equal(item.action, "add");
  for (const broken of [
    "not json",
    JSON.stringify({ v: 2 }),
    kept({ id: "../x" }),
    kept({ uid: "" }),
    kept({ at: -1 }),
    kept({ day: "28/12/2026" }),
    kept({ offset: 15 * 60 }),
    kept({ offset: 1.5 }),
  ]) {
    assert.equal(parseInboxItem(broken), null, broken);
  }
  assert.equal(parseInboxItem(null), null);
  // Odd values are dropped, never trusted.
  const odd = parseInboxItem(kept({ amount: -3, method: "cash", cardId: "XYZ", merchantKey: 7 }))!;
  assert.equal(odd.amount, null);
  assert.equal(odd.method, null);
  assert.equal(odd.cardId, null);
  assert.equal(odd.merchantKey, null);
  // Without an amount or a debit/credit card it can't be added on its own.
  assert.equal(odd.action, "ask");
  assert.equal(parseInboxItem(kept({ amount: 100000.01 }))!.amount, null);
});

test("an automatic purchase is dated as the server dates one: noon of its own day at its own offset", () => {
  for (const [day, offset, at] of [
    ["2026-12-28", -600, "2026-12-28T16:30:00-10:00"],
    ["2026-12-31", 780, "2026-12-31T23:59:59+13:00"],
    ["2027-03-14", 0, "2027-03-14T00:00:01Z"],
    ["2027-06-30", 330, "2027-06-30T08:00:00+05:30"],
  ] as const) {
    const now = Date.parse(at);
    assert.equal(purchaseDate({ day, offset }), server.localNoon(at, now).date, at);
  }
});

test("the same kept purchase always gets the same entry key, shaped like the app's own", () => {
  const item = parseInboxItem(kept())!;
  const key = inboxEntryKey(item);
  assert.equal(key, inboxEntryKey({ ...item }));
  assert.match(key, /^[A-Za-z0-9_-]{20}$/);
  // Time first, as outboxMerge.newEntryKey: a later purchase sorts later.
  assert.ok(inboxEntryKey({ ...item, at: item.at + 1000 }) > key);
  assert.notEqual(inboxEntryKey({ ...item, id: "4f2c9a4e-8b1d-4c6e-9f0a-1b2c3d4e5f60" }), key);
});

test("filed as the server files one: the person's choice, else the AI's, else the catch-all; never the card category", () => {
  const names = ["Food", "Shopping", "Credit Card", "Other Expenses"];
  assert.deepEqual(categoryFor(names, "Shopping", { category: "Food" }, "Costco"), {
    category: "Shopping",
    description: "Costco",
    how: "learned",
  });
  assert.deepEqual(categoryFor(names, null, { category: "Food", description: "Costco Wholesale" }, "COSTCO #12"), {
    category: "Food",
    description: "Costco Wholesale",
    how: "ai",
  });
  // The AI picking the card category, or one the budget hasn't, is not used.
  assert.equal(categoryFor(names, null, { category: "Credit Card" }, "Visa").category, "Other Expenses");
  assert.equal(categoryFor(names, null, { category: "Groceries" }, "Costco").how, "fallback");
  assert.equal(categoryFor(names, "  ", null, "").description, "Apple Pay");
  // The catch-all is the last category that is not the card one.
  assert.equal(categoryFor(["Food", "Credit Card"], null, null, "x").category, "Food");
  assert.equal(categoryFor([], null, null, "x").category, "Other Expenses");
});

// The server's entry for the first version's shortcut
// (functions/applePay.js addEntry). saveTransaction adds id, status and
// matchedAt to every manual entry, and takes the key off.
const SERVER_FIELDS = [
  "id", "type", "amount", "description", "category", "date", "localDate", "purchasedAt", "userId",
  "createdAt", "updatedAt", "isManual", "status", "matchedAt", "paymentType", "source", "unconfirmed", "merchantKey",
];

test("the entry is the server's, field for field", () => {
  const item = parseInboxItem(kept())!;
  const entry = entryOfInboxItem(item, { category: "Food", description: "Costco" }, 1_800_000_000_000);
  const saved = Object.keys(entry).filter((key) => key !== "key").concat("id", "status", "matchedAt");
  assert.deepEqual([...saved].sort(), [...SERVER_FIELDS].sort());
  // Every server field is still in the server's code.
  const addEntry = source("../functions/applePay.js");
  for (const field of SERVER_FIELDS.filter((f) => !["status", "matchedAt"].includes(f))) {
    assert.match(addEntry, new RegExp(`\\b${field}\\b`), field);
  }
  assert.equal(entry.type, "expense");
  assert.equal(entry.amount, 47.82);
  assert.equal(entry.paymentType, "debit");
  assert.equal(entry.source, "applePay");
  assert.equal(entry.unconfirmed, true);
  assert.equal(entry.localDate, "2026-12-28");
  assert.equal(entry.purchasedAt, item.at);
  assert.equal(entry.date, purchaseDate(item));
  assert.equal(entry.createdAt, 1_800_000_000_000);
  assert.equal(entry.key, inboxEntryKey(item));
  const noMerchant = entryOfInboxItem({ ...item, merchantKey: null }, { category: "Food", description: "Apple Pay" }, 1);
  assert.equal("merchantKey" in noMerchant, false);
});

test("each kept purchase is added once, in order; questions only teach the card; another account's wait a month", () => {
  const now = Date.UTC(2027, 0, 10);
  const mine = (id: string, at: number, action = "add") =>
    parseInboxItem(kept({ id: `${id}0000000-0000-4000-8000-000000000000`, at, action }))!;
  const later = mine("b", now - 1000);
  const earlier = mine("a", now - 5000);
  const asked = mine("c", now - 3000, "ask");
  const done = mine("d", now - 4000);
  const theirsNew = { ...mine("e", now - 1000), uid: "someone-else" };
  const theirsOld = { ...mine("f", now - OTHER_ACCOUNT_KEEP_MS - 1), uid: "someone-else" };
  const { add, learn, drop } = sortInbox(
    [later, asked, theirsNew, earlier, done, theirsOld],
    "user-1",
    new Set([inboxEntryKey(done)]),
    now
  );
  assert.deepEqual(add.map((item) => item.id), [earlier.id, later.id]);
  assert.deepEqual(learn.map((item) => item.id), [earlier.id, done.id, asked.id, later.id]);
  assert.deepEqual([...drop].sort(), [theirsOld.id, done.id, asked.id].sort());
});

test("the action gets only what it needs: mode, Premium, hidden amounts, the cards set, and its words", () => {
  const t = (key: string, options?: Record<string, string>) =>
    `${key}:${options?.amount ?? ""}:${options?.merchant ?? ""}`;
  const settings = phoneSettingsOf(
    "user-1",
    {
      mode: "auto",
      cards: [
        { id: "aaaaaaaaaaaaaaaa", method: "credit" },
        { id: "bbbbbbbbbbbbbbbb", method: null },
      ],
    },
    true,
    false,
    t
  );
  assert.deepEqual(settings.cards, { aaaaaaaaaaaaaaaa: "credit" });
  assert.equal(settings.mode, "auto");
  assert.equal(settings.premium, true);
  assert.deepEqual(Object.keys(settings.texts), [...NOTIFICATION_KEYS]);
  assert.equal(settings.texts.ask_both, "apple_pay.n_ask_both:{amount}:{merchant}");
});

test("the action and the app agree: storage keys, notification words and English fallbacks", () => {
  const intent = source("../native/ios/apple-pay/AddApplePayPurchaseIntent.swift");
  const purchase = source("../native/ios/apple-pay/ApplePayPurchase.swift");
  const module = source("../modules/apple-pay-inbox/ios/ApplePayInboxModule.swift");
  for (const key of ["applePay.settings", "applePay.inbox."]) {
    assert.ok(intent.includes(`"${key}"`), `intent ${key}`);
    assert.ok(module.includes(`"${key}"`), `module ${key}`);
  }
  assert.ok(intent.includes(`"group.com.ndsurf888.vectorfii"`));
  assert.ok(module.includes(`"group.com.ndsurf888.vectorfii"`));
  const appJson = JSON.parse(source("../app.json"));
  const widgets = appJson.expo.plugins.find((plugin: any) => Array.isArray(plugin) && plugin[0] === "expo-widgets");
  assert.equal(widgets[1].groupIdentifier, "group.com.ndsurf888.vectorfii");
  assert.ok(appJson.expo.plugins.includes("./plugins/withApplePayIntent"));

  // The English words the action falls back on are the app's English ones.
  const en = JSON.parse(source("../src/locales/en.json")).apple_pay;
  for (const key of NOTIFICATION_KEYS) {
    const english = String(en[`n_${key}`]).replace(/\{\{(\w+)\}\}/g, "{$1}");
    assert.ok(purchase.includes(`"${key}": "${english}"`), `${key}: ${english}`);
  }
  // Every language has every word, with the same blanks.
  for (const lang of ["es", "fr", "de", "pt", "ru", "zh", "ja", "hi", "ar"]) {
    const strings = JSON.parse(source(`../src/locales/${lang}.json`)).apple_pay;
    for (const key of NOTIFICATION_KEYS) {
      const blanks = (text: string) => (String(text).match(/\{\{\w+\}\}/g) ?? []).sort().join();
      assert.equal(blanks(strings[`n_${key}`]), blanks(en[`n_${key}`]), `${lang} ${key}`);
    }
  }
});

test("only an Apple Pay question's own link is followed from a notification", () => {
  const app = source("../src/components/MainApp.tsx");
  assert.match(app, /data\?\.applePay && typeof data\.url === "string" && data\.url\.startsWith\("budgetgeek:\/\/quick-add\?"\)/);
  // Signing out stops the action.
  assert.match(app, /clearTodayWidget\(\);\s*\/\/[^\n]*\n\s*clearPhoneSettings\(\);/);
});

test("the action's Shortcuts wording never says Apple (App Store Connect error 90626)", () => {
  // Upload 1.1.3 (201) was refused: an App Intent's description "cannot contain apple".
  const intent = source("../native/ios/apple-pay/AddApplePayPurchaseIntent.swift");
  const shown = [
    ...intent.matchAll(/static let title: LocalizedStringResource = "([^"]*)"/g),
    ...intent.matchAll(/IntentDescription\(\s*"([^"]*)"/g),
    ...intent.matchAll(/@Parameter\(title: "([^"]*)"/g),
    ...intent.matchAll(/Summary\("([^"]*)"/g),
  ].map((match) => match[1]);
  assert.equal(shown.length, 7, shown.join(" | "));
  for (const text of shown) assert.doesNotMatch(text, /apple/i, text);
});
