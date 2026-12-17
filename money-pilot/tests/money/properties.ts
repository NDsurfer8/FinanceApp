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
import type { Event, Moment, Numbers, Scenario } from "./types.ts";
import { addDays, cmpDay, cmpMoment, lastOfMonth, momentKey, rhythmDays } from "./days.ts";
import { budgetKindOf, scenarioEnd, scenarioFeasible } from "./gen.ts";
import {
  APP_UNAVAILABLE,
  AppReplay,
  appNumbersAt,
  appTodayAmount,
  appTriedSpend,
  appVerdict,
  buildAppStates,
  withBillTicked,
  withCardPayment,
  withPurchase,
} from "./toApp.ts";
import type { AppSnapshot } from "./toApp.ts";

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
}

export interface Ctx {
  model: ModelApi | null;
  tz: string;
}

export type PropertyName = "P1" | "P2" | "P3" | "P4" | "P5" | "P6" | "P7" | "P8";

export const PROPERTY_TITLES: Record<PropertyName, string> = {
  P1: "P1 model self-check: checks M and H hold in the model",
  P2: "P2 app vs model, exact, per number",
  P3: "P3 app-only invariants",
  P4: "P4 sustainability: spending the app's amount keeps every deadline funded (feasible budgets)",
  P5: "P5 infeasible: no positive amount and a shortfall shown whenever the model's A < 0",
  P6: "P6 entry-method equivalence",
  P7: "P7 graph: a tried spend equals entering the purchase",
  P8: "P8 Can I afford it?: the verdict at today's left, +1 unit, most and most + 1 unit follows README §6",
};

const MAX_FAILURES = 12;

