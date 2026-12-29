// Regression tests for corrections ("this is my balance right now").
// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cashInHand,
  readingOn,
  spendableToday,
  summarizeMonth,
  toCents,
} from "../src/services/monthSummary";
import { planCorrection } from "../src/services/correction";

const DEC = 11;
const at = (month: number, day: number, year = 2026) =>
  new Date(year, month, day, 12).getTime();
/** A moment in the day: later hours are later in the same day. */
const clock = (day: number, hour = 10, month = DEC, year = 2026) =>
  new Date(year, month, day, hour);

let nextId = 1;
/** An entry dated `day`, made at `madeAt` (by default early that morning). */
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
  createdAt: date - 5 * 3600 * 1000,
  ...extra,
});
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

/** What the Budget card works from, for the month `now` is in. */
const reading = (txs: any[], rec: any[], goal: number, now: Date) => {
  const month = summarizeMonth(txs, rec, now.getFullYear(), now.getMonth());
  const left = toCents(
    month.totalIncome -
      month.totalExpenses -
      (goal > 0 && month.totalIncome > 0 ? goal : 0)
  );
  return {
    month,
    left,
    today: spendableToday(month.income, month.expenses, left, now),
    cash: cashInHand(month.income, month.expenses, now),
  };
};

/** Does what the correction screen does on Save. */
const setBalance = (
  txs: any[],
  rec: any[],
  goal: number,
  now: Date,
  balance: number
) => {
  const plan = planCorrection({
    transactions: txs,
    recurringTransactions: rec,
    goal,
    now,
    balance,
    uid: "u",
  });
  return {
    plan,
    txs: [
      ...txs.filter((tx) => !plan.replaced.includes(tx)),
      ...(plan.entry ? [{ ...plan.entry, id: `c${nextId++}` }] : []),
    ],
  };
};
/** Does what "Reset to the calculated amount" does. */
const reset = (txs: any[], now: Date) => {
  const { replaced } = planCorrection({
    transactions: txs,
    recurringTransactions: [],
    goal: 0,
    now,
  });
  return txs.filter((tx) => !replaced.includes(tx));
};

test("a lower balance: what is left drops, and it is not counted as spending", () => {
  const now = clock(9);
  const txs = [entry("income", 3000, at(DEC, 1)), entry("expense", 200, at(DEC, 5))];
  assert.equal(reading(txs, [], 0, now).left, 2800);
  const done = setBalance(txs, [], 0, now, 2650);
  const after = reading(done.txs, [], 0, now);
  assert.equal(done.plan.result, 2650);
  assert.equal(after.left, 2650);
  assert.equal(after.month.adjustment, -150);
  assert.equal(after.month.spent, 200);
  assert.equal(after.month.earned, 3000);
  assert.equal(after.month.adjustments.length, 1);
  assert.equal(after.month.adjustments[0].adjustmentTo, 2650);
});

test("a higher balance: what is left rises, and it is not counted as income earned", () => {
  const now = clock(9);
  const txs = [entry("income", 3000, at(DEC, 1)), entry("expense", 200, at(DEC, 5))];
  const after = reading(setBalance(txs, [], 0, now, 3000).txs, [], 0, now);
  assert.equal(after.left, 3000);
  assert.equal(after.month.adjustment, 200);
  assert.equal(after.month.earned, 3000);
  assert.equal(after.month.spent, 200);
});

