// Fitting a month's entries, as they have just arrived from the database,
// into the list on screen. Plain functions, so they can be tested.

const isTemp = (tx: any) => String(tx?.id || "").startsWith("temp-");

/** The same entry: made at the same instant, with the same content. */
const sameEntry = (a: any, b: any) =>
  Number(a.createdAt) > 0 &&
  Number(a.createdAt) === Number(b.createdAt) &&
  a.type === b.type &&
  Math.abs((Number(a.amount) || 0) - (Number(b.amount) || 0)) < 0.005 &&
  String(a.description || "") === String(b.description || "");

/**
 * The month an entry made on the day of `timestamp` is filed under in the
 * database. Entries are saved at noon local time and filed by that
 * moment's UTC month, so the same is done here: near midnight at the end
 * of a month, the instant's own UTC month can be a different one.
 */
export const monthPathOf = (timestamp: number) => {
  const day = new Date(timestamp);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12)
    .toISOString()
    .slice(0, 7);
};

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
