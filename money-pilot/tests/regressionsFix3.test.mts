// Regression tests for stage fix-3 (2026-12-21, after the final validation
// of freeze 008f20c6…): the problems the final audit flagged as likely real
// (docs/money-rules/fixlog-fix3.md). Each is written out with its figures
// worked by hand in whole minor units from docs/money-rules/README.md and
// runs in the four zones of the big runs. Each was seen failing on the
// frozen code of the final validation and passes with its fix.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsFix3.test.mts
// REGRESSION_STRICT=1: a test whose fix has not landed fails instead of
// being a todo.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import type { Event, EventBody, Moment, Numbers, Scenario } from "./money/types.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";
// Loaded so this file also runs on code from before the fix (a missing module is {}).
const anchor: any = await import("../src/utils/savingsSetAnchor.ts").catch(() => ({}));
import * as savings from "../src/services/savings.ts";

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
const scenario = (s: Partial<Scenario> & Pick<Scenario, "start" | "openingBalance">): Scenario => ({
  seed: 0,
  index: 0,
  currency: { code: "USD", digits: 2 },
  goal: 0,
  pay: [],
  bills: [],
  events: [],
  checkDays: [],
  note: "regressionsFix3",
  ...s,
});
type Key = keyof Numbers;
const numbersAt = (s: Scenario, at: Moment) => appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
const expectNumbers = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const n = numbersAt(s, at);
  const got = Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]]));
  assert.deepEqual(got, want, `${label} ${process.env.TZ} at ${at.day} ${at.minute}`);
};

// A fix that has not landed is a todo unless REGRESSION_STRICT=1.
const STRICT = process.env.REGRESSION_STRICT === "1";
const has = (name: string) => name in anchor;
const pending = (landed: boolean, why: string) => (landed || STRICT ? undefined : why);

// ------------------------------------------------------------------ MR-34
// README D18: "Set savings to an amount" sets the savings TOTAL. D22: an
// earlier entry deleted later never changes a figure the person confirmed.
// The app saved the set as a fixed difference, so deleting a move made
// before it left the difference standing (final validation P10, Run A 73
// and Run B 59 budgets, up to 2,361,632 minor units more to spend).

test(
  "MR-34 (fix-3): move €165.42 in, set savings to €0, delete the move: nothing to spend appears (seed 20261216 #11808)",
  { todo: pending(has("anchoredSavingsSets"), "MR-34 anchor not built") },
  () =>
    inZones(() => {
      const s = scenario({
        currency: { code: "EUR", digits: 2 },
        start: mo("2026-12-22", 818),
        openingBalance: 219230,
        events: [
          ev("2026-12-29", 573, { type: "moveToSavings", amount: 16542 }),
          ev("2026-12-29", 852, { type: "setSavings", amount: 0 }),
          ev("2026-12-30", 562, { type: "delete", eventIndex: 0 }),
        ],
      });
      // The move never happened and savings were set to what they were (0):
      // B and L are the opening 2,192.30, S and R are 0.
      expectNumbers(s, mo("2026-12-31", 1080), { B: 219230, S: 0, R: 0, L: 219230, A: 219230 });
    })
);

test(
  "MR-34 (fix-3): move $225.35 in, set savings to $628.28, delete the move: savings stay $628.28 and spending pays for it (seed 762764649 #31286)",
  { todo: pending(has("anchoredSavingsSets"), "MR-34 anchor not built") },
  () =>
    inZones(() => {
      const s = scenario({
        start: mo("2026-12-09", 763),
        openingBalance: -124491,
        events: [
          ev("2026-12-14", 859, { type: "moveToSavings", amount: 22535 }),
          ev("2026-12-14", 860, { type: "setSavings", amount: 62828 }),
          ev("2026-12-14", 865, { type: "delete", eventIndex: 0 }),
        ],
      });
      // S = 628.28 (the total typed); it comes out of R (D18): R = −628.28;
      // L = −1,244.91 − 628.28 = −1,873.19; B is the bank, −1,244.91.
      expectNumbers(s, mo("2026-12-20", 1080), { B: -124491, S: 62828, R: -62828, L: -187319, Short: 187319 });
    })
);

test(
  "MR-34 (fix-3): a move made before the set and changed afterwards leaves the total set (D18 with D22)",
  { todo: pending(has("anchoredSavingsSets"), "MR-34 anchor not built") },
  () => {
    const day = (d: number, h = 12) => new Date(2026, 11, d, h).getTime();
    const move = { id: "m", type: "expense", amount: 100, toSavings: true, category: "Savings", date: day(2), createdAt: day(2) };
    // The set as useSavingsJar saves it: total 100 → 300, a move in of 200.
    const set = (savings as any).savingsSetEntry(100, 300, new Date(day(5)), "u", { transactions: [move], carryStart: null });
    assert.equal(set.amount, 200);
    assert.equal(set.savingsJarBefore, 100);
    const listed = [move, { ...set, id: "s" }];
    const net = (list: any[]) => list.reduce((sum, tx) => sum + (tx.toSavings ? tx.amount : tx.fromSavings ? -tx.amount : 0), 0);
    // Read as saved: nothing changes, the same list.
    assert.equal(anchor.anchoredSavingsSets(listed), listed);
    // The move changed to 150: the set moves in 150, the total stays 300.
    const edited = anchor.anchoredSavingsSets([{ ...move, amount: 150 }, listed[1]]);
    assert.equal(net(edited), 300);
    // Deleted: the set moves in 300.
    const deleted = anchor.anchoredSavingsSets([listed[1]]);
    assert.deepEqual([deleted[0].type, deleted[0].amount, deleted[0].toSavings], ["expense", 300, true]);
    // Changed to 500: the set takes 200 out.
    const more = anchor.anchoredSavingsSets([{ ...move, amount: 500 }, listed[1]]);
    assert.deepEqual([more[1].type, more[1].amount, more[1].fromSavings, more[1].toSavings], ["income", 200, true, undefined]);
    assert.equal(net(more), 300);
    // Idempotent, and an entry read and saved back reads the same.
    assert.deepEqual(anchor.anchoredSavingsSets(more), more);
    // A second set after the first is not moved by a change before the first.
    const set2 = { id: "s2", type: "income", amount: 50, fromSavings: true, savingsSet: true, savingsJarBefore: 300, date: day(9), createdAt: day(9) };
    const both = anchor.anchoredSavingsSets([listed[1], set2]);
    assert.equal(both[1], set2);
    assert.equal(net(both), 250);
    // A set saved by an older version (no savingsJarBefore) counts as saved.
    const old = { ...listed[1], savingsJarBefore: undefined };
    assert.equal(anchor.anchoredSavingsSets([old])[0], old);
  }
);

