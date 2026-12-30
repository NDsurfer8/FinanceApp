// The phone's Apple Pay action (native/ios/apple-pay/ApplePayPurchase.swift)
// must read a purchase exactly as the server does (functions/applePay.js):
// the same amount from the same text, the same card id (so debit or credit
// set for a card keeps working), the same merchant key (so a learned
// category keeps working) and the same Quick add link.
//
// Compiles the Swift file for this Mac and runs it on the same inputs as
// the server's functions. Skipped where there is no Swift compiler (not a
// Mac). Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const server = require("../functions/applePay.js");
const swiftFile = fileURLToPath(new URL("../native/ios/apple-pay/ApplePayPurchase.swift", import.meta.url));

const hasSwift = (() => {
  try {
    execFileSync("xcrun", ["--find", "swiftc"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const AMOUNTS = [
  "$47.82", "47.82", "$1,234.50", "1.234,50 €", "1 234,50", "47,82", "USD 12.00", "12,00 USD",
  "$0.01", "0.5", "0,5", "1,234", "1.234", "0.123", "12.345", "1.234.567,89", "1,234,567.89",
  "12'345.60", "12\u00a0345,60", "12\u202f345,60", "1 234 567", "100000", "100000.01", "99999.99",
  "-5.00", "−5.00", "- $4.00", "$-4.00", "0", "0.00", "0.001", "0.005", "10.005", "abc", "", "   ",
  "1.2.3", "1,23,4", "1,2345", "4.5", "4.50.", "$ 4", "€4,5", "١٢٣", "12٫50", "£3.99 GBP",
  "JPY 1,200", "1200円", "  $  47.82  ", "47.82\n", "2,50 zł", "R$ 1.234,56", "CHF 1'234.50",
];

const NAMES = [
  "Chase Debit", "  chase debit ", "CHASE  DEBIT", "Apple Card", "", "   ", "Café Olé #12",
  "COSTCO WHSE #0123", "Costco Whse #0456", "7-Eleven 33421", "7", "#12", "Trader Joe's",
  "İSTANBUL KAFE", "Straße", "東京 ストア 12", "Ünïcödé\u00a0Shop", "\u2003Tabs\tand\nlines\u3000",
  "A".repeat(90), "😀".repeat(50), "a😀".repeat(45),
];

const URLS = [
  { merchant: "Joe's Café & Bar", amount: 47.8, cardId: "abcd", method: "credit", merchantKey: "ef01", day: "2026-12-29" },
  { merchant: "", amount: null, cardId: null, method: null, merchantKey: null, day: null },
  { merchant: "Costco", amount: 1234.5, cardId: "0123456789abcdef", method: "debit", merchantKey: null, day: "bad" },
  { merchant: "100% (tips) *~!'", amount: 0.01, cardId: "", method: "other", merchantKey: "", day: "2027-01-01" },
  { merchant: "東京 ストア", amount: 99999.99, cardId: null, method: null, merchantKey: "ab", day: null },
];

const HARNESS = `
import Foundation
let input = try! JSONSerialization.jsonObject(with: FileHandle.standardInput.readDataToEndOfFile()) as! [String: Any]
func opt(_ v: Any?) -> String? { v as? String }
var out: [String: Any] = [:]
out["amounts"] = (input["amounts"] as! [String]).map { text -> [String: Any] in
  let r = ApplePayPurchase.parseAmount(text)
  return ["cents": r.amount.map { Int(($0 * 100).rounded()) } as Any? ?? NSNull(), "dollar": r.dollar]
}
out["texts"] = (input["names"] as! [String]).map { ApplePayPurchase.textOf($0) }
out["cards"] = (input["names"] as! [String]).map { (ApplePayPurchase.cardIdOf($0) as Any?) ?? NSNull() }
out["normal"] = (input["names"] as! [String]).map { ApplePayPurchase.normalizeMerchant($0) }
out["merchants"] = (input["names"] as! [String]).map { (ApplePayPurchase.merchantKeyOf($0) as Any?) ?? NSNull() }
out["urls"] = (input["urls"] as! [[String: Any]]).map { u in
  ApplePayPurchase.askUrl(
    merchant: u["merchant"] as? String ?? "", amount: u["amount"] as? Double, cardId: opt(u["cardId"]),
    method: opt(u["method"]), merchantKey: opt(u["merchantKey"]), day: opt(u["day"]))
}
out["amountTexts"] = (input["amounts"] as! [String]).compactMap { text -> String? in
  let r = ApplePayPurchase.parseAmount(text)
  return r.amount.map { ApplePayPurchase.amountText($0, dollar: r.dollar) }
}
print(String(data: try! JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
`;

let swiftOut: any = null;
const runSwift = () => {
  if (swiftOut) return swiftOut;
  const dir = mkdtempSync(join(tmpdir(), "applepay-swift-"));
  try {
    writeFileSync(join(dir, "main.swift"), HARNESS);
    const binary = join(dir, "harness");
    execFileSync("xcrun", ["swiftc", "-O", swiftFile, join(dir, "main.swift"), "-o", binary], { stdio: "pipe" });
    const output = execFileSync(binary, { input: JSON.stringify({ amounts: AMOUNTS, names: NAMES, urls: URLS }) });
    swiftOut = JSON.parse(output.toString("utf8"));
    return swiftOut;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test("the phone reads every amount as the server does", { skip: !hasSwift && "no Swift compiler" }, () => {
  const swift = runSwift();
  AMOUNTS.forEach((text, i) => {
    const { amount, dollar } = server.parseAmount(text);
    assert.deepEqual(
      swift.amounts[i],
      { cents: amount === null ? null : Math.round(amount * 100), dollar },
      JSON.stringify(text)
    );
  });
  const shown = AMOUNTS.map((text) => server.parseAmount(text))
    .filter(({ amount }) => amount !== null)
    .map(({ amount, dollar }) => server.amountText(amount, dollar));
  assert.deepEqual(swift.amountTexts, shown);
});

test("the phone gives cards and merchants the server's ids", { skip: !hasSwift && "no Swift compiler" }, () => {
  const swift = runSwift();
  // textOf is internal to the server: its card and merchant fields are
  // read with it, so the same 80-character cut applies. A cut through an
  // emoji leaves half of it in JavaScript, which becomes U+FFFD as soon as
  // it is hashed or saved; Swift writes U+FFFD straight away. Both hash the
  // same bytes (checked with the last names below).
  const textOf = (value: string) => value.replace(/\s+/g, " ").trim().slice(0, 80).toWellFormed();
  NAMES.forEach((name, i) => {
    assert.equal(swift.texts[i], textOf(name), `text ${JSON.stringify(name)}`);
    assert.equal(swift.cards[i], server.cardIdOf(name), `card ${JSON.stringify(name)}`);
    assert.equal(swift.normal[i], server.normalizeMerchant(name), `normal ${JSON.stringify(name)}`);
    assert.equal(swift.merchants[i], server.merchantKeyOf(name), `merchant ${JSON.stringify(name)}`);
  });
  const cut = server.cardIdOf("a😀".repeat(45).replace(/\s+/g, " ").trim().slice(0, 80));
  assert.equal(cut, server.cardIdOf(textOf("a😀".repeat(45))), "a cut emoji hashes as U+FFFD");
});

test("the phone's Quick add link is the server's", { skip: !hasSwift && "no Swift compiler" }, () => {
  const swift = runSwift();
  URLS.forEach((fields, i) => {
    assert.equal(swift.urls[i], server.buildAskUrl(fields), JSON.stringify(fields));
  });
});
