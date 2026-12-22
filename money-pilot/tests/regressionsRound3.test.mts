// Regression tests for round 3, Part A (2026-12-21): the user's decisions
// on P-1, P-2, P-11, P-12, P-13 and P-14 (docs/money-rules/decisions-needed.md,
// round3-design.md, fixlog-round3A.md). Each figure is worked by hand in
// whole minor units from docs/money-rules/README.md. Every test checks the
// app and both reference calculators, in the four zones of the big runs.
// Each test that pins a change failed on the code before Part A.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsRound3.test.mts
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
  note: "regressionsRound3",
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

// ------------------------------------------------------------------- P-1
// README §8.5 P-1 (approved 2026-12-21): an entry typed on another day has
// no time; within its day a purchase counts at the start, a refund to the
// card, a set and then a payment at the end. Against a set made that day,
// D7 decides by when each was made.

test("P-1: a 30.00 card refund typed the next morning for the day of a 150.00 card payment made at 10:00 counts at the end of that day, after the payment: the payment's extra above the 100.00 owed stays 50.00, answered 'older debt'; C = −30.00", () =>
  inZones(() => {
    const s = scenario({
      start: mo("2026-12-01", 540),
      openingBalance: 100000,
      events: [
        // Dec 3: a 100.00 purchase on the card.
        ev("2026-12-03", 600, { type: "cardSpend", amount: 10000, name: "Shoes", category: "Shopping", method: "manual" }),
        // Dec 5 10:00: a 150.00 card payment made that day, 50.00 above the
        // 100.00 owed; answered "older debt" (D21 point 3).
        ev("2026-12-05", 600, { type: "cardPayment", amount: 15000 }),
        ev("2026-12-05", 601, { type: "cardExcessIs", answer: "olderBalance" }),
        // Dec 6 09:00: a 30.00 refund to the card typed for Dec 5. Its real
        // minute (08:00, before the payment) is not something the app is told.
        ev("2026-12-05", 480, { type: "refund", amount: 3000, to: "card", name: "Shoes back", method: "manual" }, mo("2026-12-06", 540)),
      ],
    });
    // Payment: owed 100.00, extra 50.00 (older debt paid, not spending), C −= 100.00 → 0.
    // Then the refund: C = −30.00, a credit. (Placed before the payment, owed
    // would be 70.00, the extra 80.00 and C 0.)
    allThree(s, mo("2026-12-06", 600), { C: -3000 }, "P-1 refund after a payment");
  }));

test("P-1 with the card's D7 ruling (pin, SC-5): a 30.00 refund typed the next morning for the day of a card 'set' made at 12:00 is cautiously in the set: C stays 70.00", () =>
  inZones(() => {
    const s = scenario({
      start: mo("2026-12-01", 540),
      openingBalance: 100000,
      events: [
        ev("2026-12-03", 600, { type: "cardSpend", amount: 10000, name: "Shoes", category: "Shopping", method: "manual" }),
        ev("2026-12-05", 720, { type: "cardSet", owed: 7000 }),
        ev("2026-12-05", 480, { type: "refund", amount: 3000, to: "card", name: "Shoes back", method: "manual" }, mo("2026-12-06", 540)),
      ],
    });
    allThree(s, mo("2026-12-06", 600), { C: 7000 }, "P-1 refund in a same-day set");
  }));

test("P-1: a card purchase typed the next morning for the day of a card payment counts before it, a refund typed then after it (MR-15 and P-1): C = 50.00 + 20.00 − 70.00 − 10.00 = −10.00, a credit", () =>
  inZones(() => {
    const s = scenario({
      start: mo("2026-12-01", 540),
      openingBalance: 100000,
      events: [
        ev("2026-12-04", 600, { type: "cardSpend", amount: 5000, name: "Groceries", category: "Food", method: "manual" }),
        // Dec 5 10:00: a 70.00 card payment, made that day.
        ev("2026-12-05", 600, { type: "cardPayment", amount: 7000 }),
        // Dec 6: a 20.00 purchase and a 10.00 refund typed for Dec 5.
        ev("2026-12-05", 900, { type: "cardSpend", amount: 2000, name: "Lunch", category: "Food", method: "manual" }, mo("2026-12-06", 540)),
        ev("2026-12-05", 300, { type: "refund", amount: 1000, to: "card", name: "Lunch refund", method: "manual" }, mo("2026-12-06", 541)),
      ],
    });
    allThree(s, mo("2026-12-06", 600), { C: -1000 }, "P-1 purchase before, refund after a payment");
  }));

