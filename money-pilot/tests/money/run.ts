// Runs many scenarios over every CPU core (node:worker_threads) and gathers
// per-property pass / fail / skip counts, the first failures with their
// seed and index, shrunk scenarios, and timing.
//
// This file is also the worker: a thread started with workerData.moneyWorker
// runs its share of scenarios and posts the results back.
//
// Time zone: one process has one time zone (ICU's default is shared by all
// threads), so a run sets process.env.TZ before it starts its workers and
// all of its workers share it. Runs in different zones are made one after
// the other.
//
// Found failures (RunOptions.saveFailures, MONEY_SAVE_FAILURES=1 in the
// property test): every failing sub-check is tagged with a suspected cause
// (causeOf), shrunk, and kept once per property + sub-check + cause (at
// most MAX_SAVED_PER_PROPERTY per property, counting files already saved).
// saveFoundFailures writes each as JSON into tests/money/found/, which
// tests/moneyFound.test.mts replays forever.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Event, Scenario } from "./types.ts";
import { addDays, cmpDay, cmpMoment, firstOfMonth, monthKeyOfDay, rhythmDays } from "./days.ts";
import { coverageOf, generate } from "./gen.ts";
import { PROPERTIES, loadModel, modelLoadError, takeoutsBeyondSavings } from "./properties.ts";
import type { Ctx, Failure, PropertyName, PropertyRun } from "./properties.ts";
import { shrink } from "./shrink.ts";

export interface FailureReport extends Failure {
  /** The smallest scenario that still fails this property (and field), when shrunk. */
  shrunk?: Scenario;
  /** The property's first failure on the shrunk scenario. */
  shrunkFailure?: Failure;
  shrinkInfo?: { steps: number; tries: number; ms: number; timedOut: boolean; events: number; checkDays: number };
}

export interface PropertyTotals {
  pass: number;
  fail: number;
  skip: number;
  /** Individual checks made (moments x assertions). */
  checks: number;
  /** Failed checks. */
  failedChecks: number;
  skipReasons: Record<string, number>;
  /** P2: mismatching check moments per field, over all scenarios. */
  fieldMismatches: Record<string, number>;
  /** P2: scenarios with at least one mismatch, per field. */
  fieldScenarios: Record<string, number>;
  /** P2: moments where the app had no figure for a field the model gives. */
  unavailable: Record<string, number>;
  /** Scenarios failing each sub-check (field name before any ":"). */
  failedFieldScenarios: Record<string, number>;
  ms: number;
  failures: FailureReport[];
  /** With RunOptions.fieldExamples: shrunk examples per sub-check (field name before any ":"). */
  fieldExamples: Record<string, FailureReport[]>;
  /**
   * With RunOptions.causeSample (or saveFailures): the suspected cause
   * (causeOf on the SHRUNK scenario) of each sampled failure, per sub-check.
   * The sample is the first `causeSample` failing scenarios of each sub-check
   * in each worker, so the shares estimate the causes of all its failures.
   */
  causes: Record<string, Record<string, number>>;
  /** The smallest shrunk example of each sub-check and cause ("field|cause"). */
  causeExamples: Record<string, FailureReport & { cause: string; mr: string }>;
}

/** A shrunk failure kept for the found/ regression set. */
export interface FoundFailure {
  property: PropertyName;
  /** The sub-check (P2: the Numbers field), as failedFields keys it. */
  field: string;
  /** Suspected cause tag (causeOf). */
  cause: string;
  /** Suspected MR id (docs/money-rules/bugs.md), or the decision when no MR is filed. */
  mr: string;
  why: string;
  tz: string;
  seed: number;
  index: number;
  moment?: { day: string; minute: number };
  expected?: unknown;
  actual?: unknown;
  message: string;
  scenario: Scenario;
  shrinkInfo?: FailureReport["shrinkInfo"];
}

export interface RunReport {
  seed: number;
  from: number;
  count: number;
  tz: string;
  tzSeen: string[];
  shards: number;
  ms: number;
  /** Mean wall time per scenario on one core (all properties). */
  perScenarioMs: number;
  model: string;
  errors: string[];
  properties: Record<PropertyName, PropertyTotals>;
  /** Scenarios hitting each coverage item (gen.ts coverageOf). */
  coverage: Record<string, number>;
  /** With RunOptions.saveFailures: shrunk failures, one per property + sub-check + cause. */
  found: FoundFailure[];
}

export interface RunOptions {
  from?: number;
  count: number;
  seed: number;
  shards?: number;
  tz?: string;
  properties?: PropertyName[];
  /** Failures kept per property (each with its shrunk scenario when shrinking). */
  maxFailures?: number;
  shrink?: boolean;
  shrinkBudgetMs?: number;
  /**
   * Shrunk examples kept per property and sub-check (field), for the
   * failure report. Each worker shrinks its first `fieldExamples` failures
   * of every field; the merged report keeps that many per field. 0 (the
   * default) keeps none.
   */
  fieldExamples?: number;
  /** Shrink and keep failures for the found/ set (see saveFoundFailures). */
  saveFailures?: boolean;
  /**
   * Failing scenarios shrunk and tagged with a suspected cause, per property
   * and sub-check, in each worker (PropertyTotals.causes). 0 (the default)
   * tags none, except SAVE_SHRINKS when saving failures.
   */
  causeSample?: number;
}

