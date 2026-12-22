// Round 3, Part D2 (2026-12-21): the user's legacy-balance decision in the
// migration. "Preserve the original reconciled bank balance and all verified
// historical financial facts. Apply the updated financial rules to derived
// calculations ... Do not preserve incorrect legacy calculations simply for
// backward compatibility." (docs/money-rules/legacy-balance-cases.md)
//
// - §10.2 M3 (a): an unanswered entry made after a balance the released app
//   saved, for a moment up to it, is recorded as counted on top of it
//   (`inBalance: false`, `inBalanceBy: "v1"`) only for money out, and for
//   money in whose own date (P-2) is a later day than the balance's. Other
//   money in stays unanswered: D7's cautious reading holds it inside.
// - M5 (rules version 3): on a budget migrated at version 2, the marks M3 (a)
//   wrote before the decision on such money in are taken off, once. A user's
//   answer and money out are never touched; a second run writes nothing; the
//   figures read the same before the write lands (withBalancesAnchored).
//
// The first two tests fail on the code before D2 (RULES_VERSION 2, M3 (a)
// marking every entry) and pass after it; the other two are guards (a user's
// answer untouched; the in-memory reading equals the written one) that hold
// on both. Amounts in major units as stored.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsRound3D2.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { RULES_VERSION, rulesVersionOf, runMigrations, withBalancesAnchored } from "../src/services/migrations.ts";
import type { BudgetData } from "../src/services/migrations.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";
import type { BudgetPlan } from "../src/services/savingsPlan.ts";
import { setActiveCurrency } from "../src/utils/money.ts";

setActiveCurrency("USD", "en-US");
afterEach(() => setRolloverFrom(null));

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const noon = (y: number, m: number, d: number) => at(y, m, d, 12);
const SEP = 2026 * 12 + 8;
const UPDATE = at(2026, 12, 10, 9);
const ctx = { now: UPDATE, stamp: UPDATE };

const balance = (id: string, made: number, difference: number, typed: number) => ({
  id,
  type: difference >= 0 ? "income" : "expense",
  amount: Math.abs(difference),
  description: "Balance adjustment",
  category: difference >= 0 ? "Other Income" : "Other Expenses",
  date: noon(new Date(made).getFullYear(), new Date(made).getMonth() + 1, new Date(made).getDate()),
  createdAt: made,
  updatedAt: made,
  userId: "me",
  isManual: true,
  isAdjustment: true,
  adjustmentTo: typed,
});
const entry = (id: string, type: "income" | "expense", date: number, amount: number, created: number, extra: any = {}) => ({
  id,
  type,
  amount,
  description: type === "income" ? "Gift" : "Shop",
  category: type === "income" ? "Other Income" : "Food",
  date,
  createdAt: created,
  updatedAt: created,
  userId: "me",
  isManual: true,
  ...extra,
});
const plan = (extra: Partial<BudgetPlan> = {}): BudgetPlan => ({ rev: 3, saving: {}, carry: SEP, incomeFrom: at(2026, 9, 1, 7, 50), ...extra });

/**
 * A legacy budget: set up Sep 1 08:00 with 200.00 (K0); Oct 20 10:00 balance
 * typed 100.00 (K1, stored −100.00). Made on Oct 21, after K1, all unanswered:
 * - "out": a spend of 10.00 dated Oct 19 (money out: on top, as before);
 * - "gift": income of 30.00 dated Oct 19 (money in, its own date before K1's day: inside);
 * - "sameDay": income of 5.00 dated Oct 20 (K1's own day: inside);
 * - "later": income of 7.00 typed with the date Oct 22 (after K1's day; its money
 *   moment is after K1, so M3 (a) does not take it up at all);
 * - "tick": a tick of an Oct 15 pay of 40.00, linked (scheduledFor), made Oct 21:
 *   a tick carries no actual day of its own: inside;
 * - "typedLate": a typed pay of 40.00 linked to the Oct 15 occurrence (paidFor),
 *   dated Oct 23: its own date is after K1's day: on top.
 */
