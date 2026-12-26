// The properties of the money validation framework, each a function of one
// scenario. Used by the workers (run.ts) and by the shrinker. Every app or
// model call is guarded: a throw becomes a failure, never a crash.
//
//   P1 model self-check      checks M and H (and A, Short, most, SaveHeld
//                            identities) hold in the model; L equals its
//                            README §4.1 definition worked from the ledger
//                            (checkL) and the README §6 identity for L − A
//                            holds (checkSixIdentity)
//   P2 app vs model          every Numbers field, exact, at every check moment
//   P3 app-only invariants   M and H with the app's own numbers; Update
//                            balance to X gives B = X; a purchase of x lowers L
//                            by x; ticking a bill at its amount leaves L as it
//                            was; a card payment leaves L and today's amount
//                            as they were; today's left <= min(L, A);
//                            most = max(0, min(L, A)); add-then-delete leaves
//                            no trace; entry order does not matter
//   P4 sustainability        feasible budgets: spending exactly the app's
//                            amount every day keeps the MODEL's bank >= 0 at
//                            every day end and the committed saving fundable
//   P5 infeasible            when the model's A < 0 the app shows no positive
//                            amount and does show a shortfall
//   P6 entry methods         one purchase via manual / quickAdd / receipt /
//                            applePay / partner gives identical numbers
//   P7 graph                 a tried spend shows what entering it shows
//   P8 afford verdict edges  "Can I afford it?" at price = today's left,
//                            today's left + 1 unit, most, most + 1 unit gives
//                            the README §6 verdict (yes / spread / no), with
//                            the MODEL's most and the APP's today's left
import type { Event, Moment, Numbers, SameDayAnswer, Scenario } from "./types.ts";
import { addDays, cmpDay, cmpMoment, lastOfMonth, momentKey, rhythmDays } from "./days.ts";
import { budgetKindOf, eventRefsOf, scenarioEnd, scenarioFeasible, templateDays, withEventRefs } from "./gen.ts";
import {
  APP_UNAVAILABLE,
  AppReplay,
  appMomentOf,
  appPastDays,
  appNumbersAt,
  appTodayAmount,
  appTriedSpend,
  appVerdict,
  buildAppState,
  buildAppStates,
  prepareApp,
  withBillTicked,
  withCardPayment,
  withPurchase,
} from "./toApp.ts";
import * as toAppModule from "./toApp.ts";
import type { AppSnapshot, GraphDay } from "./toApp.ts";
import { RULES_VERSION } from "../../src/services/migrations.ts";

export interface ModelApi {
  numbersAt(s: Scenario, at: Moment): Numbers;
  /**
   * The model's own check H, computed independently of A (README §3), when
   * it exports one: called as checkH(s, at) when it takes two arguments,
   * else checkH(numbers). Its result is the gap (0 = holds), or an object
   * with a numeric `gap`.
   */
  checkH?: (...args: any[]) => any;
  /**
   * The numbers at a moment together with the model's checkL (L against its
   * README §4.1 definition, from one replay), when the model exports
   * replay, numbersFrom and checkL. The gap is 0 when it holds.
   */
  numbersAndCheckL?: (s: Scenario, at: Moment) => { numbers: Numbers; checkL: number };
  /** README §6: L − A against its terms, as a gap (0 = holds), when the model exports checkSixIdentity. */
  checkSixIdentity?: (n: Numbers) => number;
}

let modelError: string | null = null;
/** The reference model (tests/money/model.ts), or null while it does not exist. */
export const loadModel = async (): Promise<ModelApi | null> => {
  const path = "./model.ts";
  try {
    const mod: any = await import(path);
    const checkH = [mod.checkHIndependent, mod.checkH].find((f) => typeof f === "function");
    const withL =
      typeof mod.replay === "function" && typeof mod.numbersFrom === "function" && typeof mod.checkL === "function"
        ? {
            numbersAndCheckL: (s: Scenario, at: Moment) => {
              const st = mod.replay(s, at);
              const numbers: Numbers = mod.numbersFrom(st);
              return { numbers, checkL: Number(mod.checkL(numbers, st)) };
            },
          }
        : {};
    const six = typeof mod.checkSixIdentity === "function" ? { checkSixIdentity: mod.checkSixIdentity as (n: Numbers) => number } : {};
    if (typeof mod.numbersAt === "function") return { numbersAt: mod.numbersAt, ...(checkH ? { checkH } : {}), ...withL, ...six };
    modelError = "model.ts has no numbersAt export";
  } catch (error: any) {
    modelError =
      error?.code === "ERR_MODULE_NOT_FOUND" && String(error?.message).includes("model.ts")
        ? "model.ts not present (stubbed)"
        : `model.ts failed to load: ${error?.message || error}`;
  }
  return null;
};
export const modelLoadError = () => modelError;

export interface Failure {
  property: string;
  seed: number;
  index: number;
  tz: string;
  moment?: Moment;
  field?: string;
  expected?: unknown;
  actual?: unknown;
  message: string;
}

/**
 * One failed check, measured (harness round 2, item c): the sub-check, the
 * figure, the app's value and the reference's (the model's in P2; in the
 * other properties what the rule says the figure must be), the signed
 * difference app − reference in minor units when both are amounts, and
 * whether the app OVERSTATES the money there is to spend (a higher
 * spendable / L / A / most / today, or a lower Due / C / Short / saving)
 * or UNDERSTATES it. "neither" when the check has no such direction (an
 * identity gap, a day, a model self-check).
 */
export interface Measure {
  key: string;
  field: string;
  moment?: Moment;
  app?: unknown;
  ref?: unknown;
  diff: number | null;
  dir: "over" | "under" | "neither";
}

export interface PropertyRun {
  status: "pass" | "fail" | "skip";
  checks: number;
  failures: Failure[];
  skipReason?: string;
  /** P2: mismatching check moments per field. */
  fieldMismatches?: Record<string, number>;
  /** P2: check moments where the app has no figure while the model has one. */
  unavailable?: Record<string, number>;
  /** Failed checks per sub-check (the field name before any ":"). */
  failedFields?: Record<string, number>;
  /** Checks made per sub-check (the denominator of failedFields). */
  checksByKey?: Record<string, number>;
  /** Every failed check, measured (not capped). */
  measures?: Measure[];
}

export interface Ctx {
  model: ModelApi | null;
  tz: string;
}

export type PropertyName = "P1" | "P2" | "P3" | "P4" | "P5" | "P6" | "P7" | "P8" | "P9" | "P10" | "P11";

export const PROPERTY_TITLES: Record<PropertyName, string> = {
  P1: "P1 model self-check: checks M and H hold in the model",
  P2: "P2 app vs model, exact, per number",
  P3: "P3 app-only invariants",
  P4: "P4 sustainability: spending the app's amount keeps every deadline funded (feasible budgets)",
  P5: "P5 infeasible: no positive amount and a shortfall shown whenever the model's A < 0",
  P6: "P6 entry-method equivalence",
  P7: "P7 graph: a tried spend equals entering the purchase; past days are frozen when a later balance is given",
  P8: "P8 Can I afford it?: the verdict at today's left, +1 unit, most and most + 1 unit follows README §6",
  P9: "P9 migration idempotency: running M1-M4 again writes nothing and changes no number; history, savings and rollover kept (D20, README §10.6)",
  P10: "P10 earlier entries changed after a balance: the typed balance holds and only legitimate figures move (D22)",
  P11: "P11 same-day answers: a pay or bill due on a balance's day is never counted twice (D19)",
};

const MAX_FAILURES = 12;

/** The sub-check a field belongs to: the part before any ":". */
export const keyOf = (field: string | undefined) => String(field ?? "-").split(":")[0];

/**
 * +1: a higher app value means more money shown as there to spend
 * (overstates); −1: a higher app value means less (understates). By the
 * figure's name: a Numbers field, "today", or a P3/P6 sub-check named for one.
 */
const SIGN: Record<string, 1 | -1> = {
  B: 1, Rcv: 1, Exp: 1, R: 1, L: 1, A: 1, most: 1, LB: 1, cash: 1, today: 1, todayLeft: 1, day: 1,
  purchaseL: 1, tickL: 1, cardPayL: 1, cardPayToday: 1, balanceB: 1, dayD: 1, before: 1, after: 1, dragToday: 1,
  Due: -1, DueBeforeP: -1, Ahead: -1, C: -1, Short: -1, SaveM: -1, SaveNow: -1, SaveHeld: -1, SaveBehind: -1, S: -1, U: -1,
};
/** The figure a field names: "addThenDelete:L" -> L, "applePay:today" -> today, "day+3" -> day, "before:day+1" -> before. */
const figureOf = (field: string) => {
  const parts = field.split(":");
  const last = parts.length > 1 && SIGN[parts[parts.length - 1]] ? parts[parts.length - 1] : parts[0];
  return last.replace(/\+\d+$/, "");
};
const amountOf = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : v && typeof v === "object" && typeof (v as any).amount === "number" ? (v as any).amount : null;

/** The default measure of a failed check: app − reference on the figure's amounts, signed by SIGN. */
export const measureOf = (field: string, expected: unknown, actual: unknown): Pick<Measure, "diff" | "dir"> => {
  const fig = figureOf(field);
  const sign = SIGN[fig];
  let a = amountOf(actual);
  let r = amountOf(expected);
  // cash(t): the first differing day's amounts, when it is the same day.
  if (fig === "cash" && (typeof actual !== "object" || typeof expected !== "object" || (actual as any)?.day !== (expected as any)?.day)) a = r = null;
  if (fig === "runOut") {
    // A later run-out day (or none) shows money lasting longer: overstates.
    const rank = (v: unknown) => (v === "overdrawn" ? 0 : v === null ? Infinity : typeof v === "string" && /^\d{4}-/.test(v) ? Date.parse(v) : NaN);
    const d = rank(actual) - rank(expected);
    return { diff: null, dir: Number.isNaN(d) || d === 0 ? "neither" : d > 0 ? "over" : "under" };
  }
  if (a === null || r === null || !sign) return { diff: a !== null && r !== null ? a - r : null, dir: "neither" };
  const diff = a - r;
  return { diff, dir: diff === 0 ? "neither" : diff * sign > 0 ? "over" : "under" };
};

interface CheckOptions {
  /** Keep this failure's details in the (capped) failure list (default true). */
  detail?: boolean;
  /** An explicit measure, for checks whose reference is not a plain amount. */
  measure?: Partial<Pick<Measure, "diff" | "dir" | "app" | "ref">>;
}

class Collector {
  failures: Failure[] = [];
  checks = 0;
  failed = 0;
  failedFields: Record<string, number> = {};
  checksByKey: Record<string, number> = {};
  measures: Measure[] = [];
  readonly property: string;
  readonly s: Scenario;
  readonly ctx: Ctx;
  constructor(property: string, s: Scenario, ctx: Ctx) {
    this.property = property;
    this.s = s;
    this.ctx = ctx;
  }
  check(ok: boolean, f: Omit<Failure, "property" | "seed" | "index" | "tz">, options: CheckOptions = {}) {
    this.checks += 1;
    const key = keyOf(f.field);
    this.checksByKey[key] = (this.checksByKey[key] || 0) + 1;
    if (ok) return;
    this.failed += 1;
    this.failedFields[key] = (this.failedFields[key] || 0) + 1;
    const field = String(f.field ?? "-");
    const m = { ...measureOf(field, f.expected, f.actual), ...(options.measure ?? {}) };
    this.measures.push({ key, field, ...(f.moment ? { moment: f.moment } : {}), app: m.app ?? f.actual, ref: m.ref ?? f.expected, diff: m.diff ?? null, dir: m.dir ?? "neither" });
    if (options.detail !== false && this.failures.length < MAX_FAILURES)
      this.failures.push({ property: this.property, seed: this.s.seed, index: this.s.index, tz: this.ctx.tz, ...f });
  }
  result(extra: Partial<PropertyRun> = {}): PropertyRun {
    return {
      status: this.failed > 0 ? "fail" : "pass",
      checks: this.checks,
      failures: this.failures,
      failedFields: this.failedFields,
      checksByKey: this.checksByKey,
      measures: this.measures,
      ...extra,
    };
  }
}

const skip = (reason: string): PropertyRun => ({ status: "skip", checks: 0, failures: [], skipReason: reason });

