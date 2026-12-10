// The monthly saving, as part of the budget. No React and no Firebase here,
// so every rule can be tested.
//
// The plan is a set of changes, each "from this month on, save this much":
//
//   { "24311": { amount: 200, updatedAt: 1797..., by: "uid" } }
//
// keyed by month (year * 12 + month). The amount for a month is the one
// from the change made most recently among those starting in that month or
// before it. So:
//   - months before a change keep the amount they had (history is kept);
//   - a change made now applies from its month on, also over a change
//     planned earlier for a later month ("from this month on");
//   - two phones changing the same month keep the later change.
// A change of 0 stops saving from that month on.

export interface PlanChange {
  amount: number;
  /** When the change was made (ms). The later one wins. */
  updatedAt: number;
  /** Who made it. */
  by?: string;
}

export type SavingsPlan = Record<string, PlanChange>;

/** Either one amount for every month (tests, older callers) or a plan. */
export type GoalSource = number | SavingsPlan;

/** Far more than anyone saves in a month; guards against typing slips. */
export const MAX_MONTHLY_SAVING = 100_000_000;

const cents = (value: number) => Math.round(value * 100) / 100;

export const monthIndexOf = (date: Date) =>
  date.getFullYear() * 12 + date.getMonth();

const validChange = (key: string, change: any): change is PlanChange =>
  /^\d{1,6}$/.test(key) &&
  !!change &&
  Number.isFinite(change.amount) &&
  change.amount >= 0 &&
  Number.isFinite(change.updatedAt);

/** The monthly saving for the month numbered `month`. */
export const goalFor = (plan: SavingsPlan | null | undefined, month: number) => {
  if (!plan) return 0;
  let chosen: { from: number; change: PlanChange } | null = null;
  for (const [key, change] of Object.entries(plan)) {
    if (!validChange(key, change)) continue;
    const from = Number(key);
    if (from > month) continue;
    if (
      !chosen ||
      change.updatedAt > chosen.change.updatedAt ||
      (change.updatedAt === chosen.change.updatedAt && from > chosen.from)
    ) {
      chosen = { from, change };
    }
  }
  return chosen ? Math.min(cents(chosen.change.amount), MAX_MONTHLY_SAVING) : 0;
};

/** The monthly saving for the month `date` is in. */
export const goalIn = (source: GoalSource, date: Date) =>
  typeof source === "number"
    ? Math.max(cents(source), 0)
    : goalFor(source, monthIndexOf(date));

/** A change to save `amount` a month from `month` on. */
export const changeFrom = (
  month: number,
  amount: number,
  updatedAt: number,
  by?: string
): { key: string; change: PlanChange } => {
  const clean = Number.isFinite(amount) ? Math.max(cents(amount), 0) : 0;
  return {
    key: String(month),
    change: {
      amount: Math.min(clean, MAX_MONTHLY_SAVING),
      updatedAt,
      ...(by ? { by } : {}),
    },
  };
};

/** The plan with one change added (or replacing an older one that month). */
export const withChange = (
  plan: SavingsPlan,
  key: string,
  change: PlanChange
): SavingsPlan => {
  const current = plan[key];
  if (current && current.updatedAt > change.updatedAt) return plan;
  return { ...plan, [key]: change };
};

/**
 * Puts changes made on this phone but not yet confirmed (`pending`) together
 * with what the database holds (`remote`). For each month the later change
 * wins, so a change made since on another phone is never overwritten.
 * `toSend` is what is still to be written.
 */
export const mergePlans = (remote: SavingsPlan, pending: SavingsPlan) => {
  let merged: SavingsPlan = {};
  for (const [key, change] of Object.entries(remote)) {
    if (validChange(key, change)) merged[key] = change;
  }
  const toSend: SavingsPlan = {};
  for (const [key, change] of Object.entries(pending)) {
    if (!validChange(key, change)) continue;
    const there = merged[key];
    if (!there || change.updatedAt > there.updatedAt) {
      merged = { ...merged, [key]: change };
      toSend[key] = change;
    }
  }
  return { merged, toSend };
};

/**
 * Moving a saving kept only on this phone (older versions) into the budget.
 *
 * Only for the person's own budget, and only when the budget holds no plan
 * at all and this phone has no change of its own waiting to be sent: a plan
 * already there (set on another phone, or by a partner) is newer than this
 * phone's copy and is kept. It is dated as the oldest change there can be,
 * so any real change, made anywhere, wins over it. The old amount applied
 * to every month, so it is put in from last month on: the days of last
 * month the app still shows keep the amount they were worked out with.
 */
export const MIGRATED_AT = 1;

export const migrationOf = (options: {
  /** The plan as known: the database's, with this phone's unsent changes. */
  remote: SavingsPlan;
  legacyAmount: number | null;
  ownBudget: boolean;
  now: Date;
  by?: string;
}) => {
  const { remote, legacyAmount, ownBudget, now, by } = options;
  if (!ownBudget) return null;
  if (Object.keys(remote).length > 0) return null;
  if (legacyAmount === null || !(legacyAmount > 0)) return null;
  return changeFrom(monthIndexOf(now) - 1, legacyAmount, MIGRATED_AT, by);
};
