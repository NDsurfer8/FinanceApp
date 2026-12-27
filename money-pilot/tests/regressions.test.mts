// Regression tests for the money rules, in plain cases. Every figure is
// worked out by the same functions the screens, widget and reminders use.
// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { cardOwed, cardEntry } from "../src/services/creditCard.ts";
import { monthFigures, summarizeMonth } from "../src/services/monthSummary.ts";
import { planCorrection } from "../src/services/correction.ts";
import { carryInto } from "../src/services/savings.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { withMonthFromServer } from "../src/services/liveMerge.ts";

const noon = (day: number, month = 11, year = 2026) => new Date(year, month, day, 12).getTime();
const clock = (day: number, hour = 10, month = 11, year = 2026) => new Date(year, month, day, hour);
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `e${n++}`,
  type,
  amount,
  date,
  createdAt: date - 3600000 + n,
  description: "x",
  category: "Other",
  userId: "u",
  ...extra,
});
const credit = (amount: number, day: number, month = 11) =>
  entry("expense", amount, noon(day, month), { paymentType: "credit" });
const refund = (amount: number, day: number, paymentType = "credit") =>
  entry("income", amount, noon(day), { refund: true, paymentType });
const card = (action: "paid" | "set", amount: number, day: number, month = 11) =>
  cardEntry(action, amount, new Date(2026, month, day, 15), "u");
const pay = (amount: number, day: number, month = 11) => entry("income", amount, noon(day, month));
const repeating = (type: string, amount: number, start: number, extra: any = {}) => ({
  id: `r${n++}`,
  type,
  amount,
  name: "Item",
  category: "Other",
  frequency: "monthly",
  startDate: start,
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
  ...extra,
});

// ---------------------------------------------------------------- cards

test("credit purchase then paying the card: spent once, owed to zero", () => {
  const txs = [pay(3000, 1), credit(200, 3), card("paid", 200, 8)];
  assert.equal(cardOwed(txs, [], clock(10)).owed, 0);
  const month = summarizeMonth(txs, [], 2026, 11);
  assert.equal(month.spent, 200, "the payment is not a second expense");
  assert.equal(month.earned, 3000);
});

test("full and partial refunds to the card: owed and spending go down, income does not go up", () => {
  const full = [pay(3000, 1), credit(100, 3), refund(100, 5)];
  assert.equal(cardOwed(full, [], clock(10)).owed, 0);
  const fullMonth = summarizeMonth(full, [], 2026, 11);
  assert.equal(fullMonth.spent, 0);
  assert.equal(fullMonth.earned, 3000);
  const partial = [pay(3000, 1), credit(100, 3), refund(40, 5)];
  assert.equal(cardOwed(partial, [], clock(10)).owed, 60);
  assert.equal(summarizeMonth(partial, [], 2026, 11).spent, 60);
});

test("a refund after the statement was paid leaves a credit on the card", () => {
  const txs = [pay(3000, 1), credit(100, 2), card("paid", 100, 5), refund(30, 7)];
  assert.equal(cardOwed(txs, [], clock(10)).owed, -30);
  // The credit is used up by the next purchases.
  assert.equal(cardOwed([...txs, credit(50, 9)], [], clock(10)).owed, 20);
});

test("a refund to the bank lowers spending but not what is owed", () => {
  const txs = [pay(3000, 1), credit(100, 3), refund(100, 5, "debit")];
  assert.equal(cardOwed(txs, [], clock(10)).owed, 100);
  assert.equal(summarizeMonth(txs, [], 2026, 11).spent, 0);
});

test("partial payments: the rest carries over months and statement cycles", () => {
  const txs = [
    credit(500, 10, 10),
    card("paid", 200, 25, 10), // November: 300 left
    credit(150, 4), // December
    card("paid", 100, 20), // December: 350 left
  ];
  assert.equal(cardOwed(txs, [], new Date(2026, 10, 30, 12), 0).owed, 300);
  assert.equal(cardOwed(txs, [], clock(21), 0).owed, 350);
  assert.equal(cardOwed(txs, [], new Date(2027, 0, 5, 12), 0).owed, 350);
});

test("correcting what is owed changes no income, spending or savings figure", () => {
  const txs = [pay(3000, 1), credit(100, 3)];
  const before = summarizeMonth(txs, [], 2026, 11);
  const after = summarizeMonth([...txs, card("set", 900, 6)], [], 2026, 11);
  assert.equal(after.earned, before.earned);
  assert.equal(after.spent, before.spent);
  assert.equal(after.totalIncome, before.totalIncome);
  // The 800 above the 100 known is older card balance (README §3 ruling,
  // D15, MR-29): in the month's expenses, never in spending.
  assert.equal(after.totalExpenses, before.totalExpenses + 800);
  assert.equal(cardOwed([...txs, card("set", 900, 6)], [], clock(10)).owed, 900);
});

test("updating the balance with a refund on the card: no money appears from nowhere", () => {
  // 3000 in, 200 on the card, 50 refunded to the card: the bank still
  // shows 3000; 150 is owed.
  const txs = [pay(3000, 1), credit(200, 3), refund(50, 5)];
  const plan = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now: clock(10), balance: 3000 });
  assert.equal(plan.owed, 150);
  assert.equal(plan.entry, null);
});

// ---------------------------------------------------------------- income and cash

test("no starting cash, no history: bills before the first pay show as short until it comes", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  const salary = repeating("income", 3000, noon(15, 10));
  const rent = repeating("expense", 1200, noon(1, 10));
  const today = monthFigures([], [salary, rent], 0, clock(5)).today!;
  setIncomeConfirmedFrom(null);
  assert.equal(today.waiting!.short, 1200);
  assert.equal(today.left, 0);
});

test("money from earlier months that the history records covers bills before payday", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  const salary = repeating("income", 3000, noon(15, 10));
  const rent = repeating("expense", 1200, noon(1, 10));
  // November was tracked from the 15th: 3000 in. Its rent of the 1st was
  // before the first day of use (history, README §3 rulings) and was never
  // paid in the app: 3000 left over.
  const txs = [pay(3000, 15, 10)];
  const carried = carryInto(txs, [salary, rent], 2026 * 12 + 9, 2026 * 12 + 11, clock(5));
  const today = monthFigures(txs, [salary, rent], 0, clock(5), carried).today!;
  setIncomeConfirmedFrom(null);
  assert.equal(carried, 3000);
  assert.equal(today.waiting!.short, 0);
  assert.ok(today.waiting!.inHand > 0);
});

test("pay confirmed late counts from when it was confirmed, and its scheduled day is kept", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  const salary = repeating("income", 3000, noon(1, 10));
  const nextPay = repeating("income", 1000, noon(20, 10));
  const rent = repeating("expense", 1500, noon(2, 10));
  const paidRent = entry("expense", 1500, noon(2), { recurringTransactionId: rent.id });
  // On the 3rd, before ticking: nothing known in hand, rent paid: short.
  const before = monthFigures([paidRent], [salary, nextPay, rent], 0, clock(3)).today!;
  // Ticked on the 3rd: dated the 3rd, scheduled for the 1st.
  const ticked = entry("income", 3000, noon(3), {
    recurringTransactionId: salary.id,
    scheduledFor: noon(1),
    paidByCheck: true,
  });
  const after = monthFigures([paidRent, ticked], [salary, nextPay, rent], 0, clock(3)).today!;
  setIncomeConfirmedFrom(null);
  assert.equal(before.waiting!.short, 1500);
  assert.equal(after.waiting!.short, 0);
  assert.equal(after.waiting!.received, 3000);
  assert.equal(ticked.scheduledFor, noon(1));
});