const safe = <T>(fn: () => T): { ok: true; value: T } | { ok: false; error: string } => {
  try {
    return { ok: true, value: fn() };
  } catch (error: any) {
    return { ok: false, error: String(error?.stack || error).split("\n").slice(0, 4).join(" | ") };
  }
};

const same = (a: unknown, b: unknown) =>
  (typeof a === "number" && typeof b === "number" && Number.isNaN(a) && Number.isNaN(b)) || a === b;

const isUnavailable = (v: unknown) => v === "n/a" || (typeof v === "number" && Number.isNaN(v));

const SCALAR_FIELDS: (keyof Numbers)[] = [
  "B", "Rcv", "Exp", "Due", "C", "SaveM", "SaveNow", "SaveHeld", "SaveBehind", "S", "R", "L", "P", "H", "DueBeforeP", "Ahead", "A", "Short", "most", "runOut", "U", "LB", "G",
];

/** U and LB (README §3, §10); 0 when a model predates them or the app has no such figure (NaN). */
const uOf = (n: Numbers) => (typeof n.U === "number" && Number.isFinite(n.U) ? n.U : 0);
const lbOf = (n: Numbers) => (typeof n.LB === "number" && Number.isFinite(n.LB) ? n.LB : 0);
/** Check M: B + Exp − (L + Due + SaveM + S + C + U). */
export const gapM = (n: Numbers) => n.B + n.Exp - (n.L + n.Due + n.SaveM + n.S + n.C + uOf(n));
/** Check H: B − (A + DueBeforeP + Ahead + SaveHeld + SaveBehind + max(C,0) + max(S,0) + U − LB) (round 4 decision 3: the unfunded saving is held in A too). */
export const gapH = (n: Numbers) =>
  n.B - (n.A + n.DueBeforeP + n.Ahead + n.SaveHeld + n.SaveBehind + Math.max(n.C, 0) + Math.max(n.S, 0) + uOf(n) - lbOf(n));

/** The model's independent check H at a moment (see ModelApi.checkH), or the README formula on its numbers. */
const modelGapH = (model: ModelApi, s: Scenario, at: Moment, n: Numbers): { gap: number; how: string } => {
  if (!model.checkH) return { gap: gapH(n), how: "README formula on the model's numbers" };
  const v = model.checkH.length >= 2 ? model.checkH(s, at) : model.checkH(n);
  const gap = typeof v === "number" ? v : Number(v?.gap);
  return { gap, how: "the model's checkH" };
};

const finiteAll = (n: Numbers, fields: (keyof Numbers)[]) => fields.every((f) => typeof n[f] === "number" && Number.isFinite(n[f] as number));

// ---------------------------------------------------------------------------
// Shared work per scenario (performance only: every result is what the
// straightforward code gives; harness round 2, docs/money-rules/fixlog-R2-harness.md).
//
// One replay of the scenario serves every property: the states at the check
// days (as buildAppStates(s, s.checkDays) makes them), the state just after
// each Update balance (P3 balanceB), and a copy of the replay just before
// each purchase P6 varies (so each entry method replays only the events from
// that purchase on). The model's numbers at a check day are worked out once
// (P2, P5 and P8 read the same ones). A scenario object is never changed
// once generated (P4 grows its own copy), so the caches are keyed by it.

interface BaseReplay {
  /** Aligned with s.checkDays. */
  states: AppSnapshot[];
  /** Every Update balance, in the order the app takes them: the state right after it. */
  balances: { at: Moment; typed: number; state: AppSnapshot }[];
  /** P6: the replay just before event i is applied, by event index. */
  forks: Map<number, AppReplay>;
  /**
   * P3's variants: the replay at the first position (in the app's order) of
   * an event with index >= F, by F; its position, and that event's moment.
   */
  forksFrom: Map<number, { rp: AppReplay; pos: number; moment: Moment }>;
}

const baseMemo = new WeakMap<Scenario, { ok: true; value: BaseReplay } | { ok: false; error: string }>();

/** A copy of a replay, continuing as scenario `s` (same events up to where it stands). */
const forkReplay = (rp: AppReplay, s: Scenario): AppReplay => {
  const c = Object.create(Object.getPrototypeOf(rp));
  for (const k of Object.keys(rp)) c[k] = k === "s" ? s : structuredClone((rp as any)[k]);
  return c as AppReplay;
};

const baseOf = (s: Scenario) => {
  let hit = baseMemo.get(s);
  if (hit) return hit;
  hit = safe((): BaseReplay => {
    const forkAt = new Set(p6Picks(s).map((p) => p.i));
    const from = [...new Set(p3Variants(s).map((v) => v.first))];
    const rp = new AppReplay(s);
    const states: AppSnapshot[] = new Array(s.checkDays.length);
    const order = s.checkDays.map((m, i) => ({ m, i })).sort((a, b) => cmpMoment(a.m, b.m));
    const balances: BaseReplay["balances"] = [];
    const forks = new Map<number, AppReplay>();
    const forksFrom: BaseReplay["forksFrom"] = new Map();
    let q = 0;
    while (rp.next < rp.order.length) {
      const i = rp.order[rp.next];
      const e = s.events[i];
      const m = appMomentOf(e);
      for (; q < order.length && cmpMoment(m, order[q].m) > 0; q++) states[order[q].i] = rp.snapshot(order[q].m);
      if (forkAt.has(i) && !forks.has(i)) forks.set(i, forkReplay(rp, s));
      for (const f of from) if (i >= f && !forksFrom.has(f)) forksFrom.set(f, { rp: forkReplay(rp, s), pos: rp.next, moment: m });
      rp.step();
      if (e.body.type === "updateBalance") balances.push({ at: e.enteredAt, typed: e.body.typed, state: rp.snapshot(e.enteredAt) });
    }
    for (; q < order.length; q++) states[order[q].i] = rp.snapshot(order[q].m);
    return { states, balances, forks, forksFrom };
  });
  baseMemo.set(s, hit);
  return hit;
};

/** The app's states at the check days (shared by P2, P3, P5, P7, P8). */
const checkStates = (s: Scenario): { ok: true; value: AppSnapshot[] } | { ok: false; error: string } => {
  const b = baseOf(s);
  if (b.ok) return { ok: true, value: b.value.states };
  // The shared replay failed: the plain path, so the failure reads as before.
  return safe(() => buildAppStates(s, s.checkDays));
};

const modelMemo = new WeakMap<Scenario, { model: ModelApi; at: Map<string, { ok: true; value: Numbers } | { ok: false; error: string }> }>();

/** The model's numbers at a check moment of an unchanged scenario, worked out once. */
const modelAt = (model: ModelApi, s: Scenario, at: Moment) => {
  let m = modelMemo.get(s);
  if (!m || m.model !== model) modelMemo.set(s, (m = { model, at: new Map() }));
  const key = momentKey(at);
  let hit = m.at.get(key);
  if (!hit) m.at.set(key, (hit = safe(() => model.numbersAt(s, at))));
  return hit;
};

// ---------------------------------------------------------------------------

/** P1: the model's own numbers satisfy the rules' identities. */
export const P1 = (s: Scenario, ctx: Ctx): PropertyRun => {
  if (!ctx.model) return skip(modelError || "no model");
  const c = new Collector("P1", s, ctx);
  const model = ctx.model;
  for (const at of s.checkDays) {
    const r = safe(() => (model.numbersAndCheckL ? model.numbersAndCheckL(s, at) : { numbers: model.numbersAt(s, at), checkL: undefined }));
    if (!r.ok) {
      c.check(false, { moment: at, field: "model", message: `model threw: ${r.error}` });
      continue;
    }
    const n = r.value.numbers;
    const gapL = r.value.checkL;
    if (gapL !== undefined)
      c.check(gapL === 0, { moment: at, field: "checkL", expected: 0, actual: gapL, message: `L − L from its README §4.1 definition (checkL) = ${gapL}` });
    if (model.checkSixIdentity) {
      const six = safe(() => model.checkSixIdentity!(n));
      if (!six.ok) c.check(false, { moment: at, field: "sixIdentity", message: `model checkSixIdentity threw: ${six.error}` });
      else
        c.check(six.value === 0, {
          moment: at,
          field: "sixIdentity",
          expected: 0,
          actual: six.value,
          message: `README §6: L − A − (Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveHeld − SaveBehind) − min(S, 0) + max(−C, 0) − LB) = ${six.value}`,
        });
    }
    const M = gapM(n);
    c.check(M === 0, { moment: at, field: "checkM", expected: 0, actual: M, message: `B + Exp - (L + Due + SaveM + S + C + U) = ${M}` });
    const H = safe(() => modelGapH(ctx.model!, s, at, n));
    if (!H.ok) c.check(false, { moment: at, field: "checkH", message: `model checkH threw: ${H.error}` });
    else
      c.check(H.value.gap === 0, { moment: at, field: "checkH", expected: 0, actual: H.value.gap, message: `check H by ${H.value.how}: B - (A + DueBeforeP + Ahead + SaveHeld + SaveBehind + C+ + S+ + U - LB) = ${H.value.gap}` });
    c.check(n.Short === Math.max(0, -n.A), { moment: at, field: "Short", expected: Math.max(0, -n.A), actual: n.Short, message: "Short = max(0, -A)" });
    c.check(n.most === Math.max(0, Math.min(n.L, n.A)), { moment: at, field: "most", expected: Math.max(0, Math.min(n.L, n.A)), actual: n.most, message: "most = max(0, min(L, A))" });
    c.check(n.SaveHeld === Math.max(0, n.SaveNow + Math.min(n.S, 0)), {
      moment: at,
      field: "SaveHeld",
      expected: Math.max(0, n.SaveNow + Math.min(n.S, 0)),
      actual: n.SaveHeld,
      message: "SaveHeld = max(0, SaveNow + min(S, 0))",
    });
    // Round 4 decision 3: the unfunded saving is never below zero, and the
    // funded and unfunded parts together never exceed the month's saving.
    c.check(n.SaveBehind >= 0 && n.SaveNow + n.SaveBehind <= n.SaveM, {
      moment: at,
      field: "SaveBehind",
      expected: `0 <= SaveBehind <= SaveM - SaveNow (${n.SaveM - n.SaveNow})`,
      actual: n.SaveBehind,
      message: "0 <= SaveBehind and SaveNow + SaveBehind <= SaveM",
    });
    if (Array.isArray(n.cash) && n.cash.length > 0) {
      const min = Math.min(...n.cash.map((x) => x.amount));
      c.check(min === n.A, { moment: at, field: "A", expected: min, actual: n.A, message: "A = min over t of cash(t)" });
    }
    const ints = SCALAR_FIELDS.filter((f) => typeof n[f] === "number").every((f) => Number.isInteger(n[f] as number));
    c.check(ints, { moment: at, field: "integers", message: "every amount is an integer of minor units" });
  }
  return c.result();
};

/** P2: app vs model, exact, per field. */
export const P2 = (s: Scenario, ctx: Ctx): PropertyRun => {
  if (!ctx.model) return skip(modelError || "no model");
  const c = new Collector("P2", s, ctx);
  const mismatches: Record<string, number> = {};
  const unavailable: Record<string, number> = {};
  const states = checkStates(s);
  if (!states.ok) {
    c.check(false, { field: "app", message: `app replay threw: ${states.error}` });
    return c.result();
  }
  s.checkDays.forEach((at, k) => {
    const model = modelAt(ctx.model!, s, at);
    const app = safe(() => appNumbersAt(states.value[k], at));
    if (!model.ok || !app.ok) {
      c.check(false, { moment: at, field: !model.ok ? "model" : "app", message: `threw: ${!model.ok ? model.error : (app as any).error}` });
      return;
    }
    for (const f of SCALAR_FIELDS) {
      if (APP_UNAVAILABLE.includes(f)) continue;
      const a = app.value[f];
      const m = model.value[f];
      if (m === undefined) continue; // a model that predates the field
      if (isUnavailable(a) && !isUnavailable(m)) {
        unavailable[f] = (unavailable[f] || 0) + 1;
        continue;
      }
      const ok = same(a, m);
      if (!ok) mismatches[f] = (mismatches[f] || 0) + 1;
      // Every mismatching moment is a failed check (measured); the failure
      // list keeps one line per field and scenario (the first moment).
      c.check(ok, { moment: at, field: f, expected: m, actual: a, message: `${f}: model ${String(m)} vs app ${String(a)}` }, { detail: mismatches[f] === 1 });
    }
    // cash(t), day by day (the app reads it from cashInHand; [] when it has none).
    if (!APP_UNAVAILABLE.includes("cash") && Array.isArray(model.value.cash)) {
      const a = app.value.cash;
      const m = model.value.cash;
      if (a.length === 0 && m.length > 0) unavailable.cash = (unavailable.cash || 0) + 1;
      else {
        const ok = JSON.stringify(a) === JSON.stringify(m);
        if (!ok) mismatches.cash = (mismatches.cash || 0) + 1;
        if (!ok) {
          const i = m.findIndex((x, j) => a[j]?.day !== x.day || a[j]?.amount !== x.amount);
          const k = i < 0 ? m.length : i;
          c.check(
            false,
            {
              moment: at,
              field: "cash",
              expected: m[k] ?? `${m.length} days`,
              actual: a[k] ?? `${a.length} days`,
              message: `cash(t): model ${m.length} days vs app ${a.length} days, first difference at day #${k}`,
            },
            { detail: mismatches.cash === 1 }
          );
        } else c.check(true, { moment: at, field: "cash", message: "" });
      }
    }
  });
  return c.result({ fieldMismatches: mismatches, unavailable });
};

