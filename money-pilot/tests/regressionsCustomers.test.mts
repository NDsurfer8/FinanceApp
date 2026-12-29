// Regression tests from the independent customer-outcome audit
// (docs/money-rules/customer-outcomes.md, tests/money/customer.ts).
// Each case is a simulated customer's history (seed 20261217, index in the
// file), shrunk to the smallest history that still shows the problem, saved
// under tests/money/customers-found/, with its figures worked by hand in
// whole minor units from docs/money-rules/README.md.
//
// Three groups:
//   APP BUGS          the app breaks a README rule. Failing now: todo by
//                     default, real failures with REGRESSION_STRICT=1.
//   PINNED READINGS   the app and BOTH reference models disagree and the
//                     README does not settle it (rule questions in
//                     customer-outcomes.md §6). Each test pins both
//                     figures as they are today, so whichever way the
//                     user rules, the change has to update this test (and
//                     test-changes.md) on purpose.
//   RULE OUTCOMES     the app, both models and the auditor's own ledger
//                     agree; the README rule itself gives a customer
//                     outcome the user should review. Pinned to the
//                     README's figures.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsCustomers.test.mts
//   REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsCustomers.test.mts
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { appNumbersAt, appTodayAmount, buildAppState, readTime } from "./money/toApp.ts";
import type { Moment, Numbers, Scenario } from "./money/types.ts";
import { numbersAt } from "./money/model.ts";
import { numbersAt2 } from "./money/model2.ts";
import { explainToday } from "../src/services/explainToday.ts";
import { carryParts, jarHeldNow, monthFigures } from "../src/services/monthSummary.ts";
import { carryOf } from "../src/services/savings.ts";
import { carryStartOf, monthIndexOf, setRolloverFrom } from "../src/services/savingsPlan.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";

const todo = (id: string) => (process.env.REGRESSION_STRICT ? undefined : `${id}: not fixed yet`);
afterEach(() => {
  setIncomeConfirmedFrom(null);
  setRolloverFrom(null);
  process.env.TZ = "America/New_York";
});

interface Found {
  name: string;
  from: { seed: number; index: number; tz: string };
  moment: Moment;
  scenario: Scenario;
}
const load = (name: string): Found => {
  const f = JSON.parse(readFileSync(new URL(`./money/customers-found/${name}.json`, import.meta.url), "utf8")) as Found;
  process.env.TZ = f.from.tz;
  return f;
};
const app = (f: Found, m: Moment) => {
  const st = buildAppState(f.scenario, m);
  return { st, n: appNumbersAt(st, m), today: appTodayAmount(st, m) };
};
const pick = (n: Numbers, keys: (keyof Numbers)[]) => Object.fromEntries(keys.map((k) => [k, n[k]]));
/** How Today with the inputs HowTodayScreen gets from useBudgetMonth, in minor units. */
const howToday = (f: Found, st: ReturnType<typeof buildAppState>, m: Moment) => {
  const unit = 10 ** f.scenario.currency.digits;
  const now = new Date(readTime(m));
  const carried = carryOf(st.transactions, st.recurringTransactions, st.plan.saving, carryStartOf(st.plan, now), monthIndexOf(now), now);
  const fig = monthFigures(st.transactions, st.recurringTransactions, st.plan.saving, now, carried);
  const how = explainToday(fig.today, {
    income: fig.month.income,
    expenses: fig.month.expenses,
    setAside: fig.saving,
    behind: carryParts(fig.month.income, fig.month.expenses, carried as any, now).rollover,
    now,
    carried: carried as any,
    owed: fig.card,
    held: jarHeldNow(st.transactions, fig.month.income, fig.month.expenses, now, carried as any),
  });
  const c = (x: number) => Math.round(Number((x * unit).toFixed(4)));
  return how && { total: c(how.have.total), kind: how.have.kind, spent: c(how.today.spent), left: c(how.today.left), share: c(how.today.share), fromEarlier: c(how.today.fromEarlier) };
};

// ---------------------------------------------------------------------------
// APP BUGS

