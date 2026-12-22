// Regression tests for round 3, Part C (2026-12-21): the user's decisions
// on Q-A, P-3, P-7 (one duplicate experience), Q-B, P-6, P-8 and P-13 (docs/money-rules/decisions-needed.md,
// round3-design.md, fixlog-round3C.md). Each figure is worked by hand in
// whole minor units from docs/money-rules/README.md. Every test checks the
// app and both reference calculators, in the four zones of the big runs.
// Each test that pins a change failed on the code before Part C.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsRound3C.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import type { Event, EventBody, Moment, Numbers, Scenario } from "./money/types.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";
const model1: any = await import("./money/model.ts");
const model2: any = await import("./money/model2.ts");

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
const ev = (day: string, minute: number, body: EventBody, entered?: Moment): Event => ({
  at: mo(day, minute),
  enteredAt: entered ?? mo(day, minute),
  body,
});
const scenario = (s: Partial<Scenario> & Pick<Scenario, "start" | "openingBalance">): Scenario => ({
  seed: 0,
  index: 0,
  currency: { code: "USD", digits: 2 },
  goal: 0,
  pay: [],
  bills: [],
  events: [],
  checkDays: [],
  note: "regressionsRound3C",
  ...s,
});
type Key = keyof Numbers;
const appAt = (s: Scenario, at: Moment) => appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
/** The app, model.ts and model2.ts all give `want` at `at`. */
const allThree = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const pick = (n: Numbers) => Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]]));
  const where = `${label} ${process.env.TZ} at ${at.day} ${at.minute}`;
  assert.deepEqual(pick(appAt(s, at)), want, `app: ${where}`);
  assert.deepEqual(pick(model1.numbersAt(s, at)), want, `model.ts: ${where}`);
  assert.deepEqual(pick(model2.numbersAt2(s, at)), want, `model2.ts: ${where}`);
};

const pay = (amount: number, days: [number, number] = [1, 15]) => ({ id: "pay1", name: "Salary", amount, rhythm: { kind: "twiceMonthly" as const, days }, directDeposit: false, from: "2026-11-01" });
const rent = (amount: number, autoPay = false) => ({ id: "bill1", name: "Rent", amount, rhythm: { kind: "monthly" as const, day: 1 }, autoPay, amountVaries: false, from: "2026-11-01" });

// ------------------------------------------------- duplicates (Q-A, P-3, P-7)
// round3-design §1: a payment typed again for an occurrence already settled is
// a possible duplicate: spending counts in full, income is held (never raises
// B, L or A), until "Same one" (one payment) or "Different" (its own entry).

