// How repeating bills and income work:
//
// A repeating item is stored once, as a template. Every month from its start
// to its end (if it has one) shows one occurrence, worked out here from the
// template; nothing is written per month. Removing one month adds it to
// `skippedMonths`; ending the series sets `endDate`, so earlier months keep
// their history. A month can carry its own amount in `monthOverrides`.

const MAX_FROZEN_MONTHS = 120;

const monthNumber = (date: Date) => date.getFullYear() * 12 + date.getMonth();

export const monthKeyOf = (year: number, monthIndex: number) =>
  `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

const keyOfNumber = (value: number) =>
  monthKeyOf(Math.floor(value / 12), value % 12);

const list = (value: any): string[] =>
  Array.isArray(value) ? value : Object.values(value || {});

const startOf = (template: any) =>
  new Date(template.startDate || template.createdAt || 0);

/** Whether the series is still running after the given month. */
export const continuesAfter = (
  template: any,
  year: number,
  monthIndex: number
) =>
  !template.endDate ||
  monthNumber(new Date(template.endDate)) > year * 12 + monthIndex;

export const occursInMonth = (
  template: any,
  year: number,
  monthIndex: number
): boolean => {
  if (!template?.id || !template.isActive) return false;
  const target = year * 12 + monthIndex;
  const since = target - monthNumber(startOf(template));
  if (since < 0) return false;
  if (template.endDate && target > monthNumber(new Date(template.endDate))) {
    return false;
  }
  if (list(template.skippedMonths).includes(monthKeyOf(year, monthIndex))) {
    return false;
  }
  if (template.frequency === "quarterly") return since % 3 === 0;
  if (template.frequency === "yearly") return since % 12 === 0;
  return true;
};

/**
 * The repeating items that belong to a month and have not been entered by
 * hand for it, shaped like ordinary entries.
 */
export const occurrencesForMonth = (
  templates: any[],
  monthEntries: any[],
  year: number,
  monthIndex: number
): any[] => {
  const key = monthKeyOf(year, monthIndex);
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();

  return templates
    .filter(
      (template) =>
        occursInMonth(template, year, monthIndex) &&
        !monthEntries.some(
          (entry) => entry.recurringTransactionId === template.id
        )
    )
    .map((template) => {
      const override = template.monthOverrides?.[key];
      const day = Math.min(startOf(template).getDate(), lastDay);
      return {
        id: `projected-${template.id}-${key}`,
        amount: override?.amount || template.amount,
        type: template.type,
        category: override?.category || template.category,
        description: override?.name || template.name,
        date: new Date(year, monthIndex, day, 12).getTime(),
        userId: template.userId,
        recurringTransactionId: template.id,
        isProjected: true,
      };
    });
};

/** True for rows worked out from a template, as opposed to saved entries. */
export const isOccurrence = (entry: any) =>
  String(entry?.id || "").startsWith("projected-");

export const withSkippedMonth = (template: any, key: string) => ({
  ...template,
  skippedMonths: [...new Set([...list(template.skippedMonths), key])],
});

export const withoutSkippedMonth = (template: any, key: string) => ({
  ...template,
  skippedMonths: list(template.skippedMonths).filter((item) => item !== key),
});

/** Keeps the given month, stops everything after it. */
export const endedAfter = (template: any, year: number, monthIndex: number) => ({
  ...template,
  endDate: new Date(year, monthIndex + 1, 0, 23, 59, 59, 999).getTime(),
});

/**
 * Stops the series before the given month. Returns null when that leaves
 * nothing, meaning the template itself should be removed.
 */
export const endedBefore = (template: any, year: number, monthIndex: number) =>
  year * 12 + monthIndex <= monthNumber(startOf(template))
    ? null
    : endedAfter(template, year, monthIndex - 1);

interface Values {
  name: string;
  amount: number;
  category: string;
}

/** Gives one month its own values without touching the others. */
export const withMonthValues = (template: any, key: string, values: Values) => ({
  ...template,
  monthOverrides: { ...(template.monthOverrides || {}), [key]: values },
});

/**
 * Changes the series from the given month on. Earlier months are pinned to
 * the values they had, so history does not change.
 */
export const editedFrom = (
  template: any,
  year: number,
  monthIndex: number,
  values: Values & { type: "income" | "expense" },
  resume: boolean
) => {
  const target = year * 12 + monthIndex;
  const changed =
    values.name !== template.name ||
    values.amount !== template.amount ||
    values.category !== template.category;

  const overrides: Record<string, Values> = {};
  Object.entries(template.monthOverrides || {}).forEach(([key, value]) => {
    // Months from here on take the new values.
    if (key < keyOfNumber(target)) overrides[key] = value as Values;
  });
  if (changed) {
    const first = Math.max(
      monthNumber(startOf(template)),
      target - MAX_FROZEN_MONTHS
    );
    for (let month = first; month < target; month++) {
      const key = keyOfNumber(month);
      if (!overrides[key]) {
        overrides[key] = {
          name: template.name,
          amount: template.amount,
          category: template.category,
        };
      }
    }
  }

  return {
    ...template,
    ...values,
    monthOverrides: overrides,
    ...(resume ? { endDate: null } : {}),
  };
};

const words = (value: string | undefined) =>
  (value || "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const sameTitle = (a: string | undefined, b: string | undefined) => {
  const first = words(a);
  const second = words(b);
  if (!first.join("") || !second.join("")) return false;
  if (first.join("").length < 3 || second.join("").length < 3) return false;
  const within = (inner: string[], outer: string[]) =>
    inner.every((word) => outer.includes(word));
  return within(first, second) || within(second, first);
};

/**
 * The unpaid bill a newly logged expense is paying, if any: one whose name
 * matches the description, or failing that the only one with exactly the
 * same amount. Logging "rent 1200" then settles the Rent bill instead of
 * being counted on top of it.
 */
export const findBillMatch = (
  templates: any[],
  monthEntries: any[],
  entry: { description?: string; amount: number; date: number }
): any | undefined => {
  const date = new Date(entry.date);
  const year = date.getFullYear();
  const monthIndex = date.getMonth();
  const key = monthKeyOf(year, monthIndex);

  const unpaid = templates
    .filter(
      (template) =>
        template.type === "expense" &&
        occursInMonth(template, year, monthIndex) &&
        !monthEntries.some(
          (item) => item.recurringTransactionId === template.id
        )
    )
    .map((template) => {
      const override = template.monthOverrides?.[key];
      return {
        template,
        name: override?.name || template.name,
        amount: Number(override?.amount || template.amount) || 0,
      };
    });

  const distance = (bill: { amount: number }) =>
    Math.abs(bill.amount - entry.amount);

  const byTitle = unpaid
    .filter((bill) => sameTitle(bill.name, entry.description))
    .sort((a, b) => distance(a) - distance(b));
  if (byTitle.length > 0) return byTitle[0].template;

  const byAmount = unpaid.filter((bill) => distance(bill) < 0.005);
  return byAmount.length === 1 ? byAmount[0].template : undefined;
};

/** Entries of the same calendar month as the given date. */
export const entriesOfMonth = (entries: any[], date: number) => {
  const target = new Date(date);
  return entries.filter((item) => {
    const itemDate = new Date(item.date);
    return (
      itemDate.getMonth() === target.getMonth() &&
      itemDate.getFullYear() === target.getFullYear()
    );
  });
};
