// Regression tests for the failures fixed by the fix-residue stage
// (docs/money-rules/fixlog-R2-fix-residue.md), round 2, 2026-12-17. Each was
// found in the property runs (seed 20261216; index given), shrunk, and is
// written out here with its figures worked by hand in whole minor units from
// docs/money-rules/README.md. They are active (each fix has landed).
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsResidue.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, appTodayAmount, buildAppState } from "./money/toApp.ts";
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
  note: "regressionsResidue",
  ...s,
});
type Key = keyof Numbers;
const numbersAt = (s: Scenario, at: Moment) => appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
const expectNumbers = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const n = numbersAt(s, at);
  const got = Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]]));
  assert.deepEqual(got, want, `${label} at ${at.day} ${at.minute}`);
};

test("legacy month (#72, README §10.3): direct deposits dated before the first day of use are received, as the released app counted them", () => {
  // JPY. Set up Wed Jun 30, 2027 16:14 with 352,973 by the released app;
  // version 2 first opens it on Jul 20 (migratedAt), so June is a legacy
  // month. Weekly direct deposit 212,317 from Sat Jun 5.
  //   §10.3: the first-day-of-use ruling does not apply to legacy months;
  //   money in(Jun) holds every direct deposit dated in June:
  //   Jun 5, 12, 19, 26 = 4 x 212317 = 849268 = Rcv.
  //   B = the opening balance 352973 (it holds them); nothing is due.
  const s = scenario({
    currency: { code: "JPY", digits: 0 },
    start: mo("2027-06-30", 974),
    openingBalance: 352973,
    migratedAt: mo("2027-07-20", 517),
    rolloverFrom: "2027-07",
    pay: [{ id: "pay1", name: "Paycheck", amount: 212317, rhythm: { kind: "weekly", start: "2027-06-05" }, directDeposit: true, from: "2027-06-01" }],
  } as any);
  expectNumbers(s, mo("2027-06-30", 1439), { Rcv: 849268, B: 352973, Due: 0 });
});

test("late pay of last month typed with Quick add (#171, D10 + D7): it is that paycheck, inside the balance given before it, never new money", () => {
  // Set up Feb 7, 2028 09:00 with 1,000.00. Pay 1,000.00 monthly on the
  // 28th (not ticked). Mar 1 09:00: Update balance 1,000.00. Mar 3 14:34:
  // "Paycheck 1,000.00" typed in Quick add, for Feb 28 (D10 offers last
  // month's open pay: same name and amount).
  //   D7: a tick entered after a balance for an occurrence due before the
  //   balance's moment: pay is cautiously already in the balance, so B stays
  //   100000. (Before the fix it was not matched at all: one-off income,
  //   B 200000, L and A overstated by 100000.)
  const s = scenario({
    start: mo("2028-02-07", 540),
    openingBalance: 100000,
    pay: [{ id: "pay2", name: "Paycheck", amount: 100000, rhythm: { kind: "monthly", day: 28 }, directDeposit: false, from: "2028-02-07" }],
    events: [
      ev("2028-03-01", 540, { type: "updateBalance", typed: 100000 }),
      late(mo("2028-03-03", 864), mo("2028-03-03", 874), { type: "tickPay", templateId: "pay2", occurrence: "2028-02-28", amount: 100000, method: "quickAdd" }),
    ],
  });
  expectNumbers(s, mo("2028-03-03", 900), { B: 100000, A: 100000 });
});

test("income entered ahead and confirmed in a later month (#222, README Appendix A.12) counts on the day it arrived", () => {
  // Set up May 1, 2027 09:00 with 1,000.00. May 24: a gift of 422.00
  // entered ahead for May 30; never confirmed in May. Jun 4 12:14:
  // confirmed ("Received"). Read Jun 6 12:00.
  //   Never confirmed in May: dropped from May at its end (R = May's
  //   correction 100000). Confirmed Jun 4: received that day, in June:
  //   Rcv 42200; B = 100000 + 42200 = 142200; L = R + Rcv = 142200.
  const s = scenario({
    start: mo("2027-05-01", 540),
    openingBalance: 100000,
    events: [
      late(mo("2027-05-30", 1066), mo("2027-05-24", 962), { type: "income", amount: 42200, name: "Gift", method: "quickAdd" }),
      late(mo("2027-06-04", 691), mo("2027-06-04", 734), { type: "confirmIncome", eventIndex: 0, amount: 42200 }),
    ],
  });
  expectNumbers(s, mo("2027-06-06", 720), { Rcv: 42200, R: 100000, B: 142200, L: 142200 });
});

test("an autopay due on a balance's day, never answered (#105, D19 point 4), is still owed after its month ends", () => {
  // Set up May 1, 2027 09:00 with 3,000.00. Rent 500.00 on autopay on the
  // 27th. Thu May 27 09:00: Update balance 3,000.00, the rent not answered.
  // Read Tue Jun 1 12:00.
  //   D19 point 4: unanswered, the autopay is still due and not taken from
  //   B (B 300000). D8: still unpaid when May ends, it is owed in June:
  //   Due = May 27 rent 50000 + Jun 27 rent 50000 = 100000.
  const s = scenario({
    start: mo("2027-05-01", 540),
    openingBalance: 300000,
    bills: [{ id: "bill1", name: "Rent", amount: 50000, rhythm: { kind: "monthly", day: 27 }, autoPay: true, amountVaries: false, from: "2027-05-01" }],
    events: [ev("2027-05-27", 540, { type: "updateBalance", typed: 300000 })],
  });
  expectNumbers(s, mo("2027-06-01", 720), { B: 300000, Due: 100000, DueBeforeP: 100000 });
});