/** Picks up to `n` items spread over a list (deterministic). */
const spread = <T>(items: T[], n: number): T[] => {
  if (items.length <= n) return items;
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(items[Math.floor(((i + 0.5) * items.length) / n)]);
  return out;
};

const NUMBER_KEYS: (keyof Numbers)[] = ["B", "Rcv", "Exp", "Due", "C", "SaveM", "SaveNow", "S", "R", "L", "P", "DueBeforeP", "Ahead", "A", "Short"];

const diffNumbers = (a: Numbers, b: Numbers, keys = NUMBER_KEYS) => keys.find((k) => !same(a[k], b[k]));

/** P3: invariants of the app's own numbers. */
export const P3 = (s: Scenario, ctx: Ctx): PropertyRun => {
  const c = new Collector("P3", s, ctx);
  const states = checkStates(s);
  if (!states.ok) {
    c.check(false, { field: "app", message: `app replay threw: ${states.error}` });
    return c.result();
  }
  const nums: (Numbers | null)[] = [];
  s.checkDays.forEach((at, k) => {
    const st = states.value[k];
    const r = safe(() => ({ n: appNumbersAt(st, at), t: appTodayAmount(st, at) }));
    if (!r.ok) {
      c.check(false, { moment: at, field: "app", message: `app threw: ${r.error}` });
      nums.push(null);
      return;
    }
    const { n, t } = r.value;
    nums.push(n);
    if (finiteAll(n, ["B", "Exp", "L", "Due", "SaveM", "S", "C"])) {
      const M = gapM(n);
      c.check(M === 0, { moment: at, field: "checkM", expected: 0, actual: M, message: `app: B + Exp - (L + Due + SaveM + S + C + U) = ${M}` });
    }
    if (finiteAll(n, ["B", "A", "DueBeforeP", "Ahead", "SaveHeld", "SaveBehind", "C", "S"])) {
      const H = gapH(n);
      c.check(H === 0, { moment: at, field: "checkH", expected: 0, actual: H, message: `app: B - (A + DueBeforeP + Ahead + SaveHeld + SaveBehind + C+ + S+ + U - LB) = ${H}` });
    }
    if (t.kind === "today" && Number.isFinite(n.A)) {
      const cap = Math.min(n.L, n.A);
      c.check(t.amount <= cap, { moment: at, field: "todayLeft", expected: `<= ${cap}`, actual: t.amount, message: "today's left <= min(L, A)" }, { measure: { diff: t.amount - cap, dir: "over", ref: cap } });
    }
    if (t.kind === "short" && Number.isFinite(n.A)) {
      // README §4.2: short until payday shows Short = −A; when the month is
      // also over, the deeper shortfall is shown. "Over by" is what L is
      // below zero after this month's saving (into savings first: §4.1).
      const overBy = Math.max(0, -(n.L + n.SaveM));
      const want = -Math.max(n.Short, overBy);
      c.check(t.amount === want, { moment: at, field: "todayLeft", expected: want, actual: t.amount, message: "short until payday shows the deeper of Short and the month's over-by" });
    }
    if (Number.isFinite(n.most) && Number.isFinite(n.A)) {
      const want = Math.max(0, Math.min(n.L, n.A));
      c.check(n.most === want, { moment: at, field: "most", expected: want, actual: n.most, message: "most = max(0, min(L, A))" });
    }
  });

  // Probes at a few moments: purchase, tick, card payment.
  spread(
    s.checkDays.map((at, k) => ({ at, k })),
    3
  ).forEach(({ at, k }) => {
    const st = states.value[k];
    const base = nums[k];
    if (!base) return;
    const x = Math.max(1, 10 ** s.currency.digits * 7 + 3);
    const r1 = safe(() => appNumbersAt(withPurchase(st, at, 0, x), at, { most: false }));
    if (r1.ok)
      c.check(r1.value.L === base.L - x, { moment: at, field: "purchaseL", expected: base.L - x, actual: r1.value.L, message: `a purchase of ${x} lowers L by ${x}` });
    else c.check(false, { moment: at, field: "app", message: `app threw: ${r1.error}` });
    const ticked = safe(() => withBillTicked(st, at));
    if (ticked.ok && ticked.value) {
      const r2 = safe(() => appNumbersAt(ticked.value!.state, at, { most: false }));
      if (r2.ok)
        c.check(r2.value.L === base.L, {
          moment: at,
          field: "tickL",
          expected: base.L,
          actual: r2.value.L,
          message: `ticking a bill at its amount (${ticked.value.amount}) leaves L unchanged`,
        });
    }
    // A card payment is a transfer: up to what is owed it changes neither L
    // nor today's amount. Above it, unanswered (D21 point 3, which replaced
    // D15's "older balance" reading on 2026-12-17): the extra is a card
    // credit, so L still does not change (the payment stays a transfer);
    // today's amount may fall, since A falls by the extra (a credit is not cash).
    const owed = Math.max(base.C, 0);
    const pay = Math.max(1, owed > 0 ? Math.min(owed, x * 3) : x);
    const extra = Math.max(0, pay - owed);
    const r3 = safe(() => {
      const after = withCardPayment(st, at, pay);
      return { n: appNumbersAt(after, at, { most: false }), t: appTodayAmount(after, at), t0: appTodayAmount(st, at) };
    });
    if (r3.ok) {
      c.check(r3.value.n.L === base.L, {
        moment: at,
        field: "cardPayL",
        expected: base.L,
        actual: r3.value.n.L,
        message: extra
          ? `a card payment of ${pay}, ${extra} above what was owed and not answered, is a card credit: L unchanged (D21)`
          : `a card payment of ${pay} leaves L unchanged`,
      });
      if (!extra)
        c.check(same(r3.value.t.amount, r3.value.t0.amount), {
          moment: at,
          field: "cardPayToday",
          expected: r3.value.t0.amount,
          actual: r3.value.t.amount,
          message: `a card payment of ${pay} leaves today's amount unchanged`,
        });
    }
  });

  // Update balance to X gives B = X at that moment.
  const base = baseOf(s);
  const replay = safe(() => {
    if (base.ok) return base.value.balances.map((u) => ({ at: u.at, typed: u.typed, B: appNumbersAt(u.state, u.at, { most: false }).B }));
    const rp = new AppReplay(s);
    const out: { at: Moment; typed: number; B: number }[] = [];
    for (let i = rp.step(); i >= 0; i = rp.step()) {
      const e = s.events[i];
      if (e.body.type !== "updateBalance") continue;
      const n = appNumbersAt(rp.snapshot(e.enteredAt), e.enteredAt, { most: false });
      out.push({ at: e.enteredAt, typed: e.body.typed, B: n.B });
    }
    return out;
  });
  if (replay.ok)
    for (const u of replay.value)
      c.check(u.B === u.typed, { moment: u.at, field: "balanceB", expected: u.typed, actual: u.B, message: "Update balance to X gives B = X" });
  else c.check(false, { field: "app", message: `app threw: ${replay.error}` });

  // Add-then-delete leaves no trace; entry order does not matter.
  const compareVariant = (variant: Scenario, label: string, straddles: (at: Moment) => boolean, first: number) => {
    const vs = safe(() => variantStates(s, variant, first));
    if (!vs.ok) return c.check(false, { field: label, message: `app threw: ${vs.error}` });
    s.checkDays.forEach((at, k) => {
      if (straddles(at) || !nums[k]) return;
      const r = safe(() => ({ n: appNumbersAt(vs.value[k], at, { most: false }), t: appTodayAmount(vs.value[k], at), t0: appTodayAmount(states.value[k], at) }));
      if (!r.ok) return c.check(false, { moment: at, field: label, message: `app threw: ${r.error}` });
      const f = diffNumbers(nums[k]!, r.value.n);
      c.check(!f, { moment: at, field: `${label}:${f}`, expected: f ? nums[k]![f] : undefined, actual: f ? r.value.n[f] : undefined, message: `${label} changes ${f}` });
      c.check(same(r.value.t.amount, r.value.t0.amount), { moment: at, field: `${label}:today`, expected: r.value.t0.amount, actual: r.value.t.amount, message: `${label} changes today's amount` });
    });
  };
  // A take-out the Take out screen refuses (more than the savings at that
  // moment) exists in one path and not the other, so a variant where the
  // count of such take-outs differs is not the same history (path-dependent,
  // H3): it is left out. Only scenarios with a take-out pay for this check.
  const hasTakeout = s.events.some((e) => e.body.type === "takeFromSavings");
  const refused = (x: Scenario) => (ctx.model ? safe(() => takeoutsBeyondSavings(x, ctx.model!)) : { ok: true as const, value: 0 });
  const refusedHere = hasTakeout ? refused(s) : { ok: true as const, value: 0 };
  for (const v of p3Variants(s)) {
    const variant = v.make();
    if (hasTakeout) {
      const r = refused(variant);
      if (!refusedHere.ok || !r.ok || r.value !== refusedHere.value || refusedHere.value > 0) continue;
    }
    compareVariant(variant, v.label, v.straddles, v.first);
  }
  return c.result();
};

const BARRIERS = new Set([
  "updateBalance", "cardSet", "setGoal", "setSavings", "skip", "delete", "wasInBalance", "cardExcessIs",
  "confirmIncome", "payRest", "reimport", "editTemplate", "tickConflictIs", "edit",
]);

/** The event an event points at by index (delete, answers, confirm, re-import), or -1. */
export const refOf = (e: Event): number => ("eventIndex" in e.body ? e.body.eventIndex : -1);

/** Mistake entries and their deletes with no balance (or other barrier) in between, in entry order. */
const deletePairs = (s: Scenario) => {
  const out: { add: number; del: number }[] = [];
  s.events.forEach((e, del) => {
    if (e.body.type !== "delete") return;
    const add = e.body.eventIndex;
    if (add < 0 || add >= del) return;
    const between = s.events.slice(add + 1, del).some((x) => BARRIERS.has(x.body.type) || x.body.type === "tickBill" || x.body.type === "tickPay");
    if (!between) out.push({ add, del });
  });
  return out;
};

/** Adjacent everyday entries made the same day, safe to enter the other way round. */
const swappablePairs = (s: Scenario): [number, number][] => {
  const ok = (e: Event) =>
    (e.body.type === "spend" || e.body.type === "cardSpend" || e.body.type === "income" || e.body.type === "refund") &&
    e.body.method !== "partner" &&
    cmpDay(e.at.day, e.enteredAt.day) === 0;
  const referenced = new Set(s.events.map(refOf).filter((i) => i >= 0));
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < s.events.length; i++) {
    const a = s.events[i];
    const b = s.events[i + 1];
    if (ok(a) && ok(b) && a.enteredAt.day === b.enteredAt.day && !referenced.has(i) && !referenced.has(i + 1) && momentKey(a.enteredAt) !== momentKey(b.enteredAt)) {
      out.push([i, i + 1]);
      i += 1;
    }
  }
  return out.slice(0, 6);
};

/** The events dropped with `drop`: answers and deletes that point at a dropped event go too. */
const droppedWith = (s: Scenario, drop: Set<number>): Set<number> => {
  const all = new Set(drop);
  let grew = true;
  while (grew) {
    grew = false;
    s.events.forEach((e, i) => {
      if (all.has(i)) return;
      if (refOf(e) >= 0 && all.has(refOf(e))) {
        all.add(i);
        grew = true;
      }
    });
  }
  return all;
};

