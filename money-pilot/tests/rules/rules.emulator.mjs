// The database rules, tried against the Firebase emulator. Nothing here
// touches the real project ("demo-" projects exist only in the emulator).
// Run with `npm run test:rules`. The emulator needs Java on the PATH, for
// example: PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH npm run test:rules
//
// Each person is a made-up signed-in user. What is being checked is who may
// read and write what, and which shapes are refused. The rules cannot see
// inside encrypted values, so nothing here claims they do.
import test, { before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const PROJECT = "demo-budgetgeek";
const HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST || "127.0.0.1:9000";
const NS = `${PROJECT}-default-rtdb`;

const b64 = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
/** A sign-in the emulator accepts: an unsigned token for a made-up person. */
const tokenFor = (uid, anonymous = false) =>
  `${b64({ alg: "none", typ: "JWT" })}.${b64({
    iss: `https://securetoken.google.com/${PROJECT}`,
    aud: PROJECT,
    sub: uid,
    user_id: uid,
    iat: Math.floor(Date.now() / 1000) - 10,
    exp: Math.floor(Date.now() / 1000) + 3600,
    auth_time: Math.floor(Date.now() / 1000) - 10,
    firebase: { sign_in_provider: anonymous ? "anonymous" : "password" },
  })}.`;

const call = async (method, path, who, body) => {
  const headers = { "Content-Type": "application/json" };
  // The emulator treats any "Authorization: Bearer" as the administrator,
  // who is above the rules; a person's token goes in "auth".
  if (who === "admin") headers.Authorization = "Bearer owner";
  const as = who && who !== "admin" ? `&auth=${tokenFor(who)}` : "";
  const response = await fetch(`http://${HOST}/${path}.json?ns=${NS}${as}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { ok: response.ok, status: response.status, value: await response.json().catch(() => null) };
};
const read = (path, who) => call("GET", path, who);
const put = (path, who, body) => call("PUT", path, who, body);
const patch = (path, who, body) => call("PATCH", path, who, body);
const del = (path, who) => call("DELETE", path, who);

const allowed = async (promise, what) => {
  const result = await promise;
  assert.ok(result.ok, `${what}: expected to be allowed, got ${result.status} ${JSON.stringify(result.value)}`);
  return result;
};
const refused = async (promise, what) => {
  const result = await promise;
  assert.ok(
    result.status === 401 || result.status === 403,
    `${what}: expected to be refused, got ${result.status} ${JSON.stringify(result.value)}`
  );
};

const OWNER = "owner1";
const PARTNER = "partner1";
const FORMER = "former1";
const STRANGER = "stranger1";
const GUEST = "guest1";
const NOW = { ".sv": "timestamp" };
const CODE = "ABCD2345";

const entry = (id, userId, extra = {}) => ({
  id,
  type: "expense",
  date: Date.UTC(2026, 11, 10),
  userId,
  amount: 12.5,
  description: "Lunch",
  category: "Food",
  amountEncrypted: "U2FsdGVkX1+abc",
  descriptionEncrypted: "U2FsdGVkX1+def",
  categoryEncrypted: "U2FsdGVkX1+ghi",
  createdAt: Date.now(),
  updatedAt: Date.now(),
  ...extra,
});

const bill = (id, userId, extra = {}) => ({
  id,
  name: "Rent",
  amount: 900,
  type: "expense",
  category: "Rent",
  frequency: "monthly",
  startDate: Date.UTC(2026, 0, 1),
  isActive: true,
  userId,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  ...extra,
});

const plan = (base, rev, extra = {}) => ({ schema: 1, base, rev, ...extra });

before(async () => {
  // The rules as they are in the repository, comments and all.
  const rules = readFileSync(new URL("../../firebase-database-rules.json", import.meta.url), "utf8");
  const response = await fetch(`http://${HOST}/.settings/rules.json?ns=${NS}`, {
    method: "PUT",
    headers: { Authorization: "Bearer owner" },
    body: rules,
  });
  assert.ok(response.ok, `rules did not load: ${await response.text()}`);
});