test("bills still to come out are taken off the balance; paid ones are not taken twice", () => {
  const now = clock(9);
  const rent = repeating("expense", 800, at(DEC, 20));
  const phone = repeating("expense", 60, at(DEC, 4));
  const power = repeating("expense", 90, at(DEC, 6), { autoPay: true });
  const txs = [
    entry("income", 3000, at(DEC, 1)),
    // Phone bill ticked as paid: an entry linked to the bill.
    entry("expense", 60, at(DEC, 4), { recurringTransactionId: phone.id }),
  ];
  const done = setBalance(txs, [rent, phone, power], 0, now, 2000);
  // Only the rent is still to come out: the phone bill is paid and the power
  // bill was taken by autopay on the 6th, so both are already in the balance.
  assert.equal(done.plan.bills, 800);
  // No repeating pay: the preview shows A over the planning period, as Today
  // and Spent do (P-5, the user's decision of 2026-12-21; was D23's 13-month
  // window, A −10,350). Π = Dec 9 .. Jan 9, 2027. Held: rent Dec 20 (800),
  // phone Jan 4 and power Jan 6 (60 + 90) = 950. A = 2,000 − 950 = 1,050,
  // below the month's 1,200 (L, unchanged).
  assert.equal(done.plan.result, 1050);
  assert.equal(done.plan.ahead, 2000 - 800 - 1050, "the rows add up: held for later months' bills");
  assert.equal(reading(done.txs, [rent, phone, power], 0, now).left, 1200);
});

test("setting the balance again replaces the correction, measured from the entries alone", () => {
  const now = clock(9);
  let txs: any[] = [entry("income", 3000, at(DEC, 1)), entry("expense", 200, at(DEC, 5))];
  txs = setBalance(txs, [], 0, now, 2500).txs;
  txs = setBalance(txs, [], 0, now, 2700).txs;
  txs = setBalance(txs, [], 0, now, 2600).txs;
  const after = reading(txs, [], 0, now);
  assert.equal(after.left, 2600);
  assert.equal(after.month.adjustments.length, 1);
  assert.equal(after.month.adjustment, -200);
  // A balance the entries already add up to leaves no correction at all.
  txs = setBalance(txs, [], 0, now, 2800).txs;
  assert.equal(reading(txs, [], 0, now).month.adjustments.length, 0);
});

test("resetting takes the correction back out", () => {
  const now = clock(9);
  const start = [entry("income", 3000, at(DEC, 1)), entry("expense", 200, at(DEC, 5))];
  const corrected = setBalance(start, [], 0, now, 1000).txs;
  assert.deepEqual(reset(corrected, now), start);
  assert.equal(reading(reset(corrected, now), [], 0, now).left, 2800);
});

test("the monthly saving is kept back once, and changing it later moves what is left by the change", () => {
  const now = clock(9);
  const txs = [entry("income", 3000, at(DEC, 1)), entry("expense", 200, at(DEC, 5))];
  const done = setBalance(txs, [], 300, now, 2700);
  assert.equal(done.plan.saving, 300);
  assert.equal(done.plan.result, 2400);
  assert.equal(reading(done.txs, [], 300, now).left, 2400);
  assert.equal(reading(done.txs, [], 350, now).left, 2350);
  assert.equal(reading(done.txs, [], 0, now).left, 2700);
});

test("with no income entered, a balance still gives a month, with no saving taken from it (D9)", () => {
  const now = clock(9);
  const txs = [entry("expense", 50, at(DEC, 5))];
  const done = setBalance(txs, [], 300, now, 800);
  // A balance is not income: no saving is kept back from it (D9, MR-22).
  assert.equal(done.plan.result, 800);
  // (This file's `reading` keeps the saving from any income, as the app
  // did before D9; the app's own figure is read here.)
  const after = reading(done.txs, [], 300, now);
  assert.equal(monthFigures(done.txs, [], 300, now).left, 800);
  assert.equal(after.month.earned, 0);
});

test("before a payday: the balance less the bills due first, and never the pay to come", () => {
  const now = clock(9);
  const rec = [
    repeating("income", 1500, at(DEC, 16)),
    repeating("expense", 400, at(DEC, 12)),
    repeating("expense", 600, at(DEC, 20)),
  ];
  const txs = [entry("income", 1500, at(DEC, 1)), entry("expense", 300, at(DEC, 3))];
  const before = reading(txs, rec, 0, now);
  assert.equal(before.today!.waiting!.inHand, 800);

  const done = setBalance(txs, rec, 0, now, 1050);
  assert.equal(new Date(done.plan.until!).getDate(), 16);
  // Only the bill due before the 16th; the later one waits for that pay.
  assert.equal(done.plan.bills, 400);
  assert.equal(done.plan.toCome, 0);
  assert.equal(done.plan.result, 650);
  const after = reading(done.txs, rec, 0, now);
  assert.equal(after.today!.waiting!.inHand, 650);
  // The same real difference moves the month by the same amount.
  assert.equal(after.left, before.left - 150);
  // More in hand is not more income.
  const up = reading(setBalance(txs, rec, 0, now, 2000).txs, rec, 0, now);
  assert.equal(up.today!.waiting!.inHand, 1600);
  assert.equal(up.today!.waiting!.received, 1500);
  assert.equal(up.month.earned, 3000);
});

