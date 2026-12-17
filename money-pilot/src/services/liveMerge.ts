// Fitting a month's entries, as they have just arrived from the database,
// into the list on screen. Plain functions, so they can be tested.

const isTemp = (tx: any) => String(tx?.id || "").startsWith("temp-");

import { roundMoney } from "../utils/money";

/** The same entry: made at the same instant, with the same content (to the minor unit). */
const sameEntry = (a: any, b: any) =>
  Number(a.createdAt) > 0 &&
  Number(a.createdAt) === Number(b.createdAt) &&
  a.type === b.type &&
  roundMoney(Number(a.amount) || 0) === roundMoney(Number(b.amount) || 0) &&
  String(a.description || "") === String(b.description || "");

/**
 * The month ("YYYY-MM") the live watcher reads for the day of `timestamp`:
 * the local calendar month, as an entry belongs to the local day it was
 * made for (README §2.2). A jar move at 5pm on Dec 31 in Los Angeles is
 * December's, though it is already January in UTC (MR-52).
 */
export const monthPathOf = (timestamp: number) => {
  const day = new Date(timestamp);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}`;
};

/**
 * The month an entry dated `timestamp` is filed under in the database
 * (saveTransaction): the same month the watcher reads (monthPathOf), so a
 * partner sees it live (MR-52). Entries filed earlier by their UTC month
 * stay where they are; every month is read on a full load.
 */
export const filedMonthOf = (timestamp: number) => monthPathOf(timestamp);

/**
 * The list on screen after the watched month arrived from the database.
 *
 * - What the database has replaces the phone's copy of the same entry.
 * - An entry that was in the watched month last time and is not any more
 *   was deleted (by a partner, or on another phone) and goes.
 * - Everything else stays: other months, and entries this phone is still
 *   saving, unless the database now has them.
 * - An entry brought back with Undo is on screen under its old id while it
 *   is saved again under a new one; once the database has that copy, the
 *   old one goes, so it is never shown twice.
 *
 * `seenBefore` is the ids the watched month held last time (empty the
 * first time, when nothing can be known to have been deleted).
 */
export const withMonthFromServer = (
  current: any[],
  seenBefore: ReadonlySet<string>,
  fromServer: any[]
): any[] => {
  const now = new Set(fromServer.map((tx) => String(tx.id)));
  const kept = current.filter((tx) => {
    if (isTemp(tx)) return !fromServer.some((saved) => sameEntry(saved, tx));
    const id = String(tx.id);
    if (now.has(id) || seenBefore.has(id)) return false;
    return !fromServer.some((saved) => sameEntry(saved, tx));
  });
  return [...kept, ...fromServer];
};

/** Repeating items as they arrived, keeping any still being saved. */
export const withRecurringFromServer = (current: any[], fromServer: any[]) => {
  const now = new Set(fromServer.map((item) => String(item.id)));
  return [
    ...fromServer,
    ...current.filter((item) => isTemp(item) && !now.has(String(item.id))),
  ];
};
