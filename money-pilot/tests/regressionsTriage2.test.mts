// Regression tests for the app failures fixed by stage triage-2
// (docs/money-rules/fixlog-R2-triage-2.md), 2026-12-17. Each was found in the
// property runs (seed 20261216; index given), shrunk, and is written out here
// with its figures worked by hand in whole minor units from
// docs/money-rules/README.md. Each was seen failing before its fix
// (REGRESSION_STRICT=1 against the code of the start of the stage) and is
// active now that the fix has landed.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsTriage2.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import type { Event, EventBody, Moment, Numbers, Scenario } from "./money/types.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";

afterEach(() => {
  setIncomeConfirmedFrom(null);
  setRolloverFrom(null);
});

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
  note: "regressionsTriage2",
  ...s,
});
type Key = keyof Numbers;
const numbersAt = (s: Scenario, at: Moment) => appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
const expectNumbers = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const n = numbersAt(s, at);
  const got = Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]]));
  assert.deepEqual(got, want, `${label} at ${at.day} ${at.minute}`);
};

test("R2: pay ticked late, after a balance that holds it, counts in its due day's month (#1823; D7, §8.5 class F): last month's saving keeps it", () => {
  // USD, goal 600.00. Set up Sep 26, 2028 16:12 with 1,000.00.
  // Freelance 138.31 weekly from Sep 5, direct deposit (Sep 26 answered
  //   "already in" the opening balance). Side job 458.47 every two weeks
  //   from Sep 30 (not a direct deposit).
  // Oct 1 22:57: Update balance 1,500.00 (Side job Sep 30 not ticked yet).
  // Oct 2 09:48: Side job Sep 30 typed with Quick add (D10 links it).
  //   D7: a tick made after a balance for an occurrence due before it uses
  //   the due day as its money date, and pay not answered is cautiously
  //   inside the balance (P-2 agrees for ticks inside it). So it is
  //   September's income:
  //   September: received 138.31 + 458.47 = 596.78; SaveM = min(600.00,
  //     596.78) = 596.78; result 596.78; kept 596.78 -> S = 59678.
  //     Corrections: the opening 1,000.00 held the Sep 26 pay: 861.69.
  //     R = 596.78 + 861.69 - 596.78 = 86169.
  //   October (Oct 3 09:00): Rcv = Freelance Oct 3 = 13831.
  //     correction(Oct 1) = 1,500.00 - (1,000.00 + 458.47) = 41.53.
  //     Exp = 4 x 138.31 + 2 x 458.47 = 1,470.18.
  //     L = 138.31 + 1,470.18 + 41.53 - 600.00 + 861.69 = 191171.
  //     B = 1,500.00 + 138.31 = 163831.
  // Before the fix: the tick counted in October (Rcv 59678), so September
  // kept only 138.31 (S 13831) and L was 237018: last month's saving shown
  // as this month's money (over by 458.47).
  const s = scenario({
    start: mo("2028-09-26", 972),
    openingBalance: 100000,
    goal: 60000,
    pay: [
      { id: "pay2", name: "Side job", amount: 45847, rhythm: { kind: "biweekly", start: "2028-09-30" }, directDeposit: false, from: "2028-09-26" },
      { id: "pay3", name: "Freelance", amount: 13831, rhythm: { kind: "weekly", start: "2028-09-05" }, directDeposit: true, from: "2028-09-01" },
    ] as any,
    openingSameDay: [{ templateId: "pay3", occurrence: "2028-09-26", inBalance: true }] as any,
    events: [
      ev("2028-10-01", 1377, { type: "updateBalance", typed: 150000 }),
      late(mo("2028-10-02", 528), mo("2028-10-02", 588), { type: "tickPay", templateId: "pay2", occurrence: "2028-09-30", amount: 45847, method: "quickAdd" }),
    ],
  });
  expectNumbers(s, mo("2028-10-03", 540), { B: 163831, Rcv: 13831, S: 59678, R: 86169, L: 191171 });
});

