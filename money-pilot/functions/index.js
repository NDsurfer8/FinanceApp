/**
 * Budget Geek cloud functions.
 *
 * parseEntry turns something a person typed ("coffee 4.50, rent 1200 every
 * month") or a photo of a receipt into structured income/expense entries.
 * The app shows them for confirmation; nothing is saved here.
 *
 * applePayKey and applePayImport let an Apple Shortcuts automation add
 * Apple Pay purchases (see applePay.js).
 */
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret, defineString } = require("firebase-functions/params");
const { initializeApp } = require("firebase-admin/app");
const { getDatabase } = require("firebase-admin/database");
const logger = require("firebase-functions/logger");
const OpenAI = require("openai");

initializeApp();

const openaiApiKey = defineSecret("OPENAI_API_KEY");
// RevenueCat's secret API key (version 2; never the public one the app
// ships with) and the id of the RevenueCat project ("proj..."): they let
// the server see for itself who has Premium. See entitlement.js.
const revenueCatKey = defineSecret("REVENUECAT_SECRET_KEY");
const revenueCatProject = defineString("REVENUECAT_PROJECT_ID", {
  description: "The RevenueCat project id (starts with proj)",
});
const { createEntitlements } = require("./entitlement");
const entitlements = createEntitlements({
  secret: () => {
    try {
      return revenueCatKey.value() || "";
    } catch {
      return "";
    }
  },
  project: () => {
    try {
      return revenueCatProject.value() || "";
    } catch {
      return "";
    }
  },
  database: () => getDatabase(),
});

// The model, the shape of its answer and its instructions live in
// prompt.js, so the evaluation script (eval/run.js) asks the real model
// exactly what this function asks it.
const { MODEL, ENTRY_SCHEMA, SYSTEM_PROMPT, userText } = require("./prompt");

// Each currency's smallest unit (ISO 4217), the same table as the app's
// src/utils/money.ts (minorDigitsOf): no decimals for yen or won, three for
// the dinars below, two for the rest. An amount the model read is rounded
// to it once, half away from zero, so 1.005 KWD stays 1.005.
const NO_DECIMALS = new Set([
  "JPY", "KRW", "HUF", "CLP", "COP", "LBP", "UGX", "XOF", "XAF",
]);
const THREE_DECIMALS = new Set(["KWD", "BHD", "OMR", "JOD", "TND", "LYD"]);
const minorDigitsOf = (code) =>
  NO_DECIMALS.has(code) ? 0 : THREE_DECIMALS.has(code) ? 3 : 2;
const roundToUnit = (value, digits) => {
  const factor = 10 ** digits;
  return (
    (Math.sign(value) *
      Math.round(Number((Math.abs(value) * factor).toFixed(6)))) /
      factor || 0
  );
};

// --- Measuring -----------------------------------------------------------
// One line is logged per request with how long each step took and how many
// tokens were used. Nothing a person typed, no amounts and no user id are
// in it. `node scripts/quick-add-latency.js` turns those lines into the
// median, p95 and p99.
const LOADED_AT = Date.now();
let firstRequest = true;

// US dollars per million tokens for MODEL, from OpenAI's price list. Left
// empty until filled in: the cost of a request is only logged once these
// are set, so that no made-up figure ends up in the logs.
const PRICE_PER_MILLION = { input: null, cachedInput: null, output: null };

const estimatedCost = (usage) => {
  const { input, cachedInput, output } = PRICE_PER_MILLION;
  if (!usage || input === null || output === null) return null;
  const cached = usage.prompt_tokens_details?.cached_tokens || 0;
  const fresh = (usage.prompt_tokens || 0) - cached;
  return (
    (fresh * input +
      cached * (cachedInput ?? input) +
      (usage.completion_tokens || 0) * output) /
    1e6
  );
};

// --- One answer per request ------------------------------------------------
// The app gives each thing it asks to have read an id. If the same id
// arrives again (a second tap, or a retry after the connection dropped
// before the answer got back), the first answer is given again: the model
// is not asked twice and the allowance is not counted twice.
const RECENT_MS = 3 * 60 * 1000;
const RECENT_MAX = 500;
const recent = new Map();
const rememberRequest = (key, promise) => {
  const now = Date.now();
  for (const [id, entry] of recent) {
    if (now - entry.at > RECENT_MS || recent.size >= RECENT_MAX) recent.delete(id);
    else break;
  }
  recent.set(key, { at: now, promise });
};

// One client for the life of the instance, so later requests reuse its
// open connection to the model instead of setting up a new one.
let sharedClient = null;
const openaiClient = () => {
  if (!sharedClient) sharedClient = new OpenAI({ apiKey: openaiApiKey.value() });
  return sharedClient;
};