test("a bill payment typed ahead for a balance's day and not answered (#133, D19 points 1 and 4) is not inside the typed figure", () => {
  // Set up Oct 1, 2028 09:00 with 5,000.00. Rent 1,000.00 on the 1st from
  // Oct 2 (first Nov 1). Sat Oct 28 16:35: the November rent is typed ahead
  // for Nov 1 and linked to it (D10). Wed Nov 1 10:14: Update balance
  // 5,000.00, nothing answered. Read Mon Nov 6 13:30.
  //   D19 point 1: spending entered ahead dated day(K) is asked about; not
  //   answered it is a bill still due, never counted inside the typed
  //   figure without an answer. So it comes out after the balance:
  //   B = 500000 - 100000 = 400000; L = 400000 (R 500000 - the rent).
  const s = scenario({
    start: mo("2028-10-01", 540),
    openingBalance: 500000,
    bills: [{ id: "bill1", name: "Rent", amount: 100000, rhythm: { kind: "monthly", day: 1 }, autoPay: false, amountVaries: false, from: "2028-10-02" }],
    events: [
      late(mo("2028-11-01", 1130), mo("2028-10-28", 995), { type: "tickBill", templateId: "bill1", occurrence: "2028-11-01", amount: 100000, method: "manual" }),
      ev("2028-11-01", 614, { type: "updateBalance", typed: 500000 }),
    ],
  });
  expectNumbers(s, mo("2028-11-06", 810), { B: 400000, L: 400000, Due: 0 });
});

test("a card payment typed ahead for a balance's day (#32, D22 with D19): right after the balance B is the typed figure, whatever the time of day", () => {
  // Set up Feb 6, 2028 17:19 with 5,000.00. Sat Feb 26: a card payment of
  // 249.05 typed ahead for Tue Feb 29. Feb 29 17:12: Update balance
  // 5,000.00, nothing answered. Read Feb 29 17:13.
  //   D22: B at the balance's moment is the typed figure, 500000. Not
  //   answered, the payment is not inside it (D19 point 4), so it leaves
  //   the bank after it; it is not made before the balance either. The
  //   card moves with the bank: C 0 until then. L = A = 500000.
  const s = scenario({
    start: mo("2028-02-06", 1039),
    openingBalance: 500000,
    events: [
      late(mo("2028-02-29", 1221), mo("2028-02-26", 832), { type: "cardPayment", amount: 24905 }),
      ev("2028-02-29", 1032, { type: "updateBalance", typed: 500000 }),
    ],
  });
  expectNumbers(s, mo("2028-02-29", 1033), { B: 500000, C: 0, L: 500000, A: 500000 });
});

test("part of last month's unpaid bill paid this month (#833, D10 + D8): it is asked about and linked, and the rest stays owed", () => {
  // Set up Aug 19, 2027 13:28 with 9,323.38. Gym 181.36 on the 29th from
  // Aug 1 (Aug 29 and Sep 29 never paid). Oct 6 11:15: my partner pays
  // 60.30 of September's gym ("Is this Gym for September?" Yes). Read
  // Oct 8 09:00.
  //   D10: partial evidence asks, and the answer links it; partial payments
  //   leave the rest due. D8: unpaid bills of ended months are owed.
  //   Due = Aug 29 18136 + Sep 29 rest (18136 - 6030 = 12106) + Oct 29
  //   18136 = 48378. B = 932338 - 6030 = 926308.
  const s = scenario({
    start: mo("2027-08-19", 808),
    openingBalance: 932338,
    bills: [{ id: "bill2", name: "Gym", amount: 18136, rhythm: { kind: "monthly", day: 29 }, autoPay: false, amountVaries: false, from: "2027-08-01" }],
    events: [ev("2027-10-06", 646, { type: "payRest", templateId: "bill2", occurrence: "2027-09-29", amount: 6030, method: "partner" })],
  });
  expectNumbers(s, mo("2027-10-08", 540), { Due: 48378, B: 926308 });
});

test("no repeating pay and A below 0 (README §4.2, D23, P-5): Today shows the shortfall, never 0", () => {
  // Set up Wed Jan 27, 2027 13:52 with 4,504.47. A bill of 3,095.67 on the
  // 31st, never ticked. Read Wed Feb 24 09:00.
  //   No repeating pay. P-5 (the user's decision of 2026-12-21; was D23's 14
  //   bills to Feb 29, 2028, A -3883491, "short"): Π = Feb 24 .. Mar 24 holds
  //   the overdue Jan 31 bill and the Feb 28 one: A = 450447 - 619134 =
  //   -168687, the same as L (the month is over by as much), so Today says
  //   "over by 1,686.87", a shortfall (amber), never 0 (README §4.2: the
  //   deeper of the two is shown; here they are equal).
  const s = scenario({
    start: mo("2027-01-27", 832),
    openingBalance: 450447,
    bills: [{ id: "bill1", name: "Rent", amount: 309567, rhythm: { kind: "monthly", day: 31 }, autoPay: false, amountVaries: false, from: "2027-01-27" }],
  });
  const at = mo("2027-02-24", 540);
  const shown = appTodayAmount(buildAppState({ ...s, checkDays: [at] }, at), at);
  assert.deepEqual({ kind: shown.kind, amount: shown.amount, short: shown.short }, { kind: "month", amount: -168687, short: true });
});