test("short before payday, then a real balance: today is what that balance gives, the morning's purchase inside it", () => {
  // The case from the Budget card: a big purchase today, shown as short.
  const now = clock(9, 15);
  const rec = [repeating("income", 3500, at(DEC, 16))];
  const txs = [
    entry("income", 1500, at(DEC, 1)),
    entry("expense", 2884, at(DEC, 9), { createdAt: clock(9, 11).getTime() }),
  ];
  const before = reading(txs, rec, 0, now);
  assert.equal(before.today!.waiting!.short, 1384);
  assert.equal(before.today!.waiting!.inHand, 0);

  const done = setBalance(txs, rec, 0, now, 500);
  assert.equal(done.plan.result, 500);
  assert.equal(done.plan.entry!.amount, 1884);
  assert.equal(done.plan.entry!.type, "income");
  const after = reading(done.txs, rec, 0, now);
  assert.equal(after.today!.waiting!.inHand, 500);
  assert.equal(after.today!.waiting!.short, 0);
  // 500 over the 7 days to the 16th; this morning's purchase is already in
  // the balance and is not held against today again.
  assert.equal(after.today!.spentToday, 0);
  assert.equal(toCents(after.today!.left), toCents(500 / 7));
  // It is still spending in the month's figures.
  assert.equal(after.month.spent, 2884);

  // What is spent after the correction does count against today.
  const later = clock(9, 18);
  const more = [
    ...done.txs,
    entry("expense", 20, at(DEC, 9), { createdAt: clock(9, 17).getTime() }),
  ];
  const then = reading(more, rec, 0, later);
  assert.equal(then.today!.spentToday, 20);
  assert.equal(then.today!.waiting!.inHand, 480);
});

test("a balance too small for the bills due before payday shows as short", () => {
  const now = clock(9);
  const rec = [repeating("income", 1500, at(DEC, 16)), repeating("expense", 800, at(DEC, 12))];
  const txs = [entry("income", 1500, at(DEC, 1))];
  const done = setBalance(txs, rec, 0, now, 500);
  assert.equal(done.plan.result, -300);
  const after = reading(done.txs, rec, 0, now);
  assert.equal(after.today!.waiting!.inHand, 0);
  assert.equal(after.cash!.untilPayday, -300);
});

test("a balance given before any pay: only that is spendable until payday", () => {
  const now = clock(5);
  const rec = [repeating("income", 3000, at(DEC, 15)), repeating("expense", 700, at(DEC, 18))];
  const txs = [entry("expense", 100, at(DEC, 2))];
  // Nothing received, no balance given and no history: nothing from before
  // is assumed, so the 100 spent leaves this month short until payday.
  const before = reading(txs, rec, 0, now);
  assert.equal(before.cash!.untilPayday, -100);
  assert.equal(before.today!.waiting!.short, 100);
  const done = setBalance(txs, rec, 0, now, 400);
  // Once the balance is known, the pay still to come is not spendable.
  assert.equal(done.plan.until, at(DEC, 15));
  assert.equal(done.plan.result, 400);
  const after = reading(done.txs, rec, 0, now);
  // The month is the balance plus the pay to come, less the bill.
  assert.equal(after.left, 2700);
  assert.equal(after.today!.waiting!.inHand, 400);
  assert.ok(after.today!.perDay <= 400);
  assert.equal(after.today!.perDay, 40);
  // The correction is still not income earned.
  assert.equal(after.month.earned, 3000);
});

