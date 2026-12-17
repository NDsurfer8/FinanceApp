/**
 * Apple Pay import.
 *
 * An Apple Shortcuts automation ("when I tap Apple Pay") on the person's
 * iPhone posts what Wallet gives it (amount, merchant, card name) to
 * applePayImport, with a key only that person has. Depending on what they
 * chose in the app, the purchase is added to their budget straight away
 * (Premium), or the shortcut asks them first and opens Quick add with it
 * filled in. Nothing is ever lost quietly: whenever it cannot be added on
 * its own, the reply says "ask" and carries a link to add it by hand.
 *
 * Apple does not document what the automation sends. Everything arrives as
 * text and is treated as such: amounts in any common format, names of any
 * length (cut short), no transaction id. A declined tap can send it too, so
 * the same purchase twice within a couple of minutes is asked about rather
 * than added twice.
 *
 * Everything that decides what happens is a plain function here, and the
 * database, the model and the Premium check are handed in, so the tests run
 * it without Firebase (see test/applePay.test.js). index.js wires it up.
 *
 * Where things are kept (server only unless said):
 *   applePayKeys/{sha256 of key}      { uid, createdAt, lastUsedAt? }; once stopped,
 *                                     only { stoppedAt, reason } ("stopped" or
 *                                     "replaced"), with nothing linking it to anyone,
 *                                     so the shortcut can say why it no longer works
 *   applePayKeysByUser/{uid}/{hash}   true, for the keys still in use
 *   applePayUsage/{uid}/{YYYY-MM-DD}  imports that day (rate limit)
 *   applePayRecent/{uid}/{dedupeKey}  { at, result, timed? }: recent adds, so
 *                                     the same purchase is never added twice
 *                                     (a day; a month for one sent with its
 *                                     own purchase time)
 *   users/{uid}/applePay              the person's settings (the app writes
 *                                     them; see firebase-database-rules.json)
 */
const crypto = require("crypto");
const { MODEL, ENTRY_SCHEMA, SYSTEM_PROMPT, userText } = require("./prompt");

const KEY_PREFIX = "bgk_";
// Pairing: the app opens the shortcut with a code that works once, for a
// few minutes; the shortcut trades it for its key (nobody copies a key).
const PAIR_PREFIX = "bgp_";
const PAIR_CODE = /^bgp_[A-Za-z0-9_-]{24}$/;
const PAIR_FOR_MS = 5 * 60 * 1000;
// "Bearer bgk_" and 32 random bytes in base64url (43 characters, no "=").
const AUTH_HEADER = /^Bearer (bgk_[A-Za-z0-9_-]{43})$/;
const KEY_FORMAT = /^bgk_[A-Za-z0-9_-]{43}$/;
const MAX_BODY_BYTES = 4 * 1024;
const MAX_TEXT = 80;
const MAX_CARD_NAME = 60;
const MAX_AMOUNT = 100000;
const DAILY_IMPORTS = 200;
const SAME_PURCHASE_MS = 120 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// A purchase sent with its own time ("at") is the same purchase whenever it
// comes again (a delayed or repeated send): its key is kept this long.
const SAME_TIMED_PURCHASE_MS = 31 * DAY_MS;
// A purchase time further from now than this is the phone's clock or a
// made-up value: the time it arrived is used instead.
const AT_PAST_MS = 7 * DAY_MS;
const AT_FUTURE_MS = DAY_MS;

const MESSAGES = {
  connected: "Connected to Budget Geek ✓",
  off: "Apple Pay tracking is off in Budget Geek.",
  samePurchase: "Looks like the same purchase again. Add it anyway?",
  failed: "Couldn't add it automatically. Tap to add it.",
  // A key that is missing or unknown: the shortcut lost it (a new phone,
  // Shortcuts reset) or never connected. Its link reconnects in the app.
  badKey: "Budget Geek isn't connected. Tap to connect again.",
  // Stopped on purpose: nothing reconnects.
  stopped: "Apple Pay tracking is off in Budget Geek. You can delete this shortcut.",
  replaced: "Budget Geek was connected again, so this copy of the shortcut is off.",
  pairExpired: "That connection has expired. Tap Connect in Budget Geek again.",
  badRequest: "Budget Geek couldn't read what the shortcut sent.",
  tooMany: "Too many Apple Pay purchases today to add them automatically. Tap to add this one.",
  notPost: "Send this with POST.",
  tooLarge: "What the shortcut sent is too large.",
};

// The app's own expense categories, in English as it stores them, for a
// budget whose list cannot be read. The same list as
// getUserBudgetCategories in src/services/userData.ts.
const DEFAULT_EXPENSE_CATEGORIES = [
  "Rent",
  "Car Payment",
  "Insurance",
  "Utilities",
  "Internet",
  "Phone",
  "Subscriptions",
  "Credit Card",
  "Loan Payment",
  "Food",
  "Transportation",
  "Health",
  "Entertainment",
  "Shopping",
  "Business",
  "Other Expenses",
];

