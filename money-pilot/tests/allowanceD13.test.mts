// The daily allowance engine (README §5.1, D13), How Today (D4) and
// "Can I afford it?" (README §6): what the regression tests MR-09 .. MR-69
// do not already pin down. Figures are worked by hand in whole cents.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { monthFigures, makeCarry } from "../src/services/monthSummary.ts";
import { explainToday } from "../src/services/explainToday.ts";
import { affordCheck } from "../src/services/afford.ts";
import { planCorrection } from "../src/services/correction.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";

afterEach(() => setIncomeConfirmedFrom(null));

const DEC = 11;
const noon = (day: number, month = DEC, year = 2026) => new Date(year, month, day, 12).getTime();
const at = (day: number, hour: number, month = DEC) => new Date(2026, month, day, hour);
const cents = (value: number) => Math.round(value * 100);
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `d13-${n++}`,
  type,
  amount,
  date,
  createdAt: date,
  description: "x",
  category: type === "income" ? "Other Income" : "Food",
  userId: "u",
  ...extra,
});
const repeating = (id: string, type: string, amount: number, start: number, extra: any = {}) => ({
  id,
  type,
  amount,
  name: id,
  category: type === "income" ? "Salary" : "Bills",
  frequency: "monthly",
  startDate: start,
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
  ...extra,
});
const tick = (template: any, day: number, extra: any = {}) =>
  entry(template.type, template.amount, noon(day), {
    recurringTransactionId: template.id,
    scheduledFor: noon(day),
    paidByCheck: true,
    ...extra,
  });

/**
 * examples.md E8: pay 2,000 every other Tuesday (Dec 1 ticked, Dec 15 late,
 * Dec 29, Jan 12), phone 60 on autopay Dec 10, rent 1,200 Dec 20, internet
 * 80 Dec 26, saving 300, 160 spent Dec 5 and Dec 12.
 */
const e8 = () => {
  setIncomeConfirmedFrom(noon(20, 10));
  const pay = repeating("pay", "income", 2000, noon(1), { frequency: "biweekly", everyDays: 14 });
  const rec = [
    pay,
    repeating("phone", "expense", 60, noon(10, 10), { autoPay: true }),
    repeating("rent", "expense", 1200, noon(20, 10)),
    repeating("internet", "expense", 80, noon(26, 10)),
  ];
  const txs = [tick(pay, 1, { occurrenceKey: "2026-12-01" }), entry("expense", 160, noon(5)), entry("expense", 160, noon(12))];
  return { txs, rec };
};

test("pay that goes late re-spreads the money in hand from its due day (E8)", () => {
  const { txs, rec } = e8();
  // Dec 15: the pay is due and not ticked (D1), so P moves to Dec 29 and
  // A = 24,000 (rent and internet held, the Dec 1 share 10,000 saved). The
  // run starts again that day with nothing carried in: s = min(24,000 / 14,
  // (24,000 + 190,000 − 6,000) / 28) = 1,714.2857…; today = 17.14.
  const dec15 = monthFigures(txs, rec, 300, at(15, 10)).today!;
  assert.equal(cents(dec15.waiting!.inHand), 24000);
  assert.equal(cents(dec15.perDay), 1714);
  // Round 4 decision 2 (the user's, 2026-12-24; r4-1): from Dec 16 the
  // Dec 15 pay is overdue: out of L and of the month's saving shares. The
  // saving (300) is then shared over the Dec 1 and Dec 29 pay, 150 each, so
  // A = 162,000 − 128,000 − 15,000 = 19,000 (B 162,000; DueBeforeP rent and
  // internet 128,000). The run from Dec 15 is worked again with it: s =
  // 19,000 / 14 = 1,357.14…; nothing spent on the 15th and 16th: Dec 17 =
  // 19,000 − 1,357.1429 × 11 = 4,071.43 → 40.71 (README §5.3, E8). (Under
  // the old rule, which kept the late pay in the plan: 51.43.)
  const dec17 = monthFigures(txs, rec, 300, at(17, 10)).today!;
  assert.equal(cents(dec17.waiting!.inHand), 19000);
  assert.equal(cents(dec17.perDay), 4071);
  assert.equal(cents(dec17.share), 1357);
});

