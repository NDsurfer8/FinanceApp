// Regression tests for card failures found by the fix-card stage (round 2,
// 2026-12-17) in the 300-scenario property run, after D21 was built into
// src/services/creditCard.ts. Each is the smallest budget that shows one
// root cause. Expected figures are worked out by hand from README.md
// (rules version 2, §3, D7, D19, D21, D22), in whole minor units; none is
// taken from the app or from a reference model.
//
// Each test is a todo until its fix lands, so `npm test` stays green. To see
// them fail (or pass, once fixed):
//   REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsCard.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import type { Event, EventBody, Moment, Numbers, Scenario } from "./money/types.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { cardEntry, cardOwed, excessesBeforeUpdate } from "../src/services/creditCard.ts";

const todo = (id: string) => ({ todo: process.env.REGRESSION_STRICT ? undefined : `${id}: not fixed yet` });
afterEach(() => setIncomeConfirmedFrom(null));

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
  note: "regressionsCard",
  ...s,
});
type Key = keyof Numbers;
const numbersAt = (s: Scenario, at: Moment) =>
  appNumbersAt(buildAppState({ ...s, checkDays: s.checkDays.length ? s.checkDays : [at] }, at), at, { most: false });
const pick = (n: Numbers, keys: Key[]) => Object.fromEntries(keys.map((k) => [k, n[k]]));
const expectNumbers = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const n = numbersAt(s, at);
  assert.deepEqual(pick(n, Object.keys(want) as Key[]), want, `${label} at ${at.day} ${at.minute}`);
};

// =========================================================================
// Root cause X: a card purchase or a refund to the card dated in an earlier
// month and entered after a balance given in a later month.
// Found: seed 20261216 #122, #137, #164, #232 (New York) of the 300-scenario
// run; L, A, R and B off by exactly the purchase (4291, 29439, 67329, 2571).
// The app pins what earlier months left at the balance (correction.ts
// carriedAt) and adds on top only entries with a bank effect
// (balanceMoment.notHeldSince): a card entry has none, so the earlier
// month's spending (or refund) never reaches R, while C does move.
// =========================================================================

// Activated by fix-residue (2026-12-17): fixed in balanceMoment (notHeldSince).
test("X: a card purchase for last month entered after this month's balance lowers last month's result, never the bank", () => {
  // Set up Tue Dec 1, 2026 07:00 with 1,000.00 (K0). No pay, no bills,
  // goal 0. Sat Jan 2, 2027 09:00: Update balance 1,000.00 (K1). Sun Jan 3
  // 10:00: a card purchase of 50.00 dated Dec 30 is entered. Read Jan 5 09:00.
  //   The purchase is on the card: no bank effect (§2.3), so it is inside
  //   no balance and changes no correction (D22 point 1).
  //   correction(K1) = 100000 - (100000 + 0) = 0; B = 100000.
  //   C = 5000 (D21 point 1, nothing paid).
  //   December result = corrections 100000 - spending 5000 = 95000; goal 0,
  //   so R(Jan) = 95000 (D3). L = R + January's result 0 = 95000.
  //   Check M: B 100000 = L 95000 + C 5000. A = B - max(C, 0) = 95000.
  const s = scenario({
    start: mo("2026-12-01", 420),
    openingBalance: 100000,
    events: [
      ev("2027-01-02", 540, { type: "updateBalance", typed: 100000 }),
      late(mo("2026-12-30", 720), mo("2027-01-03", 600), { type: "cardSpend", amount: 5000, name: "Shoes", category: "Shopping", method: "manual" }),
    ],
  });
  expectNumbers(s, mo("2027-01-02", 541), { B: 100000, C: 0, R: 100000, L: 100000, A: 100000 }, "before the late purchase");
  expectNumbers(s, mo("2027-01-05", 540), { B: 100000, C: 5000, R: 95000, L: 95000, A: 95000 }, "after the late purchase");
});

