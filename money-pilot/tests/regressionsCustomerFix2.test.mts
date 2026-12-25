// Regression tests of stage customer-fix-2 (docs/money-rules/fixlog-R2-customer-fix-2.md),
// worked by hand in whole minor units from docs/money-rules/README.md.
//
// CF2-1..3  README D19 point 4, last line: "The question shows again each
//           time the app opens until it is answered." The customer audit
//           (B3, CUST-3) found it was not built. An item a balance's day
//           asked about and left open is listed again
//           (correction.openSameDayQuestionsOf); its answer is kept on the
//           balance (balanceMoment.withSameDayAnswer, `sameDayIn`) and must
//           read exactly as if it had been given on the balance's screen:
//           the same figures as the app, model.ts and model2.ts with the
//           answer in the balance event.
// CF2-4     README D19 point 2: a bill answered "Yes, already in this
//           balance" is paid, "with its amount even when no tick exists".
//           With the screen's tick deleted (or the answer given later), the
//           app owed it again from the next month (Due, A).
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsCustomerFix2.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { appNumbersAt, buildAppState, prepareApp, readTime } from "./money/toApp.ts";
import type { Moment, Numbers, Scenario } from "./money/types.ts";
import { numbersAt } from "./money/model.ts";
import { numbersAt2 } from "./money/model2.ts";
import * as correction from "../src/services/correction.ts";
import * as balanceMoment from "../src/services/balanceMoment.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";

afterEach(() => {
  setIncomeConfirmedFrom(null);
  setRolloverFrom(null);
  process.env.TZ = "America/New_York";
});

const ZONES = ["America/New_York", "Pacific/Honolulu", "Pacific/Auckland", "UTC"];
const pick = (n: Numbers, keys: (keyof Numbers)[]) => Object.fromEntries(keys.map((k) => [k, n[k]]));

/** The items asked again when the app opens at `m` (it opened at `openedAt`, default `m`). */
const openAt = (s: Scenario, m: Moment, openedAt: Moment = m) => {
  const st = buildAppState(s, m);
  prepareApp(s);
  const ask = (correction as any).openSameDayQuestionsOf;
  assert.equal(typeof ask, "function", "D19 point 4: nothing asks again (correction.openSameDayQuestionsOf missing)");
  return { st, open: ask(st.transactions, st.recurringTransactions, new Date(readTime(m)), readTime(openedAt)) as any[] };
};
/** The state with `answer` given on open for item `id` (kept on its balance). */
const answered = (st: ReturnType<typeof buildAppState>, open: any[], id: string, answer: boolean) => {
  const q = open.find((x) => x.id === id);
  assert.ok(q, `${id} is asked again (open: ${open.map((x) => x.id).join(", ") || "none"})`);
  const keep = (balanceMoment as any).withSameDayAnswer;
  assert.equal(typeof keep, "function", "balanceMoment.withSameDayAnswer missing");
  const balance = keep(q.balance, id, answer);
  // Only the answer is added: the typed figure and what was inside stay (D22).
  assert.deepEqual({ ...balance, sameDayIn: undefined }, { ...q.balance, sameDayIn: undefined });
  return { ...st, transactions: st.transactions.map((tx: any) => (tx.id === balance.id ? balance : tx)) };
};

// ---------------------------------------------------------------------------
// CF2-1: CUST-3's customer (#9), who leaves the Setup question about Rent
// open and does not tick it.

const cust3 = () => {
  const f = JSON.parse(readFileSync(new URL("./money/customers-found/CUST_setupAutopayUnansweredTicked.json", import.meta.url), "utf8"));
  return { ...f.scenario, events: [] } as Scenario;
};