test("R5: a paycheck of last month ticked late keeps its saving share within what its pay period's bills leave (#4436; §3 SaveNow)", () => {
  // EUR, goal 424.12. Set up May 23, 2028 18:28 with 10,393.46.
  // Wages 1,217.99 twice a month on the 29th and 31st (not a direct
  //   deposit); Rent 1,084.57 monthly on the 31st by autopay (from May 23).
  // Jun 1 14:02: Wages of May 31 ticked on Plan (late; no balance since).
  //   B = 10,393.46 - 1,084.57 (rent, autopay May 31) + 1,217.99 = 1052688.
  //   SaveM(June) = min(424.12, 1,217.99 + 2 x 1,217.99) = 424.12.
  //   Its share: 424.12 x 1,217.99 / 3,653.97 = 141.37 (rounded), but never
  //   more than what its own pay period's bills leave of it: May 31 to
  //   Jun 28 holds the May 31 rent, 1,217.99 - 1,084.57 = 133.42.
  //   SaveHeld = 13342. Nothing is due before P (Jun 29), so
  //   A = 10,526.88 - 133.42 = 1039346.
  // Before the fix the pay period started in June, the May 31 rent was not
  // seen: SaveHeld 14137, A 1038551.
  const s = scenario({
    currency: { code: "EUR", digits: 2 },
    start: mo("2028-05-23", 1108),
    openingBalance: 1039346,
    goal: 42412,
    pay: [{ id: "pay1", name: "Wages", amount: 121799, rhythm: { kind: "twiceMonthly", days: [29, 31] }, directDeposit: false, from: "2028-05-01" }] as any,
    bills: [{ id: "bill1", name: "Rent", amount: 108457, rhythm: { kind: "monthly", day: 31 }, autoPay: true, amountVaries: false, from: "2028-05-23" }] as any,
    events: [late(mo("2028-06-01", 842), mo("2028-06-01", 911), { type: "tickPay", templateId: "pay1", occurrence: "2028-05-31", amount: 121799, method: "manual" })],
  });
  expectNumbers(s, mo("2028-06-01", 1080), { B: 1052688, SaveHeld: 13342, A: 1039346 });
});

test("R4: a payment typed for a bill with several open occurrences can be linked to the one it pays (#2473; D10)", () => {
  // EUR. Set up Nov 30, 2028 08:37 with 5,656.09. Streaming 53.08 every two
  // weeks from Dec 3 (Dec 3, 17, 31, Jan 14, 28), none paid.
  // Jan 28 14:09: a receipt "Streaming 53.08" for the Jan 28 occurrence.
  //   D10: name and amount fit five open occurrences, so the app asks,
  //   one at a time ("Is this Streaming for <day>?"); the answer is Yes for
  //   Jan 28 only. Linked to it, Jan 28 is paid.
  //   Due (Jan 29 00:05) = Dec 3 + Dec 17 + Dec 31 + Jan 14 = 4 x 53.08 = 21232.
  //   B = 5,656.09 - 53.08 = 560301. L = 5,656.09 - 53.08 - 212.32 = 539069.
  // Before the fix only the three oldest were ever asked about: Jan 28 could
  // not be linked, stayed Due and the payment counted too (Due 26540).
  const s = scenario({
    currency: { code: "EUR", digits: 2 },
    start: mo("2028-11-30", 517),
    openingBalance: 565609,
    bills: [{ id: "bill4", name: "Streaming", amount: 5308, rhythm: { kind: "biweekly", start: "2028-12-03" }, autoPay: false, amountVaries: false, from: "2028-11-30" }] as any,
    events: [late(mo("2029-01-28", 849), mo("2029-01-28", 861), { type: "tickBill", templateId: "bill4", occurrence: "2029-01-28", amount: 5308, method: "receipt" })],
  });
  expectNumbers(s, mo("2029-01-29", 5), { B: 560301, Due: 21232, L: 539069 });
});