/** The scenario without some events, with index references fixed (references to dropped events are dropped too). */
export const withoutEvents = (s: Scenario, drop: Set<number>): Scenario => {
  const all = droppedWith(s, drop);
  const newIndex = new Map<number, number>();
  let k = 0;
  s.events.forEach((_, i) => {
    if (!all.has(i)) newIndex.set(i, k++);
  });
  // Every reference renumbered, D19 entry answers included (an answer
  // about a dropped entry goes with it: gen.ts withEventRefs).
  const events = s.events
    .map((e, i) => ({ e, i }))
    .filter(({ i }) => !all.has(i))
    .map(({ e }) => (eventRefsOf(e).length ? withEventRefs(e, (j) => newIndex.get(j)) : e));
  return { ...s, events };
};

/**
 * Take-outs larger than the savings the rules let the user take out at that
 * moment (D9: the Savings total, max(S, 0) + SaveHeld, as the model has it
 * with the entries made so far). The app's Take out screen stops these, so
 * a scenario that has them is not a real one. The shrinker uses this to keep
 * shrunk scenarios real: dropping a move or an income can otherwise turn a
 * valid take-out into an impossible one. A take-out that is deleted later is
 * still checked (it was entered).
 */
export const takeoutsBeyondSavings = (s: Scenario, model: ModelApi): number => {
  let n = 0;
  s.events.forEach((e, k) => {
    if (e.body.type !== "takeFromSavings") return;
    const at = cmpMoment(e.at, e.enteredAt) > 0 ? e.at : e.enteredAt;
    const nums = model.numbersAt(withoutEvents(s, new Set([k])), at);
    if (Math.max(nums.S, 0) + nums.SaveHeld < e.body.amount) n += 1;
  });
  return n;
};

/** P4: sustainability for feasible budgets. */
export const P4 = (s: Scenario, ctx: Ctx): PropertyRun => {
  if (!ctx.model) return skip(modelError || "no model");
  if (budgetKindOf(s) !== "feasible") return skip("infeasible budget");
  // A shrunk scenario (fewer templates or months) may no longer be feasible.
  if (!scenarioFeasible(s)) return skip("infeasible budget (after shrinking)");
  const c = new Collector("P4", s, ctx);
  const end = scenarioEnd(s);
  const sim: Scenario = {
    ...s,
    // Setup's ticks stay; everything else is replaced by the plan below.
    events: s.events.filter((e) => (e.body.type === "tickPay" || e.body.type === "tickBill") && cmpMoment(e.enteredAt, s.start) <= 0),
    checkDays: [],
    note: `${s.note || ""}; sim=P4`,
  };
  const base = safe(() => ctx.model!.numbersAt(sim, { day: s.start.day, minute: Math.min(1439, s.start.minute + 1) }));
  if (!base.ok) {
    c.check(false, { field: "model", message: `model threw: ${base.error}` });
    return c.result();
  }
  if (base.value.A < 0) return skip("model's A < 0 at setup: not fundable before any spending");
  const replay = safe(() => {
    const rp = new AppReplay(sim);
    rp.advanceTo(s.start);
    return rp;
  });
  if (!replay.ok) {
    c.check(false, { field: "app", message: `app threw: ${replay.error}` });
    return c.result();
  }
  const rp = replay.value;
  const push = (e: Event) => {
    sim.events.push(e);
    rp.pushed();
  };
  let spent = 0;
  const days: string[] = [];
  for (let d = s.start.day; cmpDay(d, end) <= 0; d = addDays(d, 1)) days.push(d);
  for (const day of days) {
    const first = day === s.start.day;
    const early = (minute: number) => ({ day, minute: first ? Math.min(1439, s.start.minute + minute) : minute });
    // Scheduled pay arrives on its day; bills are paid on their day.
    for (const p of s.pay) {
      if (p.directDeposit || first) continue;
      if (templateDays(p.rhythm, p.from, day).includes(day))
        push({ at: early(60), enteredAt: early(61), body: { type: "tickPay", templateId: p.id, occurrence: day, amount: p.amount, method: "manual" } });
    }
    for (const b of s.bills) {
      if (b.autoPay) continue;
      if (templateDays(b.rhythm, b.from, day).includes(day))
        push({ at: early(62), enteredAt: early(63), body: { type: "tickBill", templateId: b.id, occurrence: day, amount: b.amount, method: "manual" } });
    }
    const readAt = early(first ? 4 : 480);
    const shown = safe(() => appTodayAmount(rp.snapshot(readAt), readAt));
    if (!shown.ok) {
      c.check(false, { moment: readAt, field: "app", message: `app threw: ${shown.error}` });
      return c.result();
    }
    if (shown.value.kind === "today" && shown.value.amount > 0) {
      const at = early(first ? 5 : 481);
      push({ at, enteredAt: at, body: { type: "spend", amount: shown.value.amount, name: "Everyday", category: "Food", method: "manual" } });
      spent += shown.value.amount;
    }
    const close = { day, minute: 1439 };
    const n = safe(() => ctx.model!.numbersAt(sim, close));
    if (!n.ok) {
      c.check(false, { moment: close, field: "model", message: `model threw: ${n.error}` });
      return c.result();
    }
    // Below 0 before any of the app's amounts was spent: the budget is not
    // fundable by the model's reading, which is not the app's doing.
    if (n.value.B < 0 && spent === 0) return skip(`model's bank below 0 on ${day} with nothing spent`);
    c.check(
      n.value.B >= 0,
      { moment: close, field: "B", expected: ">= 0", actual: n.value.B, message: `bank below 0 at the end of ${day} (the app showed ${shown.value.kind === "none" ? "no number" : `${shown.value.kind} ${shown.value.amount}`} that morning; ${spent} spent so far)` },
      // Spending what the app showed overdrew the bank by -B: overstated.
      { measure: { diff: n.value.B, dir: "over", ref: 0 } }
    );
    if (day === lastOfMonth(day) || day === end) {
      const free = n.value.B - n.value.SaveHeld - Math.max(n.value.S, 0) - Math.max(n.value.C, 0);
      c.check(free >= 0, { moment: close, field: "committed", expected: ">= 0", actual: free, message: "the committed saving and the card are not fundable at month end" }, { measure: { diff: free, dir: "over", ref: 0 } });
    }
    if (c.failed > 0) break; // the first failing day is what matters
  }
  return c.result();
};

/** P5: model A < 0 -> the app shows no positive amount and a shortfall. */
export const P5 = (s: Scenario, ctx: Ctx): PropertyRun => {
  if (!ctx.model) return skip(modelError || "no model");
  const c = new Collector("P5", s, ctx);
  const states = checkStates(s);
  if (!states.ok) {
    c.check(false, { field: "app", message: `app replay threw: ${states.error}` });
    return c.result();
  }
  s.checkDays.forEach((at, k) => {
    const model = modelAt(ctx.model!, s, at);
    if (!model.ok) return c.check(false, { moment: at, field: "model", message: `model threw: ${model.error}` });
    if (!(model.value.A < 0)) return;
    const t = safe(() => appTodayAmount(states.value[k], at));
    if (!t.ok) return c.check(false, { moment: at, field: "app", message: `app threw: ${t.error}` });
    const shown = t.value;
    c.check(
      !(shown.amount > 0),
      {
        moment: at,
        field: "todayPositive",
        expected: `<= 0 (model A = ${model.value.A})`,
        actual: shown.amount,
        message: `app shows ${shown.amount} (${shown.kind}) while the model's A is ${model.value.A}`,
      },
      { measure: { diff: shown.amount, dir: "over", ref: 0 } }
    );
    c.check(
      shown.short,
      {
        moment: at,
        field: "noShortfall",
        expected: `shortfall ${-model.value.A}`,
        actual: `${shown.kind} ${shown.amount}`,
        message: `no shortfall shown while the model is short ${-model.value.A}`,
      },
      // The shortfall shown is 0 against the model's −A: overstated by −A.
      { measure: { diff: model.value.A, dir: "over", app: 0, ref: -model.value.A } }
    );
  });
  return c.result();
};

const METHODS = ["manual", "quickAdd", "receipt", "applePay", "partner"] as const;

/**
 * P3's variant scenarios: add-then-delete (the pairs left out) and entry
 * order (same-day pairs entered the other way round). `first` is the
 * lowest event index the variant changes: every event below it is the same
 * in both, and every other event of the variant has an index >= first.
 */
const p3Variants = (s: Scenario) => {
  const out: { label: string; first: number; make: () => Scenario; straddles: (at: Moment) => boolean }[] = [];
  const pairs = deletePairs(s);
  if (pairs.length) {
    const drop = new Set(pairs.flatMap((p) => [p.add, p.del]));
    out.push({
      label: "addThenDelete",
      first: Math.min(...droppedWith(s, drop)),
      make: () => withoutEvents(s, drop),
      straddles: (at) => pairs.some((p) => cmpMoment(s.events[p.add].enteredAt, at) <= 0 && cmpMoment(at, s.events[p.del].enteredAt) < 0),
    });
  }
  const swaps = swappablePairs(s);
  if (swaps.length)
    out.push({
      label: "entryOrder",
      first: Math.min(...swaps.flat()),
      make: () => {
        const variant = { ...s, events: s.events.map((e) => ({ ...e })) };
        for (const [a, b] of swaps) {
          const t = variant.events[a].enteredAt;
          variant.events[a] = { ...variant.events[a], enteredAt: variant.events[b].enteredAt };
          variant.events[b] = { ...variant.events[b], enteredAt: t };
        }
        return variant;
      },
      straddles: (at) =>
        swaps.some(([a, b]) => {
          const lo = cmpMoment(s.events[a].enteredAt, s.events[b].enteredAt) < 0 ? s.events[a].enteredAt : s.events[b].enteredAt;
          const hi = lo === s.events[a].enteredAt ? s.events[b].enteredAt : s.events[a].enteredAt;
          return cmpMoment(lo, at) <= 0 && cmpMoment(at, hi) < 0;
        }),
    });
  return out;
};

/**
 * A P3 variant's states at s's check days. From the shared replay copied at
 * the first event the variant can differ in: the check days before it are
 * the scenario's own states (nothing differs yet), the later ones are
 * replayed from there. Falls back to a whole replay when the variant's
 * order does not start the same way.
 */
const variantStates = (s: Scenario, variant: Scenario, first: number): AppSnapshot[] => {
  const base = baseOf(s);
  const f = base.ok ? base.value.forksFrom.get(first) : undefined;
  if (!base.ok || !f) return buildAppStates(variant, s.checkDays);
  const fresh = new AppReplay(variant);
  for (let k = 0; k < f.pos; k++) if (fresh.order[k] !== f.rp.order[k]) return buildAppStates(variant, s.checkDays);
  const rp = forkReplay(f.rp, variant);
  rp.order = fresh.order;
  prepareApp(variant);
  const order = s.checkDays.map((m, i) => ({ m, i })).sort((a, b) => cmpMoment(a.m, b.m));
  const out: AppSnapshot[] = new Array(s.checkDays.length);
  for (const { m, i } of order) {
    if (cmpMoment(m, f.moment) < 0) {
      out[i] = base.value.states[i];
      continue;
    }
    rp.advanceTo(m);
    out[i] = rp.snapshot(m);
  }
  return out;
};

/** P6's purchases: up to two that nothing else points at (a re-import is only an Apple Pay thing), entered on their own day. */
const p6Picks = (s: Scenario) => {
  const referenced = new Set(s.events.map(refOf).filter((i) => i >= 0));
  return spread(
    s.events
      .map((e, i) => ({ e, i }))
      .filter(({ e, i }) => (e.body.type === "spend" || e.body.type === "cardSpend") && !referenced.has(i) && e.at.day === e.enteredAt.day && cmpMoment(e.at, e.enteredAt) <= 0),
    2
  );
};