test("CF2-1: an autopay due on the setup day left unanswered is asked again when the app next opens, and the later answer reads as if given at Setup (customer #9; README D19 points 2-4, D22)", () => {
  for (const zone of ZONES) {
    process.env.TZ = zone;
    // GBP. Set up Jul 1 2027 14:10 with 2,290.87; Rent 672.19 on the 1st,
    // autopay; Setup's question about it left open.
    const s = cust3();
    const setupDone = { day: "2027-07-01", minute: 851 };
    // Not asked again in the same session as Setup (its own screen just asked).
    assert.deepEqual(openAt(s, setupDone, { day: "2027-07-01", minute: 840 }).open.map((q) => q.id), [], `${zone}: asked in the setup session`);
    // Next opening (Jul 2 07:00): asked about Rent, once, on the setup balance.
    const m = { day: "2027-07-02", minute: 420 };
    const { st, open } = openAt(s, m, m);
    assert.deepEqual(
      open.map((q) => ({ id: q.id, balance: q.balance.id, name: q.name, amount: q.amount, type: q.type })),
      [{ id: "tick-bill1-2027-07-01", balance: "setup-balance", name: "Rent", amount: 672.19, type: "expense" }],
      zone
    );
    // Unanswered (D19 point 4): still due, held, not taken from B.
    //   B 2,290.87; Due 672.19; L = 2,290.87 - 672.19 = 1,618.68;
    //   P-5 (the user's decision of 2026-12-21; was D23's 14 rents, A -7,119.79):
    //   Π = Jul 2 .. Aug 2 holds the Jul 1 and Aug 1 rents:
    //   A = 2,290.87 - 1,344.38 = 946.49.
    assert.deepEqual(pick(appNumbersAt(st, m), ["B", "Due", "L", "A"]), { B: 229087, Due: 67219, L: 161868, A: 94649 }, `${zone} unanswered`);
    // "Yes, already in that balance" (paid that morning): paid inside it.
    //   B 2,290.87 (nothing more out); Due 0; L 2,290.87;
    //   A = 2,290.87 - the Aug 1 rent 672.19 = 1,618.68 (P-5; was -6,447.60).
    // "No, not yet": an autopay answered No goes out at the end of Jul 1.
    //   B = 2,290.87 - 672.19 = 1,618.68; Due 0; L 1,618.68;
    //   A = 1,618.68 - 672.19 = 946.49 (P-5; was -7,119.79).
    const want = {
      yes: { B: 229087, Due: 0, L: 229087, A: 161868 },
      no: { B: 161868, Due: 0, L: 161868, A: 94649 },
    };
    for (const [key, answer] of [["yes", true], ["no", false]] as const) {
      const later = answered(st, open, "tick-bill1-2027-07-01", answer);
      const atSetup: Scenario = { ...s, openingSameDay: [{ templateId: "bill1", occurrence: "2027-07-01", inBalance: answer }] };
      for (const at of [m, { day: "2027-07-08", minute: 480 }, { day: "2027-08-02", minute: 480 }]) {
        // Answered on the Jul 2 opening; read then, a week later, next month.
        const o = openAt(s, at, m);
        const app = at === m ? later : answered(o.st, o.open, "tick-bill1-2027-07-01", answer);
        const keys: (keyof Numbers)[] = ["B", "Rcv", "Exp", "Due", "C", "SaveM", "SaveHeld", "S", "R", "L", "P", "DueBeforeP", "Ahead", "A", "Short"];
        const got = pick(appNumbersAt(app, at), keys);
        assert.deepEqual(got, pick(numbersAt(atSetup, at), keys), `${zone} ${key} ${at.day}: later answer = model.ts with the answer at Setup`);
        assert.deepEqual(got, pick(numbersAt2(atSetup, at), keys), `${zone} ${key} ${at.day}: later answer = model2.ts`);
        assert.deepEqual(got, pick(appNumbersAt(buildAppState(atSetup, at), at), keys), `${zone} ${key} ${at.day}: later answer = the answer on the Setup screen`);
      }
      assert.deepEqual(pick(appNumbersAt(later, m), ["B", "Due", "L", "A"]), want[key], `${zone} ${key} by hand`);
      // Answered: nothing is asked any more.
      prepareApp(s);
      assert.deepEqual((correction as any).openSameDayQuestionsOf(later.transactions, later.recurringTransactions, new Date(readTime(m)), readTime(m)), [], `${zone} ${key}: still asked`);
    }
  }
});

// ---------------------------------------------------------------------------
// CF2-2, CF2-3: a paycheck, and spending entered ahead, due on an Update
// balance's day and left open.

const nov = (events: Scenario["events"]): Scenario => ({
  seed: 0,
  index: 0,
  currency: { code: "USD", digits: 2 },
  start: { day: "2027-11-02", minute: 540 },
  openingBalance: 150000,
  goal: 30000,
  pay: [{ id: "pay1", name: "Salary", amount: 200000, rhythm: { kind: "monthly", day: 15 }, directDeposit: false, from: "2027-11-02" }],
  bills: [{ id: "bill1", name: "Rent", amount: 120000, rhythm: { kind: "monthly", day: 20 }, autoPay: false, amountVaries: false, from: "2027-11-02" }],
  events,
  checkDays: [],
});
const balanceNov15 = (sameDay?: any[]) => ({
  at: { day: "2027-11-15", minute: 600 },
  enteredAt: { day: "2027-11-15", minute: 600 },
  body: { type: "updateBalance" as const, typed: 352000, ...(sameDay ? { sameDay } : {}) },
});
const KEYS: (keyof Numbers)[] = ["B", "Rcv", "Exp", "Due", "SaveM", "SaveHeld", "S", "R", "L", "P", "DueBeforeP", "Ahead", "A"];

