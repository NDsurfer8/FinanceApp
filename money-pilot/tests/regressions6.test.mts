// Regression tests for bugs MR-46 .. MR-54 (docs/money-rules/bugs.md), each
// asserting what docs/money-rules/README.md (v3) says must be true. Each one
// is marked todo until its bug is fixed; run them for real with
//   REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressions6.test.mts
// Expected values are worked out by hand in integer minor units (cents,
// whole yen, fils) in the comments; the app stores major units, so they are
// divided by 100 (or 1, or 1000) where given to the app.
//
// Dates: every test runs in Los Angeles time (MR-52 needs a zone behind
// UTC; the others only need a fixed zone). December has no clock change.
process.env.TZ = "America/Los_Angeles";

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  editedFrom,
  findBillMatch,
  occurrencesForMonth,
  setIncomeConfirmedFrom,
} from "../src/services/recurring.ts";
import {
  balanceByEntries,
  balanceStepsOf,
  jarHeld,
  monthFigures,
  summarizeMonth,
  writeBalanceSteps,
} from "../src/services/monthSummary.ts";
import { planCorrection } from "../src/services/correction.ts";
import { cleanAmount } from "../src/services/savingsPlan.ts";
import { setActiveCurrency } from "../src/utils/money.ts";
import {
  mergePending,
  pendingOf,
  queuePending,
  replacePending,
  sendPending,
  settleArrived,
  isPendingId,
} from "../src/services/outbox.ts";

const todo = (id: string) => (process.env.REGRESSION_STRICT ? undefined : `${id}: not fixed yet`);

const at = (day: number, hour = 12, minute = 0, month = 11, year = 2026) =>
  new Date(year, month, day, hour, minute).getTime();
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `e${n++}`,
  type,
  amount,
  date,
  createdAt: date,
  description: type === "income" ? "Pay" : "Shopping",
  category: "Other",
  userId: "u",
  ...extra,
});
const withCurrency = async (code: string, locale: string, work: () => unknown) => {
  setActiveCurrency(code, locale);
  try {
    await work();
  } finally {
    setActiveCurrency("USD", "en-US");
  }
};

// ---------------------------------------------------------------- MR-46

test(
  "MR-46: a year that nets exactly zero reads 'Left over $0.00', never 'Over by $0.00'",
  { todo: todo("MR-46") },
  async () => {
    // Expects a new pure module src/services/yearSummary.ts exporting
    // yearSummary(transactions, recurringTransactions, plan, year, now)
    // -> { months: { moneyIn, moneyOut, left }[], totalIn, totalOut, left },
    // the Year screen's figures (today they are added up inside
    // YearScreen.tsx, in floating point, which this cannot import).
    //
    // In cents: January 321045 in, 287519 out -> left  33526.
    //           February 295010 in, 328536 out -> left -33526.
    //           Year: 33526 - 33526 = 0, so the caption is "Left over"
    //           (left >= 0). Adding the decimals instead gives
    //           335.25999999999976 + -335.2600000000002 = -4.5e-13 < 0.
    const txs = [
      entry("income", 3210.45, at(1, 12, 0, 0)),
      entry("expense", 2875.19, at(10, 12, 0, 0)),
      entry("income", 2950.1, at(1, 12, 0, 1)),
      entry("expense", 3285.36, at(10, 12, 0, 1)),
    ];
    const { yearSummary } = await import("../src/services/yearSummary.ts");
    const year = yearSummary(txs, [], {}, 2026, new Date(at(16)));
    assert.equal(year.months[0].left, 335.26);
    assert.equal(year.months[1].left, -335.26);
    assert.equal(year.totalIn, 6160.55); // 321045 + 295010 = 616055
    assert.equal(year.totalOut, 6160.55); // 287519 + 328536 = 616055
    assert.ok(Object.is(year.left, 0), `year left must be exactly 0, got ${year.left}`);
  }
);

// ---------------------------------------------------------------- MR-47

