// Runs many scenarios over every CPU core (node:worker_threads) and gathers,
// per property: pass / fail / skip counts with exact denominators, every
// failing check measured (app vs reference, signed difference, overstates
// or understates), every failing scenario put in a root-cause category,
// the smallest shrunk example of each category, and timing.
//
// This file is also the worker: a thread started with workerData.moneyWorker
// takes tasks (a chunk of scenarios, or one shrink) and posts the results.
//
// Harness round 2 (docs/money-rules/fixlog-R2-harness.md):
//   - Chunks and checkpoints. Scenarios are evaluated in chunks of
//     consecutive indices. Each scenario's result is a pure function of
//     (seed, index, time zone, code), and chunks are added up in index
//     order, so the report does not depend on how many threads ran, in what
//     order chunks finished, or how the run was chunked. With a run
//     directory (RunOptions.runDir, MONEY_RUN_DIR) every finished chunk and
//     every finished shrink is written there at once (atomically), and a
//     run started again with the same seed, indices and time zone skips
//     them and merges: a sleep or power loss loses at most the chunks that
//     were running. A manifest guards against mixing runs or code versions.
//   - Shrinking is bounded by tries, not time, so it is deterministic too.
//     "first": the first failing scenario of each property is shrunk (the
//     default, as before); "all": the smallest failing scenario of every
//     property + sub-check + cause is shrunk (MONEY_SHRINK=all); "none".
//   - Measures (properties.ts Measure): every failed check, not a sample.
//     Exact histograms of |difference| per sub-check and per category give
//     max, median and 95th percentile with no sampling.
//   - Causes: causeOf runs on EVERY failing scenario and sub-check, on the
//     scenario cut at its first failing moment (later events cannot cause
//     it). "unclassified" is its own category.
//
// Time zone: one process has one time zone (ICU's default is shared by all
// threads), so a run sets process.env.TZ before it starts its workers and
// all of its workers share it. Runs in different zones are made one after
// the other.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Event, Moment, Scenario } from "./types.ts";
import { addDays, cmpDay, cmpMoment, firstOfMonth, monthKeyOfDay } from "./days.ts";
import { contractIssues, coverageOf, generate, templateDays } from "./gen.ts";
import { PROPERTIES, keyOf, loadModel, modelLoadError, takeoutsBeyondSavings, withoutEvents } from "./properties.ts";
import type { Ctx, Failure, Measure, PropertyName, PropertyRun } from "./properties.ts";
import { shrink, size as scenarioSize } from "./shrink.ts";

export interface FailureReport extends Failure {
  /** The smallest scenario that still fails this property (and sub-check), when shrunk. */
  shrunk?: Scenario;
  /** The property's first failure of that sub-check on the shrunk scenario. */
  shrunkFailure?: Failure;
  shrinkInfo?: { steps: number; tries: number; ms: number; timedOut: boolean; events: number; checkDays: number };
}

/**
 * Failing checks of one sub-check or one category, measured. "Moments" are
 * failed checks (a check moment, or one probe at one).
 */
export interface Stats {
  /** Checks made (sub-checks only; 0 for a category). */
  checks: number;
  /** Failed checks. */
  failedChecks: number;
  /** Scenarios where it was checked (sub-checks) or that fell in it (categories). */
  scenarios: number;
  /** Scenarios with at least one failed check. */
  failScenarios: number;
  /** Failed checks where the app overstates / understates the money to spend, or neither. */
  over: number;
  under: number;
  neither: number;
  /** Scenarios with at least one overstating / understating failed check. */
  overScenarios: number;
  underScenarios: number;
  /** Failed checks with a money difference (the histogram's total). */
  amounts: number;
  /** Exact histogram: |app − reference| in minor units -> failed checks. */
  hist: Record<string, number>;
}

export interface CategoryStats extends Stats {
  key: string;
  cause: string;
  mr: string;
  why: string;
  /** The smallest failing scenario in it (shrink.ts size, then index, then zone order). */
  smallest: { index: number; tz: string; size: number } | null;
  /** The shrunk smallest example (MONEY_SHRINK=all). */
  example?: FailureReport;
  /** How the example was shrunk: "shrunk", "budget" (tries ran out first), "lost" (the shrunk scenario no longer fails), "error", or "off". */
  shrink?: { status: "shrunk" | "budget" | "lost" | "error" | "off"; causeAfter?: string; note?: string };
  /** Failing scenarios in it that were not shrunk (all but the smallest; all when shrinking is off). */
  notShrunk: number;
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
  /** The first failing scenarios (by index), the first one shrunk unless shrinking is off. */
  failures: FailureReport[];
  /** Kept for older readers; always empty (categories carry the examples). */
  fieldExamples: Record<string, FailureReport[]>;
  /** Failing scenarios per sub-check and cause (every one, not a sample). */
  causes: Record<string, Record<string, number>>;
  /** The shrunk example of each sub-check and cause ("key|cause"), with MONEY_SHRINK=all. */
  causeExamples: Record<string, FailureReport & { cause: string; mr: string }>;
  /** Per sub-check: denominators and measured failures. */
  byKey: Record<string, Stats>;
  /** Per sub-check and cause ("key|cause"). */
  categories: Record<string, CategoryStats>;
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
  /** Mean busy time per scenario on one core (all properties, shrinking excluded). */
  perScenarioMs: number;
  model: string;
  errors: string[];
  properties: Record<PropertyName, PropertyTotals>;
  /** Scenarios hitting each coverage item (gen.ts coverageOf). */
  coverage: Record<string, number>;
  /** With RunOptions.saveFailures: shrunk failures, one per property + sub-check + cause. */
  found: FoundFailure[];
  /** Chunks: evaluated now, and taken from the run directory. */
  chunks: { total: number; computed: number; resumed: number };
  /** Shrinks: computed now, and taken from the run directory. */
  shrinks: { total: number; computed: number; resumed: number };
}

