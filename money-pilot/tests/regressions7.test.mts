// Regression tests for MR-55 .. MR-63 (docs/money-rules/bugs.md), checked
// against the money rules in docs/money-rules/README.md (v3). Each test
// states the correct behaviour with figures worked out by hand (in integer
// minor units in the comments). Until a bug is fixed its test is marked
// "todo"; run with REGRESSION_STRICT=1 to see them fail:
//   REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressions7.test.mts
// Some fixes need a new pure function (the logic lives in a screen today).
// Those are imported inside the test, so this file loads before they exist;
// each such test names the export it expects.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { monthFigures, billsStillDue, summarizeMonth } from "../src/services/monthSummary.ts";
import { planCorrection } from "../src/services/correction.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { dayReader } from "../src/services/monthDays.ts";
import { buildWorkbook } from "../src/services/xlsx.ts";
import { setActiveCurrency } from "../src/utils/money.ts";

// Every date below is a local calendar day in New York.
process.env.TZ = "America/New_York";

const todo = (id: string) => (process.env.REGRESSION_STRICT ? undefined : `${id}: not fixed yet`);

afterEach(() => {
  setIncomeConfirmedFrom(null);
  setActiveCurrency("USD", "en-US");
});

const DEC = 11;
const noon = (day: number, month = DEC, year = 2026) => new Date(year, month, day, 12).getTime();
const at = (day: number, hour: number, minute = 0, month = DEC, year = 2026) =>
  new Date(year, month, day, hour, minute);
const dayOf = (timestamp: number) => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
};

let n = 1;
const spend = (amount: number, day: number, extra: any = {}) => ({
  id: `s${n++}`,
  type: "expense",
  amount,
  description: "Groceries",
  category: "Food",
  date: noon(day),
  createdAt: noon(day),
  userId: "u",
  ...extra,
});
const oneOffIncome = (amount: number, day: number, madeOn: number, extra: any = {}) => ({
  id: `i${n++}`,
  type: "income",
  amount,
  description: "Gift",
  category: "Other Income",
  date: noon(day),
  createdAt: madeOn,
  userId: "u",
  ...extra,
});
const monthly = (type: string, name: string, amount: number, day: number, extra: any = {}) => ({
  id: `r${n++}`,
  type,
  name,
  amount,
  category: type === "income" ? "Salary" : "Bills",
  frequency: "monthly",
  startDate: noon(day, 10), // first one in November
  createdAt: noon(1, 9), // set up in October
  isActive: true,
  userId: "u",
  ...extra,
});
/** Pay every other Friday: Dec 4 and Dec 18, then Jan 1. */
const biweeklyPay = (amount: number) => ({
  id: `r${n++}`,
  type: "income",
  name: "Salary",
  amount,
  category: "Salary",
  frequency: "biweekly",
  everyDays: 14,
  startDate: noon(6, 10), // Fri Nov 6
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
});
/** What ticking a paycheck saves. */
const ticked = (template: any, day: number, key?: string) => ({
  id: `t${n++}`,
  type: "income",
  amount: template.amount,
  description: template.name,
  category: template.category,
  date: noon(day),
  createdAt: noon(day),
  userId: "u",
  recurringTransactionId: template.id,
  ...(key ? { occurrenceKey: key } : {}),
  paidByCheck: true,
  isManual: true,
});
/** The entry Update balance saves for a typed balance. */
const typedBalance = (balance: number, when: Date, recurring: any[], transactions: any[] = []) => {
  const plan = planCorrection({ transactions, recurringTransactions: recurring, goal: 0, now: when, balance, uid: "u" });
  assert.ok(plan.entry, "the typed balance is saved as a correction");
  return { ...plan.entry, id: `c${n++}` };
};
/** A new export the fix must add: imported here so this file loads before it exists. */
const newExport = async (path: string, name: string) => {
  const mod: any = await import(path).catch(() => ({}));
  assert.equal(typeof mod[name], "function", `expects ${path.replace("../", "")} export ${name}`);
  return mod[name];
};

// ---------------------------------------------------------------- MR-55