// ------------------------------------------------------------------ P-12
// README §8.5 P-12 (approved with a change, 2026-12-21): the unpaid rest of a
// bill paid by hand, due on a version-1 balance's day in a legacy month and
// part-paid before it, stays an outstanding obligation, reserved at once; the
// bank drops only when it is paid.
import { readFileSync } from "node:fs";
const R6 = JSON.parse(readFileSync(new URL("./money/found/oracles/ORA_R6_legacyPartTickV1Day-762764649-749.json", import.meta.url), "utf8"));

test("P-12: Streaming 89.643 due Dec 31 (legacy), 37.291 ticked before the version-1 balance 146.867: B 146.867, the rest 52.352 owed (Due) and reserved (R), savings 94.515 (seed 762764649 #749, BHD)", () =>
  inZones(() => {
    // r = 89.643 − 37.291 = 52.352. Jan 1: Due = r + January's 89.643 = 141.995;
    // S = 146.867 − 89.643 + 37.291 = 94.515 (the released app's total);
    // R = r; L = R − Due = −89.643. Check M: 146.867 = −89.643 + 141.995 + 94.515.
    // A (P-5, the user's decision of 2026-12-21; was D23's 13 Streamings, −1,165.359):
    // no repeating pay, Π = Jan 1 .. Feb 1 holds the rest and the Jan 31 Streaming:
    // A = 146.867 − S 94.515 − 141.995 = −89.643.
    allThree(R6.scenario, R6.moment, { B: 146867, Due: 141995, S: 94515, R: 52352, L: -89643, A: -89643 }, "P-12 owed");
  }));

test("P-12: the rest 52.352 paid on Jan 2: B drops to 94.515, nothing more is owed for December, savings stay 94.515 and L is unchanged", () =>
  inZones(() => {
    const s: Scenario = structuredClone(R6.scenario);
    s.events.push(ev("2029-01-02", 600, { type: "payRest", templateId: "bill3", occurrence: "2028-12-31", amount: 52352, method: "manual" }));
    allThree(s, mo("2029-01-02", 700), { B: 94515, Due: 89643, S: 94515, R: 52352, L: -89643 }, "P-12 paid");
  }));

// ------------------------------------------------------------------ P-13
// README §8.5 P-13 (approved with a change, 2026-12-21): dismissing a question
// is not an answer, and a skip never erases a confirmed answer. Only "Skip it"
// at "Skip it anyway?" reverses a stored Yes (it becomes No).
const P13 = JSON.parse(readFileSync(new URL("./money/found/P11_B_d19-billYesSkipThenTick.json", import.meta.url), "utf8"));

test("P-13: Water 13.059 answered Yes at Setup 1,946.214, skipped by an older phone (no reversal), then ticked: the Yes stands and the tick is the same money, B 1,946.214 (seed 762764649 #10750, KWD)", () =>
  inZones(() => allThree(P13.scenario, P13.moment, { B: 1946214 }, "P-13 Yes stands")));

test("P-13: the same, skipped through 'Skip it anyway?' → Skip it (the explicit reversal), then ticked: the answer is No, so the tick is new money out, B 1,946.214 − 13.059 = 1,933.155", () =>
  inZones(() => {
    const s: Scenario = structuredClone(P13.scenario);
    for (const e of s.events) if (e.body.type === "skip") (e.body as { reversal?: true }).reversal = true;
    allThree(s, P13.moment, { B: 1933155 }, "P-13 reversed");
  }));

