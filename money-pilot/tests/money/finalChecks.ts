// The six checks the user named on 2026-12-18, counted (stage six-checks,
// docs/money-rules/fixlog-R2-six-checks.md):
//
//   C-1 Reconciliation is idempotent.
//   C-2 Repeated migrations never change financial results.
//   C-3 Multiple balance updates within the same month work.
//   C-4 Same-day Yes/No answers persist correctly.
//   C-5 Historical entries cannot incorrectly alter a reconciled balance.
//   C-6 All newly discovered failures become permanent tests.
//
// C-1 to C-5 are checks of one generated scenario (gen.ts) each, run here
// on many scenarios in several time zones; C-6 is an inventory of the
// repository (every saved failure and every finding named in the fix logs,
// with the test that replays it). Hand-worked cases for each check are in
// tests/finalChecks.test.mts.
//
// Every expected value comes from docs/money-rules/README.md (the rule is
// named next to each check) or from the reference model (tests/money/
// model.ts, written from the README only), never from the app's own output.
// "Identical" checks compare the app with itself under a change the rules
// say makes no difference (the same balance typed again, the migration run
// again, the data saved and read back); those are the user's own words
// ("idempotent", "never change", "persist").
//
// Run (every scenario of both seeds in four zones, resumable, ~10 cores):
//   node --no-warnings --import ./tests/ts-loader.mjs tests/money/finalChecks.ts run --out <dir> [--count 1000] [--jobs 10]
// (--count scenarios per seed and zone: 1000 gives 2,000 a zone, 8,000 in all.)
//   node --no-warnings --import ./tests/ts-loader.mjs tests/money/finalChecks.ts inventory
// `run` prints a JSON summary (per check and sub-check: denominator, pass,
// fail, failing scenarios, examples) and writes it to <dir>/summary.json.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { availableParallelism } from "node:os";
import type { Event, EventBody, Moment, Numbers, SameDayAnswer, Scenario } from "./types.ts";
import { addDays, cmpDay, cmpMoment, lastOfMonth, localDate, momentKey, firstOfMonth, monthKeyOfDay } from "./days.ts";
import { generate, templateDays } from "./gen.ts";
import { PROPERTIES, loadModel, migrationMomentOf } from "./properties.ts";
import type { ModelApi } from "./properties.ts";
import { AppReplay, appMigrate, appMomentOf, appNumbersAt, minorOf, prepareApp, readTime } from "./toApp.ts";
import type { AppSnapshot } from "./toApp.ts";
import { cleanPlan, carryStartOf } from "../../src/services/savingsPlan.ts";
import { onTheirDays } from "../../src/utils/dateUtils.ts";
import { filedMonthOf } from "../../src/services/liveMerge.ts";
import { balanceStepsOf } from "../../src/services/monthSummary.ts";
import { dayReader } from "../../src/services/monthDays.ts";
import { runMigrations, applyStepWrite } from "../../src/services/migrations.ts";
import type { StepWrite } from "../../src/services/migrations.ts";

// ---------------------------------------------------------------------------
// Sub-checks: which of the six each belongs to, and what it says.

export type CheckId = "C1" | "C2" | "C3" | "C4" | "C5" | "C6";

/** Every sub-check of C-1 to C-5, with the rule it comes from. Keys of P9/P10/P11 are added as "P9:<key>" etc. */
export const SUBCHECKS: Record<string, { check: CheckId; rule: string; info?: true }> = {
  "C1.rederive": { check: "C1", rule: "D22 point 1: the correction is worked out from the stored data each time it is read; the same stored data read again (a fresh copy) gives identical figures" },
  "C1.readOnly": { check: "C1", rule: "D22 point 1 ('never stored as a fixed difference'): reading the figures writes nothing (the stored data, frozen, is read without a write and is unchanged)" },
  "C1.retype": { check: "C1", rule: "D22 point 4, D19 point 3: typing the same balance again (same moment, same amount, same answers) changes no figure at any later moment" },
  "C1.retypeTwice": { check: "C1", rule: "as C1.retype, the balance typed three times in all" },
  "C1.retypeB": { check: "C1", rule: "D22: B equals the typed balance right after it is typed again" },
  "C1.retypeMigrate": { check: "C1", rule: "D20 point 8: after the same balance typed again, a migration run writes nothing" },
  "C1.processRepeat": { check: "C1", rule: "the same scenario worked out again later in the same process gives identical figures and stored data" },
  "C1.freshProcess": { check: "C1", rule: "the same scenario worked out in a fresh process gives identical figures and stored data" },
  "C2.thrice": { check: "C2", rule: "README §10.6, D20 point 8: M1-M4 run 1x, 2x, 3x at the update moment: the stored plan and entries after runs 2 and 3 are byte for byte those after run 1, every number equal" },
  "C2.twiceReplay": { check: "C2", rule: "D20 point 8: the steps run twice when the budget is first opened (legacy: at the update; new: at Setup): every number at every check moment and the final stored data identical" },
  "C2.dailyReplay": { check: "C2", rule: "D20 point 2, §10.6: the steps run 3x at first opening and again at every check moment and after every balance, delete and edit: every number at every check moment and the final stored data identical" },
  "C2.interrupted": { check: "C2", rule: "D20 point 2, §10.6 ('an interrupted run is finished by the next one'): stopped after k of n writes and run again, the stored data equals one whole run, byte for byte, and the numbers are equal" },
  "C2.twoPhones": { check: "C2", rule: "§10.6 'Two phones at once': two phones (the partner's reading the entries in another order) run the steps on the same data and their writes interleave: the result equals one run" },
  "C2.afterReload": { check: "C2", rule: "D20 point 2: a phone that reads the budget back from the database and runs the steps writes nothing and changes no number" },
  "C3.balanceB": { check: "C3", rule: "D22, README §3 B: right after a balance, B equals its typed figure (every version-2 balance)" },
  "C3.balanceBMulti": { check: "C3", rule: "as C3.balanceB, for a balance with an earlier balance in the same month" },
  "C3.pastDays": { check: "C3", rule: "README §5.5 'Past days are frozen as shown' (MR-42, MR-48): a later balance in the month changes no figure of a day before its own" },
  "C3.steps": { check: "C3", rule: "README §11 balanceSteps, D22 point 4: each earlier balance of the month is kept as a step with its own time and its anchor (its typed figure)" },
  "C3.migrateAfter": { check: "C3", rule: "D20 point 8 after a second balance in a month (BR-2): a migration run writes nothing and changes no number" },
  "C3.synthBalanceB": { check: "C3", rule: "as C3.balanceB, on 2-22 balances added to one month (same day and different days)" },
  "C3.synthPastDays": { check: "C3", rule: "as C3.pastDays, on 2-22 balances added to one month" },
  "C3.synthSteps": { check: "C3", rule: "as C3.steps, on 2-22 balances added to one month" },
  "C3.synthMigrate": { check: "C3", rule: "as C3.migrateAfter, on 2-22 balances added to one month" },
  "C4.stored": { check: "C4", rule: "D19 point 3, §11 sameDayIn: each answer given with a balance is stored on its entry under its occurrenceId, with its value" },
  "C4.persist": { check: "C4", rule: "D19 point 3: the stored answer is never changed afterwards (later entries, balances, migration runs), at the end of the scenario" },
  "C4.reload": { check: "C4", rule: "§11, D19 point 3: the data saved and read back (database format, at every check moment and after every balance): identical figures at every check moment and the same stored answers" },
  "C4.restart": { check: "C4", rule: "D19 point 3 ('partners read the same answer'), §11: the shared budget as a phone opening it reads it (after a restart, or a partner's phone): from the database by month, each month's entries in key order, every entry on its day, sorted by date, and the migration steps run, at every check moment and after every balance: identical figures at every check moment and the same stored answers" },
  "C4.storeFormat": { check: "C4", rule: "§11: every stored field can be written to the database (no NaN or Infinity, no Date, keys without . $ # [ ] /)" },
  "C4.flip": { check: "C4", rule: "D19 point 2 and 4: the same balance with the item answered Yes, No or not at all: B is the typed figure in each; pay Yes is received, No still to come, unanswered neither; a bill Yes is paid, No and unanswered still due; L and A unanswered never above either answer's; later (the next day, the next month) B moves only for an autopay or spending answered No" },
  "C4.changeLater": { check: "C4", rule: "D19 point 3: a newer balance the same day with the same figure and the item answered again (unanswered -> Yes / No, No -> Yes): every figure is what the new answer gives" },
  "C5.synthB": { check: "C5", rule: "D22 points 1-2: deleting or editing an entry inside the latest balance K leaves B unchanged, just after and at every later check moment" },
  "C5.synthBeforeTyped": { check: "C5", rule: "D22: just after K (nothing else entered) B equals K's typed figure" },
  "C5.synthAddB": { check: "C5", rule: "D7, D22 point 2, E74: an entry added after K dated before it moves B by its D7 reading: spending -a unless answered Yes, income +a only when answered No, card entries 0" },
  "C5.synthLegit": { check: "C5", rule: "D22 point 3, E74: what moves legitimately moves by exactly the change: C by a card entry, S by a savings move, Due and L by a bill tick, Rcv and Exp by a pay tick, nothing at all for bank spending" },
  "C5.synthModel": { check: "C5", rule: "D22 point 3: every other figure moves in the app exactly as in the reference model (model.ts) for the same change", info: true },
};

/** The check a sub-check key belongs to ("P9:rerun" -> C2 etc.); history and model self-checks are informational. */
export const checkOfKey = (key: string): { check: CheckId; info: boolean } => {
  const sub = SUBCHECKS[key];
  if (sub) return { check: sub.check, info: !!sub.info };
  const [p, k] = key.split(":");
  if (p === "P9") return { check: "C2", info: k === "history" || k === "model" };
  if (p === "P10") return { check: "C5", info: k !== "B" };
  if (p === "P11") return { check: "C4", info: k !== "B" };
  return { check: "C6", info: true };
};

// ---------------------------------------------------------------------------
// Counting.

export interface Example {
  seed: number;
  index: number;
  tz: string;
  key: string;
  moment?: Moment;
  what: string;
  expected?: unknown;
  actual?: unknown;
}

export interface ScenarioResult {
  seed: number;
  index: number;
  tz: string;
  ms: number;
  /** sha1 of every Numbers field at every check moment and the final stored data. */
  hash: string;
  /** Per sub-check: [checks made, checks failed]. */
  subs: Record<string, [number, number]>;
  ex: Example[];
  /** A check could not run (the app or the model threw). */
  errors: string[];
}

const EX_PER_KEY = 2;

class Tally {
  subs: Record<string, [number, number]> = {};
  ex: Example[] = [];
  errors: string[] = [];
  private perKey: Record<string, number> = {};
  private readonly s: Scenario;
  private readonly tz: string;
  constructor(s: Scenario, tz: string) {
    this.s = s;
    this.tz = tz;
  }
  check(key: string, ok: boolean, detail: () => Omit<Example, "seed" | "index" | "tz" | "key">) {
    const t = (this.subs[key] ??= [0, 0]);
    t[0] += 1;
    if (ok) return;
    t[1] += 1;
    if ((this.perKey[key] ?? 0) >= EX_PER_KEY) return;
    this.perKey[key] = (this.perKey[key] ?? 0) + 1;
    let d: Omit<Example, "seed" | "index" | "tz" | "key">;
    try {
      d = detail();
    } catch (e: any) {
      d = { what: `detail threw: ${e?.message}` };
    }
    this.ex.push({ seed: this.s.seed, index: this.s.index, tz: this.tz, key, ...d });
  }
  error(key: string, e: any) {
    this.check(key, false, () => ({ what: `threw: ${String(e?.stack || e).split("\n").slice(0, 3).join(" | ")}` }));
  }
}

// ---------------------------------------------------------------------------
// Helpers on scenarios and replays.

const NUM_KEYS: (keyof Numbers)[] = ["B", "Rcv", "Exp", "Due", "C", "SaveM", "SaveNow", "SaveHeld", "SaveBehind", "S", "R", "L", "P", "H", "DueBeforeP", "Ahead", "A", "Short", "runOut", "U", "LB"];
const same = (a: unknown, b: unknown) => (typeof a === "number" && typeof b === "number" && Number.isNaN(a) && Number.isNaN(b)) || a === b;
/** The first field where two readings differ (cash(t) compared whole), or null. */
export const firstDiff = (a: Numbers, b: Numbers): string | null => {
  for (const k of NUM_KEYS) if (!same(a[k], b[k])) return k;
  if (JSON.stringify(a.cash) !== JSON.stringify(b.cash)) return "cash";
  return null;
};
const numbers = (st: AppSnapshot, at: Moment) => appNumbersAt(st, at, { most: false });
const storedOf = (st: { transactions: any[]; recurringTransactions: any[]; plan: any }) =>
  JSON.stringify({ transactions: st.transactions, recurring: st.recurringTransactions, plan: st.plan });

const addMinute = (m: Moment, k: number): Moment | null => (m.minute + k <= 1439 ? { day: m.day, minute: m.minute + k } : null);
const minuteBefore = (m: Moment): Moment => (m.minute > 0 ? { day: m.day, minute: m.minute - 1 } : { day: addDays(m.day, -1), minute: 1439 });

/** A balance given in rules version 2 (properties.ts isV2Balance). */
const isV2Balance = (s: Scenario, e: Event) => {
  const mig = migrationMomentOf(s);
  return e.body.type === "updateBalance" && !e.body.v1Phone && (!mig || cmpMoment(e.enteredAt, mig) >= 0);
};
/** Another event the app takes in the same minute. */
const sharesMinute = (s: Scenario, i: number) => {
  const m = appMomentOf(s.events[i]);
  return s.events.some((e, j) => j !== i && cmpMoment(appMomentOf(e), m) === 0);
};
/** Events that point at event i (delete, edit, answers, re-imports, confirmations). */
const referencedBy = (s: Scenario, i: number) =>
  s.events.some((e) => "eventIndex" in e.body && (e.body as any).eventIndex === i) ||
  s.events.some((e) => e.body.type === "updateBalance" && (e.body.sameDay ?? []).some((a) => "eventIndex" in a && a.eventIndex === i));
