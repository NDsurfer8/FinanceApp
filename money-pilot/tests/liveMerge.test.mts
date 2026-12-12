// A shared budget's live updates: fitting what the other phone changed
// into the list on screen. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  monthPathOf,
  withMonthFromServer,
  withRecurringFromServer,
} from "../src/services/liveMerge";

const tx = (id: string, amount: number, extra: any = {}) => ({
  id,
  type: "expense",
  amount,
  description: "x",
  date: new Date(2026, 11, 10, 12).getTime(),
  createdAt: 1000 + amount,
  ...extra,
});
const ids = (list: any[]) => list.map((item) => item.id).sort();
const seen = (...list: string[]) => new Set(list);

test("a partner's new entry appears, and nothing else is disturbed", () => {
  const november = tx("n1", 5, { date: new Date(2026, 10, 3, 12).getTime() });
  const current = [november, tx("a", 10)];
  const next = withMonthFromServer(current, seen("a"), [tx("a", 10), tx("b", 20)]);
  assert.deepEqual(ids(next), ["a", "b", "n1"]);
});

test("a partner's edit replaces the phone's copy instead of adding to it", () => {
  const next = withMonthFromServer([tx("a", 10)], seen("a"), [tx("a", 12)]);
  assert.equal(next.length, 1);
  assert.equal(next[0].amount, 12);
});

test("an entry the partner deleted goes", () => {
  const next = withMonthFromServer([tx("a", 10), tx("b", 20)], seen("a", "b"), [tx("a", 10)]);
  assert.deepEqual(ids(next), ["a"]);
});

test("the first update removes nothing: it cannot know what was deleted", () => {
  // "old" is filed under another month in the database even though its
  // date was later changed to this one; it must not vanish.
  const next = withMonthFromServer([tx("old", 7), tx("a", 10)], seen(), [tx("a", 10)]);
  assert.deepEqual(ids(next), ["a", "old"]);
});

test("an entry this phone is still saving stays until the database has it", () => {
  const saving = tx("temp-outbox-1", 33);
  const waiting = withMonthFromServer([saving, tx("a", 10)], seen("a"), [tx("a", 10)]);
  assert.deepEqual(ids(waiting), ["a", "temp-outbox-1"]);
  // Saved: the database's copy takes its place, once.
  const saved = { ...saving, id: "real-1" };
  const arrived = withMonthFromServer(waiting, seen("a"), [tx("a", 10), saved]);
  assert.deepEqual(ids(arrived), ["a", "real-1"]);
});

test("an entry brought back with Undo is never shown twice", () => {
  // Deleted: the watched month no longer has it.
  const original = tx("old-id", 42);
  // Undo: back on screen under its old id, then saved again under a new one.
  const onScreen = [tx("a", 10), original];
  const next = withMonthFromServer(onScreen, seen("a"), [tx("a", 10), { ...original, id: "new-id" }]);
  assert.deepEqual(ids(next), ["a", "new-id"]);
  // Two separate entries that merely look alike are both kept.
  const twin = tx("twin", 42, { createdAt: 999999 });
  const both = withMonthFromServer([twin], seen(), [tx("other", 42)]);
  assert.deepEqual(ids(both), ["other", "twin"]);
});

test("the same update twice changes nothing", () => {
  const server = [tx("a", 10), tx("b", 20)];
  const once = withMonthFromServer([tx("a", 10)], seen("a"), server);
  const twice = withMonthFromServer(once, seen("a", "b"), server);
  assert.deepEqual(ids(twice), ids(once));
});

test("repeating items follow the database, keeping one still being saved", () => {
  const next = withRecurringFromServer(
    [{ id: "r1", amount: 900 }, { id: "gone", amount: 5 }, { id: "temp-r", amount: 40 }],
    [{ id: "r1", amount: 950 }, { id: "r2", amount: 60 }]
  );
  assert.deepEqual(ids(next), ["r1", "r2", "temp-r"]);
  assert.equal(next.find((item) => item.id === "r1").amount, 950);
});

test("the watched month is the one today's entries are filed under", () => {
  // 5 pm on Dec 31 in Los Angeles is already January in UTC, but an entry
  // made then is saved at local noon on Dec 31: filed under December.
  if (new Date(2026, 11, 31, 17).getTimezoneOffset() === 480) {
    assert.equal(monthPathOf(new Date(2026, 11, 31, 17).getTime()), "2026-12");
  }
  const noonToday = new Date(2026, 11, 15, 12);
  assert.equal(monthPathOf(noonToday.getTime()), noonToday.toISOString().slice(0, 7));
});
