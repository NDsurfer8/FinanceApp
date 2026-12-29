// Regression tests for the app failures fixed by stage triage-1
// (docs/money-rules/fixlog-R2-triage-1.md), 2026-12-17. Each was found in the
// property runs (seed 20261216; index given), shrunk, and is written out here
// with its figures worked by hand in whole minor units from
// docs/money-rules/README.md. Each was seen failing before its fix
// (REGRESSION_STRICT=1) and is active now that the fix has landed.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsTriage1.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState, withBillTicked } from "./money/toApp.ts";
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
  note: "regressionsTriage1",
  ...s,
});
type Key = keyof Numbers;
const numbersAt = (s: Scenario, at: Moment) => appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
const expectNumbers = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const n = numbersAt(s, at);
  const got = Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]]));
  assert.deepEqual(got, want, `${label} at ${at.day} ${at.minute}`);
};

test("card payment typed ahead for a balance's day, then a balance the next day (P3 balanceB, found P3_balanceB_cardCreditD21; D19, D22): the next day's balance is its typed figure", () => {
  // USD. Set up Nov 20, 2028 12:15 with 6,167.69; no card debt.
  // Dec 15: a card payment of 721.81 typed for Dec 17 (spending entered ahead).
  // Dec 17 07:49: Update balance 6,276.35, the payment not answered (D19
  //   point 4: a bill still due, not inside that balance).
  // Dec 18 12:12: Update balance 5,307.12.
  //   D22: the payment was made before the Dec 18 balance and dated before
  //   it, and the Dec 18 balance does not ask about it (it is not due on its
  //   day): it is inside it. B at 12:12 = 530712, the typed figure.
  //   C = 0 − 72181 = −72181 (a credit, D21: nothing was owed).
  // Before the fix: B 458531 (the payment taken off again after the balance).
  const s = scenario({
    start: mo("2028-11-20", 735),
    openingBalance: 616769,
    events: [
      late(mo("2028-12-17", 871), mo("2028-12-15", 706), { type: "cardPayment", amount: 72181 }),
      ev("2028-12-17", 469, { type: "updateBalance", typed: 627635 }),
      ev("2028-12-18", 732, { type: "updateBalance", typed: 530712 }),
    ],
  });
  expectNumbers(s, mo("2028-12-18", 732), { B: 530712, C: -72181 });
  expectNumbers(s, mo("2028-12-18", 1439), { B: 530712, C: -72181 });
});

test("the rest of a bill a partner part-paid, ticked on Plan by the other partner (P3 tickL, found P3_tickL_applePayReimport; §3 rulings, D11): the part already paid stays counted", () => {
  // USD. Set up Dec 21, 2027 17:07 with 840.46. Car loan 318.32 every two
  // weeks from Dec 30 (Mar 9 is an occurrence). Mar 9 12:39: the partner
  // pays 121.19 of it. Mar 10 14:21: Update balance −6,504.86.
  // Mar 11: I tick the rest on Plan (Plan offers 197.13, partly paid).
  //   §3 rulings: several payments toward one occurrence add up (paying the
  //   rest); only two people's plain ticks of one occurrence are the same
  //   payment (D11). So the occurrence is paid 121.19 + 197.13 = 318.32:
  //   Due loses 19713, B loses 19713, L does not move (README P3 tickL).
  // Before the fix: the rest and the partner's 121.19 were read as the same
  // payment by two people and the 121.19 was dropped: L fell by 12119.
  const s = scenario({
    start: mo("2027-12-21", 1027),
    openingBalance: 84046,
    bills: [{ id: "bill3", name: "Car loan", amount: 31832, rhythm: { kind: "biweekly", start: "2027-12-30" }, autoPay: false, amountVaries: false, from: "2027-12-21" }],
    events: [
      late(mo("2028-03-09", 747), mo("2028-03-09", 759), { type: "tickBill", templateId: "bill3", occurrence: "2028-03-09", amount: 12119, method: "partner" }),
      ev("2028-03-10", 861, { type: "updateBalance", typed: -650486 }),
    ],
  });
  const at = mo("2028-03-11", 810);
  const st = buildAppState({ ...s, checkDays: [at] }, at);
  const before = appNumbersAt(st, at, { most: false });
  const ticked = withBillTicked(st, at);
  assert.ok(ticked, "Plan offers the rest of the Mar 9 occurrence");
  assert.equal(ticked!.amount, 19713);
  const after = appNumbersAt(ticked!.state, at, { most: false });
  assert.deepEqual({ L: after.L, dB: after.B - before.B, dDue: after.Due - before.Due }, { L: before.L, dB: -19713, dDue: -19713 });
});