test("CUST-1: older card debt confirmed at setup is not today's spending; Today is never 'over' on day one (customer #22; README §3 ruling, D17, D21)", () => {
  // KWD (3 decimals), New York. Set up Jan 30 2027 11:48 with 1,314.306 in
  // the bank; pay 362.260 every two weeks from Feb 2; no bills. 11:49: the
  // card question (D17) is answered "213.672 owed" (a card set).
  // README §3 ruling: a set above what the app knew is older card debt: it
  // lowers L and the month's result and is held (max(C, 0)), and it is NOT
  // spending. Nothing was spent on Jan 30.
  //   B = 1,314.306; C = 213.672; A = B - max(C, 0) = 1,100.634 (pay only
  //   adds later, so cash(t) is lowest today).
  //   How Today "Spent today" = 0, so Today = its share + what earlier days
  //   left: a positive amount, never "over".
  // The app shows Today -147.903 ("Today's over"), with "Spent today
  // 213.672": the set is counted as spent today.
  const f = load("CUST_cardSetAtSetupSpentToday");
  const m = { day: "2027-01-30", minute: 718 };
  const { st, n, today } = app(f, m);
  assert.deepEqual(pick(n, ["B", "C", "A"]), { B: 1314306, C: 213672, A: 1100634 });
  const how = howToday(f, st, m)!;
  assert.equal(how.spent, 0, "How Today: nothing was spent today");
  assert.equal(today.kind, "today");
  assert.ok(today.amount > 0, `Today ${today.amount} must be a positive amount, not 'over'`);
  assert.equal(today.amount, how.share + how.fromEarlier, "Today = its share + what earlier days left");
});

test("CUST-2: How Today's total is the smaller of A and L when there is no repeating pay (customer #8; README D4, D5, D23 point 5 irregular)", () => {
  // USD, UTC. Set up Jan 11 2027 09:30 with 2,080.04; no repeating pay
  // (irregular income); Electric 85.26 on the 1st and 16th of every month.
  // Jan 12 08:00. No repeating pay. P-5 (the user's decision of 2026-12-21;
  // was D23's window to Feb 11 2028 with 26 Electrics, A -136.72): the
  // planning period Jan 12 .. Feb 12 holds the Jan 16 and Feb 1 Electrics:
  //   A = 2,080.04 - 170.52 = 1,909.52 (not short).
  //   L = 2,080.04 - 85.26 (Jan 16 still to pay) = 1,994.78.
  //   Today (D13 even spread from Jan 11, the run's day 0, with the Feb 1
  //   bill a deadline): s = 1,909.52 / 22 days (Jan 11 .. Feb 1) = 86.795;
  //   Jan 11's share rolled over: today = 2 x 86.795 = 173.59.
  // D4: How Today shows the smaller of A and L: 1,909.52.
  // The app's How Today totals +1,994.78 ("left this month") under Today's
  // "short 136.72": the explanation contradicts the number it explains.
  const f = load("CUST_howTodayNoRepeatingPay");
  const m = { day: "2027-01-12", minute: 480 };
  const { st, n, today } = app(f, m);
  assert.deepEqual(pick(n, ["B", "A", "L", "Short"]), { B: 208004, A: 190952, L: 199478, Short: 0 });
  assert.deepEqual({ kind: today.kind, amount: today.amount }, { kind: "today", amount: 17359 });
  assert.equal(howToday(f, st, m)!.total, 190952, "How Today's total = min(A, L)");
});

test("CUST-11: How Today's total is Today's figure (min of A and L) also when A is positive and there is no repeating pay (customer #3, shrunk; README D4, D5)", () => {
  // EUR, New York. Set up Oct 1 2026 00:13 with 4,318.32; no pay; Internet
  // 87.90 on the 2nd and 16th, autopay. Aug 6 2027 08:00 (bills paid
  // through Aug 2): B = 2,472.42.
  //   No repeating pay. P-5 (the user's decision of 2026-12-21; was D23's
  //   26 Internets to Sep 2028, A 187.02 = Today): Π = Aug 6 .. Sep 6 holds
  //   Aug 16 and Sep 2: A = 2,472.42 - 175.80 = 2,296.62.
  //   L = 2,472.42 - 87.90 (Aug 16 still due) = 2,384.52.
  //   Today (D13 even spread from Aug 1, the Sep 2 bill a deadline):
  //   s = 2,296.62 / 33 days (Aug 1 .. Sep 2) = 69.595; Aug 1-5 unspent
  //   rolled over: today = 6 x 69.595 = 417.57. How Today's total is
  //   min(A, L) = 2,296.62 (D4), not "left this month" 2,384.52.
  const f = load("CUST_howTodayNoRepeatingPayPositive");
  const m = { day: "2027-08-06", minute: 480 };
  const { st, n, today } = app(f, m);
  assert.deepEqual(pick(n, ["B", "A", "L"]), { B: 247242, A: 229662, L: 238452 });
  assert.deepEqual({ kind: today.kind, amount: today.amount }, { kind: "today", amount: 41757 });
  assert.equal(howToday(f, st, m)!.total, 229662, "How Today's total = min(A, L)");
});