// Cost guard: someone with Premium can make this many requests per day.
const DAILY_LIMIT = 60;
// Without Premium: this many successful reads each calendar month (the
// same number the app shows), and a smaller daily guard, because a read
// that finds nothing is not taken from the month's allowance.
const FREE_MONTHLY_LIMIT = 20;
const FREE_DAILY_LIMIT = 20;
const MAX_TEXT_LENGTH = 600;
// A photo of an object is far bigger than one of a mostly white receipt.
// Callable requests stop at 10 MB in all, so this leaves room for the rest.
const MAX_IMAGE_BASE64_LENGTH = 9 * 1024 * 1024;
const MAX_ITEMS = 20;


const cleanList = (value) =>
  Array.isArray(value)
    ? value
        .filter((entry) => typeof entry === "string" && entry.trim())
        .map((entry) => entry.trim().slice(0, 60))
        .slice(0, 80)
    : [];

const matchCategory = (name, list) => {
  if (list.length === 0) return name;
  const wanted = String(name || "").trim().toLowerCase();
  return (
    list.find((entry) => entry.toLowerCase() === wanted) ||
    list[list.length - 1]
  );
};

const isIsoDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || "");

// Someone using the app without an account gets a smaller daily allowance:
// a guest user costs nothing to create, so it must not be a way around the
// limit.
const GUEST_DAILY_LIMIT = 10;

const dayKey = () => new Date().toISOString().slice(0, 10);
const monthKey = () => new Date().toISOString().slice(0, 7);
const dailyRef = (uid) => getDatabase().ref(`aiUsage/${uid}/${dayKey()}`);
const monthlyRef = (uid) =>
  getDatabase().ref(`aiUsageMonthly/${uid}/${monthKey()}`);

const giveBack = (ref) =>
  ref.transaction((count) => Math.max((count || 0) - 1, 0)).catch(() => {});

/**
 * Takes one request from this person's allowance, or throws when there is
 * none left. Each count is changed in a single atomic step on the server,
 * so two requests at once can never both take the last one. Nothing here
 * can be written by the app: these counts are not open to it.
 *
 * Returns what was taken, so it can be given back if nothing comes of it.
 */
const reserveRequest = async (uid, { isGuest, premium }) => {
  let free = null;
  if (!premium) {
    // Refused at the limit without being counted.
    const month = await monthlyRef(uid).transaction((count) =>
      (count || 0) >= FREE_MONTHLY_LIMIT ? undefined : (count || 0) + 1
    );
    if (!month.committed) {
      throw new HttpsError(
        "resource-exhausted",
        "Free limit reached for this month.",
        { reason: "free-limit", limit: FREE_MONTHLY_LIMIT }
      );
    }
    free = { used: month.snapshot.val() || 0, limit: FREE_MONTHLY_LIMIT };
  }
  const limit = premium
    ? DAILY_LIMIT
    : isGuest
    ? GUEST_DAILY_LIMIT
    : FREE_DAILY_LIMIT;
  const day = await dailyRef(uid).transaction((count) => (count || 0) + 1);
  if ((day.snapshot.val() || 0) > limit) {
    if (free) await giveBack(monthlyRef(uid));
    throw new HttpsError(
      "resource-exhausted",
      "Daily limit reached. Try again tomorrow.",
      { reason: "daily-limit" }
    );
  }
  return { free };
};

/** Gives back a request that was counted but could not be read. */
const refundRequest = async (uid, reserved) => {
  await giveBack(dailyRef(uid));
  if (reserved?.free) await giveBack(monthlyRef(uid));
};

