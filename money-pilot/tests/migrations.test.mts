// The versioned migration (README D20, §10, §11): the steps M1-M4 and their
// registry, run on stored data in memory. Every expected figure is worked
// out by hand in the comment above it, in major units as stored.
// Run with: npm test
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  RULES_VERSION,
  applyStepWrite,
  registerMigrationStep,
  rulesVersionOf,
  runMigrations,
  withEntryFields,
  withPlanFields,
} from "../src/services/migrations.ts";
import type { BudgetData } from "../src/services/migrations.ts";
import { SERVER_NOW, cleanPlan, setRolloverFrom } from "../src/services/savingsPlan.ts";
import type { BudgetPlan } from "../src/services/savingsPlan.ts";
import { carryOf } from "../src/services/savings.ts";
import { carryParts } from "../src/services/monthSummary.ts";
import { setActiveCurrency } from "../src/utils/money.ts";
import { createPlanStore } from "../src/services/savingsPlanStore.ts";

setActiveCurrency("USD", "en-US");
afterEach(() => setRolloverFrom(null));

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const noon = (y: number, m: number, d: number) => at(y, m, d, 12);
const SEP = 2026 * 12 + 8; // 24320
const NOV = 2026 * 12 + 10; // 24322
const UPDATE = at(2026, 12, 10, 9); // version 2 first opens the budget
const ctx = { now: UPDATE, stamp: UPDATE };

/** A balance given (Update balance or Setup), as the released app stored it: the difference, and the typed figure. */
const balance = (id: string, made: number, difference: number, typed: number, extra: any = {}) => ({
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
  ...extra,
});
const spend = (id: string, date: number, amount: number, created = date) => ({
  id,
  type: "expense",
  amount,
  description: "Shop",
  category: "Food",
  date,
  createdAt: created,
  updatedAt: created,
  userId: "me",
  isManual: true,
});
const income = (id: string, date: number, amount: number, created = date) => ({ ...spend(id, date, amount, created), type: "income", category: "Other Income" });

const plan = (extra: Partial<BudgetPlan> = {}): BudgetPlan => ({ rev: 3, saving: {}, carry: SEP, incomeFrom: at(2026, 9, 1, 7, 50), ...extra });

/**
 * A legacy budget (rules version 1): set up Tue Sep 1, 2026 08:00 with
 * 200.00 (K0, stored +200.00); Sep 10 spend 50.00; Oct 20 10:00 balance
 * typed 100.00 (K1: the entries said 150.00, stored -50.00); after K1, on
 * Oct 21, a spend of 10.00 dated Oct 19 (made after K1 for a day before it).
 */
const legacyBudget = (): BudgetData => ({
  plan: plan(),
  transactions: [
    balance("k0", at(2026, 9, 1, 8), 200, 200),
    spend("s1", noon(2026, 9, 10), 50),
    balance("k1", at(2026, 10, 20, 10), -50, 100),
    spend("late", noon(2026, 10, 19), 10, at(2026, 10, 21, 9)),
  ],
  recurringTransactions: [],
});

const entryFacts = (data: BudgetData) =>
  data.transactions.map((tx) => ({ id: tx.id, amount: tx.amount, date: tx.date, type: tx.type, category: tx.category, description: tx.description }));

test("D20 / §10.2: M1-M4 on a legacy budget write the update moment, the legacy figure, the anchors and version 2", () => {
  const before = legacyBudget();
  const { data, writes } = runMigrations(before, ctx);
  // M3i (D22 point 5): what was inside each anchored balance (balanceInside).
  assert.deepEqual(writes.map((w) => w.step), ["M1", "M2", "M3", "M3i", "M4"]);
  // M1: the update moment.
  assert.equal(data.plan.rolloverFrom, UPDATE);
  // M2 (§10.3): legacy months Sep-Nov (carry start Sep; through the month
  // before December).
  //   v1(Sep) = 200 (K0) - 50 = 150
  //   v1(Oct) = -50 (K1's stored difference) - 10 (the late spend) = -60
  //   v1(Nov) = 0 (nothing entered)
  //   V = 90; no jar moves.
  assert.deepEqual({ ...data.plan.legacy }, { net: 90, moved: 0, carryStart: SEP, through: NOV, at: UPDATE });
  // M3: K0's anchor = B just after it = 200. K1's = B just after it from
  // the entries that existed then = 200 - 50 - 50 = 100 (its typed figure).
  // (a) the spend made after K1 for a day before it is recorded as the
  // released app counted it, on top of K1.
  const byId = (id: string) => data.transactions.find((tx) => tx.id === id);
  assert.equal(byId("k0").balanceAnchor, 200);
  assert.equal(byId("k1").balanceAnchor, 100);
  assert.deepEqual([byId("late").inBalance, byId("late").inBalanceBy], [false, "v1"]);
  assert.equal(byId("s1").inBalance, undefined, "made before K1: inside it, nothing recorded");
  // M4, set last.
  assert.equal(rulesVersionOf(data.plan), RULES_VERSION);
  // §10.1: no amount, date, type, category or description changes.
  assert.deepEqual(entryFacts(data), entryFacts(before));
  // Every plan write raises the revision by one (M1, M2, M4).
  assert.equal(data.plan.rev, before.plan.rev + 3);
});