test("late in the month, after the pay has come: nothing is added for pay to come", () => {
  const now = clock(20);
  const rec = [repeating("income", 3000, at(DEC, 15)), repeating("expense", 700, at(DEC, 25))];
  const txs = [entry("expense", 100, at(DEC, 2))];
  const done = setBalance(txs, rec, 0, now, 2000);
  // D2: money in hand runs to next month's first payday, Jan 15, as Today
  // reads it; the January pay is still not counted (result unchanged).
  assert.equal(done.plan.until, at(0, 15, 2027));
  assert.equal(done.plan.toCome, 0);
  assert.equal(done.plan.result, 1300);
  assert.equal(reading(done.txs, rec, 0, now).left, 1300);
});

test("what is entered after a correction comes off the corrected amount", () => {
  const now = clock(9);
  const rec = [repeating("income", 1500, at(DEC, 16))];
  let txs: any[] = [entry("income", 1500, at(DEC, 1)), entry("expense", 300, at(DEC, 3))];
  const before = reading(txs, rec, 0, now).left;
  txs = setBalance(txs, rec, 0, now, 1000).txs;
  txs = [...txs, entry("expense", 40, at(DEC, 10))];
  const after = reading(txs, rec, 0, clock(10));
  assert.equal(after.today!.waiting!.inHand, 960);
  assert.equal(after.left, before - 200 - 40);
});

test("a new month starts without the old month's correction", () => {
  const december = clock(20);
  const rec = [repeating("income", 3000, at(DEC, 1))];
  let txs: any[] = [entry("expense", 500, at(DEC, 5))];
  txs = setBalance(txs, rec, 0, december, 2000).txs;
  assert.equal(reading(txs, rec, 0, december).left, 2000);
  const january = clock(3, 10, 0, 2027);
  const next = reading(txs, rec, 0, january);
  assert.equal(next.month.adjustments.length, 0);
  assert.equal(next.left, 3000);
  // Correcting January leaves December's correction where it was.
  const both = setBalance(txs, rec, 0, january, 2900).txs;
  assert.equal(reading(both, rec, 0, january).left, 2900);
  const back = reading(both, rec, 0, december);
  assert.equal(back.left, 2000);
  assert.equal(back.month.adjustments.length, 1);
});

test("corrections saved by earlier versions are read the same way and can be replaced", () => {
  const now = clock(9);
  const legacy = [
    entry("income", 3000, at(DEC, 1)),
    entry("expense", 150, at(DEC, 8), { isAdjustment: true }),
  ];
  const before = reading(legacy, [], 0, now);
  assert.equal(before.left, 2850);
  assert.equal(before.month.spent, 0);
  assert.equal(before.month.adjustment, -150);
  const after = reading(setBalance(legacy, [], 0, now, 2900).txs, [], 0, now);
  assert.equal(after.left, 2900);
  assert.equal(after.month.adjustments.length, 1);
});

test("the lines of each breakdown add up to the figure shown", () => {
  const now = clock(9);
  const rec = [
    repeating("income", 1500, at(DEC, 16)),
    repeating("income", 500, at(DEC, 30)),
    repeating("expense", 400, at(DEC, 12)),
    repeating("expense", 600, at(DEC, 20)),
  ];
  let txs: any[] = [
    entry("income", 1500, at(DEC, 1)),
    entry("expense", 300, at(DEC, 3)),
    entry("expense", 40, at(DEC, 8)),
  ];
  const done = setBalance(txs, rec, 100, now, 1100);
  // The working on the correction screen.
  assert.equal(done.plan.result, 1100 + done.plan.toCome - done.plan.bills - done.plan.saving);
  const { month, left, today } = reading(done.txs, rec, 100, now);
  const w = today!.waiting!;
  assert.equal(w.correction, -60);
  assert.equal(toCents(w.received - w.paid - w.dueFirst + w.correction), w.inHand);
  assert.equal(
    toCents(w.received + w.arriving - w.paid - w.dueByThen + w.correction),
    w.afterPay
  );
  const bills = 1000;
  assert.equal(
    toCents(month.earned - bills - 100 - (month.spent - bills) + month.adjustment),
    left
  );
});

