// Regression tests for the failures fixed by stage triage-3
// (docs/money-rules/fixlog-R2-triage-3.md), 2026-12-17. Each was found in the
// property runs (seed 20261216; index given), shrunk, and is written out here
// with its figures worked by hand in whole minor units from
// docs/money-rules/README.md. Each was seen failing on the code of the start
// of the stage and passes now that its fix has landed.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsTriage3.test.mts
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
  note: "regressionsTriage3",
  ...s,
});
type Key = keyof Numbers;
const numbersAt = (s: Scenario, at: Moment) => appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
const expectNumbers = (s: Scenario, at: Moment, want: Partial<Record<Key, unknown>>, label = "") => {
  const n = numbersAt(s, at);
  const got = Object.fromEntries(Object.keys(want).map((k) => [k, n[k as Key]]));
  assert.deepEqual(got, want, `${label} at ${at.day} ${at.minute}`);
};

test("R1: spending entered ahead for a balance's day and left unanswered is still due, not taken from the bank (#3241; D19 point 4)", () => {
  // JPY. Set up Feb 8, 2028 09:52 with ¥537,107. Water ¥1,231 every week
  //   from Feb 9, on autopay.
  // Feb 9 10:18: Update balance ¥515,960; Water Feb 9 (due that day) left
  //   without an answer: still due, not taken until answered (D19 point 4).
  // Mar 16 16:18: Hardware ¥9,355 entered for Mar 17.
  // Mar 17 07:01: Update balance ¥117,198. Hardware is asked about
  //   ("Already in this balance?") and left without an answer.
  // D19 point 4: "Entered-ahead items dated day(K): ... spending as a bill
  //   still due": in Due, DueBeforeP and cash(t), not taken from B until
  //   answered.
  //   Mar 17, end of day: B = 117,198 (the typed figure).
  //     Due = Hardware 9,355 + Water Feb 9 1,231 (unanswered) + Mar 22
  //     1,231 + Mar 29 1,231 = 13,048. L = 117,198 - 13,048 = 104,150.
  //   Mar 22, end of day: Water Mar 22 taken by autopay: B = 115,967;
  //     Due = 9,355 + 1,231 + 1,231 = 11,817; L = 104,150.
  // Before the fix: Hardware was read as spent at the start of Mar 18
  //   (B 106,612 and Due 2,462 on Mar 22): the "No" reading, never asked.
  const s = scenario({
    currency: { code: "JPY", digits: 0 },
    start: mo("2028-02-08", 592),
    openingBalance: 537107,
    bills: [{ id: "bill4", name: "Water", amount: 1231, rhythm: { kind: "weekly", start: "2028-02-09" }, autoPay: true, amountVaries: false, from: "2028-02-08" }] as any,
    events: [
      ev("2028-02-09", 618, { type: "updateBalance", typed: 515960 }),
      late(mo("2028-03-17", 650), mo("2028-03-16", 978), { type: "spend", amount: 9355, name: "Hardware", category: "Shopping", method: "manual" }),
      ev("2028-03-17", 421, { type: "updateBalance", typed: 117198 }),
    ],
  });
  // DueBeforeP (P-5, the user's decision of 2026-12-21; was P = Apr 1 and
  // DueBeforeP = Due): no repeating pay, so P is the planning period's end,
  // today ⊕ 1 month. Mar 17: P = Apr 17, so the Waters of Apr 5 and Apr 12
  // are before it too: 13,048 + 2,462 = 15,510. Mar 22: P = Apr 22: Hardware
  // 9,355 + Water Feb 9, Mar 29, Apr 5, 12 and 19 (5 x 1,231) = 15,510.
  expectNumbers(s, mo("2028-03-17", 1439), { B: 117198, Due: 13048, DueBeforeP: 15510, L: 104150 }, "the balance's day");
  expectNumbers(s, mo("2028-03-22", 1439), { B: 115967, Due: 11817, DueBeforeP: 15510, L: 104150 }, "five days on");
});

test("R1: on the last day of a month, unanswered spending entered ahead is held in cash(t) that day (#1059; D19 point 4)", () => {
  // BHD (3 digits). Set up Jan 22, 2028 07:50 with 877.560; no pay, no bills.
  // Jan 30 17:11: Lunch 9.085 entered for Jan 31.
  // Jan 31 16:05: Update balance 803.793; Lunch left without an answer.
  // Jan 31 23:59: B = 803,793; Due = DueBeforeP = 9,085 (P = Feb 1, the 1st
  //   of next month with no repeating pay, D23); cash(Jan 31) = 803,793 -
  //   9,085 = 794,708 (held from its day). Before the fix: cash(Jan 31) was
  //   803,793 and the lunch was in Ahead (dated Feb 1).
  const s = scenario({
    currency: { code: "BHD", digits: 3 },
    start: mo("2028-01-22", 470),
    openingBalance: 877560,
    events: [
      late(mo("2028-01-31", 1182), mo("2028-01-30", 1031), { type: "spend", amount: 9085, name: "Lunch", category: "Food", method: "quickAdd" }),
      ev("2028-01-31", 965, { type: "updateBalance", typed: 803793 }),
    ],
  });
  const at = mo("2028-01-31", 1439);
  const n = numbersAt(s, at);
  assert.deepEqual(
    { B: n.B, Due: n.Due, DueBeforeP: n.DueBeforeP, Ahead: n.Ahead, cash0: n.cash[0] },
    { B: 803793, Due: 9085, DueBeforeP: 9085, Ahead: 0, cash0: { day: "2028-01-31", amount: 794708 } }
  );
});

