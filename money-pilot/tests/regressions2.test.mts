// Regression tests for bugs MR-10 .. MR-18 (docs/money-rules/bugs.md), each
// asserting what docs/money-rules/README.md (v3) says must be true. Each one
// is marked todo until its bug is fixed; run them for real with
//   REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressions2.test.mts
// Expected values are worked out by hand in integer minor units (cents) in
// the comments. The app stores major units (dollars), so results are turned
// into cents with `c()` before they are compared.
//
// Dates: New York time, every date passed in explicitly. Today is
// Dec 2026 unless a test says otherwise; November and December 2026 have
// no clock change after Nov 1.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { monthFigures, summarizeMonth } from "../src/services/monthSummary.ts";
import { planCorrection } from "../src/services/correction.ts";
import { carryInto, savingsJar } from "../src/services/savings.ts";
import { cardEntry, cardOwed } from "../src/services/creditCard.ts";
import { entriesToExport } from "../src/services/exportData.ts";
import { affordCheck } from "../src/services/afford.ts";

afterEach(() => setIncomeConfirmedFrom(null));

const NOV = 10;
const DEC = 11;
/** Month numbers as carryInto counts them (year * 12 + month). */
const NOV_2026 = 2026 * 12 + NOV;
const DEC_2026 = 2026 * 12 + DEC;
const JAN_2027 = 2027 * 12 + 0;

const noon = (day: number, month = DEC, year = 2026) => new Date(year, month, day, 12).getTime();
const clock = (day: number, hour = 10, month = DEC, year = 2026) =>
  new Date(year, month, day, hour);
/** Dollars (as the app stores them) to whole cents. */
const c = (dollars: number) => Math.round(dollars * 100);

let n = 1;
/** A saved entry, made an hour before the moment it is dated unless told. */
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `e${n++}`,
  type,
  amount,
  date,
  createdAt: date - 3600000,
  updatedAt: date - 3600000,
  description: type === "income" ? "Pay" : "Shopping",
  category: "Other",
  userId: "u",
  ...extra,
});
/** A repeating item (monthly, on the start date's day). */
const repeating = (type: string, amount: number, start: number, extra: any = {}) => ({
  id: `r${n++}`,
  type,
  amount,
  name: type === "income" ? "Salary" : "Rent",
  category: type === "income" ? "Salary" : "Rent",
  frequency: "monthly",
  startDate: start,
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
  ...extra,
});
/** A tick of a repeating item, saved the way useBillPayment saves it. */
const tick = (template: any, due: number, made: number, extra: any = {}) =>
  entry(template.type, template.amount, due, {
    description: template.name,
    category: template.category,
    scheduledFor: due,
    recurringTransactionId: template.id,
    isManual: true,
    paidByCheck: true,
    createdAt: made,
    updatedAt: made,
    ...extra,
  });

// ---------------------------------------------------------------- MR-10

test(
  "MR-10: when the month is over AND cash runs out before payday, the deeper shortfall (short until payday) is shown",
  { todo: process.env.REGRESSION_STRICT ? undefined : "MR-10: not fixed yet" },
  () => {
    // New budget, set up Dec 1. Pay 3,000 on Dec 20 (expected). Bills this
    // month only: 500 on Dec 15 and 2,700 on Dec 25. On Dec 10 the person
    // types their real balance: 100.
    setIncomeConfirmedFrom(noon(1, NOV));
    const setUp = { createdAt: noon(1) };
    const onlyDecember = { ...setUp, endDate: noon(15) };
    const pay = repeating("income", 3000, noon(20), setUp);
    const billA = repeating("expense", 500, noon(15), onlyDecember);
    const billB = repeating("expense", 2700, noon(25), onlyDecember);
    const templates = [pay, billA, billB];
    const now = clock(10);
    const plan = planCorrection({ transactions: [], recurringTransactions: templates, goal: 0, now, balance: 100 });

    // In cents:
    //   B   = 10000 (the typed balance); Exp = 300000; Due = 50000 + 270000 = 320000
    //   L   = 10000 + 300000 - 320000                  = -10000  ("over by 100")
    //   P   = Dec 20; H = Jan 20 (no bills after December)
    //   cash(Dec 10..14) = 10000                        =  10000
    //   cash(Dec 15..19) = 10000 - 50000               = -40000
    //   cash(Dec 20..24) = -40000 + 300000             = 260000
    //   cash(Dec 25..Jan 19) = 260000 - 270000         = -10000
    //   A   = min = -40000 -> Short 40000 until Dec 20, deeper than over by 10000
    // Check M: 10000 + 300000 = -10000 + 320000 + 0 + 0 + 0 (310000 both sides).
    // Check H: 10000 = A + DueBeforeP + Ahead = -40000 + 50000 + 0.
    assert.equal(c(plan.result), -40000, "Update balance shows 400 short, not 'over by 100'");
    assert.equal(plan.until, noon(20), "the shortfall runs until payday, Dec 20");

    const figures = monthFigures([{ ...plan.entry, id: "balance" }], templates, 0, now);
    assert.equal(c(figures.left), -10000, "the month plan L is still over by 100");
    assert.ok(figures.today, "Today must still show the shortfall before payday, not nothing");
    assert.equal(c(figures.today!.waiting!.short), 40000, "Today: short 400 until Dec 20");
    assert.equal(new Date(figures.today!.waiting!.until).getDate(), 20);
    assert.ok(figures.today!.left <= 0, "no positive amount while short");
  }
);