const budget = (): BudgetData => ({
  plan: plan(),
  transactions: [
    balance("k0", at(2026, 9, 1, 8), 200, 200),
    balance("k1", at(2026, 10, 20, 10), -100, 100),
    entry("out", "expense", noon(2026, 10, 19), 10, at(2026, 10, 21, 9)),
    entry("gift", "income", noon(2026, 10, 19), 30, at(2026, 10, 21, 9, 5)),
    entry("sameDay", "income", noon(2026, 10, 20), 5, at(2026, 10, 21, 9, 10)),
    entry("later", "income", noon(2026, 10, 22), 7, at(2026, 10, 21, 9, 15)),
    entry("tick", "income", noon(2026, 10, 21), 40, at(2026, 10, 21, 9, 20), { recurringTransactionId: "pay", scheduledFor: noon(2026, 10, 15), occurrenceKey: "2026-10-15", paidFor: "2026-10-15" }),
    entry("typedLate", "income", noon(2026, 10, 23), 40, at(2026, 10, 21, 9, 25), { recurringTransactionId: "pay2", paidFor: "2026-10-15" }),
  ],
  recurringTransactions: [],
});

const marks = (data: BudgetData) =>
  Object.fromEntries(
    data.transactions
      .filter((tx) => !tx.isAdjustment)
      .map((tx) => [tx.id, tx.inBalanceBy === "v1" ? `${tx.inBalance}/v1` : tx.inBalance === undefined || tx.inBalance === null ? "unanswered" : String(tx.inBalance)])
  );

test("D2, §10.2 M3 (a): only money out, and money in dated a later day than the balance, are recorded as on top of a balance the released app saved; other money in stays unanswered (D7: inside)", () => {
  const { data, writes } = runMigrations(budget(), ctx);
  assert.deepEqual(writes.map((w) => w.step), ["M1", "M2", "M3", "M3i", "M4"]);
  assert.deepEqual(marks(data), {
    out: "false/v1",
    gift: "unanswered",
    sameDay: "unanswered",
    later: "unanswered",
    tick: "unanswered",
    typedLate: "false/v1",
  });
  assert.equal(rulesVersionOf(data.plan), RULES_VERSION);
  assert.equal(RULES_VERSION, 3);
});

/** The budget as version 2 migrated it before D2: every entry of (a) marked, rules version 2. */
const migratedAtVersion2 = (): BudgetData => {
  const { data } = runMigrations(budget(), ctx);
  const v1 = (tx: any) => ["out", "gift", "sameDay", "tick", "typedLate"].includes(tx.id);
  return {
    ...data,
    plan: { ...data.plan, rulesVersion: 2 },
    transactions: data.transactions.map((tx) => (v1(tx) && tx.inBalance === undefined ? { ...tx, inBalance: false, inBalanceBy: "v1" } : tx)),
  };
};

test("D2, M5 (rules version 3): on a budget migrated at version 2, the old marks on money in that the decision reads as inside are taken off once; money out keeps its mark; a second run writes nothing", () => {
  const before = migratedAtVersion2();
  assert.deepEqual(marks(before), { out: "false/v1", gift: "false/v1", sameDay: "false/v1", later: "unanswered", tick: "false/v1", typedLate: "false/v1" });
  const first = runMigrations(before, ctx);
  assert.deepEqual(first.writes.map((w) => w.step), ["M5", "M4"]);
  assert.deepEqual(marks(first.data), { out: "false/v1", gift: "unanswered", sameDay: "unanswered", later: "unanswered", tick: "unanswered", typedLate: "false/v1" });
  assert.equal(rulesVersionOf(first.data.plan), 3);
  // Idempotent: nothing left to write, by any step.
  const second = runMigrations(first.data, ctx);
  assert.deepEqual(second.writes, []);
  assert.equal(second.data, first.data);
});

test("D2, M5 never touches a user's own answer (no \"v1\" mark), and does nothing on a budget made by version 2", () => {
  const before = migratedAtVersion2();
  // The user answered "No, it wasn't in that balance" for the gift: their answer has no v1 mark.
  before.transactions = before.transactions.map((tx) => (tx.id === "gift" ? { ...tx, inBalance: false, inBalanceBy: undefined } : tx));
  const { data } = runMigrations(before, ctx);
  assert.equal(data.transactions.find((tx) => tx.id === "gift").inBalance, false, "the user's answer stands");
  // A budget made by version 2 (no rolloverFrom, nothing the released app saved).
  const v2: BudgetData = { plan: plan({ rulesVersion: 2, rolloverFrom: undefined as any }), transactions: [], recurringTransactions: [] };
  const r = runMigrations(v2, ctx);
  assert.deepEqual(r.writes.map((w) => w.step).filter((s) => s === "M5"), []);
});