test("MR-55: export money cells use the currency's own decimals (3 for KWD, none for JPY)", { todo: todo("MR-55") }, () => {
  // README §2.1: amounts are in the currency's smallest unit. KWD 1.005
  // (1,005 fils) must read 1.005, not 1.01; JPY 1,500 must read 1,500, not 1,500.00.
  const formatOf = (code: string, symbol: string) => {
    setActiveCurrency(code, "en-US");
    const bytes = buildWorkbook({
      currencySymbol: symbol,
      sheets: [{ name: "Entries", widths: [12], rows: [[{ value: 1.005, style: "money" }]] }],
    });
    // The parts are stored without compression, so the styles are readable as text.
    const text = new TextDecoder().decode(bytes);
    const code164 = text.match(/numFmtId="164" formatCode="([^"]*)"/)?.[1] ?? "";
    return code164.match(/#,##0(\.0+)?/g) ?? [];
  };
  const kwd = formatOf("KWD", "KD");
  assert.ok(kwd.length > 0);
  assert.deepEqual([...new Set(kwd)], ["#,##0.000"], "KWD cells show 3 decimals");
  const jpy = formatOf("JPY", "¥");
  assert.deepEqual([...new Set(jpy)], ["#,##0"], "JPY cells show no decimals");
});

test("MR-55: AI Quick add keeps a 3-decimal amount (1.005 KD stays 1.005)", { todo: todo("MR-55") }, async () => {
  // The server rounds what the model read to the budget currency's unit:
  // 1.005 KWD = 1,005 fils, already whole, so it stays 1.005 (today it is
  // Math.round(100.4999…)/100 = 1.00, 5 fils lost).
  const require = createRequire(import.meta.url);
  const Module: any = require("node:module");
  class FakeOpenAI {
    chat = {
      completions: {
        create: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  items: [
                    { type: "expense", amount: 1.005, description: "Tea", category: "Food", date: "2026-12-16", repeats: "none", estimated: false, calories: null },
                  ],
                }),
              },
            },
          ],
          usage: { prompt_tokens: 1, completion_tokens: 1 },
        }),
      },
    };
    static APIError = class extends Error {};
    static RateLimitError = class extends Error {};
  }
  const counts = new Map<string, number>();
  const stubs: Record<string, any> = {
    openai: FakeOpenAI,
    "firebase-functions/params": { defineSecret: () => ({ value: () => "key" }), defineString: () => ({ value: () => "proj" }) },
    "firebase-functions/logger": { info: () => {}, warn: () => {}, error: () => {} },
    "firebase-admin/app": { initializeApp: () => {} },
    "firebase-admin/database": {
      getDatabase: () => ({
        ref: (path: string) => ({
          get: async () => ({ val: () => null, exists: () => false }),
          transaction: async (update: (v: number) => number | undefined) => {
            const next = update(counts.get(path) || 0);
            if (next === undefined) return { committed: false, snapshot: { val: () => counts.get(path) || 0 } };
            counts.set(path, next);
            return { committed: true, snapshot: { val: () => next } };
          },
        }),
      }),
    },
  };
  const load = Module._load;
  const fetchBefore = globalThis.fetch;
  Module._load = function (name: string, ...rest: any[]) {
    return name in stubs ? stubs[name] : load.call(this, name, ...rest);
  };
  // Not a subscriber: the free allowance is used.
  globalThis.fetch = (async () => ({ ok: false, status: 404 })) as any;
  try {
    const { parseEntry } = require("../functions/index.js");
    const result = await parseEntry.run({
      data: { text: "tea 1.005", today: "2026-12-16", currency: "KWD", expenseCategories: ["Food"], incomeCategories: ["Salary"] },
      auth: { uid: "u1", token: { firebase: { sign_in_provider: "password" } } },
    });
    assert.equal(result.items[0].amount, 1.005);
  } finally {
    Module._load = load;
    globalThis.fetch = fetchBefore;
  }
});

// ---------------------------------------------------------------- MR-56

test("MR-56: a gift dated later is not payday and does not change today's amount", { todo: todo("MR-56") }, () => {
  // Dec 10. Pay 1,500 every other Friday: Dec 4 ticked, Dec 18 to come.
  // Phone 600 due Dec 15. No saving. Nothing spent since Dec 1.
  // A 200 gift is entered on Dec 10 for Dec 12.
  // README §4.2: only repeating pay sets P, so P = Dec 18 with or without the gift.
  // H = Jan 1. Cash in cents: cash(t) = 150,000 for t < Dec 15; 90,000 for
  // Dec 15–17; 240,000 from Dec 18 (the gift is never in cash(t) until it arrives).
  // Run from Dec 4: s = min(cash(t) ÷ days) = 90,000 ÷ 14 (Dec 4–17) = 6,428.57.
  // Today (Dec 10) = min over t of cash(t) − s × (t − today):
  //   t = Dec 17: 90,000 − 6,428.57 × 7 = 45,000 (the lowest);
  //   month term: L 240,000 − 7,741.94 × 21 = 77,419 (higher).
  // So today = 45,000 = 450.00, with or without the gift.
  setIncomeConfirmedFrom(noon(20, 10));
  const pay = biweeklyPay(1500);
  const recurring = [pay, monthly("expense", "Phone", 600, 15)];
  const base = [ticked(pay, 4, "2026-12-04")];
  const now = at(10, 15);
  const without = monthFigures(base, recurring, 0, now, 0).today;
  const withGift = monthFigures([...base, oneOffIncome(200, 12, now.getTime())], recurring, 0, now, 0).today;
  assert.equal(without?.perDay, 450);
  assert.equal(dayOf(without!.waiting!.until), "2026-12-18");
  assert.equal(dayOf(withGift!.waiting!.until), "2026-12-18", "the gift's day is not payday");
  assert.equal(withGift?.perDay, 450, "the run is not cut short at the gift");
});