const deletedBefore = (s: Scenario, i: number, m: Moment) =>
  s.events.some((x) => x.body.type === "delete" && x.body.eventIndex === i && cmpMoment(appMomentOf(x), m) <= 0);

/** A copy of a replay that continues as scenario `s` (properties.ts forkReplay). */
const forkReplay = (rp: AppReplay, s: Scenario): AppReplay => {
  const c = Object.create(Object.getPrototypeOf(rp));
  for (const k of Object.keys(rp)) c[k] = k === "s" ? s : structuredClone((rp as any)[k]);
  return c as AppReplay;
};

/** Evenly spread picks (deterministic). */
const spread = <T,>(items: T[], n: number): T[] => {
  if (items.length <= n) return items;
  const out: T[] = [];
  for (let k = 0; k < n; k++) out.push(items[Math.floor((k * items.length) / n)]);
  return out;
};

/** A small deterministic generator from (seed, index, salt). */
const rngOf = (seed: number, index: number, salt: number) => {
  let x = (seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b)) >>> 0;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 4294967296;
  };
};

const deepFreeze = <T,>(v: T): T => {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v as any)) deepFreeze((v as any)[k]);
  }
  return v;
};

// ---------------------------------------------------------------------------
// The database format (Firebase Realtime Database), as the app writes and
// reads it (userData.saveTransaction / getUserTransactions, savingsPlanSync,
// getUserRecurringTransactions): JSON trees, no undefined or null (removed),
// no empty objects (removed), arrays stored as objects with index keys and
// read back as arrays when more than half the indexes are there, keys
// ordered integer-like first then by text, numbers finite only, keys without
// . $ # [ ] / or control characters.

const BAD_KEY = /[.#$/[\]\u0000-\u001f\u007f]/;
const INT_KEY = /^-?(0|[1-9]\d*)$/;
const isIntKey = (k: string) => INT_KEY.test(k) && Math.abs(Number(k)) <= 2147483647;
export const dbKeyOrder = (a: string, b: string) => {
  const ia = isIntKey(a);
  const ib = isIntKey(b);
  if (ia && ib) return Number(a) - Number(b);
  if (ia) return -1;
  if (ib) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
};

/** The value as the database stores it (a tree of plain objects), or undefined when nothing is stored; problems are listed in `issues`. */
export const dbStore = (v: unknown, path: string, issues: string[]): unknown => {
  if (v === undefined || v === null) return undefined;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) {
      issues.push(`${path}: ${v}`);
      return undefined;
    }
    return v;
  }
  if (typeof v === "string" || typeof v === "boolean") return v;
  if (typeof v !== "object") {
    issues.push(`${path}: ${typeof v}`);
    return undefined;
  }
  if (v instanceof Date) {
    issues.push(`${path}: a Date`);
    return undefined;
  }
  const out: Record<string, unknown> = {};
  const entries = Array.isArray(v) ? v.map((x, k) => [String(k), x] as const) : Object.entries(v as any);
  for (const [k, x] of entries) {
    if (!k || BAD_KEY.test(k) || Buffer.byteLength(k) > 768) issues.push(`${path}: key ${JSON.stringify(k)}`);
    const child = dbStore(x, `${path}/${k}`, issues);
    if (child !== undefined) out[k] = child;
  }
  return Object.keys(out).length ? out : undefined;
};

/** A stored tree read back (snapshot.val()). */
export const dbRead = (v: unknown): any => {
  if (!v || typeof v !== "object") return v;
  const keys = Object.keys(v as any).sort(dbKeyOrder);
  if (keys.length && keys.every((k) => /^(0|[1-9]\d*)$/.test(k))) {
    const max = Math.max(...keys.map(Number));
    if (keys.length * 2 > max + 1) {
      const arr: any[] = new Array(max + 1);
      for (const k of keys) arr[Number(k)] = dbRead((v as any)[k]);
      return arr;
    }
  }
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = dbRead((v as any)[k]);
  return out;
};

export const dbRoundTrip = (v: unknown, path: string, issues: string[]) => dbRead(dbStore(v, path, issues));

export type ReadMode = "values" | "restart" | "partner";

/**
 * The budget's stored data written to the database and read back.
 *   values   each entry's value round-tripped, the list order kept
 *   restart / partner   as getUserTransactions reads it: by month (the
 *            month path filedMonthOf), each month's entries in key order,
 *            every entry on its own day (onTheirDays), sorted by date,
 *            newest first; templates in key order (Object.values); the plan
 *            through cleanPlan (savingsPlanStore)
 */
export const readBack = (st: { transactions: any[]; recurringTransactions: any[]; plan: any }, mode: ReadMode, issues: string[]) => {
  const rt = (v: unknown, p: string) => dbRoundTrip(v, p, issues);
  const plan = cleanPlan(rt(st.plan, "budgetPlan") ?? {});
  if (mode === "values") {
    return {
      transactions: st.transactions.map((tx, k) => rt(tx, `transactions/${tx?.id ?? k}`)).filter(Boolean),
      recurringTransactions: st.recurringTransactions.map((t, k) => rt(t, `recurringTransactions/${t?.id ?? k}`)).filter(Boolean),
      plan,
    };
  }
  const months = new Map<string, Map<string, any>>();
  for (const tx of st.transactions) {
    const month = filedMonthOf(Number(tx.date));
    const id = String(tx.id);
    if (!months.has(month)) months.set(month, new Map());
    if (months.get(month)!.has(id)) issues.push(`transactions/${month}/${id}: two entries with one key`);
    months.get(month)!.set(id, tx);
  }
  const all: any[] = [];
  for (const month of [...months.keys()].sort(dbKeyOrder))
    for (const id of [...months.get(month)!.keys()].sort(dbKeyOrder)) {
      const v = rt(months.get(month)!.get(id), `transactions/${month}/${id}`);
      if (v) all.push(v);
    }
  const transactions = onTheirDays(all).sort((a, b) => b.date - a.date);
  const byId = new Map<string, any>();
  for (const t of st.recurringTransactions) byId.set(String(t.id), t);
  const recurringTransactions = [...byId.keys()]
    .sort(dbKeyOrder)
    .map((id) => rt(byId.get(id), `recurringTransactions/${id}`))
    .filter(Boolean);
  return { transactions, recurringTransactions, plan };
};