test("D20 point 8 / §10.6: a second run writes nothing; the data is the same byte for byte", () => {
  const once = runMigrations(legacyBudget(), ctx).data;
  const again = runMigrations(once, { now: UPDATE + 5 * 60000, stamp: UPDATE + 5 * 60000 });
  assert.deepEqual(again.writes, []);
  assert.equal(JSON.stringify(again.data), JSON.stringify(once));
});

test("§10.6: a run cut off after M2 is finished by the next one (M3 and M4 only)", () => {
  const full = runMigrations(legacyBudget(), ctx);
  // Only M1's and M2's writes reached the database.
  let cut = legacyBudget();
  for (const w of full.writes.filter((w) => w.step === "M1" || w.step === "M2")) cut = applyStepWrite(cut, w.write);
  const rest = runMigrations(cut, { now: UPDATE + 60000, stamp: UPDATE + 60000 });
  assert.deepEqual(rest.writes.map((w) => w.step), ["M3", "M3i", "M4"]);
  // The same result as one uninterrupted run (the stamp of M1/M2 kept).
  assert.equal(JSON.stringify(rest.data.transactions), JSON.stringify(full.data.transactions));
  assert.deepEqual({ ...rest.data.plan, rev: 0 }, { ...full.data.plan, rev: 0 });
});

test("§10.6: two phones at once write each field once (the second phone's writes add nothing)", () => {
  const start = legacyBudget();
  const a = runMigrations(start, ctx);
  const b = runMigrations(start, { now: UPDATE + 1000, stamp: UPDATE + 1000 });
  // Phone A's writes are stored first; phone B's, worked out from the same
  // data, are then applied "only if absent", as the storage does.
  let stored = a.data;
  for (const w of b.writes) {
    if (w.write.plan) assert.equal(withPlanFields(stored.plan, w.write.plan), null, `${w.step} plan write adds nothing`);
    stored = applyStepWrite(stored, w.write);
  }
  assert.equal(JSON.stringify(stored), JSON.stringify(a.data));
});

test("§10.2 M1 in the app: the server's time comes back before M2 can work out the legacy months", () => {
  const { data, writes } = runMigrations(legacyBudget(), { now: UPDATE, stamp: SERVER_NOW });
  assert.deepEqual(writes.map((w) => w.step), ["M1"]);
  assert.equal(data.plan.rolloverFrom, SERVER_NOW);
  assert.equal(data.plan.legacy, undefined);
  assert.equal(rulesVersionOf(data.plan), 1, "not version 2 until every step is done");
});

test("D20 point 1: the version is never lowered, and a budget already at it runs M3 only", () => {
  assert.equal(withPlanFields(plan({ rulesVersion: 3 }), { rulesVersion: 2 }), null);
  const v3: BudgetData = {
    ...legacyBudget(),
    plan: plan({ rulesVersion: 3, rolloverFrom: UPDATE, legacy: { net: 90, moved: 0, carryStart: SEP, through: NOV, at: UPDATE } }),
  };
  const { writes, data } = runMigrations(v3, ctx);
  assert.deepEqual(writes.map((w) => w.step), ["M3", "M3i"]);
  assert.equal(data.plan.rulesVersion, 3);
});

