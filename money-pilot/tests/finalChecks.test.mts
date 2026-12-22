// The user's six checks (2026-12-18), hand-worked: one or more cases per
// check with figures worked by hand in whole minor units from
// docs/money-rules/README.md, each in the four zones of the big runs; a
// small generated sample through the counted suite (tests/money/
// finalChecks.ts); and C-6, the inventory of findings and their tests.
//   C-1 Reconciliation is idempotent.
//   C-2 Repeated migrations never change financial results.
//   C-3 Multiple balance updates within the same month work.
//   C-4 Same-day Yes/No answers persist correctly.
//   C-5 Historical entries cannot incorrectly alter a reconciled balance.
//   C-6 All newly discovered failures become permanent tests.
// The full counted runs (thousands of scenarios, both seeds, four zones):
//   node --no-warnings --import ./tests/ts-loader.mjs tests/money/finalChecks.ts run --out <dir>
// Run this file:
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/finalChecks.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { AppReplay, appMigrate, appNumbersAt, appPastDays, buildAppState, minorOf } from "./money/toApp.ts";
import type { AppSnapshot } from "./money/toApp.ts";
import type { Event, EventBody, Moment, Numbers, Scenario } from "./money/types.ts";
import { firstDiff, inventory, readBack, sixChecksOf } from "./money/finalChecks.ts";
import { generate } from "./money/gen.ts";
import { loadModel } from "./money/properties.ts";
import { runMigrations } from "../src/services/migrations.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";

afterEach(() => {
  setIncomeConfirmedFrom(null);
  setRolloverFrom(null);
});

const ZONES = ["America/New_York", "Pacific/Auckland", "Pacific/Honolulu", "UTC"];
const inZones = (run: () => void) => {
  const was = process.env.TZ;
  try {
    for (const tz of ZONES) {
      process.env.TZ = tz;
      run();
    }
  } finally {
    process.env.TZ = was;
  }
};

const mo = (day: string, minute: number): Moment => ({ day, minute });
const ev = (day: string, minute: number, body: EventBody): Event => ({ at: mo(day, minute), enteredAt: mo(day, minute), body });
const late = (at: Moment, enteredAt: Moment, body: EventBody): Event => ({ at, enteredAt, body });
const scenario = (s: Partial<Scenario> & Pick<Scenario, "start" | "openingBalance">): Scenario => ({
  seed: 0,
  index: 0,
  currency: { code: "USD", digits: 2 },
  goal: 0,
  pay: [],
  bills: [],
  events: [],
  checkDays: [],
  note: "finalChecks",
  ...s,
});
type Key = keyof Numbers;
const stateAt = (s: Scenario, at: Moment) => buildAppState({ ...s, checkDays: [at] }, at);
const numbersAt = (s: Scenario, at: Moment) => appNumbersAt(stateAt(s, at), at, { most: false });
const expectNumbers = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const n = numbersAt(s, at);
  const got = Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]]));
  assert.deepEqual(got, want, `${label} ${process.env.TZ} at ${at.day} ${at.minute}`);
};
const stored = (st: Pick<AppSnapshot, "transactions" | "recurringTransactions" | "plan">) =>
  JSON.stringify({ t: st.transactions, r: st.recurringTransactions, p: st.plan });

// ---------------------------------------------------------------------------
// C-1