exports.parseEntry = onCall(
  {
    region: "us-central1",
    secrets: [openaiApiKey, revenueCatKey],
    timeoutSeconds: 60,
    memory: "512MiB",
    // One instance is kept running, so the first Quick add after a quiet
    // spell does not wait for the function to start. This is billed while
    // idle (the owner's decision, 2026-12-10); set to 0 to stop paying.
    minInstances: 1,
  },
  async (request) => {
    const startedAt = Date.now();
    const cold = firstRequest;
    firstRequest = false;
    // From the code being loaded to the first request reaching it. The
    // time the platform took to start the container comes before that and
    // cannot be seen from in here; the app's own total includes it.
    const startupMs = cold ? startedAt - LOADED_AT : 0;

    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in to use this.");
    }
    const uid = request.auth.uid;

    const data = request.data || {};
    // How long the app's previous request took from tap to answer, as the
    // phone measured it: the only place the whole wait can be seen.
    if (
      Number.isFinite(data.lastTotalMs) &&
      data.lastTotalMs > 0 &&
      data.lastTotalMs < 120000
    ) {
      logger.info("quick_add_client", {
        totalMs: Math.round(data.lastTotalMs),
      });
    }
    // The app says hello when the Quick add sheet opens, so this function
    // is already awake by the time there is something to read. It needs a
    // signed-in user like every other call, and does nothing that costs:
    // nothing is counted and nothing is sent to the model.
    if (data.warm === true) {
      // Looked up now and remembered, so the read that follows does not
      // wait for it. Not a paid request.
      // The log says whether the subscription could be checked and what
      // came back (no user id), so the check can be seen working.
      const access = await entitlements
        .premiumFor(uid)
        .catch(() => ({ premium: false, verified: false }));
      logger.info("quick_add_warm", {
        cold,
        startupMs,
        premium: access.premium,
        premiumVerified: access.verified,
      });
      return { items: [] };
    }
    const text = typeof data.text === "string" ? data.text.trim() : "";
    const image = typeof data.imageBase64 === "string" ? data.imageBase64 : "";

    if (!text && !image) {
      throw new HttpsError("invalid-argument", "Nothing to read.");
    }
    if (text.length > MAX_TEXT_LENGTH) {
      throw new HttpsError("invalid-argument", "That note is too long.");
    }
    if (image.length > MAX_IMAGE_BASE64_LENGTH) {
      throw new HttpsError("invalid-argument", "That photo is too large.");
    }

    // The same request again: the answer already worked out (or being
    // worked out) is the answer.
    const requestKey =
      typeof data.requestId === "string" && /^[\w-]{8,64}$/.test(data.requestId)
        ? `${uid}:${data.requestId}`
        : null;
    const earlier = requestKey ? recent.get(requestKey) : null;
    if (earlier && Date.now() - earlier.at < RECENT_MS) {
      logger.info("quick_add_duplicate", {});
      return earlier.promise;
    }

    const answer = readEntries({ request, data, text, image, uid, startedAt, cold, startupMs });
    if (requestKey) {
      rememberRequest(requestKey, answer);
      // A request that failed may be tried again.
      answer.catch(() => recent.delete(requestKey));
    }
    return answer;
  }
);