const ALL: PropertyName[] = ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"];

/** Most found failures kept per property (files already saved included). */
export const MAX_SAVED_PER_PROPERTY = 80;

/** Failing scenarios shrunk per property and sub-check in each worker when saving failures. */
const SAVE_SHRINKS = 6;

// ---------------------------------------------------------------------------
// Suspected causes. A heuristic on the SHRUNK scenario: the shrinker keeps
// only what the failure needs, so a feature still present is a likely
// cause. Event features come first (most specific), then the field. The MR
// ids are from docs/money-rules/bugs.md; "D…" names a decision not built yet.

const CARD_TRACKING_START = "2026-12-01";

/** Suspected cause and MR id of a failing sub-check on a (shrunk) scenario. */
export const causeOf = (p: PropertyName, field: string, s: Scenario, f?: Failure): { cause: string; mr: string; why: string } => {
  const ev = s.events;
  const has = (t: string) => ev.some((e) => e.body.type === t);
  const startMonth = monthKeyOfDay(s.start.day);
  const failMonth = f?.moment ? monthKeyOfDay(f.moment.day) : startMonth;
  const afterMonthEnd = failMonth > startMonth;
  const setup = (e: Event) => cmpMoment(e.enteredAt, s.start) <= 0;
  const tickKey = (e: Event) => ("occurrence" in e.body && "templateId" in e.body ? `${e.body.templateId}|${e.body.occurrence}` : "");
  const ticks = ev.filter((e) => (e.body.type === "tickPay" || e.body.type === "tickBill") && !setup(e));
  const dupTicks = ticks.some((e, i) => ticks.some((x, j) => j > i && tickKey(x) === tickKey(e)));
  const balances = ev.filter((e) => e.body.type === "updateBalance");
  // An entry made after a balance but dated before it (D7); a tick counts
  // from its occurrence's due day (README §8.2 D7, ruling "D7 for ticks").
  const datedDay = (e: Event) => (e.body.type === "tickPay" || e.body.type === "tickBill" ? e.body.occurrence : null);
  const afterBalance = ev.some(
    (e) =>
      !setup(e) &&
      e.body.type !== "updateBalance" &&
      balances.some(
        (u) => cmpMoment(u.enteredAt, e.enteredAt) < 0 && (cmpMoment(e.at, u.enteredAt) <= 0 || (datedDay(e) !== null && cmpDay(datedDay(e)!, u.at.day) <= 0))
      )
  );
  const preTrackingCard = ev.some(
    (e) => (e.body.type === "cardSpend" || e.body.type === "cardPayment" || (e.body.type === "refund" && e.body.to === "card")) && cmpDay(e.at.day, CARD_TRACKING_START) < 0
  );
  const laterDated = ev.some((e) => cmpDay(e.at.day, e.enteredAt.day) > 0);
  const incomeAhead = ev.some((e) => e.body.type === "income" && cmpDay(e.at.day, e.enteredAt.day) > 0);
  // An automatic-only month the generator made on purpose (a shrunk
  // scenario with few events has many months with no entry at all), with
  // the failure in or after it.
  const quiet = /quiet=([\d-]+)/.exec(s.note || "")?.[1];
  const autoOnly = !!quiet && failMonth >= quiet && coverageOf(s).includes("autoOnlyMonth");
  const noIncome = !s.pay.length && !ev.some((e) => e.body.type === "income");
  const unpaidOld = afterMonthEnd && s.bills.some((b) => !b.autoPay);
  const lateOrTodayPay = s.pay.some((p) => !p.directDeposit);
  const semiLate = [...s.pay, ...s.bills].some((p) => p.rhythm.kind === "twiceMonthly" && p.rhythm.days.some((d) => d > 28));
  // A tick of next month's occurrence made in this month (the app dates it on its due day: MR-30).
  const earlyNextMonth = ev.some(
    (e) => (e.body.type === "tickPay" || e.body.type === "tickBill") && monthKeyOfDay(e.body.occurrence) > monthKeyOfDay(e.at.day)
  );
  // A tick of an ended month's occurrence made in a later month (the app dates it on its due day: MR-07 family).
  const lateLastMonth = ev.some(
    (e) => (e.body.type === "tickPay" || e.body.type === "tickBill" || e.body.type === "payRest") && cmpMoment(e.enteredAt, s.start) > 0 && monthKeyOfDay(e.body.occurrence) < monthKeyOfDay(e.at.day)
  );
  // A bill or pay paid by Quick add, a receipt or Apple Pay with the item's name (not linked: D10).
  // A tick of another amount is typed too (the Plan circle pays the planned amount only).
  const plannedOf = (id: string) => [...s.pay, ...s.bills].find((t) => t.id === id)?.amount;
  const typedTick = ev.some(
    (e) =>
      (e.body.type === "tickPay" || e.body.type === "tickBill") &&
      cmpMoment(e.enteredAt, s.start) > 0 &&
      ((e.body.method !== "manual" && e.body.method !== "partner") || e.body.amount !== plannedOf(e.body.templateId))
  );
  // An Update balance on the day an autopay or direct deposit falls, with no
  // answer about it (D6: the app asks nothing, MR-01 / MR-06).
  const balanceDayAuto = balances.some((u) => {
    if (cmpMoment(u.enteredAt, s.start) <= 0) return false;
    const day = u.at.day;
    const auto = [...s.pay.filter((p) => p.directDeposit), ...s.bills.filter((b) => b.autoPay)].filter((t) =>
      rhythmDays(t.rhythm, day, day).some((d) => cmpDay(d, t.from) >= 0)
    );
    return auto.some((t) => !ev.some((e) => "templateId" in e.body && (e.body as any).templateId === t.id && (e.body as any).occurrence === day && cmpMoment(e.enteredAt, u.enteredAt) <= 0));
  });
  // Card payments above the card purchases and sets the app knows of (D15).
  const sumOf = (t: string) => ev.reduce((a, e) => a + (e.body.type === t ? (e.body as any).amount : 0), 0);
  const lastSet = [...ev].reverse().find((e) => e.body.type === "cardSet");
  const cardExcessPaid =
    has("cardPayment") &&
    sumOf("cardPayment") >
      (lastSet ? (lastSet.body as any).owed : 0) +
        ev.reduce((a, e) => a + (e.body.type === "cardSpend" && cmpDay(e.at.day, CARD_TRACKING_START) >= 0 ? e.body.amount : 0), 0);
  const ddInvolved = ev.some((e) => e.body.type === "skip") || s.pay.some((p) => p.directDeposit);
  // Pay or bills dated in the setup month before the first day of use
  // (ruling: history, held by the opening balance), with the failure in that month.
  const dayBeforeStart = addDays(s.start.day, -1);
  const preSetup =
    failMonth === startMonth &&
    [...s.pay, ...s.bills].some((t) => rhythmDays(t.rhythm, firstOfMonth(s.start.day), dayBeforeStart).some((d) => cmpDay(d, t.from) >= 0));
  // An autopay bill already taken this month, on or before the failing day (MR-70: still counted as due before payday).
  const failDay = f?.moment?.day ?? s.start.day;
  const autopayTaken = s.bills.some(
    (b) => b.autoPay && rhythmDays(b.rhythm, cmpDay(firstOfMonth(failDay), s.start.day) > 0 ? firstOfMonth(failDay) : s.start.day, failDay).some((d) => cmpDay(d, b.from) >= 0)
  );
  // A template edit counts only where it applies (its month on).
  // ... and only for the figures that show a template's amounts and days
  // directly; elsewhere the edit only shapes the budget (another cause).
  const editApplies =
    ["Exp", "Rcv", "Due", "DueBeforeP", "P", "SaveM"].includes(field) && ev.some((e) => e.body.type === "editTemplate" && failMonth >= e.body.fromMonth);
  const pick = (cause: string, mr: string, why: string) => ({ cause, mr, why });

  // Property-wide causes first where the property is about one thing.
  if (p === "P7") return pick("graph", field === "graphShown" ? "MR-60" : "MR-21", "the graph's coming days differ from entering the spend");
  if (p === "P6") return pick(field.startsWith("partner") ? "partnerOrder" : "entryMethod", field.startsWith("partner") ? "MR-15" : "unfiled", "one purchase entered another way changes the numbers");
  if (p === "P8" && field.startsWith("verdict") && f?.actual === "none") return pick("affordNoAnswer", "MR-23", "Can I afford it? gives no answer");

  // Event features (most specific first).
  if (has("tickConflictIs") || dupTicks) return pick("partnerDuplicateTick", "MR-18", "two ticks of one occurrence (partners) counted twice or not resolved (D11)");
  if (has("reimport")) return pick("applePayReimport", "unfiled", "the same Apple Pay purchase delivered twice (§2.3 counted once)");
  if (has("payRest")) return pick("payRest", "MR-08", "the rest of a partly paid bill is not linked to it (D10)");
  if (has("confirmIncome") || incomeAhead) return pick("incomeAhead", "MR-67", "one-off income entered ahead counts on its date without confirmation (D1)");
  if (editApplies) return pick("editTemplate", "unfiled", "a template changed from a later month on");
  if (has("setSavings")) return pick("setSavings", "MR-34", "set savings to an amount (D18; the app only resets)");
  if (has("wasInBalance") || afterBalance) return pick("d7", "MR-25", "an entry made after a balance but dated before it (D7)");
  if (balanceDayAuto) return pick("balanceDayAutoItem", "MR-01", "a balance typed on an autopay or direct-deposit day, not asked about (D6)");
  if (autoOnly) return pick("autoOnlyMonth", "MR-14", "a month with only automatic entries (D14, U)");
  if (s.rolloverFrom && s.rolloverFrom > startMonth) return pick("legacy", "D3/§10", "legacy budget: the update month and LB (README §10)");
  if (has("takeFromSavings"))
    return has("moveToSavings") || s.goal > 0
      ? pick("takeout", "MR-12", "a take-out from savings (D3, D9)")
      : pick("takeoutBeyondSavings", "MR-39", "a take-out larger than the savings");
  const laterMoney = ev.some((e) => (e.body.type === "refund" || e.body.type === "income" || e.body.type === "takeFromSavings") && cmpDay(e.at.day, e.enteredAt.day) > 0);
  if (laterMoney && ["P", "DueBeforeP", "Ahead", "A", "Short", "most", "Exp"].includes(field)) return pick("laterMoneyAsPayday", "MR-56", "money dated a later day becomes payday");
  if (has("cardExcessIs") || (field === "C" && has("cardPayment")) || cardExcessPaid) return pick("cardExcess", "MR-29", "a card payment above what the app knew was owed (D15)");
  if (ev.some((e) => e.body.type === "refund" && e.body.to === "card")) return pick("refundToCard", "MR-69", "a refund to the card (D16)");
  if (preTrackingCard && ["B", "L", "C", "R", "S", "checkM"].includes(field)) return pick("preTrackingCard", "ruling C1", "a card entry dated before card tracking began (ruling: paid from the bank)");
  if (has("cardSet")) return pick("cardSet", "MR-28", "the card's balance set by hand (D17)");
  if (lateLastMonth) return pick("lateTickLastMonth", "MR-07", "last month's occurrence paid or received late, in this month, is dated on its due day in the ended month");
  if (earlyNextMonth) return pick("earlyTickNextMonth", "MR-30", "next month's occurrence paid or received early is dated on its due day");
  if (typedTick) return pick("unlinkedPayment", "MR-08", "a bill or pay entered by Quick add, a receipt or Apple Pay is not linked to its occurrence (D10)");
  if (laterDated && ["Due", "DueBeforeP", "L"].includes(field)) return pick("laterDated", "MR-61", "an entry dated a later day (Due, cash(t))");
  if (ev.some((e) => e.body.type === "delete" && ev[e.body.eventIndex]?.body.type === "updateBalance"))
    return pick("balanceDeleted", "unfiled", "a deleted balance also loses the earlier balance it replaced (planCorrection replaced)");
  if (has("delete")) return pick("delete", "unfiled", "an entry deleted (add-then-delete must leave no trace)");

  // By field.
  if (field === "todayLeft" && ev.some((e) => e.body.type === "refund" && e.body.to === "bank"))
    return pick("refundWhileShort", "MR-09", "a refund while the money is below zero becomes spendable (D16)");
  if (field === "SaveM" && s.currency.digits === 3) return pick("threeDecimals", "MR-54", "the saving rounded to 2 decimals");
  if (preSetup && ["Rcv", "Exp", "SaveM", "SaveNow", "SaveHeld", "L", "Due", "DueBeforeP", "B", "checkM"].includes(field))
    return pick("preSetupHistory", "unfiled (ruling)", "pay or a bill dated before the first day of use counted (ruling: history)");
  if (field === "DueBeforeP" && autopayTaken && Number(f?.actual) > Number(f?.expected)) return pick("autopayStillDue", "MR-70", "an autopay bill already taken still counted as due before payday");
  if (noIncome && s.goal > 0 && ["L", "SaveM", "SaveNow", "SaveHeld", "Short", "A", "most", "checkH", "checkM"].includes(field))
    return pick("savingWithoutIncome", "MR-22", "a saving held with no income (a correction counted as income)");
  if (p === "P4") return pick("sustainability", "MR-04", "spending the app's amount leaves a deadline unfunded (D2, D13)");
  if (p === "P5") return pick("shortfallHidden", lateOrTodayPay ? "MR-03" : "MR-05", "the app shows money while the model is short");
  if (field === "most" || field.startsWith("verdict")) return pick("afford", "MR-40", "Can I afford it?'s most or verdict");
  if ((field === "R" || field === "S") && afterMonthEnd) return pick("rollover", "D3", "last month's leftover: rollover R vs savings S (D3 not built)");
  if (field === "U" || field === "LB") return pick(field, field === "U" ? "MR-14" : "D3/§10", "a figure the app does not have");
  if ((field === "Due" || field === "B" || field === "DueBeforeP" || field === "checkM") && unpaidOld) return pick("unpaidOldBill", "MR-24", "an unpaid bill of an ended month (D8)");
  if (field === "SaveM" || field === "SaveNow" || field === "SaveHeld") return pick("saving", s.pay.length ? "MR-57" : "MR-22", "this month's saving");
  if (semiLate && ["Exp", "Due", "DueBeforeP", "L", "B", "Rcv", "A", "Short", "Ahead", "checkM", "checkH"].includes(field)) return pick("semiMonthlyMerge", "MR-47", "twice-monthly days past a short month's end");
  if (field === "P" || ((field === "A" || field === "DueBeforeP") && lateOrTodayPay)) return pick("payDueTodayOrLate", "MR-03", "pay due today or late treated as arriving tomorrow (D1)");
  if (field === "A" || field === "Ahead" || field === "Short" || field === "checkH") return pick("monthEndProtection", "MR-04", "payday protection stops at month end (D2)");
  if (field === "Rcv" || field === "Exp") return pick(ddInvolved ? "directDeposit" : "income", ddInvolved ? "MR-06" : "MR-67", "received or expected income");
  if (afterMonthEnd) return pick("afterMonthEnd", "D3", "a figure after the first month end");
  return pick("unclassified", "unclassified", "no cause matched");
};