beforeEach(async () => {
  await allowed(put("", "admin", null), "wipe");
  // The owner invites the partner, who joins the way the app does.
  await allowed(put(`invites/${CODE}`, OWNER, { owner: OWNER, name: "Owner", createdAt: NOW }), "invite");
  await allowed(
    put(`users/${OWNER}/sharedWith/${PARTNER}`, PARTNER, { code: CODE, name: "Partner", joinedAt: NOW }),
    "join"
  );
  await allowed(put(`invites/${CODE}/usedBy`, PARTNER, PARTNER), "mark used");
});

// ---- who may read and write a budget ----

test("nobody reads anything without signing in", async () => {
  await refused(read(`users/${OWNER}`, null), "whole account");
  await refused(read(`users/${OWNER}/transactions`, null), "entries");
  await refused(read(`users/${OWNER}/budgetPlan`, null), "plan");
  await refused(read(`users/${OWNER}/keyring`, null), "keys");
});

test("the owner reads and writes their own budget", async () => {
  await allowed(put(`users/${OWNER}/transactions/2026-12/t1`, OWNER, entry("t1", OWNER)), "entry");
  await allowed(put(`users/${OWNER}/recurringTransactions/r1`, OWNER, bill("r1", OWNER)), "bill");
  await allowed(put(`users/${OWNER}/keyring`, OWNER, { current: "k1" }), "keys");
  const got = await allowed(read(`users/${OWNER}`, OWNER), "read all");
  assert.equal(got.value.transactions["2026-12"].t1.description, "Lunch");
});

test("a partner reads and writes the budget's entries, bills and plan, and reads its keys", async () => {
  await allowed(put(`users/${OWNER}/keyring`, OWNER, { current: "k1" }), "keys");
  await allowed(put(`users/${OWNER}/transactions/2026-12/t2`, PARTNER, entry("t2", PARTNER)), "entry");
  await allowed(put(`users/${OWNER}/recurringTransactions/r2`, PARTNER, bill("r2", PARTNER)), "bill");
  await allowed(put(`users/${OWNER}/budgetPlan`, PARTNER, plan(0, 1)), "plan");
  await allowed(read(`users/${OWNER}/transactions`, PARTNER), "read entries");
  await allowed(read(`users/${OWNER}/recurringTransactions`, PARTNER), "read bills");
  await allowed(read(`users/${OWNER}/budgetPlan`, PARTNER), "read plan");
  await allowed(read(`users/${OWNER}/keyring`, PARTNER), "read keys");
});

test("a partner cannot change the keys, the profile or the rest of the owner's account", async () => {
  await refused(put(`users/${OWNER}/keyring`, PARTNER, { current: "mine" }), "keys");
  await refused(read(`users/${OWNER}/profile`, PARTNER), "profile");
  await refused(read(`users/${OWNER}`, PARTNER), "whole account");
  await refused(put(`users/${OWNER}/anythingElse`, PARTNER, true), "other data");
  await refused(read(`users/${OWNER}/sharedWith`, PARTNER), "list of partners");
});

test("a stranger and a guest get nothing of someone else's budget", async () => {
  for (const who of [STRANGER, GUEST]) {
    await refused(read(`users/${OWNER}/transactions`, who), `${who} entries`);
    await refused(read(`users/${OWNER}/recurringTransactions`, who), `${who} bills`);
    await refused(read(`users/${OWNER}/budgetPlan`, who), `${who} plan`);
    await refused(read(`users/${OWNER}/keyring`, who), `${who} keys`);
    await refused(put(`users/${OWNER}/transactions/2026-12/x`, who, entry("x", who)), `${who} write entry`);
    await refused(put(`users/${OWNER}/budgetPlan`, who, plan(0, 1)), `${who} write plan`);
    await refused(del(`users/${OWNER}/transactions`, who), `${who} delete`);
  }
});

test("a former partner loses access: removed by the owner, or having left", async () => {
  await allowed(del(`users/${OWNER}/sharedWith/${PARTNER}`, OWNER), "owner removes");
  await refused(read(`users/${OWNER}/transactions`, PARTNER), "entries after removal");
  await refused(read(`users/${OWNER}/keyring`, PARTNER), "keys after removal");
  await refused(read(`users/${OWNER}/budgetPlan`, PARTNER), "plan after removal");
  await refused(put(`users/${OWNER}/transactions/2026-12/t9`, PARTNER, entry("t9", PARTNER)), "write after removal");
  // The used invitation does not let them back in.
  await refused(
    put(`users/${OWNER}/sharedWith/${PARTNER}`, PARTNER, { code: CODE, name: "Partner", joinedAt: NOW }),
    "rejoin with the used code"
  );
});

