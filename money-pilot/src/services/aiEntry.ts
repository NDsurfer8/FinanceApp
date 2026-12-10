import AsyncStorage from "@react-native-async-storage/async-storage";
import { getFunctions, httpsCallable } from "firebase/functions";
import { app } from "./firebase";

export interface ParsedEntry {
  type: "income" | "expense";
  amount: number;
  description: string;
  category: string;
  /** YYYY-MM-DD */
  date: string;
  repeats: "none" | "weekly" | "biweekly" | "monthly";
  /** True when the amount is the AI's guess, not something written down. */
  estimated?: boolean;
  /** Rough calories for a food or drink purchase, when the person asked for them. */
  calories?: number | null;
}

interface ParseEntryRequest {
  text?: string;
  imageBase64?: string;
  today: string;
  currency: string;
  expenseCategories: string[];
  incomeCategories: string[];
  includeCalories?: boolean;
}

/** Quick adds a free account can make each calendar month. */
export const FREE_QUICK_ADDS_PER_MONTH = 10;

const pad = (value: number) => String(value).padStart(2, "0");

export const toIsoDate = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Noon local time, so the entry never slips to a neighbouring day. */
export const isoDateToTimestamp = (iso: string): number => {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, (month || 1) - 1, day || 1, 12);
  return Number.isNaN(date.getTime()) ? Date.now() : date.getTime();
};

/**
 * Sends a typed note or a receipt photo to the parseEntry cloud function and
 * returns the entries it found. Nothing is saved by this call.
 */
export const parseEntry = async (
  request: ParseEntryRequest
): Promise<ParsedEntry[]> => {
  const callable = httpsCallable<ParseEntryRequest, { items: ParsedEntry[] }>(
    getFunctions(app, "us-central1"),
    "parseEntry",
    { timeout: 60000 }
  );
  const result = await callable(request);
  return Array.isArray(result.data?.items) ? result.data.items : [];
};

const usageKey = (userId: string) => {
  const now = new Date();
  return `quick_add_usage_${userId}_${now.getFullYear()}-${pad(
    now.getMonth() + 1
  )}`;
};

export const getQuickAddUsage = async (userId: string): Promise<number> => {
  const stored = await AsyncStorage.getItem(usageKey(userId));
  return stored ? parseInt(stored, 10) || 0 : 0;
};

export const recordQuickAddUse = async (userId: string): Promise<void> => {
  const used = await getQuickAddUsage(userId);
  await AsyncStorage.setItem(usageKey(userId), String(used + 1));
};