test("CF2-2: a paycheck due on an Update balance's day left 'in question' is asked again; Yes / No read as on the balance's screen (README D19 points 2-4, E70)", () => {
  for (const zone of ZONES) {
    process.env.TZ = zone;
    // Set up Nov 2 2027 with 1,500.00; goal 300.00; Salary 2,000.00 on the
    // 15th; Rent 1,200.00 on the 20th. Nov 15 10:00: Update balance 3,520.00,
    // the Salary question left open. The app opens again Nov 16 09:00.
    const s = nov([balanceNov15()]);
    const m = { day: "2027-11-16", minute: 540 };
    const { st, open } = openAt(s, m);
    assert.deepEqual(open.map((q) => `${q.id} ${q.name} ${q.amount} ${q.type}`), ["tick-pay1-2027-11-15 Salary 2000 income"], zone);
    // In question (D19 point 4, E70): not Rcv, not Exp; SaveM counts it
    // (300.00) and its share is held: SaveHeld 300.00. It adds nothing to
    // B-(K), so correction(K) = 3,520.00 - 1,500.00 = 2,020.00:
    //   L = corrections 3,520.00 - Due 1,200.00 - SaveM 300.00 = 2,020.00.
    assert.deepEqual(pick(appNumbersAt(st, m), ["B", "Rcv", "Exp", "SaveHeld", "L", "A"]), { B: 352000, Rcv: 0, Exp: 0, SaveHeld: 30000, L: 202000, A: 202000 }, zone);
    // Yes: received inside the balance: Rcv 2,000.00; correction(K) =
    //   3,520.00 - 3,500.00 = 20.00; L = 2,000.00 + 1,520.00 - 1,200.00 - 300.00 = 2,020.00.
    // No: not in the balance; on Nov 16 its day has passed unticked, so it
    //   is overdue (round 4, the user's answer of 2026-12-24; r4-9): not in
    //   Exp, L or SaveM (0: no pay counted this month), SaveHeld 0;
    //   L = 3,520.00 - 1,200.00 = 2,320.00 (it was 4,020.00 while the pay
    //   still counted as to come); A = 3,520.00 - Rent 1,200.00 = 2,320.00.
    const hand = {
      yes: { B: 352000, Rcv: 200000, Exp: 0, SaveHeld: 30000, L: 202000, A: 202000 },
      no: { B: 352000, Rcv: 0, Exp: 0, SaveHeld: 0, L: 232000, A: 232000 },
    };
    for (const [key, answer] of [["yes", true], ["no", false]] as const) {
      const later = answered(st, open, "tick-pay1-2027-11-15", answer);
      const onScreen = nov([balanceNov15([{ templateId: "pay1", occurrence: "2027-11-15", inBalance: answer }])]);
      const got = appNumbersAt(later, m);
      assert.deepEqual(pick(got, ["B", "Rcv", "Exp", "SaveHeld", "L", "A"]), hand[key], `${zone} ${key} by hand`);
      assert.deepEqual(pick(got, KEYS), pick(numbersAt(onScreen, m), KEYS), `${zone} ${key} = model.ts`);
      assert.deepEqual(pick(got, KEYS), pick(numbersAt2(onScreen, m), KEYS), `${zone} ${key} = model2.ts`);
      assert.deepEqual(pick(got, KEYS), pick(appNumbersAt(buildAppState(onScreen, m), m), KEYS), `${zone} ${key} = on the screen`);
    }
  }
});

test("CF2-3: spending entered ahead for an Update balance's day and left open is asked again; Yes / No read as on the balance's screen (README D19 points 1, 2, 4)", () => {
  for (const zone of ZONES) {
    process.env.TZ = zone;
    // As CF2-2, and on Nov 10 a Dentist bill of 45.00 was entered for Nov 15.
    const dentist = {
      at: { day: "2027-11-15", minute: 480 },
      enteredAt: { day: "2027-11-10", minute: 600 },
      body: { type: "spend" as const, amount: 4500, name: "Dentist", category: "Health", method: "manual" as const },
    };
    const s = nov([dentist, balanceNov15()]);
    const m = { day: "2027-11-16", minute: 540 };
    const { st, open } = openAt(s, m);
    const id = open.find((q) => q.name === "Dentist")?.id;
    assert.match(String(id), /^entry-/, `${zone}: the Dentist entry is asked again`);
    // Unanswered (D19 point 4): a bill still due, held: Due 1,245.00, B 3,520.00.
    assert.deepEqual(pick(appNumbersAt(st, m), ["B", "Due", "L"]), { B: 352000, Due: 124500, L: 197500 }, zone);
    // Yes: done inside the balance: B 3,520.00, Due 1,200.00,
    //   L = corrections (1,500.00 + 3,520.00 - 1,455.00) - 45.00 - 1,200.00 - 300.00 = 2,020.00.
    // No: out at the end of Nov 15: B 3,475.00, Due 1,200.00,
    //   L = corrections 3,520.00 - 45.00 - 1,200.00 - 300.00 = 1,975.00.
    const hand = { yes: { B: 352000, Due: 120000, L: 202000 }, no: { B: 347500, Due: 120000, L: 197500 } };
    for (const [key, answer] of [["yes", true], ["no", false]] as const) {
      const later = answered(st, open, id, answer);
      const onScreen = nov([dentist, balanceNov15([{ eventIndex: 0, inBalance: answer }])]);
      const got = appNumbersAt(later, m);
      assert.deepEqual(pick(got, ["B", "Due", "L"]), hand[key], `${zone} ${key} by hand`);
      assert.deepEqual(pick(got, KEYS), pick(numbersAt(onScreen, m), KEYS), `${zone} ${key} = model.ts`);
      assert.deepEqual(pick(got, KEYS), pick(numbersAt2(onScreen, m), KEYS), `${zone} ${key} = model2.ts`);
      assert.deepEqual(pick(got, KEYS), pick(appNumbersAt(buildAppState(onScreen, m), m), KEYS), `${zone} ${key} = on the screen`);
    }
    // The Salary question (not answered) is still asked.
    prepareApp(s);
    const after = answered(st, open, id, true);
    assert.deepEqual((correction as any).openSameDayQuestionsOf(after.transactions, after.recurringTransactions, new Date(readTime(m)), readTime(m)).map((q: any) => q.id), ["tick-pay1-2027-11-15"], zone);
  }
});

