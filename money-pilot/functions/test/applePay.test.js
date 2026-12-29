// Apple Pay import with a stand-in database, model and Premium check: what
// is added, what is asked about, and what is never written or logged.
// Run with: npm test (in functions/)
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const CryptoJS = require("../../node_modules/react-native-crypto-js");

const {
  createApplePay,
  parseAmount,
  cardIdOf,
  merchantKeyOf,
  normalizeMerchant,
  dedupeKey,
  hashKey,
  localNoon,
  monthPath,
  encryptValue,
  decryptValue,
  decide,
  buildAskUrl,
  DEFAULT_EXPENSE_CATEGORIES,
} = require("../applePay.js");

// --- A database in memory ------------------------------------------------------
// Enough of the Admin SDK: get, set, update (several paths from the root),
// transaction and push. A null value removes, as in the real one.
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const partsOf = (path) => String(path || "").split("/").filter(Boolean);

const createFakeDb = () => {
  let tree = {};
  let pushed = 0;
  const writes = [];
  const read = (path) => {
    let node = tree;
    for (const part of partsOf(path)) {
      if (node == null || typeof node !== "object" || !(part in node)) return null;
      node = node[part];
    }
    return node === undefined ? null : clone(node);
  };
  const prune = (node) => {
    if (node && typeof node === "object") {
      for (const key of Object.keys(node)) {
        node[key] = prune(node[key]);
        if (node[key] === null || node[key] === undefined) delete node[key];
      }
      return Object.keys(node).length ? node : null;
    }
    return node;
  };
  const write = (path, value) => {
    writes.push(path);
    const parts = partsOf(path);
    if (parts.length === 0) {
      tree = clone(value) || {};
      return;
    }
    let node = tree;
    for (const part of parts.slice(0, -1)) {
      if (!node[part] || typeof node[part] !== "object") node[part] = {};
      node = node[part];
    }
    node[parts[parts.length - 1]] = clone(value);
    tree = prune(tree) || {};
  };
  const snapshot = (value) => ({ val: () => value, exists: () => value !== null });
  const ref = (path = "") => ({
    key: partsOf(path).pop() || null,
    get: async () => snapshot(read(path)),
    set: async (value) => write(path, value),
    update: async (changes) => {
      for (const [sub, value] of Object.entries(changes)) {
        write(`${path}/${sub}`, value);
      }
    },
    transaction: async (update) => {
      const before = read(path);
      const next = update(before);
      if (next === undefined) return { committed: false, snapshot: snapshot(before) };
      write(path, next);
      return { committed: true, snapshot: snapshot(read(path)) };
    },
    push: () => ref(`${path}/-push${String(++pushed).padStart(4, "0")}`),
  });
  return { ref, read, write, writes };
};

// --- Stand-ins -------------------------------------------------------------------
let db;
let clock;
let premium;
let modelCalls;
let modelBodies;
let modelBehaviour;
let logs;
let applePay;

const aiReply = (category, description = "Costco") => async () => ({
  choices: [
    {
      message: {
        content: JSON.stringify({
          items: [
            {
              type: "expense",
              amount: 999, // never used
              description,
              category,
              date: "1999-01-01", // never used
              repeats: "none",
              estimated: false,
              calories: null,
            },
          ],
        }),
      },
    },
  ],
});

const NOW = Date.parse("2026-12-15T20:00:00Z");
const OWNER_KEY = crypto.randomBytes(32).toString("hex");

beforeEach(() => {
  db = createFakeDb();
  clock = NOW;
  premium = new Set(["u1"]);
  modelCalls = 0;
  modelBodies = [];
  modelBehaviour = aiReply("Food");
  logs = [];
  const log = (level) => (name, fields) => logs.push({ level, name, fields });
  applePay = createApplePay({
    database: () => db,
    premiumFor: async (uid) => ({ premium: premium.has(uid) }),
    askModel: async (body) => {
      modelCalls++;
      modelBodies.push(body);
      return modelBehaviour(body);
    },
    aiDailyLimit: 60,
    logger: { info: log("info"), warn: log("warn") },
    now: () => clock,
  });
});

/** A person with a key, settings and (optionally) a known card. */
const setUp = async ({ uid = "u1", mode = "auto", method = "debit", card = "Chase Debit", hideAmounts } = {}) => {
  const { key } = await applePay.createKey(uid);
  db.write(`users/${uid}/applePay/mode`, mode);
  if (hideAmounts !== undefined) db.write(`users/${uid}/applePay/hideAmounts`, hideAmounts);
  if (card && method) {
    db.write(`users/${uid}/applePay/cards/${cardIdOf(card)}`, { name: card, method, seenAt: 1 });
  }
  db.write(`users/${uid}/keyring`, { current: OWNER_KEY, others: [] });
  db.write(`users/${uid}/categories`, {
    list: encryptValue(
      [
        { id: "1", name: "Groceries", monthlyLimit: 0, color: "#000" },
        { id: "2", name: "Food", monthlyLimit: 0, color: "#000" },
        { id: "3", name: "Credit Card", monthlyLimit: 0, color: "#000" },
        { id: "4", name: "Other Expenses", monthlyLimit: 0, color: "#000" },
      ],
      OWNER_KEY
    ),
    updatedAt: 1,
  });
  return key;
};