export type ShrinkMode = "none" | "first" | "all";

export interface RunOptions {
  from?: number;
  count: number;
  seed: number;
  shards?: number;
  tz?: string;
  properties?: PropertyName[];
  /** Failures kept per property (the first by index; the first is shrunk unless shrinking is off). */
  maxFailures?: number;
  /** "first" (default; true), "all", or "none" (false). */
  shrink?: boolean | ShrinkMode;
  /** Tries per shrink (each one property run on a smaller scenario). Default 120. */
  shrinkTries?: number;
  /** Deprecated: shrinking is bounded by tries (deterministic). Ignored. */
  shrinkBudgetMs?: number;
  /** Deprecated: categories carry the examples. Ignored. */
  fieldExamples?: number;
  /** Shrink every category and keep the shrunk failures for the found/ set (see saveFoundFailures). */
  saveFailures?: boolean;
  /** Deprecated (sampled causes): any value > 0 means shrink every category ("all"). Causes are now worked out for every failing scenario. */
  causeSample?: number;
  /** Checkpoint directory: finished chunks and shrinks are kept there and reused when the same run starts again. */
  runDir?: string;
  /** Scenarios per chunk (default: about a third of a thread's share, at most 1000 with a run directory, 250 without). */
  chunkSize?: number;
  /** Called after each chunk or shrink, for progress lines. */
  onProgress?: (text: string) => void;
}

export const ALL_PROPERTIES: PropertyName[] = ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9", "P10", "P11"];

/** Most found failures kept per property (files already saved included). */
export const MAX_SAVED_PER_PROPERTY = 80;

const DEFAULT_SHRINK_TRIES = 120;

// ---------------------------------------------------------------------------
// Suspected causes. A heuristic on a scenario cut at the failing moment (or
// on a shrunk scenario): a feature still present is a likely cause. Event
// features come first (most specific), then the field. The MR ids are from
// docs/money-rules/bugs.md; "D…" names a decision (README §8).

const CARD_TRACKING_START = "2026-12-01";
const ENTRY_TYPES = new Set(["spend", "cardSpend", "income", "refund", "tickPay", "tickBill", "payRest", "moveToSavings", "takeFromSavings", "cardPayment"]);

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
      templateDays(t.rhythm, day, day).some((d) => cmpDay(d, t.from) >= 0)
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
    [...s.pay, ...s.bills].some((t) => templateDays(t.rhythm, firstOfMonth(s.start.day), dayBeforeStart).some((d) => cmpDay(d, t.from) >= 0));
  // An autopay bill already taken this month, on or before the failing day (MR-70: still counted as due before payday).
  const failDay = f?.moment?.day ?? s.start.day;
  const autopayTaken = s.bills.some(
    (b) => b.autoPay && templateDays(b.rhythm, cmpDay(firstOfMonth(failDay), s.start.day) > 0 ? firstOfMonth(failDay) : s.start.day, failDay).some((d) => cmpDay(d, b.from) >= 0)
  );
  // A template edit counts only where it applies (its month on).
  // ... and only for the figures that show a template's amounts and days
  // directly; elsewhere the edit only shapes the budget (another cause).
  const editApplies =
    ["Exp", "Rcv", "Due", "DueBeforeP", "P", "SaveM"].includes(field) && ev.some((e) => e.body.type === "editTemplate" && failMonth >= e.body.fromMonth);
  const pick = (cause: string, mr: string, why: string) => ({ cause, mr, why });

  // Property-wide causes first where the property is about one thing.
  if (p === "P7") {
    if (field === "before") return pick("graphEarlierDayMoves", "D24 (MR-21)", "a day dragged on the graph pulls down today or a day before it (D24: never)");
    if (field === "dayD" || field === "after") return pick("graphDraggedDay", "D24", "the dragged day or the days after it differ from the purchase made on that day");
    if (field === "dragToday") return pick("graphToday", "E47", "dragging today differs from entering the purchase today");
    return pick("graph", field === "graphShown" ? "MR-60" : "MR-21", "the graph's coming days differ from entering the spend");
  }
  if (p === "P6") return pick(field.startsWith("partner") ? "partnerOrder" : "entryMethod", field.startsWith("partner") ? "MR-15" : "unfiled", "one purchase entered another way changes the numbers");
  if (p === "P8" && field.startsWith("verdict") && f?.actual === "none") return pick("affordNoAnswer", "MR-23", "Can I afford it? gives no answer");
  if (p === "P9") return field === "notBuilt" ? pick("migrationNotBuilt", "D20", "the app has no migration steps M1-M4 or rulesVersion yet") : pick("migration", "D20", "running the migration steps changed stored data or a number");
  if (p === "P10") {
    const at = f?.moment;
    const e = at ? ev.find((x) => cmpMoment(x.enteredAt, at) === 0 && (x.body.type === "delete" || x.body.type === "edit" || ENTRY_TYPES.has(x.body.type))) : undefined;
    const kind = e?.body.type === "delete" ? "Delete" : e?.body.type === "edit" ? "Edit" : "Add";
    return pick(`d22${kind}${field === "modelB" ? "Model" : ""}`, "D22 (MR-25)", `an entry dated before a balance ${kind.toLowerCase()}ed after it moves B or another figure the wrong way`);
  }
  if (p === "P11") {
    const label = f?.field?.split(":")[1] ?? "?";
    return pick(`d19${field === "modelB" ? "Model" : ""}:${label}`, "D19", "a tick of an item due on the balance's day moves B against the D19 table");
  }
  if (p === "P3" && field === "cardPayL") return pick("cardCreditD21", "D21 (MR-29, MR-33)", "a card payment above what was owed, unanswered, is not taken as a card credit (D21)");

  // Round 2 features (decisions D19-D23), by the coverage tags of the
  // scenario up to the failing moment.
  const tags = new Set(coverageOf(s));
  const tagged = (prefix: string) => [...tags].some((t) => t.startsWith(prefix));
  if (field === "H" || field === "cash" || field === "runOut" || field === "Ahead")
    if (!tagged("d19:") || field === "H") return pick("horizonD23", "D23 (class H)", "the protection window: at least one month past payday and every deadline (D23)");
  if (tagged("d22:edit")) return pick("d22Edit", "D22", "an entry edited after a balance it is inside");
  if (tagged("d22:deleteDuplicateAfterBalance") || tagged("d22:deleteAfterBalance")) return pick("d22Delete", "D22 (MR-25)", "an entry deleted after a balance it is inside (class E)");
  if (tagged("d20:v1PhoneBalance")) return pick("v1PhoneBalance", "D20 (P-8)", "a balance saved by a partner's version-1 phone after the migration");
  if (tagged("d20:migratedMidMonth") && failMonth === monthKeyOfDay(s.migratedAt!.day)) return pick("migratedMidMonth", "D20", "the migration month, migrated after its first minute");
  if (tagged("d21:")) {
    if (tagged("d21:paymentAboveVerified") || tagged("d21:paymentWhileCredit")) return pick("cardCreditD21", "D21 (MR-29, MR-33)", "a card payment above the verified debt (D21: a credit unless older debt is confirmed)");
    if (tagged("d21:refund")) return pick("cardRefundD21", "D21", "a refund to the card comes off what is owed first (D21)");
  }
  if (tagged("d19:") && !tagged("d19:setup:")) {
    if ([...tags].some((t) => /^d19:[A-Za-z]+:unanswered$/.test(t))) return pick("d19Unanswered", "D19", "an item due on a balance's day left unanswered (D19 point 4 defaults)");
    if (tagged("d19:wrongAnswer")) return pick("d19WrongAnswer", "D19", "a D19 answer that does not match the real bank");
    if ([...tags].some((t) => /^d19:.*:no$/.test(t))) return pick("d19No", "D19", "an item due on a balance's day answered No (still to come / still due)");
    if ([...tags].some((t) => /^d19:.*:yes$/.test(t))) return pick("d19Yes", "D19", "an item due on a balance's day answered Yes (inside the balance)");
  }
  if (tagged("d19:setup:")) return pick("d19Setup", "D19", "Setup's answers about items due on the setup day");
  if (tagged("d23:yearlyBill") || tagged("d23:quarterlyBill")) return pick("annualBill", "D23", "a yearly or quarterly bill (D23 point 5)");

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

