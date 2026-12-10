// What is shown and re-sent from the on-phone outbox. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { isPendingId, mergePending, outboxIdOf, tempIdOf } from "../src/services/outboxMerge";

const tx = (description: string, amount: number, createdAt: number, extra: any = {}) => ({
  description,
  amount,
  createdAt,
  type: "expense",
  ...extra,
});

test("an entry not yet in the database is shown and waits to be sent", () => {
  const pending = [{ outboxId: "a", tx: tx("Coffee", 4.5, 1000) }];
  const { list, waiting, arrived } = mergePending(pending, [tx("Gas", 40, 900, { id: "s1" })]);
  assert.equal(arrived.length, 0);
  assert.deepEqual(waiting, pending);
  assert.deepEqual(list.map((item) => item.id), ["s1", tempIdOf("a")]);
  assert.ok(isPendingId(list[1].id));
  assert.equal(outboxIdOf(list[1].id), "a");
});

test("an entry the database already has is not sent or shown twice", () => {
  const pending = [
    { outboxId: "a", tx: tx("Coffee", 4.5, 1000) },
    { outboxId: "b", tx: tx("Lunch", 12, 2000) },
  ];
  const server = [tx("Coffee", 4.5, 1000, { id: "s9" })];
  const { list, waiting, arrived } = mergePending(pending, server);
  assert.deepEqual(arrived.map((item) => item.outboxId), ["a"]);
  assert.deepEqual(waiting.map((item) => item.outboxId), ["b"]);
  assert.equal(list.filter((item) => item.description === "Coffee").length, 1);
  assert.equal(list.length, 2);
});

test("the same thing bought twice is two entries, not one", () => {
  const pending = [{ outboxId: "b", tx: tx("Coffee", 4.5, 2000) }];
  const server = [tx("Coffee", 4.5, 1000, { id: "s1" })];
  const { waiting, list } = mergePending(pending, server);
  assert.equal(waiting.length, 1);
  assert.equal(list.length, 2);
});

test("a stale placeholder in the list is replaced, never doubled", () => {
  const pending = [{ outboxId: "a", tx: tx("Coffee", 4.5, 1000) }];
  const shown = [{ ...tx("Coffee", 4.5, 1000), id: tempIdOf("a") }];
  assert.equal(mergePending(pending, shown).list.length, 1);
  // Nothing waiting: nothing added.
  assert.deepEqual(mergePending([], [tx("Gas", 40, 1, { id: "s" })]).list.length, 1);
});