// The credit card category means money paid to a card, never a purchase
// (see src/utils/categoryNames.ts, which this copies). A purchase is never
// put there, by the model or as the fallback.
const CREDIT_CARD_NAMES = [
  "Credit Card",
  "Tarjeta de Crédito",
  "Carte de Crédit",
  "Kreditkarte",
  "Cartão de Crédito",
  "Кредитная Карта",
  "信用卡",
  "クレジットカード",
  "क्रेडिट कार्ड",
  "بطاقة ائتمان",
].map((name) => name.toLocaleLowerCase());

const sha256 = (text) => crypto.createHash("sha256").update(text, "utf8").digest("hex");

// The same test as entitlement.js: an id that is safe to put in a path.
/** Opens Apple Pay in the app and connects again, unless tracking is off there. */
const RECONNECT_URL = "budgetgeek://apple-pay?reconnect=1";

const isId = (value) => typeof value === "string" && /^[A-Za-z0-9_:-]{1,128}$/.test(value);

/** A field as text: strings and numbers only, trimmed and cut short. */
const textOf = (value, max = MAX_TEXT) =>
  typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, max)
    : typeof value === "number" && Number.isFinite(value)
    ? String(value)
    : "";

// --- Amounts ---------------------------------------------------------------

const validAmount = (value) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const cents = Math.round(value * 100);
  if (cents <= 0 || cents > MAX_AMOUNT * 100) return null;
  return cents / 100;
};

/**
 * The amount Wallet gave, as a number with cents, or null when there is no
 * usable one (missing, zero, negative, too large or not a number). The
 * currency is not converted, nor known here: only the number is read.
 * `dollar` says whether the text had a "$", so the reply can show it the
 * same way.
 *
 * "$1,234.50", "1.234,50 €", "1 234,50", "47,82", "USD 12.00" and 47.82
 * all read as expected. With a single separator, three digits after it are
 * thousands ("1,234") and one or two are cents ("47,82").
 */