test("a late payment of last month's bill does not shrink a paycheck's saving share (P8, found P8_verdict@most+1_lateTickLastMonth #797; README §3 SaveNow)", () => {
  // EUR. Set up Mon Jun 1, 2026 18:41 with 2,067.49; saving 225.11 a month.
  // Freelance 150.80 by direct deposit every Thursday from Jun 4; Electric
  // 129.36 due on the 30th. Jul 6 10:18: Quick add "Electric 129.36" for
  // June's (Jun 30), paid late.
  //   July: paydays Jul 2, 9, 16, 23, 30, so SaveM = min(22511, 5 x 15080) =
  //   22511, shared cumulatively: 4502, 4502, 4503, 4502, 4502.
  //   "A repeating paycheck's share is never more than what is left of it
  //   after the bills of its own pay period (its day -> the day before the
  //   next scheduled repeating payday)": no bill is DUE Jul 2-8 (June's
  //   Electric was due Jun 30), so no cap bites.
  //   Jul 16 00:05: three paychecks in: SaveNow = 4502 + 4502 + 4503 = 13507.
  // Before the fix: 11149 (the Jul 2 share capped at 15080 - 12936 = 2144,
  // as if June's bill were due in that pay period), A 2358 too high.
  const s = scenario({
    currency: { code: "EUR", digits: 2 },
    start: mo("2026-06-01", 1121),
    openingBalance: 206749,
    goal: 22511,
    pay: [{ id: "pay3", name: "Freelance", amount: 15080, rhythm: { kind: "weekly", start: "2026-06-04" }, directDeposit: true, from: "2026-06-01" }],
    bills: [{ id: "bill3", name: "Electric", amount: 12936, rhythm: { kind: "monthly", day: 30 }, autoPay: false, amountVaries: false, from: "2026-06-01" }],
    events: [late(mo("2026-07-06", 618), mo("2026-07-06", 631), { type: "tickBill", templateId: "bill3", occurrence: "2026-06-30", amount: 12936, method: "quickAdd" })],
  });
  expectNumbers(s, mo("2026-07-16", 5), { SaveNow: 13507, SaveHeld: 13507 });
});

test("the last paycheck before the D23 cap sees its whole pay period's bills (P2 H/cash, shrunk #2984 horizonD23; README §3 SaveNow, D23 point 2)", () => {
  // JPY. Set up Jul 13, 2026 09:30 with 73,383; saving 168,635 a month.
  // Wages 916,534 on the 14th (not a direct deposit); Rent 796,535 on the
  // 27th; Car loan 314,213 by autopay on the 6th (from Jul 13).
  // Read Jul 31, 2026 23:59 (nothing entered).
  //   Each paycheck's pay period (the 14th -> the 13th of next month) has
  //   Rent 796535 and the Car loan 314213 = 1110748 > 916534, so its saving
  //   share is capped at 0 and the whole 916534 is cash. cash(t) falls by
  //   194214 a month and is lowest from each 6th to each 13th.
  //   Cap = (Jul 31, 2026 + 13 months) - 1 day = Aug 30, 2027. The last pay
  //   before it, Aug 14, 2027, is followed by the rent on Aug 27, leaving
  //   cash 916534 - 796535 = 119999 above the Aug 6-13 low. So d* = Aug 13,
  //   2027 and H = Aug 14, 2027 (README D23 point 2). A is the same low.
  // Before the fix: H = Aug 31, 2027. The app saw no bills after Aug 31,
  // 2027, so it capped the Aug 14 share at 916534 - 796535 = 119999 and the
  // cash came back exactly to the low after the rent (a tie, taken to the cap).
  const s = scenario({
    currency: { code: "JPY", digits: 0 },
    start: mo("2026-07-13", 570),
    openingBalance: 73383,
    goal: 168635,
    pay: [{ id: "pay1", name: "Wages", amount: 916534, rhythm: { kind: "monthly", day: 14 }, directDeposit: false, from: "2026-07-13" }],
    bills: [
      { id: "bill1", name: "Rent", amount: 796535, rhythm: { kind: "monthly", day: 27 }, autoPay: false, amountVaries: false, from: "2026-07-01" },
      { id: "bill2", name: "Car loan", amount: 314213, rhythm: { kind: "monthly", day: 6 }, autoPay: true, amountVaries: false, from: "2026-07-13" },
    ],
  });
  expectNumbers(s, mo("2026-07-31", 1439), { H: "2027-08-14", A: -3367933 });
});