const emptyTotals = (): PropertyTotals => ({
  pass: 0,
  fail: 0,
  skip: 0,
  checks: 0,
  failedChecks: 0,
  skipReasons: {},
  fieldMismatches: {},
  fieldScenarios: {},
  unavailable: {},
  failedFieldScenarios: {},
  ms: 0,
  failures: [],
  fieldExamples: {},
  causes: {},
  causeExamples: {},
});

const add = (into: Record<string, number>, from: Record<string, number> = {}) => {
  for (const [k, v] of Object.entries(from)) into[k] = (into[k] || 0) + v;
};

// ---------------------------------------------------------------------------
// Worker side.

interface WorkerJob {
  moneyWorker: true;
  seed: number;
  indices: number[];
  tz: string;
  properties: PropertyName[];
  maxFailures: number;
  shrink: boolean;
  shrinkBudgetMs: number;
  fieldExamples: number;
  saveFailures: boolean;
  causeSample: number;
}

interface WorkerResult {
  totals: Record<PropertyName, PropertyTotals>;
  scenarios: number;
  ms: number;
  tzSeen: string;
  model: string;
  errors: string[];
  coverage: Record<string, number>;
  found: FoundFailure[];
}

const fieldKey = (field: string | undefined) => String(field ?? "-").split(":")[0];