test("adding income never lowers today's amount, whatever day it is dated", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  const salary = repeating("income", 4000, noon(15, 10));
  const rent = repeating("expense", 1500, noon(1, 10));
  const base = [entry("expense", 1500, noon(1), { recurringTransactionId: rent.id }), entry("expense", 40, noon(2))];
  const was = monthFigures(base, [salary, rent], 0, clock(5)).today!;
  for (const day of [1, 2, 5]) {
    const now = monthFigures([...base, pay(20, day)], [salary, rent], 0, clock(5)).today!;
    assert.ok(now.left >= was.left, `refund dated the ${day}th`);
    assert.ok(now.waiting!.short <= was.waiting!.short, `short, refund dated the ${day}th`);
  }
  setIncomeConfirmedFrom(null);
});

test("year end: December's leftover is carried into January, and January's bills come round", () => {
  const rent = repeating("expense", 1000, noon(1, 0, 2026), { createdAt: noon(1, 0, 2026) });
  const txs = [pay(3000, 1), entry("expense", 500, noon(10))];
  // December: 3000 − 500 = 2500 left over; its rent was never ticked, so
  // it is still owed (D8): Due in January with January's own.
  const carried = carryInto(txs, [rent], 2026 * 12 + 11, 2027 * 12, new Date(2027, 0, 2));
  assert.equal(carried, 2500);
  const january = summarizeMonth(txs, [rent], 2027, 0);
  assert.equal(january.totalExpenses, 2000);
});

// ---------------------------------------------------------------- shared budget

test("a partner's card payment and a deleted purchase arrive on the other phone", () => {
  const purchase = credit(80, 3);
  const mine = [pay(3000, 1), purchase];
  const fromServer = [pay(3000, 1), card("paid", 80, 9)].map((tx, i) => ({ ...tx, id: `s${i}` }));
  const seenBefore = new Set([String(purchase.id)]);
  const merged = withMonthFromServer(mine, seenBefore, fromServer);
  assert.equal(merged.filter((tx) => tx.id === purchase.id).length, 0, "the deleted purchase goes");
  // Both phones compute from the same entries: with the purchase gone,
  // the payment is more than was owed and, not answered, a credit on the
  // card (D21; under D15 it was older debt).
  assert.equal(cardOwed(merged, [], clock(10)).owed, -80);
  assert.equal(cardOwed(merged, [], clock(10)).beyond, 0);
});

// --- Second review round ----------------------------------------------------

test("card payment entered after a correction the same day lowers what is owed", () => {
  // "I owe 500" set at 15:00; a 500 payment entered at 18:00 the same day.
  const set = cardEntry("set", 500, new Date(2026, 11, 10, 15), "u");
  const paid = cardEntry("paid", 500, new Date(2026, 11, 10, 18), "u", new Date(2026, 11, 10));
  assert.equal(cardOwed([set, paid], [], clock(10, 20)).owed, 0);
  // Paid at 9:00, then the card app's 500 typed in at 11:00: 500 is owed.
  const early = cardEntry("paid", 500, new Date(2026, 11, 10, 9), "u");
  const later = cardEntry("set", 500, new Date(2026, 11, 10, 11), "u");
  assert.equal(cardOwed([early, later], [], clock(10, 20)).owed, 500);
});

test("a credit on the card can be set, and is saved as a positive amount", () => {
  const set = cardEntry("set", -60, new Date(2026, 11, 10, 15), "u");
  assert.equal(set.amount, 60);
  assert.equal((set as any).cardCredit, true);
  assert.equal(cardOwed([set], [], clock(10, 20)).owed, -60);
  // A purchase after it uses the credit up first.
  assert.equal(cardOwed([set, credit(100, 11)], [], clock(12)).owed, 40);
});

test("two card payments of the same amount on the same day are both kept", async () => {
  const { mergePending } = await import("../src/services/outboxMerge.ts");
  const first = { ...cardEntry("paid", 100, new Date(2026, 11, 10, 9, 0, 0, 1), "u"), id: "saved1" };
  const second = cardEntry("paid", 100, new Date(2026, 11, 10, 9, 0, 0, 2), "u");
  const merged = mergePending([{ outboxId: "o1", tx: second } as any], [first]);
  assert.equal(merged.waiting.length, 1);
  assert.equal(merged.list.length, 2);
});

test("savings behind are never money to spend, with or without a balance given", () => {
  // Earlier months overspent by 1,500. Rent of 1,000 still to pay, pay of
  // 6,000 received. The bank really holds 4,500 before rent: 3,500 after.
  const txs = [pay(6000, 1)];
  const rent = repeating("expense", 1000, noon(20, 10));
  const plain = monthFigures(txs, [rent], 0, clock(10), -1500);
  assert.equal(plain.left, 3500);
  const plan = planCorrection({ transactions: txs, recurringTransactions: [rent], goal: 0, now: clock(10), balance: 4500, carried: -1500, uid: "u" });
  assert.equal(plan.entry, null);
  // No repeating pay: A over the planning period (P-5, the user's decision
  // of 2026-12-21; was D23's 13 rents, A −8,500). Π = Dec 10 .. Jan 10 holds
  // the Dec 20 rent: A = 4,500 − 1,000 = 3,500, the same as L 3,500 (which
  // still holds the 1,500 behind): the most shown is 3,500, never the 4,500.
  assert.equal(plan.result, 3500);
  assert.ok(plan.result <= plain.left);
});

test("a balance given stays right when savings change afterwards", () => {
  // December: 2,000 pay received. The bank shows 2,300 with 300 saved
  // from November. Later, a November paycheck is ticked late: savings go
  // up to 2,300, but the bank this month has not changed.
  const salary = repeating("income", 1000, noon(25, 10));
  const txs = [pay(2000, 1)];
  const now = clock(10);
  const plan = planCorrection({ transactions: txs, recurringTransactions: [salary], goal: 0, now, balance: 2300, carried: 300, uid: "u" });
  // It matched: nothing to correct, but the balance is kept (as nothing).
  assert.equal(plan.entry, null);
  assert.equal(plan.pin.amount, 0);
  const saved = [...txs, { ...plan.pin, id: "c1" }];
  // Not listed, and changes no sum.
  assert.equal(summarizeMonth(saved, [salary], 2026, 11).adjustments.length, 0);
  const before = monthFigures(saved, [salary], 0, now, 300).today!;
  const after = monthFigures(saved, [salary], 0, now, 2300).today!;
  assert.equal(after.waiting?.inHand, before.waiting?.inHand);
  assert.equal(after.perDay, before.perDay);
});

test("a refund the same day gives back today's spending", () => {
  const txs = [pay(3000, 1), entry("expense", 50, noon(10)), refund(50, 10, "debit")];
  const withRefund = monthFigures(txs, [], 0, clock(10, 20)).today!;
  const without = monthFigures([pay(3000, 1)], [], 0, clock(10, 20)).today!;
  assert.equal(withRefund.spentToday, 0);
  assert.equal(withRefund.left, without.left);
});

test("the card's due date moves to next month once this month's has passed", async () => {
  const { cardDueDate } = await import("../src/services/creditCard.ts");
  assert.equal(new Date(cardDueDate(new Date(2026, 11, 3), 5)).getDate(), 5);
  assert.equal(new Date(cardDueDate(new Date(2026, 11, 3), 5)).getMonth(), 11);
  const next = new Date(cardDueDate(new Date(2026, 11, 20), 5));
  assert.equal(next.getMonth(), 0);
  assert.equal(next.getFullYear(), 2027);
  // The 31st in a short month: its last day.
  assert.equal(new Date(cardDueDate(new Date(2027, 1, 2), 31)).getDate(), 28);
});

