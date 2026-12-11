// parseEntry with a stand-in model and database: what is counted, what
// reaches the model, and in which order. Run with: npm test (in functions/)
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

// --- Stand-ins -------------------------------------------------------------
const events = [];
const counts = new Map();
let modelCalls = 0;
let modelBehaviour = async () => ({
  choices: [
    {
      message: {
        content: JSON.stringify({
          items: [
            {
              type: "expense",
              amount: 4.5,
              description: "Coffee",
              category: "Food",
              date: "2026-12-10",
              repeats: "none",
              estimated: false,
              calories: null,
            },
          ],
        }),
      },
    },
  ],
  usage: {
    prompt_tokens: 900,
    completion_tokens: 60,
    prompt_tokens_details: { cached_tokens: 0 },
    completion_tokens_details: { reasoning_tokens: 20 },
  },
});

class APIError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
class RateLimitError extends APIError {}
class FakeOpenAI {
  constructor() {
    this.chat = {
      completions: {
        create: async (body) => {
          modelCalls++;
          events.push("model");
          return modelBehaviour(body);
        },
      },
    };
  }
}
FakeOpenAI.APIError = APIError;
FakeOpenAI.RateLimitError = RateLimitError;

// RevenueCat as the server sees it: who has Premium, and until when.
const subscribers = new Map();
let revenueCatDown = false;
let revenueCatCalls = 0;
const premiumUntil = (uid, expires) =>
  subscribers.set(uid, {
    object: "list",
    items: [
      {
        object: "customer.active_entitlement",
        entitlement_id: "entl1",
        expires_at: expires === null ? null : Date.parse(expires),
      },
    ],
  });
globalThis.fetch = async (url, options) => {
  revenueCatCalls++;
  events.push("entitlement");
  if (revenueCatDown) throw new Error("network");
  if (options.headers.Authorization !== "Bearer key") return { ok: false, status: 401 };
  const match = String(url).match(
    /^https:\/\/api\.revenuecat\.com\/v2\/projects\/proj1\/customers\/([^/]+)\/active_entitlements$/
  );
  if (!match) return { ok: false, status: 400 };
  const id = decodeURIComponent(match[1]);
  // Someone RevenueCat has never seen.
  if (!subscribers.has(id)) return { ok: false, status: 404 };
  return { ok: true, status: 200, json: async () => subscribers.get(id) };
};
// The parts of the database the function reads: who is on whose budget.
const stored = new Map();

const logs = [];
const stubs = {
  openai: FakeOpenAI,
  "firebase-functions/params": {
    defineSecret: () => ({ value: () => "key" }),
    defineString: () => ({ value: () => "proj1" }),
  },
  "firebase-functions/logger": {
    info: (name, fields) => logs.push({ name, fields }),
    warn: (name, fields) => logs.push({ name, fields }),
  },
  "firebase-admin/app": { initializeApp: () => {} },
  "firebase-admin/database": {
    getDatabase: () => ({
      ref: (path) => ({
        get: async () => ({
          val: () => (stored.has(path) ? stored.get(path) : null),
          exists: () => stored.has(path),
        }),
        transaction: async (update) => {
          events.push("count");
          const before = counts.get(path) || 0;
          const next = update(before);
          // Returning nothing calls the change off.
          if (next === undefined) {
            return { committed: false, snapshot: { val: () => before } };
          }
          counts.set(path, next);
          return { committed: true, snapshot: { val: () => next } };
        },
      }),
    }),
  },
};
const load = Module._load;
Module._load = function (name, ...rest) {
  return name in stubs ? stubs[name] : load.call(this, name, ...rest);
};
const { parseEntry } = require("../index.js");
const { createEntitlements, activeIn } = require("../entitlement.js");

const call = (data, auth = { uid: "u1", token: { firebase: { sign_in_provider: "password" } } }) =>
  parseEntry.run({ data, auth });
const base = { text: "coffee 4.50", today: "2026-12-10", currency: "USD", expenseCategories: ["Food", "Other"], incomeCategories: ["Salary"] };
/** Requests counted against the daily guard. */
const total = () =>
  [...counts].filter(([path]) => path.startsWith("aiUsage/")).reduce((sum, [, value]) => sum + value, 0);