// ---------------------------------------------------------------- MR-11

/**
 * A budget begun Nov 1 with a monthly saving of 1,000. November: pay 3,000
 * (ticked Nov 20), rent 1,000 (ticked Nov 25), groceries 1,000. December:
 * the same pay due Dec 20 and rent Dec 25, nothing received yet.
 */
const savedNovember = () => {
  setIncomeConfirmedFrom(noon(1, NOV));
  const pay = repeating("income", 3000, noon(20, NOV), { createdAt: noon(1, NOV) });
  const rent = repeating("expense", 1000, noon(25, NOV), { createdAt: noon(1, NOV) });
  const november = [
    entry("expense", 1000, noon(10, NOV), { paymentType: "debit" }),
    tick(pay, noon(20, NOV), noon(20, NOV)),
    tick(rent, noon(25, NOV), noon(25, NOV)),
  ];
  return { templates: [pay, rent], november };
};

test(
  "MR-11: protected savings are never counted as cash before payday (no silent loan from savings)",
  { todo: process.env.REGRESSION_STRICT ? undefined : "MR-11: not fixed yet" },
  () => {
    const { templates, november } = savedNovember();
    const txs = [...november, entry("expense", 10, noon(2), { paymentType: "debit" })];
    const now = clock(5);
    const goal = 1000;

    // November, in cents: result = 300000 - (100000 + 100000) = 100000.
    //   SaveM(Nov) = min(100000, 300000) = 100000
    //   kept(Nov)  = min(100000, max(100000, 0)) = 100000 -> S = 100000, R = 0
    // (Legacy rule, README §10, gives the same: a positive result is S.)
    const carried = carryInto(txs, templates, NOV_2026, DEC_2026, now);
    assert.equal(c(carried), 100000);

    // December 5, in cents:
    //   B = 100000 - 1000 = 99000; nothing received, so SaveHeld = 0
    //   P = Dec 20, H = Jan 20. Dec 20 pay's saving share = 100000
    //   (its period's bills: rent 100000, so 300000 - 100000 >= 100000).
    //   cash(Dec 5..19)  = 99000 - 0 - 0 - max(S, 0) 100000      =  -1000
    //   cash(Dec 20..24) = -1000 + (300000 - 100000)             = 199000
    //   cash(Dec 25..Jan 19) = 199000 - 100000                   =  99000
    //   A = -1000 -> Short 1000 until Dec 20
    //   L = 0 + 300000 - 1000 - 100000 - 100000 + R 0            =  99000
    const figures = monthFigures(txs, templates, goal, now, carried);
    assert.equal(c(figures.left), 99000);
    assert.ok(figures.today, "Today shows the short state");
    assert.equal(c(figures.today!.waiting!.short), 1000, "short 10 until Dec 20: savings are not cash");
    assert.ok(figures.today!.left <= 0, "no money offered out of the savings jar");
    // Can I afford it: most = max(0, min(L 99000, A -1000)) = 0.
    const answer = affordCheck(txs, templates, goal, now, 1, carried);
    assert.ok(answer === null || (answer.kind === "no" && answer.most === 0), "nothing fits");
    // The Savings screen still shows the whole 1,000 (S 100000 + SaveHeld 0):
    // what it shows and what Today offers can no longer both use that money.
    assert.equal(c(savingsJar(txs, templates, NOV_2026, 0, now).total), 100000);
  }
);