test("R3 (a): an Apple Pay payment of a bill the partner part-paid is offered for that occurrence and counts once, the larger amount (#4759; D10, D11)", () => {
  // USD. Set up Jan 1, 2028 12:52 with 1,087.45. Phone 7.84 every week from
  //   Jan 1; Internet 148.00 monthly on the 1st, amount varies (answered
  //   "not yet in" the opening balance: still due).
  // 12:53: the partner pays Phone Jan 1 with 7.74 (typed, linked as a
  //   partial payment). 13:05: the same Phone Jan 1 bought with Apple Pay,
  //   7.84.
  // D11: ticks of one occurrence by different people are the same payment,
  //   counted once; amounts differ, so until answered the cautious amount
  //   counts (a bill: the larger, 7.84). D10: the Apple Pay purchase fits
  //   Jan 1 on name and only partly on amount, so it is asked about
  //   ("Is this Phone for Jan 1?") with the other open Phone occurrences.
  //   B = 1,087.45 - 7.84 = 1,079.61 (107961).
  //   Due = Internet 148.00 + Phone Jan 8, 15, 22, 29 4 x 7.84 = 179.36 (17936).
  //   L = 107961 - 17936 = 90025.
  // Before the fix: only Jan 8-29 were offered, so the purchase was not
  //   linked; both payments counted and Phone Jan 1 kept 0.10 due
  //   (B 107187, Due 17946).
  const s = scenario({
    start: mo("2028-01-01", 772),
    openingBalance: 108745,
    bills: [
      { id: "bill2", name: "Phone", amount: 784, rhythm: { kind: "weekly", start: "2028-01-01" }, autoPay: false, amountVaries: false, from: "2028-01-01" },
      { id: "bill4", name: "Internet", amount: 14800, rhythm: { kind: "monthly", day: 1 }, autoPay: false, amountVaries: true, from: "2028-01-01" },
    ] as any,
    openingSameDay: [{ templateId: "bill4", occurrence: "2028-01-01", inBalance: false }] as any,
    events: [
      late(mo("2028-01-01", 785), mo("2028-01-01", 773), { type: "tickBill", templateId: "bill2", occurrence: "2028-01-01", amount: 774, method: "partner" }),
      ev("2028-01-01", 785, { type: "tickBill", templateId: "bill2", occurrence: "2028-01-01", amount: 784, method: "applePay" }),
    ],
  });
  expectNumbers(s, mo("2028-01-01", 790), { B: 107961, Due: 17936, L: 90025 });
});

test("R9: pay answered 'already in' a balance, then entered with its real amount, counts once with that amount (#4168; D19 point 5)", () => {
  // JPY, goal ¥64,094. Set up Feb 2, 2028 14:32 with ¥148,156. Paycheck
  //   ¥166,246 on the 12th and 21st (not a direct deposit).
  // Feb 12 09:41: Update balance ¥403,808; Paycheck Feb 12 answered "Yes,
  //   already in this balance". 10:19: the paycheck is entered with its
  //   real amount, ¥185,341 (Plan shows it ticked by the answer, so it is
  //   typed with its name; D10 asks "Is this Paycheck for Feb 12?").
  // D19 point 5: answered Yes, the tick is the same money: it counts once,
  //   its amount replaces the scheduled amount, B does not change.
  //   B = 403,808. Rcv = 185,341. Exp = Feb 21 166,246.
  //   SaveM = min(64,094, 185,341 + 166,246) = 64,094; the Feb 12 share:
  //   64,094 x 185,341 / 351,587 = 33,787.6 -> 33,788 (SaveNow, SaveHeld).
  // Before the fix (the adapter entered nothing while Plan showed it
  //   ticked): Rcv 166,246 and the share 32,047, so A was ¥1,741 higher.
  const s = scenario({
    currency: { code: "JPY", digits: 0 },
    start: mo("2028-02-02", 872),
    openingBalance: 148156,
    goal: 64094,
    pay: [{ id: "pay1", name: "Paycheck", amount: 166246, rhythm: { kind: "twiceMonthly", days: [12, 21] }, directDeposit: false, from: "2028-02-01" }] as any,
    events: [
      ev("2028-02-12", 581, { type: "updateBalance", typed: 403808, sameDay: [{ templateId: "pay1", occurrence: "2028-02-12", inBalance: true }] } as any),
      late(mo("2028-02-12", 383), mo("2028-02-12", 619), { type: "tickPay", templateId: "pay1", occurrence: "2028-02-12", amount: 185341, method: "manual" }),
    ],
  });
  expectNumbers(s, mo("2028-02-12", 1080), { B: 403808, Rcv: 185341, Exp: 166246, SaveNow: 33788, SaveHeld: 33788 });
});

