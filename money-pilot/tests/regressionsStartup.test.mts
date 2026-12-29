// MR-84 (2026-12-21): the number a budget kept by the released app shows
// before its migration has landed. Seen on a phone: one open showed
// "−46,100.00 · Short until Jan 1"; every open after the migration's writes
// were read back showed 1,093.28 a day. Cause: the figures read the stored
// entries, and a balance the released app saved has no anchor until M3's
// write is read back. Read without it, with version 2's rules, the bank
// figure is neither the released app's nor the migrated one. That is what
// every open showed while the database's rules refused the migration's
// writes, and what the open that made them still showed (the writes are not
// read back in that session). Fix: the figures read the entries with M3 and
// M3i applied in memory (migrations.withBalancesAnchored; DataContext and
// budgetReminders), from the first render.
//
// Synthetic budgets only (tests/money/gen.ts legacy budgets, stored as the
// released app stores them). Each test was seen failing on the code before
// the fix (the reading is then the stored list) and passes with it.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsStartup.test.mts
process.env.TZ = "Pacific/Honolulu";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { generate } from "./money/gen.ts";
import { buildAppState, prepareApp, readTime } from "./money/toApp.ts";
import { localDate } from "./money/days.ts";
import type { Scenario } from "./money/types.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { carryStartOf, goalFor, monthIndexOf, rolloverFromOf, setRolloverFrom } from "../src/services/savingsPlan.ts";
import { carryOf } from "../src/services/savings.ts";
import { monthFigures, toCents } from "../src/services/monthSummary.ts";
import { planCorrection } from "../src/services/correction.ts";
import { onTheirDays } from "../src/utils/dateUtils.ts";
import { runMigrations } from "../src/services/migrations.ts";
// Loaded so this file also runs on code from before the fix: there the
// figures read the stored entries as they are.
const migrations: any = await import("../src/services/migrations.ts");
const anchored = (data: any, now: number): any[] =>
  typeof migrations.withBalancesAnchored === "function" ? migrations.withBalancesAnchored(data, now) : data.transactions;

afterEach(() => {
  setIncomeConfirmedFrom(null);
  setRolloverFrom(null);
});

/** Fields only version 2 writes on an entry: a budget the released app kept has none of them. */
const V2_ONLY = ["localDate", "savedAt", "balanceAnchor", "balanceInside", "sameDayIn", "sameDayBy", "inBalance", "inBalanceBy", "cardPastAt", "aheadIn", "savingsJarBefore", "savingsJarFrom"];
/** What M3 and M3i write on entries. */
const MIGRATION_FIELDS = ["balanceAnchor", "balanceInside", "balanceSteps", "sameDayIn", "sameDayBy", "inBalance", "inBalanceBy"];

/** A legacy budget as the released app left it, one minute before version 2 first opens it (Scenario.migratedAt). */
const releasedAppBudget = (s: Scenario) => {
  const st = buildAppState(s, { day: s.migratedAt!.day, minute: s.migratedAt!.minute - 1 });
  const stored = st.transactions.map((tx: any) => {
    const out: any = { ...tx };
    for (const key of V2_ONLY) delete out[key];
    return out;
  });
  // The plan as the released app stores it: no rolloverFrom, no rules version.
  const { rolloverFrom: _r, rulesVersion: _v, legacy: _l, ...plan } = st.plan as any;
  return { stored: onTheirDays(stored), recurring: st.recurringTransactions, plan };
};

/** The figures the screens show from `transactions`, with the app's settings as a render puts them from `plan`. */
const figuresOf = (s: Scenario, plan: any, transactions: any[], recurring: any[], now: Date) => {
  prepareApp(s);
  setRolloverFrom(rolloverFromOf(plan));
  const carried = carryOf(transactions, recurring, plan.saving, carryStartOf(plan, now), monthIndexOf(now), now);
  const f = monthFigures(transactions, recurring, plan.saving, now, carried);
  const B = planCorrection({ transactions, recurringTransactions: recurring, goal: goalFor(plan.saving, monthIndexOf(now)), now, carried }).appBalance;
  const tight = !!f.today?.held && f.today.held.inHand <= 0;
  return {
    L: toCents(f.left),
    A: toCents(f.available),
    B: toCents(B),
    today: f.today ? (tight ? -toCents(f.today.held!.short) : toCents(f.today.left)) : null,
  };
};