/** The balance entries' stored D19 answers, by entry id ({} = none). */
const answersOfState = (transactions: any[]) => {
  const out: Record<string, string> = {};
  for (const tx of transactions) if (tx?.isAdjustment) out[String(tx.id)] = canonJson(tx.sameDayIn ?? {});
  return out;
};
const canonJson = (v: any): string => {
  if (!v || typeof v !== "object") return JSON.stringify(v);
  return `{${Object.keys(v)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonJson(v[k])}`)
    .join(",")}}`;
};

// ---------------------------------------------------------------------------
// One replay of a scenario, with the states every check reads.

interface BalInfo {
  i: number;
  at: Moment;
  typed: number;
  v2: boolean;
  /** The replay just before the balance is taken (its position is fork.next). */
  fork: AppReplay;
  before: AppSnapshot;
  after: AppSnapshot;
  /** The ids of the entries the balance made (its balance entry, Yes ticks). */
  ids: string[];
  /** Entry ids by event index, as they stood right after the balance. */
  made: Map<number, string[]>;
  /** createdAt of its balance entry (undefined when it saved none). */
  createdAt?: number;
}

interface Base {
  states: AppSnapshot[];
  nums: Numbers[];
  final: AppSnapshot;
  end: Moment;
  balances: BalInfo[];
  hash: string;
}

const endOf = (s: Scenario): Moment => {
  let end = s.start;
  for (const m of s.checkDays) if (cmpMoment(m, end) > 0) end = m;
  for (const e of s.events) if (cmpMoment(appMomentOf(e), end) > 0) end = appMomentOf(e);
  return end;
};

const hashOf = (nums: Numbers[], final: AppSnapshot) =>
  createHash("sha1")
    .update(JSON.stringify(nums.map((n) => ({ ...n, most: null }))))
    .update(storedOf(final))
    .digest("hex")
    .slice(0, 20);

export interface ReplayHooks {
  /** Called right after event i is applied. */
  afterStep?: (rp: AppReplay, i: number) => void;
  /** Called at a check moment, before it is read. */
  atRead?: (rp: AppReplay, m: Moment) => void;
}

/**
 * Replays `s` (or continues `start`) to the end, reading every check moment
 * at or after `from` (others are null), and the final state.
 */
export const replayScenario = (s: Scenario, hooks: ReplayHooks = {}, start?: AppReplay, from?: Moment) => {
  const rp = start ?? new AppReplay(s);
  const order = s.checkDays.map((m, i) => ({ m, i })).sort((a, b) => cmpMoment(a.m, b.m));
  const out: (Numbers | null)[] = new Array(s.checkDays.length).fill(null);
  const states: (AppSnapshot | null)[] = new Array(s.checkDays.length).fill(null);
  let q = 0;
  const readAt = (k: number) => {
    const { m, i } = order[k];
    if (from && cmpMoment(m, from) < 0) return;
    hooks.atRead?.(rp, m);
    const st = rp.snapshot(m);
    states[i] = st;
    out[i] = numbers(st, m);
  };
  while (rp.next < rp.order.length) {
    const i = rp.order[rp.next];
    const m = appMomentOf(s.events[i]);
    for (; q < order.length && cmpMoment(m, order[q].m) > 0; q++) readAt(q);
    rp.step();
    hooks.afterStep?.(rp, i);
  }
  for (; q < order.length; q++) readAt(q);
  const end = endOf(s);
  return { nums: out, states, final: rp.snapshot(end), rp };
};

const baseOf = (s: Scenario, withForks = true): Base => {
  const rp = new AppReplay(s);
  const order = s.checkDays.map((m, i) => ({ m, i })).sort((a, b) => cmpMoment(a.m, b.m));
  const states: AppSnapshot[] = new Array(s.checkDays.length);
  const balances: BalInfo[] = [];
  let q = 0;
  while (rp.next < rp.order.length) {
    const i = rp.order[rp.next];
    const e = s.events[i];
    const m = appMomentOf(e);
    for (; q < order.length && cmpMoment(m, order[q].m) > 0; q++) states[order[q].i] = rp.snapshot(order[q].m);
    if (e.body.type === "updateBalance") {
      const fork = withForks ? forkReplay(rp, s) : (null as unknown as AppReplay);
      const before = rp.snapshot(e.enteredAt);
      rp.step();
      const made = new Map((rp as any).made as Map<number, string[]>);
      const after = rp.snapshot(e.enteredAt);
      const ids = made.get(i) ?? [];
      const own = after.transactions.find((tx: any) => tx?.isAdjustment && ids.includes(String(tx.id)));
      balances.push({ i, at: e.enteredAt, typed: e.body.typed, v2: isV2Balance(s, e), fork, before, after, ids, made, createdAt: own ? Number(own.createdAt) : undefined });
    } else rp.step();
  }
  for (; q < order.length; q++) states[order[q].i] = rp.snapshot(order[q].m);
  const end = endOf(s);
  const final = rp.snapshot(end);
  const nums = states.map((st, k) => numbers(st, s.checkDays[k]));
  return { states, nums, final, end, balances, hash: hashOf(nums, final) };
};

/** Only the base figures and hash (for C1.processRepeat / C1.freshProcess). */
export const baseHashOf = (s: Scenario) => baseOf(s).hash;

const compareNums = (T: Tally, key: string, s: Scenario, base: Numbers[], got: (Numbers | null)[], what: string) => {
  for (let k = 0; k < s.checkDays.length; k++) {
    const g = got[k];
    if (!g) continue;
    const f = firstDiff(base[k], g);
    T.check(key, !f, () => ({ moment: s.checkDays[k], what: `${what}: ${f} differs`, expected: f === "cash" ? "(cash)" : (base[k] as any)[f!], actual: f === "cash" ? "(cash)" : (g as any)[f!] }));
  }
};

// ---------------------------------------------------------------------------
// C-1: reconciliation is idempotent.

const c1 = (s: Scenario, b: Base, T: Tally) => {
  // Re-derived from a fresh, frozen copy of the same stored data.
  for (let k = 0; k < s.checkDays.length; k++) {
    const st = b.states[k];
    const m = s.checkDays[k];
    const data = { transactions: st.transactions, recurringTransactions: st.recurringTransactions, plan: st.plan };
    const before = storedOf(data);
    const frozen = deepFreeze(structuredClone(data));
    let n: Numbers | null = null;
    try {
      n = numbers({ scenario: s, moment: m, notes: [], ...frozen }, m);
      T.check("C1.readOnly", storedOf(frozen) === before && storedOf(data) === before, () => ({ moment: m, what: "reading the figures changed the stored data" }));
    } catch (e: any) {
      T.check("C1.readOnly", false, () => ({ moment: m, what: `reading frozen stored data threw (a write): ${String(e?.message).slice(0, 200)}` }));
      try {
        n = numbers({ scenario: s, moment: m, notes: [], ...structuredClone(data) }, m);
      } catch (e2) {
        T.error("C1.rederive", e2);
      }
    }
    if (n) {
      const f = firstDiff(b.nums[k], n);
      T.check("C1.rederive", !f, () => ({ moment: m, what: `${f} differs when the same stored data is read again`, expected: (b.nums[k] as any)[f!], actual: (n as any)[f!] }));
    }
  }
  // The same balance typed again (once, then twice more).
  const cands = b.balances.filter((x) => x.v2 && !sharesMinute(s, x.i) && !s.events.some((e) => e.body.type === "delete" && e.body.eventIndex === x.i));
  const picks = cands.length ? [cands[Math.floor(cands.length / 2)]] : [];
  for (const K of picks) {
    const e = s.events[K.i];
    const body = e.body as Extract<EventBody, { type: "updateBalance" }>;
    for (const copies of K === picks[0] ? [1, 2] : [1]) {
      const key = copies === 1 ? "C1.retype" : "C1.retypeTwice";
      try {
        const extra: Event[] = Array.from({ length: copies }, () => ({ at: e.at, enteredAt: e.enteredAt, body: { ...body } }));
        const sv: Scenario = { ...s, events: [...s.events, ...extra] };
        const f = forkReplay(K.fork, sv);
        f.step();
        const n0 = s.events.length;
        f.order = [...f.order.slice(0, f.next), ...extra.map((_, k) => n0 + k), ...f.order.slice(f.next)];
        for (let k = 0; k < copies; k++) f.step();
        const after = f.snapshot(K.at);
        const nb = numbers(after, K.at).B;
        T.check("C1.retypeB", nb === K.typed, () => ({ moment: K.at, what: `B after typing the balance again (${copies}x more)`, expected: K.typed, actual: nb }));
        if (copies === 1) {
          const again = appMigrate(after, K.at);
          T.check("C1.retypeMigrate", storedOf(again) === storedOf(after), () => ({ moment: K.at, what: "a migration run after the same balance typed again wrote to the stored data" }));
        }
        const r = replayScenario(sv, {}, f, K.at);
        compareNums(T, key, s, b.nums, r.nums, `the balance of event ${K.i} typed again ${copies}x`);
      } catch (err) {
        T.error(key, err);
      }
    }
  }
};

// ---------------------------------------------------------------------------
// C-2: repeated migrations never change financial results.

/** Every single write of a migration run, in the order the storage makes them (plan first, then each entry). */
const atomicWrites = (writes: { step: string; write: StepWrite }[]): StepWrite[] => {
  const out: StepWrite[] = [];
  for (const { write } of writes) {
    if (write.plan) out.push({ plan: write.plan });
    for (const en of write.entries ?? []) out.push({ entries: [en] });
  }
  return out;
};

const c2 = (s: Scenario, b: Base, T: Tally) => {
  const mig = migrationMomentOf(s);
  // 1x / 2x / 3x at the update moment (legacy budgets), stored byte for byte.
  let st0: AppSnapshot | null = null;
  if (mig) {
    try {
      const rp = new AppReplay(s);
      rp.advanceTo(minuteBefore(mig));
      st0 = rp.snapshot(minuteBefore(mig));
      const once = appMigrate(st0, mig);
      const twice = appMigrate(once, mig);
      const thrice = appMigrate(twice, mig);
      T.check("C2.thrice", storedOf(once) === storedOf(twice) && storedOf(twice) === storedOf(thrice), () => ({ moment: mig, what: "a second or third run at the update wrote to the stored data" }));
      const n1 = numbers(once, mig);
      const n3 = numbers(thrice, mig);
      const f = firstDiff(n1, n3);
      T.check("C2.thrice", !f, () => ({ moment: mig, what: `${f} differs after 3 runs`, expected: (n1 as any)[f!], actual: (n3 as any)[f!] }));
      // Interrupted after k of n single writes, then run again.
      const data0 = { plan: st0.plan, transactions: st0.transactions, recurringTransactions: st0.recurringTransactions };
      const stampRun = (data: typeof data0) => {
        const st = { ...st0!, ...data };
        return appMigrate(st, mig);
      };
      const full = runMigrationsLike(st0, mig);
      const atoms = atomicWrites(full.writes);
      const n = atoms.length;
      const cuts = [...new Set([1, Math.floor(n / 2), n - 1])].filter((k) => k > 0 && k < n);
      for (const k of cuts) {
        let data: any = data0;
        for (const w of atoms.slice(0, k)) data = applyStepWrite(data, w);
        const resumed = stampRun(data);
        T.check("C2.interrupted", storedOf(resumed) === storedOf(once), () => ({ moment: mig, what: `stopped after ${k} of ${n} writes and run again: the stored data differs from one whole run` }));
        const nr = numbers(resumed, mig);
        const fr = firstDiff(n1, nr);
        T.check("C2.interrupted", !fr, () => ({ moment: mig, what: `stopped after ${k} of ${n} writes and run again: ${fr} differs`, expected: (n1 as any)[fr!], actual: (nr as any)[fr!] }));
      }
      // Two phones: the partner's phone reads the entries in reverse order.
      const other = runMigrationsLike({ ...st0, transactions: [...st0.transactions].reverse(), recurringTransactions: [...st0.recurringTransactions].reverse() }, mig);
      const atomsB = atomicWrites(other.writes);
      let data: any = data0;
      for (let k = 0; k < Math.max(atoms.length, atomsB.length); k++) {
        if (atoms[k]) data = applyStepWrite(data, atoms[k]);
        if (atomsB[k]) data = applyStepWrite(data, atomsB[k]);
      }
      const both = { ...st0, ...data };
      T.check("C2.twoPhones", storedOf(both) === storedOf(once), () => ({ moment: mig, what: `two phones' writes interleaved (${atoms.length} + ${atomsB.length}) differ from one run` }));
      const nb = numbers(both, mig);
      const fb = firstDiff(n1, nb);
      T.check("C2.twoPhones", !fb, () => ({ moment: mig, what: `two phones: ${fb} differs`, expected: (n1 as any)[fb!], actual: (nb as any)[fb!] }));
    } catch (err) {
      T.error("C2.thrice", err);
    }
  }
  // Twice at first opening, every number at every moment (legacy budgets;
  // a new budget's first opening is in dailyReplay's three runs at Setup).
  const first = mig ?? s.start;
  if (mig) try {
    const sv: Scenario = { ...s, migrationRuns: [...(s.migrationRuns ?? []), first].sort(cmpMoment) };
    const r = replayScenario(sv);
    compareNums(T, "C2.twiceReplay", s, b.nums, r.nums, "steps run twice at first opening");
    T.check("C2.twiceReplay", storedOf(r.final) === storedOf(b.final), () => ({ moment: b.end, what: "final stored data differs (steps run twice at first opening)" }));
  } catch (err) {
    T.error("C2.twiceReplay", err);
  }
  // 3x at first opening, and again at every check moment and after every balance, delete and edit.
  try {
    const sv: Scenario = { ...s, migrationRuns: [...(s.migrationRuns ?? []), first, first].sort(cmpMoment) };
    const migrated = (m: Moment) => !mig || cmpMoment(m, mig) >= 0;
    const run = (rp: AppReplay, m: Moment) => {
      if (migrated(m)) (rp as any).migrateAt(m);
    };
    const r = replayScenario(sv, {
      atRead: (rp, m) => run(rp, m),
      afterStep: (rp, i) => {
        const t = sv.events[i].body.type;
        if (t === "updateBalance" || t === "delete" || t === "edit") run(rp, appMomentOf(sv.events[i]));
      },
    });
    compareNums(T, "C2.dailyReplay", s, b.nums, r.nums, "steps run 3x at first opening and at every check moment");
    T.check("C2.dailyReplay", storedOf(r.final) === storedOf(b.final), () => ({ moment: b.end, what: "final stored data differs (steps run at every check moment)" }));
  } catch (err) {
    T.error("C2.dailyReplay", err);
  }
  // Read back from the database, then the steps: nothing written.
  for (let k = 0; k < s.checkDays.length; k++) {
    const m = s.checkDays[k];
    if (mig && cmpMoment(m, mig) < 0) continue;
    try {
      const issues: string[] = [];
      const rb = { ...b.states[k], ...readBack(b.states[k], "restart", issues) };
      const again = appMigrate(rb, m);
      T.check("C2.afterReload", storedOf(again) === storedOf(rb), () => ({ moment: m, what: "the steps wrote to data read back from the database", actual: diffStored(rb, again) }));
    } catch (err) {
      T.error("C2.afterReload", err);
    }
  }
};

/**
 * runMigrations on a state with the context toApp.appMigrate gives it (the
 * scenario's settings; now = the moment; stamp = the update moment, else
 * the moment the budget began asking for pay to be confirmed), so its
 * writes are the ones appMigrate applies.
 */
const runMigrationsLike = (st: AppSnapshot, at: Moment) => {
  const s = st.scenario;
  prepareApp(s);
  let stamp: number;
  if (s.migratedAt) stamp = localDate(s.migratedAt).getTime();
  else if (s.rolloverFrom) {
    const [y, m] = s.rolloverFrom.split("-").map(Number);
    stamp = new Date(y, m - 1, 1).getTime();
  } else stamp = localDate(s.start).getTime() - 10 * 60000;
  return runMigrations({ plan: st.plan, transactions: st.transactions, recurringTransactions: st.recurringTransactions }, { now: localDate(at).getTime(), stamp });
};

/** The first stored difference between two states (for an example). */
const diffStored = (a: AppSnapshot | any, b: AppSnapshot | any): string => {
  if (JSON.stringify(a.plan) !== JSON.stringify(b.plan)) return `plan ${JSON.stringify(a.plan).slice(0, 200)} -> ${JSON.stringify(b.plan).slice(0, 200)}`;
  for (let k = 0; k < Math.max(a.transactions.length, b.transactions.length); k++) {
    const x = JSON.stringify(a.transactions[k]);
    const y = JSON.stringify(b.transactions[k]);
    if (x !== y) return `entry ${k}: ${String(x).slice(0, 300)} -> ${String(y).slice(0, 300)}`;
  }
  return "templates";
};

// ---------------------------------------------------------------------------
// C-3: several balances in one month.

/**
 * Past days of K's month before day(K), as the calendar reads them at
 * `now` (monthDays.dayReader, the calendar's and the week strip's source):
 * `days` (sorted, before day(K)), or every one.
 */
const pastDaysOf = (st: AppSnapshot, at: Moment, days?: string[]) => {
  const now = new Date(readTime(at));
  if (at.day.endsWith("-01")) return [];
  const { read } = dayReader({ transactions: st.transactions, recurringTransactions: st.recurringTransactions, plan: st.plan.saving, carryStart: carryStartOf(st.plan, now), now });
  const out: { day: string; figures: unknown }[] = [];
  const all: string[] = [];
  for (let d = firstOfMonth(at.day); cmpDay(d, at.day) < 0; d = addDays(d, 1)) all.push(d);
  for (const d of days ? all.filter((x) => days.includes(x)) : all) {
    const [y, mo, dd] = d.split("-").map(Number);
    out.push({ day: d, figures: read(new Date(y, mo - 1, dd)) });
  }
  return out;
};
/** The days compared: the 1st, each earlier balance's day, and the day before K's. */
const keyDaysOf = (K: BalInfo, earlier: BalInfo[]) => [firstOfMonth(K.at.day), ...earlier.map((x) => x.at.day), addDays(K.at.day, -1)];

/** The step checks for the newest balance entry after K (README §11 balanceSteps). */
const stepsOk = (after: AppSnapshot, K: BalInfo, deleted: Set<number>, s: Scenario): string | null => {
  // The newest balance entry of the month: the one with the latest createdAt.
  const monthOf = (tx: any) => {
    const d = new Date(Number(tx.date));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  };
  const inMonth = after.transactions.filter((tx: any) => tx?.isAdjustment && monthOf(tx) === monthKeyOfDay(K.at.day));
  if (!inMonth.length) return "no balance entry stored for the month";
  const newest = inMonth.reduce((a: any, x: any) => (Number(x.createdAt) > Number(a.createdAt) ? x : a));
  const steps = balanceStepsOf(newest);
  const digits = s.currency.digits;
  if (minorOf(Number(newest.balanceAnchor), digits) !== K.typed) return `the newest balance entry's anchor ${newest.balanceAnchor} is not K's typed figure`;
  // Each earlier step: its time is an earlier balance's, its anchor that balance's typed figure.
  const byAt = new Map<number, any>();
  for (const tx of inMonth) byAt.set(Number(tx.createdAt), tx);
  for (const st of steps.slice(0, -1)) {
    const tx = byAt.get(st.at);
    // A step of a balance deleted since (README is silent on deleting a balance that is not the newest): counted apart.
    if (!tx && deleted.has(st.at)) continue;
    if (!tx) return `step at ${st.at} matches no balance entry of the month`;
    if (st.anchor === undefined) return `step at ${st.at} (balance ${tx.adjustmentTo}) has no anchor`;
    if (minorOf(st.anchor, digits) !== minorOf(Number(tx.balanceAnchor ?? tx.adjustmentTo), digits)) return `step at ${st.at}: anchor ${st.anchor}, the balance typed ${tx.balanceAnchor ?? tx.adjustmentTo}`;
  }
  return null;
};

const multiOf = (s: Scenario, bals: BalInfo[]) => {
  const out: { K: BalInfo; earlier: BalInfo[] }[] = [];
  for (const K of bals) {
    if (!K.v2) continue;
    const earlier = bals.filter((x) => x !== K && x.v2 && cmpMoment(x.at, K.at) < 0 && monthKeyOfDay(x.at.day) === monthKeyOfDay(K.at.day) && !deletedBefore(s, x.i, K.at));
    if (earlier.length) out.push({ K, earlier });
  }
  return out;
};