test("CUST-12: when the month is also over, Today and How Today show the deeper shortfall (customer #3, legacy; README §4.2 Short, D4)", { todo: todo("CUST-12") }, () => {
  // EUR, New York; a legacy budget (set up Oct 1 2026, migrated Dec 21
  // 2026). Goal 237.93. Pay 1,270.52 every two weeks (direct deposit);
  // Internet 87.90 on the 2nd and 16th (autopay); Insurance 4,331.15 yearly
  // on Aug 28. Aug 6 2027 08:00 (app, model.ts and model2.ts agree):
  //   A = -2,053.81 (short until Aug 20: the insurance on Aug 28 needs
  //   more than the money and the Aug 20 pay);
  //   L = -2,203.84 (the month is over by 2,203.84).
  //   README §4.2: "When the month is also over, the deeper shortfall is
  //   shown": 2,203.84. D4: How Today's total = min(A, L) = -2,203.84.
  // The app shows short 2,053.81 on both: the shortfall is understated by
  // 150.03.
  const f = load("CUST_howTodayDeeperShortfall");
  const m = { day: "2027-08-06", minute: 480 };
  const { st, n, today } = app(f, m);
  assert.deepEqual(pick(n, ["A", "L"]), { A: -205381, L: -220384 });
  assert.equal(howToday(f, st, m)!.total, -220384, "How Today's total = min(A, L)");
  assert.ok(today.amount <= -220384, `Today shows a shortfall of at least 2,203.84 (shows ${today.amount})`);
});

test("CUST-3: an autopay due on the setup day, ticked the next day and answered 'already in that balance', is paid, not still due (customer #9; README D19 points 4-5, D7)", () => {
  // GBP, UTC. Set up Jul 1 2027 14:10 with 2,290.87. Rent 672.19 on the 1st,
  // autopay; it left the bank at 06:00 on Jul 1, before setup. Setup's D19
  // question about it is left unanswered.
  // Jul 2 07:12: the customer ticks Rent (Jul 1) on Plan and answers the
  // question "Was it already in the balance you gave?" Yes (inBalance).
  // README D19 point 5 (bill unanswered, a later tick) + D7: the tick is the
  // payment, inside the setup balance, so B does not move and the rent is
  // paid: Due 0.
  //   B = 2,290.87; Due = 0; L = corrections 2,963.06 - bills paid 672.19
  //   = 2,290.87 (correction = X - B-(K) = 2,290.87 - (-672.19)).
  //   Check M: B 2,290.87 + Exp 0 = L 2,290.87 + Due 0. ✓
  //   A: P-5 (the user's decision of 2026-12-21; was D23's 13 rents to Aug
  //   2028, -6,447.60): Π = Jul 8 .. Aug 8 holds the Aug 1 rent:
  //   A = 2,290.87 - 672.19 = 1,618.68.
  // The audit read Due 672.19, L 1,618.68, A -7,119.79 for ever. Stage
  // customer-fix-1 traced it to the adapter, not the app: Plan shows this
  // autopay open (sameDayPaid null, so isAutoPaid is false) and its circle
  // saves a tick and asks the D7 question (useBillPayment.togglePaid), but
  // toApp.ts read every autopay tick as "already paid, nothing saved".
  // D19 point 4's re-asking on each open was built by stage
  // customer-fix-2 (SameDayAsker; tests/regressionsCustomerFix2.test.mts
  // CF2-1 replays this customer answering on the next opening instead).
  const f = load("CUST_setupAutopayUnansweredTicked");
  const m = { day: "2027-07-08", minute: 480 };
  const { n } = app(f, m);
  assert.deepEqual(pick(n, ["B", "Due", "L", "A"]), { B: 229087, Due: 0, L: 229087, A: 161868 });
});