// ---------------------------------------------------------------------------

test("CF2-4: a bill answered 'Yes, already in this balance' whose tick is deleted is not owed again next month (README D19 point 2 'with its amount even when no tick exists', D8)", () => {
  for (const zone of ZONES) {
    process.env.TZ = zone;
    // USD. Set up Mar 20 2028 with 3,000.00, no pay, goal 0. Phone 86.13 on
    // the 31st, ticked by hand (not autopay). Mar 31 10:00: Update balance
    // 2,500.00, "Phone: already in this balance? Yes" (the screen saves a
    // tick for it). The customer later deletes that tick from Spent.
    const s: Scenario = {
      seed: 0,
      index: 0,
      currency: { code: "USD", digits: 2 },
      start: { day: "2028-03-20", minute: 540 },
      openingBalance: 300000,
      goal: 0,
      pay: [],
      bills: [{ id: "bill1", name: "Phone", amount: 8613, rhythm: { kind: "monthly", day: 31 }, autoPay: false, amountVaries: false, from: "2028-03-20" }],
      events: [balanceAt("2028-03-31", 250000, [{ templateId: "bill1", occurrence: "2028-03-31", inBalance: true }])],
      checkDays: [],
    };
    // Apr 1 10:00: March's Phone is paid (inside the Mar 31 balance). Due is
    // April's Phone only, 86.13. No pay: P-5 (the user's decision of
    // 2026-12-21; was D23's 13 Phones to Apr 30 2029, A 1,380.31): Π = Apr 1
    // .. May 1 holds the Apr 30 Phone: A = 2,500.00 - 86.13 = 2,413.87.
    // L = 2,500.00 - 86.13 = 2,413.87.
    // May 2: April's Phone (unpaid) and May's: Due 172.26; Π = May 2 .. Jun 2
    // holds both: A = 2,500.00 - 172.26 = 2,327.74 (was 1,294.18).
    const hand = {
      "2028-04-01": { B: 250000, Due: 8613, L: 241387, A: 241387 },
      "2028-05-02": { B: 250000, Due: 17226, L: 232774, A: 232774 },
    };
    for (const [day, want] of Object.entries(hand)) {
      const m = { day, minute: 600 };
      const st = buildAppState(s, m);
      const ticks = st.transactions.filter((tx: any) => tx.sameDayTick === true);
      assert.equal(ticks.length, 1, `${zone}: the Update balance screen saved one tick for the Yes`);
      const deleted = { ...st, transactions: st.transactions.filter((tx: any) => tx.sameDayTick !== true) };
      const keys: (keyof Numbers)[] = ["B", "Due", "L", "A"];
      assert.deepEqual(pick(appNumbersAt(st, m), keys), want, `${zone} ${day} with the tick`);
      assert.deepEqual(pick(appNumbersAt(deleted, m), keys), want, `${zone} ${day}: the tick deleted, the answer still says paid`);
      assert.deepEqual(pick(numbersAt(s, m), keys), want, `${zone} ${day} model.ts`);
      assert.deepEqual(pick(numbersAt2(s, m), keys), want, `${zone} ${day} model2.ts`);
    }
  }
});

function balanceAt(day: string, typed: number, sameDay: any[]) {
  return { at: { day, minute: 600 }, enteredAt: { day, minute: 600 }, body: { type: "updateBalance" as const, typed, sameDay } };
}
