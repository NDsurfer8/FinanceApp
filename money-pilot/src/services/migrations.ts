// The versioned migration of a budget's stored data (README D20, §10, §11).
// No React and no Firebase here, so every step can be tested; the storage
// side is in migrationsSync.ts.
//
// The rules version is a budget-level number (`rulesVersion` in the plan):
// absent = 1, the released app's rules; 2 = README v3. The steps run in
// order each time a version-2 app opens a budget whose version is below 2,
// and a step marked `always` also runs on a budget already at version 2
// (M3: a balance saved by a partner's version-1 phone has no anchor).
//
// Every step only ADDS what is absent: it reads the stored data, works out
// what is missing, and writes nothing when nothing is. So a second run
// writes nothing, an interrupted run is finished by the next one, and two
// phones running at once write the same thing once (the storage writes
// each field only if it is still absent). No amount, date, answer or
// category of an existing entry is ever changed (§10.1).
//
// Other stages add their steps with registerMigrationStep: a step has an id,
// a place in the order, and a function that returns what it would add.
import type { BudgetPlan, LegacyFigure } from "./savingsPlan";
import { SERVER_NOW, carryStartOf, goalFor, monthIndexOf, rolloverFrom, setRolloverFrom } from "./savingsPlan";
import { withUpdateMoment } from "./releasedAppEntries";
import { arrivedAt, isCorrection, isFromSavings, isSavingsMove, toCents } from "./monthSummary";
import { carryOf } from "./savings";
import { balanceInsideAt, isAutomatic, isDueToday, overdueOf, planCorrection } from "./correction";
import { dayKeyOf, isOccurrence, tickIdOf } from "./recurring";
import { bankChangeOf, moneyDayOf } from "./balanceMoment";
import { onTheirDays } from "../utils/dateUtils";

/**
 * The rules version this app reads budgets with (README §11). 3 (2026-12-21,
 * Part D2): step M5 takes the released app's "on top" mark off money in
 * that the user's legacy-balance decision reads as already inside (§10.2
 * M3 (a)); budgets migrated at version 2 get it once.
 */
export const RULES_VERSION = 3;

/** The budget's rules version: 1 when absent (the released app). */
export const rulesVersionOf = (plan: Pick<BudgetPlan, "rulesVersion"> | null | undefined) =>
  Number.isInteger(plan?.rulesVersion) && (plan!.rulesVersion as number) >= 1 ? (plan!.rulesVersion as number) : 1;

/** What the steps read: the budget as stored. */
export interface BudgetData {
  plan: BudgetPlan;
  transactions: any[];
  recurringTransactions: any[];
}

/** Fields added to one stored entry, each only where it is absent (`balanceSteps` only where it is still as read). */
export interface EntryWrite {
  id: string;
  fields: Record<string, unknown>;
  /** For a field that is extended rather than added (`balanceSteps`): its value as read. */
  expect?: Record<string, unknown>;
}

/** What one step adds. */
export interface StepWrite {
  plan?: Partial<BudgetPlan>;
  entries?: EntryWrite[];
}

export interface MigrationContext {
  /** The time the steps run at (ms): the server's when known, else this phone's. */
  now: number;
  /**
   * The value written for "the server's time" (rolloverFrom, legacy.at):
   * SERVER_NOW in the app, so the storage puts the server's time in; a
   * real time in tests.
   */
  stamp: number;
}

/**
 * A step: null when it has nothing to add (done), "wait" when it cannot run
 * yet (an earlier step's write has not come back from the server), or what
 * it adds.
 */
export type StepResult = StepWrite | "wait" | null;

export interface MigrationStep {
  id: string;
  /** Its place in the order (M1 = 10, M2 = 20, M3 = 30, M4 = 90). */
  order: number;
  /** Also runs on a budget already at RULES_VERSION. */
  always?: boolean;
  run(data: BudgetData, ctx: MigrationContext): StepResult;
}

const registry = new Map<string, MigrationStep>();