test("a partner can take themselves off, and then has no access", async () => {
  await allowed(del(`users/${OWNER}/sharedWith/${PARTNER}`, PARTNER), "leave");
  await refused(read(`users/${OWNER}/transactions`, PARTNER), "entries after leaving");
});

// ---- joining ----

test("nobody adds themselves to a budget without that owner's unused invitation", async () => {
  await refused(put(`users/${OWNER}/sharedWith/${STRANGER}`, STRANGER, { name: "S", joinedAt: NOW }), "no code");
  await refused(
    put(`users/${OWNER}/sharedWith/${STRANGER}`, STRANGER, { code: "ZZZZ9999", name: "S", joinedAt: NOW }),
    "made-up code"
  );
  await refused(
    put(`users/${OWNER}/sharedWith/${STRANGER}`, STRANGER, { code: CODE, name: "S", joinedAt: NOW }),
    "code already used"
  );
  // An invitation of the stranger's own does not open someone else's budget.
  await allowed(put(`invites/STRG2345`, STRANGER, { owner: STRANGER, name: "S", createdAt: NOW }), "own invite");
  await refused(
    put(`users/${OWNER}/sharedWith/${STRANGER}`, STRANGER, { code: "STRG2345", name: "S", joinedAt: NOW }),
    "own code on another budget"
  );
  await refused(
    put(`users/${OWNER}/sharedWith/${FORMER}`, STRANGER, { code: CODE, name: "S", joinedAt: NOW }),
    "adding somebody else"
  );
});

test("an invitation cannot be made in someone else's name or re-used", async () => {
  await refused(put(`invites/FAKE2345`, STRANGER, { owner: OWNER, name: "x", createdAt: NOW }), "in the owner's name");
  await refused(put(`invites/${CODE}/usedBy`, STRANGER, STRANGER), "already used");
  await refused(put(`invites/${CODE}`, STRANGER, { owner: STRANGER, createdAt: NOW }), "taking over");
  await refused(read(`invites`, STRANGER), "listing the codes");
});

// ---- Premium for a partner ----

test("a partner cannot say the owner has Premium; the owner can", async () => {
  await refused(put(`users/${OWNER}/sharedWith/${PARTNER}/ownerPremium`, PARTNER, true), "partner grants");
  await refused(patch(`users/${OWNER}/sharedWith/${PARTNER}`, PARTNER, { ownerPremium: true }), "partner grants by update");
  await allowed(put(`users/${OWNER}/sharedWith/${PARTNER}/ownerPremium`, OWNER, true), "owner says so");
  const got = await allowed(read(`users/${OWNER}/sharedWith/${PARTNER}`, PARTNER), "partner reads own entry");
  assert.equal(got.value.ownerPremium, true);
  await refused(put(`users/${OWNER}/sharedWith/${PARTNER}/ownerPremium`, OWNER, "yes"), "not yes or no");
});

test("nobody grants themselves Premium while joining", async () => {
  await allowed(put(`invites/NEWC2345`, OWNER, { owner: OWNER, name: "Owner", createdAt: NOW }), "invite");
  await refused(
    put(`users/${OWNER}/sharedWith/${FORMER}`, FORMER, { code: "NEWC2345", name: "F", joinedAt: NOW, ownerPremium: true }),
    "join with Premium set"
  );
  await refused(
    put(`users/${OWNER}/sharedWith/${FORMER}`, FORMER, { code: "NEWC2345", name: "F", joinedAt: NOW, admin: true }),
    "join with an unknown field"
  );
  await allowed(
    put(`users/${OWNER}/sharedWith/${FORMER}`, FORMER, { code: "NEWC2345", name: "F", joinedAt: NOW }),
    "join plainly"
  );
});

// ---- entries ----