test(
  "MR-47: pay twice a month on the 30th and 31st comes 24 times a year; in February the earlier moves to the day before",
  { todo: todo("MR-47") },
  () => {
    // README §2.2: a twice-monthly item always gives two dates a month; if
    // both land on the same day, the earlier one moves to the day before.
    const template = (semiDays: number[], startYear: number) => ({
      id: `semi-${semiDays.join("-")}-${startYear}`,
      type: "income",
      name: "Pay",
      amount: 1000,
      category: "Salary",
      frequency: "monthly",
      semiDays,
      startDate: at(1, 12, 0, 0, startYear),
      createdAt: at(1, 12, 0, 0, startYear),
      isActive: true,
      userId: "u",
    });
    const days = (tpl: any, year: number, month: number) =>
      occurrencesForMonth([tpl], [], year, month).map((row: any) => new Date(row.date).getDate());

    // [30, 31] in 2027: 12 months x 2 = 24 paydays (today: 19, since Feb,
    // Apr, Jun, Sep, Nov each give one).
    const late = template([30, 31], 2027);
    let count = 0;
    for (let month = 0; month < 12; month++) count += days(late, 2027, month).length;
    assert.equal(count, 24);
    // February 2027 has 28 days: both clamp to the 28th, so 27 and 28.
    assert.deepEqual(days(late, 2027, 1), [27, 28]);
    // April has 30 days: 30 and 31 both land on the 30th -> 29 and 30.
    assert.deepEqual(days(late, 2027, 3), [29, 30]);

    // [29, 31]: Feb 2027 -> 27 and 28; Feb 2028 (leap) -> 28 and 29.
    assert.deepEqual(days(template([29, 31], 2027), 2027, 1), [27, 28]);
    assert.deepEqual(days(template([29, 31], 2028), 2028, 1), [28, 29]);
  }
);

// ---------------------------------------------------------------- MR-48

test(
  "MR-48: 22 balances typed on 22 different days of a month each keep their own day and amount",
  { todo: todo("MR-48") },
  () => {
    // A balance typed on each of Dec 1..22 at 09:00, each changing the
    // bank by +(100 + d) cents, d = day (so the steps are told apart). The
    // 23rd balance (Dec 23) holds them in `balanceSteps`. No step may be
    // merged onto another day: past days of the graph must not move. Today
    // the oldest two (Dec 1: +101, Dec 2: +102) are merged into one Dec 1
    // step of +203, so Dec 1 reads 102 cents too high and Dec 2 loses its
    // change.
    const steps = Array.from({ length: 22 }, (_, i) => ({
      at: at(i + 1, 9),
      change: (100 + i + 1) / 100,
    }));
    const written = writeBalanceSteps(steps);
    // Total of the 22 steps in cents: sum(101..122) = 22 x (101 + 122) / 2 = 2453.
    // The Dec 23 balance adds its own +500 cents: entry amount 2953 cents.
    const latest = {
      type: "income",
      isAdjustment: true,
      amount: 29.53,
      balanceSteps: written,
      createdAt: at(23, 9),
      date: at(23, 9),
    };
    const read = balanceStepsOf(latest);
    assert.equal(read.length, 23, "22 earlier steps + the entry's own");
    assert.deepEqual(read.slice(0, 22), steps);
    assert.deepEqual(read[22], { at: at(23, 9), change: 5 }); // 2953 - 2453 = 500 cents
  }
);

// ---------------------------------------------------------------- MR-49