/** States at `moments` of `variant`, from a replay copied just before the event the variant changes (as buildAppStates orders them). */
const statesFromFork = (fork: AppReplay, variant: Scenario, moments: Moment[]): AppSnapshot[] => {
  prepareApp(variant);
  const rp = forkReplay(fork, variant);
  const order = moments.map((m, i) => ({ m, i })).sort((a, b) => cmpMoment(a.m, b.m));
  const out: AppSnapshot[] = new Array(moments.length);
  let last: AppSnapshot | undefined;
  for (const { m, i } of order) {
    // The same moment twice: the same state (reads are kept per state object).
    if (last && cmpMoment(last.moment, m) === 0) {
      out[i] = last;
      continue;
    }
    rp.advanceTo(m);
    out[i] = last = rp.snapshot(m);
  }
  return out;
};

/** P6: the same purchase via each entry method gives identical numbers. */
export const P6 = (s: Scenario, ctx: Ctx): PropertyRun => {
  const c = new Collector("P6", s, ctx);
  const picks = p6Picks(s);
  if (!picks.length) return skip("no purchase to vary");
  const base = baseOf(s);
  for (const { e, i } of picks) {
    const afterK = s.checkDays.map((m, k) => (cmpMoment(m, e.enteredAt) >= 0 ? k : -1)).filter((k) => k >= 0);
    const momentsK = [afterK[0], afterK[afterK.length - 1]].filter((k) => k !== undefined);
    const moments = momentsK.map((k) => s.checkDays[k]);
    if (!moments.length) continue;
    const fork = base.ok ? base.value.forks.get(i) : undefined;
    const results = METHODS.map((method) => {
      const variant = { ...s, events: s.events.map((x, j) => (j === i ? { ...x, body: { ...(x.body as any), method } } : x)) };
      return safe(() => {
        // The entry method the scenario has: its own states at the check days.
        // Another: the shared replay copied just before the purchase, and only
        // the events from it on replayed (the same states as a whole replay).
        const states =
          base.ok && (e.body as any).method === method
            ? momentsK.map((k) => base.value.states[k])
            : fork
            ? statesFromFork(fork, variant, moments)
            : buildAppStates(variant, moments);
        return moments.map((at, k) => ({ n: appNumbersAt(states[k], at, { most: false }), t: appTodayAmount(states[k], at) }));
      });
    });
    const ref = results[0];
    if (!ref.ok) {
      c.check(false, { field: "app", message: `app threw: ${ref.error}` });
      continue;
    }
    METHODS.forEach((method, mi) => {
      if (mi === 0) return;
      const r = results[mi];
      if (!r.ok) return c.check(false, { field: `${method}`, message: `app threw: ${r.error}` });
      moments.forEach((at, k) => {
        const f = diffNumbers(ref.value[k].n, r.value[k].n);
        c.check(!f, {
          moment: at,
          field: `${method}:${f}`,
          expected: f ? ref.value[k].n[f] : undefined,
          actual: f ? r.value[k].n[f] : undefined,
          message: `event ${i} entered via ${method} instead of manual changes ${f}`,
        });
        c.check(same(ref.value[k].t.amount, r.value[k].t.amount), {
          moment: at,
          field: `${method}:today`,
          expected: ref.value[k].t.amount,
          actual: r.value[k].t.amount,
          message: `event ${i} entered via ${method} instead of manual changes today's amount`,
        });
      });
    });
  }
  return c.result();
};

/**
 * P7's "graph conditions" (README §5.5: every day on the chart is what Today
 * shows or will show on it, nothing more being entered): the scenario as the
 * app knows it at `at` (events whose app moment is by then, toApp.appMomentOf),
 * with each pay occurrence due after `at` up to `lastDay` that is not a direct
 * deposit, not ticked and not skipped ticked at the start of its day at the
 * template's amount for its month (known template edits applied), the chart
 * counting pay due by a day as arrived on it; and, with `spend`, the tried
 * purchase recorded: a manual spend made at the start of its own day (D24).
 * Graph verification, round 3 D4.
 */
const graphWorld = (s: Scenario, at: Moment, lastDay: string, spend?: { day: string; amount: number }): Scenario => {
  const learnt = s.events.map((e, i) => ({ e, i })).filter(({ e }) => cmpMoment(toAppModule.appMomentOf(e), at) <= 0);
  const gone = new Set(learnt.filter(({ e }) => e.body.type === "delete").map(({ e }) => (e.body as any).eventIndex));
  const live = learnt.filter(({ i }) => !gone.has(i)).map(({ e }) => e);
  const settled = new Set(
    live.filter((e) => e.body.type === "tickPay" || e.body.type === "skip").map((e) => `${(e.body as any).templateId}@${(e.body as any).occurrence}`)
  );
  const edits = live.filter((e) => e.body.type === "editTemplate").sort((a, b) => cmpMoment(a.enteredAt, b.enteredAt));
  const extra: Event[] = [];
  const from = addDays(at.day, 1);
  for (const p of s.pay) {
    if (p.directDeposit) continue;
    for (let m = from.slice(0, 7); m <= lastDay.slice(0, 7); m = addDays(`${m}-28`, 7).slice(0, 7)) {
      let v: { amount: number; rhythm: any } = { amount: p.amount, rhythm: p.rhythm };
      for (const e of edits) {
        const b = e.body as any;
        if (b.templateId !== p.id || b.fromMonth > m) continue;
        v = { amount: b.amount ?? v.amount, rhythm: b.day !== undefined && v.rhythm.kind === "monthly" ? { ...v.rhythm, day: b.day } : v.rhythm };
      }
      const r = v.rhythm;
      if (r.kind === "monthly" && (r.interval ?? 1) > 1) {
        const k = r.interval as number;
        if (((((Number(m.slice(5, 7)) - (r.anchorMonth ?? 1)) % k) + k) % k) !== 0) continue;
      }
      const lo = cmpDay(from, `${m}-01`) > 0 ? from : `${m}-01`;
      const hi = cmpDay(lastDay, lastOfMonth(`${m}-01`)) < 0 ? lastDay : lastOfMonth(`${m}-01`);
      const start = cmpDay(lo, p.from) > 0 ? lo : p.from;
      for (const o of rhythmDays(r, start, hi)) {
        if (o.slice(0, 7) !== m || settled.has(`${p.id}@${o}`)) continue;
        const mm = { day: o, minute: 0 };
        extra.push({ at: mm, enteredAt: mm, body: { type: "tickPay", templateId: p.id, occurrence: o, amount: v.amount, method: "manual" } as any });
      }
    }
  }
  // One-off income entered ahead for a coming day is pay still to come too
  // (README §5.5: "the graph assumes that a pay still to come arrives, and
  // is ticked, on its own day"): confirmed ("Received") at the start of its
  // day, at its amount. Unconfirmed after its day it is overdue in Today
  // (round 4 decision 2), so without this the check compared the graph with
  // a world where it never came (it10's Run A/B P7 forecast/recorded class).
  const confirmed = new Set(live.filter((e) => e.body.type === "confirmIncome").map((e) => (e.body as any).eventIndex));
  learnt.forEach(({ e, i }) => {
    if (gone.has(i) || confirmed.has(i) || e.body.type !== "income") return;
    if (cmpDay(e.at.day, at.day) <= 0 || cmpDay(e.at.day, lastDay) > 0 || cmpDay(e.enteredAt.day, e.at.day) >= 0) return;
    const mm = { day: e.at.day, minute: 0 };
    extra.push({ at: mm, enteredAt: mm, body: { type: "confirmIncome", eventIndex: i, amount: (e.body as any).amount } as any });
  });
  if (spend) {
    const mm = { day: spend.day, minute: 0 };
    extra.push({ at: mm, enteredAt: mm, body: { type: "spend", amount: spend.amount, name: "Tried on the chart", category: "Shopping", method: "manual" } as any });
  }
  // The known events keep their order; each added one goes after those the
  // app learnt by its moment. References (a delete's eventIndex, a D19
  // answer's) are renumbered as withoutEvents does.
  const order = [
    ...learnt.map(({ e, i }) => ({ e, i, key: toAppModule.appMomentOf(e), n: i })),
    ...extra.map((e, k) => ({ e, i: -1, key: e.enteredAt, n: s.events.length + k })),
  ].sort((a, b) => cmpMoment(a.key, b.key) || a.n - b.n);
  const newIndex = new Map<number, number>();
  order.forEach((x, k) => x.i >= 0 && newIndex.set(x.i, k));
  const events = order.map(({ e }) => (eventRefsOf(e).length ? withEventRefs(e, (j) => newIndex.get(j)) : e));
  return { ...s, events };
};

/** Today's number on a day as the chart shows a day (amount in minor units; `short`: short until payday); null when Today shows none. */
const todayShown = (st: AppSnapshot, at: Moment): GraphDay | null => {
  const t = toAppModule.appTodayAmount(st, at);
  return t.kind === "none" || !Number.isFinite(t.amount) ? null : { day: at.day, amount: t.amount, short: t.kind === "short" };
};

/**
 * P7: the graph's tried spend (README §5.5, D24, examples E47 and E80).
 * Dragging day d (d days from today) down by x tries a purchase of x MADE
 * ON DAY d:
 *   - today and every day before d show exactly the graph before the drag
 *     ("before": the user's report, a later day pulled down must never pull
 *     down an earlier one);
 *   - day d shows its amount − x ("dayD"); when x is more than the day's
 *     amount it shows a figure below zero, no deeper than amount − x (over
 *     today, or short until payday);
 *   - each later day ("after"): when x was within day d's amount, the later
 *     days simply carry x less over (amount − x); when it was more, the
 *     overspend is shared over the remaining days, so each later day loses
 *     between nothing and x.
 * Dragging today (d = 0) is the same as entering the purchase today
 * ("dragToday": every day equals the graph with the purchase entered).
 * At half the moments a second drag goes past day d's amount, so both
 * cases are tried.
 */