test("an entry must be well formed", async () => {
  const at = (id) => `users/${OWNER}/transactions/2026-12/${id}`;
  await refused(put(at("a"), OWNER, entry("other", OWNER)), "id not its own");
  await refused(put(at("a"), OWNER, entry("a", OWNER, { type: "transfer" })), "unknown type");
  await refused(put(at("a"), OWNER, entry("a", OWNER, { amount: -5 })), "negative amount");
  await refused(put(at("a"), OWNER, entry("a", OWNER, { amount: "12" })), "amount as text");
  await refused(put(at("a"), OWNER, entry("a", OWNER, { amount: 1e15 })), "absurd amount");
  await refused(put(at("a"), OWNER, entry("a", OWNER, { date: "today" })), "date as text");
  await refused(put(at("a"), OWNER, entry("a", OWNER, { description: "x".repeat(501) })), "very long description");
  await refused(put(at("a"), OWNER, entry("a", OWNER, { amountEncrypted: 12 })), "encrypted amount not text");
  await refused(put(at("a"), OWNER, entry("a", OWNER, { amountEncrypted: "x".repeat(401) })), "oversized encrypted amount");
  await refused(put(at("a"), OWNER, entry("a", OWNER, { paymentType: "cash" })), "unknown payment type");
  await refused(put(at("a"), OWNER, entry("a", OWNER, { occurrenceKey: "tomorrow" })), "bad occurrence day");
  await refused(put(at("a"), OWNER, entry("a", OWNER, { extra: { nested: { deep: true } } })), "nested extra data");
  await refused(put(at("a"), OWNER, entry("a", OWNER, { extra: "x".repeat(501) })), "large extra text");
  const { userId, ...noUser } = entry("a", OWNER);
  await refused(put(at("a"), OWNER, noUser), "no author");
  await refused(put(`users/${OWNER}/transactions/December/a`, OWNER, entry("a", OWNER)), "month not a month");
  await refused(put(at("x".repeat(65)), OWNER, entry("x".repeat(65), OWNER)), "very long id");
});

test("what the app writes today is accepted, including fields of older versions", async () => {
  const at = (id) => `users/${OWNER}/transactions/2026-12/${id}`;
  await allowed(
    put(at("a"), OWNER, entry("a", OWNER, {
      note: "with Sam", noteEncrypted: "U2FsdGVkX1+n", paymentType: "credit",
      recurringTransactionId: "r1", occurrenceKey: "2026-12-10", paidByCheck: true,
      isManual: true, status: "paid", matchedAt: Date.now(),
    })),
    "ticked bill"
  );
  await allowed(
    put(at("b"), OWNER, entry("b", OWNER, {
      type: "income", isAdjustment: true, adjustmentBasis: "balance", adjustmentTo: 120000, adjustmentFrom: 110000,
    })),
    "correction"
  );
  await allowed(
    put(at("c"), OWNER, entry("c", OWNER, { isRecurring: false, sourceInstitution: "Bank", isAutoImported: false, isProjected: false })),
    "older fields"
  );
  // An edit that changes a few fields.
  await allowed(patch(at("a"), OWNER, { amount: 20, amountEncrypted: "U2FsdGVkX1+zz", updatedAt: Date.now() }), "edit");
  await refused(patch(at("a"), OWNER, { id: "b" }), "edit changing the id");
});

test("round 3 (README §8.5 P-2, P-13): a tick's actual day, and when a balance's answer was reversed", async () => {
  const at = (id) => `users/${OWNER}/transactions/2026-12/${id}`;
  await allowed(
    put(at("t"), OWNER, entry("t", OWNER, { recurringTransactionId: "r1", paidByCheck: true, scheduledFor: Date.UTC(2026, 11, 1), actualDay: "2026-12-03" })),
    "a tick with the day the money moved"
  );
  await allowed(
    put(at("k"), OWNER, entry("k", OWNER, {
      type: "income", isAdjustment: true, adjustmentTo: 120000,
      sameDayIn: { "tick-r1-2026-12-10": false }, sameDayChanged: { "tick-r1-2026-12-10": Date.now() },
    })),
    "a balance whose Yes was reversed"
  );
  await refused(
    put(at("k2"), OWNER, entry("k2", OWNER, { type: "income", isAdjustment: true, sameDayChanged: { "tick-r1-2026-12-10": "yesterday" } })),
    "a reversal time as text"
  );
  await refused(
    put(at("k3"), OWNER, entry("k3", OWNER, { type: "income", isAdjustment: true, sameDayChanged: { "tick-r1-2026-12-10": Date.now() + 86400000 } })),
    "a reversal time in the future"
  );
});