test(
  "MR-49: an entry edited while its first send was under way, then the app closed, is saved once (with the edit)",
  { todo: todo("MR-49") },
  async () => {
    const uid = "u-mr49";
    // A database that writes with set() at the entry's own key when it
    // carries one (the fix gives each queued entry its key when queued;
    // `id` or `key`), otherwise at a new key, as push() does today.
    const rows: any[] = [];
    const write = (tx: any) => {
      const own = [tx.id, tx.key].find((k) => typeof k === "string" && k && !isPendingId(k));
      const id = own || `srv${rows.length + 1}`;
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) rows[index] = { ...tx, id };
      else rows.push({ ...tx, id });
      return id;
    };
    let land!: () => void;
    const landed = new Promise<void>((resolve) => (land = resolve));
    // First launch: the write reaches the database, but the app is closed
    // before the answer comes back (no take() from the outbox runs).
    const closing = {
      save: async (tx: any) => {
        const copy = { ...tx };
        await landed;
        write(copy);
        throw new Error("app closed before the save answered");
      },
      remove: async () => {},
    };

    const lunch = {
      description: "Lunch",
      amount: 10,
      type: "expense",
      category: "Food",
      date: at(16, 12),
      createdAt: at(16, 12, 30),
      userId: uid,
      isManual: true,
    };
    const { outboxId, stored } = queuePending(uid, lunch);
    const first = sendPending(uid, { outboxId, tx: lunch }, closing, stored).catch(() => null);
    await new Promise((resolve) => setTimeout(resolve, 10));
    // Edited to 12 while the send is under way.
    const queued = (await pendingOf(uid)).find((item) => item.outboxId === outboxId)!;
    assert.equal(await replacePending(uid, outboxId, { ...queued.tx, amount: 12 }), true);
    land();
    await first;
    assert.equal(rows.length, 1, "the first send landed: lunch at 10");

    // Next launch: what the database has, plus what is still waiting.
    const pending = (await pendingOf(uid)).filter((item) => item.outboxId === outboxId);
    const merged = mergePending(pending, rows.map((row) => ({ ...row })));
    const shown = merged.list.filter((tx: any) => tx.description === "Lunch");
    assert.equal(shown.length, 1, "one lunch on screen, not the sent copy and the edit");
    for (const item of merged.arrived) await settleArrived(uid, item.outboxId);
    const working = { save: async (tx: any) => write({ ...tx }), remove: async () => {} };
    for (const item of merged.waiting) await sendPending(uid, item, working, Promise.resolve());

    // One lunch of 12 (1200 cents). Today: 1000 + 1200 = 2200 cents saved.
    const saved = rows.filter((row) => row.description === "Lunch");
    assert.equal(saved.length, 1, `one lunch saved, got ${saved.map((r) => r.amount).join(" + ")}`);
    assert.equal(saved[0].amount, 12);
  }
);

// ---------------------------------------------------------------- MR-50

test(
  "MR-50: pay set up minutes before the changeover moment still waits for a tick (Dec 4 pay not in the bank)",
  { todo: todo("MR-50") },
  () => {
    // The server's changeover is Dec 16 10:00; the phone's clock was behind,
    // so the pay template was stamped 09:55, five minutes before it. It was
    // set up this month, so it is new: README §2.3 / D1, pay that is due
    // earlier and not ticked is expected, never in the bank.
    // B = 0 received - 0 spent = 0 cents (today: 200000, the pay counted
    // as received with no tick).
    setIncomeConfirmedFrom(at(16, 10, 0));
    try {
      const pay = {
        id: "pay-mr50",
        type: "income",
        name: "Pay",
        amount: 2000,
        category: "Salary",
        frequency: "monthly",
        startDate: at(4, 12),
        createdAt: at(16, 9, 55),
        isActive: true,
        userId: "u",
      };
      const now = new Date(at(16, 11));
      const month = summarizeMonth([], [pay], 2026, 11);
      const row = month.income.find((tx: any) => tx.recurringTransactionId === "pay-mr50");
      assert.equal(row?.awaitsConfirming, true, "the Dec 4 pay waits to be ticked");
      assert.equal(balanceByEntries(month.income, month.expenses, now), 0);
    } finally {
      setIncomeConfirmedFrom(null);
    }
  }
);

// ---------------------------------------------------------------- MR-51

test(
  "MR-51: a move into savings stamped minutes ahead today is in the jar, so typing the true balance corrects nothing",
  { todo: todo("MR-51") },
  () => {
    // Dec 16, 15:00. Pay 300000 on Dec 1, shopping 50000 on Dec 5: the bank
    // shows 250000. A partner whose clock runs fast moved 10000 into
    // savings, stamped 15:05 today. A move is a label inside the same
    // account (README §2.1, §2.3): the bank is still 250000.
    // The month counts the move to the end of today, so the jar must too
    // (README: "before the start of tomorrow" everywhere):
    //   jar = 10000; bank by the app = 300000 - 50000 - 10000 + 10000 = 250000;
    //   typed 250000 -> correction 0.
    // Today the jar counts only to 15:00 -> jar 0 -> correction +10000, an
    // error that stays once the move's minute has passed.
    const now = new Date(at(16, 15));
    const txs = [
      entry("income", 3000, at(1)),
      entry("expense", 500, at(5)),
      entry("expense", 100, at(16, 15, 5), { toSavings: true, category: "Savings" }),
    ];
    assert.equal(jarHeld(txs, now), 100);
    const planned = planCorrection({
      transactions: txs,
      recurringTransactions: [],
      goal: 0,
      now,
      balance: 2500,
      carried: 0,
      uid: "u",
    }).entry;
    assert.equal(planned && planned.amount !== 0 ? planned.amount : 0, 0);
  }
);