const send = (key, body, { method = "POST", headers = {} } = {}) =>
  applePay.handleImport({
    method,
    headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers },
    body,
    rawBody: Buffer.from(JSON.stringify(body ?? "")),
  });

const purchase = { amount: "$47.82", merchant: "Costco", card: "Chase Debit" };

/** Every entry in a budget, decrypted the way the app does. */
const entriesOf = (owner) => {
  const months = db.read(`users/${owner}/transactions`) || {};
  return Object.entries(months).flatMap(([month, entries]) =>
    Object.values(entries).map((entry) => ({ month, ...entry }))
  );
};
const appDecrypt = (sealed, key) =>
  JSON.parse(CryptoJS.AES.decrypt(sealed, key).toString(CryptoJS.enc.Utf8));

// --- Pure parts ------------------------------------------------------------------

test("amounts in the formats Wallet and other countries use", () => {
  const cases = [
    ["$47.82", 47.82, true],
    ["47.82", 47.82, false],
    ["1,234.50", 1234.5, false],
    ["$1,234.50", 1234.5, true],
    ["1.234,50 €", 1234.5, false],
    ["47,82 €", 47.82, false],
    ["47,82", 47.82, false],
    ["USD 12.00", 12, false],
    ["1 234,50", 1234.5, false],
    ["1 234,50 €", 1234.5, false],
    ["1,234", 1234, false],
    ["0,50", 0.5, false],
    ["CA$5", 5, true],
    ["£3.999", 3999, false],
    ["12", 12, false],
  ];
  for (const [text, amount, dollar] of cases) {
    assert.deepEqual(parseAmount(text), { amount, dollar }, text);
  }
  assert.deepEqual(parseAmount(47.82), { amount: 47.82, dollar: false });
  assert.deepEqual(parseAmount(10.005), { amount: 10.01, dollar: false });
  for (const nothing of ["0", "", "$0.00", "free", "-$5.00", "−5", "100000.01", "1,2,3", null, undefined, {}, 0, -3, NaN]) {
    assert.equal(parseAmount(nothing).amount, null, String(nothing));
  }
  assert.equal(parseAmount("100000").amount, 100000);
});

test("cards and merchants become stable keys; store numbers do not matter", () => {
  assert.equal(cardIdOf("Chase Debit"), cardIdOf("  chase debit "));
  assert.match(cardIdOf("Chase Debit"), /^[0-9a-f]{16}$/);
  assert.equal(cardIdOf(""), null);
  assert.equal(normalizeMerchant("  COSTCO   WHSE #0123 "), "costco whse");
  assert.equal(merchantKeyOf("COSTCO WHSE #0123"), merchantKeyOf("Costco Whse #0456"));
  assert.notEqual(merchantKeyOf("Costco"), merchantKeyOf("Target"));
  assert.match(merchantKeyOf("Costco"), /^[0-9a-f]{16}$/);
  // A name that is only a number still has a key.
  assert.match(merchantKeyOf("7"), /^[0-9a-f]{16}$/);
  assert.match(dedupeKey("u1", 47.82, "Costco #1", "abc"), /^[0-9a-f]{24}$/);
  assert.equal(dedupeKey("u1", 47.82, "Costco #1", "abc"), dedupeKey("u1", 47.82, "costco #2", "abc"));
  assert.notEqual(dedupeKey("u1", 47.82, "Costco", "abc"), dedupeKey("u1", 47.83, "Costco", "abc"));
});

test("the day is the phone's own, dated noon there, filed as the app files it", () => {
  // Late on New Year's Eve in Hawaii: still December 31 there.
  const hawaii = localNoon("2026-12-31T23:30:00-10:00", Date.parse("2027-01-01T09:31:00Z"));
  assert.equal(hawaii.day, "2026-12-31");
  assert.equal(hawaii.date, Date.parse("2026-12-31T22:00:00Z"));
  assert.equal(monthPath(hawaii.date), "2026-12");
  // Just after midnight in Paris on January 1: January there.
  const paris = localNoon("2027-01-01T00:10:00+01:00", Date.parse("2026-12-31T23:11:00Z"));
  assert.equal(paris.day, "2027-01-01");
  assert.equal(paris.date, Date.parse("2027-01-01T11:00:00Z"));
  assert.equal(monthPath(paris.date), "2027-01");
  // Kiribati (+14): noon there is the day before in UTC. The app files its
  // own entries the same way (saveTransaction / monthPathOf), so this
  // matches what it would have done.
  const kiribati = localNoon("2027-01-01T08:00:00+14:00", Date.parse("2026-12-31T18:00:00Z"));
  assert.equal(kiribati.day, "2027-01-01");
  assert.equal(monthPath(kiribati.date), "2026-12");
  // UTC, without seconds, and with fractions.
  assert.equal(localNoon("2026-12-15T10:00Z", NOW).date, Date.parse("2026-12-15T12:00:00Z"));
  assert.equal(localNoon("2026-12-15T10:00:00.123+0530", NOW).day, "2026-12-15");
  // Not believable or not real: null, and the time it arrived is used.
  for (const bad of ["2026-12-15", "2026-12-15T10:00:00", "2026-02-31T10:00:00Z", "2026-12-15T25:00:00Z", "2025-01-01T10:00:00Z", "2027-06-01T10:00:00Z", "yesterday", 5, null]) {
    assert.equal(localNoon(bad, NOW), null, String(bad));
  }
});