/** Adds a step (or replaces the one with the same id). */
export const registerMigrationStep = (step: MigrationStep) => {
  registry.set(step.id, step);
};

/** The steps, in order. */
export const migrationSteps = (): MigrationStep[] =>
  [...registry.values()].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

const isAbsent = (value: unknown) => value === undefined || value === null;

/**
 * The plan with `fields` added where absent, its revision raised by one as
 * every plan write does (savingsPlanStore), or null when every field is
 * already there.
 */
export const withPlanFields = (plan: BudgetPlan, fields: Partial<BudgetPlan>): BudgetPlan | null => {
  const added: Partial<BudgetPlan> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (key === "rulesVersion") {
      // Never lowered (README D20 point 1).
      if (typeof value === "number" && value > rulesVersionOf(plan)) (added as any)[key] = value;
    } else if (isAbsent((plan as any)[key]) && !isAbsent(value)) (added as any)[key] = value;
  }
  return Object.keys(added).length ? { ...plan, ...added, rev: plan.rev + 1 } : null;
};

/** The entry with `write` applied where allowed, or the same object when nothing changes. */
export const withEntryFields = (entry: any, write: EntryWrite) => {
  const added: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(write.fields)) {
    if (write.expect && key in write.expect) {
      if (entry[key] === write.expect[key] && entry[key] !== value) added[key] = value;
    } else if (key === "sameDayIn" || key === "sameDayBy") {
      // Maps: only the keys still absent.
      const current = entry[key] && typeof entry[key] === "object" ? entry[key] : {};
      const missing = Object.entries(value as Record<string, unknown>).filter(([k]) => !(k in current));
      if (missing.length) added[key] = { ...current, ...Object.fromEntries(missing) };
    } else if (isAbsent(entry[key])) added[key] = value;
  }
  return Object.keys(added).length ? { ...entry, ...added } : entry;
};

/** The data with one step's write applied (pure). */
export const applyStepWrite = (data: BudgetData, write: StepWrite): BudgetData => {
  const plan = write.plan ? withPlanFields(data.plan, write.plan) ?? data.plan : data.plan;
  if (!write.entries?.length) return plan === data.plan ? data : { ...data, plan };
  // Several writes may be for one entry (its anchor, then its steps): in order.
  const byId = new Map<string, EntryWrite[]>();
  for (const w of write.entries) byId.set(String(w.id), [...(byId.get(String(w.id)) ?? []), w]);
  let changed = false;
  const transactions = data.transactions.map((tx) => {
    const ws = byId.get(String(tx?.id));
    if (!ws) return tx;
    const next = ws.reduce((entry, w) => withEntryFields(entry, w), tx);
    if (next !== tx) changed = true;
    return next;
  });
  return { ...data, plan, transactions: changed ? transactions : data.transactions };
};

/** True when the write adds nothing to the data. */
const isEmpty = (data: BudgetData, write: StepWrite) => applyStepWrite(data, write) === data;

/**
 * Runs the steps on the data, in order, each seeing what the ones before it
 * added. Returns the data afterwards and what each step wrote. A budget at
 * RULES_VERSION runs only the `always` steps. Stops at a step that waits.
 */
export const runMigrations = (data: BudgetData, ctx: MigrationContext) => {
  const writes: { step: string; write: StepWrite }[] = [];
  let current = data;
  const atVersion = rulesVersionOf(data.plan) >= RULES_VERSION;
  for (const step of migrationSteps()) {
    if (atVersion && !step.always) continue;
    const result = step.run(current, ctx);
    if (result === "wait") break;
    if (!result || isEmpty(current, result)) continue;
    current = applyStepWrite(current, result);
    writes.push({ step: step.id, write: result });
  }
  return { data: current, writes };
};

/** Whether every step before `order` has nothing left to add (M4's condition). */
const earlierDone = (data: BudgetData, ctx: MigrationContext, order: number) =>
  migrationSteps()
    .filter((step) => step.order < order)
    .every((step) => {
      const result = step.run(data, ctx);
      return result !== "wait" && (result === null || isEmpty(data, result));
    });