/**
 * The shrinker's check that a candidate is still a real scenario: it has no
 * more take-outs beyond the savings (D9) than the scenario it came from.
 */
const validFor = (s: Scenario, ctx: Ctx): ((c: Scenario) => boolean) | undefined => {
  const model = ctx.model;
  if (!model) return undefined;
  let base: number;
  try {
    base = takeoutsBeyondSavings(s, model);
  } catch {
    return undefined;
  }
  return (c: Scenario) => takeoutsBeyondSavings(c, model) <= base;
};

/** Shrinks scenario `s` while property `p` still fails with sub-check `key`; the report of that failure. */
const shrinkFailure = (p: PropertyName, s: Scenario, ctx: Ctx, first: Failure, key: string, budgetMs: number, errors: string[]): FailureReport => {
  const report: FailureReport = { ...first };
  const stillFails = (candidate: Scenario) => {
    const r = PROPERTIES[p](candidate, ctx);
    return r.status === "fail" && (r.failedFields?.[key] ?? 0) > 0;
  };
  try {
    const result = shrink(s, stillFails, budgetMs, validFor(s, ctx));
    report.shrunk = result.scenario;
    const again = PROPERTIES[p](result.scenario, ctx);
    report.shrunkFailure = again.failures.find((f) => fieldKey(f.field) === key) ?? again.failures[0];
    report.shrinkInfo = {
      steps: result.steps,
      tries: result.tries,
      ms: result.ms,
      timedOut: result.timedOut,
      events: result.scenario.events.length,
      checkDays: result.scenario.checkDays.length,
    };
  } catch (error: any) {
    errors.push(`shrinking ${p}/${key} seed ${s.seed} index ${s.index} threw: ${error?.message || error}`);
  }
  return report;
};