// ---------------------------------------------------------------------------
// Totals and measures.

const emptyStats = (): Stats => ({ checks: 0, failedChecks: 0, scenarios: 0, failScenarios: 0, over: 0, under: 0, neither: 0, overScenarios: 0, underScenarios: 0, amounts: 0, hist: {} });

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
  byKey: {},
  categories: {},
});

const add = (into: Record<string, number>, from: Record<string, number> = {}) => {
  for (const [k, v] of Object.entries(from)) into[k] = (into[k] || 0) + v;
};

const addStats = (a: Stats, b: Stats) => {
  a.checks += b.checks;
  a.failedChecks += b.failedChecks;
  a.scenarios += b.scenarios;
  a.failScenarios += b.failScenarios;
  a.over += b.over;
  a.under += b.under;
  a.neither += b.neither;
  a.overScenarios += b.overScenarios;
  a.underScenarios += b.underScenarios;
  a.amounts += b.amounts;
  add(a.hist, b.hist);
};

/** One scenario's failed checks of one sub-check, into a Stats. */
const addMeasures = (st: Stats, ms: Measure[]) => {
  st.failedChecks += ms.length;
  st.failScenarios += 1;
  let over = false;
  let under = false;
  for (const m of ms) {
    st[m.dir] += 1;
    if (m.dir === "over") over = true;
    if (m.dir === "under") under = true;
    if (m.diff !== null && Number.isFinite(m.diff)) {
      st.amounts += 1;
      const k = String(Math.abs(m.diff));
      st.hist[k] = (st.hist[k] || 0) + 1;
    }
  }
  if (over) st.overScenarios += 1;
  if (under) st.underScenarios += 1;
};

