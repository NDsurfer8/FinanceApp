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

const logs = [];
const stubs = {
  openai: FakeOpenAI,
  "firebase-functions/params": { defineSecret: () => ({ value: () => "key" }) },
  "firebase-functions/logger": {
    info: (name, fields) => logs.push({ name, fields }),
    warn: (name, fields) => logs.push({ name, fields }),
  },
  "firebase-admin/app": { initializeApp: () => {} },
  "firebase-admin/database": {
    getDatabase: () => ({
      ref: (path) => ({
        transaction: async (update) => {
          events.push("count");
          const next = update(counts.get(path) || 0);
          counts.set(path, next);
          return { snapshot: { val: () => next } };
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

const call = (data, auth = { uid: "u1", token: { firebase: { sign_in_provider: "password" } } }) =>
  parseEntry.run({ data, auth });
const base = { text: "coffee 4.50", today: "2026-12-10", currency: "USD", expenseCategories: ["Food", "Other"], incomeCategories: ["Salary"] };
const total = () => [...counts.values()].reduce((sum, value) => sum + value, 0);

beforeEach(() => {
  events.length = 0;
  logs.length = 0;
  counts.clear();
  modelCalls = 0;
});

test("a signed-out caller is refused before anything is counted or read", async () => {
  await assert.rejects(parseEntry.run({ data: base, auth: null }), /Sign in/);
  await assert.rejects(parseEntry.run({ data: { warm: true }, auth: null }), /Sign in/);
  assert.deepEqual(events, []);
});

test("the allowance is taken before the model is asked", async () => {
  const result = await call(base);
  assert.equal(result.items.length, 1);
  assert.deepEqual(events, ["count", "model"]);
  assert.equal(total(), 1);
});

test("over the limit: the model is never asked", async () => {
  for (let i = 0; i < 60; i++) await call({ ...base, text: `coffee ${i + 1}` });
  assert.equal(modelCalls, 60);
  await assert.rejects(call({ ...base, text: "one more 5" }), /Daily limit/);
  await assert.rejects(call({ ...base, text: "and another 5" }), /Daily limit/);
  assert.equal(modelCalls, 60);
  // A guest has a smaller allowance.
  const guest = { uid: "g1", token: { firebase: { sign_in_provider: "anonymous" } } };
  for (let i = 0; i < 10; i++) await call({ ...base, text: `tea ${i + 1}` }, guest);
  await assert.rejects(call(base, guest), /Daily limit/);
  assert.equal(modelCalls, 70);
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