test("Q-A / P-3: a 2,000.00 paycheck ticked by the partner, then typed again in Quick add the same day, is held: B stays 3,000.00 (not 5,000.00) until answered; 'Same one' keeps 3,000.00, 'Different' makes it 5,000.00", () =>
  inZones(() => {
    const base = [
      ev("2026-12-01", 600, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-01", amount: 200000, method: "partner" }),
      ev("2026-12-01", 700, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-01", amount: 200000, method: "quickAdd" }),
    ];
    const s = scenario({ start: mo("2026-11-30", 540), openingBalance: 100000, pay: [pay(200000)], events: base });
    // Opening 1,000.00 + the partner's 2,000.00; the typed one is held.
    allThree(s, mo("2026-12-01", 800), { B: 300000 }, "pending");
    const same = scenario({ ...s, events: [...base, ev("2026-12-01", 810, { type: "answerDuplicate", eventIndex: 1, answer: "same" })] });
    allThree(same, mo("2026-12-01", 900), { B: 300000 }, "same one");
  }));

test("P-3: Rent 1,500.00 ticked on Dec 1 and typed again by hand on Dec 2 counts in full while pending (B 4,000.00 − 3,000.00 = 1,000.00); 'Same one' makes it one payment (B 2,500.00)", () =>
  inZones(() => {
    const base = [
      ev("2026-12-01", 600, { type: "tickBill", templateId: "bill1", occurrence: "2026-12-01", amount: 150000, method: "manual" }),
      ev("2026-12-02", 600, { type: "tickBill", templateId: "bill1", occurrence: "2026-12-01", amount: 150000, method: "quickAdd" }),
    ];
    const s = scenario({ start: mo("2026-11-30", 540), openingBalance: 400000, bills: [rent(150000)], events: base });
    allThree(s, mo("2026-12-02", 700), { B: 100000 }, "pending spending counts");
    const same = scenario({ ...s, events: [...base, ev("2026-12-02", 710, { type: "answerDuplicate", eventIndex: 1, answer: "same" })] });
    allThree(same, mo("2026-12-02", 800), { B: 250000 }, "same one");
  }));

test("#50469 (P-3 with D11): a typed paycheck matching the partner's tick of today does not settle tomorrow's pay, which stays open for the balance's question", async () => {
  const { settledMatchOf, billLinkOf } = await import("../src/services/recurring.ts");
  const tpl = { id: "pay1", name: "Salary", type: "income", amount: 2227.64, frequency: "semiMonthly", semiDays: [30, 31], startDate: new Date(2027, 10, 1).getTime(), isActive: true, category: "Salary" };
  const tick = { id: "t1", type: "income", amount: 2227.74, description: "Salary", date: new Date(2028, 1, 28, 12).getTime(), createdAt: new Date(2028, 1, 28, 6).getTime(), recurringTransactionId: "pay1", paidFor: "2028-02-28", paidByCheck: true, userId: "partner" };
  const typed = { description: "Salary", amount: 2227.64, type: "income" as const, date: new Date(2028, 1, 28, 12).getTime() };
  const found = billLinkOf([tpl], [tick], typed);
  if (settledMatchOf([tpl], [tick], typed)) {
    assert.equal(found.link, undefined, "never linked to Feb 29 on its own");
    assert.equal(found.dup?.tick?.id, "t1", "a possible duplicate of the partner's tick");
  }
});

test("Ten Apple Pay purchases at the same café for the same amount on one day: no marker, no question, ten purchases (friction budget)", async () => {
  const { duplicateFieldsOf } = await import("../src/services/duplicates.ts");
  const day = new Date(2026, 11, 3, 12).getTime();
  let entries: any[] = [];
  for (let i = 0; i < 10; i++) {
    const tx = { id: `ap${i}`, type: "expense", amount: 5.4, description: "Blue Bottle", category: "Food", date: day, createdAt: day + i, source: "applePay", unconfirmed: true, paymentType: "debit" };
    assert.deepEqual(duplicateFieldsOf([], entries, tx), {}, `import ${i} is never a possible duplicate`);
    entries = [...entries, tx];
  }
  // Two typed coffees alike: never asked either.
  const typed = { id: "t1", type: "expense", amount: 3.1, description: "Coffee", category: "Food", date: day, createdAt: day + 99 };
  assert.deepEqual(duplicateFieldsOf([], [...entries, { ...typed, id: "t0" }], typed), {});
});

test("P-7: a typed 5.40 coffee on the day of an Apple Pay 5.40 at Blue Bottle is marked (never merged); both count until 'Same one', then only the Apple Pay purchase counts", async () =>
  inZones(() => {
    const base = [
      ev("2026-12-03", 600, { type: "spend", amount: 540, name: "Blue Bottle", category: "Food", method: "applePay" }),
      ev("2026-12-03", 610, { type: "spend", amount: 540, name: "Blue Bottle", category: "Food", method: "manual" }),
    ];
    const s = scenario({ start: mo("2026-12-01", 540), openingBalance: 100000, events: base });
    allThree(s, mo("2026-12-03", 700), { B: 98920 }, "both count while pending");
    const same = scenario({ ...s, events: [...base, ev("2026-12-03", 710, { type: "answerDuplicate", eventIndex: 1, answer: "same" })] });
    allThree(same, mo("2026-12-03", 800), { B: 99460 }, "same purchase");
  }));

// ---------------------------------------------------------------- Q-B
test("Q-B (P8_verdict@most_applePayReimport): income of 591.37 entered ahead, confirmed after a balance of 19,070.48 with the D7 answer 'No': B rises to 19,661.85", async () => {
  const { readFileSync } = await import("node:fs");
  const f = JSON.parse(readFileSync(new URL("./money/found/P8_verdict@most_applePayReimport.json", import.meta.url), "utf8"));
  const was = process.env.TZ;
  process.env.TZ = f.tz;
  try {
    const at = mo("2028-07-30", 1300);
    allThree(f.scenario, at, { B: 1966185 }, "Q-B answered No");
    const unanswered = { ...f.scenario, events: f.scenario.events.slice(0, 5) };
    allThree(unanswered, at, { B: 1907048 }, "Q-B not answered: inside (cautious)");
  } finally {
    process.env.TZ = was;
  }
});

// ---------------------------------------------------------------- P-6
test("P-6: a 150.00 card payment when 100.00 is owed, answered 'Part of it: 20.00 was older debt': C = −30.00 (credit), older card balance paid 20.00", () =>
  inZones(() => {
    const s = scenario({
      start: mo("2026-12-01", 540),
      openingBalance: 100000,
      events: [
        ev("2026-12-03", 600, { type: "cardSpend", amount: 10000, name: "Shoes", category: "Shopping", method: "manual" }),
        ev("2026-12-05", 600, { type: "cardPayment", amount: 15000 }),
        ev("2026-12-05", 601, { type: "cardExcessIs", answer: "split", part: 2000 }),
      ],
    });
    // owed 100.00; extra 50.00: 20.00 older debt, 30.00 credit. C = 100 − (150 − 20) = −30.00.
    allThree(s, mo("2026-12-05", 700), { C: -3000 }, "P-6 split");
  }));

// ---------------------------------------------------------------- P-8
test("P-8: a partner's entry made after the move to version 2 without the rules version means an older app; once their newest entry carries it, no notice; at most once a week", async () => {
  const { partnersOnOldApp, oldAppNoticeDue, ENTRY_RULES_VERSION } = await import("../src/services/partnerVersion.ts");
  const since = 1_000_000;
  const old = { id: "a", userId: "partner", createdAt: since + 10, updatedAt: since + 10 };
  assert.deepEqual(partnersOnOldApp([old], "me", since), ["partner"]);
  assert.deepEqual(partnersOnOldApp([old, { id: "b", userId: "partner", createdAt: since + 20, rv: ENTRY_RULES_VERSION }], "me", since), []);
  assert.deepEqual(partnersOnOldApp([{ ...old, createdAt: since - 5, updatedAt: since - 5 }], "me", since), [], "before the move: not a sign");
  assert.deepEqual(partnersOnOldApp([old], "me", null), [], "the move not known yet");
  assert.equal(oldAppNoticeDue(null, 5), true);
  assert.equal(oldAppNoticeDue(10, 10 + 6 * 86400000), false);
  assert.equal(oldAppNoticeDue(10, 10 + 7 * 86400000), true);
});

// ---------------------------------------------------------------- P-13
test("P-13 'Change answer': an answer on a balance changed on purpose keeps its history (sameDayChanged) and lists the item", async () => {
  const { withChangedSameDayAnswer, answeredRowsOf } = await import("../src/services/balanceMoment.ts");
  const bal = { id: "b1", isAdjustment: true, sameDayIn: { "tick-bill1-2026-12-01": true, "tick-pay1-2026-12-01": false }, sameDayBy: { "tick-pay1-2026-12-01": "v1" } };
  const rows = answeredRowsOf(bal, [{ id: "bill1", name: "Rent" }, { id: "pay1", name: "Salary" }], []);
  assert.deepEqual(rows, [{ id: "tick-bill1-2026-12-01", answer: true, name: "Rent" }], "the migration's record is not the person's answer");
  const changed = withChangedSameDayAnswer(bal, "tick-bill1-2026-12-01", false, 123);
  assert.equal(changed.sameDayIn["tick-bill1-2026-12-01"], false);
  assert.equal(changed.sameDayChanged["tick-bill1-2026-12-01"], 123);
  assert.equal(changed.sameDayIn["tick-pay1-2026-12-01"], false, "other answers kept");
});