test("§10.2 M3: a balance saved after the update by a partner's version-1 phone is anchored at its typed figure, nothing else", () => {
  const migrated = runMigrations(legacyBudget(), ctx).data;
  // Dec 12: the partner's older app saves a balance of 80.00 (stored -20.00).
  const later: BudgetData = {
    ...migrated,
    transactions: [...migrated.transactions, balance("k2", at(2026, 12, 12, 9), -20, 80, { userId: "partner" }), spend("after", noon(2026, 12, 11), 5, at(2026, 12, 12, 10))],
  };
  const { writes, data } = runMigrations(later, { now: at(2026, 12, 12, 11), stamp: at(2026, 12, 12, 11) });
  assert.deepEqual(writes.map((w) => w.step), ["M3", "M3i"]);
  assert.deepEqual(writes[0].write.entries, [{ id: "k2", fields: { balanceAnchor: 80 } }]);
  assert.equal(data.transactions.find((tx) => tx.id === "after").inBalance, undefined, "a version-2 balance: D7 asks, nothing recorded");
});

test("§10.2 M3 (b): items due on a balance's own day get the released app's reading; an earlier answer is kept", () => {
  // Pay 1,000.00 by direct deposit on the 15th and rent 500.00 by hand on
  // the 15th; Oct 15 10:00 balance typed 1,700.00. Nothing ticked before it.
  const templates = [
    // As TransactionActionsService.createRecurringTemplate stores them.
    { id: "pay", name: "Pay", type: "income", amount: 1000, category: "Salary", frequency: "monthly", startDate: noon(2026, 9, 15), autoPay: true, isActive: true, userId: "me", createdAt: at(2026, 9, 1, 7, 51) },
    { id: "rent", name: "Rent", type: "expense", amount: 500, category: "Rent", frequency: "monthly", startDate: noon(2026, 9, 15), paymentType: "debit", isActive: true, userId: "me", createdAt: at(2026, 9, 1, 7, 52) },
    { id: "gym", name: "Gym", type: "expense", amount: 30, category: "Health", frequency: "monthly", startDate: noon(2026, 9, 15), paymentType: "debit", isActive: true, userId: "me", createdAt: at(2026, 9, 1, 7, 53) },
  ];
  const data: BudgetData = {
    plan: plan(),
    transactions: [balance("k0", at(2026, 9, 1, 8), 200, 200), balance("k1", at(2026, 10, 15, 10), 0, 1700, { sameDayIn: { "tick-rent-2026-10-15": true } })],
    recurringTransactions: templates,
  };
  const out = runMigrations(data, ctx).data;
  const k1 = out.transactions.find((tx) => tx.id === "k1");
  // The deposit: in (the released app counted it from midnight); the gym,
  // by hand and not ticked: not in (the released app counted it when
  // ticked); the rent: answered already, kept as answered and not marked as
  // the released app's.
  assert.deepEqual(k1.sameDayIn, { "tick-rent-2026-10-15": true, "tick-pay-2026-10-15": true, "tick-gym-2026-10-15": false });
  assert.deepEqual(k1.sameDayBy, { "tick-pay-2026-10-15": "v1", "tick-gym-2026-10-15": "v1" });
});

test("§11: the plan keeps the rules version and the legacy figure as stored, and drops junk", () => {
  const legacy = { net: 335, moved: 50, carryStart: SEP, through: NOV, at: UPDATE };
  const clean = cleanPlan({ rev: 4, saving: {}, carry: SEP, rulesVersion: 2, legacy });
  assert.equal(clean.rulesVersion, 2);
  assert.deepEqual(clean.legacy, legacy);
  const junk = cleanPlan({ rev: 4, saving: {}, rulesVersion: "2", legacy: { net: "335" } });
  assert.equal(junk.rulesVersion, undefined);
  assert.equal(junk.legacy, undefined);
  assert.equal(rulesVersionOf(junk), 1, "absent = version 1 (the released app)");
});

test("withEntryFields adds only what is absent; balanceSteps only when still as read", () => {
  const tx = { id: "k", balanceAnchor: 5, balanceSteps: "1:2" };
  assert.equal(withEntryFields(tx, { id: "k", fields: { balanceAnchor: 9 } }), tx);
  assert.deepEqual(withEntryFields(tx, { id: "k", fields: { balanceSteps: "1:2:7" }, expect: { balanceSteps: "1:2" } }), { ...tx, balanceSteps: "1:2:7" });
  assert.equal(withEntryFields(tx, { id: "k", fields: { balanceSteps: "1:2:7" }, expect: { balanceSteps: "1:3" } }), tx);
});