const monthly = (uid) =>
  [...counts].filter(([path]) => path.startsWith(`aiUsageMonthly/${uid}/`)).reduce((sum, [, value]) => sum + value, 0);
const FAR = "2099-01-01T00:00:00Z";
const person = (uid, provider = "password") => ({ uid, token: { firebase: { sign_in_provider: provider } } });
let nextPerson = 1;
/** Someone new each time: nothing about them is remembered yet. */
const fresh = (prefix = "p") => `${prefix}${nextPerson++}`;

beforeEach(() => {
  events.length = 0;
  logs.length = 0;
  counts.clear();
  stored.clear();
  subscribers.clear();
  revenueCatDown = false;
  revenueCatCalls = 0;
  modelCalls = 0;
  // The person most tests use has Premium.
  premiumUntil("u1", FAR);
  premiumUntil("u2", FAR);
});

test("a signed-out caller is refused before anything is counted or read", async () => {
  await assert.rejects(parseEntry.run({ data: base, auth: null }), /Sign in/);
  await assert.rejects(parseEntry.run({ data: { warm: true }, auth: null }), /Sign in/);
  assert.deepEqual(events, []);
});

test("the allowance is taken before the model is asked", async () => {
  const result = await call(base);
  assert.equal(result.items.length, 1);
  // Who has Premium is looked up (once, then remembered), the allowance is
  // taken, and only then is the model asked.
  const order = events.filter((event) => event !== "entitlement");
  assert.deepEqual(order, ["count", "model"]);
  assert.ok(events.indexOf("model") === events.length - 1);
  assert.equal(total(), 1);
});

test("over the limit: the model is never asked", async () => {
  for (let i = 0; i < 60; i++) await call({ ...base, text: `coffee ${i + 1}` });
  assert.equal(modelCalls, 60);
  await assert.rejects(call({ ...base, text: "one more 5" }), /Daily limit/);
  await assert.rejects(call({ ...base, text: "and another 5" }), /Daily limit/);
  assert.equal(modelCalls, 60);
});

test("without Premium: twenty reads a month, counted on the server", async () => {
  const uid = fresh("free");
  const who = person(uid);
  let last;
  for (let i = 0; i < 20; i++) last = await call({ ...base, text: `tea ${i + 1}` }, who);
  assert.deepEqual(last.free, { used: 20, limit: 20 });
  assert.equal(modelCalls, 20);
  const refusal = await call({ ...base, text: "one more 5" }, who).catch((error) => error);
  assert.match(refusal.message, /Free limit/);
  assert.equal(refusal.details.reason, "free-limit");
  assert.equal(modelCalls, 20, "the model is not asked");
  assert.equal(monthly(uid), 20, "and nothing more is counted");
  // Someone with Premium is not given a count at all.
  assert.equal((await call(base)).free, undefined);
});