test("encryption the app can read, and that reads what the app wrote", () => {
  const key = crypto.randomBytes(32).toString("hex");
  for (const value of [47.82, "Costco", "Food & Dining", "Café ☕ 日本", [{ name: "Rent" }]]) {
    const ours = encryptValue(value, key);
    assert.ok(ours.startsWith("U2FsdGVkX1"), "Salted__ prefix");
    assert.deepEqual(appDecrypt(ours, key), value);
    const theirs = CryptoJS.AES.encrypt(JSON.stringify(value), key).toString();
    assert.deepEqual(decryptValue(theirs, key), value);
  }
  assert.equal(decryptValue(encryptValue("x", key), "wrong key"), undefined);
  assert.equal(decryptValue("not encrypted", key), undefined);
});

test("the decision, step by step", () => {
  const ok = { mode: "auto", amount: 5, cardMethod: "debit", premium: true, duplicate: false };
  assert.deepEqual(decide(ok), { action: "add", reason: "auto" });
  assert.equal(decide({ ...ok, mode: "off" }).action, "none");
  assert.equal(decide({ ...ok, mode: undefined }).action, "none");
  assert.equal(decide({ ...ok, mode: "weird" }).action, "none");
  assert.equal(decide({ ...ok, amount: null }).reason, "no-amount");
  assert.equal(decide({ ...ok, cardMethod: null }).reason, "card-unknown");
  assert.equal(decide({ ...ok, mode: "ask" }).reason, "ask-mode");
  assert.equal(decide({ ...ok, forceAsk: true }).reason, "ask-mode");
  assert.equal(decide({ ...ok, premium: false }).reason, "not-premium");
  assert.equal(decide({ ...ok, duplicate: true }).reason, "duplicate");
});

test("the link to add it by hand", () => {
  assert.equal(
    buildAskUrl({ merchant: "Joe's Café & Bar", amount: 47.8, cardId: "abcd", method: "credit", merchantKey: "ef01" }),
    "budgetgeek://quick-add?text=Joe's%20Caf%C3%A9%20%26%20Bar%2047.80&card=abcd&pay=credit&mk=ef01&src=applepay"
  );
  assert.equal(buildAskUrl({ amount: null }), "budgetgeek://quick-add?text=Apple%20Pay&src=applepay");
});

// --- Keys ------------------------------------------------------------------------

test("a new key stops the old one; revoking stops all; bad keys get 401", async () => {
  const first = (await applePay.createKey("u1")).key;
  assert.match(first, /^bgk_[A-Za-z0-9_-]{43}$/);
  // Only the hash is stored, never the key.
  assert.ok(!JSON.stringify(db.read("")).includes(first));
  assert.equal(db.read(`applePayKeys/${hashKey(first)}`).uid, "u1");
  db.write("users/u1/applePay/mode", "ask");

  assert.equal((await send(first, purchase)).status, 200);
  const second = (await applePay.createKey("u1")).key;
  assert.notEqual(first, second);
  // The old key leaves only a marker: when and why, linked to no one.
  assert.deepEqual(db.read(`applePayKeys/${hashKey(first)}`), { stoppedAt: NOW, reason: "replaced" });
  assert.deepEqual(Object.keys(db.read("applePayKeysByUser/u1")), [hashKey(second)]);
  const replaced = await send(first, purchase);
  assert.equal(replaced.status, 401);
  // Replaced by a newer connection: said so, and nothing reconnects.
  assert.equal(replaced.body.url, undefined);
  assert.match(replaced.body.message, /connected again/);
  assert.equal((await send(second, purchase)).status, 200);
  assert.equal(db.read(`applePayKeys/${hashKey(second)}/lastUsedAt`), NOW);

  db.write("applePayRecent/u1/abc", { at: NOW, result: "added" });
  db.write("applePayUsage/u2/2026-12-15", 3);
  db.write("users/u1/applePay/lastTestAt", NOW);
  assert.ok(db.read("applePayUsage/u1"));
  assert.deepEqual(await applePay.revokeKeys("u1"), { ok: true });
  const stopped = await send(second, purchase);
  assert.equal(stopped.status, 401);
  // Stopped on purpose: it stays off, with no link to reconnect.
  assert.equal(stopped.body.url, undefined);
  assert.match(stopped.body.message, /off in Budget Geek/);
  assert.equal(db.read("applePayKeysByUser/u1"), null);
  // Nothing of theirs is left: the key is an unlinked marker, and the daily
  // counts and fingerprints are gone. The app shows it as not connected.
  assert.deepEqual(db.read(`applePayKeys/${hashKey(second)}`), { stoppedAt: NOW, reason: "stopped" });
  assert.ok(!JSON.stringify(db.read("applePayKeys")).includes("u1"));
  assert.equal(db.read("applePayUsage/u1"), null);
  assert.equal(db.read("applePayRecent/u1"), null);
  assert.equal(db.read("users/u1/applePay/lastTestAt"), null);
  assert.equal(db.read("applePayUsage/u2/2026-12-15"), 3);

  // Someone else's key is not touched by this person's changes.
  const other = (await applePay.createKey("u2")).key;
  await applePay.createKey("u1");
  assert.equal(db.read(`applePayKeys/${hashKey(other)}`).uid, "u2");

  // Lost by accident (no key, an unknown one, a broken one): offer to
  // reconnect, with the link that does it in the app.
  const unknown = `bgk_${crypto.randomBytes(32).toString("base64url")}`;
  for (const headers of [
    {},
    { authorization: `Bearer ${unknown}` },
    { authorization: `bearer ${second}` },
    { authorization: `Bearer ${second}x` },
    { authorization: `Bearer ${second.slice(4)}` },
    { authorization: "Bearer bgk_short" },
  ]) {
    const result = await applePay.handleImport({ method: "POST", headers, body: purchase });
    assert.equal(result.status, 401, JSON.stringify(headers).slice(0, 40));
    assert.deepEqual(Object.keys(result.body).sort(), ["action", "message", "ok", "url"]);
    assert.equal(result.body.ok, false);
    assert.equal(result.body.action, "reconnect");
    assert.equal(result.body.url, "budgetgeek://apple-pay?reconnect=1");
  }
});