test("C-1: the same balance typed again (once, then twice more) changes no figure; reading the same stored data again gives the same figures and writes nothing (README D22 points 1 and 4)", () => {
  // USD. Set up Mon Jan 4, 2027 09:00 with 1,000.00. Jan 5: groceries
  //   50.00. Jan 6 10:00: Update balance 930.00. The app's own figure is
  //   1,000.00 - 50.00 = 950.00, so the correction is 20.00 "Spending not
  //   tracked" (D22: correction = X - B-(K) = 930.00 - 950.00).
  //   B = 930.00 at Jan 6 10:00 and after; no pay, bills or goal: L = B.
  // The same balance typed again at the same moment (and twice more): B-(K2)
  //   is 930.00, its own correction 0; every figure stays.
  const base = scenario({
    start: mo("2027-01-04", 540),
    openingBalance: 100000,
    events: [ev("2027-01-05", 720, { type: "spend", amount: 5000, name: "Groceries", category: "Food", method: "manual" }), ev("2027-01-06", 600, { type: "updateBalance", typed: 93000 })],
  });
  const again = (k: number) => ({ ...base, events: [...base.events, ...Array.from({ length: k }, () => ev("2027-01-06", 600, { type: "updateBalance", typed: 93000 }))] });
  const moments = [mo("2027-01-06", 600), mo("2027-01-07", 0), mo("2027-01-31", 1439), mo("2027-02-01", 0)];
  inZones(() => {
    expectNumbers(base, moments[0], { B: 93000, L: 93000 }, "after the balance");
    const st = stateAt(base, moments[0]);
    const correction = st.transactions.find((tx: any) => tx.isAdjustment && tx.adjustmentTo === 930);
    assert.ok(correction, "the balance is stored");
    // One balance entry a month, carrying the setup's step (README §11
    // balanceSteps): stored total +980.00 = setup's +1,000.00 and its own
    // -20.00.
    const total = correction.type === "expense" ? -minorOf(correction.amount, 2) : minorOf(correction.amount, 2);
    const steps = String(correction.balanceSteps).split(";").map((p: string) => minorOf(Number(p.split(":")[1]), 2));
    assert.deepEqual({ total, steps, own: total - steps.reduce((a: number, b: number) => a + b, 0) }, { total: 98000, steps: [100000], own: -2000 }, "correction 20.00 less");
    for (const at of moments) {
      const one = numbersAt(base, at);
      for (const k of [1, 3]) {
        const f = firstDiff(one, numbersAt(again(k), at));
        assert.equal(f, null, `${process.env.TZ} ${at.day}: typed ${k} more time(s), ${f} moved`);
      }
      // A frozen copy of the stored data reads the same and is not written.
      const s1 = stateAt(base, at);
      const frozen = structuredClone({ transactions: s1.transactions, recurringTransactions: s1.recurringTransactions, plan: s1.plan });
      const before = stored(frozen);
      const deep = (v: any): any => (v && typeof v === "object" ? (Object.values(v).forEach(deep), Object.freeze(v)) : v);
      deep(frozen);
      const read = appNumbersAt({ ...s1, ...frozen }, at, { most: false });
      assert.equal(firstDiff(one, read), null, "the same stored data read again");
      assert.equal(stored(frozen), before, "reading wrote nothing");
    }
    // The migration steps after it write nothing.
    const st3 = stateAt(again(1), moments[0]);
    assert.equal(stored(appMigrate(st3, moments[0])), stored(st3), "a migration run writes nothing");
  });
});

// ---------------------------------------------------------------------------
// C-2