// ------------------------------------------------------------------ P-10
// README §8.5 P-10, approved 2026-12-21: a direct deposit ticked as received
// before its day, held by a balance typed after the tick, whose tick is then
// deleted, is in question (D19 point 4): not received, not still to come,
// nothing in B, until it is ticked, skipped or a later balance is given.
// Decision 1 (never assume a scheduled paycheck has arrived) and D22 (the
// typed balance stays). Before: B rose by the pay on its day, counting money
// the typed balance already held (Run A 13 and Run B 12 budgets).
const model1: any = await import("./money/model.ts");
const model2: any = await import("./money/model2.ts");
const p10 = (extra: Event[] = []) =>
  scenario({
    currency: { code: "JPY", digits: 0 },
    start: mo("2027-09-30", 807),
    openingBalance: 801610,
    pay: [{ id: "pay1", name: "Wages", amount: 436061, rhythm: { kind: "biweekly", start: "2027-10-02" }, directDeposit: true, from: "2027-09-30" }],
    events: [
      ev("2027-09-30", 1415, { type: "tickPay", templateId: "pay1", occurrence: "2027-10-02", amount: 436061, method: "manual" }),
      ev("2027-09-30", 1417, { type: "updateBalance", typed: 766901 }),
      ev("2027-10-02", 15, { type: "delete", eventIndex: 0 }),
      ...extra,
    ],
  });

test(
  "P-10 (fix-3): a direct deposit's early tick inside a balance, deleted on its day: in question, B stays the typed ¥766,901 (seed 20261216 #15742)",
  { todo: pending(has("anchoredSavingsSets") && "aheadTicksInside" in (await import("../src/services/balanceMoment.ts")), "P-10 not built") },
  () =>
    inZones(() => {
      const s = p10();
      // B = X = 766,901; Rcv 0; Exp = the Oct 16 and Oct 30 pays = 872,122;
      // L = R (766,901, the September balance) + Exp = 1,639,023.
      const want = { B: 766901, Rcv: 0, Exp: 872122, L: 1639023 };
      expectNumbers(s, mo("2027-10-02", 16), want, "app");
      for (const [name, m] of [["model.ts", model1.numbersAt], ["model2.ts", model2.numbersAt2]] as const) {
        const n = m(s, mo("2027-10-02", 16));
        assert.deepEqual({ B: n.B, Rcv: n.Rcv, Exp: n.Exp, L: n.L }, want, `${name} ${process.env.TZ}`);
      }
    })
);

test(
  "P-10 (fix-3): ticked again after the delete, it is received again: B = ¥766,901 + ¥436,061 (D22 point 3, the normal rule)",
  () =>
    inZones(() => {
      const s = p10([ev("2027-10-02", 600, { type: "tickPay", templateId: "pay1", occurrence: "2027-10-02", amount: 436061, method: "manual" })]);
      expectNumbers(s, mo("2027-10-02", 601), { B: 1202962, Rcv: 436061 });
    })
);

test(
  "P-10 (fix-3): KWD weekly side job: the early tick deleted on Jun 1 leaves B at the typed 2,654.882 (seed 20261216 #13023)",
  { todo: pending("aheadTicksInside" in (await import("../src/services/balanceMoment.ts")), "P-10 not built") },
  () =>
    inZones(() => {
      const s = scenario({
        currency: { code: "KWD", digits: 3 },
        start: mo("2028-04-16", 751),
        openingBalance: 2225396,
        pay: [{ id: "pay2", name: "Side job", amount: 72651, rhythm: { kind: "weekly", start: "2028-04-20" }, directDeposit: true, from: "2028-04-16" }],
        events: [
          ev("2028-05-30", 1249, { type: "tickPay", templateId: "pay2", occurrence: "2028-06-01", amount: 72651, method: "manual" }),
          ev("2028-05-31", 877, { type: "updateBalance", typed: 2654882 }),
          ev("2028-06-01", 54, { type: "delete", eventIndex: 0 }),
        ],
      });
      // B = X; nothing received in June; Exp = Jun 8, 15, 22 and 29 = 4 × 72.651.
      expectNumbers(s, mo("2028-06-01", 55), { B: 2654882, Rcv: 0, Exp: 290604 });
    })
);