const runJob = async (job: WorkerJob): Promise<WorkerResult> => {
  const t0 = performance.now();
  const model = await loadModel();
  const tzSeen = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const ctx: Ctx = { model, tz: job.tz };
  const totals = Object.fromEntries(job.properties.map((p) => [p, emptyTotals()])) as Record<PropertyName, PropertyTotals>;
  const errors: string[] = [];
  const coverage: Record<string, number> = {};
  const found: FoundFailure[] = [];
  const foundKeys = new Set<string>();
  const foundPer: Record<string, number> = {};
  const sampled: Record<string, number> = {};
  for (const index of job.indices) {
    let s: Scenario;
    try {
      s = generate(job.seed, index);
    } catch (error: any) {
      errors.push(`generate(${job.seed}, ${index}) threw: ${error?.message || error}`);
      continue;
    }
    for (const tag of coverageOf(s)) coverage[tag] = (coverage[tag] || 0) + 1;
    for (const p of job.properties) {
      const tot = totals[p];
      const t1 = performance.now();
      let run: PropertyRun;
      try {
        run = PROPERTIES[p](s, ctx);
      } catch (error: any) {
        run = {
          status: "fail",
          checks: 1,
          failures: [{ property: p, seed: s.seed, index: s.index, tz: job.tz, field: "harness", message: `property threw: ${String(error?.stack || error).split("\n").slice(0, 3).join(" | ")}` }],
        };
      }
      tot.ms += performance.now() - t1;
      tot.checks += run.checks;
      tot.failedChecks += run.status === "fail" ? Math.max(1, run.failures.length) : 0;
      add(tot.fieldMismatches, run.fieldMismatches);
      add(tot.unavailable, run.unavailable);
      for (const f of Object.keys(run.fieldMismatches || {})) tot.fieldScenarios[f] = (tot.fieldScenarios[f] || 0) + 1;
      for (const f of Object.keys(run.failedFields || {})) tot.failedFieldScenarios[f] = (tot.failedFieldScenarios[f] || 0) + 1;
      if (run.status === "pass") tot.pass += 1;
      else if (run.status === "skip") {
        tot.skip += 1;
        const reason = run.skipReason || "skipped";
        tot.skipReasons[reason] = (tot.skipReasons[reason] || 0) + 1;
      } else {
        tot.fail += 1;
        // Cause sample (and the found/ set): the first few failures of each
        // sub-check are shrunk and tagged on the shrunk scenario.
        const perKey = Math.max(job.causeSample, job.saveFailures ? SAVE_SHRINKS : 0);
        for (const key of perKey > 0 ? Object.keys(run.failedFields || {}) : []) {
          const first = run.failures.find((f) => fieldKey(f.field) === key);
          const sk = `${p}|${key}`;
          if (!first || (sampled[sk] || 0) >= perKey) continue;
          sampled[sk] = (sampled[sk] || 0) + 1;
          const shrunk = shrinkFailure(p, s, ctx, first, key, job.shrinkBudgetMs, errors);
          const scenario = shrunk.shrunk ?? s;
          const sf = shrunk.shrunkFailure ?? first;
          const c = causeOf(p, key, scenario, sf);
          const byCause = (tot.causes[key] ||= {});
          byCause[c.cause] = (byCause[c.cause] || 0) + 1;
          const ek = `${key}|${c.cause}`;
          const had = tot.causeExamples[ek];
          if (!had || scenario.events.length < (had.shrunk?.events.length ?? Infinity)) tot.causeExamples[ek] = { ...shrunk, cause: c.cause, mr: c.mr };
          if (!job.saveFailures || foundKeys.has(`${p}|${key}|${c.cause}`) || (foundPer[p] || 0) >= 2 * MAX_SAVED_PER_PROPERTY) continue;
          foundKeys.add(`${p}|${key}|${c.cause}`);
          foundPer[p] = (foundPer[p] || 0) + 1;
          found.push({
            property: p,
            field: key,
            ...c,
            tz: job.tz,
            seed: s.seed,
            index: s.index,
            moment: sf.moment,
            expected: sf.expected,
            actual: sf.actual,
            message: sf.message,
            scenario,
            shrinkInfo: shrunk.shrinkInfo,
          });
        }
        if (job.fieldExamples > 0) {
          for (const key of Object.keys(run.failedFields || {})) {
            const list = (tot.fieldExamples[key] ||= []);
            if (list.length >= job.fieldExamples) continue;
            const first = run.failures.find((f) => fieldKey(f.field) === key);
            if (!first) continue;
            list.push(job.shrink ? shrinkFailure(p, s, ctx, first, key, job.shrinkBudgetMs, errors) : { ...first });
          }
        }
        if (tot.failures.length < job.maxFailures) {
          const first = run.failures[0];
          const report: FailureReport = { ...first };
          // Only the first failure per property in this worker is shrunk.
          if (job.shrink && tot.failures.length === 0) {
            const field = first.field;
            const stillFails = (candidate: Scenario) => {
              const r = PROPERTIES[p](candidate, ctx);
              return r.status === "fail" && (p !== "P2" || r.failures.some((f) => f.field === field));
            };
            try {
              const result = shrink(s, stillFails, job.shrinkBudgetMs, validFor(s, ctx));
              report.shrunk = result.scenario;
              const again = PROPERTIES[p](result.scenario, ctx);
              report.shrunkFailure = again.failures.find((f) => p !== "P2" || f.field === field) ?? again.failures[0];
              report.shrinkInfo = {
                steps: result.steps,
                tries: result.tries,
                ms: result.ms,
                timedOut: result.timedOut,
                events: result.scenario.events.length,
                checkDays: result.scenario.checkDays.length,
              };
            } catch (error: any) {
              errors.push(`shrinking ${p} seed ${s.seed} index ${s.index} threw: ${error?.message || error}`);
            }
          }
          tot.failures.push(report);
        }
      }
    }
  }
  return {
    totals,
    scenarios: job.indices.length,
    ms: performance.now() - t0,
    tzSeen,
    model: model ? "model.ts" : modelLoadError() || "no model",
    errors,
    coverage,
    found,
  };
};