const c3Balances = (s: Scenario, bals: BalInfo[], T: Tally, prefix: "C3." | "C3.synth", only?: Set<number>) => {
  const kB = prefix === "C3." ? "C3.balanceB" : "C3.synthBalanceB";
  for (const K of bals) {
    if (!K.v2 || (only && !only.has(K.i))) continue;
    const n = numbers(K.after, K.at);
    T.check(kB, n.B === K.typed, () => ({ moment: K.at, what: `B right after the balance of event ${K.i}`, expected: K.typed, actual: n.B }));
  }
  let pastBudget = prefix === "C3." ? Infinity : 5;
  let migrateBudget = prefix === "C3." ? Infinity : 6;
  for (const { K, earlier } of multiOf(s, bals)) {
    if (only && !only.has(K.i)) continue;
    if (prefix === "C3.") {
      const n = numbers(K.after, K.at);
      T.check("C3.balanceBMulti", n.B === K.typed, () => ({ moment: K.at, what: `B right after balance event ${K.i} (${earlier.length} earlier this month)`, expected: K.typed, actual: n.B }));
    }
    if (pastBudget-- > 0) try {
      const days = keyDaysOf(K, earlier);
      const a = pastDaysOf(K.before, K.at, days);
      const c = pastDaysOf(K.after, K.at, days);
      for (let d = 0; d < a.length; d++) {
        const x = JSON.stringify(a[d].figures);
        const y = JSON.stringify(c[d].figures);
        T.check(prefix === "C3." ? "C3.pastDays" : "C3.synthPastDays", x === y, () => ({ moment: K.at, what: `${a[d].day} changed when balance event ${K.i} was given`, expected: x.slice(0, 300), actual: y.slice(0, 300) }));
      }
    } catch (err) {
      T.error(prefix === "C3." ? "C3.pastDays" : "C3.synthPastDays", err);
    }
    try {
      // The entries of the balances deleted before K (their steps may stay in K's).
      const deleted = new Set<number>();
      for (const x of bals)
        if (x.createdAt !== undefined && deletedBefore(s, x.i, K.at)) deleted.add(x.createdAt);
      const why = stepsOk(K.after, K, deleted, s);
      T.check(prefix === "C3." ? "C3.steps" : "C3.synthSteps", !why, () => ({ moment: K.at, what: `balance event ${K.i}: ${why}` }));
    } catch (err) {
      T.error(prefix === "C3." ? "C3.steps" : "C3.synthSteps", err);
    }
    if (migrateBudget-- > 0) try {
      const again = appMigrate(K.after, K.at);
      const kM = prefix === "C3." ? "C3.migrateAfter" : "C3.synthMigrate";
      T.check(kM, storedOf(again) === storedOf(K.after), () => ({ moment: K.at, what: `a migration run after balance event ${K.i} wrote`, actual: diffStored(K.after, again) }));
      // Equal stored data gives equal figures; read them only when it differs.
      if (storedOf(again) !== storedOf(K.after)) {
        const n0 = numbers(K.after, K.at);
        const n1 = numbers(again, K.at);
        const f = firstDiff(n0, n1);
        T.check(kM, !f, () => ({ moment: K.at, what: `a migration run after balance event ${K.i} changed ${f}`, expected: (n0 as any)[f!], actual: (n1 as any)[f!] }));
      } else T.check(kM, true, () => ({ what: "" }));
    } catch (err) {
      T.error(prefix === "C3." ? "C3.migrateAfter" : "C3.synthMigrate", err);
    }
  }
};

/** 2-22 balances added to one month of the scenario (same day and different days), each typed with its own figure. */
export const withManyBalances = (s: Scenario): { sv: Scenario; added: number[] } | null => {
  const r = rngOf(s.seed, s.index, 3);
  const end = endOf(s);
  const firstDay = addDays(s.start.day, 1);
  if (cmpDay(firstDay, end.day) > 0) return null;
  // The month of the scenario's middle event (or of its start).
  const mid = s.events.length ? appMomentOf(s.events[Math.floor(s.events.length / 2)]).day : firstDay;
  const month = monthKeyOfDay(mid);
  let lo = cmpDay(firstOfMonth(mid), firstDay) < 0 ? firstDay : firstOfMonth(mid);
  const mig = migrationMomentOf(s);
  if (mig && cmpDay(lo, addDays(mig.day, 1)) < 0) lo = addDays(mig.day, 1);
  const hi = cmpDay(lastOfMonth(mid), end.day) > 0 ? end.day : lastOfMonth(mid);
  if (cmpDay(lo, hi) > 0 || monthKeyOfDay(lo) !== month) return null;
  const days: string[] = [];
  for (let d = lo; cmpDay(d, hi) <= 0; d = addDays(d, 1)) days.push(d);
  const n = 2 + Math.floor(r() * 21);
  const taken = new Set(s.events.map((e) => momentKey(appMomentOf(e))));
  const added: Event[] = [];
  let lastDay = days[Math.floor(r() * days.length)];
  for (let k = 0; k < n; k++) {
    const day = r() < 0.35 ? lastDay : days[Math.floor(r() * days.length)];
    lastDay = day;
    let minute = 360 + Math.floor(r() * 1000);
    while (taken.has(momentKey({ day, minute })) && minute < 1439) minute++;
    if (taken.has(momentKey({ day, minute }))) continue;
    taken.add(momentKey({ day, minute }));
    const base = Math.max(1000, Math.abs(s.openingBalance));
    const typed = r() < 0.15 && added.length ? (added[added.length - 1].body as any).typed : Math.round(base * (0.2 + r() * 1.6)) - (r() < 0.1 ? 2 * base : 0);
    added.push({ at: { day, minute }, enteredAt: { day, minute }, body: { type: "updateBalance", typed } });
  }
  if (added.length < 2) return null;
  const n0 = s.events.length;
  return { sv: { ...s, events: [...s.events, ...added] }, added: added.map((_, k) => n0 + k) };
};

const c3 = (s: Scenario, b: Base, T: Tally) => {
  c3Balances(s, b.balances, T, "C3.");
  const w = withManyBalances(s);
  if (!w) return;
  try {
    const bv = baseOf(w.sv, false);
    c3Balances(w.sv, bv.balances, T, "C3.synth", new Set(w.added));
  } catch (err) {
    T.error("C3.synthBalanceB", err);
  }
};

// ---------------------------------------------------------------------------
// C-4: same-day Yes / No answers.

type Item =
  | { kind: "pay" | "bill"; auto: boolean; templateId: string; occurrence: string; amount: number }
  | { kind: "spendAhead" | "incomeAhead"; eventIndex: number; amount: number };

const sameItem = (a: SameDayAnswer, it: Item) =>
  "templateId" in it ? "templateId" in a && a.templateId === it.templateId && a.occurrence === it.occurrence : "eventIndex" in a && a.eventIndex === it.eventIndex;

/** The items D19 asks about at balance K (point 1), with no answer at an earlier balance the same day. */
const itemsAt = (s: Scenario, b: Base, K: BalInfo): Item[] => {
  const day = K.at.day;
  const out: Item[] = [];
  const earlierSameDay = [
    ...(s.start.day === day ? [{ answers: s.openingSameDay ?? [] }] : []),
    ...b.balances.filter((x) => x !== K && x.v2 && x.at.day === day && cmpMoment(x.at, K.at) < 0).map((x) => ({ answers: (s.events[x.i].body as any).sameDay ?? [] })),
  ];
  const answeredEarlier = (it: Item) => earlierSameDay.some((x) => (x.answers as SameDayAnswer[]).some((a) => sameItem(a, it)));
  const editedTemplates = new Set(s.events.filter((e) => e.body.type === "editTemplate").map((e) => (e.body as any).templateId));
  const touched = (tid: string) =>
    s.events.some((e) => "templateId" in e.body && (e.body as any).templateId === tid && (e.body as any).occurrence === day && cmpMoment(appMomentOf(e), K.at) <= 0);
  for (const [list, kind] of [[s.pay, "pay"], [s.bills, "bill"]] as const)
    for (const t of list as any[]) {
      if (editedTemplates.has(t.id) || cmpDay(t.from, day) > 0) continue;
      if (!templateDays(t.rhythm, t.from, day).includes(day)) continue;
      if (touched(t.id)) continue;
      const it: Item = { kind, auto: kind === "pay" ? t.directDeposit : t.autoPay, templateId: t.id, occurrence: day, amount: t.amount };
      if (answeredEarlier(it)) continue;
      out.push(it);
    }
  s.events.forEach((e, j) => {
    const t = e.body.type;
    if ((t !== "spend" && t !== "income") || e.at.day !== day || cmpDay(e.enteredAt.day, day) >= 0) return;
    const method = (e.body as any).method;
    if (method === "applePay" || method === "partner") return;
    if (cmpMoment(appMomentOf(e), K.at) >= 0 || deletedBefore(s, j, K.at)) return;
    if (s.events.some((x) => (x.body.type === "confirmIncome" || x.body.type === "edit" || x.body.type === "wasInBalance") && (x.body as any).eventIndex === j && cmpMoment(appMomentOf(x), K.at) <= 0)) return;
    const ids = K.made.get(j) ?? [];
    const tx = K.before.transactions.find((x: any) => ids.includes(String(x.id)));
    if (!tx || tx.recurringTransactionId) return;
    const it: Item = { kind: t === "spend" ? "spendAhead" : "incomeAhead", eventIndex: j, amount: minorOf(Number(tx.amount), s.currency.digits) };
    if (answeredEarlier(it)) return;
    out.push(it);
  });
  return out;
};

const withAnswer = (s: Scenario, k: number, it: Item, ans: boolean | undefined): Scenario => {
  const e = s.events[k];
  const body = e.body as Extract<EventBody, { type: "updateBalance" }>;
  const rest = (body.sameDay ?? []).filter((a) => !sameItem(a, it));
  const add: SameDayAnswer[] = ans === undefined ? [] : ["templateId" in it ? { templateId: it.templateId, occurrence: it.occurrence, inBalance: ans } : { eventIndex: it.eventIndex, inBalance: ans }];
  const sameDay = [...rest, ...add];
  const { sameDay: _o, ...plain } = body;
  const nb = sameDay.length ? { ...plain, sameDay } : plain;
  const events = s.events.slice();
  events[k] = { ...e, body: nb };
  return { ...s, events };
};