test("an entry is by someone on the budget", async () => {
  const at = (id) => `users/${OWNER}/transactions/2026-12/${id}`;
  await allowed(put(at("a"), PARTNER, entry("a", OWNER)), "partner, in the owner's name");
  await allowed(put(at("b"), OWNER, entry("b", PARTNER)), "owner, in the partner's name");
  await refused(put(at("c"), OWNER, entry("c", STRANGER)), "in a stranger's name");
  await refused(put(`users/${OWNER}/recurringTransactions/r`, OWNER, bill("r", STRANGER)), "bill in a stranger's name");
  await refused(put(`users/${OWNER}/recurringTransactions/r`, OWNER, bill("r", OWNER, { frequency: "daily" })), "unknown frequency");
  await refused(put(`users/${OWNER}/recurringTransactions/r`, OWNER, bill("r", OWNER, { amount: 0 })), "bill of nothing");
});

// ---- the budget plan ----

test("the plan is written revision by revision", async () => {
  const at = `users/${OWNER}/budgetPlan`;
  const saving = { 24323: { amount: "U2FsdGVkX1+amount", seq: 1, by: OWNER } };
  await allowed(put(at, OWNER, plan(0, 1, { saving, incomeFrom: NOW })), "first");
  const first = (await read(at, OWNER)).value;
  assert.equal(first.rev, 1);
  assert.ok(Math.abs(first.incomeFrom - Date.now()) < 60000, "incomeFrom is the server's time");

  await allowed(put(at, PARTNER, plan(1, 2, { saving, carry: 24322, incomeFrom: first.incomeFrom })), "partner, on top");
  assert.equal((await read(at, OWNER)).value.carry, 24322);
});

test("a write worked out from an older plan is refused, whoever sends it", async () => {
  const at = `users/${OWNER}/budgetPlan`;
  await allowed(put(at, OWNER, plan(0, 1, { carry: "off" })), "first");
  await allowed(put(at, PARTNER, plan(1, 2, { carry: 24322 })), "partner");
  // The owner's phone still thinks the plan is at 1.
  await refused(put(at, OWNER, plan(1, 2, { carry: "off" })), "same base again");
  await refused(put(at, OWNER, plan(0, 1)), "from the start again");
  await refused(put(at, OWNER, plan(0, 99)), "old base, big revision");
  await refused(put(at, OWNER, plan(2, 2)), "revision not higher");
  await refused(put(at, OWNER, plan(2, 500)), "revision jumping far ahead");
  await refused(put(at, OWNER, { rev: 3 }), "no base");
  await refused(put(`${at}/rev`, OWNER, 3), "revision on its own");
  await refused(put(`${at}/carry`, OWNER, "off"), "one setting on its own");
  assert.equal((await read(at, OWNER)).value.carry, 24322, "the partner's change stands");
  await allowed(put(at, OWNER, plan(2, 3, { carry: "off" })), "on top of the current plan");
});

test("when income began to need confirming is set once, by the server's clock", async () => {
  const at = `users/${OWNER}/budgetPlan`;
  await refused(put(at, OWNER, plan(0, 1, { incomeFrom: 1 })), "a date of the phone's choosing");
  await refused(put(at, OWNER, plan(0, 1, { incomeFrom: Date.now() + 86400000 * 365 })), "a date in the future");
  await allowed(put(at, OWNER, plan(0, 1, { incomeFrom: NOW })), "the server's time");
  const stored = (await read(at, OWNER)).value.incomeFrom;
  await new Promise((done) => setTimeout(done, 20));
  await refused(put(at, PARTNER, plan(1, 2, { incomeFrom: NOW })), "setting it again");
  await refused(put(at, PARTNER, plan(1, 2, { incomeFrom: stored - 1000 })), "moving it");
  await allowed(put(at, PARTNER, plan(1, 2, { incomeFrom: stored })), "keeping it");
});