if (!isMainThread && workerData?.moneyWorker) {
  runJob(workerData as WorkerJob).then(
    (result) => parentPort!.postMessage({ ok: true, result }),
    (error) => parentPort!.postMessage({ ok: false, error: String(error?.stack || error) })
  );
}

// ---------------------------------------------------------------------------
// Main side.

const LOADER = fileURLToPath(new URL("../ts-loader.mjs", import.meta.url));

const startWorker = (job: WorkerJob): Promise<WorkerResult | { crashed: string }> =>
  new Promise((resolve) => {
    let settled = false;
    const done = (value: WorkerResult | { crashed: string }) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    let worker: Worker;
    try {
      worker = new Worker(new URL(import.meta.url), {
        workerData: job,
        execArgv: ["--no-warnings", "--import", LOADER],
        resourceLimits: { maxOldGenerationSizeMb: 2048 },
      });
    } catch (error: any) {
      done({ crashed: `could not start a worker: ${error?.message || error}` });
      return;
    }
    worker.on("message", (msg: any) => done(msg.ok ? msg.result : { crashed: msg.error }));
    worker.on("error", (error) => done({ crashed: String((error as any)?.stack || error) }));
    worker.on("exit", (code) => done({ crashed: `worker exited with code ${code} before reporting` }));
  });

