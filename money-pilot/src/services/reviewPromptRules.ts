// When to ask for an App Store rating.
//
// The question itself is Apple's (or Google's) own sheet, which the system
// shows at most three times a year and never to someone who has switched
// such requests off. These rules only choose a good moment to request it:
// someone who has used the app for a while, has just logged an entry, and
// has not been asked recently.

export interface ReviewHistory {
  /** When the app was first used on this phone. */
  firstSeen: number;
  /** When a rating was last asked for, or 0. */
  lastAsked: number;
  /** Entries logged on this phone so far. */
  entries: number;
}

const DAY_MS = 86400000;
/** Long enough to have lived a week with the daily number. */
export const DAYS_BEFORE_FIRST_ASK = 7;
/** Enough entries to have an opinion. */
export const ENTRIES_BEFORE_FIRST_ASK = 10;
/** About three times a year, the most the system would show anyway. */
export const DAYS_BETWEEN_ASKS = 120;

export const shouldAskForReview = (history: ReviewHistory, now: number) =>
  history.firstSeen > 0 &&
  now - history.firstSeen >= DAYS_BEFORE_FIRST_ASK * DAY_MS &&
  history.entries >= ENTRIES_BEFORE_FIRST_ASK &&
  (history.lastAsked <= 0 || now - history.lastAsked >= DAYS_BETWEEN_ASKS * DAY_MS);
