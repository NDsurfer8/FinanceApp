// Regression tests for the daily rollover and everything that shows it:
// the Budget card, past days, the widget's coming days, reminders, savings
// carried between months, and the development sample budget.
// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  monthFigures,
  readingOn,
  shortfallOf,
  spendableToday,
  summarizeMonth,
  toCents,
} from "../src/services/monthSummary";
import { planCorrection } from "../src/services/correction";
import { carryInto } from "../src/services/savings";
import { budgetMessage, budgetStatusOf } from "../src/services/budgetStatus";
import { buildSampleBudget, SAMPLE_GOAL } from "../src/dev/sampleData";

const DEC = 11;
const noon = (day: number, month = DEC, year = 2026) =>
  new Date(year, month, day, 12).getTime();
/** A moment in a day. */
const clock = (day: number, hour = 10, month = DEC, year = 2026) =>
  new Date(year, month, day, hour);

let nextId = 1;
/** An entry dated `date`, saved early that morning unless told otherwise. */
const entry = (
  type: "income" | "expense",
  amount: number,
  date: number,
  extra: any = {}
) => ({
  id: `e${nextId++}`,
  type,
  amount,
  date,
  description: "x",
  userId: "u",
  createdAt: date - 5 * 3600 * 1000,
  ...extra,
});
const spend = (amount: number, day: number, month = DEC, year = 2026, extra: any = {}) =>
  entry("expense", amount, noon(day, month, year), extra);
const repeating = (
  type: "income" | "expense",
  amount: number,
  startDate: number,
  extra: any = {}
) => ({
  id: `r${nextId++}`,
  type,
  amount,
  name: "Item",
  category: "Other",
  frequency: "monthly",
  startDate,
  isActive: true,
  userId: "u",
  ...extra,
});
const near = (actual: number, expected: number, message?: string) =>
  assert.ok(
    Math.abs(actual - expected) < 0.006,
    `${message ?? "amount"}: got ${actual}, expected ${expected}`
  );
const setBalance = (txs: any[], rec: any[], goal: number, now: Date, balance?: number) => {
  const plan = planCorrection({
    transactions: txs,
    recurringTransactions: rec,
    goal,
    now,
    balance,
    uid: "u",
  });
  return [
    ...txs.filter((tx) => !plan.replaced.includes(tx)),
    ...(plan.entry ? [{ ...plan.entry, id: `c${nextId++}` }] : []),
  ];
};
/** A month of 31 days with 3,100 to spend: 100 a day. */
const december = () => [entry("income", 3100, noon(1))];

// ---------------------------------------------------------------------------
// The rules
// ---------------------------------------------------------------------------

test("days of underspending: all of what was not spent is carried into today", () => {
  const txs = [...december(), spend(60, 1), spend(60, 2), spend(60, 3)];
  const { today, left } = monthFigures(txs, [], 0, clock(4));
  near(today!.perDay, 220);
  near(today!.roll!.each, 100);
  near(today!.roll!.rolledOver, 120);
  assert.equal(left, 2920);
  assert.ok(today!.perDay <= left);
});

test("no cap: a long quiet stretch carries over in full, and never more than is left", () => {
  const { today, left } = monthFigures(december(), [], 0, clock(20));
  near(today!.perDay, 2000);
  near(today!.roll!.rolledOver, 1900);
  assert.ok(today!.perDay <= left);
  // The last day has everything that remains, and not a cent more.
  const last = monthFigures(december(), [], 0, clock(31));
  near(last.today!.perDay, 3100);
});

test("days of overspending: what is left is shared over the days that remain", () => {
  const txs = [...december(), spend(150, 1), spend(150, 2), spend(150, 3)];
  const { today } = monthFigures(txs, [], 0, clock(4));
  near(today!.perDay, 2650 / 28);
  assert.equal(today!.roll, null);
});

test("alternating over and under: overs are shared out, unders roll on in full, and it all adds up", () => {
  const txs = [...december(), spend(150, 1), spend(50, 2), spend(150, 3), spend(50, 4)];
  const even = monthFigures(txs, [], 0, clock(5)).today!;
  // The 3rd went over: what was left (2,750) is shared over the 28 days
  // after it. The 4th spent 50 of its share; the rest rolls into today.
  const share = 2750 / 28;
  near(even.perDay, share + (share - 50));
  // Never more than there is: today and the 26 days after it at the lower
  // share use up exactly the 2,700 left.
  near(even.perDay + 26 * share, 2700);
  const after = monthFigures([...txs, spend(40, 5)], [], 0, clock(6)).today!;
  near(after.perDay, share + (share - 50) + (share - 40));
});

test("a quiet day after an overspend rolls over in full", () => {
  // 100 a day, kept to it, then 600 on the 11th: 500 over.
  const kept = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((day) => spend(100, day));
  const txs = [...december(), ...kept, spend(600, 11)];
  const today = monthFigures(txs, [], 0, clock(12)).today!;
  // The 500 is shared over the 20 days left: 25 less each.
  near(today.perDay, 75);
  // Nothing spent on the 12th: all 75 rolls into the 13th, and so on.
  near(monthFigures(txs, [], 0, clock(13)).today!.perDay, 150);
  near(monthFigures(txs, [], 0, clock(14)).today!.perDay, 225);
});

test("a large purchase after saving up uses the rollover, then days return to normal", () => {
  const quiet = december();
  near(monthFigures(quiet, [], 0, clock(10)).today!.perDay, 1000);
  const exact = [...quiet, spend(1000, 10)];
  near(monthFigures(exact, [], 0, clock(10)).today!.left, 0);
  const next = monthFigures(exact, [], 0, clock(11)).today!;
  near(next.perDay, 100);
  assert.equal(next.roll, null);
  // Beyond the rollover: the excess is spread, not taken from one day.
  const beyond = monthFigures([...quiet, spend(1500, 10)], [], 0, clock(11)).today!;
  near(beyond.perDay, 1600 / 21);
});