// ---------------------------------------------------------------- MR-12

test(
  "MR-12: taking money out of savings moves it from S to spendable once, never counting it twice",
  { todo: process.env.REGRESSION_STRICT ? undefined : "MR-12: not fixed yet" },
  () => {
    // November as in MR-11: S = 1,000 kept, bank 1,000. On Dec 5 at 9:00
    // 500 is taken out of savings. Nothing else in December yet.
    const { templates, november } = savedNovember();
    const takeOut = entry("income", 500, noon(5), {
      fromSavings: true,
      description: "From savings",
      createdAt: clock(5, 9).getTime(),
    });
    const txs = [...november, takeOut];
    const now = clock(5);
    const goal = 1000;
    const carried = carryInto(txs, templates, NOV_2026, DEC_2026, now);

    // In cents:
    //   B = 100000 (a take-out does not change the bank)
    //   S = 100000 - 50000 = 50000; SaveHeld = 0 (no pay received)
    //   cash(Dec 5..19) = 100000 - 0 - 0 - 50000            =  50000
    //   cash(Dec 20..24) = 50000 + (300000 - 100000)        = 250000
    //   cash(Dec 25..Jan 19) = 250000 - 100000              = 150000
    //   A = 50000
    //   L = 300000 + 50000 - 100000 - 100000                = 150000
    //   most = max(0, min(150000, 50000))                   =  50000
    // Check H: B 100000 = A 50000 + 0 + 0 + 0 + 0 + S 50000.
    const figures = monthFigures(txs, templates, goal, now, carried);
    assert.equal(c(figures.left), 150000);
    assert.equal(c(figures.today!.waiting!.inHand), 50000, "until payday: 500, not 1,500");
    const answer = affordCheck(txs, templates, goal, now, 100000, carried);
    assert.ok(answer && answer.kind === "no");
    assert.ok(c(answer.most) <= 50000, `Afford's most is at most 500, got ${answer.most}`);
  }
);

// ---------------------------------------------------------------- MR-13

test(
  "MR-13: a balance given in December still anchors the history after month end (an absorbed older entry is not subtracted twice)",
  { todo: process.env.REGRESSION_STRICT ? undefined : "MR-13: not fixed yet" },
  () => {
    // Budget begun in November, no monthly saving (all leftover is R).
    // November: income 3,000, groceries 1,000, and a 300 purchase forgotten.
    // December: income 3,000, groceries 1,000.
    const nov = [
      entry("income", 3000, noon(1, NOV)),
      entry("expense", 1000, noon(2, NOV), { paymentType: "debit" }),
    ];
    const dec = [entry("income", 3000, noon(1)), entry("expense", 1000, noon(2), { paymentType: "debit" })];
    // Dec 5: the real bank is 300000 - 100000 - 30000 + 300000 - 100000
    // = 370000 cents. The app expects 200000 carried + 200000 = 400000, so
    // the balance books a 30000 correction ("Spending not tracked").
    const dec5 = clock(5);
    const carriedDec5 = carryInto([...nov, ...dec], [], NOV_2026, DEC_2026, dec5);
    assert.equal(c(carriedDec5), 200000);
    const balance = planCorrection({
      transactions: [...nov, ...dec],
      recurringTransactions: [],
      goal: 0,
      now: dec5,
      balance: 3700,
      carried: carriedDec5,
    }).entry;
    assert.equal(c(balance.amount), 30000);
    // Dec 10: the forgotten November purchase is entered, and the person
    // answers "yes, it was already in the balance I gave on Dec 5" (D7).
    const forgotten = entry("expense", 300, noon(20, NOV), {
      paymentType: "debit",
      createdAt: clock(10).getTime(),
      inBalance: true,
    });
    const txs = [...nov, ...dec, { ...balance, id: "balance-dec" }, forgotten];

    // December still agrees with the bank: 370000 cents.
    const dec12 = clock(12);
    const carriedDec = carryInto(txs, [], NOV_2026, DEC_2026, dec12);
    const december = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now: dec12, carried: carriedDec });
    assert.equal(c(december.appBalance), 370000);

    // January 2: nothing happened since Dec 12, so the bank is still
    // 370000 cents and so must be what January carries in. Counting the
    // 30000 both in November's result and in December's correction gives
    // 170000 + 170000 = 340000 instead.
    const carriedJan = carryInto(txs, [], NOV_2026, JAN_2027, new Date(2027, 0, 2, 10));
    assert.equal(c(carriedJan), 370000, "January carries the real 3,700, not 3,400");
  }
);