test("credit labels from before the app kept card debt are not made into a debt", () => {
  // A bill on credit and autopay since early 2025, and a purchase marked
  // credit in October 2026, from when "Credit" was only a label.
  const gym = repeating("expense", 40, new Date(2025, 1, 8, 12).getTime(), {
    createdAt: new Date(2025, 1, 1, 12).getTime(),
    autoPay: true,
    paymentType: "credit",
  });
  const old = credit(300, 5, 9);
  // Only December's charge is owed.
  assert.equal(cardOwed([old], [gym], clock(10)).owed, 40);
});

test("the week strip shows a past day as it stood, not with income entered later", async () => {
  const { readingOn } = await import("../src/services/monthSummary.ts");
  const base = [pay(3000, 1)];
  // 300 of income dated the 3rd but only entered on the 20th.
  const late = { ...entry("income", 300, noon(3)), createdAt: noon(20) };
  const leftBase = 3000;
  const before = readingOn(base, [], leftBase, new Date(2026, 11, 4, 12));
  const withLate = readingOn([...base, late], [], leftBase + 300, new Date(2026, 11, 4, 12));
  assert.equal(withLate.allowance, before.allowance);
});

test("Update balance shows what the bank should hold, and it matches a balance just given", () => {
  // 3,000 in, 400 spent, 120 of it on the card (still in the bank), 500
  // saved from earlier months: the bank should hold 3,000 − 280 + 500.
  const txs = [pay(3000, 1), entry("expense", 280, noon(4)), credit(120, 5)];
  const now = clock(10);
  const before = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now, carried: 500 });
  assert.equal(before.appBalance, 3220);
  // The bank says 3,100: after saving it, the app's figure is exactly that.
  const plan = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now, balance: 3100, carried: 500, uid: "u" });
  const saved = [...txs, { ...(plan.entry ?? plan.pin), id: "c1" }];
  const after = planCorrection({ transactions: saved, recurringTransactions: [], goal: 0, now, carried: 500 });
  assert.equal(after.appBalance, 3100);
  // Spending 50 more afterwards moves it by 50.
  const later = planCorrection({
    transactions: [...saved, { ...entry("expense", 50, noon(10)), createdAt: clock(10, 11).getTime() }],
    recurringTransactions: [],
    goal: 0,
    now: clock(10, 12),
    carried: 500,
  });
  assert.equal(later.appBalance, 3050);
});

test("a mid-month paycheck is shared out from its own day, not back to the 1st", () => {
  // Paid 1,500 on the 15th and on the 31st; rent of 1,000 paid on the 2nd.
  const salary = repeating("income", 1500, noon(15, 10), { semiDays: [15, 31], autoPay: true });
  const txs = [entry("expense", 1000, noon(2))];
  // The 15th: 500 in hand (1,500 − 1,000) over the 17 days to the 31st.
  const fifteenth = monthFigures(txs, [salary], 0, clock(15)).today!;
  assert.ok(Math.abs(fifteenth.perDay - 500 / 16) < 0.01, `got ${fifteenth.perDay}`);
  assert.equal(fifteenth.roll, null);
  // Nothing spent on the 15th: the 16th gets two days' worth, no more.
  const sixteenth = monthFigures(txs, [salary], 0, clock(16)).today!;
  assert.ok(Math.abs(sixteenth.perDay - 2 * (500 / 16)) < 0.02, `got ${sixteenth.perDay}`);
});

test("a refund on an earlier day gives that day back to what rolls over", () => {
  // 3,100 for December: 100 a day. On the 1st, 50 spent and 50 refunded.
  const txs = [
    pay(3100, 1),
    entry("expense", 50, noon(1)),
    entry("income", 50, noon(1), { refund: true, category: "Refund" }),
  ];
  const second = monthFigures(txs, [], 0, clock(2)).today!;
  assert.equal(Math.round(second.perDay * 100) / 100, 200);
});

test("the coming days show what each would have if nothing more is spent today", async () => {
  const { daysAhead } = await import("../src/services/monthSummary.ts");
  // 3,100 for December, 100 a day, 30 spent today (the 10th).
  const txs = [pay(3100, 1), entry("expense", 30, noon(10))];
  const now = clock(10);
  const f = monthFigures(txs, [], 0, now);
  const ahead = daysAhead(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, 0, 2);
  assert.equal(ahead.length, 2);
  // Tomorrow: today's 70 left rolls in on top of its own 100.
  const tomorrow = monthFigures(txs, [], 0, new Date(2026, 11, 11, 9)).today!;
  assert.equal(ahead[0].amount, Math.round(tomorrow.perDay * 100) / 100);
  assert.ok(ahead[1].amount > ahead[0].amount);
  // Near the month's end: only the days left in it.
  assert.equal(daysAhead(f.month.income, f.month.expenses, f.left, clock(30), f.month.usedBefore, 0, 0, 3).length, 1);
});

test("a spend tried on a coming day shows that day less the spend and the days after it as spending it then makes them; the days before it keep theirs (D24)", async () => {
  const { daysAhead, withTriedSpend } = await import("../src/services/monthSummary.ts");
  // 3,100 for December (100 a day), kept to it; nothing spent yet on the 10th.
  const txs = [pay(3100, 1), ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => entry("expense", 100, noon(d)))];
  const now = clock(10);
  const f = monthFigures(txs, [], 0, now);
  const ahead = (expenses: any[], left: number) =>
    daysAhead(f.month.income, expenses, left, now, f.month.usedBefore, f.saving, 0, 2);
  const [tomorrow, dayAfter] = ahead(f.month.expenses, f.left);
  assert.equal(tomorrow.amount, 200);
  assert.equal(dayAfter.amount, 300);
  // 50 tried tomorrow: tomorrow shows what it leaves (200 − 50, README
  // 5.5: spending entered for a coming day is taken off that day), the day
  // after gets 50 less.
  const small = withTriedSpend(f.month.expenses, f.left, now, 1, 50);
  assert.equal(small.left, f.left - 50);
  const [t1, d1] = ahead(small.expenses, small.left);
  assert.equal(t1.amount, 150);
  assert.equal(d1.amount, 250);
  // 300 tried tomorrow (100 over): shared over the 20 days left.
  const big = withTriedSpend(f.month.expenses, f.left, now, 1, 300);
  assert.equal(ahead(big.expenses, big.left)[1].amount, 95);
  // Through daysAhead: a spend tried on the day after is a purchase made on
  // that day (README 5.5, D24): tomorrow, a day before it, keeps its 200.
  const [onlyLater, triedDay] = daysAhead(
    f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, 0, 2, { ahead: 2, amount: 50 }
  );
  assert.equal(onlyLater.amount, 200, "a later spend does not change an earlier day (D24)");
  assert.equal(triedDay.amount, 250, "the day tried on shows what it would have left");
  assert.equal(triedDay.spent, 50);
  // Tried tomorrow: tomorrow shows what it would have left, the day after follows.
  const [triedTomorrow, after] = daysAhead(
    f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, 0, 2, { ahead: 1, amount: 50 }
  );
  assert.equal(triedTomorrow.amount, 150);
  assert.equal(after.amount, 250);
  // Tried today: both coming days follow.
  assert.equal(
    daysAhead(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, 0, 2, { ahead: 0, amount: 50 })[0].amount,
    150
  );
  // Nothing tried: the same lists back.
  assert.equal(withTriedSpend(f.month.expenses, f.left, now, 1, 0).expenses, f.month.expenses);
  // And the real entries are left alone.
  assert.equal(f.month.expenses.length, 9);
});

