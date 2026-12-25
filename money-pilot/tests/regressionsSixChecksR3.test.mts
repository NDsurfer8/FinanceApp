// Regression tests for the six-checks failures of the round-3 freeze
// (it3, ecdedacd…, 2026-12-22; docs/money-rules/fixlog-R3-six-checks.md).
// Two are app fixes (C-1: the same balance typed again changed later
// figures); the others are the checks brought in line with the approved
// round-3 decisions (P-4, P-6, P-13), stricter, never weaker: each now
// asserts the exact value the decision gives.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsSixChecksR3.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import type { Event, EventBody, Moment, Numbers, Scenario } from "./money/types.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";
import { sixChecksOf } from "./money/finalChecks.ts";
import { generate } from "./money/gen.ts";
import { loadModel } from "./money/properties.ts";

const MODEL = await loadModel();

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
  note: "regressionsSixChecksR3",
  ...s,
});
const FIELDS: (keyof Numbers)[] = ["B", "Rcv", "Exp", "Due", "S", "R", "L", "A", "Short"];
const numbersAt = (s: Scenario, at: Moment) => {
  const n = appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
  return Object.fromEntries(FIELDS.map((k) => [k, n[k]]));
};

test("R3-SC-1: a balance answered 'No' for late pay, typed again, keeps the pay ticked later in the month it was ticked (README D19 point 3, §8.5 P-4; C-1, seed 762764649 #694)", () => {
  // Seed 762764649 #694 (New York), shrunk by hand. USD. Wages $500.00 on
  // the 28th of each month, not a direct deposit; no bills.
  // Wed Mar 29 2028 22:24: Update balance $1,200.00. "Wages (Mar 28):
  //   already in this balance?" No (late pay, P-4: still to come).
  // C-1: the same balance typed again at the same moment, same answer.
  // Sat Apr 1 14:13: Wages for Mar 28 ticked, $500.00.
  // README D19 point 3 / P-4: "No" says the pay had not come by that
  //   balance, so its tick, made after it, is money of Apr 1 (not moved
  //   back to its due day inside the balance): April's Received on Apr 11
  //   is $500.00, and B = 1,200.00 + 500.00 = $1,700.00.
  // Before the fix, with the balance typed twice, the older one fell back
  //   to D7's cautious reading of unanswered income (inside), the tick was
  //   moved to Mar 28 and April's Received was $0.00.
  const pay = [{ id: "pay1", name: "Wages", amount: 50000, rhythm: { kind: "monthly", day: 28 }, directDeposit: false, from: "2028-03-01" }] as any;
  const bal = (): Event => ev("2028-03-29", 1344, { type: "updateBalance", typed: 120000, sameDay: [{ templateId: "pay1", occurrence: "2028-03-28", inBalance: false }] });
  const tick = late(mo("2028-04-01", 856), mo("2028-04-01", 853), { type: "tickPay", templateId: "pay1", occurrence: "2028-03-28", amount: 50000, method: "manual" });
  const once = scenario({ start: mo("2028-03-01", 540), openingBalance: 100000, pay, events: [bal(), tick] });
  const twice = scenario({ start: mo("2028-03-01", 540), openingBalance: 100000, pay, events: [bal(), bal(), tick] });
  inZones(() => {
    const at = mo("2028-04-11", 1439);
    const a = numbersAt(once, at);
    const b = numbersAt(twice, at);
    assert.equal(a.Rcv, 50000, `${process.env.TZ}: Received in April`);
    assert.equal(a.B, 170000, `${process.env.TZ}: B`);
    assert.deepEqual(b, a, `${process.env.TZ}: the balance typed again changes nothing`);
  });
});

test("R3-SC-2: 'Change' to No after the same balance was typed again is the newest answer (README D19 point 3, §8.5 P-13; C-1, seed 762764649 #25601 and #50314)", () => {
  // Seed 762764649 #50314 (Honolulu, JPY in the original), shrunk by hand.
  // USD. Salary $500.00 weekly from Mon Mar 6 2028, not a direct deposit.
  // Wed Mar 8 18:16: Update balance $1,500.00; "Salary (Mar 6): already in
  //   this balance?" Yes (late pay, P-4).
  // C-1: the same balance typed again at the same moment (the screen does
  //   not ask about the Salary again: settled by the Yes).
  // Wed Mar 8 18:46: "Already in this balance: Yes · Change" -> No (P-13,
  //   the explicit reversal, recorded in sameDayChanged).
  // Thu Mar 9 20:44: Salary for Mar 6 ticked, $500.00 (Mar 9 16:13).
  // The newest answer is the change, No: the pay came after the balance,
  //   so on Mar 18 B = 1,500.00 + 500.00 = $2,000.00 (plus Mar 13's pay,
  //   expected, not received). Before the fix the copy (a newer balance
  //   that never answered) outranked the change: the pay read "in
  //   question" and B stayed $1,500.00.
  const pay = [{ id: "pay1", name: "Salary", amount: 50000, rhythm: { kind: "weekly", start: "2028-03-06" }, directDeposit: false, from: "2028-03-01" }] as any;
  const bal = (answer: boolean): Event => ev("2028-03-08", 1096, { type: "updateBalance", typed: 150000, sameDay: answer ? [{ templateId: "pay1", occurrence: "2028-03-06", inBalance: true }] : undefined });
  const change: Event = ev("2028-03-08", 1126, { type: "changeSameDay", eventIndex: 0, templateId: "pay1", occurrence: "2028-03-06", answer: false });
  const tick = late(mo("2028-03-09", 973), mo("2028-03-09", 1244), { type: "tickPay", templateId: "pay1", occurrence: "2028-03-06", amount: 50000, method: "manual" });
  const tickMar13 = late(mo("2028-03-13", 600), mo("2028-03-13", 610), { type: "tickPay", templateId: "pay1", occurrence: "2028-03-13", amount: 50000, method: "manual" });
  const once = scenario({ start: mo("2028-03-01", 540), openingBalance: 100000, pay, events: [bal(true), change, tick, tickMar13] });
  const twice = scenario({ start: mo("2028-03-01", 540), openingBalance: 100000, pay, events: [bal(true), bal(false), change, tick, tickMar13] });
  inZones(() => {
    const at = mo("2028-03-18", 5);
    const a = numbersAt(once, at);
    const b = numbersAt(twice, at);
    assert.equal(a.B, 250000, `${process.env.TZ}: B (Mar 6 and Mar 13 pay after the balance)`);
    assert.deepEqual(b, a, `${process.env.TZ}: the balance typed again changes nothing`);
  });
});