test("CUST-10: a later Update balance never moves a late paycheck tick into another month, so protected savings never fall silently (customer #88; README D7, D22, D20 'never silently change historical records', D3)", () => {
  // EUR, New York. Set up May 19 2027 with 5,883.41. Goal 3,520.38. Salary
  // 1,882.32 twice a month (15th, 31st: Nov 30 in November). No bills.
  // Dec 1 07:30: Update balance 5,719.02 (the Nov 30 pay already in it).
  // Dec 3 07:20: the Nov 30 pay is ticked (late). Pay ticked after a balance
  //   for an occurrence due before it: cautiously already inside (D7), money
  //   date = its due day, Nov 30 (D7). result(Nov) = 1,882.32, kept(Nov) =
  //   min(3,520.38, 1,882.32) = 1,882.32 -> S = 1,882.32 (app and both
  //   models agree on Dec 3).
  // Dec 8 07:30: Update balance 5,561.17. D22: an entry inside a balance is
  //   inside every later one; nothing about November changes.
  //   Dec 8 07:59: B = 5,561.17; S = 1,882.32; December Rcv = 0;
  //   A = 5,561.17 - 1,882.32 = 3,678.85 (no bills; pay only adds).
  // The app moves the tick into December at the Dec 8 balance: Rcv(Dec)
  // 1,882.32, S 0, SaveHeld 1,173.46, A 4,387.71: protected savings fall by
  // 1,882.32 with no take-out and A is overstated by 708.86.
  const f = load("CUST_balanceMovesLateTickMonth");
  const m = { day: "2027-12-08", minute: 479 };
  const before = app(f, { day: "2027-12-03", minute: 1439 }).n;
  assert.equal(before.S, 188232, "Dec 3: November kept the saving");
  const { n } = app(f, m);
  assert.deepEqual(pick(n, ["B", "Rcv", "S", "SaveHeld", "A"]), { B: 556117, Rcv: 0, S: 188232, SaveHeld: 0, A: 367885 });
});

test("CUST-9 (reference models): a weekly item has no occurrence before its rhythm's start, even when its first usable day is earlier (customer #161; README A.4.1) - model2.ts disagrees", () => {
  // USD, New York. Set up Sunday Jan 31 2027 19:22 with 5,349.57. Goal
  // 565.06. Side job 127.00 weekly, starting Sunday Feb 7 (template usable
  // from Jan 31). README A.4.1: "A repeating item has no occurrences before
  // its first day": the first occurrence is Feb 7. So nothing is due on
  // Jan 31, January has no pay: SaveM = 0, SaveHeld = 0, L = A = 5,349.57.
  // model.ts and the app give exactly that; model2.ts also counts Jan 31
  // (Feb 7 - 7 days) as an occurrence due on the setup day (pay in
  // question): SaveM 127.00, SaveHeld 127.00, L = A = 5,222.57.
  // 475 of the audit's model disagreements (every one in the first 209
  // customers) come from this reading. model2.ts was put right against
  // README A.4.1 by stage customer-fix-1 (model-changes.md, cf1-1).
  const f = load("CUST_oracle_weeklyBeforeStart");
  const m = { day: "2027-01-31", minute: 1172 };
  const want = { SaveM: 0, SaveHeld: 0, L: 534957, A: 534957, P: "2027-02-07" };
  const keys = Object.keys(want) as (keyof Numbers)[];
  assert.deepEqual(pick(app(f, m).n, keys), want, "app");
  assert.deepEqual(pick(numbersAt(f.scenario, m), keys), want, "model.ts");
  assert.deepEqual(pick(numbersAt2(f.scenario, m), keys), want, "model2.ts");
});

// ---------------------------------------------------------------------------
// PINNED READINGS (app vs both models; README does not settle it)