/** max, median and 95th percentile of |difference|, exact (the smallest value with at least that share of failed checks at or below it). */
export const statsSummary = (st: Stats) => {
  const values = Object.entries(st.hist)
    .map(([k, n]) => [Number(k), n] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const total = values.reduce((s, [, n]) => s + n, 0);
  const pct = (p: number) => {
    if (!total) return null;
    const want = Math.ceil(p * total);
    let seen = 0;
    for (const [v, n] of values) {
      seen += n;
      if (seen >= want) return v;
    }
    return values[values.length - 1][0];
  };
  return { amounts: total, max: total ? values[values.length - 1][0] : null, median: pct(0.5), p95: pct(0.95) };
};

const addTotals = (a: PropertyTotals, b: PropertyTotals) => {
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
  for (const [k, by] of Object.entries(b.causes || {})) add((a.causes[k] ||= {}), by);
  for (const [k, st] of Object.entries(b.byKey || {})) addStats((a.byKey[k] ||= emptyStats()), st);
  for (const [k, cb] of Object.entries(b.categories || {})) {
    const ca = a.categories[k];
    if (!ca) {
      a.categories[k] = JSON.parse(JSON.stringify(cb));
      continue;
    }
    addStats(ca, cb);
    ca.notShrunk += cb.notShrunk;
    // The smaller scenario; on a tie the one added first (lower index, earlier zone).
    if (cb.smallest && (!ca.smallest || cb.smallest.size < ca.smallest.size)) ca.smallest = cb.smallest;
  }
  for (const [k, ex] of Object.entries(b.causeExamples || {})) {
    const had = a.causeExamples[k];
    if (!had || (ex.shrunk?.events.length ?? Infinity) < (had.shrunk?.events.length ?? Infinity)) a.causeExamples[k] = ex;
  }
};

/** The scenario as it stood at a failing moment: events entered later and later check days left out. */
const cutAt = (s: Scenario, at?: Moment): Scenario => {
  if (!at) return s;
  const later = new Set(s.events.map((e, i) => (cmpMoment(e.enteredAt, at) > 0 ? i : -1)).filter((i) => i >= 0));
  const cut = later.size ? withoutEvents(s, later) : s;
  return { ...cut, checkDays: s.checkDays.filter((m) => cmpMoment(m, at) <= 0), migrationRuns: s.migrationRuns?.filter((m) => cmpMoment(m, at) <= 0) };
};

/** The cause of a failing sub-check, on the scenario cut at its first failing moment. */
export const causeAt = (p: PropertyName, key: string, s: Scenario, first?: Failure) => causeOf(p, key, cutAt(s, first?.moment), first);

// ---------------------------------------------------------------------------
// Worker side.

interface ChunkTask {
  kind: "chunk";
  seed: number;
  from: number;
  to: number;
  tz: string;
  properties: PropertyName[];
  maxFailures: number;
}

interface ShrinkTask {
  kind: "shrink";
  id: string;
  seed: number;
  index: number;
  tz: string;
  property: PropertyName;
  key: string;
  /** Keep only candidates whose cause stays this one (a category's example). */
  cause?: string;
  tries: number;
}

interface ChunkResult {
  from: number;
  to: number;
  scenarios: number;
  ms: number;
  tzSeen: string;
  model: string;
  errors: string[];
  coverage: Record<string, number>;
  totals: Record<string, PropertyTotals>;
  /** Per property: the first failing scenario and its first failing sub-check. */
  first: Record<string, { index: number; key: string } | undefined>;
}

interface ShrinkResultOut {
  id: string;
  report?: FailureReport;
  causeAfter?: { cause: string; mr: string; why: string };
  status: "shrunk" | "budget" | "lost" | "error";
  note?: string;
}

/**
 * The shrinker's check that a candidate is still a real scenario: it has no
 * more take-outs beyond the savings (D9) than the scenario it came from, and
 * (harness fix-1, gen.ts contractIssues) no more entries naming an
 * occurrence their template does not have when they are made (dropping a
 * template edit could leave a tick of a day the app never offered, #46).
 */
const validFor = (s: Scenario, ctx: Ctx): ((c: Scenario) => boolean) | undefined => {
  const model = ctx.model;
  const issues = contractIssues(s).length;
  const contractOk = (c: Scenario) => contractIssues(c).length <= issues;
  if (!model) return contractOk;
  let base: number;
  try {
    base = takeoutsBeyondSavings(s, model);
  } catch {
    return contractOk;
  }
  return (c: Scenario) => contractOk(c) && takeoutsBeyondSavings(c, model) <= base;
};

const runProperty = (p: PropertyName, s: Scenario, ctx: Ctx, tz: string): PropertyRun => {
  try {
    return PROPERTIES[p](s, ctx);
  } catch (error: any) {
    const f: Failure = { property: p, seed: s.seed, index: s.index, tz, field: "harness", message: `property threw: ${String(error?.stack || error).split("\n").slice(0, 3).join(" | ")}` };
    return { status: "fail", checks: 1, failures: [f], failedFields: { harness: 1 }, checksByKey: { harness: 1 }, measures: [{ key: "harness", field: "harness", diff: null, dir: "neither" }] };
  }
};

let workerModel: Awaited<ReturnType<typeof loadModel>> | undefined;
const modelOnce = async () => (workerModel === undefined ? (workerModel = await loadModel()) : workerModel);

const runChunk = async (job: ChunkTask): Promise<ChunkResult> => {
  const t0 = performance.now();
  const model = await modelOnce();
  const tzSeen = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const ctx: Ctx = { model, tz: job.tz };
  const totals = Object.fromEntries(job.properties.map((p) => [p, emptyTotals()])) as Record<string, PropertyTotals>;
  const first: ChunkResult["first"] = {};
  const errors: string[] = [];
  const coverage: Record<string, number> = {};
  let scenarios = 0;
  for (let index = job.from; index < job.to; index++) {
    let s: Scenario;
    try {
      s = generate(job.seed, index);
    } catch (error: any) {
      errors.push(`generate(${job.seed}, ${index}) threw: ${error?.message || error}`);
      continue;
    }
    scenarios += 1;
    for (const tag of coverageOf(s)) coverage[tag] = (coverage[tag] || 0) + 1;
    for (const p of job.properties) {
      const tot = totals[p];
      const t1 = performance.now();
      const run = runProperty(p, s, ctx, job.tz);
      tot.ms += performance.now() - t1;
      tot.checks += run.checks;
      tot.failedChecks += run.measures?.length ?? (run.status === "fail" ? Math.max(1, run.failures.length) : 0);
      add(tot.fieldMismatches, run.fieldMismatches);
      add(tot.unavailable, run.unavailable);
      for (const f of Object.keys(run.fieldMismatches || {})) tot.fieldScenarios[f] = (tot.fieldScenarios[f] || 0) + 1;
      for (const f of Object.keys(run.failedFields || {})) tot.failedFieldScenarios[f] = (tot.failedFieldScenarios[f] || 0) + 1;
      for (const [k, n] of Object.entries(run.checksByKey || {})) {
        const st = (tot.byKey[k] ||= emptyStats());
        st.checks += n;
        st.scenarios += 1;
      }
      if (run.status === "pass") tot.pass += 1;
      else if (run.status === "skip") {
        tot.skip += 1;
        const reason = run.skipReason || "skipped";
        tot.skipReasons[reason] = (tot.skipReasons[reason] || 0) + 1;
      } else {
        tot.fail += 1;
        const measures = run.measures ?? [];
        const keys = Object.keys(run.failedFields || {});
        for (const key of keys) {
          const ms = measures.filter((m) => m.key === key);
          addMeasures((tot.byKey[key] ||= emptyStats()), ms);
          // Every failing scenario and sub-check gets a cause.
          const firstOfKey = run.failures.find((f) => keyOf(f.field) === key) ?? ({ property: p, seed: s.seed, index, tz: job.tz, field: key, moment: ms[0]?.moment, message: "" } as Failure);
          let c: { cause: string; mr: string; why: string };
          try {
            c = causeAt(p, key, s, firstOfKey);
          } catch (error: any) {
            c = { cause: "unclassified", mr: "unclassified", why: `causeOf threw: ${error?.message || error}` };
          }
          (tot.causes[key] ||= {})[c.cause] = ((tot.causes[key] ||= {})[c.cause] || 0) + 1;
          const ck = `${key}|${c.cause}`;
          const cat = (tot.categories[ck] ||= { ...emptyStats(), key, cause: c.cause, mr: c.mr, why: c.why, smallest: null, notShrunk: 0 });
          cat.scenarios += 1;
          addMeasures(cat, ms);
          const sz = scenarioSize(s);
          if (!cat.smallest || sz < cat.smallest.size) cat.smallest = { index, tz: job.tz, size: sz };
        }
        if (!first[p] && keys.length) first[p] = { index, key: keyOf(run.failures[0]?.field ?? keys[0]) };
        if (tot.failures.length < job.maxFailures && run.failures[0]) tot.failures.push({ ...run.failures[0] });
      }
    }
  }
  return { from: job.from, to: job.to, scenarios, ms: performance.now() - t0, tzSeen, model: model ? "model.ts" : modelLoadError() || "no model", errors, coverage, totals, first };
};

const runShrink = async (task: ShrinkTask): Promise<ShrinkResultOut> => {
  const model = await modelOnce();
  const ctx: Ctx = { model, tz: task.tz };
  const p = task.property;
  const key = task.key;
  try {
    const s = generate(task.seed, task.index);
    const firstFail = (r: PropertyRun) => r.failures.find((f) => keyOf(f.field) === key);
    const stillFails = (candidate: Scenario) => {
      const r = PROPERTIES[p](candidate, ctx);
      if (r.status !== "fail" || !((r.failedFields?.[key] ?? 0) > 0)) return false;
      return !task.cause || causeAt(p, key, candidate, firstFail(r)).cause === task.cause;
    };
    const start = runProperty(p, s, ctx, task.tz);
    const first = firstFail(start) ?? start.failures[0];
    if (!first) return { id: task.id, status: "lost", note: "the scenario no longer fails this sub-check" };
    const result = shrink(s, stillFails, Infinity, validFor(s, ctx), task.tries);
    const again = runProperty(p, result.scenario, ctx, task.tz);
    const sf = firstFail(again) ?? again.failures[0];
    const report: FailureReport = {
      ...first,
      shrunk: result.scenario,
      shrunkFailure: sf,
      shrinkInfo: { steps: result.steps, tries: result.tries, ms: result.ms, timedOut: result.timedOut, events: result.scenario.events.length, checkDays: result.scenario.checkDays.length },
    };
    const causeAfter = causeAt(p, key, result.scenario, sf);
    return { id: task.id, report, causeAfter, status: !sf ? "lost" : result.timedOut ? "budget" : "shrunk" };
  } catch (error: any) {
    return { id: task.id, status: "error", note: String(error?.stack || error).split("\n").slice(0, 3).join(" | ") };
  }
};

if (!isMainThread && workerData?.moneyWorker) {
  parentPort!.on("message", (task: ChunkTask | ShrinkTask | { kind: "exit" }) => {
    if (task.kind === "exit") return process.exit(0);
    (task.kind === "chunk" ? runChunk(task) : runShrink(task)).then(
      (result) => parentPort!.postMessage({ ok: true, result }),
      (error) => parentPort!.postMessage({ ok: false, error: String(error?.stack || error) })
    );
  });
}

// ---------------------------------------------------------------------------
// Main side: a pool of workers in one time zone.

const LOADER = fileURLToPath(new URL("../ts-loader.mjs", import.meta.url));

class Pool {
  private idle: Worker[] = [];
  private queue: { task: any; resolve: (v: any) => void }[] = [];
  private all = new Set<Worker>();
  readonly size: number;
  constructor(size: number) {
    this.size = size;
    for (let i = 0; i < size; i++) this.spawn();
  }
  private spawn() {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { moneyWorker: true },
      execArgv: ["--no-warnings", "--import", LOADER],
      resourceLimits: { maxOldGenerationSizeMb: 2048 },
    });
    this.all.add(worker);
    this.idle.push(worker);
    return worker;
  }
  run<T>(task: any): Promise<{ ok: true; result: T } | { ok: false; error: string }> {
    return new Promise((resolve) => {
      this.queue.push({ task, resolve });
      this.pump();
    });
  }
  private pump() {
    while (this.idle.length && this.queue.length) {
      const worker = this.idle.pop()!;
      const { task, resolve } = this.queue.shift()!;
      let settled = false;
      const done = (v: any, broken: boolean) => {
        if (settled) return;
        settled = true;
        worker.off("message", onMessage);
        worker.off("error", onError);
        worker.off("exit", onExit);
        if (broken) {
          this.all.delete(worker);
          void worker.terminate().catch(() => {});
          this.spawn();
        } else this.idle.push(worker);
        resolve(v);
        this.pump();
      };
      const onMessage = (msg: any) => done(msg.ok ? { ok: true, result: msg.result } : { ok: false, error: msg.error }, false);
      const onError = (error: any) => done({ ok: false, error: String(error?.stack || error) }, true);
      const onExit = (code: number) => done({ ok: false, error: `worker exited with code ${code} before reporting` }, true);
      worker.on("message", onMessage);
      worker.on("error", onError);
      worker.on("exit", onExit);
      worker.postMessage(task);
    }
  }
  async close() {
    await Promise.all([...this.all].map((w) => w.terminate().catch(() => 0)));
  }
}