test("spending exactly today's amount every day uses the month's money exactly", () => {
  let txs = december();
  let total = 0;
  for (let day = 1; day <= 31; day++) {
    const { today } = monthFigures(txs, [], 0, clock(day));
    const amount = toCents(today!.left);
    total += amount;
    txs = [...txs, spend(amount, day)];
  }
  near(total, 3100);
  assert.equal(monthFigures(txs, [], 0, clock(31, 23)).left, 0);
});

test("reconciliation: spent plus left is always the budget, whatever the pattern", () => {
  // A fixed pseudo-random sequence, so the test is the same every run.
  let seed = 12345;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let run = 0; run < 40; run++) {
    const budget = toCents(500 + random() * 5000);
    let txs: any[] = [entry("income", budget, noon(1))];
    let spent = 0;
    for (let day = 1; day <= 31; day++) {
      const before = monthFigures(txs, [], 0, clock(day, 8));
      near(before.left + spent, budget, "left + spent");
      if (!before.today) {
        assert.ok(before.left <= 0);
        continue;
      }
      const { perDay, roll } = before.today;
      assert.ok(perDay >= 0);
      assert.ok(perDay <= before.left + 0.005, "today is never more than is left");
      if (roll) near(roll.each + roll.rolledOver, perDay, "the breakdown adds up");
      if (day === 31) near(perDay, before.left, "the last day has all of it");
      // Nothing, a little, about the amount, or well over.
      const pick = random();
      const amount =
        pick < 0.2 ? 0 : toCents(perDay * (pick < 0.6 ? random() : random() * 2.5));
      if (amount > 0) {
        txs = [...txs, spend(amount, day)];
        spent = toCents(spent + amount);
      }
      const after = monthFigures(txs, [], 0, clock(day, 20));
      near(after.left + spent, budget, "left + spent after spending");
      if (after.today) {
        near(after.today.spentToday, amount);
        near(after.today.left, after.today.perDay - amount);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// Paydays, bills and savings
// ---------------------------------------------------------------------------

test("pay still to come is never spendable: today is held to what is in hand", () => {
  const txs = [entry("income", 500, noon(1))];
  const rec = [repeating("income", 2500, noon(16, 10))];
  const { today, left } = monthFigures(txs, rec, 0, clock(4));
  assert.equal(left, 3000);
  // 500 until the 16th: 33.33 a day, three quiet days carried over.
  near(today!.perDay, (500 / 15) * 4);
  assert.equal(today!.waiting!.inHand, 500);
  assert.ok(today!.perDay <= today!.waiting!.inHand);
  // Rollover cannot reach into the pay that has not arrived.
  const eve = monthFigures(txs, rec, 0, clock(15)).today!;
  near(eve.perDay, 500);
  assert.equal(eve.waiting!.inHand, 500);
});

test("payday arriving: the month's amount applies from that day, rollover intact", () => {
  const txs = [entry("income", 1500, noon(1)), spend(50, 1), spend(50, 2)];
  const rec = [repeating("income", 1500, noon(16, 10))];
  const before = monthFigures(txs, rec, 0, clock(15)).today!;
  assert.ok(before.waiting);
  assert.ok(before.perDay <= before.waiting!.inHand + 0.005);
  const payday = monthFigures(txs, rec, 0, clock(16));
  // Protection runs past month end (D2): until the Jan 16 pay.
  assert.equal(payday.today!.waiting!.until, new Date(2027, 0, 16).getTime());
  // D13 (README 5.1): the first run (Dec 1-15) had to make the 3,000 last
  // to the day before Jan 16 (its horizon): 3,000 / 46 a day, so the day
  // before payday had (3000 / 46) * 15 - 100 left (100 spent). It carries
  // in whole; the rest of the 2,900 in hand, with the Jan 16 pay, must last
  // the 62 days to Feb 15 (the new horizon): (4,400 - carried) / 62.
  const carriedIn = (3000 / 46) * 15 - 100;
  near(payday.today!.perDay, carriedIn + (4400 - carriedIn) / 62);
  assert.ok(payday.today!.perDay <= payday.left);
});

test("delayed income: pay moved to a later day stays out of today's amount until then", () => {
  const txs = [entry("income", 1000, noon(1))];
  const onTime = [repeating("income", 2000, noon(16, 10))];
  const late = [repeating("income", 2000, noon(23, 10))];
  const a = monthFigures(txs, onTime, 0, clock(18));
  const b = monthFigures(txs, late, 0, clock(18));
  assert.equal(a.left, b.left);
  // Protection runs past month end (D2): until the Jan 16 pay.
  assert.equal(a.today!.waiting!.until, new Date(2027, 0, 16).getTime());
  assert.ok(b.today!.waiting);
  assert.equal(b.today!.waiting!.inHand, 1000);
  assert.ok(b.today!.perDay <= 1000);
  assert.ok(b.today!.perDay < a.today!.perDay);
});

test("a bill paid early or late is counted once, and today's amount does not move", () => {
  const txs = december();
  const bill = repeating("expense", 310, noon(20, 10));
  const paid = (day: number) =>
    entry("expense", 310, noon(day), { recurringTransactionId: bill.id, paidByCheck: true });
  const unpaid = monthFigures(txs, [bill], 0, clock(10));
  assert.equal(unpaid.left, 2790);
  const early = monthFigures([...txs, paid(5)], [bill], 0, clock(10));
  assert.equal(early.left, 2790);
  near(early.today!.perDay, unpaid.today!.perDay);
  // Overdue and still not ticked on the 25th: owed, so still kept back.
  const overdue = monthFigures(txs, [bill], 0, clock(25));
  assert.equal(overdue.left, 2790);
  const late = monthFigures([...txs, paid(25)], [bill], 0, clock(25));
  assert.equal(late.left, 2790);
  near(late.today!.perDay, overdue.today!.perDay);
});

test("a bill due before payday is held back from the money in hand", () => {
  const txs = [entry("income", 1000, noon(1))];
  const rec = [
    repeating("income", 2000, noon(16, 10)),
    repeating("expense", 400, noon(10, 10)),
  ];
  const { today } = monthFigures(txs, rec, 0, clock(2));
  assert.equal(today!.waiting!.inHand, 600);
  assert.ok(today!.perDay <= 600);
});

test("the monthly saving is kept back once, and changing it re-bases the rollover", () => {
  const txs = [...december(), spend(60, 1), spend(60, 2), spend(60, 3)];
  const none = monthFigures(txs, [], 0, clock(4));
  const some = monthFigures(txs, [], 310, clock(4));
  assert.equal(some.saving, 310);
  assert.equal(none.left - some.left, 310);
  // 90 a day instead of 100; the same 180 spent.
  near(some.today!.perDay, 90 * 4 - 180);
  assert.ok(some.today!.perDay <= some.left);
  // A bigger saving never makes today bigger.
  const more = monthFigures(txs, [], 620, clock(4));
  assert.ok(more.today!.perDay < some.today!.perDay);
  // A saving larger than the month can give: nothing to spend, not a
  // made-up amount.
  const tooMuch = monthFigures(txs, [], 5000, clock(4));
  assert.equal(tooMuch.today, null);
  assert.ok(tooMuch.left < 0);
});

// ---------------------------------------------------------------------------
// Corrections
// ---------------------------------------------------------------------------

test("a lower balance takes what rolled over first, and shares the rest of the shortfall over the days left", () => {
  const txs = [...december(), spend(60, 1), spend(60, 2), spend(60, 3)];
  near(monthFigures(txs, [], 0, clock(4)).today!.perDay, 220);
  const corrected = setBalance(txs, [], 0, clock(4), 2000);
  const at4 = monthFigures(corrected, [], 0, clock(4, 11));
  assert.equal(at4.left, 2000);
  near(at4.today!.perDay, 2000 / 28);
  assert.equal(at4.today!.roll, null);
  // From there it rolls over again as usual.
  const at6 = monthFigures(corrected, [], 0, clock(6)).today!;
  near(at6.perDay, (2000 / 28) * 3);
  near(at6.roll!.rolledOver, (2000 / 28) * 2);
});

test("replacing or removing a correction recalculates from the entries", () => {
  const txs = [...december(), spend(60, 1), spend(60, 2), spend(60, 3)];
  const first = setBalance(txs, [], 0, clock(4), 2000);
  const second = setBalance(first, [], 0, clock(4, 12), 2500);
  assert.equal(second.filter((tx) => tx.isAdjustment).length, 1);
  const replaced = monthFigures(second, [], 0, clock(4, 13));
  assert.equal(replaced.left, 2500);
  near(replaced.today!.perDay, 2500 / 28);
  const reset = setBalance(second, [], 0, clock(4, 14));
  assert.equal(reset.filter((tx) => tx.isAdjustment).length, 0);
  const back = monthFigures(reset, [], 0, clock(4, 15));
  assert.equal(back.left, 2920);
  near(back.today!.perDay, 220);
});

// ---------------------------------------------------------------------------
// Starting, editing and deleting
// ---------------------------------------------------------------------------

test("starting mid-month: no rollover is credited for days before the app was used", () => {
  const made = { createdAt: clock(15, 9).getTime() };
  const txs = [entry("income", 3400, noon(1), made)];
  const first = monthFigures(txs, [], 0, clock(15)).today!;
  near(first.perDay, 200);
  assert.equal(first.roll, null);
  const third = monthFigures(txs, [], 0, clock(17)).today!;
  near(third.perDay, 600);
  near(third.roll!.rolledOver, 400);
});

test("editing a past day's spending changes today's carry-over by the same amount", () => {
  const groceries = spend(60, 2);
  const txs = [...december(), groceries];
  near(monthFigures(txs, [], 0, clock(5)).today!.perDay, 440);
  const edited = txs.map((tx) => (tx === groceries ? { ...tx, amount: 90 } : tx));
  near(monthFigures(edited, [], 0, clock(5)).today!.perDay, 410);
  // An expense entered today for an earlier day counts on that day.
  const backdated = [...txs, spend(25, 3, DEC, 2026, { createdAt: clock(5, 9).getTime() })];
  const now = monthFigures(backdated, [], 0, clock(5));
  near(now.today!.perDay, 415);
  near(now.today!.spentToday, 0);
});

test("deleting a transaction gives the money back, today or on a past day", () => {
  const past = spend(80, 2);
  const todays = spend(30, 5);
  const txs = [...december(), past, todays];
  const before = monthFigures(txs, [], 0, clock(5)).today!;
  near(before.perDay, 420);
  near(before.left, 390);
  const withoutToday = monthFigures(txs.filter((tx) => tx !== todays), [], 0, clock(5)).today!;
  near(withoutToday.left, 420);
  const withoutPast = monthFigures(txs.filter((tx) => tx !== past), [], 0, clock(5)).today!;
  near(withoutPast.perDay, 500);
  near(withoutPast.left, 470);
});

// ---------------------------------------------------------------------------
// Months, years, calendars and clocks
// ---------------------------------------------------------------------------

test("a new month starts afresh: nothing is rolled over from the month before", () => {
  const pay = repeating("income", 3100, noon(1, 10));
  const txs = [spend(40, 30), spend(10, 31)];
  const december31 = monthFigures(txs, [pay], 0, clock(31));
  // D13 (README 5.1): counted from the 30th, the 3,100 with January's pay
  // must last to Jan 31 (the horizon): 6,200 / 33 a day; the 30th spent 40
  // of its share, the rest rolled into the 31st.
  near(december31.today!.perDay, 2 * (6200 / 33) - 40);
  const january1 = monthFigures(txs, [pay], 0, clock(1, 10, 0, 2027));
  assert.equal(january1.left, 3100);
  near(january1.today!.perDay, 100);
  assert.equal(january1.today!.roll, null);
});

test("month end and year end: leftovers become savings only once the month is over", () => {
  const pay = repeating("income", 3000, noon(1, 9));
  const rent = repeating("expense", 1000, noon(3, 9));
  const txs = [
    entry("income", 3000, noon(1, 10), { recurringTransactionId: pay.id }),
    spend(500, 10, 10),
    entry("income", 3000, noon(1), { recurringTransactionId: pay.id }),
    spend(700, 10),
  ];
  const rec = [pay, rent];
  const nov = 2026 * 12 + 10;
  const dec = nov + 1;
  const jan = dec + 1;
  // In December: November's 2,500 is carried, December's is still a plan.
  // (Each month's rent was never ticked: it is still owed, not spent then,
  // D8; it stays Due in the months after.)
  assert.equal(carryInto(txs, rec, nov, dec, clock(20)), 2500);
  assert.equal(carryInto(txs, rec, nov, jan, clock(20)), 2500);
  // In January (a new year): December's 2,300 has joined it, once.
  const newYear = clock(2, 10, 0, 2027);
  assert.equal(carryInto(txs, rec, nov, jan, newYear), 4800);
  assert.equal(carryInto(txs, rec, nov, jan + 1, newYear), 4800);
  // Counting from December leaves November out; off means nothing.
  assert.equal(carryInto(txs, rec, dec, jan, newYear), 2300);
  assert.equal(carryInto(txs, rec, null, jan, newYear), 0);
});

test("savings: the monthly saving is not added twice, and debts are not savings", () => {
  const txs = [entry("income", 3000, noon(1, 10)), spend(2000, 10, 10)];
  const nov = 2026 * 12 + 10;
  // Whatever the saving goal was, November left 1,000: the saving is part
  // of it, not on top of it.
  assert.equal(carryInto(txs, [], nov, nov + 1, clock(5)), 1000);
  // A bill from that month never ticked as paid is still owed: not spent
  // in November, but Due in December (D8).
  const bill = repeating("expense", 400, noon(20, 9));
  assert.equal(carryInto(txs, [bill], nov, nov + 1, clock(5)), 1000);
  assert.ok(
    summarizeMonth(txs, [bill], 2026, 11).expenses.some((tx: any) => tx.carriedDue && tx.amount === 400),
    "November's unpaid 400 is owed in December"
  );
  // An overspent month carries over as a negative amount, not as zero.
  const over = [entry("income", 1000, noon(1, 10)), spend(1250, 10, 10)];
  assert.equal(carryInto(over, [], nov, nov + 1, clock(5)), -250);
  // A month nobody tracked adds nothing, even with repeating income.
  const pay = repeating("income", 3000, noon(1, 8));
  assert.equal(carryInto([], [pay], nov - 1, nov + 1, clock(5)), 0);
});

test("February, and February in a leap year", () => {
  const feb = (year: number, days: number) => {
    const txs = [entry("income", days * 100, noon(1, 1, year))];
    const mid = monthFigures(txs, [], 0, clock(10, 10, 1, year)).today!;
    near(mid.perDay, 1000);
    const last = monthFigures(txs, [], 0, clock(days, 10, 1, year));
    near(last.today!.perDay, days * 100);
    assert.equal(last.left, days * 100);
  };
  feb(2027, 28);
  feb(2028, 29);
  // The 29th exists only in the leap year, and is that month's last day.
  const txs = [entry("income", 2900, noon(1, 1, 2028)), spend(2800, 28, 1, 2028)];
  near(monthFigures(txs, [], 0, clock(29, 10, 1, 2028)).today!.perDay, 100);
});

test("time zones and daylight saving: the same days give the same amounts", () => {
  const original = process.env.TZ;
  const run = (zone: string) => {
    process.env.TZ = zone;
    // March 2026 and November 2026 both change the clocks in New York.
    return [2, 10].map((month) => {
      const txs = [
        entry("income", 3100, noon(1, month)),
        spend(60, 3, month),
        spend(20, 7, month),
        spend(130, 8, month),
      ];
      return [5, 9, 20, 30].map((day) => {
        const { today, left } = monthFigures(txs, [], 0, clock(day, 10, month));
        return [toCents(today!.perDay), left];
      });
    });
  };
  try {
    const zones = ["UTC", "America/New_York", "Pacific/Auckland", "Asia/Kolkata", "Pacific/Honolulu"];
    const results = zones.map(run);
    results.forEach((result) => assert.deepEqual(result, results[0]));
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test("travelling: entries keep their totals; nothing is lost or counted twice", () => {
  const original = process.env.TZ;
  try {
    process.env.TZ = "America/Los_Angeles";
    const txs = [entry("income", 3100, noon(1)), spend(60, 5), spend(45, 6), spend(80, 7)];
    const home = monthFigures(txs, [], 0, clock(9));
    // The same saved entries, read after flying east and west.
    for (const zone of ["America/New_York", "Europe/London", "Asia/Tokyo", "Pacific/Honolulu"]) {
      process.env.TZ = zone;
      const away = monthFigures(txs, [], 0, new Date(2026, DEC, 9, 10));
      assert.equal(away.left, home.left, zone);
      assert.equal(away.month.spent, home.month.spent, zone);
      assert.ok(away.today!.perDay <= away.left, zone);
      // Within eleven hours of home, every entry is still on its own day.
      if (zone !== "Asia/Tokyo") near(away.today!.perDay, home.today!.perDay, zone);
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test("currency rounding: awkward amounts never create or lose a cent", () => {
  let txs: any[] = [entry("income", 1000, noon(1))];
  let spent = 0;
  for (let day = 1; day <= 31; day++) {
    const { today, left } = monthFigures(txs, [], 0, clock(day));
    near(left + spent, 1000);
    assert.equal(left, toCents(left));
    assert.ok(today!.perDay <= left + 0.005);
    const amount = [0.1, 0.2, 33.33, 0.07, 19.99, 1.005][day % 6];
    txs = [...txs, spend(amount, day)];
    // A typed amount is rounded once, when entered (README §2.1, MR-37).
    spent += toCents(amount);
  }
  // A third of a cent a day cannot add up to money that is not there.
  const thirds = monthFigures([entry("income", 100, noon(1))], [], 0, clock(31));
  near(thirds.today!.perDay, 100);
});

// ---------------------------------------------------------------------------
// One engine everywhere
// ---------------------------------------------------------------------------

const busyMonth = () => {
  const pay = repeating("income", 1500, noon(16, 10));
  const rent = repeating("expense", 600, noon(3, 10));
  const txs = [
    entry("income", 1500, noon(1)),
    entry("expense", 600, noon(3), { recurringTransactionId: rent.id }),
  ];
  return { txs, rec: [pay, rent] };
};

test("past days: each shows the amount it really had, rollover included", () => {
  const { txs: start, rec } = busyMonth();
  const amounts = [20, 0, 95, 10, 0, 0, 140, 35, 60, 0, 12, 48, 0, 77, 30, 0, 220, 15, 0, 64];
  let txs = start;
  const seen: { day: number; perDay: number; spent: number; rolled: number }[] = [];
  amounts.forEach((amount, index) => {
    const day = index + 1;
    if (amount > 0) txs = [...txs, spend(amount, day)];
    // What the card showed that evening.
    const { today } = monthFigures(txs, rec, 300, clock(day, 21));
    seen.push({
      day,
      perDay: today!.perDay,
      spent: today!.spentToday,
      rolled: today!.roll ? today!.roll.rolledOver : 0,
    });
  });
  // Looking back from the 21st, every day reads as it did then.
  const now = monthFigures(txs, rec, 300, clock(21));
  seen.forEach(({ day, perDay, spent, rolled }) => {
    // With the months after this one, as the card has them (D2).
    const then = readingOn(now.month.income, now.month.expenses, now.left, new Date(2026, DEC, day), false, now.saving, 0, now.later);
    near(then.allowance, perDay, `allowance on the ${day}th`);
    near(then.spent, spent, `spent on the ${day}th`);
    near(then.rolledOver, rolled, `carried into the ${day}th`);
    assert.equal(then.logged, spent > 0);
  });
});

test("past days: a correction made later does not rewrite the days before it", () => {
  const txs = [...december(), spend(60, 1), spend(60, 2), spend(60, 3)];
  const third = monthFigures(txs, [], 0, clock(3, 21)).today!;
  const corrected = setBalance(txs, [], 0, clock(6), 2000);
  const now = monthFigures(corrected, [], 0, clock(8));
  const then = readingOn(now.month.income, now.month.expenses, now.left, new Date(2026, DEC, 3));
  near(then.allowance, third.perDay);
  near(then.spent, 60);
});

test("the widget's coming days: never more than is left, all of it by the last day", () => {
  const { txs: start, rec } = busyMonth();
  const txs = [...start, spend(40, 4), spend(15, 5), spend(90, 6)];
  const now = clock(7);
  const { month, left, saving, today, later } = monthFigures(txs, rec, 300, now);
  // Today's entry is the card's own figure.
  assert.deepEqual(spendableToday(month.income, month.expenses, left, now, false, saving, 0, later), today);
  let previous = 0;
  for (let day = 7; day <= 31; day++) {
    const at = day === 7 ? now : new Date(2026, DEC, day);
    const reading = spendableToday(month.income, month.expenses, left, at, false, saving, 0, later)!;
    assert.ok(reading.perDay <= left + 0.005, `day ${day}`);
    if (reading.waiting) assert.ok(reading.perDay <= reading.waiting.inHand + 0.005, `day ${day}`);
    // With nothing more spent, each day is at least the one before.
    if (day !== 16) assert.ok(reading.perDay >= previous - 0.005, `day ${day}`);
    previous = reading.perDay;
    // D2 (MR-04): the last pay run is shared to the day before January's
    // pay, across the 1st; Dec 31 never offers the whole month's leftover.
    if (day === 31) {
      assert.equal(reading.waiting!.until, new Date(2027, 0, 16).getTime());
      assert.ok(reading.perDay < left, `day 31: ${reading.perDay} of ${left}`);
    }
  }
});

test("reminders say the same numbers as the Budget card", () => {
  const { txs: start, rec } = busyMonth();
  const txs = [...start, spend(40, 4), spend(15, 5), spend(22.5, 7)];
  const now = clock(7, 18);
  const card = monthFigures(txs, rec, 300, now);
  const status = budgetStatusOf(txs, rec, 300, now);
  assert.equal(status.remainingBudget, card.left);
  near(status.todayAmount, card.today!.left);
  assert.equal(status.totalIncome, 3000);
  assert.equal(status.totalExpenses, card.month.spent);
  assert.equal(status.daysLeft, 24);
  const words = budgetMessage("monthly", status);
  // Pay is still to come here, so the reminder speaks of what is in hand.
  assert.equal(status.untilPayday!.amount, card.today!.waiting!.inHand);
  assert.ok(words.body.includes(`$${card.today!.waiting!.inHand.toFixed(2)} to last until Dec 16`));
  assert.ok(!words.body.includes("left this month"));
  assert.ok(words.body.includes(`$${status.todayAmount.toFixed(2)}`));
  // Over today's amount: the reminder says 0, never a negative allowance.
  const over = budgetStatusOf([...txs, spend(500, 7)], rec, 300, now);
  assert.equal(over.todayAmount, 0);
  // A correction is neither income nor spending in what reminders report.
  const corrected = setBalance(txs, rec, 300, now, 400);
  const after = budgetStatusOf(corrected, rec, 300, now);
  assert.equal(after.totalIncome, 3000);
  assert.equal(after.totalExpenses, status.totalExpenses);
});

test("a month that is over is said the same way everywhere", () => {
  // Over even without the saving: the overspend alone, not plus the saving.
  assert.deepEqual(shortfallOf(-350, 300), { intoSavings: false, amount: 50 });
  // Only part of the saving used: into the saving by that much.
  assert.deepEqual(shortfallOf(-50, 300), { intoSavings: true, amount: 50 });
  assert.deepEqual(shortfallOf(-80, 0), { intoSavings: false, amount: 80 });
  assert.equal(shortfallOf(0, 300), null);

  const txs = [entry("income", 2000, noon(1)), spend(2050, 5)];
  const now = clock(9);
  // Reminder: never "left". The month's plan (L −350) is "over by 50", the
  // overspend alone. Round 4 decision 3 (the user's, 2026-12-24): the 300
  // saving is not let go because of the overspend: it stays held in the
  // money until payday too (A = −50 − 300 = −350), so the deeper shortfall,
  // short 350 until the planning period's end (Jan 9), is what is said
  // (README §4.2: "When the month is also over, the deeper shortfall is
  // shown"). Before round 4 the saving was let go and "$50.00 over" was said.
  const over = budgetStatusOf(txs, [], 300, now);
  assert.equal(over.remainingBudget, -350);
  assert.deepEqual(over.shortfall, { intoSavings: false, amount: 50 });
  for (const kind of ["urgent", "weekly", "monthly"] as const) {
    const said = budgetMessage(kind, over).body;
    assert.ok(said.includes("$350.00 short until Jan 9"), said);
    assert.ok(!said.includes("left"), said);
  }
  const into = budgetStatusOf([entry("income", 2000, noon(1)), spend(1750, 5)], [], 300, now);
  assert.ok(budgetMessage("monthly", into).body.includes("used $50.00 of this month’s saving"));
  // The balance screen's preview: the same figure and wording as the card.
  const bill = repeating("expense", 1500, noon(20, 10));
  const plan = planCorrection({
    transactions: [],
    recurringTransactions: [bill],
    goal: 200,
    now,
    balance: 1200,
    uid: "u",
  });
  // No repeating pay: A over the planning period (P-5, the user's decision
  // of 2026-12-21; was D23's 13 bills to Jan 2028, −18,300 "short until
  // Jan 1"). Π = Dec 9 .. Jan 9 holds the Dec 20 bill only: A = 1,200 −
  // 1,500 = −300, the month's −300: over by 300, said the same way as the card.
  assert.equal(plan.result, -300);
  assert.equal(plan.intoSavings, false);
  assert.equal(plan.saving, 0);
  // Its rows still add up to the result shown (nothing held for later months).
  assert.equal(plan.ahead, 0);
  assert.equal(1200 + plan.toCome - plan.bills - plan.saving - plan.ahead, plan.result);
});

test("the balance preview shows the deeper shortfall when the month is over and the money runs short before payday (D23)", () => {
  const now = clock(7);
  const txs = [entry("income", 2000, noon(6)), spend(240, 6)];
  const rec = [
    repeating("income", 600, noon(16, 10)),
    repeating("expense", 1500, noon(20, 10), { autoPay: true }),
    repeating("expense", 1400, noon(18, 10), { autoPay: true }),
  ];
  const plan = planCorrection({
    transactions: txs,
    recurringTransactions: rec,
    goal: 200,
    now,
    balance: 100,
    uid: "u",
  });
  const card = monthFigures([...txs, { ...plan.entry, id: "c" }], rec, 200, now);
  // The month is over by 2,200 (L = -2,400 with the 200 saving).
  assert.ok(card.left < 0);
  assert.equal(shortfallOf(card.left, card.saving)!.amount, 2200);
  // D23 (README §4.2): pay of 600 a month against 2,900 of bills falls
  // 2,300 a month, so the window runs to the cap (Jan 6, 2028): from the 100
  // in the bank, 13 months x 2,300 = 29,900 is held (Ahead), A = -29,800.
  // Round 4 decision 3 (the user's, 2026-12-24): the saving share of the
  // 2,000 received, 200 x 2,000 / 2,600 = 153.85 (the Dec 16 pay of 600
  // has the rest), is kept though no money covers it: A = -29,800 - 153.85
  // = -29,953.85: short 29,953.85 until Dec 16 (P). That is deeper than
  // "over by 2,200", and "when the month is also over, the deeper shortfall
  // is shown" (§4.2): Today and the balance preview both show it.
  assert.equal(card.today!.waiting!.short, 29953.85);
  assert.equal(card.today!.waiting!.until, new Date(2026, DEC, 16).getTime());
  assert.equal(plan.until, noon(16), "the preview's 'until' is the same day (Dec 16)");
  assert.equal(plan.result, -29953.85);
});

test("waiting for pay: a refund or a late tick does not wipe what was carried over", () => {
  const rec = [repeating("income", 1000, noon(15, 10))];
  const txs = [entry("income", 1000, noon(1))];
  const quiet = monthFigures(txs, rec, 0, clock(10)).today!;
  const refunded = monthFigures([...txs, entry("income", 20, noon(10))], rec, 0, clock(10)).today!;
  assert.ok(refunded.perDay >= quiet.perDay, `${refunded.perDay} < ${quiet.perDay}`);
  assert.ok(refunded.perDay <= refunded.waiting!.inHand + 0.005);

  // A pay whose day has passed counts as received; ticking it today
  // changes nothing about the money, so nothing about today.
  const first = repeating("income", 1000, noon(1, 10));
  const spentEarly = [spend(10, 1)];
  const unticked = monthFigures(spentEarly, [first, ...rec], 0, clock(10)).today!;
  const ticked = monthFigures(
    // As the app saves a tick: the day ticked, and the day it was due.
    [...spentEarly, entry("income", 1000, noon(10), { recurringTransactionId: first.id, paidByCheck: true, scheduledFor: noon(1) })],
    [first, ...rec],
    0,
    clock(10)
  ).today!;
  near(ticked.perDay, unticked.perDay);
});

test("rollover while waiting for pay, with real spending and a bill due first", () => {
  const rec = [
    repeating("income", 2000, noon(16, 10)),
    repeating("expense", 300, noon(10, 10)),
  ];
  // 1,500 received, 300 due before payday: 1,200 over 15 days, 80 a day.
  const txs = [entry("income", 1500, noon(1)), spend(50, 1), spend(20, 2), spend(140, 3)];
  const day4 = monthFigures(txs, rec, 0, clock(4)).today!;
  assert.equal(day4.basis.kind, "hand");
  // D13 (README 5.1): the share checks every deadline to the horizon (Jan
  // 16), so with January's 300 bill the 2,900 must last 46 days: 63.04 a
  // day. The 3rd's 140 passed its 119.13, so the 4th re-spreads what is
  // left kindly (rho = 0): 2,690 over the 43 days to Jan 15 = 62.56, and
  // nothing rolls over.
  near(day4.perDay, 2690 / 43);
  assert.equal(day4.roll, null);
  assert.equal(day4.waiting!.inHand, 990);
  // A day well over: no rollover, what is in hand is spread to payday.
  const over = monthFigures([...txs, spend(400, 4)], rec, 0, clock(5)).today!;
  near(over.perDay, (1200 - 610) / 11);
  assert.equal(over.roll, null);
});

test("an entry made ahead for a later day does not move the start of the count", () => {
  const pay = repeating("income", 3100, noon(1, 10));
  const ahead = spend(100, 20, DEC, 2026, { createdAt: clock(3, 9).getTime() });
  const txs = [ahead, spend(10, 10)];
  const before = monthFigures(txs, [pay], 0, clock(19)).today!;
  const onTheDay = monthFigures(txs, [pay], 0, clock(20, 8)).today!;
  // Its day arriving is no windfall: after the planned 100 itself, today
  // has at most one more day's share than yesterday had.
  near(onTheDay.spentToday, 100);
  assert.ok(onTheDay.left <= before.perDay + onTheDay.roll!.each + 0.005);
  assert.ok(onTheDay.perDay <= monthFigures(txs, [pay], 0, clock(20, 8)).left + 100 + 0.005);
});

test("pay every two weeks: never spendable before it arrives", () => {
  // Fridays: 4 and 18 December 2026.
  const pay = repeating("income", 1200, noon(4), { everyDays: 14 });
  const txs = [entry("income", 1200, noon(4), { recurringTransactionId: pay.id, occurrenceKey: "2026-12-04" })];
  for (let day = 4; day <= 31; day++) {
    const { today, left, month } = monthFigures(txs, [pay], 0, clock(day));
    assert.equal(month.earned, 2400);
    assert.equal(left, 2400);
    // Protection runs past month end (D2): there is always a next payday.
    assert.ok(today!.waiting, `day ${day}`);
    if (day < 18) assert.ok(today!.perDay <= 1200 + 0.005, `day ${day}`);
    assert.ok(today!.perDay <= left + 0.005);
  }
});

test("the same month in another year is another month", () => {
  const txs = [entry("income", 3100, noon(1)), spend(500, 5, DEC, 2025), entry("income", 900, noon(1, DEC, 2025))];
  const { left, month } = monthFigures(txs, [], 0, clock(9));
  assert.equal(left, 3100);
  assert.equal(month.spent, 0);
});

test("a typed balance includes earlier savings: they are not counted twice", () => {
  const nov = 2026 * 12 + 10;
  const oct = nov - 1;
  // October left 500. November: 3,000 in, 2,000 out. The bank shows 1,500.
  const txs = [
    entry("income", 2500, noon(1, 9)),
    spend(2000, 10, 9),
    entry("income", 3000, noon(1, 10)),
    spend(2000, 10, 10),
  ];
  const now = clock(20, 10, 10);
  const carried = carryInto(txs, [], oct, nov, now);
  assert.equal(carried, 500);
  const plan = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now, balance: 1500, carried, uid: "u" });
  // The entries already account for all of it: nothing to correct.
  assert.equal(plan.entry, null);
  assert.equal(plan.result, 1000);
  assert.equal(1500 - plan.carried + plan.toCome - plan.bills - plan.saving, plan.result);
  // So December's savings are the real 1,500, not 2,000.
  assert.equal(carryInto(txs, [], oct, nov + 1, clock(5)), 1500);

  // 200 really is missing: only that is corrected.
  const short = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now, balance: 1300, carried, uid: "u" });
  assert.equal(short.entry.type, "expense");
  assert.equal(short.entry.amount, 200);
  assert.equal(short.result, 800);

  // Earlier months overspent by 300: the bank shows that much less. The
  // entries already explain it (nothing to correct), and the month has
  // only the 700 the bank holds to spend, never 1,000.
  const behind = planCorrection({ transactions: txs.slice(2), recurringTransactions: [], goal: 0, now, balance: 700, carried: -300, uid: "u" });
  assert.equal(behind.entry, null);
  assert.equal(behind.result, 700);
});

test("a budget already in use: quiet first days of a new month carry over", () => {
  const pay = repeating("income", 3100, noon(1, 10), { createdAt: noon(1, 10) });
  // Kept since November; nothing entered yet in January.
  const txs = [spend(40, 12)];
  const fifth = monthFigures(txs, [pay], 0, clock(5, 10, 0, 2027)).today!;
  near(fifth.perDay, 500);
  near(fifth.roll!.rolledOver, 400);
  // A first expense on the 5th does not restart the count.
  const after = monthFigures([...txs, spend(30, 5, 0, 2027)], [pay], 0, clock(6, 10, 0, 2027)).today!;
  near(after.perDay, 600 - 30);
  // Someone who starts in the middle of a month still gets no credit for
  // the days before (see "starting mid-month").
  const fresh = repeating("income", 3100, noon(1), { createdAt: clock(15, 9).getTime() });
  const first = monthFigures([], [fresh], 0, clock(15, 10)).today!;
  // D13 (README 5.1): the 3,100 with January's pay must last to Jan 31 (the
  // horizon): 6,200 over the 48 days from the 15th.
  near(first.perDay, 6200 / 48);
  assert.equal(first.roll, null);
});

// ---------------------------------------------------------------------------
// The development sample budget
// ---------------------------------------------------------------------------

test("the sample budget is a sound month on any day it is opened", () => {
  const days: [number, number, number][] = [
    [2026, 11, 1], [2026, 11, 9], [2026, 11, 15], [2026, 11, 16], [2026, 11, 19],
    [2026, 11, 31], [2027, 0, 1], [2027, 1, 28], [2028, 1, 29], [2027, 2, 31],
  ];
  for (const [year, month, day] of days) {
    const now = new Date(year, month, day, 14);
    const { transactions, recurringTransactions } = buildSampleBudget(now, "sample");
    const ids = [...transactions, ...recurringTransactions].map((item) => item.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(transactions.every((tx) => tx.date <= now.getTime() && tx.userId === "sample"));
    const card = monthFigures(transactions, recurringTransactions, SAMPLE_GOAL, now);
    const label = `${year}-${month + 1}-${day}`;
    assert.equal(card.saving, SAMPLE_GOAL, label);
    assert.equal(card.month.earned, 4200, label);
    // Money moved into the jar comes off what is left, but is not spending.
    const jar = transactions
      .filter((tx) => tx.toSavings && new Date(tx.date).getMonth() === month)
      .reduce((total, tx) => total + tx.amount, 0);
    near(card.left, 4200 - card.month.spent - SAMPLE_GOAL - jar, label);
    assert.ok(card.today, label);
    // Today's amount is never more than the month still had this morning.
    assert.ok(card.today!.perDay <= card.left + card.today!.spentToday + 0.005, label);
    // Protection runs past month end (D2): there is always a next payday.
    assert.ok(card.today!.waiting, label);
    near(card.today!.spentToday, 4.75, label);
    // Last month is finished, so its leftover is real savings.
    const thisMonth = year * 12 + month;
    assert.ok(carryInto(transactions, recurringTransactions, thisMonth - 1, thisMonth, now) > 0, label);
  }
});

test("payday never shows less than the day before had left (savings or not)", () => {
  // The sample: paid the 1st and the 16th, mostly underspending, so days
  // roll over. Seen on the 15th and 16th, with nothing spent in between.
  for (const [year, month] of [[2026, 11], [2027, 0], [2027, 5]]) {
    const { transactions, recurringTransactions } = buildSampleBudget(new Date(year, month, 14, 16), "sample");
    const thisMonth = year * 12 + month;
    for (const withSavings of [true, false]) {
      const at = (day: number) => {
        const now = new Date(year, month, day, 12);
        const carried = withSavings ? carryInto(transactions, recurringTransactions, thisMonth - 1, thisMonth, now) : 0;
        return monthFigures(transactions, recurringTransactions, SAMPLE_GOAL, now, carried).today!;
      };
      const label = `${year}-${month + 1} ${withSavings ? "with" : "without"} savings`;
      assert.ok(at(16).perDay >= at(15).left - 0.005, label);
    }
  }
});

// ---------------------------------------------------------------------------
// The monthly saving
// ---------------------------------------------------------------------------

test("a monthly saving lowers today's amount, paid monthly or every two weeks", () => {
  const every2Weeks = repeating("income", 3000, noon(10), { frequency: undefined, everyDays: 14 });
  const monthly = repeating("income", 3000, noon(1));
  const rent = repeating("expense", 1200, noon(10));
  const now = clock(10, 12);
  for (const pay of [every2Weeks, monthly]) {
    const without = monthFigures([], [pay, rent], 0, now).today!;
    const withSaving = monthFigures([], [pay, rent], 200, now).today!;
    assert.ok(withSaving.perDay < without.perDay - 0.005, `${pay.everyDays ? "every 2 weeks" : "monthly"}`);
  }
  // Every two weeks, two paydays this month: the pay in hand keeps back
  // its half of the saving, the next one the other half.
  const held = monthFigures([], [every2Weeks, rent], 200, now).today!;
  assert.equal(held.basis.kind, "hand");
  assert.equal(held.waiting!.saving, 100);
  assert.equal(held.waiting!.savingAfter, 200);
  near(held.perDay, (3000 - 1200 - 100) / 14);
  // The breakdown on the card adds up to its figure.
  const b = held.basis as any;
  near(b.received - b.paidBefore - b.dueFirst + b.correction - b.saving, b.pool);
});

test("the saving is never kept back twice, nor more than once in full", () => {
  const pay = repeating("income", 1000, noon(1), { frequency: undefined, everyDays: 7 });
  const rec = [pay];
  for (let day = 1; day <= 31; day++) {
    const without = monthFigures([], rec, 0, clock(day, 12)).today;
    const withSaving = monthFigures([], rec, 300, clock(day, 12)).today;
    if (!without || !withSaving || !withSaving.waiting) continue;
    const kept = withSaving.waiting.saving;
    assert.ok(kept >= 0 && kept <= 300 + 0.005, `day ${day}`);
    assert.ok(withSaving.waiting.savingAfter >= kept - 0.005, `day ${day}`);
    near(without.waiting!.inHand - withSaving.waiting.inHand, kept, `day ${day}`);
  }
});