test("the key can come as a form field, with a stray line break around it", async () => {
  const key = await setUp();
  // What a shortcut sends with Request Body set to Form: no header at all.
  const asForm = await applePay.handleImport({
    method: "POST",
    headers: {},
    body: { key: `${key}\n`, ...purchase },
  });
  assert.equal(asForm.status, 200);
  assert.equal(asForm.body.action, "added");
  assert.equal(asForm.body.key, undefined);

  // Anything that is not exactly a key is still refused.
  for (const bad of [`${key}x`, key.slice(4), "bgk_short", `Bearer ${key}`.replace(" ", "x")]) {
    const result = await applePay.handleImport({ method: "POST", headers: {}, body: { key: bad, ...purchase } });
    assert.equal(result.status, 401, bad.slice(0, 12));
  }
  // A good key in the header still wins over a bad one in the body.
  const both = await applePay.handleImport({
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    body: { key: "bgk_short", ...purchase, merchant: "Target" },
  });
  assert.equal(both.status, 200);
});

test("only POST, only small bodies, only JSON", async () => {
  const key = await setUp();
  assert.equal((await send(key, purchase, { method: "GET" })).status, 405);
  assert.equal((await send(key, purchase, { headers: { "content-length": "5000" } })).status, 413);
  const garbage = await applePay.handleImport({
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    body: "{not json",
  });
  assert.equal(garbage.status, 400);
  // The same purchase sent as text is read like JSON.
  const asText = await applePay.handleImport({
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    body: JSON.stringify(purchase),
  });
  assert.equal(asText.body.action, "added");
});

// --- The import ------------------------------------------------------------------

test("test: says it is connected and notes when", async () => {
  const key = await setUp({ mode: "off" });
  const result = await send(key, { test: "true" });
  assert.deepEqual(result, { status: 200, body: { ok: true, action: "none", message: "Connected to Budget Geek ✓" } });
  assert.equal(db.read("users/u1/applePay/lastTestAt"), NOW);
  assert.deepEqual(entriesOf("u1"), []);
});

test("mode off (or never set): nothing happens", async () => {
  const key = await setUp({ mode: "off" });
  const off = await send(key, purchase);
  assert.deepEqual(off.body, { ok: true, action: "none", message: "Apple Pay tracking is off in Budget Geek." });
  // No settings at all: never set up, or the account was deleted. The
  // key is refused and nothing is written, not even the test time.
  db.write("users/u1/applePay/mode", null);
  assert.equal((await send(key, purchase)).status, 401);
  assert.deepEqual(entriesOf("u1"), []);
  assert.equal(modelCalls, 0);
});

test("a deleted account's leftover key brings nothing back", async () => {
  const key = await setUp({ mode: "auto" });
  db.write("users/u1", null);
  assert.equal((await send(key, { test: true })).status, 401);
  assert.equal((await send(key, purchase)).status, 401);
  assert.equal(db.read("users/u1"), null);
});

test("mode ask: asks, with a link that fills in Quick add, and writes nothing", async () => {
  const key = await setUp({ mode: "ask" });
  const result = await send(key, purchase);
  assert.equal(result.status, 200);
  assert.equal(result.body.action, "ask");
  assert.equal(result.body.message, "$47.82 at Costco. Add to Budget Geek?");
  assert.equal(
    result.body.url,
    `budgetgeek://quick-add?text=Costco%2047.82&card=${cardIdOf("Chase Debit")}&pay=debit&mk=${merchantKeyOf("Costco")}&src=applepay`
  );
  assert.deepEqual(entriesOf("u1"), []);
  // Asking for it in the request does the same in auto mode.
  db.write("users/u1/applePay/mode", "auto");
  assert.equal((await send(key, { ...purchase, ask: "1" })).body.action, "ask");
  assert.deepEqual(entriesOf("u1"), []);
});

test("zero, missing or unreadable amount: asked about, never written", async () => {
  const key = await setUp();
  for (const amount of ["0", "", undefined, "abc", "$0.00", "-12.00"]) {
    const result = await send(key, { ...purchase, amount });
    assert.equal(result.body.action, "ask", String(amount));
    assert.equal(result.body.message, "Purchase at Costco. Add to Budget Geek?");
    assert.ok(result.body.url.includes("text=Costco&"), result.body.url);
  }
  assert.deepEqual(entriesOf("u1"), []);
  assert.equal(modelCalls, 0);
});