// ---------------------------------------------------------------------------
// Checkpoints.

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** A hash of the code a run depends on (the app's src/ and tests/money/), so a resumed run never mixes code versions. */
export const codeFingerprint = (): string => {
  const h = createHash("sha1");
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx|js|mjs|json)$/.test(name)) h.update(path.slice(ROOT.length)).update("\0").update(readFileSync(path)).update("\0");
    }
  };
  walk(join(ROOT, "src"));
  for (const name of readdirSync(join(ROOT, "tests/money")).sort()) if (name.endsWith(".ts")) h.update(name).update(readFileSync(join(ROOT, "tests/money", name)));
  h.update(String(process.env.MONEY_GEN_PENDING ?? ""));
  return h.digest("hex").slice(0, 16);
};

const writeAtomic = (path: string, data: string) => {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
};

const readJson = (path: string): any | undefined => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
};

const safeName = (x: string) => x.replace(/[^A-Za-z0-9_@+.=-]/g, "-");

// ---------------------------------------------------------------------------

/** Puts the keys of every object in a fixed order, so equal reports are equal as JSON. */
const canonical = (v: any): any => {
  if (Array.isArray(v)) return v.map(canonical);
  if (!v || typeof v !== "object") return v;
  const out: any = {};
  for (const k of Object.keys(v).sort()) out[k] = canonical(v[k]);
  return out;
};