const c4 = (s: Scenario, b: Base, T: Tally) => {
  // Stored answers right after each balance, and still at the end.
  for (const K of b.balances) {
    if (!K.v2) continue;
    const ans = (s.events[K.i].body as any).sameDay as SameDayAnswer[] | undefined;
    if (!ans?.length) continue;
    const entry = K.after.transactions.find((tx: any) => tx?.isAdjustment && K.ids.includes(String(tx.id)));
    // D19 point 1: an item settled by an entry the app took before the balance (the same minute included) is not asked.
    const settledBefore = (a: SameDayAnswer) =>
      "templateId" in a &&
      s.events.some((x, j) => {
        const b = x.body as any;
        if (j === K.i || b.templateId !== a.templateId || b.occurrence !== a.occurrence || !["tickPay", "tickBill", "payRest", "skip"].includes(b.type)) return false;
        const c = cmpMoment(appMomentOf(x), K.at);
        return c < 0 || (c === 0 && j < K.i);
      });
    // Replay positions (the app's order of the events).
    const posOf = new Map(K.fork.order.map((j, p) => [j, p] as const));
    const beforeK = (j: number) => (posOf.get(j) ?? Infinity) < K.fork.next;
    // README D19 point 3 (an answer Yes settles the item) with §8.5 P-4 and
    // P-13: an item that an earlier balance's answer (as changed by "Change"
    // or reversed by "Skip it anyway?" before K) holds as Yes is settled and
    // not asked again: K stores no answer for it.
    const yesBefore = (a: SameDayAnswer) => {
      if (!("templateId" in a)) return false;
      const key = `tick-${a.templateId}-${a.occurrence}`;
      const deleted = new Set(s.events.flatMap((x, j) => (x.body.type === "delete" && beforeK(j) ? [x.body.eventIndex] : [])));
      const state = new Map<number, boolean>();
      for (const j of K.fork.order.slice(0, K.fork.next)) {
        const x = s.events[j];
        const bx = x.body as any;
        if (bx.type === "updateBalance" && j !== K.i && !deleted.has(j)) {
          const found = (bx.sameDay ?? []).find((y: any) => y.templateId === a.templateId && y.occurrence === a.occurrence);
          if (found && b.balances.find((B) => B.i === j)?.after.transactions.some((tx: any) => tx?.isAdjustment && (b.balances.find((B) => B.i === j)?.ids ?? []).includes(String(tx.id)) && tx.sameDayIn?.[key] === found.inBalance)) state.set(j, found.inBalance);
        } else if (bx.type === "changeSameDay" && bx.templateId === a.templateId && bx.occurrence === a.occurrence && state.has(bx.eventIndex)) state.set(bx.eventIndex, bx.answer);
        else if (bx.type === "skip" && bx.reversal && bx.templateId === a.templateId && bx.occurrence === a.occurrence) for (const [k, v] of state) if (v) state.set(k, false);
      }
      return [...state.values()].some((v) => v === true);
    };
    for (const a of ans) {
      if (settledBefore(a)) continue;
      if (yesBefore(a)) {
        const key = `tick-${(a as any).templateId}-${(a as any).occurrence}`;
        T.check("C4.stored", !!entry && entry.sameDayIn?.[key] === undefined, () => ({ moment: K.at, what: `balance event ${K.i}: ${key}, settled by an earlier answer Yes, asked again`, expected: undefined, actual: entry?.sameDayIn?.[key] }));
        continue;
      }
      const keys = "templateId" in a ? [`tick-${a.templateId}-${a.occurrence}`] : (K.made.get(a.eventIndex) ?? []).map((id) => `entry-${id}`);
      for (const key of keys)
        T.check("C4.stored", !!entry && entry.sameDayIn?.[key] === a.inBalance, () => ({ moment: K.at, what: `balance event ${K.i}: answer ${key} not stored as given`, expected: a.inBalance, actual: entry ? entry.sameDayIn?.[key] : "(no balance entry)" }));
    }
    if (entry && !s.events.some((x) => x.body.type === "delete" && x.body.eventIndex === K.i)) {
      const end = b.final.transactions.find((tx: any) => String(tx.id) === String(entry.id));
      // README §8.5 P-13 (2026-12-21): a stored answer changes only by the
      // person's explicit reversal: "Change" on this balance (changeSameDay)
      // or "Skip it" at "Skip it anyway?" (skip with reversal: a Yes becomes
      // No). Each lands exactly, in the app's order, and is recorded in
      // sameDayChanged; nothing else ever changes an answer.
      const want: Record<string, boolean> = { ...(entry.sameDayIn ?? {}) };
      const changedKeys = new Set(Object.keys(entry.sameDayChanged ?? {}));
      for (const j of K.fork.order.slice(K.fork.next + 1)) {
        const bx = s.events[j]?.body as any;
        if (!bx) continue;
        const key = `tick-${bx.templateId}-${bx.occurrence}`;
        if (bx.type === "changeSameDay" && bx.eventIndex === K.i) {
          want[key] = bx.answer;
          changedKeys.add(key);
        } else if (bx.type === "skip" && bx.reversal && want[key] === true && entry.sameDayBy?.[key] !== "v1") {
          want[key] = false;
          changedKeys.add(key);
        }
      }
      T.check("C4.persist", !!end && canonJson(end.sameDayIn ?? {}) === canonJson(want), () => ({ moment: b.end, what: `balance event ${K.i}: stored answers at the end are not the answers given with their explicit reversals (P-13)`, expected: canonJson(want), actual: end ? canonJson(end.sameDayIn ?? {}) : "(entry gone)" }));
      const endChanged = [...Object.keys(end?.sameDayChanged ?? {})].sort().join(",");
      T.check("C4.persist", !!end && endChanged === [...changedKeys].sort().join(","), () => ({ moment: b.end, what: `balance event ${K.i}: the answers recorded as changed (sameDayChanged) are not exactly those reversed on purpose`, expected: [...changedKeys].sort().join(","), actual: endChanged }));
    }
  }
  // Saved and read back: values only; as the app reads after a restart (with the steps); as a partner reads it.
  const answersEnd = answersOfState(b.final.transactions);
  // Values only: each check moment's stored data written and read back, read again (no replay).
  try {
    const issues: string[] = [];
    for (let k = 0; k < s.checkDays.length; k++) {
      const m = s.checkDays[k];
      const rb = { ...b.states[k], ...readBack(b.states[k], "values", issues) };
      const n = numbers(rb, m);
      const f = firstDiff(b.nums[k], n);
      T.check("C4.reload", !f, () => ({ moment: m, what: `stored data read back (values): ${f} differs`, expected: (b.nums[k] as any)[f!], actual: (n as any)[f!] }));
    }
    const fin = readBack(b.final, "values", issues);
    const got = answersOfState(fin.transactions);
    for (const id of Object.keys(answersEnd)) T.check("C4.reload", got[id] === answersEnd[id], () => ({ moment: b.end, what: `balance entry ${id}: answers after reading back (values)`, expected: answersEnd[id], actual: got[id] }));
    T.check("C4.storeFormat", issues.length === 0, () => ({ what: `fields the database cannot store: ${[...new Set(issues)].slice(0, 5).join("; ")}` }));
  } catch (err) {
    T.error("C4.reload", err);
  }
  // One replay serves both: a phone opening the shared budget (after a
  // restart, or a partner's) reads it from the database and runs the steps.
  for (const mode of ["restart"] as ReadMode[]) {
    const key = "C4.restart";
    try {
      const issues: string[] = [];
      const reload = (rp: AppReplay, m: Moment) => {
        const rb = readBack({ transactions: rp.transactions, recurringTransactions: rp.recurring, plan: rp.plan }, mode, issues);
        rp.transactions = rb.transactions;
        rp.recurring = rb.recurringTransactions;
        rp.plan = rb.plan;
        if (mode === "restart" && (!migrationMomentOf(s) || cmpMoment(m, migrationMomentOf(s)!) >= 0)) (rp as any).migrateAt(m);
      };
      const r = replayScenario(s, {
        atRead: reload,
        afterStep: (rp, i) => {
          if (s.events[i].body.type === "updateBalance") reload(rp, appMomentOf(s.events[i]));
        },
      });
      compareNums(T, key, s, b.nums, r.nums, `stored data read back (${mode})`);
      const got = answersOfState(r.final.transactions);
      for (const id of Object.keys(answersEnd))
        T.check(key, got[id] === answersEnd[id], () => ({ moment: b.end, what: `balance entry ${id}: answers after reading back (${mode})`, expected: answersEnd[id], actual: got[id] }));
    } catch (err) {
      T.error(key, err);
    }
  }
  // D19 point 2 / 4: the same balance answered Yes, No, or not at all.
  let budget = 3;
  for (const K of b.balances) {
    if (budget <= 0) break;
    if (!K.v2 || sharesMinute(s, K.i)) continue;
    const items = itemsAt(s, b, K);
    for (const it of items) {
      if (budget-- <= 0) break;
      try {
        flipItem(s, b, K, it, T);
      } catch (err) {
        T.error("C4.flip", err);
      }
    }
  }
};

const flipItem = (s: Scenario, b: Base, K: BalInfo, it: Item, T: Tally) => {
  const nextDay: Moment = { day: addDays(K.at.day, 1), minute: 0 };
  const nextMonth: Moment = { day: addDays(lastOfMonth(K.at.day), 1), minute: 0 };
  const k2 = addMinute(K.at, 1);
  const read = (sv: Scenario, extra?: Event) => {
    const evs = extra ? [...sv.events, extra] : sv.events;
    const sx = extra ? { ...sv, events: evs } : sv;
    const f = forkReplay(K.fork, sx);
    f.order = [...f.order.slice(0, f.next + 1), ...(extra ? [evs.length - 1] : [])];
    f.step();
    const atK = numbers(f.snapshot(K.at), K.at);
    if (extra) f.step();
    const atK2 = k2 ? numbers(f.snapshot(k2), k2) : null;
    f.advanceTo(nextDay);
    const nd = numbers(f.snapshot(nextDay), nextDay);
    f.advanceTo(nextMonth);
    const nm = numbers(f.snapshot(nextMonth), nextMonth);
    return { atK, atK2, nd, nm };
  };
  const Y = read(withAnswer(s, K.i, it, true));
  const N = read(withAnswer(s, K.i, it, false));
  const U = read(withAnswer(s, K.i, it, undefined));
  const a = it.amount;
  const lbl = "templateId" in it ? `${it.kind}${it.auto ? "(auto)" : ""} ${it.templateId} ${it.occurrence}` : `${it.kind} event ${it.eventIndex}`;
  const eq = (name: string, x: number, y: number, m: Moment) => T.check("C4.flip", x === y, () => ({ moment: m, what: `${lbl} at balance event ${K.i}: ${name}`, expected: y, actual: x }));
  const le = (name: string, x: number, y: number, m: Moment) => T.check("C4.flip", x <= y, () => ({ moment: m, what: `${lbl} at balance event ${K.i}: ${name} (must be <=)`, expected: `<= ${y}`, actual: x }));
  const m = K.at;
  eq("B Yes = typed", Y.atK.B, K.typed, m);
  eq("B No = typed", N.atK.B, K.typed, m);
  eq("B unanswered = typed", U.atK.B, K.typed, m);
  if (it.kind === "pay" || it.kind === "incomeAhead") {
    eq("Rcv Yes - Rcv No = a", Y.atK.Rcv - N.atK.Rcv, a, m);
    eq("Rcv unanswered = Rcv No", U.atK.Rcv, N.atK.Rcv, m);
    eq("Exp No - Exp Yes = a", N.atK.Exp - Y.atK.Exp, a, m);
    eq("Exp unanswered = Exp Yes", U.atK.Exp, Y.atK.Exp, m);
    if (it.kind === "pay") {
      eq("SaveM unanswered = SaveM Yes", U.atK.SaveM, Y.atK.SaveM, m);
      eq("SaveM No = SaveM Yes", N.atK.SaveM, Y.atK.SaveM, m);
      le("L unanswered vs L Yes", U.atK.L, Y.atK.L, m);
      le("L unanswered vs L No", U.atK.L, N.atK.L, m);
      le("A unanswered vs A Yes", U.atK.A, Y.atK.A, m);
      le("A unanswered vs A No", U.atK.A, N.atK.A, m);
    }
    for (const [w, x] of [["next day", "nd"], ["next month", "nm"]] as const) {
      const mm = x === "nd" ? nextDay : nextMonth;
      eq(`B No = B Yes (${w})`, N[x].B, Y[x].B, mm);
      eq(`B unanswered = B Yes (${w})`, U[x].B, Y[x].B, mm);
    }
  } else {
    eq("Due No - Due Yes = a", N.atK.Due - Y.atK.Due, a, m);
    eq("Due unanswered = Due No", U.atK.Due, N.atK.Due, m);
    eq("DueBeforeP No - DueBeforeP Yes = a", N.atK.DueBeforeP - Y.atK.DueBeforeP, a, m);
    eq("DueBeforeP unanswered = DueBeforeP No", U.atK.DueBeforeP, N.atK.DueBeforeP, m);
    le("L unanswered vs L Yes", U.atK.L, Y.atK.L, m);
    le("A unanswered vs A Yes", U.atK.A, Y.atK.A, m);
    const outNo = it.kind === "spendAhead" || it.auto ? a : 0;
    for (const [w, x] of [["next day", "nd"], ["next month", "nm"]] as const) {
      const mm = x === "nd" ? nextDay : nextMonth;
      eq(`B Yes - B No = ${outNo} (${w})`, Y[x].B - N[x].B, outNo, mm);
      eq(`B unanswered = B Yes (${w})`, U[x].B, Y[x].B, mm);
    }
  }
  // D19 point 3: a newer balance the same day, same figure, answered again.
  if (!k2) return;
  const newer = (old: boolean | undefined, now: boolean) => {
    const sOld = withAnswer(s, K.i, it, old);
    const b0 = sOld.events[K.i].body as Extract<EventBody, { type: "updateBalance" }>;
    const keep = (b0.sameDay ?? []).filter((x) => !sameItem(x, it) && !("inBalance" in x && x.inBalance));
    const ansNow: SameDayAnswer = "templateId" in it ? { templateId: it.templateId, occurrence: it.occurrence, inBalance: now } : { eventIndex: it.eventIndex, inBalance: now };
    const extra: Event = { at: k2, enteredAt: k2, body: { type: "updateBalance", typed: K.typed, sameDay: [...keep, ansNow] } };
    const got = read(sOld, extra);
    const want = now ? Y : N;
    for (const [w, x, y, mm] of [
      ["just after", got.atK2!, want.atK2!, k2],
      ["next day", got.nd, want.nd, nextDay],
    ] as const) {
      const f = firstDiff(y, x);
      T.check("C4.changeLater", !f, () => ({ moment: mm, what: `${lbl}: answered ${old === undefined ? "nothing" : old ? "Yes" : "No"} at balance event ${K.i}, then ${now ? "Yes" : "No"} at a newer balance (${w}): ${f}`, expected: (y as any)[f!], actual: (x as any)[f!] }));
    }
  };
  newer(undefined, true);
  newer(undefined, false);
  newer(false, true);
};

// ---------------------------------------------------------------------------
// C-5: entries dated before a reconciled balance.

/** "YYYY-MM-DD" of a moment (ms) on this phone's clock (process TZ). */
const localDayOfMs = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const ENTRY_KINDS = new Set(["spend", "cardSpend", "income", "refund", "tickPay", "tickBill", "payRest", "moveToSavings", "takeFromSavings", "cardPayment"]);
const EDITABLE = new Set(["spend", "cardSpend", "income", "refund", "tickBill"]);
const CARD_START = "2026-12-01";

const moneyMomentOf = (e: Event): Moment =>
  e.body.type === "tickPay" || e.body.type === "tickBill" || e.body.type === "payRest"
    ? cmpDay(e.body.occurrence, e.at.day) < 0
      ? { day: e.body.occurrence, minute: 0 }
      : e.at
    : e.at;