// --- Rolling over: what is not spent one day goes to the next -------------

test("money not spent yesterday is added to today", () => {
  // 3100 for a 31-day month, entered on the 1st: 100 a day.
  const txs = [entry("income", 3100, at(DEC, 1))];
  const first = reading(txs, [], 0, clock(1)).today!;
  assert.equal(toCents(first.perDay), 100);
  assert.equal(first.roll, null);
  // Nothing spent on the 1st: the 2nd has two days' worth.
  const second = reading(txs, [], 0, clock(2)).today!;
  assert.equal(toCents(second.perDay), 200);
  assert.equal(toCents(second.roll!.each), 100);
  assert.equal(toCents(second.roll!.rolledOver), 100);
  // 30 spent on the 1st: 70 comes over.
  const spent = [...txs, entry("expense", 30, at(DEC, 1))];
  const then = reading(spent, [], 0, clock(2)).today!;
  assert.equal(toCents(then.perDay), 170);
  assert.equal(toCents(then.roll!.rolledOver), 70);
  // And it keeps rolling, day after day.
  assert.equal(toCents(reading(spent, [], 0, clock(4)).today!.perDay), 370);
  // Spending today comes off today's amount.
  const today = [...spent, entry("expense", 50, at(DEC, 2))];
  const now = reading(today, [], 0, clock(2)).today!;
  assert.equal(toCents(now.perDay), 170);
  assert.equal(toCents(now.left), 120);
});

test("overspending is shared over the days left, never a day below zero", () => {
  const txs = [
    entry("income", 3100, at(DEC, 1)),
    entry("expense", 700, at(DEC, 1)),
  ];
  const next = reading(txs, [], 0, clock(2)).today!;
  // 2400 left over 30 days, not 100 − 600.
  assert.equal(toCents(next.perDay), 80);
  assert.equal(next.roll, null);
});

test("today's amount is never more than the money left", () => {
  const txs = [entry("income", 3100, at(DEC, 1)), entry("expense", 2900, at(DEC, 20))];
  const late = reading(txs, [], 0, clock(31));
  assert.equal(late.left, 200);
  assert.ok(late.today!.perDay <= 200.001);
});

test("a balance exactly as much lower as what rolled over leaves the day's own share, and it rolls on from there", () => {
  let txs: any[] = [entry("income", 3100, at(DEC, 1))];
  // On the 10th nine quiet days have rolled up; then the balance is set.
  assert.equal(toCents(reading(txs, [], 0, clock(10)).today!.perDay), 1000);
  txs = setBalance(txs, [], 0, clock(10), 2200).txs;
  const same = reading(txs, [], 0, clock(10, 11)).today!;
  // 2200 over the 22 days from the 10th to the 31st.
  assert.equal(toCents(same.perDay), 100);
  assert.equal(same.roll, null);
  const next = reading(txs, [], 0, clock(11)).today!;
  assert.equal(toCents(next.perDay), 200);
});

test("starting to use the app mid-month does not hand out the days before", () => {
  const txs = [
    entry("income", 3100, at(DEC, 20), { createdAt: clock(20, 9).getTime() }),
  ];
  const first = reading(txs, [], 0, clock(20)).today!;
  // 3100 over the 12 days from the 20th, not twenty days' worth at once.
  assert.equal(toCents(first.perDay), toCents(3100 / 12));
  assert.equal(first.roll, null);
  const next = reading(txs, [], 0, clock(21)).today!;
  assert.equal(toCents(next.perDay), toCents((3100 / 12) * 2));
});

test("before a payday, money in hand rolls over too and is never outrun", () => {
  const rec = [repeating("income", 5000, at(DEC, 16)), repeating("expense", 400, at(DEC, 12))];
  const txs = [entry("income", 1900, at(DEC, 1))];
  // 1500 in hand for the 15 days before the 16th: 100 a day.
  const first = reading(txs, rec, 0, clock(1)).today!;
  assert.equal(toCents(first.perDay), 100);
  const third = reading(txs, rec, 0, clock(3)).today!;
  assert.equal(toCents(third.perDay), 300);
  assert.equal(third.basis.kind, "hand");
  assert.equal(toCents(third.roll!.rolledOver), 200);
  // Never more than is in hand, however much pay is on its way.
  const last = reading(txs, rec, 0, clock(15)).today!;
  assert.equal(toCents(last.perDay), 1500);
  assert.equal(last.waiting!.inHand, 1500);
});