test("the coming days count pay to come as arriving on its day, but not pay already late", async () => {
  const { daysAhead } = await import("../src/services/monthSummary.ts");
  setIncomeConfirmedFrom(noon(1, 9));
  // 2,000 every two weeks (the 5th and the 19th), rent 1,200 paid; the 5th's pay ticked.
  const salary = repeating("income", 2000, noon(21, 10), { everyDays: 14 });
  const rent = repeating("expense", 1200, noon(1, 10));
  const txs = [
    entry("expense", 1200, noon(1), { recurringTransactionId: rent.id }),
    entry("income", 2000, noon(5), { recurringTransactionId: salary.id }),
    entry("expense", 100, noon(8)),
  ];
  const now = clock(12);
  const f = monthFigures(txs, [salary, rent], 0, now);
  const days = daysAhead(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, 0, 31);
  const on = (date: number) => days.find((d) => new Date(d.date).getDate() === date)!;
  // Today still counts only money in hand: held to the 700 until the 19th.
  assert.ok(f.today!.waiting, "today waits for the 19th's pay");
  assert.equal(on(18).amount, 700, "the day before payday: all that is in hand, if nothing more is spent");
  assert.equal(on(18).pay, undefined);
  // Payday: marked, and the money is there from that day on.
  assert.equal(on(19).pay, 2000);
  assert.ok(on(19).amount > on(18).amount, "the pay shows on its day");
  assert.equal(on(31).amount, 2700, "by the month's end, all of it, if nothing more is spent");
  // The month's last payday works like any other: what was left rolls in,
  // and the pay is shared out over the days to the month's end (13 days).
  assert.equal(on(19).fromEarlier, 700);
  assert.equal(on(19).share, 153.85);
  assert.equal(days.length, 19, "only this month's days");
  // The same pay, late: due the 10th, not ticked by the 12th. Not assumed.
  const lateSalary = repeating("income", 2000, noon(10, 10), { frequency: "monthly" });
  const late = monthFigures([txs[0], txs[2]], [lateSalary, rent], 0, now);
  const lateDays = daysAhead(late.month.income, late.month.expenses, late.left, now, late.month.usedBefore, late.saving, 0, 31);
  assert.ok(lateDays.every((d) => !d.pay), "no payday marked for pay that is late");
  assert.ok(lateDays.every((d) => d.amount === lateDays[0].amount), "and no jump: it stays missing until ticked");
  setIncomeConfirmedFrom(null);
});

test("nothing logged yet: unspent days still roll over, counted from when the budget was set up", async () => {
  const { daysAhead } = await import("../src/services/monthSummary.ts");
  // Pay and rent set up on the 3rd (paid by themselves); nothing entered since.
  const salary = repeating("income", 3100, noon(1, 10), { createdAt: noon(3), autoPay: true });
  const rent = repeating("expense", 900, noon(1, 10), { createdAt: noon(3), autoPay: true });
  const now = clock(12);
  const f = monthFigures([], [salary, rent], 0, now);
  const today = f.today!;
  // D13 (README 5.1): the share checks every deadline to the horizon (Feb 1,
  // D2): 2,200 to Dec 31 is 2,200 / 29 = 75.86 a day, but with January's
  // 3,100 − 900 the 4,400 must last the 60 days from the 3rd to Jan 31:
  // 4,400 / 60 = 73.33 a day. 9 days of it unspent by the 12th.
  const share = 4400 / 60;
  assert.ok(Math.abs(today.perDay - share * 10) < 0.01, `today ${today.perDay}`);
  assert.ok(today.roll && today.roll.rolledOver > 0, "the days since set-up rolled over");
  // Tomorrow carries all of today's amount if nothing is spent (the graph
  // sees the months after this one, as Today does: D2).
  const ahead = (tried?: any) =>
    daysAhead(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, 0, 2, tried, f.later);
  const [tomorrow] = ahead();
  // Exactly 733.333… rolls over; shown, the day's 733.33 and tomorrow's
  // "from earlier days" line (806.67 less the 73.33 share line, README 5.3)
  // may differ by the one cent of rounding.
  assert.ok(Math.abs(tomorrow.fromEarlier - Math.round(today.perDay * 100) / 100) <= 0.01, `${tomorrow.fromEarlier}`);
  // Trying 20 on today takes exactly 20 off tomorrow: the count does not move.
  assert.equal(ahead({ ahead: 0, amount: 20 })[0].amount, Math.round((tomorrow.amount - 20) * 100) / 100);
});

// ---------------------------------------------------------------- payday carry-over

// 1,400 every two weeks (the 1st, 15th and 29th), rent 1,200 on the 1st,
// 50 spent on the 5th; today the 12th.
const paydaySetup = (extra: any[] = [], more: any[] = []) => {
  const salary = repeating("income", 1400, noon(17, 10), { everyDays: 14 });
  const rent = repeating("expense", 1200, noon(1, 10));
  const txs = [
    entry("expense", 1200, noon(1), { recurringTransactionId: rent.id }),
    entry("income", 1400, noon(1), { recurringTransactionId: salary.id }),
    entry("expense", 50, noon(5)),
    ...extra,
  ];
  return { salary, rent, txs, recurring: [salary, rent, ...more] };
};

test("payday: what the last pay period left rolls into payday in full", async () => {
  const { daysAhead } = await import("../src/services/monthSummary.ts");
  setIncomeConfirmedFrom(noon(1, 9));
  const { txs, recurring } = paydaySetup();
  const now = clock(12);
  const f = monthFigures(txs, recurring, 0, now);
  const days = daysAhead(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, 0, 31);
  const on = (date: number) => days.find((d) => new Date(d.date).getDate() === date)!;
  setIncomeConfirmedFrom(null);
  assert.equal(on(14).amount, 150, "the last day before pay: all that is left of the first pay");
  assert.equal(on(15).pay, 1400);
  assert.equal(on(15).fromEarlier, 150, "carried into payday");
  assert.equal(on(15).share, 100, "the new pay alone, over the 14 days to the next");
  assert.equal(on(15).amount, 250);
  assert.ok(on(15).amount >= on(14).amount, "payday never shows less than the day before when nothing is spent");
  assert.equal(on(16).amount, 350);
});

test("payday carry-over: the same on the day itself, once the pay is ticked", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  const { salary, txs, recurring } = paydaySetup();
  const ticked = entry("income", 1400, noon(15), { recurringTransactionId: salary.id });
  const today = monthFigures([...txs, ticked], recurring, 0, clock(15, 9)).today!;
  setIncomeConfirmedFrom(null);
  // The 150 left from Dec 1-14 carries in whole. D13 (README 5.1): the new
  // pay is shared to the horizon (Jan 12): cash is 1,550 to Dec 28, 2,950
  // from the Dec 29 pay, 1,750 after the Jan 1 rent, so
  // s = min(1,400 / 14, (1,750 − 150) / 28) = 57.142857…; today 150 + s.
  assert.equal(Math.round(today.perDay * 100) / 100, 207.14);
  assert.equal(Math.round(today.share * 100) / 100, 57.14);
});