// ---------------------------------------------------------------------------
// The steps of README §10.2.

/** The moment of rolloverFrom when it is a real time (not absent, not waiting for the server). */
const rolloverMomentOf = (plan: BudgetPlan) =>
  typeof plan.rolloverFrom === "number" && plan.rolloverFrom > 0 ? plan.rolloverFrom : null;

/** M1: rolloverFrom, the moment version 2 first opened the budget. Already set by savingsPlanStore on load; kept here so the order is whole. */
export const M1: MigrationStep = {
  id: "M1",
  order: 10,
  run: (data, ctx) => (isAbsent(data.plan.rolloverFrom) ? { plan: { rolloverFrom: ctx.stamp } } : null),
};

/** Runs `work` with the figures' rolloverFrom set to `moment`, as the app sets it from the plan, and puts it back. */
const withRollover = <T,>(moment: number, work: () => T): T => {
  const before = rolloverFrom();
  setRolloverFrom(moment);
  try {
    return work();
  } finally {
    setRolloverFrom(before);
  }
};

const monthStartOf = (value: number) => new Date(Math.floor(value / 12), value % 12, 1).getTime();

/**
 * README §10.3: the legacy months' netted figure V (Σ v1(m), the released
 * app's rule, worked out by savings.carryOf exactly as the figures count
 * them) and Moved_legacy (jar moves dated in those months), in major units.
 * The legacy months run from the carry start (or, if later, the month of
 * the budget's first entry: no earlier month can hold anything, so V is the
 * same) to the month before rolloverFrom's month.
 */
export const legacyFigureOf = (data: BudgetData, from: number, at: number): Omit<LegacyFigure, "at"> => {
  const through = monthIndexOf(new Date(from)) - 1;
  const none = { net: 0, moved: 0, carryStart: null, through };
  if (data.plan.carry === "off") return none;
  const entries = onTheirDays(data.transactions);
  const first = entries.reduce((min, tx) => {
    const date = Number(tx?.date);
    return Number.isFinite(date) && date > 0 ? Math.min(min, monthIndexOf(new Date(date))) : min;
  }, Infinity);
  const carryStart = Math.max(carryStartOf(data.plan, new Date(at)), Number.isFinite(first) ? first : -Infinity);
  if (carryStart > through) return none;
  const carry = withRollover(from, () =>
    carryOf(entries, data.recurringTransactions, data.plan.saving, carryStart, through + 1, new Date(Math.max(at, from)))
  );
  const net = carry.legacyNet;
  // Moves into savings less take-outs dated in the legacy months; a "Set
  // savings to an amount" (D18) is no move (it is kept out of V too).
  const fromMs = monthStartOf(carryStart);
  const toMs = monthStartOf(through + 1);
  const moved = toCents(
    entries
      .filter((tx) => tx?.savingsSet !== true && Number(tx?.date) >= fromMs && Number(tx?.date) < toMs)
      .reduce((sum, tx) => sum + (isSavingsMove(tx) ? Number(tx.amount) || 0 : isFromSavings(tx) ? -(Number(tx.amount) || 0) : 0), 0)
  );
  return { net, moved, carryStart, through };
};

/** M2: the legacy check figure (README §10.2, §10.3). A check only: no number reads it. */
export const M2: MigrationStep = {
  id: "M2",
  order: 20,
  run: (data, ctx) => {
    if (!isAbsent(data.plan.legacy)) return null;
    const from = rolloverMomentOf(data.plan);
    if (from === null) return "wait";
    return { plan: { legacy: { ...legacyFigureOf(data, from, ctx.now), at: ctx.stamp } } };
  },
};

/** The steps of a balance entry (`balanceSteps`, "at:change[:anchor];…"), as stored. */
const stepPartsOf = (tx: any) =>
  String(tx?.balanceSteps || "")
    .split(";")
    .filter((part) => part.length > 0)
    .map((part) => part.split(":"));