// Activated by fix-residue (2026-12-17): fixed in balanceMoment (notHeldSince).
test("X: a refund to the card for last month entered after this month's balance raises last month's result, never the bank", () => {
  // Set up Dec 1, 2026 07:00 with 1,000.00. Dec 5: a card purchase of
  // 80.00. Jan 2, 2027 09:00: Update balance 1,000.00. Jan 3 10:00: a
  // refund of 30.00 to the card dated Dec 30 is entered. Read Jan 5 09:00.
  //   B = 100000 (neither touches the bank); C = 8000 - 3000 = 5000 (D21).
  //   December result = 100000 - 8000 + 3000 = 95000 = R(Jan); L = 95000.
  //   Check M: 100000 = 95000 + 5000. A = 100000 - 5000 = 95000.
  const s = scenario({
    start: mo("2026-12-01", 420),
    openingBalance: 100000,
    events: [
      ev("2026-12-05", 720, { type: "cardSpend", amount: 8000, name: "Shoes", category: "Shopping", method: "manual" }),
      ev("2027-01-02", 540, { type: "updateBalance", typed: 100000 }),
      late(mo("2026-12-30", 720), mo("2027-01-03", 600), { type: "refund", amount: 3000, to: "card", name: "Shoes", method: "manual" }),
    ],
  });
  expectNumbers(s, mo("2027-01-05", 540), { B: 100000, C: 5000, R: 95000, L: 95000, A: 95000 });
});

// =========================================================================
// Root cause Y: a card payment entered ahead for the day a balance is
// later given on, before its money moved.
// Found: seed 20261216 #15 (New York and Auckland; L off by 286336) and
// #171 (New York; 4131). The app takes the payment as already inside the
// typed figure: the debt is gone from C while B keeps the money, so L and
// A are overstated by the whole payment.
// =========================================================================

// Activated by fix-residue (2026-12-17): fixed in balanceMoment (sameDayEntryReading).
test("Y: a card payment entered ahead for a balance's day is never inside the typed figure unless answered so", () => {
  // Set up Dec 1, 2026 07:00 with 1,000.00. Dec 2: a card purchase of
  // 200.00. Thu Dec 3 09:00: a card payment of 200.00 is entered for
  // Sat Dec 5 (Quick add, dated ahead). Dec 5 08:00: Update balance
  // 1,000.00, nothing answered about the payment. Read Dec 5 08:01 and
  // Dec 6 09:00.
  //   Whichever D19 reading applies to a card payment entered ahead (an
  //   item "still due" until answered, or an entry counted after the
  //   balance), the payment is not taken as already in the typed figure
  //   (D19 point 4: never count a transaction as done without an answer;
  //   D22 point 1: it is inside K only when answered Yes). The 200.00 is
  //   then either still owed on the card (C 20000, B 100000) or paid out
  //   after the balance (C 0, B 80000); either way
  //   L = 100000 - 20000 = 80000 and A = 80000.
  // (The figures of B, C and Due depend on that reading and are left to it.)
  const s = scenario({
    start: mo("2026-12-01", 420),
    openingBalance: 100000,
    events: [
      ev("2026-12-02", 720, { type: "cardSpend", amount: 20000, name: "Shoes", category: "Shopping", method: "manual" }),
      late(mo("2026-12-05", 720), mo("2026-12-03", 540), { type: "cardPayment", amount: 20000 }),
      ev("2026-12-05", 480, { type: "updateBalance", typed: 100000 }),
    ],
  });
  expectNumbers(s, mo("2026-12-05", 481), { L: 80000, A: 80000 }, "just after the balance");
  expectNumbers(s, mo("2026-12-06", 540), { L: 80000, A: 80000 }, "the next day");
});

// =========================================================================
// Root cause D-older: order within a day once a payment's extra was
// answered "older debt" (README §8.5 class D; under D21 order matters only
// then, or around a set).
// Found: 4 of the 11 entry-method failures of the 110,000-scenario run
// still fail after D21 (seed 20261216 #15280, #24514, #72939, #85595, New
// York; baseline generator), each with an "olderBalance" answer that the
// shrunk examples had dropped. A manual entry has no time of day, so the
// app orders it by when it was typed (after the payment); an Apple Pay
// import or a partner's entry keeps its earlier purchase time (before it).
// The two orders give different C, L and A. Which order is right is not
// in the README (PROPOSED P-1 covers only entries typed for another day);
// what the README does require (principle 7) is that the way an entry was
// made never changes the numbers. This test asserts only that.
// =========================================================================

const METHODS = ["manual", "quickAdd", "receipt", "applePay", "partner"] as const;