test("payday carry-over: a bill due just after payday comes out of the new pay, not the leftover", async () => {
  const { daysAhead } = await import("../src/services/monthSummary.ts");
  setIncomeConfirmedFrom(noon(1, 9));
  const phone = repeating("expense", 280, noon(20, 10));
  const { txs, recurring } = paydaySetup([], [phone]);
  const now = clock(12);
  const f = monthFigures(txs, recurring, 0, now);
  const days = daysAhead(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, 0, 31);
  const on = (date: number) => days.find((d) => new Date(d.date).getDate() === date)!;
  setIncomeConfirmedFrom(null);
  assert.equal(on(15).fromEarlier, 150, "the leftover is untouched by the bill");
  assert.equal(on(15).share, 80, "(1,400 − 280) over 14 days");
  assert.equal(on(15).amount, 230);
});

test("payday carry-over: spending that ran ahead of the last pay is shared out kindly, never carried", async () => {
  const { daysAhead } = await import("../src/services/monthSummary.ts");
  setIncomeConfirmedFrom(noon(1, 9));
  // 300 more on the 10th: the first pay had only 150 to spare.
  const { txs, recurring } = paydaySetup([entry("expense", 300, noon(10))]);
  const now = clock(12);
  const f = monthFigures(txs, recurring, 0, now);
  const days = daysAhead(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, 0, 31);
  const on = (date: number) => days.find((d) => new Date(d.date).getDate() === date)!;
  setIncomeConfirmedFrom(null);
  assert.ok(on(15).fromEarlier <= 0, "nothing carried");
  // 150 short, shared over the 14 days: 1,250 / 14.
  assert.equal(on(15).amount, 89.29);
});

test("payday carry-over: the new pay keeps back its share of the saving", async () => {
  const { daysAhead } = await import("../src/services/monthSummary.ts");
  setIncomeConfirmedFrom(noon(1, 9));
  const { txs, recurring } = paydaySetup();
  const now = clock(12);
  // A saving of 420 a month: each of the three 1,400 paychecks keeps back 140.
  const f = monthFigures(txs, recurring, 420, now);
  const days = daysAhead(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, 0, 31);
  const on = (date: number) => days.find((d) => new Date(d.date).getDate() === date)!;
  setIncomeConfirmedFrom(null);
  assert.equal(on(15).share, 90, "(1,400 − 140) over 14 days");
  assert.equal(on(14).amount, 10, "the first pay kept back its 140 too");
  assert.equal(on(15).fromEarlier, 10);
});

test("payday carry-over: a bill from before payday, ticked late, changes nothing", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  const water = repeating("expense", 150, noon(10, 10));
  const { salary, txs, recurring } = paydaySetup([], [water]);
  const ticked = entry("income", 1400, noon(15), { recurringTransactionId: salary.id });
  const unpaid = monthFigures([...txs, ticked], recurring, 0, clock(16)).today!;
  // Ticked on the 16th: saved that day, due the 10th.
  const paidLate = entry("expense", 150, noon(16) - 7200000, {
    recurringTransactionId: water.id,
    scheduledFor: noon(10),
  });
  const paid = monthFigures([...txs, ticked, paidLate], recurring, 0, clock(16)).today!;
  setIncomeConfirmedFrom(null);
  assert.equal(Math.round(paid.perDay * 100) / 100, Math.round(unpaid.perDay * 100) / 100);
  // D13: whether paid late or not, the Dec 10 bill is before the new pay;
  // the new run's share checks every deadline to Jan 12: 1,400 to Dec 28,
  // 2,800 from the Dec 29 pay, 1,600 after the Jan 1 rent, 1,450 after the
  // Jan 10 water bill: s = 1,450 / 28 = 51.79 (the same either way).
  assert.equal(Math.round(paid.share * 100) / 100, 51.79, "the bill is not taken from the new pay");
});

test("payday carry-over: a balance that matches, given on payday, changes nothing", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  const { salary, txs, recurring } = paydaySetup();
  const ticked = entry("income", 1400, noon(15) - 3 * 3600000, { recurringTransactionId: salary.id });
  const balance = entry("income", 0, noon(15), { isAdjustment: true });
  const today = monthFigures([...txs, ticked, balance], recurring, 0, clock(15, 13)).today!;
  setIncomeConfirmedFrom(null);
  // As with no balance given: 150 carried in, 57.14 the day's share (D13,
  // see "the same on the day itself").
  assert.equal(Math.round(today.perDay * 100) / 100, 207.14);
  assert.equal(Math.round(today.share * 100) / 100, 57.14);
});

test("payday carry-over: a balance that matches, given after payday, keeps what rolled over", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  const { salary, txs, recurring } = paydaySetup();
  const ticked = entry("income", 1400, noon(15), { recurringTransactionId: salary.id });
  const balance = entry("income", 0, noon(16), { isAdjustment: true });
  const today = monthFigures([...txs, ticked, balance], recurring, 0, clock(16, 15)).today!;
  setIncomeConfirmedFrom(null);
  // D13: 150 + 57.142857… from earlier days, 57.142857… today's share.
  assert.equal(Math.round(today.perDay * 100) / 100, 264.29, "207.14 from earlier days, 57.14 today's share");
});

// ---------------------------------------------------------------- balance given

test("Update balance with the same amount changes nothing: what rolled over stays", () => {
  const salary = repeating("income", 3000, noon(1, 10));
  const rent = repeating("expense", 900, noon(1, 10));
  const base = [
    entry("income", 3000, noon(1), { recurringTransactionId: salary.id }),
    entry("expense", 900, noon(1), { recurringTransactionId: rent.id }),
  ];
  const before = monthFigures(base, [salary, rent], 0, clock(12)).today!;
  const same = entry("income", 0, noon(12), { isAdjustment: true, createdAt: clock(12, 11).getTime() });
  const after = monthFigures([...base, same], [salary, rent], 0, clock(12, 13)).today!;
  assert.equal(Math.round(after.perDay * 100) / 100, Math.round(before.perDay * 100) / 100);
  assert.ok(after.roll && after.roll.rolledOver > 0);
});

test("a matching balance after an overspend and a morning purchase leaves the breakdown as it was", () => {
  // 3,100 for December, 1,500 over on the 5th, 30 spent the morning of the 10th.
  const base = [
    entry("income", 3100, noon(1)),
    entry("expense", 1500, noon(5)),
    entry("expense", 30, noon(10) - 3 * 3600000, { createdAt: noon(10) - 3 * 3600000 }),
  ];
  const same = entry("income", 0, noon(10), { isAdjustment: true, createdAt: noon(10) });
  const without = monthFigures(base, [], 0, clock(11)).today!;
  const withIt = monthFigures([...base, same], [], 0, clock(11)).today!;
  assert.equal(Math.round(withIt.perDay * 100) / 100, Math.round(without.perDay * 100) / 100);
  assert.equal(Math.round(withIt.share * 100) / 100, Math.round(without.share * 100) / 100);
});

test("a lower balance is spending not entered: it comes off what rolled over first", () => {
  // 3,100 for December (100 a day), nothing entered: 1,000 to spend on the 10th.
  const pay = entry("income", 3100, noon(1));
  // The bank says 2,700: 400 went unentered.
  const less = entry("expense", 400, noon(10), { isAdjustment: true, createdAt: clock(10, 9).getTime() });
  const today = monthFigures([pay, less], [], 0, clock(10, 12)).today!;
  assert.equal(Math.round(today.perDay * 100) / 100, 600, "1,000 less the 400");
  assert.equal(Math.round(today.share * 100) / 100, 100, "the days ahead keep their share");
});