test("when months began to split into saving and rollover is set once, by the server's clock (README §10)", async () => {
  const at = `users/${OWNER}/budgetPlan`;
  await refused(put(at, OWNER, plan(0, 1, { rolloverFrom: 1 })), "a date of the phone's choosing");
  await allowed(put(at, OWNER, plan(0, 1, { rolloverFrom: NOW })), "the server's time");
  const stored = (await read(at, OWNER)).value.rolloverFrom;
  assert.ok(Math.abs(stored - Date.now()) < 60000, "rolloverFrom is the server's time");
  await new Promise((done) => setTimeout(done, 20));
  await refused(put(at, PARTNER, plan(1, 2, { rolloverFrom: NOW })), "setting it again");
  await refused(put(at, PARTNER, plan(1, 2, { rolloverFrom: stored - 1000 })), "moving it");
  await allowed(put(at, PARTNER, plan(1, 2, { rolloverFrom: stored })), "keeping it");
});

test("the budget's currency is a currency code, and either person may change it (README §2.1, D11)", async () => {
  const at = `users/${OWNER}/budgetPlan`;
  await allowed(put(at, OWNER, plan(0, 1, { currency: "USD" })), "the owner sets it");
  await allowed(put(at, PARTNER, plan(1, 2, { currency: "KWD" })), "a partner changes it");
  assert.equal((await read(at, OWNER)).value.currency, "KWD");
  await refused(put(at, OWNER, plan(2, 3, { currency: "usd" })), "not a code");
  await refused(put(at, OWNER, plan(2, 3, { currency: "DOLLAR" })), "too long");
  await refused(put(at, OWNER, plan(2, 3, { currency: 840 })), "a number");
});

test("round 3 (README §8.5 P-5): the expected income day is a whole number of ms, set and cleared by either person", async () => {
  const at = `users/${OWNER}/budgetPlan`;
  const day = new Date(2027, 0, 10).getTime();
  await allowed(put(at, OWNER, plan(0, 1, { expectedIncomeOn: day })), "the owner sets it");
  assert.equal((await read(at, OWNER)).value.expectedIncomeOn, day);
  await allowed(put(at, PARTNER, plan(1, 2, { expectedIncomeOn: day + 86400000 })), "a partner changes it");
  await allowed(put(at, OWNER, plan(2, 3)), "cleared (left out)");
  assert.equal((await read(at, OWNER)).value.expectedIncomeOn, undefined);
  await refused(put(at, OWNER, plan(3, 4, { expectedIncomeOn: "2027-01-10" })), "not a number");
  await refused(put(at, OWNER, plan(3, 4, { expectedIncomeOn: -1 })), "not a day");
  await refused(put(at, OWNER, plan(3, 4, { expectedIncomeOn: 1.5 })), "not whole");
  await refused(put(at, OWNER, plan(3, 4, { expectedIncomeOn: { amount: 500 } })), "never an amount");
});

test("the rules version is never lowered or dropped, and the legacy figure is written once (README D20, §11)", async () => {
  const at = `users/${OWNER}/budgetPlan`;
  const legacy = { net: 335, moved: 50, carryStart: 24320, through: 24322, at: NOW };
  await refused(put(at, OWNER, plan(0, 1, { legacy: { ...legacy, at: 1 } })), "a legacy time of the phone's choosing");
  await refused(put(at, OWNER, plan(0, 1, { legacy: { net: 335, at: NOW } })), "a legacy figure missing its parts");
  await refused(put(at, OWNER, plan(0, 1, { legacy: { ...legacy, extra: 1 } })), "an unknown legacy field");
  await refused(put(at, OWNER, plan(0, 1, { rulesVersion: 1.5 })), "a version that is not whole");
  await allowed(put(at, OWNER, plan(0, 1, { legacy })), "M2: the legacy figure");
  const stored = (await read(at, OWNER)).value.legacy;
  assert.ok(Math.abs(stored.at - Date.now()) < 60000, "legacy.at is the server's time");
  await allowed(put(at, PARTNER, plan(1, 2, { legacy: stored, rulesVersion: 2 })), "M4: version 2, the figure kept");
  await refused(put(at, OWNER, plan(2, 3, { legacy: { ...stored, net: 0 } })), "changing the legacy figure");
  await refused(put(at, OWNER, plan(2, 3, { rulesVersion: 2 })), "dropping the legacy figure");
  await refused(put(at, OWNER, plan(2, 3, { legacy: stored, rulesVersion: 1 })), "lowering the version");
  await refused(put(at, OWNER, plan(2, 3, { legacy: stored })), "dropping the version (an older app's whole-plan write)");
  await allowed(put(at, OWNER, plan(2, 3, { legacy: stored, rulesVersion: 2, carry: 24320 })), "another change keeping both");
  // Part D2 (2026-12-21): M4 raises the version to 3 after step M5.
  await allowed(put(at, PARTNER, plan(3, 4, { legacy: stored, rulesVersion: 3, carry: 24320 })), "M4: version 3 (step M5)");
  await refused(put(at, OWNER, plan(4, 5, { legacy: stored, rulesVersion: 2, carry: 24320 })), "back to version 2");
});