test("a card not seen before is remembered (name only) and asked about", async () => {
  const key = await setUp();
  const result = await send(key, { ...purchase, card: "Amex Gold" });
  assert.equal(result.body.action, "ask");
  const id = cardIdOf("Amex Gold");
  assert.deepEqual(db.read(`users/u1/applePay/cards/${id}`), { name: "Amex Gold", seenAt: NOW });
  assert.ok(result.body.url.includes(`card=${id}`));
  assert.ok(!result.body.url.includes("pay="));
  // Still no method chosen: still asked.
  assert.equal((await send(key, { ...purchase, card: "Amex Gold" })).body.action, "ask");
  // The app sets it: added from then on.
  db.write(`users/u1/applePay/cards/${id}/method`, "credit");
  assert.equal((await send(key, { ...purchase, card: "Amex Gold" })).body.action, "added");
  assert.equal(entriesOf("u1")[0].paymentType, "credit");
  // No card in the request at all: asked.
  const noCard = await send(key, { amount: "5", merchant: "Bakery" });
  assert.equal(noCard.body.action, "ask");
  assert.ok(!noCard.body.url.includes("card="));
  assert.equal(entriesOf("u1").length, 1);
});

test("auto without Premium: asked, and told why", async () => {
  premium.clear();
  const key = await setUp();
  const result = await send(key, purchase);
  assert.equal(result.body.action, "ask");
  assert.equal(result.body.message, "Add $47.82 at Costco? (Automatic adding is part of Premium.)");
  assert.deepEqual(entriesOf("u1"), []);
  assert.equal(modelCalls, 0);
});

test("auto with Premium: added, encrypted the app's way, amount and date from Wallet only", async () => {
  const key = await setUp();
  modelBehaviour = aiReply("groceries", "Costco Wholesale");
  const result = await send(key, { ...purchase, at: "2026-12-15T09:44:12-10:00" });
  assert.deepEqual(result, {
    status: 200,
    body: { ok: true, action: "added", message: "$47.82 at Costco added to Groceries." },
  });
  const [entry] = entriesOf("u1");
  assert.equal(entry.month, "2026-12");
  const { month, ...stored } = entry;
  assert.deepEqual(
    { ...stored, descriptionEncrypted: undefined, amountEncrypted: undefined, categoryEncrypted: undefined },
    {
      id: stored.id,
      type: "expense",
      amount: 47.82,
      description: "Costco Wholesale",
      category: "Groceries",
      date: Date.parse("2026-12-15T22:00:00Z"),
      localDate: "2026-12-15",
      purchasedAt: Date.parse("2026-12-15T09:44:12-10:00"),
      userId: "u1",
      createdAt: NOW,
      updatedAt: NOW,
      isManual: true,
      status: "paid",
      matchedAt: NOW,
      paymentType: "debit",
      source: "applePay",
      unconfirmed: true,
      merchantKey: merchantKeyOf("Costco"),
      descriptionEncrypted: undefined,
      amountEncrypted: undefined,
      categoryEncrypted: undefined,
    }
  );
  assert.ok(stored.id && db.read(`users/u1/transactions/2026-12/${stored.id}`));
  assert.equal(appDecrypt(stored.amountEncrypted, OWNER_KEY), 47.82);
  assert.equal(appDecrypt(stored.descriptionEncrypted, OWNER_KEY), "Costco Wholesale");
  assert.equal(appDecrypt(stored.categoryEncrypted, OWNER_KEY), "Groceries");
  assert.equal(db.read("users/u1/applePay/lastImportAt"), NOW);

  // The model saw the merchant, the amount and the budget's categories
  // (never the credit card one), in the same form Quick add sends.
  assert.equal(modelCalls, 1);
  const body = modelBodies[0];
  assert.equal(body.model, "gpt-6-luna");
  assert.equal(body.response_format.json_schema.strict, true);
  const sent = body.messages[1].content[0].text;
  assert.ok(sent.includes("Costco 47.82"));
  assert.ok(sent.includes('"expense_categories":["Groceries","Food","Other Expenses"]'));
  assert.ok(sent.includes('"today":"2026-12-15"'));
  // Counted against the daily cost guard.
  assert.equal(db.read("aiUsage/u1/2026-12-15"), 1);
});

test("a learned category for the merchant is used without asking the model", async () => {
  const key = await setUp();
  db.write(`users/u1/applePay/merchants/${merchantKeyOf("Costco")}`, { category: "Food" });
  const result = await send(key, { ...purchase, merchant: "COSTCO #0042" });
  assert.equal(result.body.message, "$47.82 at COSTCO #0042 added to Food.");
  assert.equal(modelCalls, 0);
  const [entry] = entriesOf("u1");
  assert.equal(entry.category, "Food");
  assert.equal(entry.description, "COSTCO #0042");
});