const hasAnchor = (tx: any) => Number.isFinite(tx?.balanceAnchor) && tx.balanceAnchor !== null;

/** Entries whose money moves at an exact moment rather than over their day: jar moves (README §2.2-2.3). */
const exactMoment = (tx: any) => isSavingsMove(tx) || isFromSavings(tx);

/** An entry's money moment (README §2.2): the start of its day, or its moment for a jar move. */
const moneyMomentOf = (tx: any) => (exactMoment(tx) ? Number(tx?.date) || 0 : moneyDayOf(tx));

/**
 * The day an entry's own date names, when that date is the user's (README
 * §8.5 P-2: the actual transaction date whenever known): "Paid on" /
 * "Received on" (`actualDay`), or the date of a typed entry. A tick
 * (`scheduledFor`) carries no actual day of its own: the released app
 * dated it the day it was confirmed, or its due day in another month
 * (useBillPayment at 86b2dd4), so null.
 */
const ownDayOf = (tx: any): number | null => {
  if (typeof tx?.actualDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(tx.actualDay)) {
    const [y, m, d] = tx.actualDay.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
  }
  if (Number(tx?.scheduledFor) > 0) return null;
  const date = Number(tx?.date);
  return date > 0 ? startOfDay(date) : null;
};

/**
 * §10.2 M3 (a) under the user's decision of 2026-12-21 for balances the
 * released app saved ("Preserve the original reconciled bank balance and
 * all verified historical financial facts. Apply the updated financial
 * rules to derived calculations ... Do not preserve incorrect legacy
 * calculations simply for backward compatibility"): an unanswered entry made
 * after such a balance, for a moment up to it, is recorded as counted on
 * top of it only where that is the updated rules' reading too:
 * - money out (and anything with no bank effect), whose cautious D7 reading
 *   is "not in the balance yet": the released app's reading, kept;
 * - money in whose own date (P-2) is a later day than the balance's: its
 *   money moved after the balance, a verified fact.
 * Money in otherwise (a tick, or a typed date on or before the balance's
 * day) is left unanswered: D7's cautious reading holds it already inside
 * the balance, where the released app assumed, without evidence, that it
 * came on top. (Legacy balance cases #1620 and #1685,
 * docs/money-rules/legacy-balance-cases.md.)
 */
const countedOnTopAtUpdate = (tx: any, at: number) => {
  if (!(bankChangeOf(tx) > 0)) return true;
  const own = ownDayOf(tx);
  return own !== null && own > startOfDay(at);
};

