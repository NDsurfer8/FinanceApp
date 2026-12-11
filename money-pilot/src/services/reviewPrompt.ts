// Asking for a rating at a good moment (see reviewPromptRules.ts).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { shouldAskForReview, type ReviewHistory } from "./reviewPromptRules";

// About the phone, not an account: signing out or switching accounts must
// not bring the question back sooner.
const STORAGE_KEY = "review_prompt_history";
// After the entry screen has closed and its toast has been read.
const SETTLE_MS = 1800;

const load = async (): Promise<ReviewHistory> => {
  try {
    const stored = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) || "{}");
    return {
      firstSeen: Number(stored.firstSeen) || 0,
      lastAsked: Number(stored.lastAsked) || 0,
      entries: Number(stored.entries) || 0,
    };
  } catch {
    return { firstSeen: 0, lastAsked: 0, entries: 0 };
  }
};

/**
 * Call when an entry has just been logged. Counts it and, when the moment
 * is right, asks the system to show its rating sheet. Never throws and is
 * not waited for: a rating request must not get in the way of anything.
 */
export const entryLoggedForReview = async () => {
  try {
    const now = Date.now();
    const history = await load();
    const next: ReviewHistory = {
      ...history,
      firstSeen: history.firstSeen || now,
      entries: history.entries + 1,
    };
    // Loaded here, inside the try: in a build made before the review module
    // was added, loading it fails, and that must not break saving an entry.
    const StoreReview = await import("expo-store-review");
    const ask =
      shouldAskForReview(next, now) && (await StoreReview.isAvailableAsync());
    // Recorded before asking: the system does not say whether it showed
    // the sheet, so each request counts as an ask.
    if (ask) next.lastAsked = now;
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    if (ask) {
      setTimeout(() => {
        StoreReview.requestReview().catch(() => {});
      }, SETTLE_MS);
    }
  } catch {
    // Storage not available: no request this time.
  }
};