/** Runs scenarios [from, from + count) of `seed`, spread over `shards` worker threads. */
export const runScenarios = async (options: RunOptions): Promise<RunReport> => {
  const from = options.from ?? 0;
  const count = options.count;
  const tz = options.tz ?? process.env.TZ ?? "America/New_York";
  const properties = options.properties ?? ALL;
  const shards = Math.max(1, Math.min(options.shards ?? Math.max(1, availableParallelism() - 1), count || 1));
  const previousTz = process.env.TZ;
  process.env.TZ = tz;
  const t0 = performance.now();
  const jobs: WorkerJob[] = Array.from({ length: shards }, () => ({
    moneyWorker: true as const,
    seed: options.seed,
    indices: [] as number[],
    tz,
    properties,
    maxFailures: options.maxFailures ?? 3,
    shrink: options.shrink ?? true,
    shrinkBudgetMs: options.shrinkBudgetMs ?? 4000,
    fieldExamples: options.fieldExamples ?? 0,
    saveFailures: options.saveFailures ?? false,
    causeSample: options.causeSample ?? 0,
  }));
  for (let i = 0; i < count; i++) jobs[i % shards].indices.push(from + i);
  const results = await Promise.all(jobs.map(startWorker));
  if (previousTz === undefined) delete process.env.TZ;
  else process.env.TZ = previousTz;

  const report: RunReport = {
    seed: options.seed,
    from,
    count,
    tz,
    tzSeen: [],
    shards,
    ms: performance.now() - t0,
    perScenarioMs: 0,
    model: "",
    errors: [],
    properties: Object.fromEntries(properties.map((p) => [p, emptyTotals()])) as Record<PropertyName, PropertyTotals>,
    coverage: {},
    found: [],
  };
  let busy = 0;
  let scenarios = 0;
  results.forEach((r, k) => {
    if ("crashed" in r) {
      report.errors.push(`shard ${k} (indices ${jobs[k].indices.slice(0, 5).join(", ")}...) crashed: ${r.crashed}`);
      return;
    }
    busy += r.ms;
    scenarios += r.scenarios;
    if (!report.tzSeen.includes(r.tzSeen)) report.tzSeen.push(r.tzSeen);
    report.model = r.model;
    report.errors.push(...r.errors);
    add(report.coverage, r.coverage);
    report.found.push(...r.found);
    for (const p of properties) {
      const a = report.properties[p];
      const b = r.totals[p];
      a.pass += b.pass;
      a.fail += b.fail;
      a.skip += b.skip;
      a.checks += b.checks;
      a.failedChecks += b.failedChecks;
      a.ms += b.ms;
      add(a.skipReasons, b.skipReasons);
      add(a.fieldMismatches, b.fieldMismatches);
      add(a.fieldScenarios, b.fieldScenarios);
      add(a.unavailable, b.unavailable);
      add(a.failedFieldScenarios, b.failedFieldScenarios);
      a.failures.push(...b.failures);
      for (const [k, list] of Object.entries(b.fieldExamples || {})) (a.fieldExamples[k] ||= []).push(...list);
      mergeCauses(a, b);
    }
  });
  for (const p of properties) {
    const a = report.properties[p];
    // Shrunk failures first, then by index; keep the first few.
    a.failures.sort((x, y) => Number(!!y.shrunk) - Number(!!x.shrunk) || x.index - y.index);
    a.failures = a.failures.slice(0, options.maxFailures ?? 3);
    for (const [k, list] of Object.entries(a.fieldExamples)) {
      // The smallest shrunk examples first.
      list.sort((x, y) => (x.shrinkInfo?.events ?? 1e9) - (y.shrinkInfo?.events ?? 1e9) || x.index - y.index);
      a.fieldExamples[k] = list.slice(0, options.fieldExamples ?? 0);
    }
  }
  report.perScenarioMs = scenarios ? busy / scenarios : 0;
  return report;
};

/** Two reports of different zones, added up (failures of both kept). */
export const mergeReports = (a: RunReport, b: RunReport): RunReport => {
  const out: RunReport = JSON.parse(JSON.stringify(a));
  out.count += b.count;
  out.ms += b.ms;
  out.tz = `${a.tz} + ${b.tz}`;
  out.tzSeen = [...new Set([...a.tzSeen, ...b.tzSeen])];
  out.errors.push(...b.errors);
  add(out.coverage, b.coverage);
  out.found.push(...b.found);
  for (const p of Object.keys(out.properties) as PropertyName[]) {
    const x = out.properties[p];
    const y = b.properties[p];
    if (!y) continue;
    x.pass += y.pass;
    x.fail += y.fail;
    x.skip += y.skip;
    x.checks += y.checks;
    x.failedChecks += y.failedChecks;
    x.ms += y.ms;
    add(x.skipReasons, y.skipReasons);
    add(x.fieldMismatches, y.fieldMismatches);
    add(x.fieldScenarios, y.fieldScenarios);
    add(x.unavailable, y.unavailable);
    add(x.failedFieldScenarios, y.failedFieldScenarios);
    x.failures.push(...y.failures);
    for (const [k, list] of Object.entries(y.fieldExamples || {})) (x.fieldExamples[k] ||= []).push(...list);
    mergeCauses(x, y);
  }
  return out;
};

/** Adds b's cause sample into a (the smallest example of each sub-check and cause is kept). */
const mergeCauses = (a: PropertyTotals, b: PropertyTotals) => {
  for (const [k, by] of Object.entries(b.causes || {})) add((a.causes[k] ||= {}), by);
  for (const [k, ex] of Object.entries(b.causeExamples || {})) {
    const had = a.causeExamples[k];
    if (!had || (ex.shrunk?.events.length ?? Infinity) < (had.shrunk?.events.length ?? Infinity)) a.causeExamples[k] = ex;
  }
};