export const P7 = (s: Scenario, ctx: Ctx): PropertyRun => {
  const c = new Collector("P7", s, ctx);
  const states = checkStates(s);
  if (!states.ok) {
    c.check(false, { field: "app", message: `app replay threw: ${states.error}` });
    return c.result();
  }
  let tried = 0;
  const unit = 10 ** s.currency.digits;
  const show = (g: GraphDay) => `${g.amount}${g.short ? " short" : ""}`;
  spread(
    s.checkDays.map((at, k) => ({ at, k })),
    4
  ).forEach(({ at, k }, n) => {
    const st = states.value[k];
    const base = safe(() => appTriedSpend(st, at));
    if (!base.ok) return c.check(false, { moment: at, field: "app", message: `app threw: ${base.error}` });
    if (!base.value || base.value.length === 0) return;
    const u = base.value;
    const ahead = n % 2 === 0 ? 0 : Math.min(u.length - 1, 1 + (k % Math.max(1, u.length - 1)));
    const x = Math.max(unit, Math.round(Math.abs(u[ahead].amount) * 0.6) || unit * 5);
    if (ahead === 0) {
      // Dragging today = entering the purchase today (E47).
      const r = safe(() => ({ t: appTriedSpend(st, at, { ahead, amount: x }), e: appTriedSpend(withPurchase(st, at, ahead, x), at) }));
      if (!r.ok) return c.check(false, { moment: at, field: "app", message: `app threw: ${r.error}` });
      tried += 1;
      const { t, e } = r.value;
      if (!t || !e) {
        c.check(!t === !e, { moment: at, field: "graphShown", expected: e ? "graph" : "no graph", actual: t ? "graph" : "no graph", message: `tried ${x} today: the graph ${t ? "stays" : "goes"} but entering it ${e ? "keeps" : "removes"} it` });
        return;
      }
      for (let d = 0; d < Math.min(t.length, e.length); d++) {
        const ok = t[d].amount === e[d].amount && t[d].short === e[d].short;
        c.check(ok, {
          moment: { day: t[d].day, minute: 0 },
          field: `dragToday:day+${d}`,
          expected: e[d].amount,
          actual: t[d].amount,
          message: `tried ${x} today (read ${at.day}): day +${d} shows ${show(t[d])}, entering it shows ${show(e[d])}`,
        });
        if (!ok) break;
      }
      return;
    }
    // A drag on a coming day: within day d's amount, and (when the day has
    // money) one past it.
    const drags = [x];
    if (n % 4 === 1 && u[ahead].amount > 0) drags.push(u[ahead].amount + Math.max(unit, Math.round(u[ahead].amount * 0.5)));
    for (const amount of drags) {
      const r = safe(() => appTriedSpend(st, at, { ahead, amount }));
      if (!r.ok) {
        c.check(false, { moment: at, field: "app", message: `app threw: ${r.error}` });
        continue;
      }
      tried += 1;
      const t = r.value;
      if (!t) {
        c.check(false, { moment: at, field: "graphShown", expected: "graph", actual: "no graph", message: `tried ${amount} on day +${ahead}: the graph goes` });
        continue;
      }
      const len = Math.min(t.length, u.length);
      const where = `tried ${amount} on day +${ahead} (read ${at.day})`;
      // Today and the days before d: exactly as before the drag (D24).
      for (let d = 0; d < Math.min(ahead, len); d++) {
        const ok = t[d].amount === u[d].amount && t[d].short === u[d].short;
        c.check(ok, {
          moment: { day: t[d].day, minute: 0 },
          field: `before:day+${d}`,
          expected: u[d].amount,
          actual: t[d].amount,
          message: `${where}: day +${d}, before the dragged day, shows ${show(t[d])} instead of ${show(u[d])} (D24: a day before d never moves)`,
        });
        if (!ok) break;
      }
      if (ahead >= len) continue;
      // Day d (README §5.5, D24, E80).
      const ud = u[ahead].amount;
      const within = amount <= ud;
      const want = ud - amount;
      const dd = t[ahead].amount;
      // The purchase recorded on day d, as the app will have it (see
      // graphWorld): every day checked below must show what Today shows on
      // it then (round 3 D4: "the final graph preview must match the result
      // of recording the identical purchase under identical conditions"),
      // and the graph before the drag what Today shows without it.
      const lastDay = u[len - 1].day;
      const recorded = (days: number[]) => {
        const moments = days.map((d) => ({ day: u[d].day, minute: 0 }));
        const base = buildAppStates(graphWorld(s, at, lastDay), moments);
        const rec = buildAppStates(graphWorld(s, at, lastDay, { day: u[ahead].day, amount }), moments);
        return days.map((d, j) => ({
          d,
          base: todayShown(base[j], moments[j]),
          rec: todayShown(rec[j], moments[j]),
          A: toAppModule.appNumbersAt(rec[j], moments[j], { most: false }).A,
        }));
      };
      // P-5 (round 3, decided 2026-12-21): with no repeating pay the daily
      // amount spreads over the month with each bill in the planning period
      // as a deadline, so a later day may lose less than x (the overspend or
      // a deadline redistributes it); with pay, the rule is as before.
      const noPayday = toAppModule.appNoPayday(st, at);
      // A day that showed the month's figure before the drag ("into your
      // savings by", "over by": below zero but not short) has no day's
      // amount to take x from: after x it shows the deeper of the cash
      // shortfall and the month's over-by beyond the saving (README §4.2,
      // §5.5), which this property cannot work out from the graph alone.
      // It must still show a shortfall (below zero).
      const dayDOk =
        ud < 0 && !u[ahead].short ? dd < 0 : within || ud < 0 ? dd === want : want <= dd && dd <= 0;
      // The days after d: a later day never gains from a spend and never
      // loses more than it (every sum the day is the lowest of goes down by
      // x at most, and a day never shows less than its shortfall); within
      // day d's amount and with pay, exactly x less (E80).
      const afterOk = (d: number) => {
        const lo = u[d].amount - amount;
        const hi = u[d].amount;
        const v = t[d].amount;
        if (u[d].amount < 0 && !u[d].short) return v < 0;
        return within && !noPayday ? v === lo : lo <= v && v <= hi;
      };
      // Which days to replay: day d, the next, the last, and every day the
      // rule's own reading does not settle on its own.
      const pick = new Set<number>([ahead, Math.min(ahead + 1, len - 1), len - 1]);
      if (!dayDOk || (!within && dd === 0)) pick.add(ahead);
      for (let d = ahead + 1; d < len; d++) if (!afterOk(d) || (within && t[d].amount !== u[d].amount - amount)) pick.add(d);
      const rr = safe(() => recorded([...pick].sort((a, b) => a - b)));
      if (!rr.ok) {
        c.check(false, { moment: at, field: "app", message: `${where}: replaying the recorded purchase threw: ${rr.error}` });
        continue;
      }
      const recAt = new Map(rr.value.map((x) => [x.d, x]));
      for (const x of rr.value) {
        const g = t[x.d];
        const gb = u[x.d];
        // The graph before the drag is Today's forecast.
        c.check(!!x.base && x.base.amount === gb.amount && x.base.short === gb.short, {
          moment: { day: gb.day, minute: 0 },
          field: `forecast:day+${x.d}`,
          expected: x.base ? show(x.base) : "no number",
          actual: show(gb),
          message: `the graph read ${at.day} shows ${show(gb)} on day +${x.d}; Today on that day shows ${x.base ? show(x.base) : "no number"}`,
        });
        // The preview is Today once the purchase is recorded.
        c.check(!!x.rec && x.rec.amount === g.amount && x.rec.short === g.short, {
          moment: { day: g.day, minute: 0 },
          field: `recorded:day+${x.d}`,
          expected: x.rec ? show(x.rec) : "no number",
          actual: show(g),
          message: `${where}: day +${x.d} previews ${show(g)}; with the purchase recorded on day +${ahead}, Today shows ${x.rec ? show(x.rec) : "no number"} on it`,
        });
        // Bill deadline protection: a day never shows more than A (README
        // §5.4: today's left <= A), A read with the purchase recorded.
        if (!g.short)
          c.check(g.amount <= Math.max(x.A, 0), {
            moment: { day: g.day, minute: 0 },
            field: `deadline:day+${x.d}`,
            expected: `<= ${Math.max(x.A, 0)}`,
            actual: g.amount,
            message: `${where}: day +${x.d} shows ${show(g)}, more than A ${x.A} once the purchase is recorded`,
          });
      }
      // Day d: as before, except that past the day's amount it may show
      // nothing left (0, short until payday) instead of below zero when
      // nothing is short once the purchase is recorded: the held saving
      // and A took it (README §4.2: spending eats into the saving before
      // anything is short).
      const xd = recAt.get(ahead);
      const absorbed = !within && ud >= 0 && dd === 0 && t[ahead].short && !!xd && xd.A >= 0;
      c.check(
        dayDOk && (dd < 0 || within || ud < 0 || absorbed),
        {
          moment: { day: t[ahead].day, minute: 0 },
          field: "dayD",
          expected: ud < 0 && !u[ahead].short ? "< 0" : within || ud < 0 ? want : `${want} .. -1 (or 0 when nothing is short)`,
          actual: dd,
          message: `${where}: the dragged day showed ${show(u[ahead])}; after ${amount} it shows ${show(t[ahead])}`,
        },
        within || ud < 0 ? {} : { measure: { diff: dd >= 0 ? dd + 1 : dd - want, dir: dd >= 0 ? "over" : "under", ref: dd >= 0 ? -1 : want } }
      );
      for (let d = ahead + 1; d < len; d++) {
        const ok = afterOk(d);
        const lo = u[d].amount - amount;
        c.check(
          ok,
          {
            moment: { day: t[d].day, minute: 0 },
            field: `after:day+${d}`,
            expected: within && !noPayday ? lo : `${lo} .. ${u[d].amount}`,
            actual: t[d].amount,
            message: `${where}: day +${d} shows ${show(t[d])}; ${within && !noPayday ? `within day d's amount it carries ${amount} less: ${lo}` : `it may lose between nothing and ${amount}: ${lo} .. ${u[d].amount}`}`,
          },
          within && !noPayday ? {} : { measure: { diff: t[d].amount > u[d].amount ? t[d].amount - u[d].amount : t[d].amount - lo, dir: t[d].amount > u[d].amount ? "over" : "under", ref: t[d].amount > u[d].amount ? u[d].amount : lo } }
        );
        if (!ok) break;
      }
    }
  });
  const frozen = pastDaysFrozen(s, c);
  if (!tried && !frozen) return skip("no graph at the check moments");
  return c.result();
};

/**
 * P7 "frozen" (README §5.5: past days are frozen as shown; MR-42, MR-48;
 * six-checks SC-1): a balance given after an earlier one of the same month
 * changes no figure the calendar shows for a day before its own (the 1st,
 * each earlier balance's day, the day before), read just before and just
 * after it at its moment. At most two balances per scenario. Returns the
 * number of balances checked.
 */
const pastDaysFrozen = (s: Scenario, c: Collector): number => {
  const bals = s.events.map((e, i) => ({ e, i })).filter(({ e }) => isV2Balance(s, e));
  const month = (m: Moment) => m.day.slice(0, 7);
  const picks = bals
    .map(({ e, i }) => ({
      i,
      at: e.enteredAt,
      earlier: bals.filter(({ e: x, i: j }) => j !== i && month(x.enteredAt) === month(e.enteredAt) && cmpMoment(x.enteredAt, e.enteredAt) < 0 && !deletedBy(s, j, e.enteredAt)),
    }))
    .filter((x) => x.earlier.length && !x.at.day.endsWith("-01"));
  const chosen = spread(picks, 2);
  if (!chosen.length) return 0;
  const around = safe(() => aroundEvents(s, chosen.map((x) => x.i)));
  for (const { i, at, earlier } of chosen) {
    const r = safe(() => {
      if (!around.ok) throw new Error(around.error);
      const ba = around.value.get(i);
      if (!ba) throw new Error("event not replayed");
      const days = [...new Set([`${month(at)}-01`, ...earlier.map(({ e }) => e.enteredAt.day), addDays(at.day, -1)])].filter((d) => cmpDay(d, at.day) < 0).sort();
      return { before: appPastDays(ba.before, at, days), after: appPastDays(ba.after, at, days) };
    });
    if (!r.ok) {
      c.check(false, { moment: at, field: "app", message: `app threw: ${r.error}` });
      continue;
    }
    r.value.before.forEach((b, k) => {
      const a = r.value.after[k];
      const x = JSON.stringify(b);
      const y = JSON.stringify(a);
      c.check(x === y, { moment: at, field: "frozen", expected: b, actual: a, message: `the balance of event ${i} changed ${b.day} on the calendar: ${x} -> ${y} (README §5.5: past days are frozen)` }, { measure: { diff: a.allowance !== null && b.allowance !== null ? a.allowance - b.allowance : null, dir: "neither" } });
    });
  }
  return chosen.length;
};

/**
 * P8: "Can I afford it?" verdict edges (README §6). With most from the
 * MODEL and today's left from the APP (what Today shows; 0 when it shows no
 * amount for today):
 *   price <= min(today's left, most)  -> "today" ("Yes")
 *   price <= most                     -> "spread" ("Yes, if you go easier")
 *   otherwise                         -> "no" ("Not right now")
 * Tried at price = today's left, today's left + 1 unit, most, most + 1 unit
 * (prices above 0 only), at two check moments. "none" is the app giving no
 * answer at all (MR-23).
 */
export const P8 = (s: Scenario, ctx: Ctx): PropertyRun => {
  if (!ctx.model) return skip(modelError || "no model");
  const c = new Collector("P8", s, ctx);
  const states = checkStates(s);
  if (!states.ok) {
    c.check(false, { field: "app", message: `app replay threw: ${states.error}` });
    return c.result();
  }
  spread(
    s.checkDays.map((at, k) => ({ at, k })),
    2
  ).forEach(({ at, k }) => {
    const model = modelAt(ctx.model!, s, at);
    if (!model.ok) return c.check(false, { moment: at, field: "model", message: `model threw: ${model.error}` });
    const st = states.value[k];
    const shown = safe(() => appTodayAmount(st, at));
    if (!shown.ok) return c.check(false, { moment: at, field: "app", message: `app threw: ${shown.error}` });
    const most = model.value.most;
    const todayLeft = shown.value.kind === "today" ? Math.max(0, shown.value.amount) : 0;
    const seen = new Set<number>();
    for (const [label, price] of [
      ["todayLeft", todayLeft],
      ["todayLeft+1", todayLeft + 1],
      ["most", most],
      ["most+1", most + 1],
    ] as [string, number][]) {
      if (!(price > 0) || seen.has(price)) continue;
      seen.add(price);
      const expected = price <= Math.min(todayLeft, most) ? "today" : price <= most ? "spread" : "no";
      const actual = safe(() => appVerdict(st, at, price));
      if (!actual.ok) {
        c.check(false, { moment: at, field: "app", message: `app threw: ${actual.error}` });
        continue;
      }
      // A more generous verdict than §6 gives overstates; "none" (no answer) is neither.
      const rank = { no: 0, spread: 1, today: 2 } as Record<string, number>;
      const d = actual.value in rank ? rank[actual.value] - rank[expected] : NaN;
      c.check(
        actual.value === expected,
        {
          moment: at,
          field: `verdict@${label}`,
          expected,
          actual: actual.value,
          message: `price ${price} (${label}; today's left ${todayLeft} shown as ${shown.value.kind}, model most ${most}): app says ${actual.value}, README §6 says ${expected}`,
        },
        { measure: { diff: null, dir: Number.isNaN(d) || d === 0 ? "neither" : d > 0 ? "over" : "under" } }
      );
    }
  });
  return c.result();
};