test("D20 point 4: legacy savings are never cash; LB is 0 in the update month too", () => {
  // Legacy September left 150 (V > 0). December is the update month.
  setRolloverFrom(UPDATE);
  const data = legacyBudget();
  const carry = carryOf(data.transactions, [], {}, SEP, 2026 * 12 + 11, new Date(UPDATE + 60000));
  assert.equal(carry.bridge, 0);
  // V = 90: S = 90 protected savings, R = 0; cash from earlier months
  // (known = R + LB + min(S, 0)) = 0.
  const parts = carryParts([], [], carry, new Date(UPDATE + 60000));
  assert.deepEqual({ S: parts.savings, R: parts.rollover, LB: parts.bridge, known: parts.known }, { S: 90, R: 0, LB: 0, known: 0 });
});

test("D18 in a legacy month: 'Set savings to 0' moves the savings to R, as D18 says, and B does not change", () => {
  // Legacy October 2027 (update Nov 1, 2027): opening balance 1,000.00, and
  // on Oct 29 a "Set savings to 0" stored as a take-out of 100.00 (the
  // savings total then: this month's saving held).
  //   V = v1(Oct) without the set = 1000; S_legacy = 1000.
  //   The set: 100 from S to R (D18).
  //   S = 1000 - 100 = 900; R = 100; S + R = 1000 = B.
  const update = at(2027, 11, 1, 0);
  setRolloverFrom(update);
  const takeOut = { ...income("set", at(2027, 10, 29, 19, 29), 100), fromSavings: true, savingsSet: true, category: "Savings" };
  const entries = [balance("k0", at(2027, 10, 23, 8, 39), 1000, 1000), takeOut];
  const carry = carryOf(entries, [], 0, 2027 * 12 + 9, 2027 * 12 + 10, new Date(at(2027, 11, 1, 23, 59)));
  const parts = carryParts([], [], carry, new Date(at(2027, 11, 1, 23, 59)));
  assert.deepEqual({ S: parts.savings, R: parts.rollover, V: carry.legacyNet }, { S: 900, R: 100, V: 1000 });
});

test("savingsPlanStore.commitChange: one atomic change on the plan as stored, refused writes tried again on top", async () => {
  let stored: BudgetPlan = plan({ rev: 1 });
  let raced = false;
  const store = createPlanStore({
    readCache: async () => null,
    writeCache: async () => {},
    clearCache: async () => {},
    readLegacy: async () => ({ goal: null, carry: null }),
    removeLegacy: async () => {},
    fetchRemote: async () => structuredClone(stored),
    commit: async (_owner, change) => {
      for (;;) {
        const current = structuredClone(stored);
        const next = change(current);
        if (!next) return current;
        if (!raced) {
          // The partner's phone writes the version first.
          raced = true;
          stored = { ...stored, rulesVersion: 2, rev: stored.rev + 1 };
          continue;
        }
        stored = next;
        return structuredClone(stored);
      }
    },
    clearRemote: async () => {},
  });
  const after = await store.commitChange("owner", (current) => withPlanFields(current, { rulesVersion: 2 }));
  assert.equal(after?.rulesVersion, 2);
  assert.equal(stored.rev, 2, "written once: the second phone's change added nothing");
});

test("registry: a step another stage adds runs in its place, and M4 waits for it", () => {
  let ready = false;
  registerMigrationStep({
    id: "T-later",
    order: 40,
    run: (data) => (ready ? (data.transactions.some((tx) => tx.marked) ? null : { entries: [{ id: "s1", fields: { marked: true } }] }) : "wait"),
  });
  const waiting = runMigrations(legacyBudget(), ctx);
  assert.deepEqual(waiting.writes.map((w) => w.step), ["M1", "M2", "M3", "M3i"]);
  assert.equal(rulesVersionOf(waiting.data.plan), 1);
  ready = true;
  const done = runMigrations(waiting.data, ctx);
  assert.deepEqual(done.writes.map((w) => w.step), ["T-later", "M4"]);
  // RULES_VERSION (3 since Part D2, 2026-12-21: step M5; test-changes D2-4).
  assert.equal(rulesVersionOf(done.data.plan), RULES_VERSION);
});