test("spending exactly what is shown every day keeps every deadline funded (README §5.4)", () => {
  // Set up Dec 1 at 7:00: balance 500, pay 1,500 on the 1st and 15th
  // (waits for a tick, ticked on its day), rent 1,700 on the 3rd, car 400 on
  // the 20th, phone 90 on the 28th. Each morning the amount shown is spent.
  setIncomeConfirmedFrom(at(1, 6).getTime());
  const setUp = { createdAt: at(1, 7).getTime() };
  const pay = repeating("pay", "income", 1500, noon(1), { ...setUp, semiDays: [1, 15], frequency: "semimonthly" });
  const rent = repeating("rent", "expense", 1700, noon(3), setUp);
  const car = repeating("car", "expense", 400, noon(20), setUp);
  const phone = repeating("phone", "expense", 90, noon(28), setUp);
  const rec = [pay, rent, car, phone];
  // Setup asks about the pay due that day (README D19): not in the 500 yet
  // (it is ticked later that day, as new money).
  const balance = planCorrection({ transactions: [], recurringTransactions: rec, goal: 0, now: at(1, 7), balance: 500, uid: "u", sameDayIn: { "tick-pay-2026-12-01": false } });
  const txs: any[] = [{ ...balance.entry, id: "bal" }, tick(pay, 1)];
  for (let day = 1; day <= 31; day++) {
    if (day === 3) txs.push(tick(rent, 3));
    if (day === 15) txs.push(tick(pay, 15));
    if (day === 20) txs.push(tick(car, 20));
    if (day === 28) txs.push(tick(phone, 28));
    const morning = monthFigures(txs, rec, 0, at(day, 8));
    assert.ok(morning.available >= 0, `Dec ${day}: feasible in the morning (${morning.available})`);
    const shown = morning.today!.left;
    assert.ok(shown >= 0, `Dec ${day}: nothing shown below 0 (${shown})`);
    if (shown > 0) txs.push(entry("expense", shown, noon(day), { createdAt: at(day, 9).getTime() }));
    // After it, every deadline up to the horizon is still funded.
    const evening = monthFigures(txs, rec, 0, at(day, 21));
    assert.ok(evening.available >= 0, `Dec ${day}: A after spending ${evening.available}`);
  }
});

test("what a day leaves rolls into the next in full", () => {
  const { txs, rec } = e8();
  // Dec 17 and Dec 18 with nothing more spent: tomorrow = today + s.
  const dec17 = monthFigures(txs, rec, 300, at(17, 10)).today!;
  const dec18 = monthFigures(txs, rec, 300, at(18, 10)).today!;
  // Exactly: Dec 17 = 19,000 − 11 s, Dec 18 = 19,000 − 10 s = Dec 17 + s,
  // with s = 19,000 / 14 (round 4: the overdue Dec 15 pay is out, see E8).
  // Each day's amount is rounded on its own (README §5.3), so the sum is
  // worked from the exact amounts, not from Dec 17's rounded one.
  const s = 19000 / 14;
  assert.equal(cents(dec17.perDay), Math.round(19000 - 11 * s));
  assert.equal(cents(dec18.perDay), Math.round(19000 - 10 * s));
  assert.equal(cents(dec17.share), Math.round(s));
  assert.ok(dec18.roll && dec18.roll.rolledOver > 0);
});

test("How Today with savings split (D3) and a balance given: the lines add up to A", () => {
  // Pay 2,000 on the 1st (ticked) and the 21st; 400 spent; a balance of
  // 2,100 given Dec 10. Earlier months left 1,000: 600 kept as savings, 400
  // rollover. B = 2,100 typed + 600 savings = 2,700 in the bank.
  setIncomeConfirmedFrom(noon(20, 10));
  const pay1 = repeating("pay1", "income", 2000, noon(1, 10));
  const pay2 = repeating("pay2", "income", 2000, noon(21, 10));
  const rec = [pay1, pay2];
  const carry = makeCarry({ total: 1000, saved: 600, movedBefore: 0, unconfirmed: 0, bridge: 0 });
  const base = [tick(pay1, 1), entry("expense", 400, noon(5))];
  const plan = planCorrection({ transactions: base, recurringTransactions: rec, goal: 0, now: at(10, 9), balance: 2100, carried: carry, uid: "u" });
  const txs = [...base, ...(plan.entry ? [{ ...plan.entry, id: "bal" }] : [])];
  const now = at(12, 15);
  const f = monthFigures(txs, rec, 0, now, carry);
  const how = explainToday(f.today, {
    income: f.month.income,
    expenses: f.month.expenses,
    setAside: f.saving,
    behind: f.rollover,
    now,
    carried: carry,
    owed: 0,
    held: 0,
  })!;
  const sum = Math.round(how.have.lines.reduce((total, line) => total + line.amount, 0) * 100) / 100;
  assert.equal(sum, how.have.total, "the lines add up");
  assert.equal(how.have.total, Math.min(f.available, f.left), "D4: the smaller of A and L");
  assert.equal(how.have.lines.find((line) => line.key === "how.spent"), undefined, "no made-up 'Spent' line");
});

test("Can I afford it on the last day of the month: a spread answer without next month's figures", () => {
  // 3,100 in on the 1st, nothing else: Dec 31 has everything left today, so
  // a price within most but above today's left is "go easier"; tomorrow is
  // a new month, so no before/after amounts are given.
  const txs = [entry("income", 3100, noon(1))];
  const now = at(31, 10);
  const figures = monthFigures(txs, [], 0, now);
  const left = figures.today!.left;
  assert.equal(affordCheck(txs, [], 0, now, left)?.kind, "today");
  const most = figures.most;
  if (most > left) {
    assert.deepEqual(affordCheck(txs, [], 0, now, Math.min(most, left + 1)), { kind: "spread", before: null, after: null });
  }
  assert.deepEqual(affordCheck(txs, [], 0, now, most + 1), { kind: "no", most });
});
