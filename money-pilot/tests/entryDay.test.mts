// An entry belongs to the local calendar day it was made for (README §2.2,
// MR-59): new entries store it as `localDate`, and every month and day is
// read from it, so a phone in another time zone (a trip, a partner abroad)
// counts the entry on the same day. Entries saved before it was stored are
// read from their moment on the phone, as before. Run with: npm test
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  dayOfEntry,
  localDayKey,
  onItsDay,
  onTheirDays,
  stampLocalDate,
  withLocalDate,
} from "../src/utils/dateUtils.ts";
import { entriesOfMonth, slotKeyOf } from "../src/services/recurring.ts";
import { summarizeMonth } from "../src/services/monthSummary.ts";
import { monthDays } from "../src/services/monthDays.ts";
import { exportYears } from "../src/services/exportData.ts";
import { savingsJar } from "../src/services/savings.ts";
import { pendingOf, queuePending, sendPending } from "../src/services/outbox.ts";

process.env.TZ = "America/New_York";
afterEach(() => {
  process.env.TZ = "America/New_York";
});

/** Runs `read` on a phone set to Auckland (18 hours ahead of New York in December). */
const inAuckland = <T>(read: () => T): T => {
  process.env.TZ = "Pacific/Auckland";
  try {
    return read();
  } finally {
    process.env.TZ = "America/New_York";
  }
};

// Noon Dec 31 in New York = 17:00 UTC = 06:00 Jan 1 in Auckland.
const NOON_DEC_31_NY = Date.UTC(2026, 11, 31, 17);
const dinner = (extra: any = {}) => ({
  id: "dinner",
  type: "expense",
  amount: 40,
  description: "Dinner",
  category: "Food",
  date: NOON_DEC_31_NY,
  createdAt: NOON_DEC_31_NY,
  localDate: "2026-12-31",
  userId: "u",
  ...extra,
});

test("the stored day wins on a phone in another time zone; an older entry is read on the phone", () => {
  assert.equal(inAuckland(() => dayOfEntry(dinner())), "2026-12-31");
  const { localDate: _none, ...older } = dinner();
  assert.equal(dayOfEntry(older), "2026-12-31", "in New York, as before");
  assert.equal(inAuckland(() => dayOfEntry(older)), "2027-01-01", "older entries are not rewritten");
  assert.equal(dayOfEntry({}), "");
});

test("a stored day that cannot be right is not believed", () => {
  // Not a real date, or more than a day from the moment (left behind by an
  // edit that moved the moment): the moment is read instead.
  assert.equal(dayOfEntry(dinner({ localDate: "2026-02-31" })), "2026-12-31");
  assert.equal(dayOfEntry(dinner({ localDate: "2026-12-20" })), "2026-12-31");
  assert.equal(dayOfEntry(dinner({ localDate: "31/12/2026" })), "2026-12-31");
  // Every zone is within a day of UTC: the furthest-ahead one is believed.
  const kiribati = dinner({ date: Date.UTC(2026, 11, 31, 18), localDate: "2027-01-01" });
  assert.equal(dayOfEntry(kiribati), "2027-01-01");
});

test("an entry already on its day is the same entry; one that is not moves to noon of its day", () => {
  const same = dinner();
  assert.equal(onItsDay(same), same);
  const list = [same, dinner({ id: "b" })];
  assert.equal(onTheirDays(list), list, "the same list when nothing moves");
  const placed: any = inAuckland(() => onItsDay(same));
  assert.notEqual(placed, same);
  assert.equal(placed.localDate, "2026-12-31");
  inAuckland(() => {
    const date = new Date(placed.date);
    assert.deepEqual([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()], [2026, 11, 31, 12]);
  });
  // Read back in New York, still Dec 31: moving it never drifts it.
  assert.equal(dayOfEntry(placed), "2026-12-31");
  assert.equal(localDayKey(placed.date), "2026-12-30", "its moment is now on Dec 30 here...");
  assert.equal(new Date((onItsDay(placed) as any).date).getDate(), 31, "...and it is counted on the 31st");
});

test("a new entry stores the day its moment falls on here; one already stamped keeps its day", () => {
  const { localDate: _none, ...fresh } = dinner();
  assert.equal((stampLocalDate(fresh) as any).localDate, "2026-12-31");
  assert.equal((inAuckland(() => stampLocalDate(fresh)) as any).localDate, "2027-01-01");
  const stamped = dinner();
  assert.equal(inAuckland(() => stampLocalDate(stamped)), stamped);
  assert.equal((inAuckland(() => withLocalDate(stamped)) as any).localDate, "2027-01-01", "withLocalDate always re-reads");
  const undated = { id: "x" };
  assert.equal(stampLocalDate(undated), undated);
});

test("a month's figures, its calendar and its ticks count the entry on its own day", () => {
  const recurring = [{ id: "rent", name: "Rent", type: "expense", amount: 1000, frequency: "monthly", startDate: Date.UTC(2026, 0, 1, 17), isActive: true }];
  const tick = dinner({ id: "t", recurringTransactionId: "rent", paidByCheck: true, amount: 1000 });
  inAuckland(() => {
    assert.equal(slotKeyOf(recurring[0], tick), "2026-12", "the tick pays December's rent");
    assert.deepEqual(entriesOfMonth([dinner()], new Date(2026, 11, 15).getTime()).map((tx) => tx.id), ["dinner"]);
    assert.deepEqual(entriesOfMonth([dinner()], new Date(2027, 0, 15).getTime()), []);
    assert.equal(summarizeMonth([dinner()], [], 2026, 11).spent, 40);
    const days = monthDays(
      { transactions: [dinner()], recurringTransactions: [], plan: null, carryStart: null, now: new Date(2027, 0, 10, 12) },
      2026,
      11
    );
    assert.deepEqual(days[30].entries.map((tx: any) => tx.id), ["dinner"], "on the 31st");
  });
});

test("export and the savings jar date the entry on its own day", () => {
  const move = dinner({ id: "m", toSavings: true, amount: 25, description: "Savings" });
  inAuckland(() => {
    assert.deepEqual(exportYears([dinner()], [], new Date(2027, 0, 10, 12).getTime()), [2026]);
    const jar = savingsJar([move], [], null, 0, new Date(2027, 0, 10, 12));
    const line: any = jar.entries.find((entry) => entry.kind === "move");
    assert.equal(localDayKey(line.date), "2026-12-31");
  });
});

test("an entry kept in the outbox keeps the day it was made for, wherever it is sent from", async () => {
  const uid = "tz-user";
  const { localDate: _none, ...made } = dinner();
  const { outboxId, stored } = queuePending(uid, made);
  await stored;
  const [waiting] = await pendingOf(uid);
  assert.equal(waiting.tx.localDate, "2026-12-31");
  // Sent later, from Auckland: the saved copy still says Dec 31.
  let saved: any = null;
  process.env.TZ = "Pacific/Auckland";
  try {
    await sendPending(uid, { outboxId, tx: made }, {
      save: async (tx: any) => {
        saved = stampLocalDate(tx);
        return "srv1";
      },
      remove: async () => {},
    }, stored);
  } finally {
    process.env.TZ = "America/New_York";
  }
  assert.equal(saved.localDate, "2026-12-31");
});