test("CUST-4 (rule question Q3, decided by P-2 on 2026-12-21): a paycheck ticked late in the next month with the circle, no balance between: it counts in the month it was confirmed, in the app and both models (customer #14; README §8.5 P-2)", () => {
  // JPY, Honolulu. Set up Feb 2 2027 with ¥1,006,954; Salary ¥302,700 twice
  // a month on the 30th and 31st (June: 29th and 30th, MR-47). June 30's
  // pay is ticked on Plan on Jul 3. Jul 6 08:00:
  //   app:    July Rcv 302,700 (dated the day it was confirmed, MR-07/MR-30)
  //   models: July Rcv 0; the pay is June's income, so R = 1,006,954 +
  //           302,700 = 1,309,654.
  // B, L and A are the same either way (L also holds July's two paydays
  // still to come, Exp 605,400: L = 1,309,654 + 605,400 = 1,915,054); only
  // the month split (R vs Rcv, and so kept(m) and S when there is a goal)
  // differs.
  const f = load("CUST_latePayTickNextMonth");
  const m = { day: "2027-07-06", minute: 480 };
  const { n } = app(f, m);
  const a = numbersAt(f.scenario, m);
  const b = numbersAt2(f.scenario, m);
  // P-2 (2026-12-21): with no actual day given and no balance holding it, a
  // tick counts when it was confirmed; the calculators use what the app is
  // told (test-changes.md: the models' figures were Rcv 0, R 1,309,654).
  const want = { Rcv: 302700, R: 1006954, L: 1915054, B: 1309654 };
  assert.deepEqual(pick(n, ["Rcv", "R", "L", "B"]), want, "app");
  assert.deepEqual(pick(a, ["Rcv", "R", "L", "B"]), want, "model.ts");
  assert.deepEqual(pick(b, ["Rcv", "R", "L", "B"]), want, "model2.ts");
});

test("CUST-5 (Q4, decided 2026-12-24): an amount-varies bill entered ahead below its schedule is held at the entered amount, in the app and both models (customer #34; README D10, §8.4 notation; r4-7, r4-8)", () => {
  // USD, Honolulu. Set up Jan 6 2027 with 8,959.82; no pay; Water 429.17 on
  // the 22nd, amount varies. Jan 20 07:05: the bill is entered for Jan 22 at
  // 421.92 (the real bill). Jan 20 08:00:
  //   Due = DueBeforeP = 421.92 (D10: a lower payment settles an
  //   amount-varies bill; §8.4: an item's amount is its tick's). The user's
  //   ruling on Q4 (2026-12-24): once the real amount is known it replaces
  //   the scheduled one (the models held 429.17 before r4-7/r4-8).
  const f = load("CUST_variesAheadLower");
  const m = { day: "2027-01-20", minute: 480 };
  const { n } = app(f, m);
  const a = numbersAt(f.scenario, m);
  const b = numbersAt2(f.scenario, m);
  const want = { Due: 42192, DueBeforeP: 42192, L: 853790 };
  assert.deepEqual(pick(n, ["Due", "DueBeforeP", "L"]), want, "app");
  assert.deepEqual(pick(a, ["Due", "DueBeforeP", "L"]), want, "model.ts");
  assert.deepEqual(pick(b, ["Due", "DueBeforeP", "L"]), want, "model2.ts");
});

test("CUST-6 (Q4, decided 2026-12-24): a paycheck's saving share is capped by its period's bills at the amounts paid, in the app and both models (customer #1; README §3 SaveNow; r4-7, r4-8)", () => {
  // JPY, New York. Goal ¥67,527. Pay ¥346,350 every two weeks; Sep 9 and
  // Sep 23 2027 arrive as ¥361,844 and ¥366,708. Electric (amount varies,
  // autopay, scheduled ¥45,791) is paid ¥38,299 on Sep 26. Sep 28 08:00.
  //   Shares (cumulative rounding): Sep 9 = round(67,527 x 361,844 /
  //   728,552) = 33,538; Sep 23 = 67,527 - 33,538 = 33,989.
  //   Cap of Sep 23 (its period Sep 23 - Oct 6: Electric, Water 20,051,
  //   Gym 27,432, Streaming 55,355, Phone 17,495, Rent 173,504):
  //     with Electric as paid (38,299):      366,708 - 332,136 = 34,572 -> 33,989
  //     with Electric as scheduled (45,791): 366,708 - 339,628 = 27,080 -> 27,080
  //   SaveHeld = 33,538 + 33,989 = 67,527 (the user's ruling on Q4: the
  //   real amount once known; the models gave 60,618 before r4-7/r4-8)
  const f = load("CUST_shareCapPaidAmounts");
  const m = { day: "2027-09-28", minute: 480 };
  const { n } = app(f, m);
  const a = numbersAt(f.scenario, m);
  const b = numbersAt2(f.scenario, m);
  assert.equal(n.SaveHeld, 67527, "app");
  assert.equal(a.SaveHeld, 67527, "model.ts");
  assert.equal(b.SaveHeld, 67527, "model2.ts");
  assert.equal(n.A, a.A, "A: app = model.ts");
  assert.equal(b.A, a.A, "A: model2.ts = model.ts");
});