// ---------------------------------------------------------------------------
// The found/ regression set.

export const FOUND_DIR = fileURLToPath(new URL("./found/", import.meta.url));

/** The file a found failure is kept in: one per property + sub-check + cause. */
export const foundFileName = (f: Pick<FoundFailure, "property" | "field" | "cause">) =>
  `${f.property}_${f.field}_${f.cause}`.replace(/[^A-Za-z0-9_@+.-]/g, "-") + ".json";

/**
 * Writes the found failures into tests/money/found/ (deduplicated by
 * property + sub-check + cause; causes take turns, smallest shrunk scenario
 * first; a file that
 * already exists is kept as it is, so the set only grows; at most
 * MAX_SAVED_PER_PROPERTY files per property). Returns the files written.
 */
export const saveFoundFailures = (found: FoundFailure[], dir = FOUND_DIR): string[] => {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const existing = new Set(readdirSync(dir).filter((f) => f.endsWith(".json")));
  const per: Record<string, number> = {};
  for (const f of existing) {
    const p = f.split("_")[0];
    per[p] = (per[p] || 0) + 1;
  }
  const written: string[] = [];
  // Within a property, causes take turns (smallest shrunk scenario first in
  // each), so the cap keeps as many different causes as it can.
  const bySize = [...found].sort((a, b) => a.scenario.events.length - b.scenario.events.length || a.index - b.index);
  const sorted: FoundFailure[] = [];
  for (const p of [...new Set(bySize.map((f) => f.property))].sort()) {
    const queues = new Map<string, FoundFailure[]>();
    for (const f of bySize.filter((x) => x.property === p)) queues.set(f.cause, [...(queues.get(f.cause) ?? []), f]);
    for (let round = 0; [...queues.values()].some((q) => q.length > round); round++)
      for (const q of queues.values()) if (q[round]) sorted.push(q[round]);
  }
  for (const f of sorted) {
    const name = foundFileName(f);
    if (existing.has(name) || (per[f.property] || 0) >= MAX_SAVED_PER_PROPERTY) continue;
    existing.add(name);
    per[f.property] = (per[f.property] || 0) + 1;
    const { shrinkInfo, scenario, ...head } = f;
    writeFileSync(`${dir}${name}`, JSON.stringify({ ...head, shrinkInfo, scenario }, null, 1) + "\n");
    written.push(name);
  }
  return written;
};

const show = (v: unknown) => (typeof v === "number" && Number.isNaN(v) ? "NaN" : typeof v === "string" ? v : JSON.stringify(v));

/** A property's result as text: counts, field mismatches, first failures with shrunk scenarios. */
export const describeProperty = (p: PropertyName, t: PropertyTotals, withScenarios = true): string => {
  const lines: string[] = [];
  lines.push(`${p}: ${t.pass} pass, ${t.fail} fail, ${t.skip} skip (${t.checks} checks, ${(t.ms / 1000).toFixed(1)}s cpu)`);
  if (Object.keys(t.skipReasons).length) lines.push(`  skipped: ${JSON.stringify(t.skipReasons)}`);
  if (Object.keys(t.fieldMismatches).length) {
    lines.push("  mismatching moments per field (scenarios):");
    for (const [f, n] of Object.entries(t.fieldMismatches).sort((a, b) => b[1] - a[1]))
      lines.push(`    ${f.padEnd(11)} ${String(n).padStart(5)} (${t.fieldScenarios[f] || 0})`);
  }
  if (Object.keys(t.failedFieldScenarios).length)
    lines.push(`  failing scenarios per check: ${JSON.stringify(Object.fromEntries(Object.entries(t.failedFieldScenarios).sort((a, b) => b[1] - a[1])))}`);
  if (Object.keys(t.unavailable).length) lines.push(`  app has no figure (moments): ${JSON.stringify(t.unavailable)}`);
  t.failures.forEach((f, i) => {
    lines.push(
      `  #${i + 1} seed ${f.seed} index ${f.index} tz ${f.tz}: first failing moment ${f.moment ? `${f.moment.day} minute ${f.moment.minute}` : "-"}, field ${f.field ?? "-"}, expected ${show(f.expected)} vs actual ${show(f.actual)}: ${f.message}`
    );
    if (f.shrunk) {
      const sf = f.shrunkFailure;
      lines.push(
        `     shrunk to ${f.shrinkInfo?.events} events / ${f.shrinkInfo?.checkDays} check days in ${f.shrinkInfo?.ms}ms (${f.shrinkInfo?.tries} tries${f.shrinkInfo?.timedOut ? ", time budget hit" : ""})` +
          (sf ? `; shrunk failure: ${sf.moment ? `${sf.moment.day} minute ${sf.moment.minute}` : "-"} ${sf.field ?? ""} expected ${show(sf.expected)} vs actual ${show(sf.actual)}: ${sf.message}` : "")
      );
      if (withScenarios) lines.push(`     shrunk scenario: ${JSON.stringify(f.shrunk)}`);
    }
  });
  return lines.join("\n");
};