// ---------------------------------------------------------------- MR-14

test(
  "MR-14: a month with only direct-deposit pay and autopay bills counts once a later balance reconciles it",
  { todo: process.env.REGRESSION_STRICT ? undefined : "MR-14: not fixed yet" },
  () => {
    // Budget begun Nov 1: pay 3,000 by direct deposit on the 15th, rent
    // 1,000 on autopay on the 1st. Nothing was typed or ticked in November.
    setIncomeConfirmedFrom(noon(1, NOV));
    const setUp = { createdAt: noon(1, NOV), autoPay: true };
    const pay = repeating("income", 3000, noon(15, NOV), setUp);
    const rent = repeating("expense", 1000, noon(1, NOV), setUp);
    const templates = [pay, rent];
    const dec5 = clock(5);

    // No balance yet: an automatic-only month waits (D14), so 0 carried.
    assert.equal(c(carryInto([], templates, NOV_2026, DEC_2026, dec5)), 0);

    // Dec 5: Update balance with the real bank, in cents:
    // 300000 - 100000 (Nov) - 100000 (Dec 1 rent) = 100000. Saved the way
    // the app saves it today.
    const balance = planCorrection({
      transactions: [],
      recurringTransactions: templates,
      goal: 0,
      now: dec5,
      balance: 1000,
      carried: 0,
    });
    const saved = balance.entry ?? balance.pin;
    const txs = [{ ...saved, id: "balance-dec" }];

    // The balance reconciled November, so November counts (D14):
    // result(Nov) = 300000 - 100000 = 200000; goal 0 so kept 0 and R = 200000.
    assert.equal(
      c(carryInto(txs, templates, NOV_2026, DEC_2026, clock(6))),
      200000,
      "November's 2,000 is carried, not turned into new spending money"
    );
  }
);

// ---------------------------------------------------------------- MR-15

test(
  "MR-15: a card purchase entered late for the day of a card payment is applied that day, not after the payment",
  { todo: process.env.REGRESSION_STRICT ? undefined : "MR-15: not fixed yet" },
  () => {
    // Dec 10: buy 300 on the card and pay the card 300 (entered 15:00).
    // The purchase is entered the next morning, dated Dec 10.
    const payment = cardEntry("paid", 300, clock(10, 15), "u");
    const purchase = entry("expense", 300, noon(10), {
      paymentType: "credit",
      createdAt: clock(11, 9).getTime(),
    });
    // In cents: owed = 30000 bought - 30000 paid = 0; nothing beyond it.
    const owed = cardOwed([payment, purchase], [], clock(12));
    assert.equal(c(owed.owed), 0, "nothing is owed on the card");
    assert.equal(c(owed.beyond), 0, "the payment was not more than was owed");
  }
);

// ---------------------------------------------------------------- MR-16

test(
  "MR-16: Export and Year do not invent income for months before the budget existed",
  { todo: process.env.REGRESSION_STRICT ? undefined : "MR-16: not fixed yet" },
  async () => {
    // Budget set up Dec 2 (its incomeFrom). A pay of 3,000 is added that day
    // with a start date of Nov 20; rent 1,200 from Dec 1. Groceries 50 on
    // Dec 3. Nothing was ever entered for November.
    const created = clock(2, 9).getTime();
    setIncomeConfirmedFrom(created);
    const pay = repeating("income", 3000, noon(20, NOV), { createdAt: created });
    const rent = repeating("expense", 1200, noon(1), { createdAt: created });
    const templates = [pay, rent];
    const txs = [entry("expense", 50, noon(3), { paymentType: "debit" })];
    const now = noon(16);

    // November was never tracked: no rows, so 0 income there.
    const rows = entriesToExport(txs, templates, now);
    const november = rows.filter((row) => new Date(row.date).getMonth() === NOV);
    assert.deepEqual(
      november.map((row) => `${row.type} ${row.amount}`),
      [],
      "the export lists nothing for November"
    );

    // Year (expects src/services/savings.ts export
    // monthIsTracked(transactions, recurringTransactions, year, monthIndex),
    // the one test Year, Export, search and carryInto share).
    const savings: any = await import("../src/services/savings.ts");
    assert.equal(typeof savings.monthIsTracked, "function", "expects savings.ts export monthIsTracked");
    assert.equal(savings.monthIsTracked(txs, templates, 2026, NOV), false, "November is not tracked");
    assert.equal(savings.monthIsTracked(txs, templates, 2026, DEC), true, "December is tracked");
  }
);

