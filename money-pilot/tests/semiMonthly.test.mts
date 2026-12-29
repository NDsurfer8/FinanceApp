import { test } from "node:test";
import assert from "node:assert/strict";
import {
  continuesPast,
  isByDays,
  occurrencesForMonth,
  semiDaysOf,
  slotKeyOf,
  stoppedAfter,
  withSkippedMonth,
} from "../src/services/recurring.ts";
import { summarizeMonth } from "../src/services/monthSummary.ts";

const noon = (day: number, month = 11, year = 2026) => new Date(year, month, day, 12).getTime();
const pay = (extra: any = {}) => ({
  id: "pay",
  type: "income",
  name: "Salary",
  amount: 1500,
  category: "Salary",
  frequency: "monthly",
  semiDays: [15, 31],
  startDate: noon(1),
  createdAt: noon(1),
  isActive: true,
  userId: "u",
  ...extra,
});
const days = (rows: any[]) => rows.map((row) => new Date(row.date).getDate());

test("twice a month: the 15th and the last day, each its own occurrence", () => {
  const rows = occurrencesForMonth([pay()], [], 2026, 11);
  assert.deepEqual(days(rows), [15, 31]);
  assert.deepEqual(rows.map((row) => row.occurrenceKey), ["2026-12-15", "2026-12-31"]);
  // The month counts both.
  assert.equal(summarizeMonth([], [pay()], 2026, 11).totalIncome, 3000);
});

test("a day past the end of a short month falls on its last day", () => {
  assert.deepEqual(days(occurrencesForMonth([pay()], [], 2027, 1)), [15, 28]);
  assert.deepEqual(days(occurrencesForMonth([pay()], [], 2027, 3)), [15, 30]);
  // Two days that land on the same day in February: still two, the
  // earlier the day before (README 2.2, MR-47).
  const late = pay({ semiDays: [30, 31] });
  assert.deepEqual(days(occurrencesForMonth([late], [], 2027, 1)), [27, 28]);
});

test("it starts on its start day and stops on its last", () => {
  // Started on the 20th: only the 31st this month.
  assert.deepEqual(days(occurrencesForMonth([pay({ startDate: noon(20) })], [], 2026, 11)), [31]);
  // Nothing in a month before it began.
  assert.equal(occurrencesForMonth([pay()], [], 2026, 10).length, 0);
  // Stopped after the 15th of January: the 15th comes, the 31st does not.
  const january = occurrencesForMonth([pay()], [], 2027, 0)[0];
  const stopped = stoppedAfter(pay(), january);
  assert.deepEqual(days(occurrencesForMonth([stopped], [], 2027, 0)), [15]);
  assert.equal(occurrencesForMonth([stopped], [], 2027, 1).length, 0);
});

test("one of the two can be removed or ticked without touching the other", () => {
  const skipped = withSkippedMonth(pay(), "2026-12-15");
  assert.deepEqual(days(occurrencesForMonth([skipped], [], 2026, 11)), [31]);
  // The 15th received: only the 31st is still to come.
  const received = { id: "e1", type: "income", amount: 1500, date: noon(15), recurringTransactionId: "pay", occurrenceKey: "2026-12-15" };
  assert.deepEqual(days(occurrencesForMonth([pay()], [received], 2026, 11)), [31]);
  assert.equal(slotKeyOf(pay(), received), "2026-12-15");
});

test("what comes next: the other day this month, then next month's first", () => {
  const [fifteenth, last] = occurrencesForMonth([pay()], [], 2026, 11);
  assert.equal(continuesPast(pay(), fifteenth), true);
  assert.equal(continuesPast(pay(), last), true);
  // Ending in December: nothing after the 31st.
  const ending = pay({ endDate: noon(15), endDay: "2026-12-31" });
  assert.equal(continuesPast(ending, last), false);
});

test("only a valid pair of days counts as twice a month", () => {
  assert.deepEqual(semiDaysOf(pay({ semiDays: [31, 15] })), [15, 31]);
  assert.equal(semiDaysOf(pay({ semiDays: [15, 15] })), null);
  assert.equal(semiDaysOf(pay({ semiDays: [0, 40] })), null);
  assert.equal(isByDays(pay({ semiDays: undefined })), false);
  assert.equal(isByDays(pay()), true);
  // Without its days it is an ordinary monthly item.
  assert.equal(occurrencesForMonth([pay({ semiDays: undefined })], [], 2026, 11).length, 1);
});