test("spending entered for a later day is still in the bank, not handed back", () => {
  // Pay of 5000 arrived on the 1st; rent of 1000 was entered on the 2nd for
  // the 28th. On the 11th the bank still shows all 5000, because the rent
  // has not gone out. That is what the entries say too: no correction, and
  // the rent is still taken off what is left.
  const txs = [
    entry("income", 5000, at(DEC, 1)),
    entry("expense", 1000, at(DEC, 28), { createdAt: at(DEC, 2) }),
  ];
  const plan = planCorrection({
    transactions: txs,
    recurringTransactions: [],
    goal: 0,
    now: clock(11),
    balance: 5000,
  });
  assert.equal(plan.entry, null);
  assert.equal(plan.bills, 1000, "the rent is still to come out");
  assert.equal(plan.result, 4000);
});

test("the balance preview keeps back this paycheck's share of the saving, as the card does", () => {
  // Saving 1000; 2000 received on the 1st, 2000 more on the 20th.
  const pay = repeating("income", 2000, at(DEC, 20), { createdAt: at(10, 1) });
  const txs = [entry("income", 2000, at(DEC, 1))];
  const plan = planCorrection({ transactions: txs, recurringTransactions: [pay], goal: 1000, now: clock(11), balance: 1500 });
  const after = plan.entry ? [...txs, { ...plan.entry, id: "c" }] : txs;
  const card = spendableToday(
    summarizeMonth(after, [pay], 2026, DEC).income,
    summarizeMonth(after, [pay], 2026, DEC).expenses,
    toCents(4000 + (plan.entry ? (plan.entry.type === "income" ? 1 : -1) * plan.entry.amount : 0) - 1000),
    clock(11),
    true,
    1000
  );
  assert.equal(plan.result, card?.waiting?.inHand);
  assert.equal(plan.result, 1000);
});

test("an overdue bill marked as already paid is not taken off twice", () => {
  const rentBill = repeating("expense", 800, at(10, 3), { createdAt: at(9, 1) });
  const txs = [entry("income", 3000, at(DEC, 1))];
  // Not ticked: the 800 is taken off the balance as still to come out.
  const unsure = planCorrection({ transactions: txs, recurringTransactions: [rentBill], goal: 0, now: clock(11), balance: 2200 });
  assert.equal(unsure.bills, 800);
  // Marked as already paid on its day (what the balance screen saves):
  const paid = {
    id: "p",
    type: "expense",
    amount: 800,
    description: "Item",
    recurringTransactionId: rentBill.id,
    date: at(DEC, 3),
    createdAt: at(DEC, 11),
    paidByCheck: true,
  };
  const plan = planCorrection({ transactions: [...txs, paid], recurringTransactions: [rentBill], goal: 0, now: clock(11), balance: 2200 });
  assert.equal(plan.entry, null, "the entries already say 2200");
  assert.equal(plan.bills, 0);
  // No repeating pay: P-5 (the user's decision of 2026-12-21; was D23's
  // 13 rents to Jan 2028, A −8,200): Π = Dec 11 .. Jan 11 holds the Jan 3
  // rent: A = 2,200 − 800 = 1,400 (the paid December rent is not taken twice).
  assert.equal(plan.result, 1400);
});