test("D2, M5 in memory (MR-84): before M5's write lands, the figures read the entries as they will be after it, and reading again changes nothing", () => {
  const before = migratedAtVersion2();
  const shown = withBalancesAnchored(before, UPDATE + 60000);
  const after = runMigrations(before, ctx).data;
  const pick = (list: any[]) => Object.fromEntries(list.filter((tx) => !tx.isAdjustment).map((tx) => [tx.id, [tx.inBalance ?? null, tx.inBalanceBy ?? null]]));
  assert.deepEqual(pick(shown), pick(after.transactions));
  // After the write (rules version 3), the reading is the stored list itself.
  assert.equal(withBalancesAnchored(after, UPDATE + 60000), after.transactions);
});

// ---------------------------------------------------------------------------
// Open findings of D2's sample (seed 20261216, New York; 2,200 budgets vs the
// pre-D2 tree). Each replays the property on the generated budget; todo until
// fixed (REGRESSION_STRICT=1 makes them fail). Classified with mixed trees:
// D2 app + pre-D2 models, and pre-D2 app + D2 adapter.
const strict = (why: string) => ({ todo: process.env.REGRESSION_STRICT ? undefined : why });
const replay = async (property: string, index: number) => {
  const { generate } = await import("./money/gen.ts");
  const { PROPERTIES } = await import("./money/properties.ts");
  const model = await import("./money/model.ts");
  const run: any = (PROPERTIES as any)[property](generate(20261216, index), { model, tz: "America/New_York" });
  return (run.failures ?? []).map((f: any) => `${f.field} @${f.moment?.day}: ${f.message}`);
};

// MR-85 (#225), classified by D3: from the update on, the app and both models
// agree (the confirmation after the released app's balance is inside it,
// unanswered, as the decision reads it; the update-day question asks about
// it). Before the update the app's reading of the released app's stored data
// differs from the models' (the known preMigration harness category): todo.
const fromUpdate = async (property: string, index: number) => {
  const { generate } = await import("./money/gen.ts");
  const s = generate(20261216, index);
  const all = await replay(property, index);
  const mig = s.migratedAt!;
  const before = (day: string) => day < mig.day;
  return { after: all.filter((f: string) => !before(f.split("@")[1]?.slice(0, 10) ?? "")), before: all.filter((f: string) => before(f.split("@")[1]?.slice(0, 10) ?? "")) };
};
test("D3 (MR-85, #225): income entered ahead and confirmed after a balance the released app saved: from the update on, the app and both models agree here (inside, unanswered; the update-day question asks)", async () => {
  assert.deepEqual((await fromUpdate("P2", 225)).after, []);
});
test("D2 open (MR-85 after the update, #1974 JPY; harness, classified in D3b): a Bonus of 10,521 entered ahead (Apr 6, for Apr 8) and \"confirmed\" Apr 13 (dated Apr 11) before the update, after the released app's Apr 12 balance. The released app had no confirmation for one-off income (it counted it on its date, recurring.isExpectedIncome at 86b2dd4); the adapter replays a version-2 confirmation there and saves that balance's difference with version-2 readings. Without that event (what 1.1.1 could store) the app and both models agree (regressionsRound3D3b). Real data: MR-90", strict("harness (v1 emulation): the adapter replays a version-2 confirmation of one-off income before the update, which the released app could not store"), async () => {
  assert.deepEqual((await fromUpdate("P2", 1974)).after, []);
});
test("D2 open (MR-85, before the update; preMigration harness category): the app's reading of the released app's stored data at moments before the update (#225: the confirmation on top) differs from the models' (inside)", strict("preMigration harness category: moments before the update are read from data the released app stored"), async () => {
  assert.deepEqual((await fromUpdate("P2", 225)).before, []);
});

test("D3b (MR-88, #691): from the update on, a purchase typed ahead for a released-app balance's own day (Hardware 1,602 JPY, Feb 25) is not inside that balance (the user's decision of 2026-12-21) in the app and both models alike (regressionsRound3D3b)", async () => {
  const { generate } = await import("./money/gen.ts");
  const mig = generate(20261216, 691).migratedAt!;
  assert.deepEqual((await replay("P5", 691)).filter((f: string) => !((f.split("@")[1]?.slice(0, 10) ?? "") < mig.day)), []);
});
test("D2 open (MR-86, #691, before the update; preMigration harness category): moments before the update are read from data the released app stored (its 1.1.1 tick dating)", strict("preMigration harness category: moments before the update are read from data the released app stored"), async () => {
  assert.deepEqual(await replay("P5", 691), []);
});

test("D3 (MR-87, #1032): a pay due on a version-1 balance's day, ticked after it, is read in question / inside under the legacy-balance decision by the app and both models alike, so Today is never positive while A < 0 (Mar 17 2028: A −262.48, Today short)", async () => {
  assert.deepEqual(await replay("P5", 1032), []);
});