const startOfDay = (time: number) => {
  const day = new Date(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
};

/**
 * B just after a balance given at `at`, as the app shows it from the entries
 * that existed then (each as it is now) and the templates set up by then:
 * B⁻(K) + K's stored difference, with the released app's readings (README
 * §10.2 M3 (c)). Entries made later are not in it: they are counted after
 * the balance, as the released app counted them on top of it.
 */
export const balanceJustAfter = (data: BudgetData, at: number, madeBy: number) => {
  const existed = (tx: any) => arrivedAt(tx) <= madeBy;
  const transactions = data.transactions.filter(existed);
  const recurringTransactions = data.recurringTransactions.filter(
    (template) => !(Number(template?.createdAt) > madeBy)
  );
  const now = new Date(at);
  const month = monthIndexOf(now);
  const carried = carryOf(transactions, recurringTransactions, data.plan.saving, carryStartOf(data.plan, now), month, now);
  return toCents(
    planCorrection({ transactions, recurringTransactions, goal: goalFor(data.plan.saving, month), now, carried }).appBalance
  );
};

/**
 * The data as it was before M3 recorded anything (README §10.6: "an
 * interrupted run is finished by the next one"): what an earlier, cut-off
 * run of M3 wrote is read away, so every anchor is worked out from the same
 * data as in one whole run. M3 writes only on balances saved before
 * `from` (its anchor, the steps' anchors, the D19 answers it recorded with
 * `sameDayBy`) and on entries it marked `inBalanceBy: "v1"`. Nothing else
 * is touched (six-checks SC-6).
 */
const beforeM3 = (data: BudgetData, from: number): BudgetData => {
  let changed = false;
  const transactions = data.transactions.map((tx) => {
    if (isCorrection(tx)) {
      const at = Number(tx.createdAt) || Number(tx.date) || arrivedAt(tx);
      if (at >= from || !(hasAnchor(tx) || tx.sameDayBy || stepPartsOf(tx).some((part) => part.length >= 3))) return tx;
      changed = true;
      const { balanceAnchor: _a, sameDayBy, ...rest } = tx;
      const byV1 = sameDayBy && typeof sameDayBy === "object" ? Object.keys(sameDayBy) : [];
      const answers = rest.sameDayIn && typeof rest.sameDayIn === "object" ? Object.fromEntries(Object.entries(rest.sameDayIn).filter(([key]) => !byV1.includes(key))) : rest.sameDayIn;
      const out: any = { ...rest };
      if (answers && typeof answers === "object" && Object.keys(answers).length === 0) delete out.sameDayIn;
      else if (answers !== undefined) out.sameDayIn = answers;
      if (out.balanceSteps) out.balanceSteps = stepPartsOf(out).map((part) => part.slice(0, 2).join(":")).join(";");
      return out;
    }
    if (tx?.inBalanceBy === "v1") {
      changed = true;
      const { inBalance: _i, inBalanceBy: _b, ...rest } = tx;
      return rest;
    }
    return tx;
  });
  return changed ? { ...data, transactions } : data;
};

/**
 * M3: balance anchors (README §10.2, §11; D22 point 5). For each balance
 * entry without `balanceAnchor`, oldest first:
 * - saved at or after rolloverFrom (a version-1 phone after the update):
 *   the anchor is its typed figure, `adjustmentTo`;
 * - saved before rolloverFrom: (a) entries made after it for a moment up to
 *   it, unanswered, are recorded as the released app counted them, on top
 *   of it (`inBalance: false`, `inBalanceBy: "v1"`), each for the first
 *   balance after its money moment; (b) the items due on its day that
 *   nothing before it settled are recorded as the released app read them
 *   (`sameDayIn`: automatic ones and entries made ahead for that day in,
 *   anything else not; `sameDayBy: "v1"`); (c) the anchor is B just after
 *   it (balanceJustAfter), so B does not change at the update.
 * Earlier steps in `balanceSteps` get the same anchor as a third part.
 */
export const M3: MigrationStep = {
  id: "M3",
  order: 30,
  always: true,
  // Round 3 D3c: the released app's entries (releasedAppEntries) are known
  // by the budget's update moment. The app always sets it from the plan
  // (savingsPlan.rolloverFrom); where nothing has (the steps run on their
  // own), the plan's is used for that alone. The figures' rule moment is
  // left as it is (MR-84: before the stamp, the legacy rule).
  run: (data, ctx) => {
    const from = rolloverMomentOf(data.plan);
    return from !== null && rolloverFrom() === null ? withUpdateMoment(from, () => runM3(data, ctx)) : runM3(data, ctx);
  },
};

const runM3: MigrationStep["run"] = (data) => {
    const balances = data.transactions
      .filter(isCorrection)
      .sort((a, b) => arrivedAt(a) - arrivedAt(b) || String(a.id).localeCompare(String(b.id)));
    const needs = (tx: any) => !hasAnchor(tx) || stepPartsOf(tx).some((part) => part.length < 3);
    if (!balances.some(needs)) return null;
    const from = rolloverMomentOf(data.plan);
    if (from === null) return "wait";
    const writes: EntryWrite[] = [];
    // Every reading from the data as before M3 (beforeM3): a run cut off
    // part-way records, when finished, what one whole run records.
    const read = beforeM3(data, from);
    // An entry is recorded for the first balance after its money moment only.
    const assigned = new Set<string>();
    const anchorAt = new Map<number, number>();
    const others = data.transactions.filter((tx) => !isCorrection(tx) && !isOccurrence(tx));
    for (const balance of balances) {
      const made = arrivedAt(balance);
      const at = Number(balance.createdAt) || Number(balance.date) || made;
      let anchor = hasAnchor(balance) ? Number(balance.balanceAnchor) : null;
      if (anchor === null) {
        const fields: Record<string, unknown> = {};
        if (at >= from) {
          anchor = Number.isFinite(Number(balance.adjustmentTo)) && balance.adjustmentTo !== null
            ? toCents(Number(balance.adjustmentTo))
            : balanceJustAfter(read, at, made);
        } else {
          // (a)
          for (const tx of others) {
            const id = String(tx.id);
            if (assigned.has(id) || moneyMomentOf(tx) > at) continue;
            assigned.add(id);
            if (arrivedAt(tx) > made && typeof tx.inBalance !== "boolean" && countedOnTopAtUpdate(tx, at)) {
              writes.push({ id, fields: { inBalance: false, inBalanceBy: "v1" } });
            }
          }
          // (b)
          const existed = read.transactions.filter((tx) => arrivedAt(tx) <= made && String(tx?.id) !== String(balance.id));
          const templates = data.recurringTransactions.filter((template) => !(Number(template?.createdAt) > made));
          const asked = balance.sameDayIn && typeof balance.sameDayIn === "object" ? balance.sameDayIn : {};
          const sameDayIn: Record<string, boolean> = {};
          for (const item of overdueOf(existed, templates, new Date(at)).filter((item: any) => isDueToday(item, new Date(at)))) {
            const key = tickIdOf(String(item.recurringTransactionId), item.occurrenceKey || dayKeyOf(Number(item.date)));
            if (!(key in asked)) sameDayIn[key] = isAutomatic(item);
          }
          for (const tx of existed) {
            if (isCorrection(tx) || tx.recurringTransactionId || exactMoment(tx)) continue;
            // Entered ahead: dated the balance's day, made on an earlier one.
            if (moneyDayOf(tx) !== startOfDay(at) || startOfDay(arrivedAt(tx)) >= startOfDay(at)) continue;
            const key = `entry-${tx.id}`;
            // MR-88 (the user's decision of 2026-12-21): spending entered
            // ahead for the balance's day is not inside it (it lowers B: the
            // cautious money-out reading); money in entered ahead stays inside
            // (the legacy-balance decision: unanswered money in is inside).
            if (!(key in asked)) sameDayIn[key] = bankChangeOf(tx) > 0;
          }
          if (Object.keys(sameDayIn).length) {
            fields.sameDayIn = sameDayIn;
            fields.sameDayBy = Object.fromEntries(Object.keys(sameDayIn).map((key) => [key, "v1"]));
          }
          // (c) MR-85 (#1974; the user's legacy-balance decision of
          // 2026-12-21: "preserve the original reconciled bank balance"):
          // the anchor is the bank figure the person typed (`adjustmentTo`,
          // saved by the released app with `adjustmentBasis: "balance"`),
          // not B worked out again from the entries as they are now: an
          // entry that existed at the balance and changed after it (income
          // entered ahead confirmed later, an edit, a delete) must not move
          // the reconciled figure (D22). Older corrections without a typed
          // figure keep B just after them.
          anchor = balanceJustAfter(read, at, made);
        }
        fields.balanceAnchor = anchor;
        writes.push({ id: String(balance.id), fields });
      } else {
        // Its entries were recorded when it was anchored.
        for (const tx of others) if (moneyMomentOf(tx) <= at) assigned.add(String(tx.id));
      }
      anchorAt.set(at, anchor);
      // Earlier steps: the anchor of the balance given at that moment, or B
      // just after it.
      const parts = stepPartsOf(balance);
      if (parts.some((part) => part.length < 3)) {
        const steps = parts
          .map((part) => {
            if (part.length >= 3) return part.join(":");
            const stepAt = Number(part[0]);
            const known = anchorAt.get(stepAt);
            const value = known ?? balanceJustAfter(read, stepAt, stepAt);
            return `${part[0]}:${part[1]}:${value}`;
          })
          .join(";");
        writes.push({ id: String(balance.id), fields: { balanceSteps: steps }, expect: { balanceSteps: balance.balanceSteps } });
      }
    }
    return writes.length ? { entries: writes } : null;
};

/**
 * M3i: what was inside each anchored balance (`balanceInside`, README D22,
 * §11), so its correction is worked out when read and B at its moment is
 * its anchor whatever earlier entries are later added, edited or deleted
 * (D22 point 5: older difference-only corrections follow D22 from the
 * update on). For a balance without it, oldest first: the bank effect of
 * the month's entries and occurrences inside it, from the entries that
 * existed when it was given, moved so that the bank just after it is its
 * anchor (correction.balanceInsideAt). A balance saved by this version
 * carries it already. Writes only where it is absent.
 */
export const M3i: MigrationStep = {
  id: "M3i",
  order: 35,
  always: true,
  run: (data) => {
    const needs = (tx: any) => hasAnchor(tx) && !(typeof tx?.balanceInside === "number" && Number.isFinite(tx.balanceInside));
    const balances = data.transactions
      .filter((tx) => isCorrection(tx) && needs(tx))
      .sort((a, b) => arrivedAt(a) - arrivedAt(b) || String(a.id).localeCompare(String(b.id)));
    if (!balances.length) return null;
    const writes: EntryWrite[] = [];
    let current = data;
    for (const balance of balances) {
      const made = arrivedAt(balance);
      const at = Number(balance.createdAt) || Number(balance.date) || made;
      const existed = current.transactions.filter((tx) => arrivedAt(tx) <= made);
      const templates = current.recurringTransactions.filter((template) => !(Number(template?.createdAt) > made));
      const own = existed.find((tx) => String(tx.id) === String(balance.id)) ?? balance;
      const value = balanceInsideAt(existed, templates, own, balanceJustAfter(current, at, made));
      const write = { id: String(balance.id), fields: { balanceInside: value } };
      writes.push(write);
      current = applyStepWrite(current, { entries: [write] });
    }
    return { entries: writes };
  },
};

/**
 * The entries M3 (a) recorded as counted on top of a balance the released
 * app saved (`inBalance: false`, `inBalanceBy: "v1"`) that the user's
 * legacy-balance decision of 2026-12-21 reads otherwise (countedOnTopAtUpdate:
 * money in, a tick or dated on or before that balance's day), each for the
 * first such balance after its money moment, as M3 (a) assigned it.
 */
const v1MarksToClear = (data: BudgetData): any[] => {
  const marked = data.transactions.filter((tx) => tx?.inBalanceBy === "v1" && tx?.inBalance === false && bankChangeOf(tx) > 0);
  if (!marked.length) return [];
  const from = rolloverMomentOf(data.plan);
  if (from === null) return [];
  const balances = data.transactions
    .filter(isCorrection)
    .sort((a, b) => arrivedAt(a) - arrivedAt(b) || String(a.id).localeCompare(String(b.id)));
  const out: any[] = [];
  const assigned = new Set<string>();
  for (const balance of balances) {
    const at = Number(balance.createdAt) || Number(balance.date) || arrivedAt(balance);
    if (at >= from) continue;
    for (const tx of marked) {
      const id = String(tx.id);
      if (assigned.has(id) || moneyMomentOf(tx) > at) continue;
      assigned.add(id);
      if (!countedOnTopAtUpdate(tx, at)) out.push(tx);
    }
  }
  return out;
};

/**
 * M5 (rules version 3, Part D2): on a budget migrated at version 2, the
 * marks M3 (a) wrote on money in before the user's legacy-balance decision
 * are taken off (`inBalance` and `inBalanceBy` cleared, only where they still
 * read `false` / `"v1"`), so the entry is unanswered and D7's cautious
 * reading holds it inside the balance. A user's own answer carries no "v1"
 * mark and is never touched; money out keeps its mark (the same reading
 * under the updated rules). A second run finds nothing.
 */
export const M5: MigrationStep = {
  id: "M5",
  order: 40,
  run: (data) => {
    const clear = v1MarksToClear(data);
    if (!clear.length) return null;
    return {
      entries: clear.map((tx) => ({
        id: String(tx.id),
        fields: { inBalance: null, inBalanceBy: null },
        expect: { inBalance: false, inBalanceBy: "v1" },
      })),
    };
  },
};

/** A balance entry M3 or M3i still has something to add to. */
const balanceNeedsSteps = (tx: any) =>
  isCorrection(tx) &&
  (!hasAnchor(tx) ||
    stepPartsOf(tx).some((part) => part.length < 3) ||
    !(typeof tx?.balanceInside === "number" && Number.isFinite(tx.balanceInside)));

/**
 * The budget's entries as the figures read them (MR-84): with what M3 and
 * M3i add to balances saved by the released app applied in memory, so the
 * numbers on screen are the migrated ones from the first moment, whether
 * or not the migration's writes have been made, refused, cut off or not
 * loaded back yet. Without this, the entries of a budget not yet migrated
 * (or migrated in this session, its writes not read back) are read with
 * version 2's rules and no anchor: a figure that is neither the released
 * app's nor the migrated one (seen at −46,100.00 against 1,093.28 a day).
 * Nothing is stored: the migration (migrationsSync) still writes the same
 * fields, worked out from the stored entries. With rolloverFrom stamped,
 * they are worked out exactly as the migration works them out (with that
 * moment's rule). Until the server has stamped it, every balance counts as
 * saved before the update (all the released app saved is older than `now`),
 * and each is anchored with the rule the figures use until then (the legacy
 * rule, README §10: the released app's readings, as M3 (c) intends), so the
 * figures stay consistent with their own rule. The same list comes back when
 * nothing is missing.
 */
export const withBalancesAnchored = (data: BudgetData, now: number = Date.now()): any[] => {
  // M5 (version 3) is read in memory too, until its write lands.
  const clearMarks = rulesVersionOf(data.plan) < RULES_VERSION && v1MarksToClear(data).length > 0;
  if (!data.transactions.some(balanceNeedsSteps) && !clearMarks) return data.transactions;
  const stamped = rolloverMomentOf(data.plan);
  const from = stamped ?? now;
  let current: BudgetData = stamped === null ? { ...data, plan: { ...data.plan, rolloverFrom: from } } : data;
  const ctx: MigrationContext = { now, stamp: from };
  const anchor = () => {
    for (const step of rulesVersionOf(current.plan) < RULES_VERSION ? [M3, M3i, M5] : [M3, M3i]) {
      const result = step.run(current, ctx);
      if (result && result !== "wait") current = applyStepWrite(current, result);
    }
    return current.transactions;
  };
  return stamped === null ? anchor() : withRollover(stamped, anchor);
};

/** M4: the rules version, set last, once every earlier step is done. */
export const M4: MigrationStep = {
  id: "M4",
  order: 90,
  run: (data, ctx) => {
    if (rulesVersionOf(data.plan) >= RULES_VERSION) return null;
    return earlierDone(data, ctx, 90) ? { plan: { rulesVersion: RULES_VERSION } } : "wait";
  },
};

registerMigrationStep(M1);
registerMigrationStep(M2);
registerMigrationStep(M3);
registerMigrationStep(M3i);
registerMigrationStep(M5);
registerMigrationStep(M4);

/** In the app: SERVER_NOW stands for the server's time (see savingsPlan). */
export const appContext = (now: number = Date.now()): MigrationContext => ({ now, stamp: SERVER_NOW });