test("a payment of a bill's rest typed for next month still counts as owed until its day (P2 Due/L, shrunk #723 payRest; README §3 Due, rulings: a payment of the rest moves money on its own date)", () => {
  // USD. Set up Apr 23, 2027 09:03 with 5,285.37. Rent 1,665.80 due Apr 25,
  // not paid. Apr 29 20:58: a payment of 482.58 toward April's rent, typed
  // for May 2.
  //   Apr 30 00:05: no money has left the bank (B 528537). April's rent is
  //   owed: 1,183.22 not yet planned + 482.58 planned for May 2 = 166580 in
  //   Due; L = 528537 - 166580 = 361957.
  // Before the fix: Due 118322 and L 410215 (the May 2 payment lowered the
  // rent's rest at once but was nowhere in Due until its day: L 482.58 high).
  const s = scenario({
    start: mo("2027-04-23", 543),
    openingBalance: 528537,
    bills: [{ id: "bill1", name: "Rent", amount: 166580, rhythm: { kind: "monthly", day: 25 }, autoPay: false, amountVaries: false, from: "2027-04-23" }],
    events: [late(mo("2027-05-02", 1222), mo("2027-04-29", 1258), { type: "payRest", templateId: "bill1", occurrence: "2027-04-25", amount: 48258, method: "manual" })],
  });
  expectNumbers(s, mo("2027-04-30", 5), { B: 528537, Due: 166580, L: 361957 });
});

test("a balance deleted takes its 'already in it' answer with it in later months too (P3 addThenDelete, found P3_addThenDelete_d19Yes; D19 point 3, D8)", () => {
  // JPY. Set up Jan 18, 2028 10:00 with 164,467. Electric 53,599 due on
  // the 30th (Feb: the 29th). Jan 30 11:25: Update balance 596,971, the
  // Electric due that day answered "already in it"; 11:29: that balance is
  // deleted (a mistake). Nothing else.
  //   With the balance gone its answer is gone (D19 point 3: the answer is
  //   stored on the balance entry): January's Electric was never paid. On
  //   Feb 1 it is still owed (D8) with February's: Due = 2 x 53599 = 107198.
  //   B = 164467 (no balance left but the opening one).
  // Before the fix: Due 53599 (the deleted balance's answer still settled
  // January's bill once the month had ended), L 53,599 too high.
  const s = scenario({
    currency: { code: "JPY", digits: 0 },
    start: mo("2028-01-18", 600),
    openingBalance: 164467,
    bills: [{ id: "bill2", name: "Electric", amount: 53599, rhythm: { kind: "monthly", day: 30 }, autoPay: false, amountVaries: false, from: "2028-01-18" }],
    events: [
      ev("2028-01-30", 685, { type: "updateBalance", typed: 596971, sameDay: [{ templateId: "bill2", occurrence: "2028-01-30", inBalance: true }] }),
      ev("2028-01-30", 689, { type: "delete", eventIndex: 0 }),
    ],
  });
  expectNumbers(s, mo("2028-01-31", 1080), { B: 164467, Due: 53599 });
  expectNumbers(s, mo("2028-02-01", 1080), { B: 164467, Due: 107198 });
});
