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

// The link and notification handlers sit outside the navigators, where
// useNavigation gives the root navigation object: it has only the common
// actions (navigate, goBack, dispatch...), no popTo. Calling it there
// crashed the app as soon as the Apple Pay link opened it.
test("links and notifications never call a stack-only method on the root navigation", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../src/components/MainApp.tsx", import.meta.url), "utf8");
  const handler = (name: string) => {
    const start = source.indexOf(`const ${name}: React.FC`);
    assert.ok(start >= 0, name);
    return source.slice(start, source.indexOf("\n};\n", start));
  };
  for (const name of ["WidgetLinks", "NotificationLinks"]) {
    const body = handler(name);
    assert.doesNotMatch(body, /navigation\.(popTo|popToTop|pop|push|replace)\(/, name);
    assert.match(body, /StackActions\.popTo\("MainTabs"/, name);
  }
});

// When the shortcut lost its key, the server answers with this link; the
// app must open Apple Pay with a reconnect request (see ApplePayScreen).
test("the shortcut's reconnect link opens Apple Pay asking to reconnect", async () => {
  const { readFileSync } = await import("node:fs");
  const app = readFileSync(new URL("../src/components/MainApp.tsx", import.meta.url), "utf8");
  const server = readFileSync(new URL("../functions/applePay.js", import.meta.url), "utf8");
  const link = server.match(/RECONNECT_URL = "budgetgeek:\/\/([^"?]+)\?([^"]+)"/);
  assert.ok(link, "the server's reconnect link");
  assert.equal(readLinkQuery(link[2]).get("reconnect"), "1");
  assert.ok(app.includes(`path === "${link[1]}"`), "MainApp follows the link");
  assert.match(app, /navigation\.navigate\(\s*"ApplePay",\s*params\.get\("reconnect"\) === "1"/);
});