// The checks themselves, on the generated scenarios where they failed. Each
// must evaluate (a positive count) and pass.
const sub = (seed: number, index: number, tz: string, keys: string[]) => {
  const was = process.env.TZ;
  process.env.TZ = tz;
  try {
    const r = sixChecksOf(generate(seed, index), tz, MODEL, { properties: false, only: ["C1", "C4", "C5"] });
    for (const k of keys) {
      const [n, f] = r.subs[k] ?? [0, 0];
      assert.ok(n > 0, `${seed} #${index} ${tz}: ${k} evaluated`);
      assert.equal(f, 0, `${seed} #${index} ${tz}: ${k} failed: ${JSON.stringify(r.ex.filter((e) => e.key === k).slice(0, 2))}`);
    }
  } finally {
    process.env.TZ = was;
  }
};

test("R3-SC-3: C4.persist allows an answer to change only by the person's explicit reversal, and asserts where it lands (README §8.5 P-13; seed 20261216 #20, 762764649 #795)", () => {
  // #20: "Change" on the balance's answer (changeSameDay) flips Bill2 Jan 1
  //   No -> Yes: the end value must be Yes and sameDayChanged must list it.
  // #795: "Skip it" at "Skip it anyway?" (skip with reversal) turns the
  //   stored Yes for Rent May 5 into No.
  sub(20261216, 20, "America/New_York", ["C4.persist"]);
  sub(762764649, 795, "America/New_York", ["C4.persist"]);
});

test("R3-SC-4: C4.stored: an item settled by an earlier answer Yes (as changed) is not asked again and K stores no answer for it (README D19 point 3, §8.5 P-4, P-13; seed 20261216 #522)", () => {
  sub(20261216, 522, "America/New_York", ["C4.stored"]);
  sub(762764649, 279, "America/New_York", ["C4.stored"]);
});

test("R3-SC-5: C5.synthLegit: deleting a late pay tick leaves Exp unchanged (in question, P-4); one answered Yes moves nothing (D19 point 3); P-6 'Part of it' counts as an older debt (seed 20261216 #8, 762764649 #18, #50371)", () => {
  sub(20261216, 8, "America/New_York", ["C5.synthLegit"]);
  sub(762764649, 18, "America/New_York", ["C5.synthLegit"]);
  sub(762764649, 50371, "Pacific/Honolulu", ["C5.synthLegit"]);
});

test("R3-SC-6: C1 on the generated scenarios that found the app fixes (seed 762764649 #694, #25601, #50314)", () => {
  sub(762764649, 694, "America/New_York", ["C1.retype", "C1.retypeTwice"]);
  sub(762764649, 25601, "Pacific/Auckland", ["C1.retype", "C1.retypeTwice"]);
  sub(762764649, 50314, "Pacific/Honolulu", ["C1.retype", "C1.retypeTwice"]);
});

// ---------------------------------------------------------------------------
// Possible duplicate ticks (README §8.5 round 3: Q-A, P-3, P-7 and additional
// requirement 4; round3-design §1.2-§1.5; recurring.settledMatchOf is the one
// definition). Typed again for an occurrence already ticked, an entry is a
// possible duplicate when its amount is the scheduled one or the first
// payment's. Until answered a bill counts as spending (cautious) and pay is
// held (never raises the bank figure or spending). "Same one": the same
// money, counted once. "Different": a separate payment. Never linked to the
// next occurrence as pay received early. The app and both reference
// calculators must give the hand-worked figures.
import { numbersAt as numbersModel } from "./money/model.ts";
import { numbersAt2 } from "./money/model2.ts";
const DUP_FIELDS: (keyof Numbers)[] = ["B", "Rcv", "Exp", "Due", "R"];
const threeWays = (s: Scenario, at: Moment, want: Partial<Record<keyof Numbers, number>>, label: string) => {
  const pick = (n: Numbers) => Object.fromEntries(DUP_FIELDS.filter((k) => k in want).map((k) => [k, n[k]]));
  const app = appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
  assert.deepEqual(pick(app), want, `${label}: app, ${process.env.TZ}`);
  assert.deepEqual(pick(numbersModel({ ...s, checkDays: [at] }, at)), want, `${label}: model.ts, ${process.env.TZ}`);
  assert.deepEqual(pick(numbersAt2({ ...s, checkDays: [at] }, at)), want, `${label}: model2.ts, ${process.env.TZ}`);
};
const SALARY = [{ id: "pay1", name: "Salary", amount: 200000, rhythm: { kind: "weekly", start: "2026-12-14" }, directDeposit: false, from: "2026-12-13" }] as any;
const RENT = [{ id: "bill1", name: "Rent", amount: 150000, rhythm: { kind: "monthly", day: 1 }, autoPay: false, amountVaries: false, from: "2026-11-25" }] as any;