test("the model failing, unsure or over the guard: the catch-all, amount unchanged", async () => {
  const key = await setUp();
  modelBehaviour = async () => {
    throw new Error("down");
  };
  const failed = await send(key, purchase);
  assert.equal(failed.body.message, "$47.82 at Costco added to Other Expenses.");
  // Given back: it cost nothing.
  assert.equal(db.read("aiUsage/u1/2026-12-15"), 0);

  modelBehaviour = aiReply("Credit Card");
  clock += 5 * 60 * 1000;
  await send(key, purchase);
  modelBehaviour = aiReply("Something made up");
  clock += 5 * 60 * 1000;
  await send(key, purchase);

  db.write("aiUsage/u1/2026-12-15", 60);
  modelBehaviour = aiReply("Food");
  clock += 5 * 60 * 1000;
  const callsBefore = modelCalls;
  await send(key, purchase);
  assert.equal(modelCalls, callsBefore, "over the guard: not asked");

  const entries = entriesOf("u1");
  assert.equal(entries.length, 4);
  for (const entry of entries) {
    assert.equal(entry.amount, 47.82);
    assert.equal(entry.category, "Other Expenses");
    assert.equal(entry.description, "Costco");
  }
});

test("no merchant: no model, 'Apple Pay' and the catch-all", async () => {
  const key = await setUp();
  const result = await send(key, { amount: "12.00", card: "Chase Debit" });
  assert.equal(result.body.message, "12.00 added to Other Expenses.");
  assert.equal(modelCalls, 0);
  const [entry] = entriesOf("u1");
  assert.equal(entry.description, "Apple Pay");
  assert.equal(entry.merchantKey, undefined);
});

test("the same purchase within two minutes is asked about, not added twice", async () => {
  const key = await setUp();
  assert.equal((await send(key, purchase)).body.action, "added");
  clock += 60 * 1000;
  const again = await send(key, { ...purchase, merchant: "Costco #2" });
  assert.equal(again.body.action, "ask");
  assert.equal(again.body.message, "Looks like the same purchase again. Add it anyway?");
  assert.ok(again.body.url.startsWith("budgetgeek://quick-add?text=Costco%20%232%2047.82"));
  assert.equal(entriesOf("u1").length, 1);
  // Something else, or the same later on: added.
  assert.equal((await send(key, { ...purchase, amount: "47.83" })).body.action, "added");
  clock += 2 * 60 * 1000;
  assert.equal((await send(key, purchase)).body.action, "added");
  assert.equal(entriesOf("u1").length, 3);
  // Entries over a day old are cleared when the next one is added.
  clock += 2 * 24 * 60 * 60 * 1000;
  await send(key, { ...purchase, amount: "1.00" });
  assert.equal(Object.keys(db.read("applePayRecent/u1")).length, 1);
});

test("one purchase sent again with its own time counts once, however late", async () => {
  const key = await setUp();
  const at = "2026-12-15T09:44:12-10:00";
  assert.equal((await send(key, { ...purchase, at })).body.action, "added");
  // Hours later (a delayed send, the shortcut trying again): the same one.
  clock += 3 * 60 * 60 * 1000;
  const again = await send(key, { ...purchase, at });
  assert.equal(again.body.action, "ask");
  assert.equal(again.body.message, "Looks like the same purchase again. Add it anyway?");
  // Two days on, still the same one (kept past the day untimed keys are).
  clock += 2 * 24 * 60 * 60 * 1000;
  await send(key, { ...purchase, amount: "1.00" });
  assert.equal((await send(key, { ...purchase, at })).body.action, "ask");
  assert.equal(entriesOf("u1").filter((entry) => entry.amount === 47.82).length, 1);
  // Another purchase of the same amount there, at another moment: added.
  assert.equal(
    (await send(key, { ...purchase, at: "2026-12-17T08:01:00-10:00" })).body.action,
    "added"
  );
  assert.equal(entriesOf("u1").filter((entry) => entry.amount === 47.82).length, 2);
  // A month on, its key is cleared when the next one is added.
  clock += 32 * 24 * 60 * 60 * 1000;
  await send(key, { ...purchase, amount: "2.00" });
  assert.equal(Object.keys(db.read("applePayRecent/u1")).length, 1);
});

test("the same purchase sent twice at once is added once", async () => {
  const key = await setUp();
  const results = await Promise.all([send(key, purchase), send(key, purchase)]);
  assert.deepEqual(results.map((result) => result.body.action).sort(), ["added", "ask"]);
  assert.equal(entriesOf("u1").length, 1);
  // With its own time too.
  const at = "2026-12-15T09:50:00-10:00";
  const timed = await Promise.all([
    send(key, { ...purchase, amount: "5.00", at }),
    send(key, { ...purchase, amount: "5.00", at }),
  ]);
  assert.deepEqual(timed.map((result) => result.body.action).sort(), ["added", "ask"]);
  assert.equal(entriesOf("u1").length, 2);
});

test("a purchase that could not be added is not taken for a repeat afterwards", async () => {
  const key = await setUp();
  const realRef = db.ref;
  db.ref = (path) => {
    const ref = realRef(path);
    if (path === undefined || path === "") {
      return { ...ref, update: async () => { throw new TypeError("boom"); } };
    }
    return ref;
  };
  const failed = await send(key, { ...purchase, at: "2026-12-15T09:44:12-10:00" });
  db.ref = realRef;
  assert.equal(failed.body.action, "ask");
  assert.equal(entriesOf("u1").length, 0);
  assert.equal(db.read("applePayRecent/u1"), null);
  // Sent again: added, once.
  assert.equal((await send(key, { ...purchase, at: "2026-12-15T09:44:12-10:00" })).body.action, "added");
  assert.equal(entriesOf("u1").length, 1);
});

