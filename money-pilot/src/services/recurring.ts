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
  // Only the month of the end date matters. The middle of the month is
  // stored, so the series ends in the same month in every time zone (the
  // last second of the month would be next month a few zones to the east).
  endDate: new Date(year, monthIndex, 15, 12).getTime(),
});

/**
 * The same calendar day at midday. Entries are saved at midday so that an
 * entry made late at night stays on its day, and in its month, when the
 * phone is later in another time zone.
 */
export const atNoon = (timestamp: number) => {
  const date = new Date(timestamp);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    12
  ).getTime();
};

/**
 * Stops the series before the given month. Returns null when that leaves
 * nothing, meaning the template itself should be removed.
 */
export const endedBefore = (template: any, year: number, monthIndex: number) => {
  if (year * 12 + monthIndex <= monthNumber(startOf(template))) return null;
  const ended = endedAfter(template, year, monthIndex - 1);
  // A series that already stops earlier keeps its earlier end: stopping it
  // must never bring months back.
  return template.endDate && template.endDate < ended.endDate
    ? { ...template }
    : ended;
};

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

/** What a month shows: its own values if it has them, else the series'. */
const valuesIn = (template: any, key: string): Values => {
  const override = template.monthOverrides?.[key];
  return {
    name: override?.name ?? template.name,
    amount: Number(override?.amount ?? template.amount) || 0,
    category: override?.category ?? template.category,
  };
};

/**
 * Changes the series from the given month on. Only the fields the user
 * actually changed (compared with what that month showed) are applied, to
 * the series and to any later month that has values of its own. Earlier
 * months are pinned to what they showed, so history does not change, and
 * saving without changing anything changes nothing.
 */
export const editedFrom = (
  template: any,
  year: number,
  monthIndex: number,
  values: Values & { type: "income" | "expense" },
  resume: boolean
) => {
  const target = year * 12 + monthIndex;
  const targetKey = keyOfNumber(target);
  const shown = valuesIn(template, targetKey);
  const changes: Partial<Values> = {};
  if (values.name !== shown.name) changes.name = values.name;
  if (Math.abs(values.amount - shown.amount) >= 0.005) {
    changes.amount = values.amount;
  }
  if (values.category !== shown.category) changes.category = values.category;
  const changed = Object.keys(changes).length > 0;

  if (!changed) {
    return resume ? { ...template, endDate: null } : { ...template };
  }

  const overrides: Record<string, Values> = {};
  Object.entries(template.monthOverrides || {}).forEach(([key, value]) => {
    // Earlier months are untouched; this month and later ones that have
    // their own values take the changed fields and keep the rest.
    overrides[key] =
      key < targetKey ? (value as Values) : { ...(value as Values), ...changes };
  });
  const first = Math.max(
    monthNumber(startOf(template)),
    target - MAX_FROZEN_MONTHS
  );
  for (let month = first; month < target; month++) {
    const key = keyOfNumber(month);
    if (!overrides[key]) overrides[key] = valuesIn(template, key);
  }

  return {
    ...template,
    ...changes,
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

// How far the amount may be from the bill's and still count as paying it.
const AMOUNT_TOLERANCE = 0.25;

/**
 * The unsettled repeating item a newly logged entry belongs to, if any, so
 * that it settles the item instead of being counted on top of it: logging
 * "rent 1200" pays the Rent bill, logging "salary 3000" is the Salary that
 * was already expected.
 *
 * To avoid swallowing unrelated entries ("car wash 15" is not the Car
 * payment), a match needs the names to agree AND the amount to be within a
 * quarter of the item's. With no description at all, only an exact amount
 * matches, and only when exactly one item has that amount.
 */
export const findBillMatch = (
  templates: any[],
  monthEntries: any[],
  entry: {
    description?: string;
    amount: number;
    date: number;
    type?: "income" | "expense";
  }
): any | undefined => {
  const date = new Date(entry.date);
  const year = date.getFullYear();
  const monthIndex = date.getMonth();
  const key = monthKeyOf(year, monthIndex);
  const type = entry.type || "expense";

  const unpaid = templates
    .filter(
      (template) =>
        template.type === type &&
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
  const close = (bill: { amount: number }) =>
    distance(bill) <= bill.amount * AMOUNT_TOLERANCE + 0.005;

  const byTitle = unpaid
    .filter((bill) => sameTitle(bill.name, entry.description) && close(bill))
    .sort((a, b) => distance(a) - distance(b));
  if (byTitle.length > 0) return byTitle[0].template;

  if (words(entry.description).length > 0) return undefined;
  const byAmount = unpaid.filter((bill) => distance(bill) < 0.005);
  return byAmount.length === 1 ? byAmount[0].template : undefined;
};

// How many days before the month ends a payment can count for next month.
const EARLY_DAYS = 7;

/**
 * A bill paid a few days early: the entry does not match anything still
 * unpaid in its own month, but in the last week of the month it matches a
 * bill of the month after (rent due on the 1st, paid on the 30th). Returns
 * that bill and its due date, which the payment should be filed under, so
 * the next month shows it paid instead of expecting it again.
 */
export const findEarlyBillMatch = (
  templates: any[],
  entries: any[],
  entry: {
    description?: string;
    amount: number;
    date: number;
    type?: "income" | "expense";
  }
): { template: any; date: number } | undefined => {
  const date = new Date(entry.date);
  const lastDay = new Date(
    date.getFullYear(),
    date.getMonth() + 1,
    0
  ).getDate();
  if (date.getDate() <= lastDay - EARLY_DAYS) return undefined;
  if (words(entry.description).length === 0) return undefined;

  const next = new Date(date.getFullYear(), date.getMonth() + 1, 1, 12);
  const template = findBillMatch(
    templates,
    entriesOfMonth(entries, next.getTime()),
    { ...entry, date: next.getTime() }
  );
  if (!template) return undefined;
  const due = occurrencesForMonth(
    [template],
    [],
    next.getFullYear(),
    next.getMonth()
  )[0];
  return due ? { template, date: due.date } : undefined;
};

/**
 * The reverse of findBillMatch, for when a repeating item is created after
 * its first payment was already logged: the entry of the item's first month
 * that is this item (same kind, matching name, amount within a quarter), so
 * it can be linked instead of the month counting both.
 */
export const findEntryForBill = (
  entries: any[],
  bill: {
    name: string;
    amount: number;
    type: "income" | "expense";
    startDate: number;
  }
): any | undefined => {
  const amount = Number(bill.amount) || 0;
  const distance = (item: any) => Math.abs((Number(item.amount) || 0) - amount);
  return entriesOfMonth(entries, bill.startDate)
    .filter(
      (item) =>
        item.type === bill.type &&
        !item.recurringTransactionId &&
        !item.isAdjustment &&
        !String(item.id || "").startsWith("temp-") &&
        sameTitle(bill.name, item.description) &&
        distance(item) <= amount * AMOUNT_TOLERANCE + 0.005
    )
    .sort((a, b) => distance(a) - distance(b))[0];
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