test("P-13: the explicit reversal stores No with when it changed and deletes no answer (balanceMoment.reversedSameDayAnswers)", async () => {
  const bm: any = await import("../src/services/balanceMoment.ts");
  const id = "tick-bill3-2026-08-09";
  const balance = { id: "b1", isAdjustment: true, sameDayIn: { [id]: true, "tick-pay1-2026-08-09": false } };
  const [changed] = bm.reversedSameDayAnswers([balance, { id: "x", amount: 5 }], id, 123);
  assert.deepEqual(changed.sameDayIn, { [id]: false, "tick-pay1-2026-08-09": false });
  assert.deepEqual(changed.sameDayChanged, { [id]: 123 });
  assert.equal(bm.standingYesOf([changed], id), null);
  assert.equal(bm.standingYesOf([balance], id), balance);
  // An answer the migration recorded for the released app is not the person's: it neither stands nor is reversed.
  const v1 = { ...balance, sameDayBy: { [id]: "v1" } };
  assert.equal(bm.standingYesOf([v1], id), null);
  assert.deepEqual(bm.reversedSameDayAnswers([v1], id, 1), []);
});

// ------------------------------------------------------------------- P-2
// README §8.5 P-2 (approved with a change, 2026-12-21): a tick keeps the day it
// was scheduled for, the day the money really moved (optional, "Paid on" /
// "Received on") and when it was confirmed apart. The actual day decides when
// it is given. Otherwise a tick a later balance holds counts on its due day,
// and any other on the day it was confirmed. The calculators use only what the
// app is told, never the scenario's hidden real moment.
const pay30 = (events: Event[]): Scenario =>
  scenario({
    start: mo("2027-09-01", 540),
    openingBalance: 200000,
    pay: [{ id: "pay1", name: "Paycheck", amount: 100000, rhythm: { kind: "monthly", day: 30 }, directDeposit: false, from: "2027-09-01" }],
    events,
  });
// The paycheck of Sep 30 really arrived on Sep 30; the tick is made Oct 6 with the circle.
const lateTick = (extra: Partial<{ actualDay: string }> = {}): Event =>
  ev("2027-09-30", 600, { type: "tickPay", templateId: "pay1", occurrence: "2027-09-30", amount: 100000, method: "manual", ...extra }, mo("2027-10-06", 600));

test("P-2: a paycheck of Sep 30 ticked with the circle on Oct 6, no balance: it counts on Oct 6, when it was confirmed (Received in October 1,000.00)", () =>
  inZones(() => allThree(pay30([lateTick()]), mo("2027-10-06", 700), { Rcv: 100000, B: 300000 }, "P-2 confirmed")));

test("P-2: the same tick with 'Received on Sep 30' counts on Sep 30 (nothing received in October)", () =>
  inZones(() => allThree(pay30([lateTick({ actualDay: "2027-09-30" })]), mo("2027-10-06", 700), { Rcv: 0, B: 300000 }, "P-2 actual day")));

test("P-2: a balance of 3,000.00 on Oct 2 holds the Sep 30 pay ticked Oct 3 (pay read cautiously inside): it counts on its due day, Sep 30", () =>
  inZones(() =>
    allThree(
      pay30([ev("2027-10-02", 600, { type: "updateBalance", typed: 300000 }), ev("2027-10-03", 600, { type: "tickPay", templateId: "pay1", occurrence: "2027-09-30", amount: 100000, method: "manual" })]),
      mo("2027-10-03", 700),
      { Rcv: 0, B: 300000 },
      "P-2 inside"
    )
  ));

test("P-2: answered 'not in that balance', the same tick counts on Oct 3, when it was confirmed, and raises B by 1,000.00", () =>
  inZones(() =>
    allThree(
      pay30([
        ev("2027-10-02", 600, { type: "updateBalance", typed: 200000 }),
        ev("2027-10-03", 600, { type: "tickPay", templateId: "pay1", occurrence: "2027-09-30", amount: 100000, method: "manual" }),
        ev("2027-10-03", 601, { type: "wasInBalance", eventIndex: 1, answer: false }),
      ]),
      mo("2027-10-03", 700),
      { Rcv: 100000, B: 300000 },
      "P-2 not inside"
    )
  ));