test("the purchase's own moment tells purchases apart", () => {
  const { dedupeKey: key, isRepeat, purchaseMoment } = require("../applePay.js");
  const at = purchaseMoment("2026-12-15T09:44:12-10:00");
  assert.equal(at, Date.parse("2026-12-15T19:44:12Z"));
  // Old or far ahead: still a moment (localNoon would not believe it).
  assert.equal(purchaseMoment("2025-01-01T10:00:00Z"), Date.parse("2025-01-01T10:00:00Z"));
  for (const bad of ["2026-02-31T10:00:00Z", "2026-12-15", "yesterday", null, 5]) {
    assert.equal(purchaseMoment(bad), null, String(bad));
  }
  assert.equal(key("u1", 47.82, "Costco", "abc", at), key("u1", 47.82, "costco #2", "abc", at));
  assert.notEqual(key("u1", 47.82, "Costco", "abc", at), key("u1", 47.82, "Costco", "abc", at + 1000));
  assert.notEqual(key("u1", 47.82, "Costco", "abc", at), key("u1", 47.82, "Costco", "abc"));
  // Untimed keys as before (no moment, no change).
  assert.equal(key("u1", 47.82, "Costco", "abc"), key("u1", 47.82, "Costco", "abc", null));
  assert.equal(isRepeat(null, NOW), false);
  assert.equal(isRepeat({ at: NOW - 60 * 1000 }, NOW), true);
  assert.equal(isRepeat({ at: NOW - 3 * 60 * 1000 }, NOW), false);
  assert.equal(isRepeat({ at: NOW - 30 * 24 * 60 * 60 * 1000, timed: true }, NOW), true);
  assert.equal(isRepeat({ at: NOW - 32 * 24 * 60 * 60 * 1000, timed: true }, NOW), false);
});

test("a partner adds to the shared budget; a forged claim adds to their own", async () => {
  premium.add("partner");
  const key = await setUp({ uid: "partner" });
  // The owner's budget, with its own key and categories.
  const ownerKey = crypto.randomBytes(32).toString("hex");
  db.write("users/owner1/keyring", { current: ownerKey, others: { a: "old" } });
  db.write("users/owner1/categories", {
    list: encryptValue([{ name: "Household" }, { name: "Misc" }], ownerKey),
  });
  db.write("users/partner/joined/owner", "owner1");

  // Claimed but not on the owner's list: their own budget.
  await send(key, purchase);
  assert.equal(entriesOf("owner1").length, 0);
  assert.equal(entriesOf("partner").length, 1);

  db.write("users/owner1/sharedWith/partner", { name: "P" });
  clock += 5 * 60 * 1000;
  modelBehaviour = aiReply("Household");
  const result = await send(key, purchase);
  assert.equal(result.body.message, "$47.82 at Costco added to Household.");
  const [entry] = entriesOf("owner1");
  assert.equal(entry.userId, "partner");
  assert.equal(appDecrypt(entry.categoryEncrypted, ownerKey), "Household");
  // The partner's own settings get the time, not the owner's.
  assert.equal(db.read("users/partner/applePay/lastImportAt"), clock);
  assert.equal(db.read("users/owner1/applePay"), null);

  // A path in the claimed owner id goes nowhere.
  db.write("users/partner/joined/owner", "owner1/../x");
  clock += 5 * 60 * 1000;
  await send(key, purchase);
  assert.equal(entriesOf("partner").length, 2);
});

test("a budget with no keyring gets plain fields; unreadable categories fall back to the defaults", async () => {
  const key = await setUp();
  db.write("users/u1/keyring", null);
  const result = await send(key, purchase);
  assert.equal(result.body.action, "added");
  const [entry] = entriesOf("u1");
  assert.equal(entry.amountEncrypted, undefined);
  assert.equal(entry.descriptionEncrypted, undefined);
  assert.equal(entry.category, "Food");
  const sent = modelBodies[0].messages[1].content[0].text;
  const offered = JSON.parse(sent.split("\n")[1]).expense_categories;
  assert.deepEqual(offered, DEFAULT_EXPENSE_CATEGORIES.filter((name) => name !== "Credit Card"));
});

test("hidden amounts: the messages leave the amount out", async () => {
  const key = await setUp({ hideAmounts: true });
  assert.equal((await send(key, purchase)).body.message, "Costco added to Food.");
  db.write("users/u1/applePay/mode", "ask");
  const asked = await send(key, { ...purchase, amount: "9.99" });
  assert.equal(asked.body.message, "Purchase at Costco. Add to Budget Geek?");
  // The link still carries it: it opens in the app, not on the lock screen.
  assert.ok(asked.body.url.includes("9.99"));
  premium.clear();
  db.write("users/u1/applePay/mode", "auto");
  assert.equal(
    (await send(key, { ...purchase, amount: "9.98" })).body.message,
    "Add this purchase at Costco? (Automatic adding is part of Premium.)"
  );
});

test("an amount without a dollar sign is shown as a plain number", async () => {
  const key = await setUp({ mode: "ask" });
  assert.equal((await send(key, { ...purchase, amount: "47,82 €" })).body.message, "47.82 at Costco. Add to Budget Geek?");
  assert.equal((await send(key, { ...purchase, amount: 12 })).body.message, "12.00 at Costco. Add to Budget Geek?");
});

