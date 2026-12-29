// Startup coverage of the MR-84 fix (2026-12-21): a budget the released
// app (App Store 1.1.1) kept, opened by version 2 in every way a phone opens
// it. The invariant at every observable step: the figure on screen is the one
// the fully loaded, anchored data gives (or nothing, before the budget has
// loaded), never a third number; and Today, the home-screen widget, the
// figures every other screen uses (monthFigures) and the reminders agree.
//
// How: the app's own startup services run in Node against an in-memory
// database (tests/stubs/startup/rtdb.mjs) with the deployed rules of before
// and after 2026-12-21 emulated, delays, refusals and no connection. The
// React parts (DataContext.loadAllData and its AppState refresh, the
// useBudgetMonth migration effect, the shared-budget listener, TodayScreen's
// widget month) are emulated step for step in `openApp` and `screens` below;
// each emulated step names the source it follows. The phone's clock is fixed
// per open. Synthetic budgets only (tests/money/gen.ts legacy budgets).
//
// Open: the "a second after opening" jump the user reported (one open, the
// figure changing within it) is not reproduced here or by the MR-84 replay;
// it stays an open investigation until checked on a physical device
// (docs/money-rules/legacy-balance-cases.md §3).
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsStartupCoverage.test.mts
process.env.TZ = "Pacific/Honolulu";

import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";