// ---------------------------------------------------------------------------
// Round 2 properties (D19, D20, D22). Each is written from the README; where
// the app has no such feature yet the property FAILS (a todo in npm test,
// MONEY_STRICT=1 makes it fail): it is never skipped for that reason.

/** Fields compared before and after one change (P10) or a migration run (P9). */
const DELTA_FIELDS: (keyof Numbers)[] = ["B", "Rcv", "Exp", "Due", "C", "SaveM", "SaveNow", "SaveHeld", "SaveBehind", "S", "R", "L", "DueBeforeP", "Ahead", "A", "Short", "U", "LB"];

/** The moment just before a moment (one minute earlier). */
const minuteBefore = (m: Moment): Moment => (m.minute > 0 ? { day: m.day, minute: m.minute - 1 } : { day: addDays(m.day, -1), minute: 1439 });

/** When version 2 first opened the budget (README §11): migratedAt, or the first minute of rolloverFrom's month; null for a budget made by version 2. */
export const migrationMomentOf = (s: Scenario): Moment | null =>
  s.rolloverFrom && s.rolloverFrom > s.start.day.slice(0, 7) ? s.migratedAt ?? { day: `${s.rolloverFrom}-01`, minute: 0 } : null;

/** A balance given in rules version 2 (Setup of a new budget, or an Update balance at or after the migration, not from a version-1 phone). */
const isV2Balance = (s: Scenario, e: Event) => {
  const mig = migrationMomentOf(s);
  return e.body.type === "updateBalance" && !e.body.v1Phone && (!mig || cmpMoment(e.enteredAt, mig) >= 0);
};

/** The stored data of a state, as one comparable text (what a migration may write). */
const storedOf = (st: AppSnapshot) => JSON.stringify({ transactions: st.transactions, recurring: st.recurringTransactions, plan: st.plan });

/** The app's migration steps M1-M4 (README §10.2), when the adapter has them: toApp.ts `appMigrate(state, at)`. */
const appMigrateOf = (): ((st: AppSnapshot, at: Moment) => AppSnapshot) | null => {
  const f = (toAppModule as any).appMigrate;
  return typeof f === "function" ? f : null;
};

/**
 * P9: migration idempotency (D20 points 2 and 8, README §10.1, §10.5, §10.6).
 * On a legacy budget, at the migration moment: running M1-M4 on the stored
 * data gives rules version 2, overwrites no existing entry's amount, date,
 * type or category, and keeps B, S and R (B up to the migration; S and R
 * are the legacy months' savings and Behind); running them a second time
 * writes nothing and never lowers the version. At each later run
 * (Scenario.migrationRuns, legacy or new budget) the steps write nothing
 * and no number changes. The model's numbers do not depend on the runs.
 * Not built in the app yet (no M1-M4, no rulesVersion): the property fails
 * with "notBuilt" on every scenario that has a migration or a run.
 */
export const P9 = (s: Scenario, ctx: Ctx): PropertyRun => {
  const mig = migrationMomentOf(s);
  const runs = s.migrationRuns ?? [];
  if (!mig && !runs.length) return skip("no migration and no migration run in this scenario (a new budget never rerun)");
  const c = new Collector("P9", s, ctx);
  // The model: a run changes nothing (README §11: no event, no logic).
  if (ctx.model && runs.length) {
    const without = { ...s, migrationRuns: [] };
    for (const at of runs) {
      const a = safe(() => ctx.model!.numbersAt(s, at));
      const b = safe(() => ctx.model!.numbersAt(without, at));
      if (!a.ok || !b.ok) {
        c.check(false, { moment: at, field: "model", message: `model threw: ${!a.ok ? a.error : (b as any).error}` });
        continue;
      }
      const f = diffNumbers(a.value, b.value, DELTA_FIELDS);
      c.check(!f, { moment: at, field: `model:${f}`, expected: f ? b.value[f] : undefined, actual: f ? a.value[f] : undefined, message: `the model's ${f} depends on a migration run` }, { measure: { dir: "neither" } });
    }
  }
  const migrate = appMigrateOf();
  if (!migrate) {
    c.check(false, {
      moment: mig ?? runs[0],
      field: "notBuilt",
      expected: "M1-M4 and rulesVersion (README §10.2, §11)",
      actual: "none",
      message: "the app has no migration steps or rulesVersion yet (toApp.ts exports no appMigrate): D20 idempotency cannot hold",
    });
    return c.result();
  }
  const versionOf = (st: AppSnapshot) => Number((st.plan as any)?.rulesVersion ?? 1);
  const sameEntry = (a: any, b: any) => a.amount === b.amount && a.date === b.date && a.type === b.type && a.category === b.category;
  if (mig) {
    const r = safe(() => {
      const before = buildAppState(s, minuteBefore(mig));
      const once = migrate(before, mig);
      const twice = migrate(once, mig);
      return { before, once, twice, n0: appNumbersAt(before, mig, { most: false }), n1: appNumbersAt(once, mig, { most: false }) };
    });
    if (!r.ok) c.check(false, { moment: mig, field: "app", message: `app threw: ${r.error}` });
    else {
      const { before, once, twice, n0, n1 } = r.value;
      // The app's current rules version (3 since Part D2, 2026-12-21: step M5; test-changes D2-6).
      c.check(versionOf(once) === RULES_VERSION, { moment: mig, field: "version", expected: RULES_VERSION, actual: versionOf(once), message: "rulesVersion after M1-M5" }, { measure: { dir: "neither" } });
      c.check(versionOf(twice) >= versionOf(once) && versionOf(once) >= versionOf(before), { moment: mig, field: "version", expected: "never lowered", actual: `${versionOf(before)} -> ${versionOf(once)} -> ${versionOf(twice)}`, message: "rulesVersion is never lowered" }, { measure: { dir: "neither" } });
      c.check(storedOf(once) === storedOf(twice), { moment: mig, field: "idempotent", expected: "nothing written", actual: "written", message: "running M1-M4 a second time wrote to the stored data (README §10.6)" }, { measure: { dir: "neither" } });
      // README §10.6: "an interrupted run is finished by the next one" (each
      // entry is its own database write): cut off half-way, then run again,
      // the stored data is what one whole run stores (six-checks SC-6).
      const cutOf = (toAppModule as any).appMigrateCut as ((st: AppSnapshot, at: Moment, k: number) => { state: AppSnapshot; total: number }) | undefined;
      if (cutOf) {
        const total = cutOf(before, mig, 0).total;
        for (const k of [...new Set([1, Math.floor(total / 2)])].filter((x) => x > 0 && x < total)) {
          const resumed = migrate(cutOf(before, mig, k).state, mig);
          c.check(storedOf(resumed) === storedOf(once), { moment: mig, field: "interrupted", expected: "one whole run", actual: `cut after ${k} of ${total} writes, then run again: other stored data`, message: `the migration cut off after ${k} of ${total} writes and run again stored other data than one whole run (README §10.6)` }, { measure: { dir: "neither" } });
        }
      }
      const byId = new Map(once.transactions.map((t: any) => [String(t.id), t]));
      const changed = before.transactions.filter((t: any) => !byId.has(String(t.id)) || !sameEntry(t, byId.get(String(t.id))));
      c.check(changed.length === 0, { moment: mig, field: "entries", expected: 0, actual: changed.length, message: `the migration removed or overwrote ${changed.length} existing entries (README §10.1)` }, { measure: { dir: "neither" } });
      // README §10.5 as the user's legacy-balance decision of 2026-12-21 reads
      // it (round 3 D3; test-changes D3-4): at the update B is the reconciled
      // balance and the verified facts (money in marked after a released-app
      // balance, unanswered, inside it; answered "No" on the update-day
      // question, on top of it, which is the released app's own figure), and
      // S and R from the legacy months follow from that. Not loosened: the
      // reference is still the model at the update moment, field by field. The
      // version-2 code reading the data before M1-M4 (n0) is not that app (it
      // reads unanswered entries with the D7/D19 defaults, where the released
      // app counted them as M3 records), so the reference is the model at the
      // migration moment (its figures do not depend on the migration run; it
      // reads version-1 balances with M3's readings and legacy months by
      // §10.3; a minute earlier can be the month before, fix-migrate NEEDS 4).
      const ref = ctx.model ? safe(() => ctx.model!.numbersAt(s, mig)) : null;
      if (ref && !ref.ok) c.check(false, { moment: mig, field: "model", message: `model threw: ${ref.error}` });
      else if (ref)
        for (const f of ["B", "S", "R"] as const)
          c.check(same(ref.value[f], n1[f]), { moment: mig, field: `history:${f}`, expected: ref.value[f], actual: n1[f], message: `${f} after the migration differs from the figure at the update (README §10.5 with the legacy-balance decision: the reconciled balance and the verified facts; reference: the model at the update moment)` });
      void n0;
    }
  }
  for (const at of runs) {
    const r = safe(() => {
      const st = buildAppState(s, at);
      const again = migrate(st, at);
      return { st, again, n0: appNumbersAt(st, at, { most: false }), n1: appNumbersAt(again, at, { most: false }) };
    });
    if (!r.ok) {
      c.check(false, { moment: at, field: "app", message: `app threw: ${r.error}` });
      continue;
    }
    const { st, again, n0, n1 } = r.value;
    c.check(storedOf(st) === storedOf(again), { moment: at, field: "rerun", expected: "nothing written", actual: "written", message: `running the steps again at ${momentKey(at)} wrote to the stored data` }, { measure: { dir: "neither" } });
    c.check(versionOf(again) >= versionOf(st), { moment: at, field: "version", expected: `>= ${versionOf(st)}`, actual: versionOf(again), message: "rulesVersion lowered by a run" }, { measure: { dir: "neither" } });
    const f = diffNumbers(n0, n1, DELTA_FIELDS);
    c.check(!f, { moment: at, field: `rerunNumbers:${f}`, expected: f ? n0[f] : undefined, actual: f ? n1[f] : undefined, message: `a migration run changed ${f}` });
  }
  return c.result();
};

/** The kinds of entry an earlier change (D22) can be about. */
const ENTRY_KINDS = new Set(["spend", "cardSpend", "income", "refund", "tickPay", "tickBill", "payRest", "moveToSavings", "takeFromSavings", "cardPayment"]);

/** Another event entered in the same minute (the readings are per minute, so such a change is not isolated). */
const sharesMinute = (s: Scenario, i: number) => {
  const m = appMomentOf(s.events[i]);
  return s.events.some((e, j) => j !== i && cmpMoment(appMomentOf(e), m) === 0);
};

/** Event j (an entry or a balance) was deleted by a delete entered before moment m. */
const deletedBy = (s: Scenario, j: number, m: Moment) =>
  s.events.some((x) => x.body.type === "delete" && x.body.eventIndex === j && cmpMoment(x.enteredAt, m) < 0);

const aroundMemo = new WeakMap<Scenario, Map<number, { before: AppSnapshot; after: AppSnapshot }>>();

/**
 * The app's states just before and just after each of the events `wanted`
 * (read at the event's own moment), from one replay of the scenario.
 */
const aroundEvents = (s: Scenario, wanted: number[]) => {
  let out = aroundMemo.get(s);
  if (out && wanted.every((i) => out!.has(i))) return out;
  out = new Map();
  const want = new Set(wanted);
  const rp = new AppReplay(s);
  while (rp.next < rp.order.length && want.size) {
    const i = rp.order[rp.next];
    if (!want.has(i)) {
      rp.step();
      continue;
    }
    const at = s.events[i].enteredAt;
    const before = rp.snapshot(at);
    rp.step();
    out.set(i, { before, after: rp.snapshot(at) });
    want.delete(i);
  }
  aroundMemo.set(s, out);
  return out;
};