// ---------------------------------------------------------------- MR-52

test(
  "MR-52: an entry made on Dec 31 evening in Los Angeles is filed under December, the month the partner's watcher reads",
  { todo: todo("MR-52") },
  async () => {
    // Expects src/services/liveMerge.ts to export filedMonthOf(timestamp):
    // the "YYYY-MM" path saveTransaction (userData.ts, which imports
    // Firebase and cannot load here) files an entry under. It must be the
    // path the live watcher listens to, monthPathOf (liveBudget.ts).
    // Today saveTransaction uses new Date(date).toISOString().slice(0, 7):
    // Dec 31 17:00 in LA is Jan 1 01:00 UTC -> "2027-01", while the
    // watcher on Dec 31 listens to "2026-12".
    const liveMerge: any = await import("../src/services/liveMerge.ts");
    assert.equal(typeof liveMerge.filedMonthOf, "function", "liveMerge.filedMonthOf is missing");
    const evening = at(31, 17); // jar move, Dec 31 17:00 local
    assert.equal(liveMerge.filedMonthOf(evening), "2026-12");
    assert.equal(liveMerge.filedMonthOf(evening), liveMerge.monthPathOf(evening));
    assert.equal(liveMerge.filedMonthOf(at(31, 23, 59)), "2026-12");
    assert.equal(liveMerge.filedMonthOf(at(1, 0, 30, 0, 2027)), "2027-01");
  }
);

// ---------------------------------------------------------------- MR-53

test(
  "MR-53: in dinars (3 decimals) a bill edited from 10.000 to 10.004 is saved, and 10.004 is not an exact match for 10.000",
  { todo: todo("MR-53") },
  async () => {
    // README §2.1: every "at least one unit" check uses one minor unit of
    // the active currency. In KWD that is 1 fil (0.001); 10.004 - 10.000 =
    // 4 fils, so they differ. Today a fixed 0.005 hides it.
    await withCurrency("KWD", "ar-KW", () => {
      const internet = {
        id: "bill-mr53",
        type: "expense",
        name: "Internet",
        amount: 10,
        category: "Bills",
        frequency: "monthly",
        startDate: at(5),
        createdAt: at(1),
        isActive: true,
        userId: "u",
      };
      const edited = editedFrom(
        internet,
        2026,
        11,
        { name: "Internet", amount: 10.004, category: "Bills", type: "expense" },
        false
      );
      assert.equal(edited.amount, 10.004, "the 4-fil change is saved");

      // An entry of 10.004 with no description is not the 10.000 bill
      // (no exact amount, and README D10 never links on amount alone).
      const match = findBillMatch([internet], [], { amount: 10.004, date: at(5), type: "expense" });
      assert.equal(match, undefined);
    });
  }
);

// ---------------------------------------------------------------- MR-54

test(
  "MR-54: the monthly saving is rounded to the currency's own unit, and Left + saving = income exactly",
  { todo: todo("MR-54") },
  async () => {
    const now = new Date(at(16));
    // Dinars: a saving of 10.125 KWD (10125 fils) stays 10.125; today it
    // becomes 10.13 (2-decimal rounding), 5 fils of saving made up.
    // Income 500000 fils - saving 10125 = Left 489875 fils.
    await withCurrency("KWD", "ar-KW", () => {
      assert.equal(cleanAmount(10.125), 10.125);
      const kwd = monthFigures([entry("income", 500, at(1))], [], 10.125, now);
      assert.equal(kwd.saving, 10.125);
      assert.equal(kwd.left, 489.875);
    });
    // Yen: a typed saving of 100.5 is rounded once, half away from zero, to
    // ¥101 (README §2.1). Income 10000 - 101 = Left 9899; 9899 + 101 = 10000.
    // Today the saving stays 100.5 and Left rounds to 9900: 10000.5 > 10000.
    await withCurrency("JPY", "ja-JP", () => {
      const jpy = monthFigures([entry("income", 10000, at(1))], [], 100.5, now);
      assert.equal(jpy.saving, 101);
      assert.equal(jpy.left, 9899);
      assert.equal(jpy.left + jpy.saving, 10000);
    });
  }
);
