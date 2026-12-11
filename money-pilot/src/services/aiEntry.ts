import AsyncStorage from "@react-native-async-storage/async-storage";
import { getFunctions, httpsCallable } from "firebase/functions";
import { app, auth } from "./firebase";

export interface ParsedEntry {
  /** "saving" is the budget's monthly saving, not an entry. */
  type: "income" | "expense" | "saving";
  amount: number;
  description: string;
  category: string;
  /** YYYY-MM-DD */
  date: string;
  repeats: "none" | "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";
  /** True when the amount is the AI's guess, not something written down. */
  estimated?: boolean;
}

interface ParseEntryRequest {
  text?: string;
  imageBase64?: string;
  today: string;
  currency: string;
  expenseCategories: string[];
  incomeCategories: string[];
}

/** Quick adds a free account can make each calendar month. */
export const FREE_QUICK_ADDS_PER_MONTH = 20;

const pad = (value: number) => String(value).padStart(2, "0");

export const toIsoDate = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Noon local time, so the entry never slips to a neighbouring day. */
export const isoDateToTimestamp = (iso: string): number => {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, (month || 1) - 1, day || 1, 12);
  return Number.isNaN(date.getTime()) ? Date.now() : date.getTime();
};

const callParseEntry = () =>
  httpsCallable<
    Record<string, unknown>,
    { items: ParsedEntry[]; free?: { used: number; limit: number } }
  >(
    getFunctions(app, "us-central1"),
    "parseEntry",
    { timeout: 60000 }
  );

// How long the last request took from being sent to being answered. It
// goes along with the next call so the whole wait, network included, can
// be seen in the function's logs. A number of milliseconds and nothing else.
let lastTotalMs: number | undefined;
const takeLastTotal = () => {
  const value = lastTotalMs;
  lastTotalMs = undefined;
  return value === undefined ? {} : { lastTotalMs: value };
};

const newRequestId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

// The request being read, or the last one that failed. Asking for the same
// thing again while it is being read gets the same answer (a second tap),
// and trying again after a failure sends the same id, so that if the first
// try did reach the server it is not read, or counted, a second time.
let current:
  | { key: string; id: string; at: number; promise?: Promise<ParsedEntry[]> }
  | undefined;
const SAME_REQUEST_MS = 2 * 60 * 1000;

const keyOf = (request: ParseEntryRequest) =>
  [
    request.text || "",
    request.imageBase64
      ? `${request.imageBase64.length}:${request.imageBase64.slice(0, 48)}`
      : "",
    request.today,
    request.currency,
  ].join("|");

/**
 * Sends a typed note or a receipt photo to the parseEntry cloud function and
 * returns the entries it found. Nothing is saved by this call.
 */
export const parseEntry = (
  request: ParseEntryRequest
): Promise<ParsedEntry[]> => {
  const key = keyOf(request);
  const same =
    current && current.key === key && Date.now() - current.at < SAME_REQUEST_MS
      ? current
      : undefined;
  if (same?.promise) return same.promise;

  const entry = { key, id: same?.id ?? newRequestId(), at: Date.now() };
  const sentAt = Date.now();
  const promise = callParseEntry()({
    ...request,
    // This app knows a monthly saving and yearly and quarterly items.
    understands: 2,
    requestId: entry.id,
    ...takeLastTotal(),
  }).then(
    (result) => {
      lastTotalMs = Date.now() - sentAt;
      // Answered: the same words typed again are a new request.
      if (current === holder) current = undefined;
      const items = Array.isArray(result.data?.items) ? result.data.items : [];
      // Without Premium the server keeps the month's count; the phone's
      // copy follows it, so it is the same on every phone and after a
      // reinstall. (The screen adds this read itself when it found
      // something, so that one is left out here.)
      const used = result.data?.free?.used;
      const uid = auth.currentUser?.uid;
      if (uid && typeof used === "number" && Number.isFinite(used)) {
        AsyncStorage.setItem(
          usageKey(uid),
          String(Math.max(0, used - (items.length > 0 ? 1 : 0)))
        ).catch(() => {});
      }
      return items;
    },
    (error) => {
      // Kept without its promise, so a retry reuses the id.
      if (current === holder) current = { ...entry };
      throw error;
    }
  );
  const holder = { ...entry, promise };
  current = holder;
  return promise;
};

// A function that has just been woken stays awake for some minutes, so
// opening the sheet again and again asks only once in that time.
const WARM_EVERY_MS = 4 * 60 * 1000;
let lastWarm = 0;

/**
 * Wakes the cloud function when the Quick add sheet opens, so it is ready
 * by the time there is something to read: a function that has been idle
 * takes a few seconds to start. It is the same function that does the
 * reading. Nothing is read, counted or charged.
 */
export const warmParseEntry = () => {
  const now = Date.now();
  if (now - lastWarm < WARM_EVERY_MS) return;
  lastWarm = now;
  httpsCallable(getFunctions(app, "us-central1"), "parseEntry", {
    timeout: 20000,
  })({ warm: true, ...takeLastTotal() }).catch(() => {});
};

const usageKey = (userId: string) => {
  const now = new Date();
  return `quick_add_usage_${userId}_${now.getFullYear()}-${pad(
    now.getMonth() + 1
  )}`;
};

/**
 * The server refused because the month's free reads are used up. It keeps
 * the count that matters; the phone's own is only for showing.
 */
export const isFreeLimitError = (error: any): boolean =>
  String(error?.code || "").includes("resource-exhausted") &&
  error?.details?.reason === "free-limit";

/** Marks the month's free reads as used up, after the server said so. */
export const markQuickAddsUsedUp = async (userId: string): Promise<void> => {
  await AsyncStorage.setItem(
    usageKey(userId),
    String(FREE_QUICK_ADDS_PER_MONTH)
  );
};

export const getQuickAddUsage = async (userId: string): Promise<number> => {
  const stored = await AsyncStorage.getItem(usageKey(userId));
  return stored ? parseInt(stored, 10) || 0 : 0;
};

export const recordQuickAddUse = async (userId: string): Promise<void> => {
  const used = await getQuickAddUsage(userId);
  await AsyncStorage.setItem(usageKey(userId), String(used + 1));
};