test("a higher balance is new money: shared over the days left, never all on one day", () => {
  const pay = entry("income", 3100, noon(1));
  // The bank says 3,540: 440 more than the entries.
  const more = entry("income", 440, noon(10), { isAdjustment: true, createdAt: clock(10, 9).getTime() });
  const today = monthFigures([pay, more], [], 0, clock(10, 12)).today!;
  // Each of the 22 days from the 10th gets 20 more; the 900 rolled over stays.
  assert.equal(Math.round(today.share * 100) / 100, 120);
  assert.equal(Math.round(today.perDay * 100) / 100, 1020);
});

test("a starting balance entered on day one is spread over the month, not handed out at once", () => {
  // A new budget: the first thing entered is the balance, 3,100, on the 10th.
  const start = entry("income", 3100, noon(10), { isAdjustment: true, createdAt: clock(10, 9).getTime() });
  const today = monthFigures([start], [], 0, clock(10, 12)).today!;
  assert.equal(Math.round(today.perDay * 100) / 100, Math.round((3100 / 22) * 100) / 100);
});

test("after an over day, the coming days show what it took from them", async () => {
  const { daysAhead } = await import("../src/services/monthSummary.ts");
  // 3,100 for December (100 a day), kept to it, then 300 spent on the 10th.
  const txs = [pay(3100, 1), ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => entry("expense", 100, noon(d))), entry("expense", 300, noon(10))];
  const now = clock(10);
  const f = monthFigures(txs, [], 0, now);
  const [tomorrow, next] = daysAhead(f.month.income, f.month.expenses, f.left, now, f.month.usedBefore, f.saving, 0, 2);
  // 200 over, shared over the 21 days left: each is about 9.52 lower.
  assert.equal(tomorrow.share, 100);
  assert.equal(tomorrow.fromEarlier, -9.52);
  assert.equal(tomorrow.amount, 90.48);
  assert.equal(next.share + next.fromEarlier, next.amount);
  // A day kept to its share shows nothing from earlier days.
  const kept = monthFigures(txs.slice(0, 10), [], 0, now).today!;
  assert.equal(Math.round((kept.perDay - kept.share) * 100) / 100, 0);
});

// ---------------------------------------------------------------- how it is worked out

test("how today's number is worked out: the lines add up, for the month and until payday", async () => {
  const { explainToday } = await import("../src/services/explainToday.ts");
  const add = (lines: { amount: number }[]) => Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
  // The month: 3,000 pay, 900 rent, 120 spent, 40 of it today; saving 300.
  const salary = repeating("income", 3000, noon(1, 10));
  const rent = repeating("expense", 900, noon(1, 10));
  const txs = [
    entry("income", 3000, noon(1), { recurringTransactionId: salary.id }),
    entry("expense", 900, noon(1), { recurringTransactionId: rent.id }),
    entry("expense", 80, noon(5)),
    entry("expense", 40, noon(12)),
  ];
  const f = monthFigures(txs, [salary, rent], 300, clock(12, 15));
  const how = explainToday(f.today, { income: f.month.income, expenses: f.month.expenses, setAside: f.saving, behind: 0 })!;
  assert.equal(how.have.kind, "month");
  assert.equal(how.have.total, f.left, "what there is to spend is the month's left");
  assert.equal(add(how.have.lines), how.have.total);
  assert.equal(Math.round((how.today.share + how.today.fromEarlier - how.today.spent) * 100) / 100, how.today.left);
  assert.equal(how.today.left, Math.round(f.today!.left * 100) / 100, "the same as Today shows");
  assert.equal(how.today.spent, 40);

  // Until payday: biweekly 1,400, the next on the 15th.
  setIncomeConfirmedFrom(noon(1, 9));
  const { txs: p, recurring } = paydaySetup([entry("expense", 25, noon(12))]);
  const g = monthFigures(p, recurring, 0, clock(12, 15));
  setIncomeConfirmedFrom(null);
  const how2 = explainToday(g.today, { income: g.month.income, expenses: g.month.expenses, setAside: g.saving, behind: 0 })!;
  assert.equal(how2.have.kind, "hand");
  assert.equal(add(how2.have.lines), how2.have.total);
  // 1,400 in, 1,200 rent, 50 and 25 spent: 125 in hand now.
  assert.equal(how2.have.total, 125);
  assert.equal(how2.have.days, 3, "the 12th, 13th and 14th");
  assert.equal(how2.today.left, Math.round(g.today!.left * 100) / 100);
});

test("pay still to come: counted in the month's plan, and the How sheet shows it on its own line", async () => {
  const { explainToday } = await import("../src/services/explainToday.ts");
  // 8,025.90 in hand on the 1st, 2,500 pay due on the 17th, 300 spent on the 6th.
  setIncomeConfirmedFrom(noon(1, 9));
  const pay = repeating("income", 2500, noon(17, 10));
  const txs = [entry("income", 8025.9, noon(1)), entry("expense", 300, noon(6))];
  const now = clock(13, 15);
  const f = monthFigures(txs, [pay], 0, now);
  const today = f.today!;
  // D4 (README 6): the How sheet totals the smaller of the money until
  // payday (A = 7,725.90) and the month (L = 10,225.90, with the pay to
  // come), so it matches "Can I afford it?": A, headed "until payday", and
  // the pay to come is not counted in it.
  assert.equal(today.basis.kind, "hand");
  assert.ok(today.waiting, "the payday is still shown");
  const how = explainToday(today, { income: f.month.income, expenses: f.month.expenses, setAside: 0, behind: 0, now })!;
  const line = (key: string) => how.have.lines.find((l) => l.key === key)?.amount;
  assert.equal(line("how.received"), 8025.9);
  assert.equal(line("how.to_come"), undefined);
  assert.equal(how.have.total, 7725.9);
  assert.equal(f.left, 10225.9);
  // Spending most of it: now the money in hand sets the number, and the
  // pay really is not counted until it arrives.
  const low = monthFigures([...txs, entry("expense", 7500, noon(10))], [pay], 0, now);
  assert.equal(low.today!.basis.kind, "hand");
  setIncomeConfirmedFrom(null);
});

test("the first number: what is left, cut into one slice a day, is today's amount", async () => {
  const { explainToday } = await import("../src/services/explainToday.ts");
  // A budget set up today (the 13th): 8,025.90 in, rent 1,200 still due on
  // the 20th, 2,500 pay on the 17th.
  setIncomeConfirmedFrom(noon(1, 9));
  const set = (extra: any = {}) => ({ createdAt: clock(13, 9).getTime(), ...extra });
  const pay = repeating("income", 2500, noon(17, 10), set());
  const rent = repeating("expense", 1200, noon(20, 10), set());
  const txs = [entry("income", 8025.9, noon(13), set())];
  const now = clock(13, 10);
  const f = monthFigures(txs, [pay, rent], 0, now);
  const how = explainToday(f.today, { income: f.month.income, expenses: f.month.expenses, setAside: f.saving, behind: 0, now })!;
  // D4: the slide totals min(A, L): A = 8,025.90 until the 17th (L is
  // 9,325.90), over the 4 days to payday.
  assert.equal(how.have.kind, "hand");
  assert.equal(how.have.days, 4, "the 13th to the 16th");
  assert.equal(how.have.total, 8025.9);
  // D13 (README 5.1): the day's amount checks every deadline to the horizon
  // (Jan 17): 9,325.90 must last the 35 days to Jan 16: 266.45 a day.
  assert.equal(Math.round(f.today!.perDay * 100) / 100, 266.45);
  // Little in hand until payday: A = 200 over the 4 days until then, and
  // the day's amount 1,500 / 35 = 42.86 (D13).
  const low = [entry("income", 200, noon(13), set())];
  const g = monthFigures(low, [pay, rent], 0, now);
  const how2 = explainToday(g.today, { income: g.month.income, expenses: g.month.expenses, setAside: g.saving, behind: 0, now })!;
  assert.equal(how2.have.kind, "hand");
  assert.equal(how2.have.days, 4, "the 13th to the 16th");
  assert.equal(how2.have.total, 200);
  assert.equal(Math.round(g.today!.perDay * 100) / 100, 42.86);
  setIncomeConfirmedFrom(null);
});