const shrinkModeOf = (o: RunOptions): ShrinkMode =>
  o.saveFailures || (o.causeSample ?? 0) > 0 ? "all" : o.shrink === false || o.shrink === "none" ? "none" : o.shrink === "all" ? "all" : "first";

/** Runs scenarios [from, from + count) of `seed` in time zone `tz`, over `shards` worker threads, in chunks (checkpointed with runDir). */
export const runScenarios = async (options: RunOptions): Promise<RunReport> => {
  const from = options.from ?? 0;
  const count = options.count;
  const tz = options.tz ?? process.env.TZ ?? "America/New_York";
  const properties = options.properties ?? ALL_PROPERTIES;
  const maxFailures = options.maxFailures ?? 3;
  const mode = shrinkModeOf(options);
  const tries = options.shrinkTries ?? DEFAULT_SHRINK_TRIES;
  const shards = Math.max(1, Math.min(options.shards ?? Math.max(1, availableParallelism() - 1), count || 1));
  // About three chunks per thread (so threads stay busy to the end), at
  // most 1000 scenarios (with a run directory: what a power loss can cost
  // per running thread) or 250 without one.
  let chunkSize = Math.max(1, options.chunkSize ?? Math.min(options.runDir ? 1000 : 250, Math.ceil(count / (shards * 3)) || 1));
  const say = options.onProgress ?? (() => {});
  const t0 = performance.now();

  // The run directory and its manifest.
  let dir: string | undefined;
  if (options.runDir) {
    dir = join(options.runDir, safeName(`seed${options.seed}_${tz}_${from}+${count}`));
    mkdirSync(dir, { recursive: true });
    const had = readJson(join(dir, "manifest.json"));
    // A resumed run keeps the chunks it started with (whatever the threads now).
    if (had?.chunkSize && options.chunkSize === undefined) chunkSize = had.chunkSize;
    const manifest = { version: 2, seed: options.seed, from, count, tz, properties, maxFailures, shrink: mode, shrinkTries: tries, chunkSize, code: codeFingerprint() };
    if (had) {
      const { code: c1, ...a } = had;
      const { code: c2, ...b } = manifest;
      if (JSON.stringify(a) !== JSON.stringify(b))
        throw new Error(`${dir} holds another run (${JSON.stringify(a)}); use another MONEY_RUN_DIR or remove it`);
      if (c1 !== c2 && process.env.MONEY_RESUME_ANY_CODE !== "1")
        throw new Error(`${dir} was started with other code (fingerprint ${c1}, now ${c2}); its chunks would mix code versions. Remove it, or set MONEY_RESUME_ANY_CODE=1 to merge anyway`);
    } else writeAtomic(join(dir, "manifest.json"), JSON.stringify(manifest, null, 1));
  }

  const chunks: { from: number; to: number }[] = [];
  for (let a = from; a < from + count; a += chunkSize) chunks.push({ from: a, to: Math.min(from + count, a + chunkSize) });
  const chunkFile = (c: { from: number; to: number }) => (dir ? join(dir, `chunk-${c.from}-${c.to}.json`) : "");
  const results: (ChunkResult | undefined)[] = chunks.map((c) => (dir ? readJson(chunkFile(c)) : undefined));
  const resumed = results.filter(Boolean).length;
  const errors: string[] = [];

  const previousTz = process.env.TZ;
  process.env.TZ = tz;
  let pool: Pool | undefined;
  const poolOf = () => (pool ||= new Pool(shards));
  try {
    // Phase 1: every chunk not done yet.
    let done = resumed;
    if (resumed) say(`${tz}: ${resumed} of ${chunks.length} chunks taken from ${dir}`);
    await Promise.all(
      chunks.map(async (c, k) => {
        if (results[k]) return;
        const task: ChunkTask = { kind: "chunk", seed: options.seed, from: c.from, to: c.to, tz, properties, maxFailures };
        const r = await poolOf().run<ChunkResult>(task);
        if (!r.ok) {
          errors.push(`chunk ${c.from}-${c.to} (${tz}) crashed: ${r.error}`);
          return;
        }
        results[k] = r.result;
        if (dir) writeAtomic(chunkFile(c), JSON.stringify(r.result));
        done += 1;
        say(`${tz}: chunk ${c.from}-${c.to} done (${done}/${chunks.length}, ${((performance.now() - t0) / 1000).toFixed(0)}s)`);
      })
    );

    // Add the chunks up, in index order.
    const report: RunReport = {
      seed: options.seed,
      from,
      count,
      tz,
      tzSeen: [],
      shards,
      ms: 0,
      perScenarioMs: 0,
      model: "",
      errors,
      properties: Object.fromEntries(properties.map((p) => [p, emptyTotals()])) as Record<PropertyName, PropertyTotals>,
      coverage: {},
      found: [],
      chunks: { total: chunks.length, computed: chunks.length - resumed, resumed },
      shrinks: { total: 0, computed: 0, resumed: 0 },
    };
    let busy = 0;
    let scenarios = 0;
    const firstOf: Partial<Record<PropertyName, { index: number; key: string }>> = {};
    for (const r of results) {
      if (!r) continue;
      busy += r.ms;
      scenarios += r.scenarios;
      if (!report.tzSeen.includes(r.tzSeen)) report.tzSeen.push(r.tzSeen);
      report.model = r.model;
      report.errors.push(...r.errors);
      add(report.coverage, r.coverage);
      for (const p of properties) {
        addTotals(report.properties[p], r.totals[p]);
        if (!firstOf[p] && r.first[p]) firstOf[p] = r.first[p];
      }
    }
    for (const p of properties) report.properties[p].failures = report.properties[p].failures.slice(0, maxFailures);
    report.perScenarioMs = scenarios ? busy / scenarios : 0;

    // Phase 2: shrinking (deterministic; checkpointed too).
    const tasks: ShrinkTask[] = [];
    if (mode !== "none")
      for (const p of properties) {
        const f = firstOf[p];
        if (f) tasks.push({ kind: "shrink", id: safeName(`first_${p}_${f.key}_${f.index}`), seed: options.seed, index: f.index, tz, property: p, key: f.key, tries });
        if (mode === "all")
          for (const cat of Object.values(report.properties[p].categories))
            if (cat.smallest && cat.smallest.tz === tz)
              tasks.push({ kind: "shrink", id: safeName(`cat_${p}_${cat.key}_${cat.cause}_${cat.smallest.index}`), seed: options.seed, index: cat.smallest.index, tz, property: p, key: cat.key, cause: cat.cause, tries });
      }
    const shrinkFile = (t: ShrinkTask) => (dir ? join(dir, `shrink-${t.id}-t${t.tries}.json`) : "");
    const shrunk = new Map<string, ShrinkResultOut>();
    for (const t of tasks) {
      const had = dir ? (readJson(shrinkFile(t)) as ShrinkResultOut | undefined) : undefined;
      if (had) shrunk.set(t.id, had);
    }
    report.shrinks = { total: tasks.length, computed: 0, resumed: shrunk.size };
    let sdone = shrunk.size;
    await Promise.all(
      tasks.map(async (t) => {
        if (shrunk.has(t.id)) return;
        const r = await poolOf().run<ShrinkResultOut>(t);
        const out: ShrinkResultOut = r.ok ? r.result : { id: t.id, status: "error", note: r.error };
        shrunk.set(t.id, out);
        report.shrinks.computed += 1;
        if (dir && out.status !== "error") writeAtomic(shrinkFile(t), JSON.stringify(out));
        sdone += 1;
        say(`${tz}: shrink ${t.property} ${t.key}${t.cause ? ` [${t.cause}]` : ""} ${out.status} (${sdone}/${tasks.length})`);
      })
    );
    for (const t of tasks) {
      const out = shrunk.get(t.id)!;
      const tot = report.properties[t.property];
      if (!t.cause) {
        // The first failure of the property, shrunk.
        const i = tot.failures.findIndex((f) => f.index === t.index);
        if (out.report && i >= 0) tot.failures[i] = { ...tot.failures[i], shrunk: out.report.shrunk, shrunkFailure: out.report.shrunkFailure, shrinkInfo: out.report.shrinkInfo };
        if (out.status === "error") report.errors.push(`shrinking ${t.property}/${t.key} seed ${t.seed} index ${t.index} failed: ${out.note}`);
        continue;
      }
      const cat = tot.categories[`${t.key}|${t.cause}`];
      if (!cat) continue;
      cat.shrink = { status: out.status, ...(out.causeAfter ? { causeAfter: out.causeAfter.cause } : {}), ...(out.note ? { note: out.note } : {}) };
      if (out.report) {
        cat.example = out.report;
        tot.causeExamples[`${t.key}|${t.cause}`] = { ...out.report, cause: t.cause, mr: cat.mr };
        if (options.saveFailures && out.report.shrunk) {
          const sf = out.report.shrunkFailure ?? out.report;
          report.found.push({
            property: t.property,
            field: t.key,
            cause: t.cause,
            mr: cat.mr,
            why: cat.why,
            tz,
            seed: t.seed,
            index: t.index,
            moment: sf.moment,
            expected: sf.expected,
            actual: sf.actual,
            message: sf.message,
            scenario: out.report.shrunk,
            shrinkInfo: out.report.shrinkInfo,
          });
        }
      }
    }
    // What was not shrunk: every failing scenario of a category but its example.
    for (const p of properties)
      for (const cat of Object.values(report.properties[p].categories)) {
        const shrunkHere = cat.example ? 1 : 0;
        cat.notShrunk = cat.scenarios - shrunkHere;
        if (!cat.shrink) cat.shrink = { status: "off", note: mode === "all" ? "smallest example is in another time zone's run" : `MONEY_SHRINK=${mode}` };
      }
    report.ms = performance.now() - t0;
    return canonical(report);
  } finally {
    if (pool) await pool.close();
    if (previousTz === undefined) delete process.env.TZ;
    else process.env.TZ = previousTz;
  }
};

