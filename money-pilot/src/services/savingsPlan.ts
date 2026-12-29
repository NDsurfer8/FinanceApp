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
//   rolloverFrom when this budget began splitting a finished month's result
//               into kept saving and rollover (README D3, §10), server time,
//               set once like incomeFrom. Months before its month keep the
//               legacy rule. Absent until set.
//   currency    the budget's currency (ISO 4217 code), so partners always
//               see and round in the same unit (README §2.1, D11). Absent
//               until set; the phone's currency is used until then.
//   rulesVersion the version of the money rules the budget's data is read
//               with (README D20, §11): absent = 1, the released app. Set
//               to 2 by the last migration step (services/migrations), and
//               never lowered.
//   expectedIncomeOn  P-5 (round 3, README §8.5): the day the next income
//               is expected, for a budget with no repeating pay. A date only
//               (the local day's start, ms), never an amount: it only
//               lengthens the planning period and is never counted as
//               received. Absent when not set.
//   legacy      the legacy months' netted figure when the migration ran
//               (README §10.3, §11): a check figure only, no number reads
//               it. Written once by migration step M2.
//
// The saving for a month is the one from the change made last (highest
// `seq`, which is the plan's `rev` when it was made) among those starting
// in that month or before it. So:
//   - months before a change keep the amount they had (history is kept);
//   - a change made now applies from its month on, also over a change
//     planned earlier for a later month ("from this month on").
// A change of 0 stops saving from that month on.

import { roundMoney } from "../utils/money";
import { budgetCurrency, cleanCurrency } from "../utils/budgetCurrency";

export { budgetCurrency };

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
  /** See the top of this file. Left out (or null) until it is set. */
  rolloverFrom?: number | null;
  /** The budget's currency (see the top of this file). Left out until set. */
  currency?: string;
  /** See the top of this file. Left out until the migration sets it (= 1). */
  rulesVersion?: number;
  /** See the top of this file. Left out until migration step M2 writes it. */
  legacy?: LegacyFigure;
  /** P-5: see the top of this file. Left out (or null) when not set. */
  expectedIncomeOn?: number | null;
}

/**
 * The legacy months' figure (README §10.3, §11), in major units like every
 * stored amount: V (`net`) and the jar moves made in those months
 * (`moved`); `carryStart` and `through` are the first and last legacy
 * month (year * 12 + month), `carryStart` null when there is none; `at`
 * is when it was worked out (server time; SERVER_NOW until stored).
 */