// ---------------------------------------------------------------- money that comes in mid-month

test("a gift mid-month is shared over the days left, not handed to days already gone", () => {
  setIncomeConfirmedFrom(noon(1, 9));
  // 3,100 on the 1st, 100 spent every day; a 500 gift comes in on the 20th.
  const salary = repeating("income", 3100, noon(1, 10));
  const txs: any[] = [
    entry("income", 3100, noon(1), { recurringTransactionId: salary.id, scheduledFor: noon(1), isManual: true }),
  ];
  for (let d = 1; d <= 19; d++) txs.push(entry("expense", 100, noon(d)));
  const before = monthFigures(txs, [salary], 0, clock(20, 9)).today!;
  const gift = entry("income", 500, noon(20), { createdAt: clock(20, 11).getTime() });
  const after = monthFigures([...txs, gift], [salary], 0, clock(20, 12)).today!;
  assert.equal(before.perDay, 100);
  // New money from its own day on (README 5.2 rule 5). D13 (README 5.1): the
  // share checks every deadline to the horizon (Feb 1): the 1,700 in hand
  // with January's 3,100 must last the 43 days from the 20th to Jan 31:
  // 4,800 / 43 = 111.63 (the month alone would give 1,700 / 12 = 141.67).
  assert.equal(Math.round(after.perDay * 100) / 100, 111.63);
  // Typed in on the 25th for the 20th: it still counts from the 20th.
  const late = { ...gift, createdAt: clock(25, 9).getTime() };
  const onTime = monthFigures([...txs, gift], [salary], 0, clock(25, 9)).today!;
  const typedLate = monthFigures([...txs, late], [salary], 0, clock(25, 9)).today!;
  assert.equal(typedLate.perDay, onTime.perDay);
  setIncomeConfirmedFrom(null);
});

test("only a bank balance, then pay logged when it comes: it starts on its day", () => {
  // Set up on the 13th with just the balance (2,140), rent paid on the 15th
  // as spending, 1,400 of pay logged on the 19th.
  const balance = planCorrection({ transactions: [], recurringTransactions: [], goal: 0, now: clock(13, 9), balance: 2140, uid: "u" });
  const txs: any[] = [{ ...balance.entry, id: "c1" }, entry("expense", 30, noon(13)), entry("expense", 1200, noon(15))];
  const first = monthFigures(txs.slice(0, 1), [], 0, clock(13, 9)).today!;
  assert.equal(Math.round(first.perDay * 100) / 100, 112.63, "2,140 over the 19 days left");
  const before = monthFigures(txs, [], 0, clock(19, 9)).today!;
  const pay = entry("income", 1400, noon(19), { createdAt: clock(19, 10).getTime() });
  const after = monthFigures([...txs, pay], [], 0, clock(19, 12)).today!;
  // What the quiet days saved up stays, and the pay adds its share of the
  // 13 days from the 19th: 1,400 / 13 = 107.69.
  assert.equal(Math.round((after.perDay - before.perDay) * 100) / 100, 107.69);
});

test("once a bank balance is given, the breakdown starts from the bank, not from the difference it made", async () => {
  const { explainToday } = await import("../src/services/explainToday.ts");
  setIncomeConfirmedFrom(noon(1, 9));
  // 3,000 pay on the 1st (in), 3,042 of bills: 2,000 rent paid, 1,042 on
  // autopay on the 5th, 80 phone still to come on the 20th. The entries
  // say the bank has -42; the bank says 500.
  const salary = repeating("income", 3000, noon(1, 10), { createdAt: clock(13, 8).getTime() });
  const rent = repeating("expense", 2000, noon(2, 10), { createdAt: clock(13, 8).getTime() });
  const car = repeating("expense", 1042, noon(5, 10), { autoPay: true, createdAt: clock(13, 8).getTime() });
  const phone = repeating("expense", 80, noon(20, 10), { createdAt: clock(13, 8).getTime() });
  const now = clock(13, 9);
  const base = [
    entry("income", 3000, noon(1), { recurringTransactionId: salary.id, scheduledFor: noon(1), createdAt: clock(13, 8).getTime(), isManual: true }),
    entry("expense", 2000, noon(2), { recurringTransactionId: rent.id, scheduledFor: noon(2), createdAt: clock(13, 8).getTime() }),
  ];
  const plan = planCorrection({ transactions: base, recurringTransactions: [salary, rent, car, phone], goal: 0, now, balance: 500, uid: "u" });
  const txs = [...base, { ...plan.entry, id: "c1" }];
  const f = monthFigures(txs, [salary, rent, car, phone], 0, now);
  const how = explainToday(f.today, { income: f.month.income, expenses: f.month.expenses, setAside: 0, behind: 0, now })!;
  const line = (key: string) => how.have.lines.find((l) => l.key === key)?.amount;
  assert.equal(line("how.in_bank"), 500, "the balance as typed");
  assert.equal(plan.entry.amount, 542, "the difference the balance made");
  assert.equal(line("how.bills_before"), -80, "the phone bill still to come out");
  assert.equal(line("how.balance"), undefined, "no '+542' line");
  // D23 (README §4.2): the bills (3,122 a month) are 122 more than the pay
  // (3,000), so cash(t) falls by 122 every month and the window runs to the
  // cap, Jan 12, 2028. From cash(Dec 31) = 420: Jan 2027 to Dec 2027, 12 x
  // (3,000 - 3,122) = -1,464; Jan 1-5, 2028: +3,000 - 2,000 - 1,042 = -42
  // more: the lowest is -1,506 below cash(P - 1), so 1,506 is held (Ahead).
  // (Under the old horizon, Feb 1, only January's 122 was held.)
  assert.equal(line("how.bills_later"), -1506, "the year's bills the pay can't cover");
  assert.equal(how.have.total, -1086, "500 in the bank, 80 still to pay, 1,506 held for the year");
  setIncomeConfirmedFrom(null);
});

test("the bank line is the balance as given, with savings from earlier months and card spending", async () => {
  const { explainToday } = await import("../src/services/explainToday.ts");
  const { cardOwed } = await import("../src/services/creditCard.ts");
  setIncomeConfirmedFrom(noon(1, 9));
  // 3,000 pay in, 500 saved from earlier months, 200 bought on a card, then
  // a balance of 2,900 given on the 13th.
  const salary = repeating("income", 3000, noon(1, 10));
  const base = [
    entry("income", 3000, noon(1), { recurringTransactionId: salary.id, scheduledFor: noon(1), isManual: true }),
    entry("expense", 200, noon(5), { paymentType: "credit" }),
  ];
  const now = clock(13, 9);
  const plan = planCorrection({ transactions: base, recurringTransactions: [salary], goal: 0, now, balance: 2900, carried: 500, uid: "u" });
  const txs = [...base, { ...(plan.entry ?? plan.pin), id: "c1" }];
  const f = monthFigures(txs, [salary], 0, now, 500);
  const owed = cardOwed(txs, [salary], now).owed;
  const how = explainToday(f.today, { income: f.month.income, expenses: f.month.expenses, setAside: 0, behind: 0, now, carried: 500, owed })!;
  const line = (key: string) => how.have.lines.find((l) => l.key === key)?.amount;
  assert.equal(line("how.in_bank"), 2900, "what was typed");
  assert.equal(line("home.savings_note"), -500, "savings are kept apart");
  assert.equal(line("home.card_owed"), -owed);
  assert.equal(how.have.total, f.left);
  setIncomeConfirmedFrom(null);
});