/** Two reports of different zones (or index ranges), added up. */
export const mergeReports = (a: RunReport, b: RunReport): RunReport => {
  const out: RunReport = JSON.parse(JSON.stringify(a));
  out.count += b.count;
  out.ms += b.ms;
  out.tz = `${a.tz} + ${b.tz}`;
  out.tzSeen = [...new Set([...a.tzSeen, ...b.tzSeen])];
  out.errors.push(...b.errors);
  add(out.coverage, b.coverage);
  out.found.push(...b.found);
  out.chunks = { total: a.chunks.total + b.chunks.total, computed: a.chunks.computed + b.chunks.computed, resumed: a.chunks.resumed + b.chunks.resumed };
  out.shrinks = { total: a.shrinks.total + b.shrinks.total, computed: a.shrinks.computed + b.shrinks.computed, resumed: a.shrinks.resumed + b.shrinks.resumed };
  for (const p of Object.keys(b.properties) as PropertyName[]) {
    if (!out.properties[p]) out.properties[p] = emptyTotals();
    const before = out.properties[p].categories;
    addTotals(out.properties[p], b.properties[p]);
    // Each zone shrank its own smallest example of a category: keep the
    // smaller shrunk one (on a tie, the first zone's).
    for (const [k, cb] of Object.entries(b.properties[p].categories)) {
      const ca = before[k];
      if (!ca) continue;
      if (cb.example && (!ca.example || (cb.example.shrinkInfo?.events ?? Infinity) < (ca.example.shrinkInfo?.events ?? Infinity))) {
        ca.example = cb.example;
        ca.shrink = cb.shrink;
      }
      ca.notShrunk = ca.scenarios - (ca.example ? 1 : 0);
    }
  }
  return canonical(out);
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
 * first; a file that already exists is kept as it is, so the set only
 * grows; at most MAX_SAVED_PER_PROPERTY files per property). Returns the
 * files written.
 */