// ---------------------------------------------------------------- MR-57

test("MR-57: a later paycheck that can't cover its own bills holds no saving share now (E3)", { todo: todo("MR-57") }, () => {
  // examples.md E3, Dec 16. Balance typed 260 on Dec 1. Pay 1,500 every other
  // Friday (Dec 4 ticked, Dec 18 to come). Rent 1,700 Dec 20, phone 60 autopay
  // Dec 10, car insurance 60 Dec 17. Saving 200. Spent 40 a day Dec 1–15 (600).
  // In cents: B = 26,000 + 150,000 − 6,000 − 60,000 = 110,000.
  // SaveM = 20,000. Dec 4 share = 20,000 × 150,000 ÷ 300,000 = 10,000; its
  // period (Dec 4–17) has 12,000 of bills, leaving 138,000, so it stands.
  // SaveNow = min(10,000, 20,000 + min(L, 0), 110,000 − 6,000 − 20,000) = 10,000.
  // DueBeforeP = 6,000 (insurance). Ahead: Dec 18–31 = 150,000 − 170,000 = −20,000
  // → 20,000, with no saving share (README §4.2: bills come before saving).
  // A = 110,000 − 6,000 − 20,000 − 10,000 = 74,000 = 740.00.
  // L = 26,000 + 300,000 − 182,000 − 60,000 − 20,000 = 64,000 = 640.00.
  // Check H: 74,000 + 6,000 + 20,000 + 10,000 = 110,000 = B.
  setIncomeConfirmedFrom(noon(20, 10));
  const pay = biweeklyPay(1500);
  const recurring = [
    pay,
    monthly("expense", "Rent", 1700, 20),
    monthly("expense", "Phone", 60, 10, { autoPay: true }),
    monthly("expense", "Car insurance", 60, 17),
  ];
  const balance = typedBalance(260, at(1, 9), recurring);
  const spending = Array.from({ length: 15 }, (_, i) => spend(40, i + 1));
  const txs = [balance, ticked(pay, 4, "2026-12-04"), ...spending];
  const { left, today } = monthFigures(txs, recurring, 200, at(16, 15), 0);
  assert.equal(left, 640);
  assert.equal(today?.waiting?.saving, 100, "saving held now is the Dec 4 share only");
  assert.equal(today?.waiting?.inHand, 740, "safe until payday (A)");
});

// ---------------------------------------------------------------- MR-58

test("MR-58: a short day says when the money runs out (Dec 10, Rent) or that it is already overdrawn", { todo: todo("MR-58") }, () => {
  // Expects a new field on Today's figures: today.waiting.runsOut =
  // { date, overdrawn, name } (README §4.2: the first t with cash(t) < 0, or
  // "already overdrawn" when B < 0). How Today shows it.
  //
  // E41, Dec 5. Budget set up Dec 1, balance typed 600. Rent 1,500 on the 10th,
  // pay 2,400 on the 15th (waits for a tick). Cash in cents, in date order:
  // Dec 5–9: 60,000; Dec 10: 60,000 − 150,000 = −90,000 < 0 → runs out Dec 10 (Rent).
  // A = −90,000: short 900 until Dec 15.
  setIncomeConfirmedFrom(at(1, 9).getTime());
  const setUp = { createdAt: at(1, 9).getTime() };
  const rent = monthly("expense", "Rent", 1500, 10, { ...setUp, startDate: noon(10) });
  const pay = monthly("income", "Salary", 2400, 15, { ...setUp, startDate: noon(15) });
  const txs = [typedBalance(600, at(1, 9, 5), [rent, pay])];
  const { today } = monthFigures(txs, [rent, pay], 0, at(5, 15), 0);
  assert.equal(today?.waiting?.short, 900);
  const runsOut: any = (today?.waiting as any)?.runsOut;
  assert.ok(runsOut, "a run-out day is given");
  assert.equal(dayOf(runsOut.date), "2026-12-10");
  assert.equal(runsOut.overdrawn, false);
  assert.equal(runsOut.name, "Rent");

  // E40, Dec 14. Balance typed −120 (B < 0), phone 80 on the 18th, pay 2,000
  // on the 20th. B = −12,000 < 0 today → "already overdrawn"; A = −12,000 − 8,000 = −20,000.
  setIncomeConfirmedFrom(at(14, 9).getTime());
  const setUp14 = { createdAt: at(14, 9).getTime() };
  const phone = monthly("expense", "Phone", 80, 18, { ...setUp14, startDate: noon(18) });
  const pay20 = monthly("income", "Salary", 2000, 20, { ...setUp14, startDate: noon(20) });
  const over = monthFigures([typedBalance(-120, at(14, 9, 5), [phone, pay20])], [phone, pay20], 0, at(14, 15), 0).today;
  assert.equal(over?.waiting?.short, 200);
  const overdrawn: any = (over?.waiting as any)?.runsOut;
  assert.ok(overdrawn, "a run-out state is given");
  assert.equal(overdrawn.overdrawn, true, "already overdrawn");
});