const c5 = (s: Scenario, b: Base, T: Tally, model: ModelApi | null) => {
  const v2 = b.balances.filter((K) => K.v2 && !sharesMinute(s, K.i) && !s.events.some((x) => x.body.type === "delete" && x.body.eventIndex === K.i));
  if (!v2.length) return;
  const picks = [...new Set([v2[v2.length - 1], ...spread(v2, 1)])];
  // Replays to the end (B at every later check moment) for at most 3 changes.
  let laterBudget = 3;
  const hasOlder = s.events.some((e) => e.body.type === "cardExcessIs" && e.body.answer === "olderBalance");
  // README D21 with §8.5 P-6 (2026-12-21): "Part of it" (split): the older-debt portion is fixed as answered and
  // the rest is a credit on the card, so a card entry moves C as the reference model (model.ts) moves it.
  const hasSplit = s.events.some((e) => e.body.type === "cardExcessIs" && e.body.answer === "split");
  const hasSetSavings = s.events.some((e) => e.body.type === "setSavings");
  const autoIds = new Set([...s.pay.filter((p) => p.directDeposit).map((p) => p.id), ...s.bills.filter((x) => x.autoPay).map((x) => x.id)]);
  const tpl = (id: string): any => [...s.pay, ...s.bills].find((t) => t.id === id);
  for (const K of picks) {
    const c = addMinute(K.at, 1);
    if (!c) continue;
    const pos = K.fork.next;
    const nextIdx = b.balances.length && pos + 1 < K.fork.order.length ? K.fork.order[pos + 1] : -1;
    if (nextIdx >= 0 && cmpMoment(appMomentOf(s.events[nextIdx]), c) <= 0) continue;
    // Entries inside K: made before it, money moment at or before it, still there, not referenced later.
    const madeMap = K.made;
    const inside: { j: number; tx: any }[] = [];
    s.events.forEach((e, j) => {
      if (!ENTRY_KINDS.has(e.body.type) || cmpMoment(appMomentOf(e), K.at) >= 0 || cmpMoment(moneyMomentOf(e), K.at) > 0) return;
      if (cmpMoment(e.enteredAt, s.start) <= 0 || referencedBy(s, j)) return;
      const ids = madeMap.get(j) ?? [];
      if (ids.length !== 1) return;
      const tx = K.after.transactions.find((x: any) => String(x.id) === ids[0]);
      if (!tx) return;
      inside.push({ j, tx });
    });
    // One of each kind first, then the rest.
    const byKind = new Map<string, { j: number; tx: any }[]>();
    for (const x of inside) {
      const k = `${s.events[x.j].body.type}:${(s.events[x.j].body as any).method ?? ""}`;
      byKind.set(k, [...(byKind.get(k) ?? []), x]);
    }
    const targets = spread([...byKind.values()].map((l) => l[l.length - 1]), K === picks[0] ? 3 : 1);
    const runChange = (label: string, extra: Event[], expect: (before: Numbers, after: Numbers, modelDelta: (fld: keyof Numbers) => number | null) => void, laterSame: boolean, withModel = true) => {
      const sv: Scenario = { ...s, events: [...s.events, ...extra] };
      let mPair: [Numbers, Numbers] | null | undefined;
      const modelDelta = (fld: keyof Numbers): number | null => {
        if (!model) return null;
        if (mPair === undefined) {
          try {
            mPair = [model.numbersAt(s, c), model.numbersAt(sv, c)];
          } catch {
            mPair = null;
          }
        }
        return mPair ? (mPair[1][fld] as number) - (mPair[0][fld] as number) : null;
      };
      const f = forkReplay(K.fork, sv);
      f.step();
      const n0 = s.events.length;
      f.order = [...f.order.slice(0, f.next), ...extra.map((_, k) => n0 + k), ...f.order.slice(f.next)];
      const before = numbers(f.snapshot(c), c);
      T.check("C5.synthBeforeTyped", before.B === K.typed, () => ({ moment: c, what: `B just after balance event ${K.i}`, expected: K.typed, actual: before.B }));
      for (let k = 0; k < extra.length; k++) f.step();
      const after = numbers(f.snapshot(c), c);
      expect(before, after, modelDelta);
      if (laterSame && laterBudget-- > 0) {
        const r = replayScenario(sv, {}, f, c);
        for (let k = 0; k < s.checkDays.length; k++) {
          const g = r.nums[k];
          if (!g) continue;
          T.check("C5.synthB", g.B === b.nums[k].B, () => ({ moment: s.checkDays[k], what: `${label}: B later`, expected: b.nums[k].B, actual: g.B }));
        }
      }
      if (model && withModel) {
        try {
          const mb = model.numbersAt(s, c);
          const ma = model.numbersAt(sv, c);
          for (const fld of ["B", "Rcv", "Exp", "Due", "C", "SaveM", "S", "R", "L", "DueBeforeP", "Ahead", "A"] as (keyof Numbers)[]) {
            const da = (after[fld] as number) - (before[fld] as number);
            const dm = (ma[fld] as number) - (mb[fld] as number);
            T.check("C5.synthModel", same(da, dm), () => ({ moment: c, what: `${label}: ${fld} moved by ${da} in the app, by ${dm} in the model`, expected: dm, actual: da }));
          }
        } catch (err) {
          T.error("C5.synthModel", err);
        }
      }
    };
    for (const { j, tx } of targets) {
      const e = s.events[j];
      const t = e.body.type;
      const amt = minorOf(Number(tx.amount), s.currency.digits);
      const isCard = t === "cardSpend" || (t === "refund" && (e.body as any).to === "card");
      const cardOk = isCard && !hasOlder && !hasSplit && cmpDay(e.at.day, CARD_START) >= 0 && !s.events.some((x) => x.body.type === "cardSet" && cmpMoment(x.enteredAt, s.start) > 0);
      const tid = (e.body as any).templateId as string | undefined;
      const autoTick = !!tid && autoIds.has(tid);
      // Entered ahead for K's own day: a D19 item at K, inside or not as answered (README D19 points 1-4).
      const d19Item = e.at.day === K.at.day && cmpDay(e.enteredAt.day, K.at.day) < 0;
      const label = (what: string) => `${what} of event ${j} (${t}${(e.body as any).method ? ":" + (e.body as any).method : ""}, ${amt}) after balance event ${K.i}`;
      const legit = (before: Numbers, after: Numbers, newAmt: number | null, lbl: string, modelDelta: (fld: keyof Numbers) => number | null) => {
        if (d19Item) return;
        const d = (newAmt ?? 0) - amt;
        const ex = (name: string, got: number, want: number) => T.check("C5.synthLegit", got === want, () => ({ moment: c, what: `${lbl}: ${name}`, expected: want, actual: got }));
        const sameMonth = monthKeyOfDay(moneyMomentOf(e).day) === monthKeyOfDay(K.at.day);
        if ((t === "spend") && !tx.recurringTransactionId && sameMonth)
          for (const fld of ["B", "Rcv", "Exp", "Due", "C", "SaveM", "S", "L", "DueBeforeP", "Ahead", "A"] as (keyof Numbers)[]) ex(`${fld} unchanged (E74: bank spending)`, after[fld] as number, before[fld] as number);
        if (cardOk) {
          const sign = t === "cardSpend" ? 1 : -1;
          ex("C moved by the card change", after.C - before.C, sign * d);
        }
        if (isCard && hasSplit && !hasOlder && cmpDay(e.at.day, CARD_START) >= 0) {
          const want = modelDelta("C");
          if (want === null) T.error("C5.synthLegit", new Error(`${lbl}: P-6 split: no reference model to give C's movement`));
          else ex("C moved as P-6 'Part of it' gives (older-debt portion fixed, the rest a card credit; reference model)", after.C - before.C, want);
        }
        // S is linear in the moves (README §3 S) while no take-out after this one would go past the savings (D9).
        const takeOutAfter = s.events.some((x, k) => k !== j && x.body.type === "takeFromSavings" && cmpMoment(appMomentOf(x), appMomentOf(e)) > 0);
        // A move of a legacy month (before rolloverFrom) is part of the legacy figure fixed at the update (D20 point 3): left out.
        const legacyMonth = !!s.rolloverFrom && monthKeyOfDay(e.at.day) < s.rolloverFrom;
        // Only moves in: a take-out may have come from the month's saving held, not from S (README §3 S).
        if (t === "moveToSavings" && !hasSetSavings && !takeOutAfter && !legacyMonth && newAmt === null) ex("S moved by the savings move", after.S - before.S, t === "moveToSavings" ? -amt : amt);
        // An occurrence due on a balance's own day is a D19 item once its tick goes (README D19 point 4): left out here.
        const occDay = (e.body as any).occurrence as string | undefined;
        const d19Day = !!occDay && (occDay === s.start.day || s.events.some((x) => x.body.type === "updateBalance" && x.enteredAt.day === occDay));
        // README D19 point 3 with §8.5 P-4 and P-13: the answers the balances hold for this occurrence (as stored, Change included).
        const occKey = `tick-${tid}-${(e.body as any).occurrence}`;
        const answersHeld = K.after.transactions.filter((x: any) => x?.isAdjustment && typeof x.sameDayIn?.[occKey] === "boolean").map((x: any) => x.sameDayIn[occKey] as boolean);
        const settledYes = answersHeld.includes(true);
        if ((t === "tickBill" || t === "tickPay") && !autoTick && !d19Day && settledYes && sameMonth && monthKeyOfDay((e.body as any).occurrence) === monthKeyOfDay(K.at.day)) {
          // Answered "Yes, already in this balance": settled by that answer; the tick only records it,
          // so removing it moves nothing (D19 point 5, P-13: a confirmed fact is never erased silently).
          for (const fld of (t === "tickBill" ? ["Due", "L"] : ["Rcv", "Exp"]) as (keyof Numbers)[]) ex(`${fld} unchanged: the occurrence stays settled by an answer Yes (D19 point 3, P-13)`, (after[fld] as number) - (before[fld] as number), 0);
          return;
        }
        if (t === "tickBill" && !autoTick && !d19Day && sameMonth && monthKeyOfDay((e.body as any).occurrence) === monthKeyOfDay(K.at.day)) {
          const tp = tpl(tid!);
          const others = s.events.some((x, k) => k !== j && "templateId" in x.body && (x.body as any).templateId === tid && (x.body as any).occurrence === (e.body as any).occurrence);
          if (tp && !tp.amountVaries && amt === tp.amount && !others && (newAmt === null || newAmt < amt)) {
            ex("Due moved by what the tick no longer pays (E74)", after.Due - before.Due, -d);
            ex("L moved by minus that (E74)", after.L - before.L, d);
          }
        }
        if (t === "tickPay" && !autoTick && !d19Day && newAmt === null && sameMonth && monthKeyOfDay((e.body as any).occurrence) === monthKeyOfDay(K.at.day)) {
          const others = s.events.some((x, k) => k !== j && "templateId" in x.body && (x.body as any).templateId === tid && (x.body as any).occurrence === (e.body as any).occurrence);
          const tp = tpl(tid!);
          if (!others && tp) {
            ex("Rcv moved by minus the tick's amount (D22 point 3)", after.Rcv - before.Rcv, -amt);
            // Expected again with its scheduled amount (README D19 notation: a tick's amount only while it exists),
            // when the tick paid that amount (pay ticked with another amount may set what is expected next).
            // README §8.5 P-4 (2026-12-21): pay late at K (due before K's day) with no answer is in question at K:
            // not received and not still to come, so not expected again. When a balance holds an answer No for it, the
            // newest asking balance decides (No, or in question when a newer one left it unanswered): Rcv only is checked.
            const lateAtK = cmpDay((e.body as any).occurrence, K.at.day) < 0;
            // With answers held (none Yes): the newest answer of the balances that ask about it decides
            // (README D19 point 3, P-4, P-13: an answer changed on purpose counts from when it was changed):
            // No, still to come (expected again); not answered by the newest, in question (not expected).
            const occDay = (e.body as any).occurrence as string;
            const occMonth = monthKeyOfDay(occDay);
            const askers = K.after.transactions
              .filter((x: any) => x?.isAdjustment && x.sameDayBy?.[occKey] !== "v1" && Number(x.createdAt) > 0)
              .filter((x: any) => {
                const d = localDayOfMs(Number(x.createdAt));
                return d > occDay && monthKeyOfDay(d) === occMonth;
              })
              .map((x: any) => {
                const v = x.sameDayIn?.[occKey];
                const changed = Number(x.sameDayChanged?.[occKey]) || 0;
                return { v: typeof v === "boolean" ? v : undefined, at: typeof v === "boolean" ? Math.max(Number(x.createdAt), changed) : Number(x.createdAt) };
              })
              .sort((a: any, b: any) => a.at - b.at);
            const newest = askers.length ? askers[askers.length - 1].v : undefined;
            const wantExp = !lateAtK && !answersHeld.length ? tp.amount : newest === false ? tp.amount : 0;
            if (amt === tp.amount)
              ex(
                !answersHeld.length && !lateAtK
                  ? "Exp moved by the scheduled pay, expected again (D22 point 3)"
                  : newest === false
                  ? "Exp moved by the scheduled pay: the newest answer is No, still to come (D19 point 3, P-4)"
                  : "Exp unchanged: late pay in question at the balance (P-4)",
                after.Exp - before.Exp,
                wantExp
              );
          }
        }
      };
      // Delete.
      try {
        runChange(
          label("delete"),
          [{ at: c, enteredAt: c, body: { type: "delete", eventIndex: j } }],
          (before, after, md) => {
            T.check("C5.synthB", after.B === before.B, () => ({ moment: c, what: `${label("delete")}: B`, expected: before.B, actual: after.B }));
            legit(before, after, null, label("delete"), md);
          },
          !autoTick && !d19Item
        );
      } catch (err) {
        T.error("C5.synthB", err);
      }
      // Edit.
      if (EDITABLE.has(t)) {
        const newAmt = amt >= 3 ? amt - Math.floor(amt / 3) : amt + 1;
        try {
          runChange(
            label(`edit to ${newAmt}`),
            [{ at: c, enteredAt: c, body: { type: "edit", eventIndex: j, amount: newAmt } }],
            (before, after, md) => {
              T.check("C5.synthB", after.B === before.B, () => ({ moment: c, what: `${label("edit")}: B`, expected: before.B, actual: after.B }));
              legit(before, after, newAmt, label(`edit to ${newAmt}`), md);
            },
            !autoTick && !d19Item
          );
        } catch (err) {
          T.error("C5.synthB", err);
        }
      }
    }
    // Adds after K for a day before it (no other balance between that day and K).
    const day = addDays(K.at.day, -1);
    const at: Moment = { day, minute: 720 };
    const between = s.events.some((x) => x.body.type === "updateBalance" && cmpMoment(x.enteredAt, at) >= 0 && cmpMoment(x.enteredAt, K.at) < 0);
    if (K !== picks[0] || between || cmpMoment(at, s.start) <= 0 || cmpMoment(at, migrationMomentOf(s) ?? s.start) <= 0) continue;
    const r = rngOf(s.seed, s.index, 5 + K.i);
    const a = Math.max(1, Math.round(Math.abs(s.openingBalance) * (0.01 + r() * 0.05)));
    const adds: { body: EventBody; out: number; inn: number; card: number; enteredSame: boolean }[] = [
      { body: { type: "spend", amount: a, name: "Lunch", category: "Food", method: "manual" }, out: a, inn: 0, card: 0, enteredSame: false },
      { body: { type: "spend", amount: a + 1, name: "Groceries", category: "Food", method: "partner" }, out: a + 1, inn: 0, card: 0, enteredSame: false },
      { body: { type: "spend", amount: a + 2, name: "Coffee", category: "Food", method: "applePay" }, out: a + 2, inn: 0, card: 0, enteredSame: false },
      { body: { type: "income", amount: a + 3, name: "Gift", method: "manual" }, out: 0, inn: a + 3, card: 0, enteredSame: false },
      ...(cmpDay(day, CARD_START) >= 0
        ? [
            { body: { type: "cardSpend", amount: a + 4, name: "Shoes", category: "Shopping", method: "manual" } as EventBody, out: 0, inn: 0, card: a + 4, enteredSame: false },
            { body: { type: "refund", amount: a + 5, to: "card", name: "Shoes back", method: "manual" } as EventBody, out: 0, inn: 0, card: -(a + 5), enteredSame: false },
          ]
        : []),
    ];
    for (const ad of adds) {
      const method = (ad.body as any).method;
      const answers = ad.body.type === "cardSpend" || ad.body.type === "refund" ? [undefined] : method === "manual" ? [undefined, true, false] : method === "partner" ? [undefined, false] : [undefined, true];
      for (const ans of answers as (boolean | undefined)[]) {
        const n0 = s.events.length;
        const evs: Event[] = [{ at, enteredAt: c, body: ad.body }];
        if (ans !== undefined) evs.push({ at: c, enteredAt: c, body: { type: "wasInBalance", eventIndex: n0, answer: ans } });
        const lbl = `add ${ad.body.type}:${(ad.body as any).method} ${(ad.body as any).amount} dated ${day} after balance event ${K.i}, answered ${ans === undefined ? "nothing" : ans ? "Yes" : "No"}`;
        try {
          runChange(
            lbl,
            evs,
            (before, after, md) => {
              const want = ans === true ? 0 : ad.out ? -ad.out : ad.inn && ans === false ? ad.inn : 0;
              T.check("C5.synthAddB", after.B - before.B === want, () => ({ moment: c, what: `${lbl}: B moved`, expected: want, actual: after.B - before.B }));
              if (ad.card && !hasOlder && !hasSplit && !s.events.some((x) => x.body.type === "cardSet")) T.check("C5.synthLegit", after.C - before.C === ad.card, () => ({ moment: c, what: `${lbl}: C moved`, expected: ad.card, actual: after.C - before.C }));
              if (ad.card && !hasOlder && hasSplit && !s.events.some((x) => x.body.type === "cardSet")) {
                const wantC = md("C");
                if (wantC === null) T.error("C5.synthLegit", new Error(`${lbl}: P-6 split: no reference model to give C's movement`));
                else T.check("C5.synthLegit", after.C - before.C === wantC, () => ({ moment: c, what: `${lbl}: C moved as P-6 'Part of it' gives (reference model)`, expected: wantC, actual: after.C - before.C }));
              }
              if (ad.out && monthKeyOfDay(day) === monthKeyOfDay(K.at.day))
                T.check("C5.synthLegit", after.L - before.L === (ans === true ? 0 : -ad.out), () => ({ moment: c, what: `${lbl}: L moved (E74)`, expected: ans === true ? 0 : -ad.out, actual: after.L - before.L }));
            },
            false,
            false
          );
        } catch (err) {
          T.error("C5.synthAddB", err);
        }
      }
    }
  }
};

