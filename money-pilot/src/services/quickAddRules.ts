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
//   describing, in the budget at another amount     a change of amount, to
//                                                   be confirmed on review
//   a monthly saving                                the budget's saving, to
//                                                   be confirmed on review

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
      template?.type === item.type &&
      itemKey(template?.name) === key
  );
};

/** What the budget has now, for the things that may be changed. */
export interface BudgetNow {
  /** The monthly saving (0 when there is none). */
  saving?: number;
  /** What a repeating item will be the next time it comes round. */
  amountOf?: (template: any) => number;
}

/** Set on an item that changes something the budget already has. */
export interface Change {
  /** The amount it has now. */
  was?: number;
  /** The repeating item whose amount changes. */
  templateId?: string;
}

const same = (a: number, b: number) => Math.abs(a - b) < 0.005;

/**
 * Splits what was understood into what goes on to be reviewed and saved,
 * and what the budget already has just as described (left out: describing
 * a bill again neither adds it a second time nor pays it).
 *
 * A standing item the budget has under the same name at another amount
 * becomes a change of that item's amount; so does a monthly saving that
 * differs from the budget's. When two items share the name it cannot be
 * told which is meant, so nothing is changed.
 */
export const sortUnderstood = <
  T extends Named & { repeats: string; amount: number }
>(
  found: T[],
  templates: any[],
  now: BudgetNow = {}
): { keep: (T & Change)[]; alreadyThere: T[] } => {
  const amountOf = now.amountOf ?? ((template: any) => Number(template.amount));
  const keep: (T & Change)[] = [];
  const alreadyThere: T[] = [];
  for (const item of found) {
    if (item.type === "saving") {
      const saving = now.saving || 0;
      if (same(item.amount, saving)) alreadyThere.push(item);
      else keep.push(saving > 0 ? { ...item, was: saving } : item);
      continue;
    }
    const existing =
      item.repeats !== "none" ? existingItemsFor(templates, item) : [];
    if (existing.length === 0) {
      keep.push(item);
      continue;
    }
    const was = existing.length === 1 ? amountOf(existing[0]) : NaN;
    if (Number.isFinite(was) && !same(item.amount, was)) {
      keep.push({ ...item, was, templateId: existing[0].id });
    } else {
      alreadyThere.push(item);
    }
  }
  return { keep, alreadyThere };
};
