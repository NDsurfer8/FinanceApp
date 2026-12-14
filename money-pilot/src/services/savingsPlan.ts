// The budget's plan: the financial settings that belong to the budget, not
// to a phone. No React and no Firebase here, so every rule can be tested.
//
//   rev         a count of the changes made to the plan. The database only
//               accepts a write that raises it by exactly one, so changes
//               are put in order by the server, never by a phone's clock.
//   saving      the monthly saving, as changes "from this month on, save
//               this much", keyed by month (year * 12 + month)
//   carry       the first month whose leftover goes into savings (always:
//               there is no switch). null until fixed; "off" may still be
//               stored by older versions (see carryStartOf)
//   incomeFrom  when this budget began asking for repeating income to be
//               confirmed as received (server time); null before that
//
// The saving for a month is the one from the change made last (highest
// `seq`, which is the plan's `rev` when it was made) among those starting
// in that month or before it. So:
//   - months before a change keep the amount they had (history is kept);
//   - a change made now applies from its month on, also over a change
//     planned earlier for a later month ("from this month on").
// A change of 0 stops saving from that month on.

export interface PlanChange {
  amount: number;
  /** The plan's revision when this change was made. The later one wins. */
  seq: number;
  /** Who made it. */
  by?: string;
}

export type SavingsPlan = Record<string, PlanChange>;

export type CarrySetting = number | "off" | null;

export interface BudgetPlan {
  rev: number;
  saving: SavingsPlan;
  carry: CarrySetting;
  incomeFrom: number | null;
}

/**
 * Stands for "the server's time when this is written" in `incomeFrom`: the
 * storage puts the real time in, so no phone's clock is involved.
 */
export const SERVER_NOW = -1;

export const EMPTY_PLAN: BudgetPlan = {
  rev: 0,
  saving: {},
  carry: null,
  incomeFrom: null,
};

/** Either one amount for every month (tests, older callers) or a plan. */
export type GoalSource = number | SavingsPlan;

/** A change someone asks for. */
export type PlanEdit =
  | { kind: "saving"; month: number; amount: number }
  | { kind: "carry"; value: number | "off" };

/** Far more than anyone saves in a month; guards against typing slips. */
export const MAX_MONTHLY_SAVING = 100_000_000;

const cents = (value: number) => Math.round(value * 100) / 100;

export const monthIndexOf = (date: Date) =>
  date.getFullYear() * 12 + date.getMonth();

export const cleanAmount = (amount: number) =>
  Number.isFinite(amount)
    ? Math.min(Math.max(cents(amount), 0), MAX_MONTHLY_SAVING)
    : 0;

const validChange = (key: string, change: any): change is PlanChange =>
  /^\d{5,6}$/.test(key) &&
  !!change &&
  Number.isFinite(change.amount) &&
  change.amount >= 0 &&
  Number.isFinite(change.seq);

/** A plan read from storage, with anything unreadable left out. */
export const cleanPlan = (value: any): BudgetPlan => {
  const saving: SavingsPlan = {};
  for (const [key, change] of Object.entries(value?.saving ?? {})) {
    if (validChange(key, change)) {
      saving[key] = {
        amount: cleanAmount(change.amount),
        seq: change.seq,
        ...(typeof change.by === "string" ? { by: change.by } : {}),
      };
    }
  }
  const carry = value?.carry;
  return {
    rev: Number.isInteger(value?.rev) && value.rev > 0 ? value.rev : 0,
    saving,
    carry:
      carry === "off" ? "off" : Number.isInteger(carry) && carry > 0 ? carry : null,
    incomeFrom:
      Number.isFinite(value?.incomeFrom) &&
      (value.incomeFrom > 0 || value.incomeFrom === SERVER_NOW)
        ? value.incomeFrom
        : null,
  };
};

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
      change.seq > chosen.change.seq ||
      (change.seq === chosen.change.seq && from > chosen.from)
    ) {
      chosen = { from, change };
    }
  }
  return chosen ? cleanAmount(chosen.change.amount) : 0;
};

/** The monthly saving for the month `date` is in. */
export const goalIn = (source: GoalSource, date: Date) =>
  typeof source === "number"
    ? Math.max(cents(source), 0)
    : goalFor(source, monthIndexOf(date));

/**
 * The plan after one edit: its revision goes up by one, and a saving change
 * is numbered with that revision.
 */
export const applyEdit = (
  plan: BudgetPlan,
  edit: PlanEdit,
  by?: string
): BudgetPlan => {
  const rev = plan.rev + 1;
  if (edit.kind === "carry") return { ...plan, rev, carry: edit.value };
  return {
    ...plan,
    rev,
    saving: {
      ...plan.saving,
      [String(edit.month)]: {
        amount: cleanAmount(edit.amount),
        seq: rev,
        ...(by ? { by } : {}),
      },
    },
  };
};

export const applyEdits = (plan: BudgetPlan, edits: PlanEdit[], by?: string) =>
  edits.reduce((current, edit) => applyEdit(current, edit, by), plan);

/**
 * The first month whose leftover goes into savings. Until it is fixed in
 * the budget (see migrate): the month before `now`; or, where an older
 * version had it switched off, this month, since no earlier month was
 * kept apart (a balance given this month already counts that money, and
 * would otherwise count twice).
 */
export const carryStartOf = (plan: BudgetPlan, now: Date): number =>
  typeof plan.carry === "number"
    ? plan.carry
    : plan.carry === "off"
    ? monthIndexOf(now)
    : monthIndexOf(now) - 1;

/**
 * Moving settings kept only on this phone (older versions) into the budget.
 *
 * Only by the budget's owner, and each only where the budget has nothing
 * yet: whatever is there (set on another phone, or by a partner) is newer
 * than this phone's copy and is kept. The old saving applied to every
 * month, so it is put in from last month on (the days of last month the
 * app still shows keep the amount they were worked out with), numbered 0
 * so that any real change, made anywhere, comes after it.
 */
export const migrate = (
  plan: BudgetPlan,
  legacy: { goal: number | null; carry: number | "off" | null },
  options: { ownBudget: boolean; now: Date; by?: string }
): BudgetPlan | null => {
  if (!options.ownBudget) return null;
  let next = plan;
  if (
    Object.keys(plan.saving).length === 0 &&
    legacy.goal !== null &&
    legacy.goal > 0
  ) {
    next = {
      ...next,
      saving: {
        [String(monthIndexOf(options.now) - 1)]: {
          amount: cleanAmount(legacy.goal),
          seq: 0,
          ...(options.by ? { by: options.by } : {}),
        },
      },
    };
  }
  if (typeof plan.carry !== "number") {
    // Never fixed, or switched off by an older version (there is no switch
    // now): fixed for good where carryStartOf would put it, so old months
    // that were not kept count for nothing. A month kept on this phone is
    // used if there is one; "off" kept on it counts as off.
    const off = plan.carry === "off" || legacy.carry === "off";
    next = {
      ...next,
      carry:
        typeof legacy.carry === "number"
          ? legacy.carry
          : carryStartOf({ ...plan, carry: off ? "off" : null }, options.now),
    };
  }
  return next === plan ? null : { ...next, rev: plan.rev + 1 };
};