export interface LegacyFigure {
  net: number;
  moved: number;
  carryStart: number | null;
  through: number;
  at: number;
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

export const monthIndexOf = (date: Date) =>
  date.getFullYear() * 12 + date.getMonth();

const inRange = (amount: number) =>
  Math.min(Math.max(amount, 0), MAX_MONTHLY_SAVING);

/**
 * A saving amount rounded to the budget currency's smallest unit, half away
 * from zero (roundMoney): 10.125 KWD stays 10.125, ¥100.5 becomes ¥101
 * (README §2.1).
 */
export const cleanAmount = (amount: number) =>
  Number.isFinite(amount) ? inRange(roundMoney(amount)) : 0;

/**
 * An amount read from storage, kept to the finest unit any currency has
 * (3 decimals), so a plan read before the currency is known loses nothing.
 * It is rounded to the currency's own unit when it is used (goalFor).
 */
const storedAmount = (amount: number) =>
  Number.isFinite(amount)
    ? inRange(Math.round(Number((amount * 1000).toFixed(6))) / 1000)
    : 0;

const validChange = (key: string, change: any): change is PlanChange =>
  /^\d{5,6}$/.test(key) &&
  !!change &&
  Number.isFinite(change.amount) &&
  change.amount >= 0 &&
  Number.isFinite(change.seq);

const isMonth = (value: any) => Number.isInteger(value) && value > 0 && value < 1_000_000;

/** The legacy figure read from storage (see LegacyFigure), or null when absent or unreadable. */
export const cleanLegacy = (value: any): LegacyFigure | null =>
  value &&
  typeof value === "object" &&
  Number.isFinite(value.net) &&
  Number.isFinite(value.moved) &&
  (value.carryStart === null || value.carryStart === undefined || isMonth(value.carryStart)) &&
  isMonth(value.through) &&
  Number.isFinite(value.at) &&
  (value.at > 0 || value.at === SERVER_NOW)
    ? {
        net: value.net,
        moved: value.moved,
        carryStart: isMonth(value.carryStart) ? value.carryStart : null,
        through: value.through,
        at: value.at,
      }
    : null;

/** A plan read from storage, with anything unreadable left out. */
export const cleanPlan = (value: any): BudgetPlan => {
  const saving: SavingsPlan = {};
  for (const [key, change] of Object.entries(value?.saving ?? {})) {
    if (validChange(key, change)) {
      saving[key] = {
        amount: storedAmount(change.amount),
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
    // Only when set, so a plan without it reads exactly as before.
    ...(Number.isFinite(value?.rolloverFrom) &&
    (value.rolloverFrom > 0 || value.rolloverFrom === SERVER_NOW)
      ? { rolloverFrom: value.rolloverFrom }
      : {}),
    ...(cleanCurrency(value?.currency) ? { currency: cleanCurrency(value?.currency)! } : {}),
    // Only when set (README §11: absent = version 1, legacy not worked out).
    ...(Number.isInteger(value?.rulesVersion) && value.rulesVersion >= 1
      ? { rulesVersion: value.rulesVersion }
      : {}),
    ...(cleanLegacy(value?.legacy) ? { legacy: cleanLegacy(value?.legacy)! } : {}),
    // P-5: only when set, so a plan without it reads exactly as before.
    ...(Number.isFinite(value?.expectedIncomeOn) && value.expectedIncomeOn > 0
      ? { expectedIncomeOn: value.expectedIncomeOn }
      : {}),
  };
};

/**
 * From when a finished month's result is split into kept saving and
 * rollover (README D3, §10 migration), as the figures use it:
 *   - a moment (ms): months before its month follow the legacy rule (a
 *     positive result is savings, a negative one is Behind), and its own
 *     month counts the legacy savings as cash until the first payday
 *     received after it (LB);
 *   - Infinity: an existing budget whose moment is not known yet (not read,
 *     or waiting for the server): every month follows the legacy rule, as
 *     the app counted before, so nothing changes until it is known;
 *   - null: no legacy at all, D3 from the start (tests, and the pure
 *     functions when nothing is set).
 */
let rolloverMoment: number | null = null;

export const setRolloverFrom = (value: number | null | undefined) => {
  rolloverMoment =
    value === Infinity || (typeof value === "number" && Number.isFinite(value) && value > 0)
      ? value
      : null;
};

export const rolloverFrom = () => rolloverMoment;

/** The setting for a budget's plan (see setRolloverFrom): its moment, or Infinity until the server has set it. */
export const rolloverFromOf = (plan: BudgetPlan): number =>
  typeof plan.rolloverFrom === "number" && plan.rolloverFrom > 0 ? plan.rolloverFrom : Infinity;

/**
 * P-5 (round 3, README §8.5): the day the next income is expected, for a
 * budget with no repeating pay, as the figures use it (see
 * monthSummary.cashWithoutPay): a local day's start in ms, or null when not
 * set. Set wherever the plan is read, as rolloverFrom is (DataContext,
 * savingsPlanSync), so widgets and reminders plan over the same period.
 * Only ever lengthens the planning period; never an amount, never received.
 */
let expectedOn: number | null = null;

export const setExpectedIncomeOn = (value: number | null | undefined) => {
  expectedOn = typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
};

export const expectedIncomeOn = () => expectedOn;

/** The plan's expected income day (see setExpectedIncomeOn), or null. */
export const expectedIncomeOnOf = (plan: BudgetPlan): number | null =>
  typeof plan.expectedIncomeOn === "number" && Number.isFinite(plan.expectedIncomeOn) && plan.expectedIncomeOn > 0
    ? plan.expectedIncomeOn
    : null;

/**
 * The first month (year * 12 + month) that follows the D3 rule: null when
 * every month does, Infinity when none does yet.
 */
export const firstRolloverMonth = (): number | null =>
  rolloverMoment === null
    ? null
    : rolloverMoment === Infinity
    ? Infinity
    : monthIndexOf(new Date(rolloverMoment));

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
    ? Math.max(roundMoney(source), 0)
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