/** The model's numbers with and without event i, at its moment. */
const modelAround = (model: ModelApi, s: Scenario, i: number) => {
  const at = s.events[i].enteredAt;
  return { before: model.numbersAt(withoutEvents(s, new Set([i])), at), after: model.numbersAt(s, at) };
};

/**
 * P10 (D22): a change to an entry dated before a reconciled balance. For
 * each delete or edit (entered after a version-2 balance K) of an entry
 * made before K with its money moment at or before K's: B does not move,
 * in the app and in the model (K stays authoritative; correction(K) takes
 * the opposite amount). For each such change, and for each entry added
 * after K for a moment at or before K's (D7's cautious default, which D22
 * keeps), every other figure moves in the app exactly as it moves in the
 * model ("delta:<field>": only legitimate figures change, by the
 * legitimate amount). Changes that share their minute with another event
 * are left out (readings are per minute); at most 6 per scenario.
 */
export const P10 = (s: Scenario, ctx: Ctx): PropertyRun => {
  const balances = s.events.map((e, i) => ({ e, i })).filter(({ e }) => isV2Balance(s, e));
  // A balance deleted before a change is no longer a reconciled balance (D22
  // speaks of the most recent reconciled balance): it governs nothing then.
  const latestBefore = (m: Moment) => [...balances].reverse().find(({ e, i }) => cmpMoment(e.enteredAt, m) < 0 && !deletedBy(s, i, m));
  const moneyMoment = (e: Event): Moment =>
    e.body.type === "tickPay" || e.body.type === "tickBill" || e.body.type === "payRest"
      ? cmpDay(e.body.occurrence, e.at.day) < 0 ? { day: e.body.occurrence, minute: 0 } : e.at
      : e.at;
  const cases: { i: number; kind: "delete" | "edit" | "add"; K: number }[] = [];
  s.events.forEach((e, i) => {
    const K = latestBefore(e.enteredAt);
    if (!K) return;
    const tau = K.e.enteredAt;
    if (e.body.type === "delete" || e.body.type === "edit") {
      const t = s.events[e.body.eventIndex];
      if (!t || !ENTRY_KINDS.has(t.body.type)) return;
      if (cmpMoment(t.enteredAt, tau) < 0 && cmpMoment(moneyMoment(t), tau) <= 0) cases.push({ i, kind: e.body.type, K: K.i });
    } else if (ENTRY_KINDS.has(e.body.type) && cmpMoment(moneyMoment(e), tau) <= 0 && cmpMoment(e.enteredAt, s.start) > 0) cases.push({ i, kind: "add", K: K.i });
  });
  const picked = spread(cases.filter((x) => !sharesMinute(s, x.i)), 6);
  if (!picked.length) return skip(cases.length ? "every change dated before a balance shares its minute with another entry" : "no entry added, edited or deleted after a version-2 balance for a moment before it");
  const c = new Collector("P10", s, ctx);
  const around = safe(() => aroundEvents(s, picked.map((x) => x.i)));
  for (const { i, kind, K } of picked) {
    const at = s.events[i].enteredAt;
    const app = safe(() => {
      if (!around.ok) throw new Error(around.error);
      const r = around.value.get(i);
      return r && { before: appNumbersAt(r.before, at, { most: false }), after: appNumbersAt(r.after, at, { most: false }) };
    });
    if (!app.ok || !app.value) {
      c.check(false, { moment: at, field: "app", message: `app threw: ${app.ok ? "event not replayed" : app.error}` });
      continue;
    }
    const a = app.value;
    const what = `${kind} (event ${i}) after the balance of event ${K}`;
    if (kind !== "add")
      c.check(a.after.B === a.before.B, { moment: at, field: "B", expected: a.before.B, actual: a.after.B, message: `${what} moved B from ${a.before.B} to ${a.after.B} (D22: the typed balance stays authoritative)` });
    if (!ctx.model) continue;
    const m = safe(() => modelAround(ctx.model!, s, i));
    if (!m.ok) {
      c.check(false, { moment: at, field: "model", message: `model threw: ${m.error}` });
      continue;
    }
    if (kind !== "add")
      c.check(m.value.after.B === m.value.before.B, { moment: at, field: "modelB", expected: m.value.before.B, actual: m.value.after.B, message: `the model moved B on ${what}` }, { measure: { dir: "neither" } });
    for (const f of DELTA_FIELDS) {
      const da = (a.after[f] as number) - (a.before[f] as number);
      const dm = (m.value.after[f] as number) - (m.value.before[f] as number);
      if (!Number.isFinite(dm)) continue;
      c.check(
        same(da, dm),
        { moment: at, field: `delta:${f}`, expected: dm, actual: da, message: `${what}: ${f} moved by ${da} in the app, by ${dm} in the model` },
        { detail: true }
      );
    }
  }
  return c.result();
};

/**
 * P11 (D19 points 2, 4 and 5): a pay or bill due on a version-2 balance's
 * own day, ticked later (before any newer balance), moves B by:
 *   answered Yes (already in the balance)  0      (counted once)
 *   pay answered No                        +a     (new money)
 *   pay unanswered ("in question")          0     (cautiously inside)
 *   bill answered No / unanswered          −a     (cautiously not inside)
 * with a the tick's amount; an autopay or direct deposit answered No is
 * left out (it moves on its own at the end of the day). The same for
 * confirming one-off income entered ahead for that day (an entry answer).
 * Checked in the app ("B") and in the model ("modelB"). Ticks that share
 * their minute with another event, or are a second tick of the same
 * occurrence, are left out.
 */
export const P11 = (s: Scenario, ctx: Ctx): PropertyRun => {
  type Bal = { moment: Moment; index: number; answers: SameDayAnswer[] };
  // A balance deleted before the tick holds no answer and governs nothing (as in P10).
  const live = (b: Bal, m: Moment) => b.index < 0 || !deletedBy(s, b.index, m);
  const bals: Bal[] = [];
  if (!migrationMomentOf(s)) bals.push({ moment: s.start, index: -1, answers: s.openingSameDay ?? [] });
  s.events.forEach((e, i) => {
    if (e.body.type === "updateBalance" && isV2Balance(s, e)) bals.push({ moment: e.enteredAt, index: i, answers: e.body.sameDay ?? [] });
  });
  bals.sort((a, b) => cmpMoment(a.moment, b.moment));
  // README §8.5 P-13 (round 3, "Already in this balance: Yes · Change"): an
  // answer changed before moment `m` is the balance's answer from then on.
  const answersAt = (x: Bal, m: Moment): SameDayAnswer[] => {
    let out = x.answers;
    s.events.forEach((c) => {
      const cb = c.body;
      if (cb.type !== "changeSameDay" || cb.eventIndex !== x.index || cmpMoment(c.enteredAt, m) >= 0) return;
      out = [...out.filter((a) => !("templateId" in a && a.templateId === cb.templateId && a.occurrence === cb.occurrence)), { templateId: cb.templateId, occurrence: cb.occurrence, inBalance: cb.answer }];
    });
    return out;
  };
  const allBalances = s.events.map((e, i) => ({ e, i })).filter(({ e }) => e.body.type === "updateBalance");
  const templates = new Map<string, { pay: boolean; auto: boolean; t: any }>([
    ...s.pay.map((t) => [t.id, { pay: true, auto: t.directDeposit, t }] as const),
    ...s.bills.map((t) => [t.id, { pay: false, auto: t.autoPay, t }] as const),
  ]);
  const occOf = (e: Event) => (e.body.type === "tickPay" || e.body.type === "tickBill" || e.body.type === "skip" || e.body.type === "payRest" ? `${e.body.templateId}|${e.body.occurrence}` : "");
  type Case = { i: number; expect: number; label: string; bal: Bal };
  const cases: Case[] = [];
  const seenOcc = new Set<string>();
  s.events.forEach((e, i) => {
    const b = e.body;
    const isTick = b.type === "tickPay" || b.type === "tickBill";
    if (!isTick && b.type !== "confirmIncome") return;
    if (cmpMoment(e.enteredAt, s.start) <= 0) return;
    // The governing balance: the latest one before the tick, on the item's day.
    const K = [...bals].reverse().find((x) => cmpMoment(x.moment, e.enteredAt) < 0 && live(x, e.enteredAt));
    if (!K) return;
    if (allBalances.some(({ e: x, i: j }) => cmpMoment(K.moment, x.enteredAt) < 0 && cmpMoment(x.enteredAt, e.enteredAt) < 0 && !deletedBy(s, j, e.enteredAt))) return; // a newer balance (v1 too) came between
    if (isTick) {
      const key = occOf(e);
      if (seenOcc.has(key)) return;
      seenOcc.add(key);
      if (b.occurrence !== K.moment.day) return;
      const tpl = templates.get(b.templateId);
      if (!tpl) return;
      // Settled before K (not asked), or a later answer about this tick exists (point 5: checked at the tick only).
      const settledBefore = s.events.some((x, j) => j !== i && occOf(x) === key && cmpMoment(x.enteredAt, K.moment) <= 0);
      if (settledBefore) return;
      const sameDayYes = bals.some((x) => x !== K && live(x, e.enteredAt) && x.moment.day === K.moment.day && cmpMoment(x.moment, K.moment) < 0 && answersAt(x, e.enteredAt).some((a) => "templateId" in a && a.templateId === b.templateId && a.occurrence === b.occurrence && a.inBalance));
      if (sameDayYes) return;
      const ans = answersAt(K, e.enteredAt).find((a) => "templateId" in a && a.templateId === b.templateId && a.occurrence === b.occurrence);
      const a = b.amount;
      if (ans && !ans.inBalance && tpl.auto) return;
      const expect = ans ? (ans.inBalance ? 0 : tpl.pay ? a : -a) : tpl.pay ? 0 : -a;
      cases.push({ i, expect, label: `${tpl.pay ? "pay" : "bill"}${ans ? (ans.inBalance ? "Yes" : "No") : "Unanswered"}`, bal: K });
    } else {
      const target = s.events[b.eventIndex];
      if (!target || target.body.type !== "income" || target.at.day !== K.moment.day) return;
      if (cmpMoment(target.enteredAt, K.moment) >= 0) return;
      const ans = K.answers.find((x) => "eventIndex" in x && x.eventIndex === b.eventIndex);
      const expect = ans ? (ans.inBalance ? 0 : b.amount) : 0;
      cases.push({ i, expect, label: `incomeAhead${ans ? (ans.inBalance ? "Yes" : "No") : "Unanswered"}`, bal: K });
    }
  });
  const picked = spread(cases.filter((x) => !sharesMinute(s, x.i)), 8);
  if (!picked.length) return skip(cases.length ? "every later tick of a same-day item shares its minute with another entry" : "no pay or bill due on a version-2 balance's day is ticked later");
  const c = new Collector("P11", s, ctx);
  const around = safe(() => aroundEvents(s, picked.map((x) => x.i)));
  for (const { i, expect, label, bal } of picked) {
    const at = s.events[i].enteredAt;
    const where = `event ${i} (${label}) after the balance at ${momentKey(bal.moment)}`;
    const app = safe(() => {
      if (!around.ok) throw new Error(around.error);
      const r = around.value.get(i);
      return r && { before: appNumbersAt(r.before, at, { most: false }).B, after: appNumbersAt(r.after, at, { most: false }).B };
    });
    if (!app.ok || !app.value) c.check(false, { moment: at, field: "app", message: `app threw: ${app.ok ? "event not replayed" : app.error}` });
    else {
      const d = app.value.after - app.value.before;
      c.check(d === expect, { moment: at, field: `B:${label}`, expected: expect, actual: d, message: `${where}: B moved by ${d}, D19 says ${expect}` }, { measure: { diff: d - expect, dir: d > expect ? "over" : "under" } });
    }
    if (!ctx.model) continue;
    const m = safe(() => modelAround(ctx.model!, s, i));
    if (!m.ok) c.check(false, { moment: at, field: "model", message: `model threw: ${m.error}` });
    else {
      const d = m.value.after.B - m.value.before.B;
      c.check(d === expect, { moment: at, field: `modelB:${label}`, expected: expect, actual: d, message: `${where}: the model moved B by ${d}, D19 says ${expect}` }, { measure: { diff: d - expect, dir: "neither" } });
    }
  }
  return c.result();
};

export const PROPERTIES: Record<PropertyName, (s: Scenario, ctx: Ctx) => PropertyRun> = { P1, P2, P3, P4, P5, P6, P7, P8, P9, P10, P11 };
