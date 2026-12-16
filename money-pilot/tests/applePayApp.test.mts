// The app's side of Apple Pay tracking: links from the shortcut. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readLinkQuery } from "../src/utils/linkQuery.ts";

test("a link from the Apple Pay shortcut is read as sent", () => {
  const query = `src=applepay&text=${encodeURIComponent("Café Olé #12 47.82")}&pay=credit&mk=0123456789abcdef`;
  const params = readLinkQuery(query);
  assert.equal(params.get("src"), "applepay");
  assert.equal(params.get("text"), "Café Olé #12 47.82");
  assert.equal(params.get("pay"), "credit");
  assert.equal(params.get("mk"), "0123456789abcdef");
});

test("odd links never throw: bad escapes, plus signs, equals signs in values, empty parts", () => {
  const params = readLinkQuery("text=%E0%A4%A&a=b=c&&camera=1&plain&space=a+b");
  assert.equal(params.get("text"), "");
  assert.equal(params.get("a"), "b=c");
  assert.equal(params.get("camera"), "1");
  assert.equal(params.get("plain"), "");
  assert.equal(params.get("space"), "a b");
  assert.equal(readLinkQuery("").size, 0);
});