test("a balance's same-day answers are true/false per occurrence; the migration's mark is 'v1' (README D19, §11)", async () => {
  const path = `users/${OWNER}/transactions/2026-12/b1`;
  const balance = (extra) => entry("b1", OWNER, { type: "income", isAdjustment: true, amount: 15, adjustmentTo: 1585, ...extra });
  await allowed(
    put(path, OWNER, balance({ balanceAnchor: 1585, sameDayIn: { "tick-pay-2026-12-15": true, "entry-e9": false }, sameDayBy: { "tick-pay-2026-12-15": "v1" } })),
    "answers, the migration's mark and the anchor"
  );
  await refused(put(path, OWNER, balance({ sameDayIn: { "tick-pay-2026-12-15": "yes" } })), "an answer that is not true/false");
  await refused(put(path, OWNER, balance({ sameDayBy: { "tick-pay-2026-12-15": "me" } })), "a mark other than v1");
  await allowed(put(`users/${OWNER}/transactions/2026-12/e9`, PARTNER, entry("e9", PARTNER, { inBalance: false, inBalanceBy: "v1" })), "an entry's recorded reading");
  // Part D2, step M5: the released app's mark taken off money in (the entry
  // written back without inBalance and inBalanceBy), by either person.
  await allowed(put(`users/${OWNER}/transactions/2026-12/e9`, OWNER, entry("e9", PARTNER)), "M5: the v1 mark taken off");
  // README §8.5 P-4 (round 3, D1): the late pay a balance asked about, ";"-joined,
  // plain text the rules already accept (at most 12 ids, under 500 characters).
  const asked = Array.from({ length: 12 }, (_, i) => `tick-pay${i}-2026-12-${String(i + 1).padStart(2, "0")}`).join(";");
  await allowed(put(path, OWNER, balance({ balanceAnchor: 1585, sameDayIn: { "tick-pay0-2026-12-01": false }, lateAsked: asked })), "the late pay asked (P-4)");
});

test("the plan's contents must be well formed", async () => {
  const at = `users/${OWNER}/budgetPlan`;
  const bad = async (extra, what) => refused(put(at, OWNER, plan(0, 1, extra)), what);
  await bad({ saving: { 24323: { amount: 200, seq: 1 } } }, "amount not encrypted text");
  await bad({ saving: { 24323: { amount: "", seq: 1 } } }, "empty amount");
  await bad({ saving: { 24323: { amount: "x".repeat(201), seq: 1 } } }, "oversized amount");
  await bad({ saving: { 24323: { amount: "U2F", seq: 5 } } }, "sequence ahead of the revision");
  await bad({ saving: { 24323: { amount: "U2F" } } }, "no sequence");
  await bad({ saving: { december: { amount: "U2F", seq: 1 } } }, "month not a number");
  await bad({ saving: { 24323: { amount: "U2F", seq: 1, extra: 1 } } }, "unknown field in a change");
  await bad({ carry: "on" }, "unknown leftover setting");
  await bad({ carry: -1 }, "negative month");
  await bad({ schema: 2 }, "another schema");
  await bad({ owner: STRANGER }, "unknown field");
  await refused(put(at, OWNER, { schema: 1, base: 0, rev: "1" }), "revision as text");
});