// ------------------------------------------------------- P-11 and P-14 (pins)
// Approved as proposed, 2026-12-21: both are the app's current readings.

test("P-11 (pin): a side job of 327.84 due Jul 5, ticked by the partner that morning, held by the balance typed that evening, and the tick deleted Jul 18: it is in question (not received, not expected) and B stays the typed balance", () =>
  inZones(() => {
    const s = scenario({
      start: mo("2027-07-01", 540),
      openingBalance: 100000,
      pay: [{ id: "pay2", name: "Side job", amount: 32784, rhythm: { kind: "monthly", day: 5 }, directDeposit: false, from: "2027-07-01" }],
      events: [
        ev("2027-07-05", 540, { type: "tickPay", templateId: "pay2", occurrence: "2027-07-05", amount: 32784, method: "partner" }),
        ev("2027-07-05", 1200, { type: "updateBalance", typed: 132784 }),
        ev("2027-07-18", 600, { type: "delete", eventIndex: 0 }),
      ],
    });
    allThree(s, mo("2027-07-18", 700), { B: 132784, Rcv: 0, Exp: 0 }, "P-11");
  }));

test("P-14 (pin): KWD purchases 301.313 + 96.879 = 398.192, a payment of 389.617 (not extra), then the 96.879 purchase deleted: C = 301.313 − 389.617 = −88.304 exactly, a card credit, and no question", () =>
  inZones(() => {
    const s = scenario({
      currency: { code: "KWD", digits: 3 },
      start: mo("2026-12-01", 540),
      openingBalance: 2000000,
      events: [
        ev("2026-12-03", 600, { type: "cardSpend", amount: 301313, name: "Rent deposit", category: "Housing", method: "manual" }),
        ev("2026-12-04", 600, { type: "cardSpend", amount: 96879, name: "Shoes", category: "Shopping", method: "manual" }),
        ev("2026-12-05", 600, { type: "cardPayment", amount: 389617 }),
        ev("2026-12-06", 600, { type: "delete", eventIndex: 1 }),
      ],
    });
    // 389617 − (398192 − 96879) = 88304 minor units.
    allThree(s, mo("2026-12-06", 700), { C: -88304 }, "P-14 KWD");
  }));

test("P-14 (pin): the same in USD, 301.31 + 96.88 = 398.19, paid 389.62, the 96.88 purchase deleted: C = −88.31", () =>
  inZones(() => {
    const s = scenario({
      start: mo("2026-12-01", 540),
      openingBalance: 200000,
      events: [
        ev("2026-12-03", 600, { type: "cardSpend", amount: 30131, name: "Rent deposit", category: "Housing", method: "manual" }),
        ev("2026-12-04", 600, { type: "cardSpend", amount: 9688, name: "Shoes", category: "Shopping", method: "manual" }),
        ev("2026-12-05", 600, { type: "cardPayment", amount: 38962 }),
        ev("2026-12-06", 600, { type: "delete", eventIndex: 1 }),
      ],
    });
    allThree(s, mo("2026-12-06", 700), { C: -8831 }, "P-14 USD");
  }));

test("P-2 with triage-2 R2: the Sep 30 pay typed in Quick add on Oct 3 (dated Oct 3, no actual day given) after the Oct 2 balance that holds it counts on its due day, Sep 30: it was in that balance, so its money moved before it; the bank stays the typed 3,000.00", () =>
  inZones(() =>
    allThree(
      pay30([
        ev("2027-10-02", 600, { type: "updateBalance", typed: 300000 }),
        ev("2027-10-03", 600, { type: "tickPay", templateId: "pay1", occurrence: "2027-09-30", amount: 100000, method: "quickAdd" }),
      ]),
      mo("2027-10-03", 700),
      { Rcv: 0, B: 300000 },
      "P-2 typed"
    )
  ));
