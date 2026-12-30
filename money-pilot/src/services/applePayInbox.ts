// Apple Pay purchases the phone kept while offline (the "Add Apple Pay
// purchase" Shortcuts action, native/ios/apple-pay), and the settings it
// reads to decide on its own. The action needs no internet: it keeps each
// tap in the app group, and the app adds the automatic ones here when it
// next opens (hooks/useApplePayInbox).
//
// The entry made from a kept purchase is the one the server makes for the
// old shortcut (functions/applePay.js, addEntry), field for field, so the
// money rules treat both alike (README D7: it carries its own purchase
// time; unconfirmed until checked).
//
// Everything that decides is a plain function, tested in
// tests/applePayInbox.test.mts; the native side is applePayInboxNative.ts.
import { isCreditCardCategory } from "../utils/categoryNames";

/** One tap, as the action kept it (AddApplePayPurchaseIntent.swift). */
export interface InboxItem {
  id: string;
  uid: string;
  /** "add": automatic, for the app to add. "ask": a notification asked. */
  action: "add" | "ask" | "none";
  reason: string;
  /** The amount read from Wallet's text (as the server reads it), or null. */
  amount: number | null;
  merchant: string;
  /** The card's Wallet name. */
  card: string;
  cardId: string | null;
  method: "debit" | "credit" | null;
  merchantKey: string | null;
  /** The moment of the tap (ms), on the phone's clock. */
  at: number;
  /** The person's calendar day of the tap, "YYYY-MM-DD". */
  day: string;
  /** Minutes east of UTC at the tap. */
  offset: number;
}