test("D-older: a purchase made before a payment answered 'older debt' and entered after it gives the same numbers whoever entered it", todo("D-older card order (needs the user's ruling)"), () => {
  // Set up Dec 1, 2026 07:00 with 1,000.00; card set 0 at 07:01. Thu Dec 3:
  // a card purchase of 100.00 at 09:00; a card payment of 500.00 at 15:00,
  // answered "No, I owed more" at 15:01; a card purchase of 30.00 made at
  // 08:00 and entered at 20:00. Read Dec 4 09:00. B = 100000 - 50000 = 50000
  // in every case. The two possible orders:
  //   purchase after the payment (when it reached the budget): extra 40000
  //     is older debt, C = 0 + 3000 = 3000, L = 47000, A = 47000;
  //   purchase at its 08:00 (its real time): extra 37000, C = 0,
  //     L = 50000, A = 50000.
  // Whichever is ruled, every entry method must give the same one.
  const s = (method: (typeof METHODS)[number]) =>
    scenario({
      start: mo("2026-12-01", 420),
      openingBalance: 100000,
      events: [
        ev("2026-12-01", 421, { type: "cardSet", owed: 0 }),
        ev("2026-12-03", 540, { type: "cardSpend", amount: 10000, name: "Shoes", category: "Shopping", method: "manual" }),
        ev("2026-12-03", 900, { type: "cardPayment", amount: 50000 }),
        ev("2026-12-03", 901, { type: "cardExcessIs", answer: "olderBalance" }),
        late(mo("2026-12-03", 480), mo("2026-12-03", 1200), { type: "cardSpend", amount: 3000, name: "Coffee", category: "Food", method }),
      ],
    });
  const read = mo("2026-12-04", 540);
  const keys: Key[] = ["B", "C", "L", "A"];
  const want = pick(numbersAt(s("manual"), read), keys);
  assert.equal(want.B, 50000, "B");
  for (const method of METHODS) assert.deepEqual(pick(numbersAt(s(method), read), keys), want, `entered by ${method}`);
});

// =========================================================================
// README §10.5 item 2 (D21 at the update): a card payment saved by the
// released app with a part above what was owed that was never answered is
// a credit from the update on, and is asked about once.
// =========================================================================

test("§10.5 item 2: only unanswered payments saved before the update are asked about, each with its extra", () => {
  const at = (day: number, hour = 12) => new Date(2026, 11, day, hour);
  const bought = { id: "b1", type: "expense", amount: 100, paymentType: "credit", date: at(3).getTime(), createdAt: at(3, 9).getTime(), description: "Shoes", category: "Shopping", userId: "u" };
  // Dec 5, before the update: 150 paid with 100 owed, never answered (the
  // released app read the 50 as an older balance).
  const a = { ...cardEntry("paid", 150, at(5, 15), "u"), id: "pA" };
  // Dec 6, before the update: 30 paid while in credit, answered "older".
  const c = { ...cardEntry("paid", 30, at(6, 15), "u"), id: "pC", cardExcess: "older" };
  // Dec 12, after the update: 80 paid, not answered (asked when it was saved).
  const b = { ...cardEntry("paid", 80, at(12, 15), "u"), id: "pB" };
  const list = [bought, a, c, b];
  const update = at(10, 8).getTime();
  // C: 100 - 150 = -50 (credit, D21); C answered older: extra 30, C stays
  //   min(-50, 0) = -50; B unanswered: -50 - 80 = -130.
  assert.equal(cardOwed(list, [], at(14)).owed, -130);
  const asked = excessesBeforeUpdate(list, [], at(14), update);
  assert.deepEqual(asked.map((item) => [item.entry.id, item.amount]), [["pA", 50]]);
  assert.deepEqual(excessesBeforeUpdate(list, [], at(14), null), [], "a budget made by version 2");
  assert.deepEqual(excessesBeforeUpdate(list, [], at(14), Infinity), [], "not updated yet");
  // Answered "No, I owed more": the 50 is older card balance paid, so C
  //   after it = 100 - (150 - 50) = 0; C's 30 (older) keeps min(0, 0) = 0;
  //   B unanswered: 0 - 80 = -80. Nothing is left to ask.
  const answered = [bought, { ...a, cardExcess: "older" }, c, b];
  assert.equal(cardOwed(answered, [], at(14)).owed, -80);
  assert.deepEqual(excessesBeforeUpdate(answered, [], at(14), update), []);
});