test("R3-DUP-1: pay typed again the day it was ticked, for an earlier day: a possible duplicate, never the next pay received early (Q-A; seed 762764649 #25012)", () => {
  // USD. Salary $2,000.00 every Monday from Dec 14 2026, not a direct
  // deposit. Set up Sun Dec 13 09:00 with $1,000.00.
  // Wed Dec 16 10:00: the partner ticks Monday's Salary, $2,000.00.
  // Wed Dec 16 12:00: I add "Salary $2,000.00" in Quick add.
  // Thu Dec 17 12:00, by hand:
  //   unanswered (held, requirement 4) and "Same one": B = 1,000 + 2,000 =
  //     $3,000.00; Received $2,000.00; still expected Dec 21 and Dec 28,
  //     $4,000.00.
  //   "Different" (a separate payment): B = $5,000.00, Received $4,000.00,
  //     expected $4,000.00 (Dec 21 still to come).
  // Before the fix the app linked my entry to Dec 21's Salary as received
  //   early: B $5,000.00 and expected $2,000.00, unasked.
  const base = (extra: Event[]) =>
    scenario({
      start: mo("2026-12-13", 540),
      openingBalance: 100000,
      pay: SALARY,
      events: [
        ev("2026-12-16", 600, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-14", amount: 200000, method: "partner" }),
        ev("2026-12-16", 720, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-14", amount: 200000, method: "quickAdd" }),
        ...extra,
      ],
    });
  inZones(() => {
    const at = mo("2026-12-17", 720);
    threeWays(base([]), at, { B: 300000, Rcv: 200000, Exp: 400000 }, "unanswered");
    threeWays(base([ev("2026-12-16", 725, { type: "answerDuplicate", eventIndex: 1, answer: "same" })]), at, { B: 300000, Rcv: 200000, Exp: 400000 }, "Same one");
    threeWays(base([ev("2026-12-16", 725, { type: "answerDuplicate", eventIndex: 1, answer: "different" })]), at, { B: 500000, Rcv: 400000, Exp: 400000 }, "Different");
  });
});

test("R3-DUP-2: a bill typed again after it was ticked counts in full until answered; 'Same one' counts it once; 'Different' is a second payment (P-3)", () => {
  // USD. Rent $1,500.00 on the 1st. Set up Wed Nov 25 2026 09:00 with
  // $5,000.00. Tue Dec 1 10:00: Rent ticked with the circle, $1,500.00.
  // Tue Dec 1 15:00: "Rent $1,500.00" typed by hand (Quick add).
  // Wed Dec 2 12:00, by hand:
  //   unanswered (spending counts, cautious) and "Different":
  //     B = 5,000 - 1,500 - 1,500 = $2,000.00; nothing due in December.
  //   "Same one" (the same person: the same money as the tick):
  //     B = $3,500.00.
  const base = (extra: Event[]) =>
    scenario({
      start: mo("2026-11-25", 540),
      openingBalance: 500000,
      bills: RENT,
      events: [
        ev("2026-12-01", 600, { type: "tickBill", templateId: "bill1", occurrence: "2026-12-01", amount: 150000, method: "manual" }),
        ev("2026-12-01", 900, { type: "tickBill", templateId: "bill1", occurrence: "2026-12-01", amount: 150000, method: "quickAdd" }),
        ...extra,
      ],
    });
  inZones(() => {
    const at = mo("2026-12-02", 720);
    threeWays(base([]), at, { B: 200000, Due: 0 }, "unanswered");
    threeWays(base([ev("2026-12-01", 905, { type: "answerDuplicate", eventIndex: 1, answer: "same" })]), at, { B: 350000, Due: 0 }, "Same one");
    threeWays(base([ev("2026-12-01", 905, { type: "answerDuplicate", eventIndex: 1, answer: "different" })]), at, { B: 200000, Due: 0 }, "Different");
  });
});

test("R3-DUP-4: an entry answered 'Different' is never named by 'Which amount is right?' (round3-design §1.5; seed 20261216 #1876, #1030)", () => {
  // USD, Salary as above. Mon Dec 14 12:00: the partner ticks Salary,
  // $2,000.00. 15:00: I add "Salary $2,000.00" in Quick add; asked "Is this
  // the same one?", I answer Different. 15:30: a D11 answer naming my
  // entry (the app cannot ask it: my entry is an ordinary one now) changes
  // nothing. Tue Dec 15 12:00: B = 1,000 + 2,000 + 2,000 = $5,000.00;
  // Received $4,000.00.
  const s = scenario({
    start: mo("2026-12-13", 540),
    openingBalance: 100000,
    pay: SALARY,
    events: [
      ev("2026-12-14", 720, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-14", amount: 200000, method: "partner" }),
      ev("2026-12-14", 900, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-14", amount: 200000, method: "quickAdd" }),
      ev("2026-12-14", 905, { type: "answerDuplicate", eventIndex: 1, answer: "different" }),
      ev("2026-12-14", 930, { type: "tickConflictIs", eventIndex: 1 }),
    ],
  });
  inZones(() => threeWays(s, mo("2026-12-15", 720), { B: 500000, Rcv: 400000 }, "Different, then a D11 answer"));
});

// ---------------------------------------------------------------------------
// Q-B (README §8.5 round 3, round3-design §2; r3-36, r3-37): income entered
// ahead, answered "not yet" at its day's balance, confirmed "Received" after
// a later balance of its month.
test("R3-QB-1: income entered ahead and confirmed after a later balance is inside it until D7 is answered (round3-design §2; seed 20261216 #1647, 762764649 #2379)", () => {
  // USD. Set up Wed Mar 1 2028 09:00 with $1,000.00. No pay, no bills.
  // Tue Mar 28 15:00: "Tax return $200.00" entered ahead for Sat Apr 1.
  // Sat Apr 1 21:00: Update balance $900.00; "Tax return: already in this
  //   balance?" No (not yet).
  // Thu Apr 6 09:00: Update balance $1,150.00.
  // Fri Apr 7 08:00: Tax return confirmed "Received", $220.00, on Apr 6.
  // §2: the entry was made before the Apr 6 balance and its money is by
  //   that balance's day, so it is inside it until "Was it already in the
  //   balance you gave on Apr 6?" is answered (cautious: the bank does not
  //   rise): on Apr 16 B = $1,150.00, Received $220.00.
  // Answered No: on top, B = 1,150 + 220 = $1,370.00.
  // Before the fix model2.ts gave $1,370.00 unanswered (and model.ts the
  // same when the confirmation was dated before the balance but made after).
  const base = (extra: Event[], confirmAt = mo("2028-04-06", 630)) =>
    scenario({
      start: mo("2028-03-01", 540),
      openingBalance: 100000,
      events: [
        late(mo("2028-04-01", 540), mo("2028-03-28", 900), { type: "income", amount: 20000, name: "Tax return", method: "manual" }),
        ev("2028-04-01", 1260, { type: "updateBalance", typed: 90000, sameDay: [{ eventIndex: 0, inBalance: false }] }),
        ev("2028-04-06", 540, { type: "updateBalance", typed: 115000 }),
        late(confirmAt, mo("2028-04-07", 480), { type: "confirmIncome", eventIndex: 0, amount: 22000 }),
        ...extra,
      ],
    });
  inZones(() => {
    const at = mo("2028-04-16", 720);
    threeWays(base([]), at, { B: 115000, Rcv: 22000 }, "unanswered");
    threeWays(base([], mo("2028-04-06", 500)), at, { B: 115000, Rcv: 22000 }, "unanswered, dated before the balance");
    threeWays(base([ev("2028-04-07", 481, { type: "wasInBalance", eventIndex: 3, answer: false })]), at, { B: 137000, Rcv: 22000 }, "answered No");
  });
});

// D10 "owed first" (r3-38, r3-39): a payment typed for an occurrence already
// settled pays the one open occurrence that fits and is due by its day.
test("R3-D10-1: Rent typed again for a month already paid pays last month's unpaid Rent (D10 owed first; seed 20261216 #1030)", () => {
  // USD. Rent $1,500.00 on the 12th. Set up Thu Oct 26 2028 09:00 with
  // $5,000.00. November's rent is never paid.
  // Mon Dec 11 14:41: the partner pays December's rent ahead, $1,500.00
  //   (the circle cannot take a payment ahead: typed, linked to Dec 12).
  // Mon Dec 11 16:30: I add "Rent $1,500.00" in Quick add for Dec 12.
  //   December's is settled, November's is open, fits and is due by Dec
  //   11: the app links mine to November ("money owed", never a duplicate).
  // Mon Dec 18 09:00, by hand: B = 5,000 - 1,500 - 1,500 = $2,000.00; both
  //   rents paid, nothing due ($0.00). Before the fix both calculators read
  //   mine as a second December payment and left November due ($1,500.00).
  const s = scenario({
    start: mo("2028-10-26", 540),
    openingBalance: 500000,
    bills: [{ id: "bill1", name: "Rent", amount: 150000, rhythm: { kind: "monthly", day: 12 }, autoPay: false, amountVaries: false, from: "2028-10-26" }] as any,
    events: [
      late(mo("2028-12-12", 604), mo("2028-12-11", 881), { type: "tickBill", templateId: "bill1", occurrence: "2028-12-12", amount: 150000, method: "partner" }),
      late(mo("2028-12-12", 604), mo("2028-12-11", 990), { type: "tickBill", templateId: "bill1", occurrence: "2028-12-12", amount: 150000, method: "quickAdd" }),
    ],
  });
  inZones(() => threeWays(s, mo("2028-12-18", 540), { B: 200000, Due: 0 }, "owed first"));
});

// ---------------------------------------------------------------------------
// The user's decision of 2026-12-23 (#5844, "Ask once, hold it"; r3-40 to
// r3-43): a pay typed by hand or in Quick add the day the same pay was
// ticked is a possible duplicate whatever its amount. Asked once ("Is this
// the Salary you already ticked?"); held until answered (never raises the
// bank figure or spending); Yes: one pay, the amount chosen ("Which amount
// is right?"; not chosen: the smaller, D11's cautious amount for pay); No: a
// second pay at its own moment; never linked ahead to a later occurrence.
test("R3-PAY-1: pay typed again the day it was ticked, with another amount: held, then Yes (each amount), No, and Yes then Change (decision of 2026-12-23; seed 20261216 #5844)", () => {
  // USD. Salary $2,000.00 every Monday from Dec 14 2026, not a direct
  // deposit. Set up Sun Dec 13 09:00 with $1,000.00.
  // Mon Dec 14 12:00: Salary ticked with the circle, $2,000.00.
  // Mon Dec 14 15:00: "Salary $2,010.00" added in Quick add (another
  //   amount; Dec 21's Salary is 7 days away and never takes it early).
  // Tue Dec 15 12:00, by hand (still expected: Dec 21 and Dec 28, $4,000.00):
  //   unanswered (held):                  B $3,000.00, Received $2,000.00
  //   Yes, amount not chosen (smaller):   B $3,000.00, Received $2,000.00
  //   Yes, $2,010.00 is right:            B $3,010.00, Received $2,010.00
  //   Yes, $2,000.00 is right:            B $3,000.00, Received $2,000.00
  //   No (a second pay, its own moment):  B $5,010.00, Received $4,010.00
  //   Yes, then Change to No:             B $5,010.00, Received $4,010.00
  // Typed $1,990.00 instead, Yes, not chosen: the smaller counts,
  //   B $2,990.00, Received $1,990.00.
  // Before the decision the $2,010.00 entry was an ordinary income entry,
  // never asked: B $5,010.00 at once.
  const base = (amount: number, extra: Event[]) =>
    scenario({
      start: mo("2026-12-13", 540),
      openingBalance: 100000,
      pay: SALARY,
      events: [
        ev("2026-12-14", 720, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-14", amount: 200000, method: "manual" }),
        ev("2026-12-14", 900, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-14", amount, method: "quickAdd" }),
        ...extra,
      ],
    });
  const yes = ev("2026-12-14", 905, { type: "answerDuplicate", eventIndex: 1, answer: "same" });
  inZones(() => {
    const at = mo("2026-12-15", 720);
    threeWays(base(201000, []), at, { B: 300000, Rcv: 200000, Exp: 400000 }, "unanswered");
    threeWays(base(201000, [yes]), at, { B: 300000, Rcv: 200000, Exp: 400000 }, "Yes, amount not chosen");
    threeWays(base(201000, [yes, ev("2026-12-14", 906, { type: "tickConflictIs", eventIndex: 1 })]), at, { B: 301000, Rcv: 201000, Exp: 400000 }, "Yes, $2,010.00 chosen");
    threeWays(base(201000, [yes, ev("2026-12-14", 906, { type: "tickConflictIs", eventIndex: 0 })]), at, { B: 300000, Rcv: 200000, Exp: 400000 }, "Yes, $2,000.00 chosen");
    threeWays(base(201000, [ev("2026-12-14", 905, { type: "answerDuplicate", eventIndex: 1, answer: "different" })]), at, { B: 501000, Rcv: 401000, Exp: 400000 }, "No");
    threeWays(base(201000, [yes, ev("2026-12-14", 960, { type: "answerDuplicate", eventIndex: 1, answer: "different" })]), at, { B: 501000, Rcv: 401000, Exp: 400000 }, "Yes, then Change to No");
    threeWays(base(199000, [yes]), at, { B: 299000, Rcv: 199000, Exp: 400000 }, "typed $1,990.00, Yes, not chosen");
  });
});

test("R3-PAY-2: an ordinary income entry, or pay typed again on a later day with another amount, is never asked (decision of 2026-12-23; bills unchanged)", () => {
  // USD, Salary as above. Mon Dec 14 12:00: Salary ticked, $2,000.00.
  // Tue Dec 15 10:00: "Salary $2,010.00" in Quick add, the day after: not
  //   ticked that day and not the same amount: an ordinary entry, counted.
  // Tue Dec 15 11:00: "Gift $50.00": ordinary income, counted.
  // Tue Dec 15 12:00: B = 1,000 + 2,000 + 2,010 + 50 = $5,060.00.
  const s = scenario({
    start: mo("2026-12-13", 540),
    openingBalance: 100000,
    pay: SALARY,
    events: [
      ev("2026-12-14", 720, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-14", amount: 200000, method: "manual" }),
      ev("2026-12-15", 600, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-14", amount: 201000, method: "quickAdd" }),
      ev("2026-12-15", 660, { type: "income", amount: 5000, name: "Gift", method: "manual" }),
    ],
  });
  inZones(() => {
    const at = mo("2026-12-15", 720);
    const n = appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
    assert.equal(n.B, 506000, `app ${process.env.TZ}`);
  });
  // "That day" is the day it was typed (the decision of 2026-12-23; audit of
  // 2026-12-24, recurring.settledMatchOf's tickedThatDay): Gym $50.00 every
  // Monday from Dec 14, ticked Mon Dec 14 10:00; "Gym $50.00" typed again
  // in Quick add at 15:00 the same day, dated Sun Dec 13. It is marked a
  // possible duplicate of the tick (before, the date it carries decided and
  // it was not marked). A bill payment typed again counts in full until
  // answered (cautious): Tue Dec 15 12:00 B = 1,000 - 50 - 50 = $900.00,
  // still due Dec 21 and Dec 28, $100.00, the same in all three.
  const GYM = [{ id: "g1", name: "Gym", amount: 5000, rhythm: { kind: "weekly", start: "2026-12-14" }, autoPay: false, amountVaries: false, from: "2026-12-13" }] as any;
  const gym = scenario({
    start: mo("2026-12-13", 540),
    openingBalance: 100000,
    bills: GYM,
    events: [
      ev("2026-12-14", 600, { type: "tickBill", templateId: "g1", occurrence: "2026-12-14", amount: 5000, method: "manual" }),
      late(mo("2026-12-13", 600), mo("2026-12-14", 900), { type: "tickBill", templateId: "g1", occurrence: "2026-12-14", amount: 5000, method: "quickAdd" }),
    ],
  });
  inZones(() => {
    const at = mo("2026-12-15", 720);
    const st = buildAppState({ ...gym, checkDays: [at] }, at);
    const typed = st.transactions.filter((tx: any) => tx.type === "expense" && !tx.recurringTransactionId);
    assert.equal(typed.length, 1, `the typed entry, ${process.env.TZ}`);
    assert.ok(typed[0].dupOf && typed[0].dupKind === "tick", `marked a possible duplicate of the tick, ${process.env.TZ}`);
    threeWays(gym, at, { B: 90000, Due: 10000 }, "bill typed again the day it was ticked, dated the day before");
  });
});

test("R3-PAY-3: the next pay typed the day the last one was ticked late is that pay (money owed, asked), never held as a duplicate; 'that day' is the day it is typed (customer 20261217 #508)", () => {
  // USD. Salary $2,000.00 twice a month on the 30th and 31st, not a direct
  // deposit. Set up Tue Aug 1 2028 09:00 with $1,000.00.
  // Sat Sep 2 07:20: Aug 30's Salary ticked with the circle, late, $2,000.00.
  // Sat Sep 2 07:21: "Salary $2,100.00" in Quick add, dated Aug 31. Aug 31's
  //   Salary is still open and due by that day: money owed, so D10 asks
  //   "Is this Salary for Aug 31?" (yes) and it is that pay. It is not the
  //   pay ticked that day typed again (decision of 2026-12-23).
  // Sun Sep 3 12:00, by hand: B = 1,000 + 2,000 + 2,100 = $5,100.00; still
  //   expected in September: Sep 29 and Sep 30, $4,000.00.
  // Before the fix the app held the $2,100.00 as a possible duplicate of
  //   Aug 30's (B $3,000.00); the same tick typed on a later day was held
  //   too, because the rule read the day it was dated, not typed.
  const pay = [{ id: "pay1", name: "Salary", amount: 200000, rhythm: { kind: "twiceMonthly", days: [30, 31] }, directDeposit: false, from: "2028-08-01" }] as any;
  const s = scenario({
    start: mo("2028-08-01", 540),
    openingBalance: 100000,
    pay,
    events: [
      late(mo("2028-08-30", 360), mo("2028-09-02", 440), { type: "tickPay", templateId: "pay1", occurrence: "2028-08-30", amount: 200000, method: "manual" }),
      late(mo("2028-08-31", 360), mo("2028-09-02", 441), { type: "tickPay", templateId: "pay1", occurrence: "2028-08-31", amount: 210000, method: "quickAdd" }),
    ],
  });
  // #508's own shape: Aug 30's Salary ticked late on Thu Aug 31 07:20 ($2,000.00);
  // Aug 31's typed on Sat Sep 2 07:20, dated Aug 31 ($2,100.00). The tick was
  // made on the day the new entry is dated, not the day it was typed: not "that
  // day"; Aug 31 is owed: asked, that pay. Sun Sep 3 12:00: B $5,100.00 again.
  const s508 = scenario({
    start: mo("2028-08-01", 540),
    openingBalance: 100000,
    pay,
    events: [
      late(mo("2028-08-30", 360), mo("2028-08-31", 440), { type: "tickPay", templateId: "pay1", occurrence: "2028-08-30", amount: 200000, method: "manual" }),
      late(mo("2028-08-31", 360), mo("2028-09-02", 440), { type: "tickPay", templateId: "pay1", occurrence: "2028-08-31", amount: 210000, method: "manual" }),
    ],
  });
  inZones(() => {
    threeWays(s, mo("2028-09-03", 720), { B: 510000, Exp: 400000 }, "typed the day the last was ticked, the next still owed");
    threeWays(s508, mo("2028-09-03", 720), { B: 510000, Exp: 400000 }, "#508: ticked on the day the next is dated");
  });
});

test("R3-PAY-4: pay typed again after a balance of its own day: answered 'No, a separate pay' it counts at its own moment; answered 'Yes, already in it' at that balance it is the same money, one pay (decisions of 2026-12-23 and 2026-12-24; r3-46 to r3-49)", () => {
  // USD. Salary $3,000.00 monthly on the 1st, not a direct deposit; Rent
  // $1,200.00 on the 3rd, Phone $60.00 on the 10th (autopay), Internet
  // $80.00 on the 20th. Set up Tue Dec 1 2026 09:00 with $500.00, on payday.
  // 10:00 Salary ticked $3,000.00; 15:00 "Salary $3,010.00" in Quick add (the
  // pay ticked that day typed again: asked); 15:05 "No, a separate pay".
  // Dec 3 Rent ticked; Dec 5 Groceries $300.00; Dec 10 the Phone autopay.
  // Wed Dec 16 12:00, by hand:
  //   Salary not answered at setup (in question): the 10:00 tick is
  //     cautiously inside the $500.00; the separate $3,010.00, made at 15:00,
  //     is after it: B = 500 + 3,010 - 1,200 - 300 - 60 = $1,950.00.
  //   Answered "not in it": B = 500 + 3,000 + 3,010 - 1,560 = $4,950.00.
  // Before the fix both calculators read the separate pay as the
  // occurrence's money inside the balance ($-1,060.00 unanswered).
  // Same on a later payday balance: Salary on the 15th, set up Dec 1 09:00
  // with $500.00, Update balance Dec 15 09:00 $400.00, then the same three
  // steps; Dec 16 12:00: unanswered B $3,410.00; "not in it" B $6,410.00.
  // Answered "Yes, already in it" (the user's decision of 2026-12-24: D19
  // point 5 wins over the ask-once rule; r3-48, r3-49): the Salary is in the
  // balance, the 10:00 circle enters nothing, and the $3,010.00 typed for it
  // is that same money, replacing the tick, never asked: one pay.
  //   Setup on payday: B = 500 - 1,560 = $-1,060.00; Received $3,010.00.
  //   Payday balance: B $400.00; Received $3,010.00.
  const BILLS = [
    { id: "b1", name: "Rent", amount: 120000, rhythm: { kind: "monthly", day: 3 }, autoPay: false, amountVaries: false, from: "2026-12-01" },
    { id: "b2", name: "Phone", amount: 6000, rhythm: { kind: "monthly", day: 10 }, autoPay: true, amountVaries: false, from: "2026-12-01" },
    { id: "b3", name: "Internet", amount: 8000, rhythm: { kind: "monthly", day: 20 }, autoPay: false, amountVaries: false, from: "2026-12-01" },
  ] as any;
  const sal = (day: number) => [{ id: "p1", name: "Salary", amount: 300000, rhythm: { kind: "monthly", day }, directDeposit: false, from: "2026-12-01" }] as any;
  const three = (d: string, from: number): Event[] => [
    ev(d, 600, { type: "tickPay", templateId: "p1", occurrence: d, amount: 300000, method: "manual" }),
    ev(d, 900, { type: "tickPay", templateId: "p1", occurrence: d, amount: 301000, method: "quickAdd" }),
    ev(d, 905, { type: "answerDuplicate", eventIndex: from + 1, answer: "different" }),
  ];
  const setup = (inBalance?: boolean) => ({
    ...scenario({
      start: mo("2026-12-01", 540),
      openingBalance: 50000,
      pay: sal(1),
      bills: BILLS,
      events: [
        ...three("2026-12-01", 0),
        ev("2026-12-03", 600, { type: "tickBill", templateId: "b1", occurrence: "2026-12-03", amount: 120000, method: "manual" }),
        ev("2026-12-05", 600, { type: "spend", amount: 30000, name: "Groceries", category: "Food", method: "manual" }),
      ],
    }),
    ...(inBalance === undefined ? {} : { openingSameDay: [{ templateId: "p1", occurrence: "2026-12-01", inBalance }] }),
  }) as Scenario;
  const later = (inBalance?: boolean) =>
    scenario({
      start: mo("2026-12-01", 540),
      openingBalance: 50000,
      pay: sal(15),
      events: [
        ev("2026-12-15", 540, { type: "updateBalance", typed: 40000, ...(inBalance === undefined ? {} : { sameDay: [{ templateId: "p1", occurrence: "2026-12-15", inBalance }] }) }),
        ...three("2026-12-15", 1),
      ],
    });
  inZones(() => {
    const at = mo("2026-12-16", 720);
    threeWays(setup(), at, { B: 195000 }, "setup on payday, unanswered");
    threeWays(setup(false), at, { B: 495000 }, "setup on payday, not in it");
    threeWays(later(), at, { B: 341000, Rcv: 601000 }, "payday balance, unanswered");
    threeWays(later(false), at, { B: 641000, Rcv: 601000 }, "payday balance, not in it");
    threeWays(setup(true), at, { B: -106000, Rcv: 301000 }, "setup on payday, Yes: same money, no question");
    threeWays(later(true), at, { B: 40000, Rcv: 301000 }, "payday balance, Yes: same money, no question");
  });
});

test("R3-PAY-5: pay typed again and answered 'Yes, the one I ticked' across a balance: one pay at the tick's moment, so the occurrence's D19 answer applies whichever amount is kept (decision of 2026-12-23; README D19; audit of 2026-12-24)", () => {
  // USD. Salary $3,000.00 monthly on the 1st, not a direct deposit; Rent
  // $1,200.00 on the 3rd, Phone $60.00 on the 10th (autopay), Internet
  // $80.00 on the 20th. Set up Tue Dec 1 2026 09:00 with $500.00, on payday.
  // 10:00 Salary ticked $3,000.00; 15:00 "Salary" typed again in Quick add;
  // 15:05 "Yes, the one I ticked". Dec 3 Rent ticked; Dec 5 Groceries $300.00.
  // Wed Dec 16 12:00, by hand. One pay; the Salary's setup answer decides
  // where it is, whichever amount counts:
  //   not answered (cautiously inside the $500.00): B = 500 - 1,200 - 300 - 60
  //     = $-1,060.00 for every amount kept; Received is the amount kept:
  //     $3,010.00 chosen: $3,010.00; $2,990.00 not chosen (the smaller):
  //     $2,990.00; $3,010.00 not chosen: $3,000.00.
  //   answered "not in it": B = 500 + kept - 1,560: $3,010.00 chosen
  //     $1,950.00; $2,990.00 not chosen $1,930.00.
  //   answered "already in it" (2026-12-24, D19 point 5: never asked, the
  //     amount typed replaces the tick): B $-1,060.00, Received $3,010.00.
  // Before the fix, with the amount typed again kept, the app read it as new
  // money made after the setup balance: B $1,950.00 ($3,010.00 chosen) and
  // $1,930.00 ($2,990.00), hiding a $1,060.00 shortfall.
  // Same with an Update balance between: Salary on the 15th, set up Dec 1
  // 09:00 with $500.00; Dec 15 10:00 Salary ticked $3,000.00; 12:00 Update
  // balance $3,400.00; 15:00 "Salary" typed again, 15:05 Yes. The pay was
  // ticked before the balance: it is inside it whatever amount is kept.
  // Dec 16 12:00: B $3,400.00; Received the amount kept ($3,010.00 chosen,
  // $2,990.00 not chosen). Answered "No, a separate pay" instead: it counts
  // at 15:00, after the balance: B $6,410.00, Received $6,010.00 (model2.ts
  // read it inside the balance before r3-51: B $3,400.00).
  const BILLS = [
    { id: "b1", name: "Rent", amount: 120000, rhythm: { kind: "monthly", day: 3 }, autoPay: false, amountVaries: false, from: "2026-12-01" },
    { id: "b2", name: "Phone", amount: 6000, rhythm: { kind: "monthly", day: 10 }, autoPay: true, amountVaries: false, from: "2026-12-01" },
    { id: "b3", name: "Internet", amount: 8000, rhythm: { kind: "monthly", day: 20 }, autoPay: false, amountVaries: false, from: "2026-12-01" },
  ] as any;
  const sal = (day: number) => [{ id: "p1", name: "Salary", amount: 300000, rhythm: { kind: "monthly", day }, directDeposit: false, from: "2026-12-01" }] as any;
  const chose = (i: number, d: string): Event => ev(d, 906, { type: "tickConflictIs", eventIndex: i });
  const setup = (amount: number, extra: Event[], inBalance?: boolean) => ({
    ...scenario({
      start: mo("2026-12-01", 540),
      openingBalance: 50000,
      pay: sal(1),
      bills: BILLS,
      events: [
        ev("2026-12-01", 600, { type: "tickPay", templateId: "p1", occurrence: "2026-12-01", amount: 300000, method: "manual" }),
        ev("2026-12-01", 900, { type: "tickPay", templateId: "p1", occurrence: "2026-12-01", amount, method: "quickAdd" }),
        ev("2026-12-01", 905, { type: "answerDuplicate", eventIndex: 1, answer: "same" }),
        ...extra,
        ev("2026-12-03", 600, { type: "tickBill", templateId: "b1", occurrence: "2026-12-03", amount: 120000, method: "manual" }),
        ev("2026-12-05", 600, { type: "spend", amount: 30000, name: "Groceries", category: "Food", method: "manual" }),
      ],
    }),
    ...(inBalance === undefined ? {} : { openingSameDay: [{ templateId: "p1", occurrence: "2026-12-01", inBalance }] }),
  }) as Scenario;
  const between = (amount: number, answer: "same" | "different", extra: Event[]) =>
    scenario({
      start: mo("2026-12-01", 540),
      openingBalance: 50000,
      pay: sal(15),
      events: [
        ev("2026-12-15", 600, { type: "tickPay", templateId: "p1", occurrence: "2026-12-15", amount: 300000, method: "manual" }),
        ev("2026-12-15", 720, { type: "updateBalance", typed: 340000 }),
        ev("2026-12-15", 900, { type: "tickPay", templateId: "p1", occurrence: "2026-12-15", amount, method: "quickAdd" }),
        ev("2026-12-15", 905, { type: "answerDuplicate", eventIndex: 2, answer }),
        ...extra,
      ],
    });
  inZones(() => {
    const at = mo("2026-12-16", 720);
    threeWays(setup(301000, [chose(1, "2026-12-01")]), at, { B: -106000, Rcv: 301000 }, "setup unanswered, $3,010.00 chosen");
    threeWays(setup(299000, []), at, { B: -106000, Rcv: 299000 }, "setup unanswered, $2,990.00 not chosen");
    threeWays(setup(301000, []), at, { B: -106000, Rcv: 300000 }, "setup unanswered, $3,010.00 not chosen");
    threeWays(setup(301000, [chose(0, "2026-12-01")]), at, { B: -106000, Rcv: 300000 }, "setup unanswered, $3,000.00 chosen");
    threeWays(setup(301000, [chose(1, "2026-12-01")], false), at, { B: 195000, Rcv: 301000 }, "setup not in it, $3,010.00 chosen");
    threeWays(setup(299000, [], false), at, { B: 193000, Rcv: 299000 }, "setup not in it, $2,990.00 not chosen");
    threeWays(setup(301000, [chose(1, "2026-12-01")], true), at, { B: -106000, Rcv: 301000 }, "setup already in it");
    threeWays(between(301000, "same", [chose(2, "2026-12-15")]), at, { B: 340000, Rcv: 301000 }, "balance between, $3,010.00 chosen");
    threeWays(between(299000, "same", []), at, { B: 340000, Rcv: 299000 }, "balance between, $2,990.00 not chosen");
    threeWays(between(301000, "different", []), at, { B: 641000, Rcv: 601000 }, "balance between, No: a separate pay after it");
  });
});

test("R3-PAY-6: the same pay typed three times in a day counts once: each one typed again is asked against the pay as it counts then (cautious reading of 2026-12-24, decisions-needed.md; audit of 2026-12-24)", () => {
  // USD. Salary $2,000.00 every Monday from Dec 14 2026, not a direct
  // deposit. Set up Sun Dec 13 09:00 with $1,000.00. Mon Dec 14 12:00
  // Salary ticked $2,000.00; 15:00 typed again (B), 15:05 "Yes"; 16:40
  // typed again (C), 16:45 "Yes". Tue Dec 15 12:00; still expected Dec 21
  // and Dec 28, $4,000.00. One pay; Received is the amount kept:
  //   B $2,010.00 chosen, C $1,990.00 not chosen: the smaller of $2,010.00
  //     and $1,990.00: $1,990.00 (B $2,990.00).
  //   B $1,990.00 and C $1,995.00, neither chosen: $1,990.00 (asked against
  //     the first tick, C would have counted $1,995.00).
  //   B $2,010.00 chosen, C $2,020.00 not chosen: $2,010.00.
  //   B $2,010.00 chosen, C $2,020.00 chosen: $2,020.00.
  //   B $2,010.00 chosen, C $2,020.00, then "$2,010.00 is right": $2,010.00.
  //   C answered "No, a separate pay": $2,010.00 + $1,990.00 = $4,000.00.
  // Before the fix the app counted two pays ($4,000.00 received for the
  // first case), and model2.ts compared each with the first tick.
  const base = (b: number, c: number, extra: Event[], cAnswer: "same" | "different" = "same") =>
    scenario({
      start: mo("2026-12-13", 540),
      openingBalance: 100000,
      pay: SALARY,
      events: [
        ev("2026-12-14", 720, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-14", amount: 200000, method: "manual" }),
        ev("2026-12-14", 900, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-14", amount: b, method: "quickAdd" }),
        ev("2026-12-14", 905, { type: "answerDuplicate", eventIndex: 1, answer: "same" }),
        ev("2026-12-14", 1000, { type: "tickPay", templateId: "pay1", occurrence: "2026-12-14", amount: c, method: "quickAdd" }),
        ev("2026-12-14", 1005, { type: "answerDuplicate", eventIndex: 3, answer: cAnswer }),
        ...extra,
      ],
    });
  const pick = (i: number, minute: number): Event => ev("2026-12-14", minute, { type: "tickConflictIs", eventIndex: i });
  inZones(() => {
    const at = mo("2026-12-15", 720);
    threeWays(base(201000, 199000, [pick(1, 906)]), at, { B: 299000, Rcv: 199000, Exp: 400000 }, "B chosen, C smaller not chosen");
    threeWays(base(199000, 199500, []), at, { B: 299000, Rcv: 199000, Exp: 400000 }, "neither chosen");
    threeWays(base(201000, 202000, [pick(1, 906)]), at, { B: 301000, Rcv: 201000, Exp: 400000 }, "B chosen, C larger not chosen");
    threeWays(base(201000, 202000, [pick(1, 906), pick(3, 1006)]), at, { B: 302000, Rcv: 202000, Exp: 400000 }, "B chosen, C chosen");
    threeWays(base(201000, 202000, [pick(1, 906), pick(1, 1006)]), at, { B: 301000, Rcv: 201000, Exp: 400000 }, "B chosen, C, then B named right");
    threeWays(base(201000, 199000, [pick(1, 906)], "different"), at, { B: 500000, Rcv: 400000, Exp: 400000 }, "C answered No");
  });
});

test("R3-GAP-1: a part-paid bill on a released-app balance's day, also ticked by the partner: the payment is the amount 'Which amount is right?' names, so the rest stays owed and B stays the typed balance (README §8.5 P-12, approved 2026-12-21, with D11; r3-52; seed 20261216 #6126)", () => {
  // USD, legacy budget (rolloverFrom Sep 2026; the update opened it Sep 1
  // 00:00). Gym $400.00 on the 10th and the 25th, by hand. Set up Aug 1
  // 10:36 with $2,000.00. Aug 25 09:36: I tick $150.00 (part of it). 18:19:
  // the released app saves a balance, $1,900.00. 21:05: the partner ticks
  // the same Gym, $400.00 (dated 09:23). Aug 26 02:55: "Which amount is
  // right?" -> mine. Tue Sep 1 18:00, by hand:
  //   P-12: the unpaid $250.00 stays owed, reserved at once, and the bank
  //   figure drops only when it is paid: B = $1,900.00; R (the rest, still in
  //   the bank) = $250.00; Due = 250 + 400 + 400 = $1,050.00.
  //   The same with no partner tick at all.
  //   Answered "the partner's" ($400.00, paid in full, made after the
  //   balance): no rest; B = 1,900 - 400 = $1,500.00, Due $800.00, R 0; and
  //   unanswered, the cautious amount for a bill (the larger) gives the same.
  // Before r3-52 model.ts added both ticks ($550.00, more than the bill), so
  // it saw no rest and took the $250.00 out of B ($1,650.00, Due $800.00).
  const gym = (variant: "alone" | "mine" | "partners" | "unanswered"): Scenario => {
    const events: Event[] = [
      late(mo("2026-08-25", 563), mo("2026-08-25", 576), { type: "tickBill", templateId: "g", occurrence: "2026-08-25", amount: 15000, method: "manual" }),
      ev("2026-08-25", 1099, { type: "updateBalance", typed: 190000 }),
    ];
    if (variant !== "alone") {
      events.push(late(mo("2026-08-25", 563), mo("2026-08-25", 1265), { type: "tickBill", templateId: "g", occurrence: "2026-08-25", amount: 40000, method: "partner" }));
      if (variant !== "unanswered") events.push(ev("2026-08-26", 175, { type: "tickConflictIs", eventIndex: variant === "mine" ? 0 : 2 }));
    }
    return scenario({
      start: mo("2026-08-01", 636),
      openingBalance: 200000,
      bills: [{ id: "g", name: "Gym", amount: 40000, rhythm: { kind: "twiceMonthly", days: [10, 25] }, autoPay: false, amountVaries: false, from: "2026-08-01" }] as any,
      events,
      rolloverFrom: "2026-09",
      migratedAt: mo("2026-09-01", 0),
    });
  };
  inZones(() => {
    const at = mo("2026-09-01", 1080);
    threeWays(gym("alone"), at, { B: 190000, Due: 105000, R: 25000 }, "part-paid, no partner tick");
    threeWays(gym("mine"), at, { B: 190000, Due: 105000, R: 25000 }, "partner tick, answered mine");
    threeWays(gym("partners"), at, { B: 150000, Due: 80000, R: 0 }, "partner tick, answered the partner's");
    threeWays(gym("unanswered"), at, { B: 150000, Due: 80000, R: 0 }, "partner tick, unanswered (the larger)");
  });
});