import { setIncomeConfirmedFrom } from "../src/services/recurring";
test("pay that has arrived but was not ticked is not counted twice when marked on the balance screen", () => {
  setIncomeConfirmedFrom(at(9, 1));
  const salary = repeating("income", 4000, at(10, 1), { createdAt: at(9, 1) });
  const rentPaid = entry("expense", 1500, at(DEC, 1));
  // Not marked: before README §8.5 P-4 the balance looked like money from
  // nowhere and the 4000 was still to come on top of it (a correction of
  // +4,000 "income"). P-4 (approved 2026-12-21; test-changes.md D1-7): late
  // pay left unanswered at a balance is in question, read as already in the
  // typed figure (never counted again on top of it): the entries then say
  // −1,500 + 4,000 = 2,500, the typed balance, so there is nothing to correct.
  const unsure = planCorrection({ transactions: [rentPaid], recurringTransactions: [salary], goal: 0, now: clock(2), balance: 2500 });
  assert.equal(unsure.entry, null);
  assert.equal(unsure.result, 2500);
  // Marked as received on its day (what the balance screen saves):
  const received = {
    id: "r",
    type: "income",
    amount: 4000,
    description: "Item",
    recurringTransactionId: salary.id,
    date: at(DEC, 1),
    createdAt: at(DEC, 2),
    paidByCheck: true,
  };
  const plan = planCorrection({ transactions: [rentPaid, received], recurringTransactions: [salary], goal: 0, now: clock(2), balance: 2500 });
  setIncomeConfirmedFrom(null);
  assert.equal(plan.entry, null);
  assert.equal(plan.result, 2500);
});

import { monthFigures } from "../src/services/monthSummary";
test("the reset button names the figure the card will show", () => {
  // Saving 1000; 2000 received, 2000 to come on the 20th; no correction.
  const pay = repeating("income", 2000, at(DEC, 20), { createdAt: at(10, 1) });
  const txs = [entry("income", 2000, at(DEC, 1)), entry("expense", 100, at(DEC, 5))];
  const plan = planCorrection({ transactions: txs, recurringTransactions: [pay], goal: 1000, now: clock(11) });
  const card = monthFigures(txs, [pay], 1000, clock(11)).today!;
  assert.equal(plan.calculated, card.waiting!.inHand);
  assert.equal(plan.calculated, 1400);
});

test("a second balance in the month: typing what the app shows changes nothing, today or in the past", () => {
  // 3,100 for December; 60 a day on the 1st-4th; a balance 300 lower on the 5th.
  let txs: any[] = [entry("income", 3100, at(DEC, 1)), ...[1, 2, 3, 4].map((d) => entry("expense", 60, at(DEC, d)))];
  txs = setBalance(txs, [], 0, clock(5), 2560).txs;
  // 70 a day on the 5th-9th.
  txs = [...txs, ...[5, 6, 7, 8, 9].map((d) => entry("expense", 70, at(DEC, d), { createdAt: clock(d, 11).getTime() }))];
  const now = clock(10, 9);
  const before = reading(txs, [], 0, now).today!;
  const pastBefore = readingOn(reading(txs, [], 0, now).month.income, reading(txs, [], 0, now).month.expenses, reading(txs, [], 0, now).left, new Date(2026, DEC, 6), true, 0, 0);
  const done = setBalance(txs, [], 0, now, 2210);
  assert.equal(done.plan.appBalance, 2210, "the app showed 2,210");
  assert.equal(done.txs.filter((tx) => tx.isAdjustment).length, 1, "still one balance entry for the month");
  const after = reading(done.txs, [], 0, clock(10, 10)).today!;
  assert.equal(toCents(after.perDay), toCents(before.perDay));
  const r = reading(done.txs, [], 0, clock(10, 10));
  const pastAfter = readingOn(r.month.income, r.month.expenses, r.left, new Date(2026, DEC, 6), true, 0, 0);
  assert.equal(toCents(pastAfter.allowance), toCents(pastBefore.allowance), "the 6th looks as it did");
  // A higher balance than the app shows never lowers today.
  const more = reading(setBalance(txs, [], 0, now, 2310).txs, [], 0, clock(10, 10)).today!;
  assert.ok(more.perDay > before.perDay);
});