// ---------------------------------------------------------------- MR-17

test(
  "MR-17: a past month's result (Year, past-month view) leaves out pay that never came, as savings does",
  { todo: process.env.REGRESSION_STRICT ? undefined : "MR-17: not fixed yet" },
  async () => {
    // November: pay A 2,000 (Nov 5, ticked), pay B 2,000 (Nov 20, never
    // confirmed), rent 1,000 (Nov 1, ticked), spending 360.
    setIncomeConfirmedFrom(noon(1, 9));
    const payA = repeating("income", 2000, noon(5, NOV));
    const payB = repeating("income", 2000, noon(20, NOV));
    const rent = repeating("expense", 1000, noon(1, NOV));
    const templates = [payA, payB, rent];
    const txs = [
      tick(rent, noon(1, NOV), noon(1, NOV)),
      tick(payA, noon(5, NOV), noon(5, NOV)),
      entry("expense", 360, noon(10, NOV), { paymentType: "debit" }),
    ];
    const now = clock(16);

    // In cents: result(Nov) = 200000 received - (100000 + 36000) = 64000.
    // Pay B never came, so it is not income (README §3 result(m), D12).
    // Savings already agree:
    assert.equal(c(carryInto(txs, templates, NOV_2026, DEC_2026, now)), 64000);
    // Year and the past-month view today add totalIncome - totalExpenses:
    // 400000 - 136000 = 264000. They must use the same result, from one
    // function (expects src/services/savings.ts export
    // pastMonthResult(transactions, recurringTransactions, year, monthIndex)).
    const savings: any = await import("../src/services/savings.ts");
    assert.equal(typeof savings.pastMonthResult, "function", "expects savings.ts export pastMonthResult");
    assert.equal(c(savings.pastMonthResult(txs, templates, 2026, NOV)), 64000, "November left 640, not 2,640");
    // The month itself still lists pay B (as missed), unchanged:
    assert.equal(c(summarizeMonth(txs, templates, 2026, NOV).totalIncome), 400000);
  }
);

// ---------------------------------------------------------------- MR-18

test(
  "MR-18: shared budget: two partners ticking the same paycheck and bill count each once",
  { todo: process.env.REGRESSION_STRICT ? undefined : "MR-18: not fixed yet" },
  () => {
    // In use since October. Pay 3,000 and rent 1,500, both monthly on the
    // 1st. On Dec 1 partner A ticks both at 12:00; partner B, offline, ticks
    // both at 12:05. Both sets of ticks sync.
    setIncomeConfirmedFrom(noon(1, 9));
    const pay = repeating("income", 3000, noon(1, 9));
    const rent = repeating("expense", 1500, noon(1, 9));
    const templates = [pay, rent];
    const a = noon(1);
    const b = noon(1) + 5 * 60000;
    const txs = [
      tick(pay, noon(1), a, { userId: "a" }),
      tick(rent, noon(1), a, { userId: "a" }),
      tick(pay, noon(1), b, { userId: "b" }),
      tick(rent, noon(1), b, { userId: "b" }),
    ];
    const now = clock(16, 20);

    // In cents: one paycheck and one rent.
    //   Received = 300000; spent = 150000; L = 300000 - 150000 = 150000
    //   Today (count from Dec 1, nothing spent): s = 150000 / 31;
    //   today = 150000 - 15 * s = 150000 * 16 / 31 = 77419.35 -> 77419
    //   (A = 150000, H = Feb 1: cash(Jan 31) - 46 s = 300000 - 222580.6 =
    //   77419.35, the same, so no deadline binds lower.)
    const month = summarizeMonth(txs, templates, 2026, DEC);
    assert.equal(c(month.earned), 300000, "the paycheck counts once");
    assert.equal(c(month.totalExpenses), 150000, "the rent counts once");
    const figures = monthFigures(txs, templates, 0, now);
    assert.equal(c(figures.left), 150000);
    assert.equal(c(figures.today!.left), 77419);
  }
);
