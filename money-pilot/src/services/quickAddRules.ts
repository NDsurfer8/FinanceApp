// What Quick Add does with what the model understood. Plain functions, no
// React and no model here, so every decision can be tested exactly.
//
// The model only says what the person meant: an amount, a name, and
// whether they were describing a standing item (`repeats` other than
// "none") or reporting money that moved. What happens to the budget is
// decided here, the same way every time:
//
//   reporting ("paid rent 1200", "Netflix 15.99")   an entry, which settles
//                                                   a matching bill or pay
//   describing, not yet in the budget               a new repeating item,
//                                                   unpaid / expected
//   describing, already in the budget               nothing: it is not made
//                                                   twice, and it is not
//                                                   marked paid either

// Words that say what kind of thing it is, not which one: "Netflix
// subscription" and "Netflix" are the same item.
const GENERIC = new Set([
  "bill",
  "bills",
  "subscription",
  "membership",
  "plan",
  "payment",
  "monthly",
]);

/**
 * A name reduced to what identifies it: case, accents, spaces and
 * punctuation do not count, so "AppleCare", "Apple Care" and "apple-care+"
 * are one name.
 */
export const itemKey = (name: unknown): string => {
  const words = String(name ?? "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const specific = words.filter((word) => !GENERIC.has(word));
  // A name made only of such words ("Phone bill" is fine, "Bill" alone is
  // all there is) keeps them.
  return (specific.length > 0 ? specific : words).join("");
};

/**
 * True when a series has stopped before this month: it is no longer in the
 * budget. One that stops this month still has this month's occurrence, so
 * it is still there (adding it again would count it twice). An end is kept
 * as a date in its last month (`endDate`), or as the last day for one that
 * repeats by days (`endDay`).
 */
export const hasEnded = (template: any, now: Date): boolean => {
  const month = now.getFullYear() * 12 + now.getMonth();
  const end = Number(template?.endDate);
  if (end > 0) {
    const last = new Date(end);
    if (last.getFullYear() * 12 + last.getMonth() < month) return true;
  }
  if (typeof template?.endDay === "string") {
    const [y, m] = template.endDay.split("-").map(Number);
    if (y * 12 + (m - 1) < month) return true;
  }
  return false;
};

interface Named {
  type?: string;
  description?: string;
}

/**
 * The budget's active repeating items this could be: same kind (bill or
 * income) and the same name. More than one means it cannot be told which.
 */
export const existingItemsFor = (templates: any[], item: Named): any[] => {
  const key = itemKey(item.description);
  if (!key) return [];
  return templates.filter(
    (template) =>
      template?.isActive !== false &&
      !hasEnded(template, new Date()) &&
      template?.type === item.type &&
      itemKey(template?.name) === key
  );
};

/**
 * Splits what was understood into what goes on to be reviewed and saved,
 * and the standing items the budget already has (left out: describing a
 * bill again neither adds it a second time nor pays it).
 */
export const sortUnderstood = <T extends Named & { repeats: string }>(
  found: T[],
  templates: any[]
): { keep: T[]; alreadyThere: T[] } => {
  const keep: T[] = [];
  const alreadyThere: T[] = [];
  for (const item of found) {
    const standing = item.repeats !== "none";
    if (standing && existingItemsFor(templates, item).length > 0) {
      alreadyThere.push(item);
    } else {
      keep.push(item);
    }
  }
  return { keep, alreadyThere };
};