// ---------------------------------------------------------------- MR-59

test("MR-59: an entry stays on the local day it was made for when the phone's time zone changes", { todo: todo("MR-59") }, () => {
  // Expects entries to carry their local calendar date, `localDate`
  // ("YYYY-MM-DD"), and days and months to be read from it (README §2.2).
  // A 40 dinner saved at noon Dec 31 in New York = 17:00 UTC = 06:00 Jan 1 in
  // Auckland. It belongs to Dec 31 on every phone: December spent 4,000 cents,
  // January 0.
  const dinner = {
    id: "dinner",
    type: "expense",
    amount: 40,
    description: "Dinner",
    category: "Food",
    date: Date.UTC(2026, 11, 31, 17),
    createdAt: Date.UTC(2026, 11, 31, 17),
    localDate: "2026-12-31",
    userId: "u",
  };
  const zone = process.env.TZ;
  try {
    process.env.TZ = "Pacific/Auckland";
    assert.equal(summarizeMonth([dinner], [], 2026, 11).spent, 40, "December on a phone in Auckland");
    assert.equal(summarizeMonth([dinner], [], 2027, 0).spent, 0, "not January");
  } finally {
    process.env.TZ = zone;
  }
  assert.equal(summarizeMonth([dinner], [], 2026, 11).spent, 40, "December in New York");
});

// ---------------------------------------------------------------- MR-60

test("MR-60: on a short day the calendar cell shows Today's \"short X until P\", not allowance − spent", { todo: todo("MR-60") }, () => {
  // Expects DayFigures (services/monthDays) to carry the day's short state:
  // `short` (amount, 0 when not short) and `until` (P), the same as Today's
  // waiting.short / waiting.until. The Quick add toast should read the same
  // figures for today after the entry is saved.
  //
  // E41 on Dec 5 with 20 spent today. In cents: B = 60,000 − 2,000 = 58,000;
  // DueBeforeP = 150,000 (rent Dec 10); A = 58,000 − 150,000 = −92,000.
  // Short 920 until Dec 15. Today's cell today would read 0 − 20 = "over by 20".
  setIncomeConfirmedFrom(at(1, 9).getTime());
  const setUp = { createdAt: at(1, 9).getTime() };
  const rent = monthly("expense", "Rent", 1500, 10, { ...setUp, startDate: noon(10) });
  const pay = monthly("income", "Salary", 2400, 15, { ...setUp, startDate: noon(15) });
  const recurring = [rent, pay];
  const txs = [typedBalance(600, at(1, 9, 5), recurring), spend(20, 5)];
  const now = at(5, 15);
  const { today } = monthFigures(txs, recurring, 0, now, 0);
  assert.equal(today?.waiting?.short, 920, "Today says short 920");
  assert.equal(dayOf(today!.waiting!.until), "2026-12-15");
  const cell: any = dayReader({ transactions: txs, recurringTransactions: recurring, plan: null, carryStart: null, now }).read(now);
  assert.equal(cell.short, 920, "the calendar cell is short 920, as Today");
  assert.ok(cell.until, "with the payday it is short until");
  assert.equal(dayOf(cell.until), "2026-12-15");
});

// ---------------------------------------------------------------- MR-61