// Phone-only and Firebase modules, swapped for the stand-ins in tests/stubs/startup.
const STUB = (name: string) => new URL(`./stubs/startup/${name}`, import.meta.url).href;
const STUBS: Record<string, string> = {
  "firebase/database": STUB("rtdb.mjs"),
  "expo-crypto": STUB("expo-crypto.mjs"),
  "react-native": STUB("react-native.mjs"),
  "expo-notifications": STUB("expo-notifications.mjs"),
  "expo-device": STUB("expo-device.mjs"),
  i18next: STUB("i18next.mjs"),
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (STUBS[specifier]) return { url: STUBS[specifier], shortCircuit: true };
    if (specifier.startsWith(".") && !/\.[a-z]+$/.test(specifier) && context.parentURL) {
      const candidate = new URL(specifier + ".ts", context.parentURL);
      if (fileURLToPath(candidate).endsWith("/src/services/firebase.ts")) return { url: STUB("firebase.mjs"), shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  // budgetReminders.ts imports BudgetStatus with `import type` since Part D2
  // (2026-12-21), so Node's type stripping loads it as it is: the test-only
  // rewrite that stood here is gone.
});

// --- the phone's clock ------------------------------------------------------
const RealDate = Date;
const clock = { now: RealDate.now() };
class PhoneDate extends RealDate {
  constructor(...args: any[]) {
    if (args.length === 0) super(clock.now);
    else super(...(args as [any]));
  }
  static now() {
    return clock.now;
  }
}
(globalThis as any).Date = PhoneDate;

const { control } = await import("./stubs/startup/rtdb.mjs");
const { AppState } = await import("./stubs/startup/react-native.mjs");
const notifications = await import("./stubs/startup/expo-notifications.mjs");
const storageModule: any = await import("./stubs/async-storage.mjs");
const AsyncStorage = storageModule.default as any;
/** Nothing kept on the phone (a fresh install). */
const clearPhone = async () => storageModule.storageControl.clear();
const { generate } = await import("./money/gen.ts");
const { buildAppState, readTime } = await import("./money/toApp.ts");
const { setActiveCurrency } = await import("../src/utils/money.ts");
const { filedMonthOf } = await import("../src/services/liveMerge.ts");
const { loadSharedBudget, joinedBudget } = await import("../src/services/sharedBudget.ts");
const { getUserTransactions, getUserRecurringTransactions } = await import("../src/services/userData.ts");
const sync = await import("../src/services/savingsPlanSync.ts");
// migrationsSync keeps `running` and `retryAfter` in memory for the session: a
// relaunch (a new JS context on the phone) starts with fresh ones.
let migrationsSync: any = await import("../src/services/migrationsSync.ts");
let launches = 0;
const relaunch = async () => {
  launches += 1;
  migrationsSync = await import(`../src/services/migrationsSync.ts?launch=${launches}`);
};
const { onTheirDays } = await import("../src/utils/dateUtils.ts");
const { setIncomeConfirmedFrom } = await import("../src/services/recurring.ts");
const { setRolloverFrom, rolloverFromOf, carryStartOf, monthIndexOf, goalFor } = await import("../src/services/savingsPlan.ts");
const { carryOf } = await import("../src/services/savings.ts");
const ms = await import("../src/services/monthSummary.ts");
const { cardOwed } = await import("../src/services/creditCard.ts");
const migrations: any = await import("../src/services/migrations.ts");
const { RULES_VERSION } = migrations;
// Loaded so this file also runs on code from before MR-84 (DataContext then read the stored entries as they are).
const withBalancesAnchored = (data: any, now: number): any[] =>
  typeof migrations.withBalancesAnchored === "function" ? migrations.withBalancesAnchored(data, now) : data.transactions;
const { watchSharedBudget } = await import("../src/services/liveBudget.ts");
const { withMonthFromServer, withRecurringFromServer } = await import("../src/services/liveMerge.ts");
const { budgetReminderService } = await import("../src/services/budgetReminders.ts");

const wait = (ms_: number) => new Promise((r) => setTimeout(r, ms_));

// --- the database's rules, as deployed ------------------------------------------------
// "old": the rules live until 2026-12-21 (git 86b2dd4 firebase-database-rules.json):
//   budgetPlan "$other": false (no rolloverFrom, rulesVersion or legacy);
//   entries: the fields version 2 adds are refused.
// "new": this branch's rules: the new plan fields, each set once.
const PLAN_OLD = new Set(["schema", "rev", "base", "saving", "carry", "incomeFrom"]);
const PLAN_NEW = new Set([...PLAN_OLD, "rolloverFrom", "currency", "rulesVersion", "legacy"]);
const ENTRY_NEW = ["localDate", "savedAt", "balanceAnchor", "balanceInside", "balanceSteps", "sameDayIn", "sameDayBy", "inBalance", "inBalanceBy"];
type Rules = "old" | "new";
const rulesOf = (rules: Rules) => (path: string, next: any, before: any) => {
  if (/\/budgetPlan$/.test(path)) {
    if (next === null) return true;
    const allowed = rules === "new" ? PLAN_NEW : PLAN_OLD;
    if (Object.keys(next).some((k) => !allowed.has(k))) return false;
    const oldRev = before?.rev ?? 0;
    if (next.base !== oldRev || !(next.rev > next.base)) return false;
    if (before?.incomeFrom !== undefined && next.incomeFrom !== undefined && next.incomeFrom !== before.incomeFrom) return false;
    if (before?.rolloverFrom !== undefined && next.rolloverFrom !== before.rolloverFrom) return false;
    return true;
  }
  if (rules === "old" && /\/transactions\/[^/]+\/[^/]+$/.test(path) && next) return !ENTRY_NEW.some((k) => k in next);
  return true;
};

// --- a budget the released app kept, in the database -------------------------------------
/** Fields only version 2 writes on an entry. */
const V2_ONLY = ["localDate", "savedAt", "balanceAnchor", "balanceInside", "balanceSteps", "sameDayIn", "sameDayBy", "inBalance", "inBalanceBy", "cardPastAt", "aheadIn", "savingsJarBefore", "savingsJarFrom"];
interface Seeded {
  index: number;
  currency: string;
  /** The open: the update moment of the scenario (version 2 first opens the budget). */
  now: number;
  tree: any;
}
const seedBudget = (index: number, shared = false): Seeded | null => {
  const s = generate(20261216, index);
  if (!s.migratedAt || s.migratedAt.minute === 0) return null;
  const st: any = buildAppState(s, { day: s.migratedAt.day, minute: s.migratedAt.minute - 1 });
  const tree: any = { users: { owner: { transactions: {}, recurringTransactions: {} } } };
  for (const tx of st.transactions) {
    const rest: any = { ...tx };
    for (const k of V2_ONLY) delete rest[k];
    (tree.users.owner.transactions[filedMonthOf(Number(tx.date))] ??= {})[tx.id] = { ...rest, userId: "owner" };
  }
  for (const r of st.recurringTransactions) tree.users.owner.recurringTransactions[r.id] = { ...r, userId: "owner" };
  const p = st.plan;
  tree.users.owner.budgetPlan = {
    schema: 1,
    rev: Math.max(p.rev, 1),
    base: Math.max(p.rev, 1) - 1,
    saving: p.saving,
    ...(p.carry !== null ? { carry: p.carry } : {}),
    incomeFrom: new RealDate(readTime(s.start)).getTime() - 600000,
  };
  if (shared) {
    tree.users.owner.sharedWith = { partner: { name: "P" } };
    tree.users.partner = { joined: { owner: "owner", ownerName: "O" } };
  }
  return { index, currency: s.currency.code, now: new RealDate(readTime(s.migratedAt)).getTime(), tree };
};

// --- what the screens show ----------------------------------------------------------------
type Fig = { left: number; short: number; perDay: number } | null;
const fig = (r: any): Fig =>
  r ? { left: ms.toCents(r.left), short: r.held ? ms.toCents(r.held.short) : 0, perDay: ms.toCents(r.perDay ?? 0) } : null;
interface Shown {
  L: number;
  today: Fig;
  widget: Fig;
  figures: { L: number; today: Fig };
}
interface Phone {
  uid: string;
  storedTransactions: any[];
  recurring: any[];
  plan: any | null;
  steps: { step: string; shown: Shown }[];
}
/** One render, as DataContext, useBudgetMonth and TodayScreen work the figures out from the state they hold. */
const screens = (phone: Phone): Shown | null => {
  if (!phone.plan) return null;
  const plan = phone.plan;
  // DataContext: incomeConfirmedFrom from the plan; useCarryOverSetting: rolloverFrom.
  setIncomeConfirmedFrom(typeof plan.incomeFrom === "number" && plan.incomeFrom > 0 ? plan.incomeFrom : null);
  setRolloverFrom(rolloverFromOf(plan));
  const now = new Date();
  // DataContext: `transactions` is the anchored reading (MR-84); repeating items copied.
  const tx = withBalancesAnchored({ plan, transactions: phone.storedTransactions, recurringTransactions: phone.recurring }, now.getTime());
  const rec = [...phone.recurring];
  const goalIn = (d: Date) => goalFor(plan.saving, monthIndexOf(d));
  // useCarryInto(new Date()) / useCarry
  const carried = carryOf(tx, rec, plan.saving, carryStartOf(plan, now), monthIndexOf(now), now);
  const later = ms.laterMonthsOf(tx, rec, goalIn, now);
  const card = cardOwed(tx, rec, now).owed;
  // useBudgetMonth: the month with `now`, Left with R, today's amount.
  const month = ms.summarizeMonth(tx, rec, now.getFullYear(), now.getMonth(), { now });
  const setAside = ms.keptBack(goalIn(now), month.savingBase);
  const parts = ms.carryParts(month.income, month.expenses, carried, now);
  const left = ms.toCents(month.totalIncome - month.totalExpenses - setAside + parts.rollover);
  const today = ms.spendableToday(month.income, month.expenses, left, now, month.usedBefore, setAside, carried, later, card);
  // TodayScreen.widgetMonth -> useTodayWidget (useMonthData: summarizeMonth without now).
  const cur = ms.summarizeMonth(tx, rec, now.getFullYear(), now.getMonth());
  const kept = ms.keptBack(goalIn(now), cur.savingBase);
  const wLeft = ms.toCents(cur.totalIncome - cur.totalExpenses - kept + ms.behindOf(cur.income, cur.expenses, carried));
  const widget = ms.spendableToday(cur.income, cur.expenses, wLeft, now, cur.usedBefore, kept, carried, later, card);
  // monthFigures: every other screen, and the reminders (budgetStatusOf).
  const f = ms.monthFigures(tx, rec, plan.saving, now, carried);
  return { L: left, today: fig(today), widget: fig(widget), figures: { L: ms.toCents(f.left), today: fig(f.today) } };
};
const render = (phone: Phone, step: string) => {
  const shown = screens(phone);
  if (shown) phone.steps.push({ step, shown });
};

interface OpenOptions {
  uid?: string;
  /** Start the reminders' read together with the load (as a reminder scheduled while loading would). */
  remindersDuringLoad?: boolean;
  /** Keep the shared-budget listener open this long after the load (ms). */
  listenFor?: number;
  /** Called while the listener is open (another phone acting meanwhile). */
  meanwhile?: () => Promise<void>;
  /** The same session as the last open (no relaunch): migrationsSync's retry state is kept. */
  sameSession?: boolean;
}
/**
 * One open of the app, as the dev build does it: DataContext.loadAllData
 * (the three reads in one Promise.all; nothing on screen unless all three
 * arrive), then the effects that start once the budget has loaded, in the
 * order React runs them: useBudgetMonth's migration, the shared budget's
 * live listener (DataContext, after hasLoadedOnce), and the reminders.
 */
const openApp = async (options: OpenOptions = {}): Promise<Phone> => {
  const uid = options.uid ?? "owner";
  control.uid = () => uid;
  if (!options.sameSession) await relaunch();
  const { migrationDue, runBudgetMigrations } = migrationsSync;
  const phone: Phone = { uid, storedTransactions: [], recurring: [], plan: null, steps: [] };
  const reminders = options.remindersDuringLoad ? budgetReminderService.getCurrentBudgetStatus(uid) : null;
  try {
    await loadSharedBudget(uid);
    const [tx, rec, plan] = await Promise.all([getUserTransactions(uid), getUserRecurringTransactions(uid), sync.loadBudgetPlan(uid)]);
    phone.storedTransactions = onTheirDays(tx);
    phone.recurring = rec;
    phone.plan = plan.plan;
  } catch {
    // DataContext: "Error loading user data": nothing is set.
    return phone;
  }
  render(phone, "load");
  if (reminders) {
    await reminders;
    render(phone, "after the reminders' read");
  }
  const tasks: Promise<any>[] = [];
  // useBudgetMonth: the D20 migration on the stored entries.
  const data = { plan: phone.plan, transactions: phone.storedTransactions, recurringTransactions: phone.recurring };
  if (migrationDue(data)) {
    tasks.push(
      runBudgetMigrations(uid, data)
        .then((p: any) => {
          if (p) {
            phone.plan = p;
            render(phone, "migration");
          }
        })
        .catch(() => {})
    );
  }
  // DataContext: the live listener of a shared budget.
  const isShared = !!joinedBudget() || !!control.tree?.users?.owner?.sharedWith;
  if (isShared) {
    const stop = watchSharedBudget(uid, {
      onPlan: (p: any) => {
        phone.plan = p;
        render(phone, "live plan");
      },
      onMonth: (entries: any[], seen: any) => {
        phone.storedTransactions = onTheirDays(withMonthFromServer(phone.storedTransactions, seen, entries));
        render(phone, "live month");
      },
      onRecurring: (items: any[]) => {
        phone.recurring = withRecurringFromServer(phone.recurring, items);
        render(phone, "live recurring");
      },
    });
    tasks.push(
      (async () => {
        await wait(50);
        if (options.meanwhile) await options.meanwhile();
        await wait(options.listenFor ?? 100);
        stop();
      })()
    );
  }
  await Promise.all(tasks);
  // The reminders (useRemindersFollowBudget): their own plan read sets the
  // module settings outside any render; the next render sets them back.
  await sync.readBudgetPlan(uid).catch(() => null);
  render(phone, "next render after the reminders");
  return phone;
};

/** DataContext's quiet refresh on coming back to the foreground (more than 30 s after the last load). */
const refreshOnForeground = async (phone: Phone) => {
  AppState.__emit("background");
  clock.now += 31 * 1000;
  AppState.__emit("active");
  const uid = phone.uid;
  const before = await loadSharedBudget(uid, true).then(() => true, () => false);
  if (!before) return;
  try {
    const [tx, rec, plan] = await Promise.all([getUserTransactions(uid), getUserRecurringTransactions(uid), sync.loadBudgetPlan(uid)]);
    phone.storedTransactions = onTheirDays(tx);
    phone.recurring = rec;
    phone.plan = plan.plan;
  } catch {
    return;
  }
  render(phone, "foreground refresh");
};

/** What the reminders and the widget say, against Today, from one fully loaded phone. */
const reminderStatus = (uid: string) => budgetReminderService.getCurrentBudgetStatus(uid);

/** A fresh phone (nothing kept on it) opening the budget as it is in the database now. */
const freshPhone = async (uid = "owner") => {
  await clearPhone();
  const phone = await openApp({ uid });
  return phone.steps[0]?.shown ?? null;
};

const setUp = async (seed: Seeded, rules: Rules) => {
  control.reset();
  control.tree = JSON.parse(JSON.stringify(seed.tree));
  control.allow = rulesOf(rules);
  clock.now = seed.now;
  await clearPhone();
  await AsyncStorage.setItem("settings_encryption_enabled", "false");
  setActiveCurrency(seed.currency, "en-US");
};

/** Every step shows `expected`, and Today, the widget and monthFigures agree at each. */
const assertSteps = (phone: Phone, expected: Shown | null, label: string) => {
  assert.ok(phone.steps.length > 0, `${label}: something was shown`);
  for (const { step, shown } of phone.steps) {
    assert.deepEqual(shown.widget, shown.today, `${label}, ${step}: widget vs Today`);
    assert.deepEqual(shown.figures.today, shown.today, `${label}, ${step}: monthFigures vs Today`);
    assert.equal(shown.figures.L, shown.L, `${label}, ${step}: monthFigures L vs Today's L`);
    if (expected) assert.deepEqual(shown, expected, `${label}, ${step}: a figure other than the loaded data's`);
  }
};
/** The reminders' status against what Today shows. */
const assertReminders = async (uid: string, shown: Shown, label: string) => {
  const status = await reminderStatus(uid);
  assert.equal(ms.toCents(status.remainingBudget), shown.L, `${label}: reminders' remaining budget vs Today's L`);
  assert.equal(ms.toCents(status.todayAmount), Math.max(shown.today?.left ?? 0, 0), `${label}: reminders' today amount vs Today`);
};

// Legacy budgets with an update moment in the day (seed 20261216): the three of
// #0-#899 whose figure the MR-84 anchoring changed (#50 is MR-84's own
// example: unanchored L -758.96, anchored 332.93, and since Part D2's
// legacy-balance decision anchored -758.96 too; #306 USD 4,371.42 vs
// 2,402.86; #618 JPY -159,294 vs -188,658), and the first two it does not.
const firstPlain = (): number[] => {
  const out: number[] = [];
  for (let i = 0; out.length < 2 && i < 900; i++) {
    const s = generate(20261216, i);
    if (s.migratedAt && s.migratedAt.minute > 0 && ![50, 306, 618].includes(i)) out.push(i);
  }
  return out;
};
const OWNER_BUDGETS = [50, 306, 618, ...firstPlain()];
const SHARED_BUDGETS = [50, 306];
const seeds = OWNER_BUDGETS.map((i) => seedBudget(i)).filter(Boolean) as Seeded[];
const sharedSeeds = SHARED_BUDGETS.map((i) => seedBudget(i, true)).filter(Boolean) as Seeded[];

// --------------------------------------------------------------------------------------------

test("Startup: cold and warm starts show one figure from the first render, with the new rules and with the old ones (the migration lands, or is refused): Today, widget, monthFigures and reminders agree", async () => {
  assert.ok(seeds.length >= 3, `budgets: ${seeds.length}`);
  for (const seed of seeds) {
    const results: Record<string, Shown> = {};
    for (const rules of ["new", "old"] as Rules[]) {
      await setUp(seed, rules);
      const cold = await openApp();
      const expected = await freshPhone();
      assert.ok(expected, `#${seed.index} ${rules}: the budget loads`);
      assertSteps(cold, expected, `#${seed.index} ${rules} cold`);
      // Warm: what the first open kept on the phone (the plan cache), the database as the first open left it.
      await setUp(seed, rules);
      const first = await openApp();
      const warm = await openApp();
      assertSteps(first, expected, `#${seed.index} ${rules} first`);
      assertSteps(warm, expected, `#${seed.index} ${rules} warm`);
      await assertReminders("owner", expected!, `#${seed.index} ${rules}`);
      if (rules === "new") assert.equal(control.tree.users.owner.budgetPlan.rulesVersion, RULES_VERSION, `#${seed.index}: migrated with the new rules`);
      else assert.equal(control.tree.users.owner.budgetPlan.rulesVersion, undefined, `#${seed.index}: the old rules refused it`);
      results[rules] = expected!;
    }
    // Migrated or not (anchored in memory), the same figure (MR-84).
    assert.deepEqual(results.old, results.new, `#${seed.index}: old rules vs new rules`);
  }
});

test("Startup offline: with no connection nothing is shown (the three reads arrive together or not at all), the reminders schedule nothing, and the next open online shows the loaded figure", async () => {
  for (const seed of seeds) {
    await setUp(seed, "new");
    const online = await openApp(); // leaves the plan cache on the phone
    const expected = online.steps[0].shown;
    control.offline = true;
    const offline = await openApp();
    assert.deepEqual(offline.steps, [], `#${seed.index}: nothing shown offline`);
    const status = await reminderStatus("owner");
    assert.equal(status.totalIncome, 0);
    assert.equal(status.totalExpenses, 0);
    await AsyncStorage.setItem("notification_budget-reminders", "true");
    notifications.scheduled.length = 0;
    await budgetReminderService.scheduleDynamicBudgetReminders("owner");
    assert.equal(notifications.scheduled.length, 0, `#${seed.index}: no reminder with made-up figures`);
    await AsyncStorage.removeItem("notification_budget-reminders");
    control.offline = false;
    const back = await openApp();
    assertSteps(back, expected, `#${seed.index} back online`);
  }
});

test("Startup with failed migrations: each write refused or cut off (the plan's moment, the plan's fields, the entries' anchors), retried after 10 minutes, shows one figure throughout and the same figure as a completed migration", async () => {
  for (const seed of seeds) {
    await setUp(seed, "new");
    const reference = await freshPhone();
    const completed = await freshPhone();
    assert.deepEqual(completed, reference);
    const failures: Record<string, () => void> = {
      "rolloverFrom refused": () => {
        const base = rulesOf("new");
        control.allow = (path: string, next: any, before: any) => (/\/budgetPlan$/.test(path) && next && "rolloverFrom" in next && !(before && "rolloverFrom" in before) ? false : base(path, next, before));
      },
      "plan fields refused": () => {
        const base = rulesOf("new");
        control.allow = (path: string, next: any, before: any) => (/\/budgetPlan$/.test(path) && next && ("rulesVersion" in next || "legacy" in next) ? false : base(path, next, before));
      },
      "entry anchors refused": () => {
        const base = rulesOf("new");
        control.allow = (path: string, next: any, before: any) => (/\/transactions\//.test(path) && next && ("balanceAnchor" in next || "inBalance" in next) ? false : base(path, next, before));
      },
      "entry transaction cut off": () => {
        control.failTransaction = (path: string) => /\/transactions\//.test(path);
      },
    };
    for (const [name, apply] of Object.entries(failures)) {
      await setUp(seed, "new");
      apply();
      const phone = await openApp();
      assertSteps(phone, reference, `#${seed.index} ${name}`);
      // Within 10 minutes the same session does not run the steps again
      // (migrationsSync retryAfter): the runner answers at once, touching nothing.
      clock.now += 5 * 60 * 1000;
      const again = await openApp({ sameSession: true });
      assertSteps(again, reference, `#${seed.index} ${name} again`);
      const data = { plan: again.plan, transactions: again.storedTransactions, recurringTransactions: again.recurring };
      if (migrationsSync.migrationDue(data)) {
        const before = control.log.length;
        assert.equal(await migrationsSync.runBudgetMigrations("owner", data), null, `#${seed.index} ${name}: nothing run within 10 minutes`);
        assert.equal(control.log.length, before, `#${seed.index} ${name}: no database call within 10 minutes`);
      }
      // After 10 minutes, with the database allowing it again, it completes; the figure is the one shown all along.
      control.allow = rulesOf("new");
      control.failTransaction = null;
      clock.now += 6 * 60 * 1000;
      const later = await openApp({ sameSession: true });
      const sameDay = await freshPhone();
      assertSteps(later, sameDay, `#${seed.index} ${name} after 10 minutes`);
    }
  }
});

test("Startup with late responses in any order, and the reminders' own read during the load: one figure at every step", async () => {
  const orders: Record<string, (path: string, op: string) => number | undefined> = {
    "plan last": (path) => (/budgetPlan/.test(path) ? 40 : /transactions/.test(path) ? 5 : 15),
    "entries last": (path) => (/\/transactions/.test(path) ? 40 : /budgetPlan/.test(path) ? 5 : 15),
    "repeating last": (path) => (/recurringTransactions/.test(path) ? 40 : 5),
    "writes slow": (_path, op) => (op === "transaction" || op === "set" ? 30 : 2),
  };
  for (const seed of seeds) {
    await setUp(seed, "new");
    const expected = await freshPhone();
    for (const [name, latencyOf] of Object.entries(orders)) {
      await setUp(seed, "new");
      control.latencyOf = latencyOf;
      const phone = await openApp({ remindersDuringLoad: true });
      assertSteps(phone, expected, `#${seed.index} ${name}`);
    }
  }
});

test("Startup, back from the background: the quiet refresh after 30 s shows the same figure, and a new day shows the new day's figure as a fresh open does (no mix of the two)", async () => {
  for (const seed of seeds) {
    await setUp(seed, "new");
    const phone = await openApp();
    const expected = phone.steps[0].shown;
    const at = phone.steps.length;
    await refreshOnForeground(phone);
    assertSteps({ ...phone, steps: phone.steps.slice(at) }, expected, `#${seed.index} refresh`);
    // The next day (useToday): the same data, read on the new day.
    clock.now += 24 * 60 * 60 * 1000;
    render(phone, "new day (useToday)");
    const newDay = phone.steps[phone.steps.length - 1].shown;
    const fresh = await freshPhone();
    assert.deepEqual(newDay, fresh, `#${seed.index}: the new day as a fresh open shows it`);
    await assertReminders("owner", fresh!, `#${seed.index} new day`);
  }
});

test("Startup on a shared budget: the partner opens before and after the owner's update, and while the partner's app is open the owner migrates: the partner sees one figure, the owner's", async () => {
  assert.ok(sharedSeeds.length >= 1);
  for (const seed of sharedSeeds) {
    // The partner opens first (new rules): the partner's phone migrates the owner's budget.
    await setUp(seed, "new");
    const partnerFirst = await openApp({ uid: "partner" });
    const ownerAfter = await freshPhone("owner");
    assertSteps(partnerFirst, ownerAfter, `#${seed.index} partner first`);
    // The owner opens first, with the old rules (refused), then the partner.
    await setUp(seed, "old");
    const ownerOld = await openApp({ uid: "owner" });
    const partnerOld = await openApp({ uid: "partner" });
    assertSteps(ownerOld, ownerAfter, `#${seed.index} owner, old rules`);
    assertSteps(partnerOld, ownerAfter, `#${seed.index} partner, old rules`);
    // The partner's app is open (listening) when the owner's phone migrates the budget.
    await setUp(seed, "old");
    const partnerOpen = await openApp({
      uid: "partner",
      listenFor: 150,
      meanwhile: async () => {
        control.allow = rulesOf("new");
        control.uid = () => "owner";
        const owner = await openApp({ uid: "owner" });
        assertSteps(owner, ownerAfter, `#${seed.index} owner migrating`);
        control.uid = () => "partner";
      },
    });
    assertSteps(partnerOpen, ownerAfter, `#${seed.index} partner listening`);
    // The partner's phone: its sharing state is its own (the owner's open above ran in this process).
    control.uid = () => "partner";
    await loadSharedBudget("partner");
    await assertReminders("partner", ownerAfter!, `#${seed.index} partner reminders`);
  }
});

// Part D2 (2026-12-21): a plan write the database's rules refuse was taken for
// a conflicting edit (the rules refuse both with PERMISSION_DENIED) and sent
// five times (COMMIT_TRIES) on every load. Now a refusal with the plan
// unchanged in between stops at once; a refusal because someone else changed
// the plan (its revision moved) is tried again on top of theirs, as before.
test("Plan writes (D2): a change the rules refuse is sent once, not five times; one refused because a partner changed the plan in between is tried again on top of theirs and lands", async () => {
  const seed = seeds[0];
  const { withPlanFields } = migrations;
  const planWrites = (from: number, op: string) => control.log.slice(from).filter((e: any) => e.op === op && /\/budgetPlan$/.test(e.path)).length;
  // The old rules refuse a field they do not know (rolloverFrom).
  await setUp(seed, "old");
  let from = control.log.length;
  const refused = await sync.commitBudgetPlanChange("owner", (current: any) => withPlanFields(current, { rolloverFrom: seed.now }));
  assert.equal(refused, null, "the change is not made");
  assert.equal(planWrites(from, "denied"), 1, "refused once, not tried again");
  // A real conflict: the partner's phone writes first; the rules refuse ours (stale base).
  await setUp(seed, "new");
  const base = control.allow;
  let partnerWrote = false;
  control.allow = (path: string, next: any, before: any, uid: string) => {
    if (!partnerWrote && /\/budgetPlan$/.test(path) && next) {
      partnerWrote = true;
      const stored = control.tree.users.owner.budgetPlan;
      control.tree.users.owner.budgetPlan = { ...stored, base: stored.rev, rev: stored.rev + 1 };
      // Checked against what is stored now (the partner's plan).
      return base(path, next, JSON.parse(JSON.stringify(control.tree.users.owner.budgetPlan)), uid);
    }
    return base(path, next, before, uid);
  };
  const startRev = control.tree.users.owner.budgetPlan.rev;
  from = control.log.length;
  const landed: any = await sync.commitBudgetPlanChange("owner", (current: any) => ({ ...current, carry: 24301, rev: current.rev + 1 }));
  assert.ok(landed, "the change lands");
  assert.equal(planWrites(from, "denied"), 1, "refused once (the partner's write came first)");
  assert.equal(planWrites(from, "set"), 1, "then written on top of theirs");
  assert.equal(control.tree.users.owner.budgetPlan.rev, startRev + 2);
  assert.equal(control.tree.users.owner.budgetPlan.carry, 24301);
});