const readEntries = async ({ request, data, text, image, uid, startedAt, cold, startupMs }) => {
  {
    const today = isIsoDate(data.today)
      ? data.today
      : new Date().toISOString().slice(0, 10);
    const expenseCategories = cleanList(data.expenseCategories);
    const incomeCategories = cleanList(data.incomeCategories);

    const wantsCalories = data.includeCalories === true;

    // In this order, all before the model is asked: who it is (above),
    // whether they have Premium as the server sees it, and one request
    // taken from their allowance in an atomic step. A request over the
    // limit never reaches the model, so it cannot cost anything.
    const isGuest =
      request.auth.token?.firebase?.sign_in_provider === "anonymous";
    const access = await entitlements.premiumFor(uid);
    const entitlementMs = Date.now() - startedAt;
    if (!access.verified) logger.warn("premium_unverified", {});
    const reserved = await reserveRequest(uid, {
      isGuest,
      premium: access.premium,
    });
    const quotaMs = Date.now() - startedAt;

    const currency =
      typeof data.currency === "string" ? data.currency.slice(0, 8) : "USD";
    const digits = minorDigitsOf(currency.toUpperCase());
    const context = JSON.stringify({
      today,
      currency,
      expense_categories: expenseCategories,
      income_categories: incomeCategories,
      estimate_calories: wantsCalories,
    });

    const content = [];
    if (image) {
      content.push({
        type: "image_url",
        image_url: { url: `data:image/jpeg;base64,${image}` },
      });
    }
    content.push({
      type: "text",
      text: userText(context, text),
    });

    const client = openaiClient();

    let parsed = null;
    let usage = null;
    let openaiMs = 0;
    let parseMs = 0;
    const askedAt = Date.now();
    try {
      const completion = await client.chat.completions.create({
        model: MODEL,
        // A short, well-specified extraction: low effort keeps replies quick.
        reasoning_effort: "low",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: "budget_entries", strict: true, schema: ENTRY_SCHEMA },
        },
        // Sends requests with this prompt to the same cache, so the part
        // that never changes can be reused. The prompt itself is untouched.
        prompt_cache_key: "budget-geek-parse-entry",
      });
      openaiMs = Date.now() - askedAt;
      usage = completion.usage || null;

      const parsingAt = Date.now();
      const message = completion.choices[0]?.message;
      if (message && !message.refusal && message.content) {
        parsed = JSON.parse(message.content);
      }
      parseMs = Date.now() - parsingAt;
    } catch (error) {
      // Counted, but nothing came of it: it is given back.
      await refundRequest(uid, reserved);
      logger.warn("quick_add_failed", {
        cold,
        quotaMs,
        openaiMs: Date.now() - askedAt,
        status: error instanceof OpenAI.APIError ? error.status : null,
      });
      if (error instanceof OpenAI.RateLimitError) {
        throw new HttpsError("resource-exhausted", "Busy right now. Try again.");
      }
      if (error instanceof OpenAI.APIError) {
        // The status only: a message can quote what was sent.
        console.error("OpenAI API error", error.status);
        throw new HttpsError("unavailable", "Could not read that right now.");
      }
      // The kind of error only: its message can quote the reply, which is
      // made from what the person typed or photographed.
      console.error("parseEntry failed", error?.name || "Error");
      throw new HttpsError("internal", "Could not read that right now.");
    }

    const report = (items) =>
      logger.info("quick_add_metrics", {
        cold,
        startupMs,
        entitlementMs,
        quotaMs,
        openaiMs,
        parseMs,
        totalMs: Date.now() - startedAt,
        hasImage: !!image,
        textLength: text.length,
        guest: isGuest,
        premium: access.premium,
        items,
        inputTokens: usage?.prompt_tokens ?? null,
        cachedTokens: usage?.prompt_tokens_details?.cached_tokens ?? null,
        outputTokens: usage?.completion_tokens ?? null,
        reasoningTokens:
          usage?.completion_tokens_details?.reasoning_tokens ?? null,
        costUsd: estimatedCost(usage),
      });

    // A read that finds nothing is not taken from the month's free
    // allowance (the daily guard still counts it).
    const nothingFound = async () => {
      if (reserved.free) {
        await giveBack(monthlyRef(uid));
        reserved.free.used = Math.max(reserved.free.used - 1, 0);
      }
      report(0);
      return { items: [], ...(reserved.free ? { free: reserved.free } : {}) };
    };
    if (!parsed || !Array.isArray(parsed.items)) return nothingFound();

    const items = parsed.items
      .filter((item) => Number.isFinite(item.amount) && item.amount > 0)
      .slice(0, MAX_ITEMS)
      .map((item) => ({
        type: item.type,
        amount: roundToUnit(item.amount, digits),
        description: String(item.description || "").trim().slice(0, 80),
        category: matchCategory(
          item.category,
          item.type === "income" ? incomeCategories : expenseCategories
        ),
        date: isIsoDate(item.date) ? item.date : today,
        repeats: item.repeats,
        estimated: item.estimated === true,
        calories:
          wantsCalories &&
          item.type === "expense" &&
          Number.isFinite(item.calories) &&
          item.calories > 0 &&
          item.calories < 20000
            ? Math.round(item.calories)
            : null,
      }));

    if (items.length === 0) return nothingFound();
    report(items.length);
    // For someone without Premium: how much of the month's allowance is
    // used, so the app shows the same count on every phone.
    return { items, ...(reserved.free ? { free: reserved.free } : {}) };
  }
};

// --- Apple Pay import ----------------------------------------------------------
// The logic lives in applePay.js; this hands it the database, the Premium
// check and the model, the same ones Quick add uses.
const { createApplePay } = require("./applePay");
const applePay = createApplePay({
  database: () => getDatabase(),
  premiumFor: (uid) => entitlements.premiumFor(uid),
  // Kept short: the shortcut is waiting, and a purchase the model cannot
  // place in time still goes in under the catch-all category.
  askModel: (body) =>
    openaiClient().chat.completions.create(body, { timeout: 10000, maxRetries: 0 }),
  aiDailyLimit: DAILY_LIMIT,
  logger,
});

/**
 * For the app: a one-time pairing code for the shortcut ({ action: "pair" }:
 * the shortcut trades it for its key, which the app never sees), or stop
 * every key ({ action: "revoke" }).
 */
exports.applePayKey = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in to use this.");
  }
  const action = request.data?.action;
  if (action === "pair") return applePay.createPairing(request.auth.uid);
  if (action === "revoke") return applePay.revokeKeys(request.auth.uid);
  throw new HttpsError("invalid-argument", "Unknown action.");
});

/**
 * Where the shortcut sends each Apple Pay purchase. Public (the shortcut
 * has no Firebase sign-in): the key in the Authorization header says whose
 * it is. No CORS: only the shortcut calls it, never a web page.
 */
exports.applePayImport = onRequest(
  {
    region: "us-central1",
    secrets: [openaiApiKey, revenueCatKey],
    timeoutSeconds: 30,
    memory: "256MiB",
    minInstances: 0,
    invoker: "public",
  },
  async (req, res) => {
    const { status, body } = await applePay.handleImport(req);
    res.status(status).json(body);
  }
);