test("two requests at once cannot both take the last free read", async () => {
  const uid = fresh("free");
  const who = person(uid);
  for (let i = 0; i < 19; i++) await call({ ...base, text: `tea ${i + 1}` }, who);
  const results = await Promise.allSettled([
    call({ ...base, text: "last one 1" }, who),
    call({ ...base, text: "last one 2" }, who),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(monthly(uid), 20);
  assert.equal(modelCalls, 20);
});

test("a read that finds nothing is not taken from the month's free reads", async () => {
  const uid = fresh("free");
  const working = modelBehaviour;
  modelBehaviour = async () => ({ choices: [{ message: { content: JSON.stringify({ items: [] }) } }], usage: {} });
  const result = await call({ ...base, text: "hello" }, person(uid));
  modelBehaviour = working;
  assert.deepEqual(result, { items: [], free: { used: 0, limit: 20 } });
  assert.equal(monthly(uid), 0);
  assert.equal(total(), 1, "the daily guard still counts it");
});

test("the phone saying it has Premium changes nothing", async () => {
  const uid = fresh("free");
  const who = person(uid);
  for (let i = 0; i < 20; i++) {
    await call({ ...base, text: `tea ${i + 1}`, isPremium: true, premium: true }, who);
  }
  await assert.rejects(call({ ...base, text: "more 5", isPremium: true }, who), /Free limit/);
});

test("a guest is held to the free allowance", async () => {
  const uid = fresh("guest");
  const guest = person(uid, "anonymous");
  for (let i = 0; i < 10; i++) await call({ ...base, text: `tea ${i + 1}` }, guest);
  await assert.rejects(call(base, guest), /limit/i);
  assert.equal(modelCalls, 10);
});

test("a partner is covered by the owner's Premium only while on the owner's budget", async () => {
  const owner = fresh("owner");
  const partner = fresh("partner");
  premiumUntil(owner, FAR);
  stored.set(`users/${partner}/joined/owner`, owner);
  stored.set(`users/${owner}/sharedWith/${partner}`, { name: "P" });
  const check = createEntitlements({
    secret: () => "key",
    project: () => "proj1",
    database: () => stubs["firebase-admin/database"].getDatabase(),
  });
  assert.deepEqual(await check.premiumFor(partner), { premium: true, through: "owner", verified: true });

  // Claiming to be on a budget is not enough: the owner's list decides.
  const pretender = fresh("pretender");
  stored.set(`users/${pretender}/joined/owner`, owner);
  assert.equal((await check.premiumFor(pretender)).premium, false);

  // Taken off the budget (or having left): no longer covered.
  stored.delete(`users/${owner}/sharedWith/${partner}`);
  assert.equal((await check.premiumFor(partner)).premium, false);

  // A made-up owner id cannot be used to read somewhere else.
  const sneaky = fresh("sneaky");
  stored.set(`users/${sneaky}/joined/owner`, `${owner}/../x`);
  assert.equal((await check.premiumFor(sneaky)).premium, false);
});

test("Premium that has ended, been refunded or revoked stops counting", async () => {
  let clock = Date.parse("2026-12-10T12:00:00Z");
  const uid = fresh("sub");
  const check = createEntitlements({
    secret: () => "key",
    project: () => "proj1",
    database: () => stubs["firebase-admin/database"].getDatabase(),
    now: () => clock,
  });
  premiumUntil(uid, "2026-12-10T13:00:00Z");
  assert.equal((await check.premiumFor(uid)).premium, true);
  // Remembered for a few minutes...
  subscribers.delete(uid);
  clock += 2 * 60 * 1000;
  assert.equal((await check.premiumFor(uid)).premium, true);
  // ...then asked again: the refund has removed it.
  clock += 4 * 60 * 1000;
  assert.equal((await check.premiumFor(uid)).premium, false);
  // Bought again: counts within a minute.
  premiumUntil(uid, null);
  clock += 61 * 1000;
  assert.equal((await check.premiumFor(uid)).premium, true);

  const at = Date.parse("2026-12-10T12:00:00Z");
  const item = (expires_at) => ({ items: [{ entitlement_id: "entl1", expires_at }] });
  assert.equal(activeIn(item(at - 1000), at), false);
  assert.equal(activeIn(item(at + 1000), at), true);
  assert.equal(activeIn(item(null), at), true);
  assert.equal(activeIn({ items: [] }, at), false);
  assert.equal(activeIn(undefined, at), false);
});

test("when the subscription cannot be checked, nobody is given Premium unchecked", async () => {
  let clock = Date.parse("2026-12-10T12:00:00Z");
  const check = createEntitlements({
    secret: () => "key",
    project: () => "proj1",
    database: () => stubs["firebase-admin/database"].getDatabase(),
    now: () => clock,
  });
  const known = fresh("known");
  premiumUntil(known, FAR);
  assert.equal((await check.premiumFor(known)).premium, true);
  revenueCatDown = true;
  clock += 10 * 60 * 1000;
  // Someone verified earlier today keeps what was last known.
  assert.equal((await check.premiumFor(known)).premium, true);
  // Someone never verified is treated as not having it, and it is said so.
  assert.deepEqual(await check.premiumFor(fresh("unknown")), { premium: false, through: null, verified: false });
  // With no key configured, nothing can be verified.
  const keyless = createEntitlements({ secret: () => "", project: () => "proj1", database: () => stubs["firebase-admin/database"].getDatabase() });
  premiumUntil("keyless1", FAR);
  assert.equal((await keyless.premiumFor("keyless1")).premium, false);
  // Nor without the project's id.
  const noProject = createEntitlements({ secret: () => "key", project: () => "", database: () => stubs["firebase-admin/database"].getDatabase() });
  assert.deepEqual(await noProject.premiumFor("keyless1"), { premium: false, through: null, verified: false });
});

test("warming up costs nothing: not counted, not read", async () => {
  assert.deepEqual(await call({ warm: true }), { items: [] });
  assert.deepEqual(events, []);
  assert.ok(logs.some((entry) => entry.name === "quick_add_warm"));
});

test("the same request sent twice is read once and counted once", async () => {
  const data = { ...base, requestId: "abc12345-xyz" };
  // At the same moment (a double tap) and again afterwards (a retry).
  const [first, second] = await Promise.all([call(data), call(data)]);
  const third = await call(data);
  assert.deepEqual(first, second);
  assert.deepEqual(first, third);
  assert.equal(modelCalls, 1);
  assert.equal(total(), 1);
  // Another id, or another person with the same id, is its own request.
  await call({ ...base, requestId: "different-id-1" });
  await call(data, { uid: "u2", token: { firebase: { sign_in_provider: "password" } } });
  assert.equal(modelCalls, 3);
});

test("a request that fails is given back and can be tried again", async () => {
  const working = modelBehaviour;
  modelBehaviour = async () => {
    throw new APIError(500, "down");
  };
  const data = { ...base, requestId: "retry-id-0001" };
  await assert.rejects(call(data), /Could not read/);
  assert.equal(total(), 0);
  modelBehaviour = working;
  const result = await call(data);
  assert.equal(result.items.length, 1);
  assert.equal(modelCalls, 2);
  assert.equal(total(), 1);
});

test("the log line has timings and token counts, and nothing a person typed", async () => {
  await call({ ...base, text: "secret dinner with Alex 87.65", lastTotalMs: 1840 });
  const metrics = logs.find((entry) => entry.name === "quick_add_metrics").fields;
  for (const key of ["cold", "startupMs", "quotaMs", "openaiMs", "parseMs", "totalMs", "inputTokens", "cachedTokens", "outputTokens", "reasoningTokens", "costUsd"]) {
    assert.ok(key in metrics, key);
  }
  assert.equal(metrics.inputTokens, 900);
  assert.equal(metrics.reasoningTokens, 20);
  // No price has been entered, so no cost is made up.
  assert.equal(metrics.costUsd, null);
  assert.deepEqual(logs.find((entry) => entry.name === "quick_add_client").fields, { totalMs: 1840 });
  const everything = JSON.stringify(logs);
  for (const word of ["secret", "Alex", "87.65", "Coffee", "u1"]) {
    assert.ok(!everything.includes(word), word);
  }
});

test("the model is asked exactly as before: same model, prompt and effort", async () => {
  let body;
  const working = modelBehaviour;
  modelBehaviour = async (sent) => {
    body = sent;
    return working();
  };
  await call(base);
  modelBehaviour = working;
  assert.equal(body.model, "gpt-6-luna");
  assert.equal(body.reasoning_effort, "low");
  assert.equal(body.messages[0].role, "system");
  assert.ok(body.messages[0].content.startsWith("You turn what a person tells a budgeting app"));
  assert.equal(body.response_format.json_schema.strict, true);
  assert.equal(body.service_tier, undefined);
});

test("an older app is not sent what it does not know: no saving, no yearly", async () => {
  const answer = (type, repeats) => ({ type, amount: 10, description: "X", category: "Other", date: "2026-12-10", repeats, estimated: false, calories: null });
  const working = modelBehaviour;
  modelBehaviour = async () => ({
    choices: [{ message: { content: JSON.stringify({ items: [answer("saving", "none"), answer("expense", "yearly"), answer("expense", "monthly")] }) } }],
    usage: {},
  });
  const older = await call({ ...base, text: "older app" });
  const newer = await call({ ...base, text: "newer app", understands: 2 });
  modelBehaviour = working;
  assert.deepEqual(older.items.map((item) => [item.type, item.repeats]), [["expense", "none"], ["expense", "monthly"]]);
  assert.deepEqual(newer.items.map((item) => [item.type, item.repeats]), [["saving", "monthly"], ["expense", "yearly"], ["expense", "monthly"]]);
});