test("after a reset the plan starts again from nothing", async () => {
  const at = `users/${OWNER}/budgetPlan`;
  await allowed(put(at, OWNER, plan(0, 1)), "first");
  await allowed(put(at, OWNER, plan(1, 2)), "second");
  await allowed(del(at, OWNER), "reset");
  await refused(put(at, PARTNER, plan(2, 3, { carry: "off" })), "a change from before the reset");
  await allowed(put(at, PARTNER, plan(0, 1)), "a fresh start");
});

// ---- other people's accounts ----

test("one account cannot touch another", async () => {
  await allowed(put(`users/${STRANGER}/transactions/2026-12/s1`, STRANGER, entry("s1", STRANGER)), "own entry");
  await refused(read(`users/${STRANGER}/transactions`, OWNER), "owner reads a stranger");
  await refused(read(`users/${STRANGER}/transactions`, PARTNER), "partner reads a stranger");
  await refused(put(`users/${PARTNER}/sharedWith/${OWNER}`, OWNER, { name: "O", joinedAt: NOW }), "adding oneself to the partner's budget");
  await refused(put(`users/${PARTNER}/joined`, OWNER, { owner: OWNER }), "writing into the partner's account");
  await refused(read("users", OWNER), "listing accounts");
  await refused(put("anywhere/else", OWNER, true), "outside the known places");
  // The counts of paid requests are the server's alone: nobody can read
  // their own, lower it or wipe it.
  for (const path of [`aiUsage/${OWNER}/2026-12-10`, `aiUsageMonthly/${OWNER}/2026-12`]) {
    await refused(read(path, OWNER), `reading ${path}`);
    await refused(put(path, OWNER, 0), `resetting ${path}`);
    await refused(del(path, OWNER), `deleting ${path}`);
  }
});

test("a guest left behind can have everything of theirs removed, and only theirs", async () => {
  // What the app does after a guest signs in to an account they already
  // had: one delete of the guest's whole node, as the guest.
  await allowed(put(`users/${GUEST}/transactions/2026-12/g1`, GUEST, entry("g1", GUEST)), "guest entry");
  await refused(del(`users/${GUEST}`, STRANGER), "someone else removes the guest");
  await allowed(del(`users/${GUEST}`, GUEST), "guest removes own budget");
  await refused(del(`users/${OWNER}`, GUEST), "guest removes another budget");
});

test("credit card entries: a payment or a set amount, nothing else", async () => {
  const at = (id) => `users/${OWNER}/transactions/2026-12/${id}`;
  await allowed(
    put(at("c1"), OWNER, entry("c1", OWNER, { type: "card", cardAction: "paid", amount: 120 })),
    "card payment"
  );
  await allowed(
    put(at("c2"), PARTNER, entry("c2", PARTNER, { type: "card", cardAction: "set", amount: 900 })),
    "partner sets what is owed"
  );
  await refused(
    put(at("c3"), OWNER, entry("c3", OWNER, { type: "card", cardAction: "spend", amount: 5 })),
    "unknown card action"
  );
  await allowed(
    put(at("c6"), OWNER, entry("c6", OWNER, { type: "card", cardAction: "due", amount: 0, dueDay: 25 })),
    "due day"
  );
  await refused(
    put(at("c7"), OWNER, entry("c7", OWNER, { type: "card", cardAction: "due", amount: 0, dueDay: 40 })),
    "due day out of range"
  );
  await allowed(
    put(at("c8"), OWNER, entry("c8", OWNER, { type: "card", cardAction: "set", amount: 60, cardCredit: true })),
    "credit on the card"
  );
  await refused(
    put(at("c9"), OWNER, entry("c9", OWNER, { type: "card", cardAction: "set", amount: -60 })),
    "negative amount"
  );
  await refused(
    put(at("c10"), OWNER, entry("c10", OWNER, { type: "card", cardAction: "set", amount: 60, cardCredit: "yes" })),
    "credit mark not true/false"
  );
  await refused(put(at("c4"), OWNER, entry("c4", OWNER, { type: "transfer" })), "unknown type");
  await refused(
    put(at("c5"), STRANGER, entry("c5", STRANGER, { type: "card", cardAction: "paid", amount: 1 })),
    "stranger"
  );
});