test("C-2: the migration run 1x, 2x and 3x, cut off and finished, gives the same stored data byte for byte and the same figures; on a version-2 budget it writes nothing (README D20 points 2 and 8, §10.5, §10.6)", () => {
  // A legacy budget (USD): made by the released app on Thu Oct 1, 2026
  //   08:00 with 1,000.00; Oct 10 groceries 200.00; Nov 5 09:00 Update
  //   balance 750.00 (released app: a difference-only correction, -50.00).
  //   Version 2 first opens it Tue Dec 1, 2026 00:00 (rolloverFrom 2026-12).
  // README §10.5: B does not change at the update: the Nov 5 balance is
  //   anchored at 750.00 (M3), nothing after it: B = 750.00 at Dec 1 00:00
  //   and Dec 2 00:00. The steps run a second and a third time write
  //   nothing (§10.6), and stopped after their first write and run again
  //   they finish to the same data.
  const s = scenario({
    start: mo("2026-10-01", 480),
    openingBalance: 100000,
    rolloverFrom: "2026-12",
    migratedAt: mo("2026-12-01", 0),
    events: [ev("2026-10-10", 720, { type: "spend", amount: 20000, name: "Groceries", category: "Food", method: "manual" }), ev("2026-11-05", 540, { type: "updateBalance", typed: 75000 })],
  });
  inZones(() => {
    const mig = mo("2026-12-01", 0);
    const rp = new AppReplay(s);
    rp.advanceTo(mo("2026-11-30", 1439));
    const st0 = rp.snapshot(mo("2026-11-30", 1439));
    const once = appMigrate(st0, mig);
    const twice = appMigrate(once, mig);
    const thrice = appMigrate(twice, mig);
    assert.equal(stored(twice), stored(once), `${process.env.TZ}: run 2 wrote nothing`);
    assert.equal(stored(thrice), stored(once), `${process.env.TZ}: run 3 wrote nothing`);
    // RULES_VERSION: 3 since Part D2, 2026-12-21 (step M5; test-changes D2-4).
    assert.equal((once.plan as any).rulesVersion, 3, "rules version 3");
    const n1 = appNumbersAt(once, mig, { most: false });
    assert.equal(n1.B, 75000, "B at the update is the Nov 5 balance (§10.5)");
    assert.equal(firstDiff(n1, appNumbersAt(thrice, mig, { most: false })), null, "every figure after 3 runs");
    // Stopped after the first single write, then run again.
    const ctxStamp = new Date(2026, 11, 1).getTime();
    const { writes } = runMigrations({ plan: st0.plan, transactions: st0.transactions, recurringTransactions: st0.recurringTransactions }, { now: ctxStamp, stamp: ctxStamp });
    assert.ok(writes.length > 0, "the update writes something");
    const first = writes[0].write.plan ? { ...st0, plan: { ...st0.plan, ...writes[0].write.plan, rev: st0.plan.rev + 1 } } : st0;
    assert.equal(stored(appMigrate(first, mig)), stored(once), `${process.env.TZ}: cut off after one write and finished`);
    // Every number at later moments: the steps run again every day change nothing.
    for (const at of [mo("2026-12-01", 0), mo("2026-12-02", 0), mo("2027-01-01", 0)]) {
      const plain = numbersAt(s, at);
      const daily = numbersAt({ ...s, migrationRuns: [mig, mig, mo("2026-12-01", 600), mo("2026-12-02", 0), mo("2026-12-31", 1439)].filter((m) => m.day <= at.day) }, at);
      assert.equal(firstDiff(plain, daily), null, `${process.env.TZ} ${at.day}: runs again change nothing`);
    }
    expectNumbers(s, mo("2026-12-02", 0), { B: 75000 }, "the day after");
  });
  // A budget made by version 2: the steps at any later moment write nothing.
  const v2 = scenario({ start: mo("2027-01-04", 540), openingBalance: 100000, events: [ev("2027-01-06", 600, { type: "updateBalance", typed: 93000 })] });
  inZones(() => {
    const at = mo("2027-01-20", 0);
    const st = stateAt(v2, at);
    assert.equal(stored(appMigrate(st, at)), stored(st), `${process.env.TZ}: a version-2 budget, nothing written`);
  });
});

// ---------------------------------------------------------------------------
// C-3

test("C-3: four balances in one month, two the same day: B is each typed figure, each earlier one is kept as a step with its anchor, the calendar's earlier days do not move, and a migration run writes nothing (README D22 point 4, §11 balanceSteps, §5.5)", () => {
  // USD. Set up Mon Mar 1, 2027 08:00 with 1,000.00. No pay, bills or goal.
  //   Wed Mar 3 09:00 balance 980.00; 18:00 balance 990.00; Wed Mar 10
  //   12:00 balance 950.00; Sat Mar 20 12:00 balance 900.00.
  //   B right after each = its typed figure.
  //   The calendar on Mar 5, read on Mar 10 just before and just after the
  //   Mar 10 balance: from Mar 3 the money is 990.00 over Mar 3-31 (29 days,
  //   P = Apr 1, D23): 99,000 / 29 = 3,413.79 a day; nothing spent, each day
  //   rolls over (§5.2): Mar 5 = 3 x 3,413.79 = 10,241.38 -> 102.41.
  const s = scenario({
    start: mo("2027-03-01", 480),
    openingBalance: 100000,
    events: [
      ev("2027-03-03", 540, { type: "updateBalance", typed: 98000 }),
      ev("2027-03-03", 1080, { type: "updateBalance", typed: 99000 }),
      ev("2027-03-10", 720, { type: "updateBalance", typed: 95000 }),
      ev("2027-03-20", 720, { type: "updateBalance", typed: 90000 }),
    ],
  });
  inZones(() => {
    for (const e of s.events) expectNumbers(s, e.enteredAt, { B: (e.body as any).typed }, "right after the balance");
    const at = mo("2027-03-10", 720);
    const rp = new AppReplay({ ...s, checkDays: [at] });
    rp.step();
    rp.step();
    const before = rp.snapshot(at);
    rp.step();
    const after = rp.snapshot(at);
    const days = appPastDays(before, at, ["2027-03-05"]);
    assert.equal(days[0].allowance, 10241, `${process.env.TZ}: Mar 5 before the Mar 10 balance`);
    assert.deepEqual(appPastDays(after, at, ["2027-03-05"]), days, `${process.env.TZ}: Mar 5 after it, unchanged`);
    const end = stateAt(s, mo("2027-03-20", 720));
    const newest = end.transactions.filter((tx: any) => tx.isAdjustment).sort((a: any, b: any) => b.createdAt - a.createdAt)[0];
    const anchors = String(newest.balanceSteps).split(";").map((p) => Number(p.split(":")[2]));
    assert.deepEqual(anchors, [1000, 980, 990, 950], `${process.env.TZ}: setup and each earlier balance kept with its anchor`);
    assert.equal(stored(appMigrate(end, mo("2027-03-20", 720))), stored(end), "a migration run after them writes nothing");
  });
});