class Collector {
  failures: Failure[] = [];
  checks = 0;
  failed = 0;
  failedFields: Record<string, number> = {};
  readonly property: string;
  readonly s: Scenario;
  readonly ctx: Ctx;
  constructor(property: string, s: Scenario, ctx: Ctx) {
    this.property = property;
    this.s = s;
    this.ctx = ctx;
  }
  check(ok: boolean, f: Omit<Failure, "property" | "seed" | "index" | "tz">) {
    this.checks += 1;
    if (ok) return;
    this.failed += 1;
    const key = String(f.field ?? "-").split(":")[0];
    this.failedFields[key] = (this.failedFields[key] || 0) + 1;
    if (this.failures.length < MAX_FAILURES)
      this.failures.push({ property: this.property, seed: this.s.seed, index: this.s.index, tz: this.ctx.tz, ...f });
  }
  result(extra: Partial<PropertyRun> = {}): PropertyRun {
    return { status: this.failed > 0 ? "fail" : "pass", checks: this.checks, failures: this.failures, failedFields: this.failedFields, ...extra };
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
  "B", "Rcv", "Exp", "Due", "C", "SaveM", "SaveNow", "SaveHeld", "S", "R", "L", "P", "H", "DueBeforeP", "Ahead", "A", "Short", "most", "runOut", "U", "LB",
];

/** U and LB (README §3, §10); 0 when a model predates them or the app has no such figure (NaN). */
const uOf = (n: Numbers) => (typeof n.U === "number" && Number.isFinite(n.U) ? n.U : 0);
const lbOf = (n: Numbers) => (typeof n.LB === "number" && Number.isFinite(n.LB) ? n.LB : 0);
/** Check M: B + Exp − (L + Due + SaveM + S + C + U). */
export const gapM = (n: Numbers) => n.B + n.Exp - (n.L + n.Due + n.SaveM + n.S + n.C + uOf(n));
/** Check H: B − (A + DueBeforeP + Ahead + SaveHeld + max(C,0) + max(S,0) + U − LB). */
export const gapH = (n: Numbers) =>
  n.B - (n.A + n.DueBeforeP + n.Ahead + n.SaveHeld + Math.max(n.C, 0) + Math.max(n.S, 0) + uOf(n) - lbOf(n));

/** The model's independent check H at a moment (see ModelApi.checkH), or the README formula on its numbers. */
const modelGapH = (model: ModelApi, s: Scenario, at: Moment, n: Numbers): { gap: number; how: string } => {
  if (!model.checkH) return { gap: gapH(n), how: "README formula on the model's numbers" };
  const v = model.checkH.length >= 2 ? model.checkH(s, at) : model.checkH(n);
  const gap = typeof v === "number" ? v : Number(v?.gap);
  return { gap, how: "the model's checkH" };
};

const finiteAll = (n: Numbers, fields: (keyof Numbers)[]) => fields.every((f) => typeof n[f] === "number" && Number.isFinite(n[f] as number));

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
          message: `README §6: L − A − (Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveHeld) − min(S, 0) + max(−C, 0) − LB) = ${six.value}`,
        });
    }
    const M = gapM(n);
    c.check(M === 0, { moment: at, field: "checkM", expected: 0, actual: M, message: `B + Exp - (L + Due + SaveM + S + C + U) = ${M}` });
    const H = safe(() => modelGapH(ctx.model!, s, at, n));
    if (!H.ok) c.check(false, { moment: at, field: "checkH", message: `model checkH threw: ${H.error}` });
    else
      c.check(H.value.gap === 0, { moment: at, field: "checkH", expected: 0, actual: H.value.gap, message: `check H by ${H.value.how}: B - (A + DueBeforeP + Ahead + SaveHeld + C+ + S+ + U - LB) = ${H.value.gap}` });
    c.check(n.Short === Math.max(0, -n.A), { moment: at, field: "Short", expected: Math.max(0, -n.A), actual: n.Short, message: "Short = max(0, -A)" });
    c.check(n.most === Math.max(0, Math.min(n.L, n.A)), { moment: at, field: "most", expected: Math.max(0, Math.min(n.L, n.A)), actual: n.most, message: "most = max(0, min(L, A))" });
    c.check(n.SaveHeld === Math.max(0, n.SaveNow + Math.min(n.S, 0)), {
      moment: at,
      field: "SaveHeld",
      expected: Math.max(0, n.SaveNow + Math.min(n.S, 0)),
      actual: n.SaveHeld,
      message: "SaveHeld = max(0, SaveNow + min(S, 0))",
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
  const states = safe(() => buildAppStates(s, s.checkDays));
  if (!states.ok) {
    c.check(false, { field: "app", message: `app replay threw: ${states.error}` });
    return c.result();
  }
  s.checkDays.forEach((at, k) => {
    const model = safe(() => ctx.model!.numbersAt(s, at));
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
      // One failure line per field and scenario (the first moment).
      if (!ok && mismatches[f] === 1) c.check(false, { moment: at, field: f, expected: m, actual: a, message: `${f}: model ${String(m)} vs app ${String(a)}` });
      else c.check(true, { message: "" });
    }
    // cash(t), day by day (the app reads it from cashInHand; [] when it has none).
    if (!APP_UNAVAILABLE.includes("cash") && Array.isArray(model.value.cash)) {
      const a = app.value.cash;
      const m = model.value.cash;
      if (a.length === 0 && m.length > 0) unavailable.cash = (unavailable.cash || 0) + 1;
      else {
        const ok = JSON.stringify(a) === JSON.stringify(m);
        if (!ok) mismatches.cash = (mismatches.cash || 0) + 1;
        if (!ok && mismatches.cash === 1) {
          const i = m.findIndex((x, j) => a[j]?.day !== x.day || a[j]?.amount !== x.amount);
          const k = i < 0 ? m.length : i;
          c.check(false, {
            moment: at,
            field: "cash",
            expected: m[k] ?? `${m.length} days`,
            actual: a[k] ?? `${a.length} days`,
            message: `cash(t): model ${m.length} days vs app ${a.length} days, first difference at day #${k}`,
          });
        } else c.check(true, { message: "" });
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
  const states = safe(() => buildAppStates(s, s.checkDays));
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
    if (finiteAll(n, ["B", "A", "DueBeforeP", "Ahead", "SaveHeld", "C", "S"])) {
      const H = gapH(n);
      c.check(H === 0, { moment: at, field: "checkH", expected: 0, actual: H, message: `app: B - (A + DueBeforeP + Ahead + SaveHeld + C+ + S+ + U - LB) = ${H}` });
    }
    if (t.kind === "today" && Number.isFinite(n.A)) {
      const cap = Math.min(n.L, n.A);
      c.check(t.amount <= cap, { moment: at, field: "todayLeft", expected: `<= ${cap}`, actual: t.amount, message: "today's left <= min(L, A)" });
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
    // nor today's amount. Above it (D15, not answered yet: the cautious
    // reading), the extra has left the bank as an older card balance paid,
    // so L is lower by the extra (README §8 D15).
    const owed = Math.max(base.C, 0);
    const pay = Math.max(1, owed > 0 ? Math.min(owed, x * 3) : x);
    const extra = Math.max(0, pay - owed);
    const r3 = safe(() => {
      const after = withCardPayment(st, at, pay);
      return { n: appNumbersAt(after, at, { most: false }), t: appTodayAmount(after, at), t0: appTodayAmount(st, at) };
    });
    if (r3.ok) {
      c.check(r3.value.n.L === base.L - extra, {
        moment: at,
        field: "cardPayL",
        expected: base.L - extra,
        actual: r3.value.n.L,
        message: extra ? `a card payment of ${pay}, ${extra} above what was owed, lowers L by ${extra} (D15)` : `a card payment of ${pay} leaves L unchanged`,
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
  const replay = safe(() => {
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
  const compareVariant = (variant: Scenario, label: string, straddles: (at: Moment) => boolean) => {
    const vs = safe(() => buildAppStates(variant, s.checkDays));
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
  const pairs = deletePairs(s);
  if (pairs.length) {
    const drop = new Set(pairs.flatMap((p) => [p.add, p.del]));
    compareVariant(withoutEvents(s, drop), "addThenDelete", (at) =>
      pairs.some((p) => cmpMoment(s.events[p.add].enteredAt, at) <= 0 && cmpMoment(at, s.events[p.del].enteredAt) < 0)
    );
  }
  const swaps = swappablePairs(s);
  if (swaps.length) {
    const variant = { ...s, events: s.events.map((e) => ({ ...e })) };
    for (const [a, b] of swaps) {
      const t = variant.events[a].enteredAt;
      variant.events[a] = { ...variant.events[a], enteredAt: variant.events[b].enteredAt };
      variant.events[b] = { ...variant.events[b], enteredAt: t };
    }
    compareVariant(variant, "entryOrder", (at) =>
      swaps.some(([a, b]) => {
        const lo = cmpMoment(s.events[a].enteredAt, s.events[b].enteredAt) < 0 ? s.events[a].enteredAt : s.events[b].enteredAt;
        const hi = lo === s.events[a].enteredAt ? s.events[b].enteredAt : s.events[a].enteredAt;
        return cmpMoment(lo, at) <= 0 && cmpMoment(at, hi) < 0;
      })
    );
  }
  return c.result();
};

const BARRIERS = new Set([
  "updateBalance", "cardSet", "setGoal", "setSavings", "skip", "delete", "wasInBalance", "cardExcessIs",
  "confirmIncome", "payRest", "reimport", "editTemplate", "tickConflictIs",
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

/** The scenario without some events, with index references fixed (references to dropped events are dropped too). */
export const withoutEvents = (s: Scenario, drop: Set<number>): Scenario => {
  const all = new Set(drop);
  // Answers and deletes that point at a dropped event go too.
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
  const newIndex = new Map<number, number>();
  let k = 0;
  s.events.forEach((_, i) => {
    if (!all.has(i)) newIndex.set(i, k++);
  });
  const events = s.events
    .map((e, i) => ({ e, i }))
    .filter(({ i }) => !all.has(i))
    .map(({ e }) => (refOf(e) >= 0 ? { ...e, body: { ...e.body, eventIndex: newIndex.get(refOf(e))! } as Event["body"] } : e));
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
      if (rhythmDays(p.rhythm, p.from, day).includes(day))
        push({ at: early(60), enteredAt: early(61), body: { type: "tickPay", templateId: p.id, occurrence: day, amount: p.amount, method: "manual" } });
    }
    for (const b of s.bills) {
      if (b.autoPay) continue;
      if (rhythmDays(b.rhythm, b.from, day).includes(day))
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
    c.check(n.value.B >= 0, { moment: close, field: "B", expected: ">= 0", actual: n.value.B, message: `bank below 0 at the end of ${day} (the app showed ${shown.value.kind === "none" ? "no number" : `${shown.value.kind} ${shown.value.amount}`} that morning; ${spent} spent so far)` });
    if (day === lastOfMonth(day) || day === end) {
      const free = n.value.B - n.value.SaveHeld - Math.max(n.value.S, 0) - Math.max(n.value.C, 0);
      c.check(free >= 0, { moment: close, field: "committed", expected: ">= 0", actual: free, message: "the committed saving and the card are not fundable at month end" });
    }
    if (c.failed > 0) break; // the first failing day is what matters
  }
  return c.result();
};

/** P5: model A < 0 -> the app shows no positive amount and a shortfall. */
export const P5 = (s: Scenario, ctx: Ctx): PropertyRun => {
  if (!ctx.model) return skip(modelError || "no model");
  const c = new Collector("P5", s, ctx);
  const states = safe(() => buildAppStates(s, s.checkDays));
  if (!states.ok) {
    c.check(false, { field: "app", message: `app replay threw: ${states.error}` });
    return c.result();
  }
  s.checkDays.forEach((at, k) => {
    const model = safe(() => ctx.model!.numbersAt(s, at));
    if (!model.ok) return c.check(false, { moment: at, field: "model", message: `model threw: ${model.error}` });
    if (!(model.value.A < 0)) return;
    const t = safe(() => appTodayAmount(states.value[k], at));
    if (!t.ok) return c.check(false, { moment: at, field: "app", message: `app threw: ${t.error}` });
    const shown = t.value;
    c.check(!(shown.amount > 0), {
      moment: at,
      field: "todayPositive",
      expected: `<= 0 (model A = ${model.value.A})`,
      actual: shown.amount,
      message: `app shows ${shown.amount} (${shown.kind}) while the model's A is ${model.value.A}`,
    });
    c.check(shown.short, {
      moment: at,
      field: "noShortfall",
      expected: `shortfall ${-model.value.A}`,
      actual: `${shown.kind} ${shown.amount}`,
      message: `no shortfall shown while the model is short ${-model.value.A}`,
    });
  });
  return c.result();
};

const METHODS = ["manual", "quickAdd", "receipt", "applePay", "partner"] as const;

/** P6: the same purchase via each entry method gives identical numbers. */
export const P6 = (s: Scenario, ctx: Ctx): PropertyRun => {
  const c = new Collector("P6", s, ctx);
  // A purchase nothing else points at (a re-import is only an Apple Pay thing).
  const referenced = new Set(s.events.map(refOf).filter((i) => i >= 0));
  const picks = spread(
    s.events
      .map((e, i) => ({ e, i }))
      .filter(({ e, i }) => (e.body.type === "spend" || e.body.type === "cardSpend") && !referenced.has(i) && e.at.day === e.enteredAt.day && cmpMoment(e.at, e.enteredAt) <= 0),
    2
  );
  if (!picks.length) return skip("no purchase to vary");
  for (const { e, i } of picks) {
    const after = s.checkDays.filter((m) => cmpMoment(m, e.enteredAt) >= 0);
    const moments = [after[0], after[after.length - 1]].filter(Boolean) as Moment[];
    if (!moments.length) continue;
    const results = METHODS.map((method) => {
      const variant = { ...s, events: s.events.map((x, j) => (j === i ? { ...x, body: { ...(x.body as any), method } } : x)) };
      return safe(() => {
        const states = buildAppStates(variant, moments);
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

/** P7: a spend tried on the graph shows what entering it shows. */
export const P7 = (s: Scenario, ctx: Ctx): PropertyRun => {
  const c = new Collector("P7", s, ctx);
  const states = safe(() => buildAppStates(s, s.checkDays));
  if (!states.ok) {
    c.check(false, { field: "app", message: `app replay threw: ${states.error}` });
    return c.result();
  }
  let tried = 0;
  spread(
    s.checkDays.map((at, k) => ({ at, k })),
    4
  ).forEach(({ at, k }, n) => {
    const st = states.value[k];
    const base = safe(() => appTriedSpend(st, at));
    if (!base.ok) return c.check(false, { moment: at, field: "app", message: `app threw: ${base.error}` });
    if (!base.value || base.value.length === 0) return;
    const ahead = n % 2 === 0 ? 0 : Math.min(base.value.length - 1, 1 + (k % Math.max(1, base.value.length - 1)));
    const unit = 10 ** s.currency.digits;
    const x = Math.max(unit, Math.round(Math.abs(base.value[ahead].amount) * 0.6) || unit * 5);
    const r = safe(() => ({
      tried: appTriedSpend(st, at, { ahead, amount: x }),
      entered: appTriedSpend(withPurchase(st, at, ahead, x), at),
    }));
    if (!r.ok) return c.check(false, { moment: at, field: "app", message: `app threw: ${r.error}` });
    tried += 1;
    const { tried: t, entered: e } = r.value;
    if (!t || !e) {
      c.check(!t === !e, { moment: at, field: "graphShown", expected: e ? "graph" : "no graph", actual: t ? "graph" : "no graph", message: `tried ${x} on day +${ahead}: the graph ${t ? "stays" : "goes"} but entering it ${e ? "keeps" : "removes"} it` });
      return;
    }
    const len = Math.min(t.length, e.length);
    for (let d = 0; d < len; d++) {
      // README §5.5: every day shows exactly what Today would show on it if
      // the purchase were entered (graphDays: each day is what is left of
      // it after the spending entered for it, today and coming days alike).
      const want = e[d].amount;
      const ok = t[d].amount === want && t[d].short === e[d].short;
      c.check(ok, {
        moment: { day: t[d].day, minute: 0 },
        field: `day+${d}`,
        expected: `${want}${e[d].short ? " short" : ""}`,
        actual: `${t[d].amount}${t[d].short ? " short" : ""}`,
        message: `tried ${x} on day +${ahead} (read ${at.day}): day +${d} shows ${t[d].amount}, entering it shows ${want}`,
      });
      if (!ok) break;
    }
  });
  if (!tried) return skip("no graph at the check moments");
  return c.result();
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
  const states = safe(() => buildAppStates(s, s.checkDays));
  if (!states.ok) {
    c.check(false, { field: "app", message: `app replay threw: ${states.error}` });
    return c.result();
  }
  spread(
    s.checkDays.map((at, k) => ({ at, k })),
    2
  ).forEach(({ at, k }) => {
    const model = safe(() => ctx.model!.numbersAt(s, at));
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
      c.check(actual.value === expected, {
        moment: at,
        field: `verdict@${label}`,
        expected,
        actual: actual.value,
        message: `price ${price} (${label}; today's left ${todayLeft} shown as ${shown.value.kind}, model most ${most}): app says ${actual.value}, README §6 says ${expected}`,
      });
    }
  });
  return c.result();
};

export const PROPERTIES: Record<PropertyName, (s: Scenario, ctx: Ctx) => PropertyRun> = { P1, P2, P3, P4, P5, P6, P7, P8 };