test("a gift typed in before its day counts from its day once ticked, and does not lower the day's share", async () => {
  const { explainToday } = await import("../src/services/explainToday.ts");
  setIncomeConfirmedFrom(noon(1, 9));
  const salary = repeating("income", 3100, noon(1, 10));
  const txs: any[] = [entry("income", 3100, noon(1), { recurringTransactionId: salary.id, scheduledFor: noon(1), isManual: true })];
  for (let d = 1; d <= 19; d++) txs.push(entry("expense", 100, noon(d)));
  // Typed in on the 10th for the 20th: nothing changes until the 20th.
  const early = entry("income", 500, noon(20), { createdAt: clock(10, 9).getTime() });
  const tenth = monthFigures([...txs.filter((tx) => tx.date <= noon(10)), early], [salary], 0, clock(10, 21)).today!;
  assert.equal(tenth.perDay, 100);
  // D1 / README 2.3: entered ahead, it waits for a tick, also on its day;
  // once ticked on the 20th it counts from that day.
  const twentieth = monthFigures([...txs, { ...early, paidByCheck: true }], [salary], 0, clock(20, 12)).today!;
  // D13: as in "a gift mid-month", 4,800 / 43 days to Jan 31.
  assert.equal(Math.round(twentieth.perDay * 100) / 100, 111.63);
  // After an overspend, a gift raises the day's own share a little and
  // leaves what earlier days left as it was.
  const over = [txs[0], entry("expense", 1500, noon(5))];
  for (let d = 6; d <= 19; d++) over.push(entry("expense", 50, noon(d)));
  const read = (list: any[]) => {
    const f = monthFigures(list, [salary], 0, clock(20, 12));
    return explainToday(f.today, { income: f.month.income, expenses: f.month.expenses, setAside: 0, behind: 0 })!.today;
  };
  const before = read(over);
  const after = read([...over, entry("income", 10, noon(20), { createdAt: clock(20, 11).getTime() })]);
  assert.ok(after.share > before.share, "the share goes up, not down");
  assert.ok(Math.abs(after.fromEarlier - before.fromEarlier) <= 0.02, "what earlier days left is unchanged");
  setIncomeConfirmedFrom(null);
});

test("the savings jar: moves from Today, each month's leftover and this month's saving, each counted once", async () => {
  const { savingsJar, carryInto } = await import("../src/services/savings.ts");
  // From October: October left 450 over, November overspent by 100 but had
  // 50 moved into the jar on the 20th, December (now) has 300 of its saving
  // kept so far and 20 moved in today.
  const txs = [
    entry("income", 3000, noon(1, 9)), entry("expense", 2550, noon(10, 9)),
    entry("income", 3000, noon(1, 10)), entry("expense", 3050, noon(10, 10)),
    entry("expense", 50, noon(20, 10), { toSavings: true, category: "Savings" }),
    entry("income", 3000, noon(1)),
    entry("expense", 20, noon(13), { toSavings: true, category: "Savings" }),
  ];
  const start = 2026 * 12 + 9;
  const now = clock(13, 15);
  const jar = savingsJar(txs, [], start, 300, now);
  // Newest first: November ended after its move on the 20th. November left
  // -100 after that move: Behind, inside Left to spend, never in the jar
  // (D9, MR-26); the move itself is +50.
  assert.deepEqual(jar.entries.map((e) => [e.kind, e.amount]), [
    ["now", 300], ["move", 20], ["move", 50], ["month", 450],
  ]);
  assert.equal(jar.total, 820);
  // The months that ended plus their moves are the savings figure, plus
  // the moves taken out of them.
  assert.equal(450 - 100 + 50, carryInto(txs, [], start, 2026 * 12 + 11, now) + 50);
  // Put leftover into savings off: only the moves and this month's saving.
  assert.equal(savingsJar(txs, [], null, 300, now).total, 370);
});

test("moving what is left today into the jar empties today, and nothing of it rolls into tomorrow", () => {
  // 3,100 on the 1st: 100 a day, nothing spent until the 10th (so 1,000 by
  // then), 40 spent on the 10th, then the 960 left is moved into the jar.
  const txs = [entry("income", 3100, noon(1)), entry("expense", 40, noon(10, 11), { createdAt: clock(10, 12).getTime() })];
  const before = monthFigures(txs, [], 0, clock(10, 18)).today!;
  assert.equal(before.left, 960);
  const moved = [...txs, entry("expense", 960, clock(10, 19).getTime(), { toSavings: true, category: "Savings", createdAt: clock(10, 19).getTime() })];
  assert.equal(monthFigures(moved, [], 0, clock(10, 20)).today!.left, 0, "today is emptied");
  // Tomorrow gets its own share and nothing rolled over.
  assert.equal(Math.round(monthFigures(moved, [], 0, clock(11, 9)).today!.perDay * 100) / 100, 100);
});

test("taking money out of the jar: off the jar, into that day in full, and not counted as earned", async () => {
  const { savingsJar } = await import("../src/services/savings.ts");
  // 3,100 on the 1st, 100 a day, nothing spent. 500 moved into the jar on the
  // 5th; 200 taken back out on the 20th.
  const moved = entry("expense", 500, noon(5), { toSavings: true, category: "Savings", createdAt: clock(5, 13).getTime() });
  const taken = entry("income", 200, noon(20), { fromSavings: true, category: "Savings", createdAt: clock(20, 13).getTime() });
  const txs = [entry("income", 3100, noon(1)), moved, taken];
  const jar = savingsJar(txs, [], null, 0, clock(20, 15));
  assert.equal(jar.total, 300, "500 in, 200 out");
  assert.deepEqual(jar.entries.map((e) => e.kind), ["take", "move"]);
  // The 200 comes into the 20th in full, the mirror of a move in (the
  // user's decision of 2026-12-26; it was shared over the 12 days left
  // before, 16.67 a day).
  const before = monthFigures([txs[0], moved], [], 0, clock(20, 9)).today!;
  const after = monthFigures(txs, [], 0, clock(20, 15)).today!;
  assert.equal(Math.round((after.perDay - before.perDay) * 100) / 100, 200);
  // Not money earned, and the move is not money spent.
  const month = summarizeMonth(txs, [], 2026, 11);
  assert.equal(month.earned, 3100);
  assert.equal(month.spent, 0);
});

test("money taken out of the jar, or a refund, is not kept back as saving again", () => {
  // 300 in, a saving of 500 set: all 300 is kept back, nothing to spend.
  const pay300 = entry("income", 300, noon(1));
  const before = monthFigures([pay300], [], 500, clock(10, 9));
  const taken = entry("income", 200, noon(10), { fromSavings: true, category: "Savings", createdAt: clock(10, 8).getTime() });
  const after = monthFigures([pay300, taken], [], 500, clock(10, 9));
  // The 200 taken out is there to spend, not saved again.
  assert.equal(toCentsLocal(after.left - before.left), 200);
  const refund = entry("income", 50, noon(10), { refund: true, createdAt: clock(10, 8).getTime() });
  const refunded = monthFigures([pay300, refund], [], 500, clock(10, 9));
  assert.equal(toCentsLocal(refunded.left - before.left), 50);
});
const toCentsLocal = (value: number) => Math.round(value * 100) / 100;