test("R4: an Apple Pay purchase of a bill with four open occurrences can be linked to the one it pays (#1947; D10, D19 point 6)", () => {
  // KRW (no minor digits). Set up Sep 5, 2027 18:02 with 908,786. Internet
  // 95,575 twice a month on the 30th and 31st, amount varies, never paid
  // (Sep 29 and 30, Oct 30 and 31, Nov 29 and 30, Dec 30 and 31).
  // Dec 28 18:48: Apple Pay "Internet" 95,575 (reaches the budget Dec 29
  //   03:17), for Dec 31. D10 asks about Nov 29, Nov 30, Dec 30, Dec 31 in
  //   turn (the month before, this month); Yes for Dec 31.
  //   Due (Dec 31 13:30) = the other seven = 7 x 95,575 = 669025.
  //   B = 908,786 - 95,575 = 813211. L = 908,786 - 95,575 - 669,025 = 144186.
  // Before the fix Dec 31 was never asked about (only the three oldest):
  // Due 764600, L 48611.
  const s = scenario({
    currency: { code: "KRW", digits: 0 },
    start: mo("2027-09-05", 1082),
    openingBalance: 908786,
    bills: [{ id: "bill3", name: "Internet", amount: 95575, rhythm: { kind: "twiceMonthly", days: [30, 31] }, autoPay: false, amountVaries: true, from: "2027-09-01" }] as any,
    events: [late(mo("2027-12-28", 1128), mo("2027-12-29", 197), { type: "tickBill", templateId: "bill3", occurrence: "2027-12-31", amount: 95575, method: "applePay" })],
  });
  expectNumbers(s, mo("2027-12-31", 810), { B: 813211, Due: 669025, L: 144186 });
});

test("R8: an Apple Pay purchase bought after a balance of its own day is after it, whatever the answer (#4956; D7, D22)", () => {
  // JPY (no minor digits). Set up Apr 30, 2027 18:07 with 871,956. Car loan
  // 19,079 monthly on the 31st (Apr 30 answered "not in" the opening balance:
  // still due, D8 from May on).
  // Apr 30 20:18: Apple Pay "Haircut" 21,196, reaching the budget May 3
  //   09:47; answered "already in the balance" (a wrong answer).
  //   D7: delayed Apple Pay imports carry their own purchase time; 20:18 is
  //   after the 18:07 balance, so it is not dated before it: nothing is
  //   ambiguous and it counts after the balance (D22).
  //   B (May 4 00:05) = 871,956 - 21,196 = 850760.
  //   April's result: 871,956 (opening) - 21,196 = 850,760 = R (no goal).
  //   Due = Apr 30 + May 31 car loan = 38158. L = 850,760 - 38,158 = 812602.
  // Before the fix the import was asked about as if its time were unknown,
  // and the "Yes" kept it inside the balance: B, R 871956, L 833798.
  const s = scenario({
    currency: { code: "JPY", digits: 0 },
    start: mo("2027-04-30", 1087),
    openingBalance: 871956,
    bills: [{ id: "bill2", name: "Car loan", amount: 19079, rhythm: { kind: "monthly", day: 31 }, autoPay: false, amountVaries: false, from: "2027-04-30" }] as any,
    openingSameDay: [{ templateId: "bill2", occurrence: "2027-04-30", inBalance: false }] as any,
    events: [
      late(mo("2027-04-30", 1218), mo("2027-05-03", 587), { type: "spend", amount: 21196, name: "Haircut", category: "Personal Care", method: "applePay" } as any),
      ev("2027-05-03", 588, { type: "wasInBalance", eventIndex: 0, answer: true } as any),
    ],
  });
  expectNumbers(s, mo("2027-05-04", 5), { B: 850760, R: 850760, Due: 38158, L: 812602 });
});