test("MR-61: Plan's \"Still to pay\" includes spending entered ahead for a later day (= Due)", { todo: todo("MR-61") }, async () => {
  // Expects src/services/monthSummary.ts export planStillToPay(expenses, now,
  // cardOwed) = billsStillDue(expenses, now) + max(cardOwed, 0) (README §3 Due;
  // the card part is MR-43). Plan's band shows it.
  // Dec 16: rent 1,500 due Dec 28 (unpaid), a 300 car repair entered today for
  // Dec 20, no card. Due = 150,000 + 30,000 = 180,000 = 1,800.00.
  // Plan today sums repeating bills only: 1,500.
  const now = at(16, 15);
  const recurring = [monthly("expense", "Rent", 1500, 28)];
  const repair = spend(300, 20, { description: "Car repair", createdAt: now.getTime() });
  const { expenses } = summarizeMonth([repair], recurring, 2026, DEC);
  assert.equal(billsStillDue(expenses, now), 1800, "How Today's Bills still to pay");
  const planStillToPay = await newExport("../src/services/monthSummary.ts", "planStillToPay");
  assert.equal(planStillToPay(expenses, now, 0), 1800);
});

// ---------------------------------------------------------------- MR-62

test("MR-62: Year shows each ended month's result (savings moves are transfers) and this month's L with Behind", { todo: todo("MR-62") }, async () => {
  // Expects src/services/yearFigures.ts export yearFigures(source: DaysSource,
  // year) → 12 months of { monthIndex, moneyIn, moneyOut, left } (D12).
  // Savings counted from November (carryStart). Saving 300 a month from December.
  //   October: pay 2,000, spent 1,500, moved 100 into savings.
  //     In 200,000, Out 150,000, Left = result = 200,000 − 150,000 = 50,000
  //     (the move is a transfer, not part of the result). Today Left = 40,000.
  //   November: pay 3,000, spent 3,200 → result −20,000: Behind 200.
  //   December (now, Dec 16): pay 3,000 received, spent 1,000.
  //     L = 300,000 − 100,000 − 30,000 (SaveM) − 20,000 (Behind) = 150,000.
  //     Today's bar leaves Behind out: 170,000.
  const transactions = [
    oneOffIncome(2000, 1, noon(1, 9), { date: noon(1, 9), description: "Salary", category: "Salary" }),
    spend(1500, 10, { date: noon(10, 9), createdAt: noon(10, 9) }),
    spend(100, 20, { date: noon(20, 9), createdAt: noon(20, 9), toSavings: true, category: "Savings" }),
    oneOffIncome(3000, 1, noon(1, 10), { date: noon(1, 10), description: "Salary", category: "Salary" }),
    spend(3200, 10, { date: noon(10, 10), createdAt: noon(10, 10) }),
    oneOffIncome(3000, 1, noon(1), { description: "Salary", category: "Salary" }),
    spend(1000, 5),
  ];
  const source = {
    transactions,
    recurringTransactions: [],
    plan: { [String(2026 * 12 + DEC)]: { amount: 300, seq: 1 } },
    carryStart: 2026 * 12 + 10,
    now: at(16, 15),
  };
  const yearFigures = await newExport("../src/services/yearFigures.ts", "yearFigures");
  const months = yearFigures(source, 2026);
  const pick = (m: any) => [m.moneyIn, m.moneyOut, m.left];
  assert.deepEqual(pick(months[9]), [2000, 1500, 500], "October: Left = In − Out");
  assert.deepEqual(pick(months[10]), [3000, 3200, -200], "November");
  assert.equal(months[11].left, 1500, "December's bar is L, with the 200 Behind");
});

// ---------------------------------------------------------------- MR-63

test("MR-63: the saving screen's \"more than this month has left (X)\" is L before saving, with Behind, rounded", { todo: todo("MR-63") }, async () => {
  // Expects src/services/monthSummary.ts export leftBeforeSaving(transactions,
  // recurringTransactions, month, now, carried): L (README §4.1) with no saving
  // kept back, to the currency's unit. SavingsGoalScreen shows it as X.
  // Dec 16: income 3,000.10, spent 2,500.30, an earlier overspend of 200 (Behind).
  // X = 300,010 − 250,030 − 20,000 = 29,980 cents = 299.80.
  // Today the screen shows income − expenses = 499.7999999999997 (no Behind, not rounded).
  const transactions = [
    oneOffIncome(3000.1, 1, noon(1), { description: "Salary", category: "Salary" }),
    spend(2500.3, 5),
  ];
  const now = at(16, 15);
  assert.equal(monthFigures(transactions, [], 0, now, -200).left, 299.8, "L with no saving");
  const leftBeforeSaving = await newExport("../src/services/monthSummary.ts", "leftBeforeSaving");
  assert.equal(leftBeforeSaving(transactions, [], new Date(2026, DEC, 1), now, -200), 299.8);
});