/** The budget at the update moment in three ways: before the server stamped the moment, after it (this session), and fully migrated (next open). */
const atUpdate = (s: Scenario) => {
  const { stored, recurring, plan } = releasedAppBudget(s);
  const moment = localDate(s.migratedAt!).getTime();
  const now = new Date(readTime(s.migratedAt!));
  const stamped = { ...plan, rolloverFrom: moment };
  prepareApp(s);
  setRolloverFrom(moment);
  const migrated = runMigrations({ plan: stamped, transactions: stored, recurringTransactions: recurring }, { now: now.getTime(), stamp: moment }).data;
  const unstampedView = anchored({ plan, transactions: stored, recurringTransactions: recurring }, now.getTime());
  const stampedView = anchored({ plan: stamped, transactions: stored, recurringTransactions: recurring }, now.getTime());
  return {
    stored,
    migrated,
    unstampedView,
    stampedView,
    shown: {
      storedAsRead: figuresOf(s, plan, stored, recurring, now),
      unstamped: figuresOf(s, plan, unstampedView, recurring, now),
      stamped: figuresOf(s, stamped, stampedView, recurring, now),
      migrated: figuresOf(s, migrated.plan, migrated.transactions, recurring, now),
    },
  };
};

test("MR-84: a budget the released app kept shows its migrated figures from the first render, before the migration has landed (seed 20261216 #50, Honolulu, USD: migrated L = -904.18 under the legacy-balance decision of 2026-12-21 and MR-90 of 2026-12-22; 332.93 before them)", () => {
  const s = generate(20261216, 50);
  assert.ok(s.migratedAt && s.migratedAt.minute > 0, "a legacy budget with a mid-day update");
  const r = atUpdate(s);
  // The stored entries as they are, and the migrated reading. Before Part D2
  // (2026-12-21) they differed: M3 (a) counted the Dec 10 pay (1,091.89),
  // ticked Dec 13 10:55 after the released app's Dec 11 balance of 474.00 and
  // never answered, on top of that balance (L 332.93; the App Store code
  // showed 1,209.43). Under the user's legacy-balance decision unanswered
  // money in is read as D7 reads it, already inside the reconciled 474.00:
  // L = 332.93 − 1,091.89 = −758.96, which is also the plain version-2
  // reading (test-changes D2-5). The MR-84 point stays: whatever was stored,
  // the first render shows the migrated figure (below, and the next test).
  // Round 3 D3c (MR-90, the user's decision of 2026-12-22): the Bonus of
  // 145.22 the released app saved Dec 1 for Dec 5 is received on its date, as
  // that app counted it, so the Dec 11 balance of 474.00 holds it; it is no
  // longer also expected: L = −758.96 − 145.22 = −904.18 (test-changes D3c-2).
  assert.equal(r.shown.storedAsRead.L, -904.18);
  assert.equal(r.shown.migrated.L, -904.18);
  // What the app shows before the server has stamped the update moment
  // (rules refusing the write, offline), and in the session that stamped it.
  assert.deepEqual(r.shown.unstamped, r.shown.migrated);
  assert.deepEqual(r.shown.stamped, r.shown.migrated);
});

test("MR-84: the anchored reading is what the migration writes, field for field, and reading it again changes nothing (legacy budgets of seed 20261216 #0-#899)", () => {
  let budgets = 0;
  const figureDiffs: string[] = [];
  const fieldDiffs: string[] = [];
  const notIdempotent: string[] = [];
  for (let i = 0; i < 900; i++) {
    const s = generate(20261216, i);
    if (!s.migratedAt || s.migratedAt.minute === 0) continue;
    budgets++;
    const r = atUpdate(s);
    for (const way of ["unstamped", "stamped"] as const) {
      if (JSON.stringify(r.shown[way]) !== JSON.stringify(r.shown.migrated))
        figureDiffs.push(`#${i} ${way}: ${JSON.stringify(r.shown[way])} vs migrated ${JSON.stringify(r.shown.migrated)}`);
    }
    const byId = new Map(r.migrated.transactions.map((tx: any) => [String(tx.id), tx]));
    for (const view of [r.unstampedView, r.stampedView]) {
      for (const tx of view) {
        const m: any = byId.get(String(tx.id));
        for (const key of MIGRATION_FIELDS) {
          if (JSON.stringify(tx[key]) !== JSON.stringify(m?.[key])) fieldDiffs.push(`#${i} ${tx.id}.${key}: ${JSON.stringify(tx[key])} vs ${JSON.stringify(m?.[key])}`);
        }
      }
    }
    const now = readTime(s.migratedAt!);
    const again = anchored({ plan: r.migrated.plan, transactions: r.stampedView, recurringTransactions: r.migrated.recurringTransactions }, now);
    if (again !== r.stampedView) notIdempotent.push(`#${i}`);
    const onMigrated = anchored({ plan: r.migrated.plan, transactions: r.migrated.transactions, recurringTransactions: r.migrated.recurringTransactions }, now);
    if (onMigrated !== r.migrated.transactions) notIdempotent.push(`#${i} (migrated)`);
  }
  assert.ok(budgets >= 40, `legacy budgets checked: ${budgets}`);
  assert.deepEqual(figureDiffs.slice(0, 10), [], `${figureDiffs.length} figure differences in ${budgets} budgets`);
  assert.deepEqual(fieldDiffs.slice(0, 10), [], `${fieldDiffs.length} field differences`);
  assert.deepEqual(notIdempotent, []);
});