// ---------------------------------------------------------------------------
// RULE OUTCOMES (app = both models = own ledger)

test("CUST-7 (rule question Q1): the saving Savings shows as held on the last day is not what the month keeps (customer #10; README §3 kept(m))", () => {
  // GBP, New York. Set up Feb 18 2027 with 2,320.93. Goal 400.60. Salary
  // 2,550.12 on the 24th (direct deposit). Bills: Rent 1,231.20 (1st), Gym
  // 233.79 (28th), Streaming 85.05 (23rd, autopay), Internet 230.76 (7th,
  // autopay), Electric 187.52 (15th, autopay, varies). In March the
  // customer spends 244.75 of the amounts Today showed.
  //   Mar 31 23:59: Savings "This month: 400.60 of 400.60" (the Mar 24
  //   share, capped at 2,550.12 - 1,968.32 = 581.80, does not bind).
  //   result(Mar) = 2,550.12 - 1,968.32 (bills paid) - 244.75 = 337.05
  //   kept(Mar) = min(400.60, max(337.05, 0)) = 337.05
  //   Apr 1 00:01: S grows by 337.05; the other 63.55 the customer saw as
  //   held becomes rollover (spendable) without any action.
  const f = load("CUST_heldSavingNotKept");
  const close = app(f, { day: "2027-03-31", minute: 1439 }).n;
  const turn = app(f, { day: "2027-04-01", minute: 1 }).n;
  assert.equal(close.SaveHeld, 40060);
  assert.equal(turn.S - close.S, 33705, "kept(Mar)");
  for (const at of [{ day: "2027-03-31", minute: 1439 }, { day: "2027-04-01", minute: 1 }]) {
    assert.deepEqual(pick(numbersAt(f.scenario, at), ["S", "SaveHeld"]), pick(app(f, at).n, ["S", "SaveHeld"]), "model.ts agrees");
    assert.deepEqual(pick(numbersAt2(f.scenario, at), ["S", "SaveHeld"]), pick(app(f, at).n, ["S", "SaveHeld"]), "model2.ts agrees");
  }
});

test("CUST-8 (rule question Q1): a month can keep more than Savings showed as held, which takes money the allowance had released (customer #13; README §3 kept(m) vs the SaveNow caps)", () => {
  // KWD, New York. Goal 172.409. Pay 719.608 every two weeks (direct
  // deposit; Dec 14 and Dec 28 2027). Car loan 600.678 quarterly on Jan 1
  // (autopay), Internet 46.382 on the 21st. Dec 31 23:59:
  //   SaveHeld 158.753: the Dec 28 share is capped by the bills of its pay
  //   period (the car loan), "bills come before saving" (README §3).
  //   Jan 1 00:01: kept(Dec) = min(172.409, result(Dec)) = 172.409, so S
  //   grows by 172.409: 13.656 more than was held, out of money A treated
  //   as spendable on Dec 31. In the full 12-month history this left the
  //   real bank below card + protected savings on Jan 1 (C1).
  const f = load("CUST_keptAboveHeld");
  const close = app(f, { day: "2027-12-31", minute: 1439 }).n;
  const turn = app(f, { day: "2028-01-01", minute: 1 }).n;
  assert.deepEqual(pick(close, ["SaveM", "SaveHeld", "S", "A"]), { SaveM: 172409, SaveHeld: 158753, S: 172409, A: 3022093 });
  assert.equal(turn.S - close.S, 172409, "kept(Dec) = SaveM");
  assert.equal(turn.S - close.S - close.SaveHeld, 13656, "kept more than was held");
  assert.deepEqual(pick(numbersAt(f.scenario, { day: "2028-01-01", minute: 1 }), ["S", "A"]), pick(turn, ["S", "A"]), "model.ts agrees");
});