test("over 200 a day: 429, with a link so it can still be added", async () => {
  const key = await setUp({ mode: "ask" });
  db.write("applePayUsage/u1/2026-12-15", 199);
  assert.equal((await send(key, purchase)).status, 200);
  const limited = await send(key, purchase);
  assert.equal(limited.status, 429);
  assert.equal(limited.body.action, "ask");
  assert.ok(limited.body.url.startsWith("budgetgeek://quick-add?"));
  assert.equal(db.read("applePayUsage/u1/2026-12-15"), 200);
});

test("an unexpected error: offered to add by hand, nothing lost", async () => {
  const key = await setUp();
  const realRef = db.ref;
  db.ref = (path) => {
    const ref = realRef(path);
    if (path === undefined || path === "") {
      return { ...ref, update: async () => { throw new TypeError("boom Costco 47.82"); } };
    }
    return ref;
  };
  const result = await send(key, purchase);
  db.ref = realRef;
  assert.equal(result.status, 200);
  assert.equal(result.body.ok, false);
  assert.equal(result.body.action, "ask");
  assert.equal(result.body.message, "Couldn't add it automatically. Tap to add it.");
  assert.ok(result.body.url.includes("text=Costco%2047.82"));
  assert.deepEqual(logs.find((entry) => entry.name === "apple_pay_import_failed").fields, { error: "TypeError" });
});

test("the logs never hold the merchant, amount, card, key or who it was", async () => {
  const key = await setUp({ uid: "u1" });
  const secretPurchase = { amount: "$87.65", merchant: "Secret Clinic", card: "Hidden Visa" };
  db.write(`users/u1/applePay/cards/${cardIdOf("Hidden Visa")}`, { name: "Hidden Visa", method: "credit", seenAt: 1 });
  modelBehaviour = aiReply("Food", "Secret Clinic");
  await send(key, secretPurchase);
  await send(key, secretPurchase);
  db.write("users/u1/applePay/mode", "ask");
  await send(key, { ...secretPurchase, amount: "$12.34" });
  await send(key, { test: true });
  await send("bgk_" + "x".repeat(43), secretPurchase);
  assert.ok(logs.length >= 5);
  for (const entry of logs) {
    assert.equal(entry.name.startsWith("apple_pay_import"), true);
    assert.equal(typeof entry.fields.totalMs === "number" || entry.level === "warn", true);
  }
  const everything = JSON.stringify(logs);
  for (const word of ["Secret", "Clinic", "87.65", "12.34", "Hidden", "Visa", "u1", key, key.slice(4), hashKey(key), "Food", cardIdOf("Hidden Visa"), merchantKeyOf("Secret Clinic")]) {
    assert.ok(!everything.includes(word), word);
  }
});

test("index.js exports both functions", () => {
  const Module = require("node:module");
  const stubs = {
    "firebase-functions/params": {
      defineSecret: () => ({ value: () => "key" }),
      defineString: () => ({ value: () => "proj1" }),
    },
    "firebase-admin/app": { initializeApp: () => {} },
    "firebase-admin/database": { getDatabase: () => db },
  };
  const load = Module._load;
  Module._load = function (name, ...rest) {
    return name in stubs ? stubs[name] : load.call(this, name, ...rest);
  };
  try {
    const exported = require("../index.js");
    assert.equal(typeof exported.applePayImport, "function");
    assert.equal(typeof exported.applePayKey, "function");
    assert.equal(typeof exported.parseEntry, "function");
  } finally {
    Module._load = load;
  }
});

test("pairing: the app's code works once, within minutes, and gives the shortcut its key", async () => {
  await setUp({ mode: "auto" });
  const { code } = await applePay.createPairing("u1");
  assert.match(code, /^bgp_[A-Za-z0-9_-]{24}$/);
  // Only its fingerprint is kept.
  assert.equal(JSON.stringify(db.read("applePayPairing")).includes(code), false);

  const paired = await applePay.handleImport({ method: "POST", headers: {}, body: { pair: code } });
  assert.equal(paired.status, 200);
  assert.equal(paired.body.action, "paired");
  assert.equal(paired.body.message, "Connected to Budget Geek ✓");
  assert.match(paired.body.key, /^bgk_/);
  assert.equal(db.read("users/u1/applePay/lastTestAt"), NOW);
  // The key it gave works; the earlier one from setUp stopped.
  assert.equal((await send(paired.body.key, purchase)).status, 200);

  // Used up: a second try (or a copy of the link) gets nothing.
  const again = await applePay.handleImport({ method: "POST", headers: {}, body: { pair: code } });
  assert.equal(again.status, 401);
  assert.equal(again.body.key, undefined);

  // Expired, malformed or unknown codes get nothing either.
  const late = (await applePay.createPairing("u1")).code;
  const realNow = Date.now;
  db.write(`applePayPairing/${hashKey(late)}/expiresAt`, NOW - 1);
  for (const pair of [late, "bgp_short", `bgp_${"A".repeat(24)}`, 42]) {
    const result = await applePay.handleImport({ method: "POST", headers: {}, body: { pair } });
    assert.ok(result.status === 401, String(pair));
    assert.equal(result.body.key, undefined);
  }
  Date.now = realNow;
});