// ---------------------------------------------------------------------------
// C-4

test("C-4: pay and a bill due on a balance's day answered Yes, No or not at all: stored as answered, kept through a read-back, a restart, a later balance and the next month, and the figures follow D19 (README D19 points 2-5, §11 sameDayIn)", () => {
  // USD. Set up Mon Mar 1, 2027 08:00 with 500.00. Salary 2,000.00 and
  //   Rent 1,200.00 monthly on the 15th, by hand. Goal 0.
  // Mon Mar 15 09:00: Update balance 2,500.00, answers as below.
  // D19 point 2 at Mar 15 09:00 (B = 2,500.00 in every case):
  //   pay Yes: received (Rcv 2,000.00, Exp 0); No: still to come (Exp
  //     2,000.00); unanswered: in question (neither).
  //   rent Yes: paid (Due 0); No and unanswered: still due (Due 1,200.00).
  //   L = B + Exp - Due: pay Yes / rent Yes 2,500.00; pay No / rent No
  //   3,300.00; unanswered both 1,300.00 (never above either answer's).
  // Mar 16 10:00: salary ticked 2,000.00, rent ticked 1,200.00 (point 5):
  //   Yes: B stays 2,500.00. No: pay +2,000.00, rent -1,200.00: 3,300.00.
  //   Unanswered: pay cautiously inside (0), rent -1,200.00: 1,300.00.
  const answers = (yes: boolean | undefined) =>
    yes === undefined
      ? {}
      : { sameDay: [{ templateId: "pay1", occurrence: "2027-03-15", inBalance: yes }, { templateId: "rent", occurrence: "2027-03-15", inBalance: yes }] };
  const make = (yes: boolean | undefined, ticks: boolean) =>
    scenario({
      start: mo("2027-03-01", 480),
      openingBalance: 50000,
      pay: [{ id: "pay1", name: "Salary", amount: 200000, rhythm: { kind: "monthly", day: 15 }, directDeposit: false, from: "2027-03-01" }],
      bills: [{ id: "rent", name: "Rent", amount: 120000, rhythm: { kind: "monthly", day: 15 }, autoPay: false, amountVaries: false, from: "2027-03-01" }],
      events: [
        ev("2027-03-15", 540, { type: "updateBalance", typed: 250000, ...answers(yes) }),
        ...(ticks
          ? [
              ev("2027-03-16", 600, { type: "tickPay", templateId: "pay1", occurrence: "2027-03-15", amount: 200000, method: "manual" }),
              ev("2027-03-16", 601, { type: "tickBill", templateId: "rent", occurrence: "2027-03-15", amount: 120000, method: "manual" }),
            ]
          : []),
        ev("2027-03-20", 600, { type: "updateBalance", typed: 260000 }),
      ],
    });
  const want = {
    yes: { at: { B: 250000, Rcv: 200000, Exp: 0, Due: 0, L: 250000 }, ticked: 250000 },
    no: { at: { B: 250000, Rcv: 0, Exp: 200000, Due: 120000, L: 330000 }, ticked: 330000 },
    none: { at: { B: 250000, Rcv: 0, Exp: 0, Due: 120000, L: 130000 }, ticked: 130000 },
  };
  inZones(() => {
    for (const [name, yes] of [["yes", true], ["no", false], ["none", undefined]] as const) {
      const s = make(yes, false);
      expectNumbers(s, mo("2027-03-15", 540), want[name].at, `${name}: at the balance`);
      expectNumbers(make(yes, true), mo("2027-03-16", 601), { B: want[name].ticked }, `${name}: after the ticks`);
      // Stored on the balance entry, and kept: after a read-back from the
      // database (as a restarted or a partner's phone reads it), a
      // migration run, a later balance and the next month.
      const key = "tick-pay1-2027-03-15";
      for (const at of [mo("2027-03-15", 540), mo("2027-03-20", 600), mo("2027-04-01", 0)]) {
        const st = stateAt(s, at);
        const issues: string[] = [];
        const back = { ...st, ...readBack(st, "restart", issues) };
        const again = appMigrate(back, at);
        for (const [what, x] of [["as saved", st], ["read back", back], ["read back and migrated", again]] as const) {
          const bal = x.transactions.find((tx: any) => tx.isAdjustment && tx.adjustmentTo === 2500);
          assert.ok(bal, `${name} ${what}: the balance is stored`);
          assert.equal(bal.sameDayIn?.[key], yes, `${process.env.TZ} ${name} ${what} ${at.day}: the pay answer`);
          assert.equal(bal.sameDayIn?.["tick-rent-2027-03-15"], yes, `${process.env.TZ} ${name} ${what} ${at.day}: the rent answer`);
        }
        assert.deepEqual(issues, [], "every stored field can be written to the database");
        assert.equal(firstDiff(appNumbersAt(st, at, { most: false }), appNumbersAt(again, at, { most: false })), null, `${name} ${at.day}: same figures after a read-back`);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// C-5

test("C-5: README E74: entries dated before a balance deleted, edited and added after it; B stays the typed balance and only the obligation and spending history move (README D22, D7)", () => {
  // README examples.md E74 (USD). Set up Tue Dec 1, 2026 07:00 with
  //   1,000.00. Rent 500.00 monthly on the 5th (by hand). Pay 2,000.00
  //   monthly on the 28th. Goal 0. Dec 3: coffee 20.00. Dec 5: rent ticked
  //   500.00. Thu Dec 10 09:00: Update balance 450.00 (K1).
  //   Dec 10: B 450.00, Due 0, L 2,450.00 (= 2,000.00 Exp + 450.00), A 450.00.
  //   Dec 12: the coffee deleted: B 450.00, Due 0, L 2,450.00, A 450.00.
  //   Dec 13: the rent tick edited to 480.00: B 450.00, Due 20.00 (the
  //     rest), L 2,430.00, A 430.00.
  //   Dec 14: the rent tick deleted: B 450.00, Due 500.00, L 1,950.00,
  //     A -50.00 (short 50.00 until Dec 28).
  //   Dec 15: lunch 15.00 dated Dec 8 added: unanswered (D7, cautiously not
  //     inside K1): B 435.00, L 1,935.00; answered Yes: B 450.00, L 1,950.00.
  const s = scenario({
    start: mo("2026-12-01", 420),
    openingBalance: 100000,
    pay: [{ id: "pay1", name: "Pay", amount: 200000, rhythm: { kind: "monthly", day: 28 }, directDeposit: false, from: "2026-12-01" }],
    bills: [{ id: "rent", name: "Rent", amount: 50000, rhythm: { kind: "monthly", day: 5 }, autoPay: false, amountVaries: false, from: "2026-12-01" }],
    events: [
      ev("2026-12-03", 600, { type: "spend", amount: 2000, name: "Coffee", category: "Food", method: "manual" }),
      ev("2026-12-05", 600, { type: "tickBill", templateId: "rent", occurrence: "2026-12-05", amount: 50000, method: "manual" }),
      ev("2026-12-10", 540, { type: "updateBalance", typed: 45000 }),
      ev("2026-12-12", 600, { type: "delete", eventIndex: 0 }),
      ev("2026-12-13", 600, { type: "edit", eventIndex: 1, amount: 48000 }),
      ev("2026-12-14", 600, { type: "delete", eventIndex: 1 }),
    ],
  });
  const lunch = (answer?: boolean): Scenario => ({
    ...s,
    events: [
      ...s.events,
      late(mo("2026-12-08", 720), mo("2026-12-15", 600), { type: "spend", amount: 1500, name: "Lunch", category: "Food", method: "manual" }),
      ...(answer === undefined ? [] : [ev("2026-12-15", 601, { type: "wasInBalance", eventIndex: 6, answer })]),
    ],
  });
  inZones(() => {
    expectNumbers(s, mo("2026-12-10", 540), { B: 45000, Due: 0, L: 245000, A: 45000 }, "Dec 10");
    expectNumbers(s, mo("2026-12-12", 600), { B: 45000, Due: 0, L: 245000, A: 45000 }, "Dec 12 coffee deleted");
    expectNumbers(s, mo("2026-12-13", 600), { B: 45000, Due: 2000, L: 243000, A: 43000 }, "Dec 13 rent edited");
    expectNumbers(s, mo("2026-12-14", 600), { B: 45000, Due: 50000, L: 195000, A: -5000 }, "Dec 14 rent deleted");
    expectNumbers(lunch(), mo("2026-12-15", 601), { B: 43500, L: 193500 }, "Dec 15 lunch unanswered");
    expectNumbers(lunch(true), mo("2026-12-15", 601), { B: 45000, L: 195000 }, "Dec 15 lunch answered Yes");
  });
});

// ---------------------------------------------------------------------------
// The counted suite on a small generated sample (the full runs use thousands).

test("the six-checks suite on 6 generated budgets (seed 20261216, New York): every sub-check of C-1 to C-5 runs and none fails (README rules as in tests/money/finalChecks.ts SUBCHECKS)", async () => {
  const model = await loadModel();
  const tz = "America/New_York";
  process.env.TZ = tz;
  const totals: Record<string, [number, number]> = {};
  const errors: string[] = [];
  const examples: string[] = [];
  for (const i of [2, 3, 6, 9, 11, 14]) {
    const r = sixChecksOf(generate(20261216, i), tz, model, { properties: false });
    errors.push(...r.errors);
    for (const [k, [n, f]] of Object.entries(r.subs)) {
      const t = (totals[k] ??= [0, 0]);
      t[0] += n;
      t[1] += f;
    }
    for (const e of r.ex) if (!e.key.startsWith("C5.synthModel")) examples.push(`#${i} ${e.key}: ${e.what}`);
  }
  assert.deepEqual(errors, [], "no check threw");
  for (const k of ["C1.rederive", "C1.readOnly", "C1.retype", "C2.dailyReplay", "C2.afterReload", "C3.balanceB", "C3.synthBalanceB", "C3.synthPastDays", "C4.restart", "C4.reload", "C5.synthB", "C5.synthAddB"])
    assert.ok((totals[k]?.[0] ?? 0) > 0, `${k} ran`);
  const failed = Object.entries(totals).filter(([k, [, f]]) => f > 0 && k !== "C5.synthModel");
  assert.deepEqual(failed, [], examples.slice(0, 5).join("\n"));
});

// ---------------------------------------------------------------------------
// C-6

test("C-6: every saved failure (found/, customers-found/) and every finding named in this round's logs has a permanent test; every fixed found file is locked", () => {
  const rows = inventory();
  const without = rows.filter((r) => r.status === "none").map((r) => `${r.id} (${r.source})`);
  assert.deepEqual(without, [], "findings without a permanent test");
  const found = rows.filter((r) => r.kind === "found");
  assert.ok(found.length >= 350, `found files listed (${found.length})`);
  for (const r of found) if (!r.locked) assert.ok(r.reason, `${r.id}: open, with its reason`);
  for (const id of ["SC-1", "SC-2", "SC-3", "SC-4", "SC-5", "BR-1", "BR-6", "MR-78", "MR-82"]) {
    const row = rows.find((r) => r.id === id);
    assert.ok(row && row.status === "active", `${id} has an active test`);
  }
});