export const saveFoundFailures = (found: FoundFailure[], dir = FOUND_DIR): string[] => {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const existing = new Set(readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "fixed.json"));
  const per: Record<string, number> = {};
  for (const f of existing) {
    const p = f.split("_")[0];
    per[p] = (per[p] || 0) + 1;
  }
  const written: string[] = [];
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

const statLine = (st: Stats) => {
  const m = statsSummary(st);
  return (
    `${st.failedChecks} failed of ${st.checks || "-"} checks, ${st.failScenarios} of ${st.scenarios} scenarios; ` +
    `over ${st.over} / under ${st.under} / neither ${st.neither} checks (scenarios over ${st.overScenarios}, under ${st.underScenarios}); ` +
    `|diff| in minor units over ${m.amounts}: max ${m.max ?? "-"}, median ${m.median ?? "-"}, p95 ${m.p95 ?? "-"}`
  );
};

/** A property's result as text: denominators, per sub-check and per cause measures, first failures with shrunk scenarios. */
export const describeProperty = (p: PropertyName, t: PropertyTotals, withScenarios = true): string => {
  const lines: string[] = [];
  const evaluated = t.pass + t.fail;
  lines.push(`${p}: ${t.pass} pass, ${t.fail} fail, ${t.skip} skip of ${evaluated + t.skip} scenarios (${evaluated} evaluated; ${t.checks} checks, ${t.failedChecks} failed; ${(t.ms / 1000).toFixed(1)}s cpu)`);
  if (Object.keys(t.skipReasons).length) lines.push(`  skipped: ${JSON.stringify(t.skipReasons)}`);
  const keys = Object.entries(t.byKey).filter(([, st]) => st.failedChecks > 0).sort((a, b) => b[1].failScenarios - a[1].failScenarios);
  if (keys.length) {
    lines.push("  per sub-check:");
    for (const [k, st] of keys) lines.push(`    ${k.padEnd(14)} ${statLine(st)}`);
  }
  const cats = Object.values(t.categories).sort((a, b) => b.scenarios - a.scenarios);
  if (cats.length) {
    lines.push("  per sub-check and cause:");
    for (const c of cats)
      lines.push(
        `    ${`${c.key}|${c.cause}`.padEnd(36)} [${c.mr}] ${statLine(c)}; smallest #${c.smallest?.index ?? "-"} (${c.smallest?.tz ?? "-"})` +
          (c.example?.shrinkInfo ? `, shrunk to ${c.example.shrinkInfo.events} events (${c.shrink?.status}${c.shrink?.causeAfter && c.shrink.causeAfter !== c.cause ? `, now ${c.shrink.causeAfter}` : ""})` : `, not shrunk (${c.shrink?.status ?? "off"})`)
      );
  }
  if (Object.keys(t.unavailable).length) lines.push(`  app has no figure (moments): ${JSON.stringify(t.unavailable)}`);
  t.failures.forEach((f, i) => {
    lines.push(
      `  #${i + 1} seed ${f.seed} index ${f.index} tz ${f.tz}: first failing moment ${f.moment ? `${f.moment.day} minute ${f.moment.minute}` : "-"}, field ${f.field ?? "-"}, expected ${show(f.expected)} vs actual ${show(f.actual)}: ${f.message}`
    );
    if (f.shrunk) {
      const sf = f.shrunkFailure;
      lines.push(
        `     shrunk to ${f.shrinkInfo?.events} events / ${f.shrinkInfo?.checkDays} check days in ${f.shrinkInfo?.tries} tries${f.shrinkInfo?.timedOut ? " (tries budget hit)" : ""}` +
          (sf ? `; shrunk failure: ${sf.moment ? `${sf.moment.day} minute ${sf.moment.minute}` : "-"} ${sf.field ?? ""} expected ${show(sf.expected)} vs actual ${show(sf.actual)}: ${sf.message}` : "")
      );
      if (withScenarios) lines.push(`     shrunk scenario: ${JSON.stringify(f.shrunk)}`);
    }
  });
  return lines.join("\n");
};