test("a matching balance after an overspend entered that morning changes nothing", () => {
  // 3,100 for December, the day's share spent each day, then 300 at 8am on the 10th.
  const txs = [
    entry("income", 3100, at(DEC, 1)),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => entry("expense", 100, at(DEC, d))),
    entry("expense", 300, at(DEC, 10), { createdAt: clock(10, 8).getTime() }),
  ];
  const before = reading(txs, [], 0, clock(10, 9)).today!;
  assert.equal(toCents(before.left), -200, "over by 200 today");
  const done = setBalance(txs, [], 0, clock(10, 9), 1900);
  assert.equal(done.plan.entry, null, "nothing to correct");
  const after = reading(done.txs, [], 0, clock(10, 10)).today!;
  assert.equal(toCents(after.left), -200);
  assert.equal(toCents(after.spentToday), 300);
});

test("setup's bank step: bills and pay dated before today count as paid, so the balance is not double-counted", async () => {
  const { overdueOf, historyTicksFor } = await import("../src/services/correction.ts");
  // Set up on the 13th: 3,000 pay on the 1st, 1,200 rent on the 1st (not
  // ticked, paid in real life), 80 phone still to come on the 20th. The
  // bank has 1,800: the pay is in and the rent is gone.
  const pay = repeating("income", 3000, at(10, 1), { createdAt: clock(13, 8).getTime() });
  const rent = repeating("expense", 1200, at(10, 1), { createdAt: clock(13, 8).getTime() });
  const phone = repeating("expense", 80, at(10, 20), { createdAt: clock(13, 8).getTime() });
  const now = clock(13, 9);
  const overdue = overdueOf([], [pay, rent, phone], now);
  assert.deepEqual(overdue.map((tx: any) => tx.amount).sort(), [1200], "only the rent is past and unticked");
  // Setup ticks them as history (README §3 rulings: the pay and the rent
  // dated before the first day of use are held by the balance given).
  const ticks = historyTicksFor([], [pay, rent, phone], "u", now).map((tx, i) => ({ ...tx, id: `p${i}` }));
  const plan = planCorrection({ transactions: ticks, recurringTransactions: [pay, rent, phone], goal: 0, now, balance: 1800, uid: "u" });
  // The rent ticked as settled: the balance is the opening balance, the
  // rent is not owed, and nothing is counted twice: left 1,800 − 80 phone.
  assert.equal(plan.entry?.type, "income");
  assert.equal(plan.entry?.amount, 1800);
  assert.equal(plan.result, 1720);
  // Without the ticks the result is the same: the balance being given is
  // the first use, so what came before it is history either way and the
  // rent is never taken off twice.
  const twice = planCorrection({ transactions: [], recurringTransactions: [pay, rent, phone], goal: 0, now, balance: 1800, uid: "u" });
  assert.equal(twice.entry?.type, "income");
  assert.equal(twice.entry?.amount, 1800);
  assert.equal(twice.result, 1720);
});

test("setup's bank step: pay due today is asked about, and once marked received it is not counted twice", async () => {
  const { overdueOf, paymentsFor, setupTicksOf } = await import("../src/services/correction.ts");
  setIncomeConfirmedFrom(at(10, 1));
  // Set up on the 13th: 2,000 pay due today (not direct deposit), 800 rent
  // on the 25th. The bank already shows the 2,000.
  const pay = repeating("income", 2000, at(10, 13), { createdAt: clock(13, 8).getTime() });
  const rent = repeating("expense", 800, at(10, 25), { createdAt: clock(13, 8).getTime() });
  const now = clock(13, 9);
  // D6: Setup ticks only what is before today; today's pay is asked about,
  // on Setup and on Update balance alike.
  assert.equal(setupTicksOf([], [pay, rent], now).length, 0, "today's pay is not ticked without asking");
  const asked = overdueOf([], [pay, rent], now);
  assert.equal(asked.length, 1, "today's pay is asked about");
  // Answered "received": ticked, and the balance matches the entries.
  const ticks = paymentsFor(asked, "u", now.getTime()).map((tx, i) => ({ ...tx, id: `p${i}` }));
  const plan = planCorrection({ transactions: ticks, recurringTransactions: [pay, rent], goal: 0, now, balance: 2000, uid: "u" });
  assert.equal(plan.entry, null, "nothing to correct: the pay is not counted twice");
  setIncomeConfirmedFrom(null);
});