test("D11 question: two people's ticks of one bill with different amounts are asked about; until answered the larger counts, then the chosen one (README §3 rulings, D11)", async () => {
  const { oneTickPerOccurrence, tickConflictsOf } = await import("../src/services/recurring.ts");
  const rent = { id: "rent", type: "expense", description: "Rent", amount: 1000, isActive: true, dayOfMonth: 1, createdAt: Date.UTC(2028, 0, 1) };
  const tick = (id: string, userId: string, amount: number, createdAt: number, extra: any = {}) => ({
    id,
    userId,
    amount,
    type: "expense",
    description: "Rent",
    recurringTransactionId: "rent",
    paidFor: "2028-03-01",
    paidByCheck: true,
    date: new Date(2028, 2, 1, 12).getTime(),
    createdAt,
    ...extra,
  });
  const mine = tick("a", "me", 1000, 100);
  const theirs = tick("b", "partner", 1050, 200);
  // Not answered: one question, both amounts offered; the larger counts.
  const conflicts = tickConflictsOf([mine, theirs], [rent]);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].name, "Rent");
  assert.deepEqual(conflicts[0].choices.map((c) => c.amount).sort(), [1000, 1050]);
  assert.deepEqual(oneTickPerOccurrence([mine, theirs], [rent]).map((t: any) => t.id), ["b"]);
  // Answered "1,000.00": no more question, and that amount counts.
  const chosen = { ...mine, tickChosenAt: 300 };
  assert.equal(tickConflictsOf([chosen, theirs], [rent]).length, 0);
  assert.deepEqual(oneTickPerOccurrence([chosen, theirs], [rent]).map((t: any) => t.id), ["a"]);
  // A tick arriving after the answer opens the question again (cautious amount meanwhile).
  const later = tick("c", "partner", 1100, 400);
  assert.equal(tickConflictsOf([chosen, later], [rent]).length, 1);
  assert.deepEqual(oneTickPerOccurrence([chosen, later], [rent]).map((t: any) => t.id), ["c"]);
  // Same amounts: nothing to ask.
  assert.equal(tickConflictsOf([mine, tick("d", "partner", 1000, 200)], [rent]).length, 0);
});

test("D19 point 5: a bill answered 'already in' a balance, then paid by the partner with another amount, is settled at that amount (no rest left due) (#4564)", () => {
  // USD. Set up Oct 20, 2026 09:00 with 1,000.00. Car loan 233.18 monthly
  //   on the 1st (amount does not vary).
  // Nov 1 17:46: Update balance 7,192.05; Car loan Nov 1 answered "Yes,
  //   already in this balance" (the answer's tick, 233.18).
  // Nov 2 03:13: the partner's phone sends its payment of Car loan Nov 1,
  //   227.98 (typed with the name, D10 links it to Nov 1).
  // D19 point 5: answered Yes, a later tick is the same money: it counts
  //   once and its amount replaces the scheduled amount. So Car loan Nov 1
  //   is paid (227.98), nothing of it is left to pay: Due = 0 on Nov 2, and
  //   B stays the typed figure (inside the balance): 719205.
  // Before the fix: the partner's 227.98 replaced the answer's tick but was
  //   read as a partial payment, leaving 5.20 due (Due 520), owed on into
  //   December.
  const s = scenario({
    start: mo("2026-10-20", 540),
    openingBalance: 100000,
    bills: [{ id: "bill2", name: "Car loan", amount: 23318, rhythm: { kind: "monthly", day: 1 }, autoPay: false, amountVaries: false, from: "2026-10-20" }] as any,
    events: [
      ev("2026-11-01", 1066, { type: "updateBalance", typed: 719205, sameDay: [{ templateId: "bill2", occurrence: "2026-11-01", inBalance: true }] } as any),
      late(mo("2026-11-01", 771), mo("2026-11-02", 193), { type: "tickBill", templateId: "bill2", occurrence: "2026-11-01", amount: 22798, method: "partner" }),
    ],
  });
  expectNumbers(s, mo("2026-11-02", 720), { B: 719205, Due: 0 });
  expectNumbers(s, mo("2026-12-01", 600), { Due: 23318 }, "December: only December's own Car loan");
});