// ---------------------------------------------------------------------------
// One scenario, every check.

export interface Options {
  /** Run P9, P10, P11 too (their sub-checks as "P9:<key>" etc.). */
  properties?: boolean;
  /** Only these checks ("C1".."C5"); all when absent. */
  only?: string[];
}

/** Time spent per check in this process (ms), for tuning. */
export const PHASE_MS: Record<string, number> = {};

export const sixChecksOf = (s: Scenario, tz: string, model: ModelApi | null, options: Options = {}): ScenarioResult => {
  const t0 = performance.now();
  const T = new Tally(s, tz);
  let hash = "";
  try {
    const t1 = performance.now();
    const b = baseOf(s);
    PHASE_MS.base = (PHASE_MS.base ?? 0) + performance.now() - t1;
    hash = b.hash;
    for (const [name, fn] of [
      ["C1", () => c1(s, b, T)],
      ["C2", () => c2(s, b, T)],
      ["C3", () => c3(s, b, T)],
      ["C4", () => c4(s, b, T)],
      ["C5", () => c5(s, b, T, model)],
    ] as const) {
      if (options.only && !options.only.includes(name)) continue;
      try {
        const t1 = performance.now();
        fn();
        PHASE_MS[name] = (PHASE_MS[name] ?? 0) + performance.now() - t1;
      } catch (err: any) {
        T.errors.push(`${name}: ${String(err?.stack || err).split("\n").slice(0, 3).join(" | ")}`);
      }
    }
  } catch (err: any) {
    T.errors.push(`base replay: ${String(err?.stack || err).split("\n").slice(0, 3).join(" | ")}`);
  }
  if (options.properties !== false)
    for (const p of ["P9", "P10", "P11"] as const) {
      try {
        const run = PROPERTIES[p](s, { model, tz });
        for (const [k, n] of Object.entries(run.checksByKey ?? {})) {
          const key = `${p}:${k}`;
          const t = (T.subs[key] ??= [0, 0]);
          t[0] += n;
          t[1] += run.failedFields?.[k] ?? 0;
        }
        for (const f of run.failures.slice(0, 2)) T.ex.push({ seed: s.seed, index: s.index, tz, key: `${p}:${String(f.field ?? "-").split(":")[0]}`, moment: f.moment, what: f.message, expected: f.expected, actual: f.actual });
      } catch (err: any) {
        T.errors.push(`${p}: ${String(err?.message || err)}`);
      }
    }
  return { seed: s.seed, index: s.index, tz, ms: Math.round(performance.now() - t0), hash, subs: T.subs, ex: T.ex, errors: T.errors };
};

// ---------------------------------------------------------------------------
// C-6: every finding has a permanent test.

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

export interface InventoryRow {
  id: string;
  kind: "found" | "oracles-found" | "customers-found" | "finding";
  /** Where it is named. */
  source: string;
  /** The tests that replay it (file: test name). */
  tests: string[];
  status: "active" | "todo" | "locked" | "open" | "none";
  reason?: string;
  locked?: boolean;
}