const ID = /^[0-9a-f-]{8,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const HEX16 = /^[0-9a-f]{16}$/;

/** A kept purchase, checked field by field; null when it is not one. */
export const parseInboxItem = (text: unknown): InboxItem | null => {
  let raw: any;
  try {
    raw = typeof text === "string" ? JSON.parse(text) : null;
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || raw.v !== 1) return null;
  if (typeof raw.id !== "string" || !ID.test(raw.id)) return null;
  if (typeof raw.uid !== "string" || !raw.uid) return null;
  if (!Number.isFinite(raw.at) || raw.at <= 0) return null;
  if (typeof raw.day !== "string" || !DAY.test(raw.day)) return null;
  if (!Number.isInteger(raw.offset) || Math.abs(raw.offset) > 14 * 60) return null;
  const amount =
    typeof raw.amount === "number" && Number.isFinite(raw.amount) && raw.amount > 0 && raw.amount <= 100000
      ? Math.round(raw.amount * 100) / 100
      : null;
  const method = raw.method === "debit" || raw.method === "credit" ? raw.method : null;
  const action = raw.action === "add" || raw.action === "ask" ? raw.action : "none";
  return {
    id: raw.id,
    uid: raw.uid,
    // Added only with everything an automatic add needs (as the action
    // decided): otherwise it was asked about.
    action: action === "add" && (amount === null || method === null) ? "ask" : action,
    reason: typeof raw.reason === "string" ? raw.reason.slice(0, 40) : "",
    amount,
    merchant: typeof raw.merchant === "string" ? raw.merchant.slice(0, 80) : "",
    card: typeof raw.card === "string" ? raw.card.slice(0, 80) : "",
    cardId: typeof raw.cardId === "string" && HEX16.test(raw.cardId) ? raw.cardId : null,
    method,
    merchantKey: typeof raw.merchantKey === "string" && HEX16.test(raw.merchantKey) ? raw.merchantKey : null,
    at: raw.at,
    day: raw.day,
    offset: raw.offset,
  };
};

/** Noon of the purchase's own day, at its own offset (the server's localNoon). */
export const purchaseDate = (item: Pick<InboxItem, "day" | "offset">) => {
  const [year, month, day] = item.day.split("-").map(Number);
  return Date.UTC(year, month - 1, day, 12) - item.offset * 60000;
};

const KEY_CHARS = "-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz";

/**
 * The entry's database key: made from the purchase itself, so adding the
 * same kept purchase again (the app closed before it was taken off the
 * phone) writes the same entry, never a second one. Shaped like the app's
 * own keys (time first, outboxMerge.newEntryKey).
 */
export const inboxEntryKey = (item: Pick<InboxItem, "id" | "at">) => {
  let time = "";
  for (let i = 0, rest = item.at; i < 8; i++, rest = Math.floor(rest / 64)) {
    time = KEY_CHARS.charAt(rest % 64) + time;
  }
  return time + item.id.replace(/-/g, "").slice(0, 12);
};

/**
 * The category an automatic purchase is filed under, as the server picks
 * it: the person's own choice for that merchant, else the AI's (when it
 * answered with one of the budget's categories, never the credit card
 * one), else the catch-all, the last of the list.
 */
export const categoryFor = (
  names: string[],
  learned: string | null | undefined,
  suggested: { category?: string; description?: string } | null,
  merchant: string
): { category: string; description: string; how: "learned" | "ai" | "fallback" } => {
  const description = merchant || "Apple Pay";
  if (typeof learned === "string" && learned.trim()) {
    return { category: learned.trim().slice(0, 100), description, how: "learned" };
  }
  const usable = names.filter((name) => !isCreditCardCategory(name));
  const pick = suggested?.category;
  if (typeof pick === "string" && usable.includes(pick)) {
    const cleaner = typeof suggested?.description === "string" ? suggested.description.trim().slice(0, 100) : "";
    return { category: pick, description: cleaner || description, how: "ai" };
  }
  return { category: usable[usable.length - 1] ?? "Other Expenses", description, how: "fallback" };
};

/**
 * The entry for an automatic purchase: functions/applePay.js addEntry's,
 * with the purchase's own day and moment from the phone.
 */
export const entryOfInboxItem = (
  item: InboxItem,
  filed: { category: string; description: string },
  now: number
) => ({
  key: inboxEntryKey(item),
  type: "expense" as const,
  amount: item.amount as number,
  description: filed.description,
  category: filed.category,
  date: purchaseDate(item),
  localDate: item.day,
  purchasedAt: item.at,
  userId: item.uid,
  createdAt: now,
  updatedAt: now,
  isManual: true,
  paymentType: item.method as "debit" | "credit",
  source: "applePay" as const,
  unconfirmed: true,
  ...(item.merchantKey ? { merchantKey: item.merchantKey } : {}),
});

/** Kept purchases of someone no longer signed in are let go after this. */
export const OTHER_ACCOUNT_KEEP_MS = 31 * 24 * 60 * 60 * 1000;

/**
 * What to do with each kept purchase now: add it, only learn its card, or
 * let it go (another account's, after a month). `known` holds the keys of
 * entries already in the budget or on their way.
 */
export const sortInbox = (items: InboxItem[], uid: string, known: Set<string>, now: number) => {
  const add: InboxItem[] = [];
  const learn: InboxItem[] = [];
  const drop: string[] = [];
  for (const item of [...items].sort((a, b) => a.at - b.at)) {
    if (item.uid !== uid) {
      if (now - item.at > OTHER_ACCOUNT_KEEP_MS) drop.push(item.id);
      continue;
    }
    learn.push(item);
    if (item.action === "add" && !known.has(inboxEntryKey(item))) add.push(item);
    else drop.push(item.id);
  }
  return { add, learn, drop };
};

/** The words of the action's notifications, in the person's language. */
export const NOTIFICATION_KEYS = [
  "ask_both",
  "ask_amount",
  "ask_merchant",
  "ask_plain",
  "saved_both",
  "saved_amount",
  "saved_merchant",
  "saved_plain",
  "same",
] as const;

export interface PhoneSettings {
  uid: string | null;
  mode: "off" | "ask" | "auto";
  premium: boolean;
  hideAmounts: boolean;
  cards: Record<string, "debit" | "credit">;
  texts: Record<string, string>;
}

export const PHONE_OFF: PhoneSettings = {
  uid: null,
  mode: "off",
  premium: false,
  hideAmounts: false,
  cards: {},
  texts: {},
};

/** What the action reads: only what it needs to decide on its own. */
export const phoneSettingsOf = (
  uid: string,
  settings: { mode: "off" | "ask" | "auto"; cards: { id: string; method: "debit" | "credit" | null }[] },
  premium: boolean,
  hideAmounts: boolean,
  t: (key: string, options?: Record<string, string>) => string
): PhoneSettings => ({
  uid,
  mode: settings.mode,
  premium,
  hideAmounts,
  cards: Object.fromEntries(
    settings.cards.filter((card) => card.method).map((card) => [card.id, card.method as "debit" | "credit"])
  ),
  texts: Object.fromEntries(
    NOTIFICATION_KEYS.map((key) => [key, t(`apple_pay.n_${key}`, { amount: "{amount}", merchant: "{merchant}" })])
  ),
});