const parseAmount = (value) => {
  if (typeof value === "number") return { amount: validAmount(value), dollar: false };
  if (typeof value !== "string") return { amount: null, dollar: false };
  const text = value.trim().slice(0, 40);
  const dollar = text.includes("$");
  const none = { amount: null, dollar };
  // Digits with "." or "," between them, or a space or ' before a group of
  // three (thousands, as some countries write them).
  const match = text.match(/\d+(?:[.,]\d+|['   ]\d{3}(?!\d))*/);
  if (!match || match.index === undefined) return none;
  // A minus before the number: money coming back, not a purchase.
  if (/[-−]/.test(text.slice(0, match.index))) return none;
  const digits = match[0].replace(/['   ]/g, "");

  const lastDot = digits.lastIndexOf(".");
  const lastComma = digits.lastIndexOf(",");
  let plain;
  if (lastDot >= 0 && lastComma >= 0) {
    // Both: whichever comes last is the decimal point.
    const point = lastDot > lastComma ? "." : ",";
    const thousands = point === "." ? "," : ".";
    const [whole, cents, extra] = digits.split(point);
    if (extra !== undefined) return none;
    plain = `${whole.split(thousands).join("")}.${cents}`;
  } else if (lastDot >= 0 || lastComma >= 0) {
    const mark = lastDot >= 0 ? "." : ",";
    const parts = digits.split(mark);
    const after = parts[parts.length - 1];
    const asThousands =
      parts.length > 2 || (after.length === 3 && parts[0] !== "0");
    if (asThousands) {
      if (parts.slice(1).some((part) => part.length !== 3)) return none;
      plain = parts.join("");
    } else {
      plain = `${parts[0]}.${after}`;
    }
  } else {
    plain = digits;
  }
  return { amount: validAmount(Number(plain)), dollar };
};

/** How an amount is shown back: plain, two decimals, "$" only if sent. */
const amountText = (amount, dollar) => `${dollar ? "$" : ""}${amount.toFixed(2)}`;

// --- Names to keys -----------------------------------------------------------

/**
 * The id of a Wallet card, from its name. The same card always gives the
 * same id, so the app can remember whether it is debit or credit. Only the
 * name Wallet shows is used, never a card number.
 */
const cardIdOf = (name) => {
  const plain = String(name || "").trim().toLowerCase();
  return plain ? sha256(plain).slice(0, 16) : null;
};

/**
 * A merchant's name without what changes between its shops: lower case,
 * single spaces, and store numbers ("#1234", "0233") taken out, so
 * "COSTCO WHSE #0123" and "Costco Whse #0456" are the same merchant.
 */
const normalizeMerchant = (merchant) => {
  const lower = String(merchant || "").toLowerCase().replace(/\s+/g, " ").trim();
  const withoutNumbers = lower.replace(/#?\d+/g, " ").replace(/\s+/g, " ").trim();
  return withoutNumbers || lower;
};

/** The key a merchant's learned category is kept under. */
const merchantKeyOf = (merchant) => {
  const plain = normalizeMerchant(merchant);
  return plain ? sha256(plain).slice(0, 16) : null;
};

/**
 * What makes two taps "the same purchase": the amount, the merchant and the
 * card, and, when the shortcut sends it, the purchase's own moment (`at`, in
 * ms). With a moment, a purchase sent again at any later time is the same
 * one; without one, only a repeat within SAME_PURCHASE_MS is.
 */
const dedupeKey = (uid, amount, merchant, cardId, at = null) =>
  sha256(
    `${uid}|${Math.round(amount * 100)}|${normalizeMerchant(merchant)}|${cardId || ""}${
      Number.isFinite(at) ? `|${at}` : ""
    }`
  ).slice(0, 24);

/**
 * Whether a key already taken (`held`, as stored under applePayRecent) makes
 * a purchase at `now` a repeat: within a month for one with its own moment,
 * within SAME_PURCHASE_MS otherwise.
 */
const isRepeat = (held, now) =>
  !!held &&
  Number(held.at) > now - (held.timed ? SAME_TIMED_PURCHASE_MS : SAME_PURCHASE_MS);

const hashKey = (key) => sha256(key);

// --- Dates -----------------------------------------------------------------

const AT_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|([+-])(\d{2}):?(\d{2}))$/;

/**
 * The purchase's day as the phone saw it. `at` is the phone's time with its
 * offset ("2026-12-15T16:44:12-10:00"), so the calendar day in it is the
 * person's own. The entry's date is noon of that day at that offset, which
 * is how the app dates what it saves, so it shows on the right day.
 *
 * Returns { date (ms), day ("YYYY-MM-DD") }, or null when `at` is missing,
 * not a real time, or too far from `now` to be believed.
 */
/**
 * The moment `at` names (ms), or null when it is not a real time. Unlike
 * localNoon it is not checked against now: it only tells one purchase from
 * another.
 */
const purchaseMoment = (at) => {
  if (typeof at !== "string") return null;
  const m = at.trim().match(AT_PATTERN);
  if (!m) return null;
  const [year, month, day, hour, minute, second] = [1, 2, 3, 4, 5, 6].map((i) =>
    Number(m[i] || 0)
  );
  const offsetMinutes =
    m[7] === "Z" ? 0 : (m[8] === "-" ? -1 : 1) * (Number(m[9]) * 60 + Number(m[10]));
  if (Math.abs(offsetMinutes) > 14 * 60 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const midnight = Date.UTC(year, month - 1, day);
  const check = new Date(midnight);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return Date.UTC(year, month - 1, day, hour, minute, second) - offsetMinutes * 60000;
};

const localNoon = (at, now) => {
  if (typeof at !== "string") return null;
  const m = at.trim().match(AT_PATTERN);
  if (!m) return null;
  const [year, month, day, hour, minute, second] = [1, 2, 3, 4, 5, 6].map((i) =>
    Number(m[i] || 0)
  );
  const offsetMinutes =
    m[7] === "Z" ? 0 : (m[8] === "-" ? -1 : 1) * (Number(m[9]) * 60 + Number(m[10]));
  if (Math.abs(offsetMinutes) > 14 * 60 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  // Date.UTC rolls 31 February over into March: the round trip catches it.
  const midnight = Date.UTC(year, month - 1, day);
  const check = new Date(midnight);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  const instant =
    Date.UTC(year, month - 1, day, hour, minute, second) - offsetMinutes * 60000;
  if (instant < now - AT_PAST_MS || instant > now + AT_FUTURE_MS) return null;
  return {
    date: Date.UTC(year, month - 1, day, 12) - offsetMinutes * 60000,
    day: `${m[1]}-${m[2]}-${m[3]}`,
  };
};

/** The month an entry is filed under: as saveTransaction in the app does. */
const monthPath = (date) => new Date(date).toISOString().slice(0, 7);

const utcDay = (now) => new Date(now).toISOString().slice(0, 10);

// --- Encryption ------------------------------------------------------------
// The same as the app's CryptoJS.AES.encrypt(JSON.stringify(value), key):
// OpenSSL's way of turning a passphrase and 8 random bytes of salt into a
// key (EVP_BytesToKey with MD5), AES-256-CBC, and "Salted__" + salt in
// front, all in base64. The app reads what this writes and the other way
// round (checked against the app's library in the tests).

const opensslKey = (passphrase, salt) => {
  let out = Buffer.alloc(0);
  let previous = Buffer.alloc(0);
  while (out.length < 48) {
    previous = crypto
      .createHash("md5")
      .update(Buffer.concat([previous, Buffer.from(passphrase, "utf8"), salt]))
      .digest();
    out = Buffer.concat([out, previous]);
  }
  return { key: out.subarray(0, 32), iv: out.subarray(32, 48) };
};

const encryptValue = (value, passphrase) => {
  const salt = crypto.randomBytes(8);
  const { key, iv } = opensslKey(passphrase, salt);
  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from("Salted__"), salt, body]).toString("base64");
};

/** The value, or undefined when this key does not open it. */
const decryptValue = (sealed, passphrase) => {
  try {
    const raw = Buffer.from(sealed, "base64");
    if (raw.length < 32 || raw.subarray(0, 8).toString("latin1") !== "Salted__") {
      return undefined;
    }
    const { key, iv } = opensslKey(passphrase, raw.subarray(8, 16));
    const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
    const text = Buffer.concat([decipher.update(raw.subarray(16)), decipher.final()]).toString("utf8");
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** The budget's keys from its keyring: the one to write with first. */
const keysOf = (keyring) => {
  if (!keyring || typeof keyring.current !== "string" || !keyring.current) return [];
  const others = Array.isArray(keyring.others)
    ? keyring.others
    : Object.values(keyring.others || {});
  return [...new Set([keyring.current, ...others.filter((key) => typeof key === "string" && key)])];
};

// --- Categories --------------------------------------------------------------

/**
 * The names of the budget's expense categories, from its stored (encrypted)
 * list. The app keeps objects ({ id, name, ... }); plain names are accepted
 * too. Falls back to the app's defaults when there is no readable list.
 */
const expenseCategoryNames = (stored, keys) => {
  let list = null;
  const sealed = stored?.list;
  if (typeof sealed === "string") {
    for (const key of keys) {
      const opened = decryptValue(sealed, key);
      if (Array.isArray(opened)) {
        list = opened;
        break;
      }
    }
  } else if (Array.isArray(sealed)) {
    list = sealed;
  }
  const names = (list || [])
    .map((entry) => (typeof entry === "string" ? entry : entry?.name))
    .filter((name) => typeof name === "string" && name.trim())
    .map((name) => name.trim().slice(0, 60))
    .filter((name) => !CREDIT_CARD_NAMES.includes(name.toLocaleLowerCase()))
    .slice(0, 80);
  return names.length > 0
    ? names
    : DEFAULT_EXPENSE_CATEGORIES.filter(
        (name) => !CREDIT_CARD_NAMES.includes(name.toLocaleLowerCase())
      );
};

/** The catch-all category: the last in the list, as Quick add does. */
const fallbackCategory = (names) => names[names.length - 1];

// --- What to do ---------------------------------------------------------------

/**
 * Whether a purchase is added, asked about, or left alone. Every input is
 * already worked out; `premium` and `duplicate` only matter once
 * everything before them allows an automatic add.
 *
 * Returns { action: "none" | "ask" | "add", reason }.
 */
const decide = ({ mode, forceAsk, amount, cardMethod, premium, duplicate }) => {
  if (mode !== "ask" && mode !== "auto") return { action: "none", reason: "off" };
  if (amount == null) return { action: "ask", reason: "no-amount" };
  if (cardMethod !== "debit" && cardMethod !== "credit") {
    return { action: "ask", reason: "card-unknown" };
  }
  if (mode === "ask" || forceAsk) return { action: "ask", reason: "ask-mode" };
  if (!premium) return { action: "ask", reason: "not-premium" };
  if (duplicate) return { action: "ask", reason: "duplicate" };
  return { action: "add", reason: "auto" };
};

/**
 * The link the shortcut opens to add the purchase by hand: Quick add with
 * it typed in, and what is known about the card and merchant.
 */
const buildAskUrl = ({ merchant, amount, cardId, method, merchantKey, day }) => {
  const text = [merchant || "Apple Pay", amount != null ? amount.toFixed(2) : ""]
    .filter(Boolean)
    .join(" ");
  const query = [["text", text]];
  if (cardId) query.push(["card", cardId]);
  if (method === "debit" || method === "credit") query.push(["pay", method]);
  if (merchantKey) query.push(["mk", merchantKey]);
  // The day it was bought, so a notification opened days later is still
  // dated that day (README §2.2: an entry belongs to the day it was made for).
  if (typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)) query.push(["day", day]);
  query.push(["src", "applepay"]);
  return `budgetgeek://quick-add?${query
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("&")}`;
};

/**
 * What the notification says. The amount is left out when it is unknown or
 * the person hides amounts on the lock screen.
 */
const messages = ({ merchant, amount, dollar, hideAmounts }) => {
  const money = amount != null && !hideAmounts ? amountText(amount, dollar) : null;
  return {
    ask: () =>
      money && merchant
        ? `${money} at ${merchant}. Add to Budget Geek?`
        : money
        ? `${money} with Apple Pay. Add to Budget Geek?`
        : merchant
        ? `Purchase at ${merchant}. Add to Budget Geek?`
        : "Apple Pay purchase. Add to Budget Geek?",
    premium: () => {
      const what =
        money && merchant
          ? `${money} at ${merchant}`
          : money || (merchant ? `this purchase at ${merchant}` : "this purchase");
      return `Add ${what}? (Automatic adding is part of Premium.)`;
    },
    added: (category) => {
      const what = money && merchant ? `${money} at ${merchant}` : money || merchant;
      return what ? `${what} added to ${category}.` : `Added to ${category}.`;
    },
  };
};

// --- The handlers ---------------------------------------------------------------

/**
 * database:   () => Admin SDK database (or a stand-in)
 * premiumFor: (uid) => Promise<{ premium }>, from entitlement.js
 * askModel:   (body) => Promise<chat completion>
 * aiDailyLimit: the Premium daily cost guard shared with parseEntry
 */
const createApplePay = ({
  database,
  premiumFor,
  askModel,
  aiDailyLimit,
  logger,
  now = () => Date.now(),
  randomBytes = (size) => crypto.randomBytes(size),
}) => {
  // --- Keys --------------------------------------------------------------

  /**
   * Makes a new key for `uid` and stops every other one of theirs from
   * working: one shortcut key per person, and making a new one is how a
   * lost or shared key is replaced. The key itself is returned this once
   * and never kept: only its hash is stored, and it is never logged.
   */
  const createKey = async (uid) => {
    const db = database();
    const key = KEY_PREFIX + randomBytes(32).toString("base64url");
    const hash = hashKey(key);
    const at = now();
    await db.ref(`applePayKeys/${hash}`).set({ uid, createdAt: at });
    // The new key replaces the list in one atomic step, so of two made at
    // once, the later one stays and the earlier is stopped.
    let replaced = [];
    await db.ref(`applePayKeysByUser/${uid}`).transaction((current) => {
      replaced = Object.keys(current || {}).filter((old) => old !== hash);
      return { [hash]: true };
    });
    await stopKeys(replaced, "replaced", at);
    return { key };
  };

  /**
   * A pairing code for `uid`: the app hands it to the shortcut (in a link
   * that opens Shortcuts on the same phone), and the shortcut trades it
   * once, within a few minutes, for a key. Only its fingerprint is kept.
   */
  const createPairing = async (uid) => {
    const code = PAIR_PREFIX + crypto.randomBytes(18).toString("base64url");
    await database()
      .ref(`applePayPairing/${hashKey(code)}`)
      .set({ uid, expiresAt: now() + PAIR_FOR_MS });
    return { code };
  };

  /**
   * The shortcut's side of pairing: the code is used up whatever happens
   * (one try only), and gives a new key if it was still good. Returns the
   * uid and key, or null.
   */
  const redeemPairing = async (code) => {
    if (typeof code !== "string" || !PAIR_CODE.test(code)) return null;
    let found = null;
    await database()
      .ref(`applePayPairing/${hashKey(code)}`)
      .transaction((current) => {
        found = current;
        return null;
      });
    if (!found || !isId(found.uid) || !(Number(found.expiresAt) > now())) return null;
    const { key } = await createKey(found.uid);
    return { uid: found.uid, key };
  };

  /** Stops every key of `uid`: the shortcut no longer works. */
  const revokeKeys = async (uid) => {
    const db = database();
    let removed = [];
    await db.ref(`applePayKeysByUser/${uid}`).transaction((current) => {
      removed = Object.keys(current || {});
      return null;
    });
    // Stopping (and deleting the account, which stops first) also forgets
    // the daily counts and duplicate fingerprints, and the app shows the
    // shortcut as not connected. Of each key only an unlinked marker stays,
    // so the shortcut can say tracking was turned off (and not offer to
    // reconnect).
    const at = now();
    await db.ref().update({
      ...stopped(removed, "stopped", at),
      [`applePayUsage/${uid}`]: null,
      [`applePayRecent/${uid}`]: null,
      [`users/${uid}/applePay/lastTestAt`]: null,
    });
    return { ok: true };
  };

  /** Each key replaced by its marker: when and why, and no one's id. */
  const stopped = (hashes, reason, at) => {
    const changes = {};
    for (const old of hashes) {
      if (/^[0-9a-f]{64}$/.test(old)) changes[`applePayKeys/${old}`] = { stoppedAt: at, reason };
    }
    return changes;
  };

  const stopKeys = async (hashes, reason, at) => {
    const changes = stopped(hashes, reason, at);
    if (Object.keys(changes).length > 0) await database().ref().update(changes);
  };

  // --- The import ----------------------------------------------------------

  const readBody = (request) => {
    const body = request.body;
    if (body && typeof body === "object" && !Buffer.isBuffer(body)) return body;
    const raw = Buffer.isBuffer(body)
      ? body.toString("utf8")
      : typeof body === "string"
      ? body
      : request.rawBody
      ? request.rawBody.toString("utf8")
      : "";
    if (!raw.trim()) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  };

  const fieldsOf = (body) => {
    const merchant = textOf(body.merchant) || textOf(body.name);
    const card = textOf(body.card);
    const { amount, dollar } = parseAmount(body.amount);
    return {
      amount,
      dollar,
      merchant,
      card,
      at: typeof body.at === "string" ? body.at.slice(0, 40) : null,
      test: body.test === true || body.test === "true",
      forceAsk: body.ask === "1" || body.ask === 1 || body.ask === true || body.ask === "true",
    };
  };

  /** Which budget the person adds to: their own, or the one they are on. */
  const budgetOwner = async (db, uid) => {
    // Their own say-so is only a hint; the owner's list of partners
    // decides (the same check as entitlement.js).
    const owner = (await db.ref(`users/${uid}/joined/owner`).get()).val();
    if (!isId(owner) || owner === uid) return uid;
    const onIt = (await db.ref(`users/${owner}/sharedWith/${uid}`).get()).exists();
    return onIt ? owner : uid;
  };

  /**
   * The model's choice of category (and a cleaner name) for a merchant. The
   * amount, date and how it was paid never come from it. Counted against
   * the same daily cost guard as Quick add, and given back if it fails.
   * null when it cannot be asked, fails, or is unsure.
   */
  const askCategory = async ({ db, uid, merchant, amount, names, today }) => {
    const guard = db.ref(`aiUsage/${uid}/${utcDay(now())}`);
    const taken = await guard.transaction((count) =>
      (count || 0) >= aiDailyLimit ? undefined : (count || 0) + 1
    );
    if (!taken.committed) return { result: null, reason: "ai-limit" };
    try {
      const context = JSON.stringify({
        today,
        expense_categories: names,
        income_categories: [],
        estimate_calories: false,
      });
      const completion = await askModel({
        model: MODEL,
        reasoning_effort: "low",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: [{ type: "text", text: userText(context, `${merchant} ${amount.toFixed(2)}`) }],
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: "budget_entries", strict: true, schema: ENTRY_SCHEMA },
        },
        prompt_cache_key: "budget-geek-parse-entry",
      });
      const message = completion?.choices?.[0]?.message;
      const item =
        message && !message.refusal && message.content
          ? JSON.parse(message.content)?.items?.[0]
          : null;
      const wanted = String(item?.category || "").trim().toLowerCase();
      const category = names.find((name) => name.toLowerCase() === wanted);
      if (!item || item.type !== "expense" || !category) {
        return { result: null, reason: "ai-unsure" };
      }
      const description = String(item.description || "").trim().slice(0, MAX_TEXT) || merchant;
      return { result: { category, description }, reason: "ai" };
    } catch {
      await guard.transaction((count) => Math.max((count || 0) - 1, 0)).catch(() => {});
      return { result: null, reason: "ai-failed" };
    }
  };

  /** Writes the entry to the budget. Returns the category it went to. */
  const addEntry = async ({ db, uid, fields, settings, cardMethod, merchantKey, recent, dupKey, timed }) => {
    const at = now();
    const owner = await budgetOwner(db, uid);
    const [keyring, storedCategories] = await Promise.all([
      db.ref(`users/${owner}/keyring`).get().then((snap) => snap.val()),
      db.ref(`users/${owner}/categories`).get().then((snap) => snap.val()),
    ]);
    const keys = keysOf(keyring);
    const names = expenseCategoryNames(storedCategories, keys);
    const when = localNoon(fields.at, at);
    const date = when ? when.date : at;

    let category = fallbackCategory(names);
    let description = fields.merchant || "Apple Pay";
    let how = "fallback";
    const learned = merchantKey ? settings?.merchants?.[merchantKey]?.category : null;
    if (typeof learned === "string" && learned.trim()) {
      // The person's own correction for this merchant: no need to ask.
      category = learned.trim().slice(0, 100);
      how = "learned";
    } else if (fields.merchant) {
      const asked = await askCategory({
        db,
        uid,
        merchant: fields.merchant,
        amount: fields.amount,
        names,
        today: when ? when.day : utcDay(at),
      });
      how = asked.reason;
      if (asked.result) ({ category, description } = asked.result);
    }

    const month = monthPath(date);
    const id = db.ref(`users/${owner}/transactions/${month}`).push().key;
    const entry = {
      id,
      type: "expense",
      amount: fields.amount,
      description,
      category,
      date,
      // The day it was bought on the person's own calendar, so it stays on
      // that day on a phone in any time zone (MR-59). Unknown without `at`:
      // the app then reads the moment on the phone.
      ...(when ? { localDate: when.day } : {}),
      // The moment it was bought (Wallet's own time), when it is known: a
      // purchase that arrives after a card payment made later the same day
      // is still counted before it (README D7: delayed imports carry their
      // own purchase time).
      ...(purchaseMoment(fields.at) !== null ? { purchasedAt: purchaseMoment(fields.at) } : {}),
      userId: uid,
      createdAt: at,
      updatedAt: at,
      isManual: true,
      status: "paid",
      matchedAt: at,
      paymentType: cardMethod,
      source: "applePay",
      unconfirmed: true,
      ...(merchantKey ? { merchantKey } : {}),
    };
    // Both copies, as the app's encryptFields keeps them; with no keyring
    // the app reads the plain ones.
    if (keys.length > 0) {
      entry.descriptionEncrypted = encryptValue(description, keys[0]);
      entry.amountEncrypted = encryptValue(fields.amount, keys[0]);
      entry.categoryEncrypted = encryptValue(category, keys[0]);
    }

    const changes = {
      [`users/${owner}/transactions/${month}/${id}`]: entry,
      [`users/${uid}/applePay/lastImportAt`]: at,
      [`applePayRecent/${uid}/${dupKey}`]: { at, result: "added", ...(timed ? { timed: true } : {}) },
    };
    // Adds no longer needed to spot a repeat: a day old, or a month for
    // one with its own moment.
    for (const [key, value] of Object.entries(recent || {})) {
      if (key !== dupKey && !(Number(value?.at) > at - (value?.timed ? SAME_TIMED_PURCHASE_MS : DAY_MS))) {
        changes[`applePayRecent/${uid}/${key}`] = null;
      }
    }
    await db.ref().update(changes);
    return { category, how };
  };

  /**
   * Handles one request from the shortcut. Returns { status, body }; the
   * body is always { ok, action, message, url? }.
   */
  const handleImport = async (request) => {
    const startedAt = now();
    const reply = (status, body, outcome, extra = {}) => {
      // One line per request: what happened and how long it took. Never
      // the merchant, amount, card, key or who it was.
      logger.info("apple_pay_import", {
        outcome,
        status,
        totalMs: now() - startedAt,
        ...extra,
      });
      return { status, body };
    };

    if (request.method !== "POST") {
      return reply(405, { ok: false, action: "none", message: MESSAGES.notPost }, "bad-method");
    }
    const length = Number(request.headers?.["content-length"]) || request.rawBody?.length || 0;
    if (length > MAX_BODY_BYTES) {
      return reply(413, { ok: false, action: "none", message: MESSAGES.tooLarge }, "too-large");
    }

    let body;
    try {
      body = readBody(request);
    } catch {
      body = null;
    }

    // The key comes in the Authorization header or as the form field "key",
    // never in the URL, and must look exactly right before it is even
    // hashed. In the form field, spaces and line breaks around it are
    // dropped: a key saved to a file can pick up a line break, and a
    // header holding one never gets past Google's front end.
    const header = request.headers?.authorization;
    const headerMatch = typeof header === "string" ? header.match(AUTH_HEADER) : null;
    const bodyKey = typeof body?.key === "string" ? body.key.replace(/\s+/g, "") : "";
    const key = headerMatch ? headerMatch[1] : KEY_FORMAT.test(bodyKey) ? bodyKey : null;
    // Lost by accident: offer to reconnect. Stopped on purpose or replaced
    // by a newer connection: say so, and leave it off.
    const unauthorized = (why) =>
      why === "stopped" || why === "replaced" || why === "no-account"
        ? reply(
            401,
            { ok: false, action: "none", message: why === "replaced" ? MESSAGES.replaced : MESSAGES.stopped },
            "unauthorized",
            { why }
          )
        : reply(
            401,
            { ok: false, action: "reconnect", message: MESSAGES.badKey, url: RECONNECT_URL },
            "unauthorized",
            { why }
          );
    if (!key) {
      // No key yet: the one request allowed without one is pairing.
      const early = body;
      if (early && typeof early.pair === "string") {
        try {
          const paired = await redeemPairing(early.pair.trim());
          if (!paired) {
            return reply(401, { ok: false, action: "none", message: MESSAGES.pairExpired }, "unauthorized", { why: "pair" });
          }
          // Connected: the app shows it as soon as this is written.
          await database().ref(`users/${paired.uid}/applePay/lastTestAt`).set(now());
          return reply(200, { ok: true, action: "paired", key: paired.key, message: MESSAGES.connected }, "paired");
        } catch (error) {
          logger.warn("apple_pay_pair_failed", { error: error?.name || "Error" });
          return reply(200, { ok: false, action: "none", message: MESSAGES.pairExpired }, "pair-failed");
        }
      }
      return unauthorized("format");
    }

    if (!body) {
      return reply(400, { ok: false, action: "none", message: MESSAGES.badRequest }, "bad-body");
    }
    const fields = fieldsOf(body);

    let cardId = null;
    let cardMethod = null;
    let merchantKey = null;
    const askUrl = () =>
      buildAskUrl({
        merchant: fields.merchant,
        amount: fields.amount,
        cardId,
        method: cardMethod,
        merchantKey,
        day: localNoon(fields.at, Date.now())?.day,
      });

    // Bookkeeping that must not hold up or break the answer: started as it
    // comes up, waited for (and its failures ignored) before replying.
    const pending = [];
    // The purchase's key while this request holds it and has not added it.
    let claimed = null;
    const finish = async (result) => {
      await Promise.allSettled(pending);
      return result;
    };

    try {
      const db = database();
      const hash = hashKey(key);
      const record = (await db.ref(`applePayKeys/${hash}`).get()).val();
      if (record?.stoppedAt || record?.revokedAt) {
        return unauthorized(record.reason === "replaced" ? "replaced" : "stopped");
      }
      if (!record || !isId(record.uid)) return unauthorized("unknown");
      const uid = record.uid;
      pending.push(db.ref(`applePayKeys/${hash}/lastUsedAt`).set(startedAt));

      const usage = await db
        .ref(`applePayUsage/${uid}/${utcDay(startedAt)}`)
        .transaction((count) => ((count || 0) >= DAILY_IMPORTS ? undefined : (count || 0) + 1));
      if (!usage.committed) {
        return finish(
          reply(429, { ok: false, action: "ask", message: MESSAGES.tooMany, url: askUrl() }, "rate-limited")
        );
      }

      // A key whose account has no Apple Pay settings at all belongs to an
      // account that was deleted (or never set this up): nothing is written
      // for it, so a leftover key can never bring data back.
      const known = (await db.ref(`users/${uid}/applePay/mode`).get()).exists();
      if (!known) return unauthorized("no-account");

      if (fields.test) {
        await db.ref(`users/${uid}/applePay/lastTestAt`).set(now());
        return finish(reply(200, { ok: true, action: "none", message: MESSAGES.connected }, "test"));
      }

      const settings = (await db.ref(`users/${uid}/applePay`).get()).val() || {};
      const mode = settings.mode === "ask" || settings.mode === "auto" ? settings.mode : "off";
      const say = messages({ ...fields, hideAmounts: settings.hideAmounts === true });
      if (mode === "off") {
        return finish(reply(200, { ok: true, action: "none", message: MESSAGES.off }, "none", { reason: "off" }));
      }

      merchantKey = fields.merchant ? merchantKeyOf(fields.merchant) : null;
      cardId = cardIdOf(fields.card);
      if (cardId) {
        const known = settings.cards?.[cardId];
        if (known) {
          cardMethod = known.method === "debit" || known.method === "credit" ? known.method : null;
        } else {
          // A card not seen before: the app asks whether it is debit or
          // credit. Only Wallet's name for it is kept.
          pending.push(
            db.ref(`users/${uid}/applePay/cards/${cardId}`).set({
              name: fields.card.slice(0, MAX_CARD_NAME),
              seenAt: startedAt,
            })
          );
        }
      }

      const wouldAdd =
        mode === "auto" && !fields.forceAsk && fields.amount != null && cardMethod !== null;
      const premium = wouldAdd ? (await premiumFor(uid).catch(() => ({ premium: false }))).premium === true : false;
      let recent = null;
      let dupKey = null;
      let duplicate = false;
      const moment = purchaseMoment(fields.at);
      const timed = moment !== null;
      if (wouldAdd && premium) {
        dupKey = dedupeKey(uid, fields.amount, fields.merchant, cardId, moment);
        recent = (await db.ref(`applePayRecent/${uid}`).get()).val() || {};
        // Taken in one step, so two sends of one purchase arriving together
        // (the shortcut trying again) cannot both add it: the second finds
        // the first's claim. Given back below if the add fails.
        const claim = await db
          .ref(`applePayRecent/${uid}/${dupKey}`)
          .transaction((held) =>
            isRepeat(held, startedAt)
              ? undefined
              : { at: startedAt, result: "adding", ...(timed ? { timed: true } : {}) }
          );
        duplicate = !claim.committed;
        if (!duplicate) claimed = `applePayRecent/${uid}/${dupKey}`;
      }

      const decision = decide({
        mode,
        forceAsk: fields.forceAsk,
        amount: fields.amount,
        cardMethod,
        premium,
        duplicate,
      });

      if (decision.action === "ask") {
        const message =
          decision.reason === "duplicate"
            ? MESSAGES.samePurchase
            : decision.reason === "not-premium"
            ? say.premium()
            : say.ask();
        return finish(
          reply(200, { ok: true, action: "ask", message, url: askUrl() }, "ask", { reason: decision.reason })
        );
      }

      const addStartedAt = now();
      const { category, how } = await addEntry({
        db,
        uid,
        fields,
        settings,
        cardMethod,
        merchantKey,
        recent,
        dupKey,
        timed,
      });
      claimed = null;
      return finish(
        // categoryFrom says how the category was chosen ("learned", "ai",
        // "ai-failed", ...), never which one it is.
        reply(200, { ok: true, action: "added", message: say.added(category) }, "added", {
          categoryFrom: how,
          addMs: now() - addStartedAt,
        })
      );
    } catch (error) {
      // Nothing is lost: the shortcut offers to add it by hand. The kind of
      // error only: its message could quote what was sent.
      logger.warn("apple_pay_import_failed", { error: error?.name || "Error" });
      // Not added: the key is given back, so adding it by hand or the
      // shortcut trying again is not taken for a repeat.
      if (claimed) pending.push(database().ref(claimed).set(null));
      return finish(
        reply(200, { ok: false, action: "ask", message: MESSAGES.failed, url: askUrl() }, "error")
      );
    }
  };

  return { handleImport, createKey, createPairing, revokeKeys };
};

module.exports = {
  createApplePay,
  parseAmount,
  amountText,
  cardIdOf,
  normalizeMerchant,
  merchantKeyOf,
  dedupeKey,
  isRepeat,
  purchaseMoment,
  hashKey,
  localNoon,
  monthPath,
  encryptValue,
  decryptValue,
  keysOf,
  expenseCategoryNames,
  decide,
  buildAskUrl,
  messages,
  DEFAULT_EXPENSE_CATEGORIES,
  MESSAGES,
  DAILY_IMPORTS,
};