/** Every saved failure and every finding id named in this round's logs, with the tests that replay it. */
export const inventory = () => {
  const rows: InventoryRow[] = [];
  const testsDir = join(ROOT, "tests");
  const testFiles = readdirSync(testsDir).filter((f) => f.endsWith(".test.mts"));
  const testSrc = new Map(testFiles.map((f) => [f, readFileSync(join(testsDir, f), "utf8")]));
  // Tests: name, whether todo, and the reason.
  interface T0 {
    file: string;
    name: string;
    todo: string | null;
    body: string;
  }
  const allTests: T0[] = [];
  for (const [file, src] of testSrc) {
    const re = /\btest(\.todo)?\(\s*(["'`])((?:\\.|(?!\2).)*)\2\s*,\s*([^\n]*)/g;
    let m: RegExpExecArray | null;
    const starts: { i: number; name: string; todo: string | null }[] = [];
    while ((m = re.exec(src))) {
      const rest = m[4];
      const todoM = /^todo\(\s*(["'`])((?:\\.|(?!\1).)*)\1/.exec(rest) || /^\{\s*todo:\s*(["'`])((?:\\.|(?!\1).)*)\1/.exec(rest);
      starts.push({ i: m.index, name: m[3], todo: m[1] ? "test.todo" : todoM ? todoM[2] : /^\{\s*todo\b/.test(rest) ? "todo" : null });
    }
    starts.forEach((t, k) => allTests.push({ file, name: t.name, todo: t.todo, body: src.slice(t.i, k + 1 < starts.length ? starts[k + 1].i : src.length) }));
  }
  const strictTodo = (t: T0) => t.todo !== null;
  // Found files: replayed by moneyFound.test.mts (one test per file); locked = must pass.
  const lockFile = join(ROOT, "tests/money/found/fixed.json");
  const lock = JSON.parse(readFileSync(lockFile, "utf8"));
  const reopened = new Set((lock.reopened ?? []).map((r: any) => r.file));
  const locked = new Set((lock.fixed ?? []).filter((f: string) => !reopened.has(f)));
  for (const f of readdirSync(join(ROOT, "tests/money/found")).filter((x) => x.endsWith(".json") && x !== "fixed.json").sort()) {
    const named = allTests.filter((t) => t.file !== "moneyFound.test.mts" && t.body.includes(f.replace(/\.json$/, "")));
    const data = JSON.parse(readFileSync(join(ROOT, "tests/money/found", f), "utf8"));
    const isLocked = locked.has(f);
    rows.push({
      id: f,
      kind: "found",
      source: "tests/money/found",
      tests: [`moneyFound.test.mts: ${f}`, ...named.map((t) => `${t.file}: ${t.name}`)],
      status: isLocked ? "locked" : "open",
      ...(isLocked ? {} : { reason: String(data.mr ?? data.why ?? data.cause ?? "").slice(0, 200) || "(no reason in the file)" }),
      locked: isLocked,
    });
  }
  // Saved disagreements of the two reference models (stage fix-1): replayed
  // by regressionsFinalFix.test.mts, a todo while the README gap is open.
  const oraDir = join(ROOT, "tests/money/found/oracles");
  for (const f of existsSync(oraDir) ? readdirSync(oraDir).filter((x) => x.endsWith(".json")).sort() : []) {
    const base = f.replace(/\.json$/, "");
    const named = allTests.filter((t) => t.body.includes(base));
    const data = JSON.parse(readFileSync(join(oraDir, f), "utf8"));
    rows.push({
      id: f,
      kind: "oracles-found",
      source: "tests/money/found/oracles",
      tests: named.map((t) => `${t.file}: ${t.name}${t.todo ? ` [todo: ${t.todo}]` : ""}`),
      status: !named.length ? "none" : named.every(strictTodo) ? "todo" : "active",
      ...(named.length && named.every(strictTodo) ? { reason: named.map((t) => t.todo).join("; ") } : {}),
      ...(named.length ? {} : { reason: String(data.reading ?? "").slice(0, 200) }),
    });
  }
  for (const f of readdirSync(join(ROOT, "tests/money/customers-found")).filter((x) => x.endsWith(".json")).sort()) {
    const base = f.replace(/\.json$/, "");
    const named = allTests.filter((t) => t.body.includes(base));
    rows.push({
      id: f,
      kind: "customers-found",
      source: "tests/money/customers-found",
      tests: named.map((t) => `${t.file}: ${t.name}`),
      status: !named.length ? "none" : named.every(strictTodo) ? "todo" : "active",
      ...(named.length && named.every(strictTodo) ? { reason: named.map((t) => t.todo).join("; ") } : {}),
    });
  }
  // Finding ids named in this round's logs: big-runs (BR), customers
  // (CUST, CF1/CF2), MR ids, six-checks (SC), and the triage stages' app
  // fixes (rows "| R<n> |" of fixlog-R2-triage-*.md).
  const docs = join(ROOT, "docs/money-rules");
  const sources = readdirSync(docs).filter((f) => /^fixlog-R2-.*\.md$/.test(f) || f === "customer-outcomes.md");
  const ids = new Map<string, Set<string>>();
  const note = (id: string, f: string) => (ids.get(id) ?? ids.set(id, new Set()).get(id)!).add(f);
  const triageTests = new Map<string, string[]>();
  const idRe = /\b(BR-\d+[a-z]?|CUST-\d+|CF[12]-\d+|MR-\d+|SC-\d+)\b/g;
  for (const f of sources) {
    const src = readFileSync(join(docs, f), "utf8");
    let m: RegExpExecArray | null;
    while ((m = idRe.exec(src))) note(m[1], f);
    if (/^fixlog-R2-triage-\d\.md$/.test(f))
      for (const row of src.matchAll(/^\| (R\d+[a-z]?) \|(.*)$/gm)) {
        note(`triage ${row[1]}`, f);
        // The test a row names (its last cell, in quotes) stands for it too.
        for (const q of [...row[2].matchAll(/"([^"]*)"/g)].filter((x) => x[1].length >= 20)) (triageTests.get(`triage ${row[1]}`) ?? triageTests.set(`triage ${row[1]}`, []).get(`triage ${row[1]}`)!).push(q[1].slice(0, 40));
      }
  }
  // bugs.md: an MR row names its example (#index) and the finding it came from (BR-n, SC-n).
  const bugs = readFileSync(join(docs, "bugs.md"), "utf8");
  const mrRow = (id: string) => bugs.split("\n").find((l) => l.startsWith(`| ${id} |`)) ?? "";
  const word = (x: string) => new RegExp(`(^|[^A-Za-z0-9-])${x.replace(/[#-]/g, (c) => `\\${c}`)}(?![0-9A-Za-z])`);
  for (const [id, where] of [...ids].sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true }))) {
    let aliases = [id];
    if (id.startsWith("MR-")) aliases = [id, ...(mrRow(id).match(/\b(?:BR|SC)-\d+[a-z]?\b|#\d{3,}/g) ?? [])];
    if (id.startsWith("triage ")) aliases = [];
    const named = allTests.filter((t) =>
      id.startsWith("triage ")
        ? new RegExp(`^${id.slice(7)}\\b`).test(t.name) || (triageTests.get(id) ?? []).some((q) => t.name.includes(q))
        : aliases.some((a) => word(a).test(t.name) || word(a).test(t.body))
    );
    const active = named.filter((t) => !strictTodo(t));
    rows.push({
      id,
      kind: "finding",
      source: [...where].sort().join(", "),
      tests: named.map((t) => `${t.file}: ${t.name}${t.todo ? ` [todo: ${t.todo}]` : ""}`),
      status: !named.length ? "none" : active.length ? "active" : "todo",
      ...(named.length && !active.length ? { reason: named.map((t) => t.todo).join("; ") } : {}),
    });
  }
  return rows;
};

// ---------------------------------------------------------------------------
// The code a run used.

/** sha1 over the sorted (path, sha1) list of src/ and tests/money/ (the code every figure here comes from) and this suite. */
export const codeVersion = (): { sha: string; files: number } => {
  const list: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|js|mjs|json)$/.test(name)) list.push(`${p.slice(ROOT.length)} ${createHash("sha1").update(readFileSync(p)).digest("hex")}`);
    }
  };
  walk(join(ROOT, "src"));
  walk(join(ROOT, "tests/money"));
  list.push(`tests/finalChecks.test.mts ${existsSync(join(ROOT, "tests/finalChecks.test.mts")) ? createHash("sha1").update(readFileSync(join(ROOT, "tests/finalChecks.test.mts"))).digest("hex") : "-"}`);
  list.sort();
  return { sha: createHash("sha1").update(list.join("\n")).digest("hex"), files: list.length };
};

// ---------------------------------------------------------------------------
// The command line.

const SEEDS = [20261216, 762764649];
const ZONES = ["America/New_York", "Pacific/Auckland", "Pacific/Honolulu", "UTC"];
/** Where each zone's scenarios start: run B's split of seed 762764649 (25,000 a zone); seed 20261216 from 0 in every zone (run A). */
const fromOf = (seed: number, tz: string) => (seed === 762764649 ? ZONES.indexOf(tz) * 25000 : 0);

const args = (argv: string[]) => {
  const out: Record<string, string> = {};
  for (let k = 0; k < argv.length; k++) if (argv[k].startsWith("--")) out[argv[k].slice(2)] = argv[k + 1] ?? "";
  return out;
};

const writeAtomic = (path: string, data: string) => {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
};

const SELF = fileURLToPath(import.meta.url);
const LOADER = join(ROOT, "tests/ts-loader.mjs");

const child = (cmd: string[], tz: string): Promise<number> =>
  new Promise((resolve) => {
    const p = spawn(process.execPath, ["--no-warnings", "--import", LOADER, SELF, ...cmd], { env: { ...process.env, TZ: tz }, stdio: ["ignore", "inherit", "inherit"] });
    p.on("exit", (code) => resolve(code ?? 1));
  });

const pool = async <T,>(items: T[], jobs: number, work: (x: T) => Promise<void>) => {
  let k = 0;
  await Promise.all(
    Array.from({ length: Math.min(jobs, items.length) }, async () => {
      while (k < items.length) await work(items[k++]);
    })
  );
};

/** Sums slice files into the summary. */
export const summarize = (dir: string) => {
  const per: Record<string, { n: number; f: number; scenarios: number; failing: number; ex: Example[] }> = {};
  const errors: string[] = [];
  let scenarios = 0;
  let ms = 0;
  const hashes = new Map<string, string>();
  const byZone: Record<string, number> = {};
  for (const f of readdirSync(join(dir, "slices")).filter((x) => x.endsWith(".jsonl")).sort()) {
    for (const line of readFileSync(join(dir, "slices", f), "utf8").split("\n")) {
      if (!line.trim()) continue;
      const r: ScenarioResult = JSON.parse(line);
      scenarios += 1;
      ms += r.ms;
      byZone[`${r.seed} ${r.tz}`] = (byZone[`${r.seed} ${r.tz}`] ?? 0) + 1;
      hashes.set(`${r.seed}|${r.tz}|${r.index}`, r.hash);
      for (const e of r.errors) errors.push(`${r.seed} ${r.tz} #${r.index}: ${e}`);
      for (const [k, [n, fl]] of Object.entries(r.subs)) {
        const t = (per[k] ??= { n: 0, f: 0, scenarios: 0, failing: 0, ex: [] });
        t.n += n;
        t.f += fl;
        t.scenarios += 1;
        if (fl) t.failing += 1;
      }
      for (const e of r.ex) {
        const t = per[e.key];
        if (t && t.ex.length < 6) t.ex.push(e);
      }
    }
  }
  // C1 freshProcess / processRepeat (written by the fresh pass).
  for (const name of ["fresh", "repeat"]) {
    const key = name === "fresh" ? "C1.freshProcess" : "C1.processRepeat";
    const d = join(dir, name);
    if (!existsSync(d)) continue;
    const t = (per[key] ??= { n: 0, f: 0, scenarios: 0, failing: 0, ex: [] });
    for (const f of readdirSync(d).filter((x) => x.endsWith(".jsonl")))
      for (const line of readFileSync(join(d, f), "utf8").split("\n")) {
        if (!line.trim()) continue;
        const r = JSON.parse(line);
        const want = hashes.get(`${r.seed}|${r.tz}|${r.index}`);
        if (want === undefined) continue;
        t.n += 1;
        t.scenarios += 1;
        if (r.hash !== want) {
          t.f += 1;
          t.failing += 1;
          if (t.ex.length < 6) t.ex.push({ seed: r.seed, index: r.index, tz: r.tz, key, what: `${name}: hash ${r.hash} vs ${want}` });
        }
      }
  }
  const checks: Record<string, { n: number; pass: number; fail: number; failingScenarios: number; subs: string[] }> = {};
  for (const [k, t] of Object.entries(per)) {
    const { check, info } = checkOfKey(k);
    const id = info ? `${check} (informational)` : check;
    const c = (checks[id] ??= { n: 0, pass: 0, fail: 0, failingScenarios: 0, subs: [] });
    c.n += t.n;
    c.fail += t.f;
    c.pass += t.n - t.f;
    c.subs.push(k);
  }
  return {
    scenarios,
    byZone,
    cpuSeconds: Math.round(ms / 1000),
    checks,
    subchecks: Object.fromEntries(
      Object.entries(per)
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([k, t]) => [k, { check: checkOfKey(k).check, informational: checkOfKey(k).info, denominator: t.n, pass: t.n - t.f, fail: t.f, scenariosEvaluated: t.scenarios, failingScenarios: t.failing, rule: SUBCHECKS[k]?.rule, examples: t.ex }])
    ),
    errors: errors.slice(0, 50),
    errorCount: errors.length,
  };
};

const main = async () => {
  const [cmd, ...rest] = process.argv.slice(2);
  const a = args(rest);
  if (cmd === "slice") {
    // One slice in this process (TZ set by the parent).
    const seed = Number(a.seed);
    const from = Number(a.from);
    const to = Number(a.to);
    const file = a.file;
    const model = await loadModel();
    const tz = process.env.TZ!;
    const done = new Set<number>();
    if (existsSync(file)) for (const l of readFileSync(file, "utf8").split("\n")) if (l.trim()) done.add(JSON.parse(l).index);
    const repeat: { index: number; hash: string }[] = [];
    for (let i = from; i < to; i++) {
      if (done.has(i)) continue;
      const s = generate(seed, i);
      const r = sixChecksOf(s, tz, model);
      appendFileSync(file, JSON.stringify(r) + "\n");
    }
    // C1.processRepeat: every 10th scenario of the slice worked out again, after the others, in this process.
    const rep = a.repeat;
    if (rep) {
      for (let i = from; i < to; i += 10) repeat.push({ index: i, hash: baseHashOf(generate(seed, i)) });
      writeAtomic(rep, repeat.map((x) => JSON.stringify({ seed, tz, ...x })).join("\n") + "\n");
    }
    return;
  }
  if (cmd === "fresh") {
    // C1.freshProcess: a fresh process, scenarios in reverse order.
    const seed = Number(a.seed);
    const list: number[] = JSON.parse(a.list);
    const tz = process.env.TZ!;
    const out = [...list].reverse().map((i) => JSON.stringify({ seed, tz, index: i, hash: baseHashOf(generate(seed, i)) }));
    writeAtomic(a.file, out.join("\n") + "\n");
    return;
  }
  if (cmd === "inventory") {
    const rows = inventory();
    const missing = rows.filter((r) => r.status === "none");
    const out = {
      total: rows.length,
      byKind: rows.reduce((m: Record<string, number>, r) => ((m[r.kind] = (m[r.kind] ?? 0) + 1), m), {}),
      byStatus: rows.reduce((m: Record<string, number>, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {}),
      withoutTest: missing.map((r) => `${r.id} (${r.source})`),
      rows,
    };
    if (a.out) writeFileSync(a.out, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ ...out, rows: a.full ? rows : undefined }, null, 1));
    return;
  }
  if (cmd === "summary") {
    console.log(JSON.stringify(summarize(a.out), null, 1));
    return;
  }
  if (cmd === "run") {
    const dir = a.out;
    if (!dir) throw new Error("--out <dir> is required");
    const count = Number(a.count ?? 1000);
    const jobs = Number(a.jobs ?? Math.max(1, availableParallelism() - 1));
    const sliceSize = Number(a.slice ?? 100);
    const seeds = a.seeds ? a.seeds.split(",").map(Number) : SEEDS;
    const zones = a.zones ? a.zones.split(",") : ZONES;
    const freshEvery = Number(a.freshEvery ?? 20);
    mkdirSync(join(dir, "slices"), { recursive: true });
    mkdirSync(join(dir, "fresh"), { recursive: true });
    mkdirSync(join(dir, "repeat"), { recursive: true });
    const version = codeVersion();
    const manifestPath = join(dir, "manifest.json");
    const manifest = { seeds, zones, count, sliceSize, code: version.sha };
    if (existsSync(manifestPath)) {
      const had = JSON.parse(readFileSync(manifestPath, "utf8"));
      if (JSON.stringify(had) !== JSON.stringify(manifest)) throw new Error(`${dir} holds another run or other code: ${JSON.stringify(had)} (now ${JSON.stringify(manifest)})`);
    } else writeAtomic(manifestPath, JSON.stringify(manifest, null, 1));
    const t0 = Date.now();
    const slices: { seed: number; tz: string; from: number; to: number; file: string; rep: string }[] = [];
    for (const seed of seeds)
      for (const tz of zones) {
        const from = fromOf(seed, tz);
        for (let x = from; x < from + count; x += sliceSize) {
          const to = Math.min(from + count, x + sliceSize);
          const name = `${seed}_${tz.replace(/\//g, "-")}_${x}-${to}`;
          slices.push({ seed, tz, from: x, to, file: join(dir, "slices", `${name}.jsonl`), rep: join(dir, "repeat", `${name}.jsonl`) });
        }
      }
    let done = 0;
    await pool(slices, jobs, async (sl) => {
      if (existsSync(sl.rep)) {
        done++;
        return;
      }
      const code = await child(["slice", "--seed", String(sl.seed), "--from", String(sl.from), "--to", String(sl.to), "--file", sl.file, "--repeat", sl.rep], sl.tz);
      done++;
      if (code !== 0) console.error(`slice ${sl.file} exited ${code}`);
      process.stderr.write(`[six-checks] ${done}/${slices.length} slices, ${Math.round((Date.now() - t0) / 1000)}s\n`);
    });
    // Fresh processes: every freshEvery-th scenario again, in reverse order.
    const fresh: { seed: number; tz: string; list: number[]; file: string }[] = [];
    for (const sl of slices) {
      const list: number[] = [];
      for (let i = sl.from; i < sl.to; i++) if (i % freshEvery === 5) list.push(i);
      if (list.length) fresh.push({ seed: sl.seed, tz: sl.tz, list, file: join(dir, "fresh", `${sl.seed}_${sl.tz.replace(/\//g, "-")}_${sl.from}-${sl.to}.jsonl`) });
    }
    const groups: typeof fresh = [];
    for (const f of fresh) {
      const g = groups.find((x) => x.seed === f.seed && x.tz === f.tz && x.list.length < 200);
      if (g) g.list.push(...f.list);
      else groups.push({ ...f, list: [...f.list] });
    }
    groups.forEach((g, k) => (g.file = join(dir, "fresh", `g${k}_${g.seed}_${g.tz.replace(/\//g, "-")}.jsonl`)));
    await pool(groups, jobs, async (g) => {
      if (existsSync(g.file)) return;
      await child(["fresh", "--seed", String(g.seed), "--list", JSON.stringify(g.list), "--file", g.file], g.tz);
    });
    const summary: any = { code: { ...version, note: "sha1 of the sorted '<path> <sha1>' lines of src/**, tests/money/** and tests/finalChecks.test.mts" }, wallSeconds: Math.round((Date.now() - t0) / 1000), ...summarize(dir) };
    // C-6: the inventory (one row per saved failure and per finding; a row without a permanent test fails).
    const rows = inventory();
    const none = rows.filter((r) => r.status === "none");
    summary.checks.C6 = { n: rows.length, pass: rows.length - none.length, fail: none.length, failingScenarios: 0, subs: ["C6.inventory"] };
    summary.subchecks["C6.inventory"] = {
      check: "C6",
      informational: false,
      denominator: rows.length,
      pass: rows.length - none.length,
      fail: none.length,
      byKind: rows.reduce((m: Record<string, number>, r) => ((m[r.kind] = (m[r.kind] ?? 0) + 1), m), {}),
      byStatus: rows.reduce((m: Record<string, number>, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {}),
      rule: "rule 3: every finding has a permanent test (a found file replayed by moneyFound and locked when fixed, or a named regression test, active or a todo with its reason)",
      examples: none.slice(0, 6).map((r) => ({ id: r.id, source: r.source })),
    };
    writeFileSync(join(dir, "summary.json"), JSON.stringify(summary, null, 1));
    const short = { ...summary, subchecks: Object.fromEntries(Object.entries(summary.subchecks).map(([k, v]: any) => [k, { check: v.check, info: v.informational, n: v.denominator, pass: v.pass, fail: v.fail, scen: v.scenariosEvaluated, failingScen: v.failingScenarios }])) };
    console.log(JSON.stringify(short, null, 1));
    return;
  }
  console.error("usage: finalChecks.ts run --out <dir> [--count N] [--jobs J] | inventory [--out file] | summary --out <dir>");
  process.exitCode = 2;
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
