// The phone-side outbox: entries are never lost, never saved twice, and an
// edit or delete reaches them whenever it is made. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  queuePending,
  sendPending,
  removePending,
  replacePending,
  settleArrived,
  sendingOf,
  sentIdOf,
  pendingOf,
} from "../src/services/outbox.ts";
import { storageControl } from "./stubs/async-storage.mjs";

const uid = "u1";
let n = 0;
const tx = (amount: number) => ({
  description: "Coffee",
  amount,
  type: "expense",
  createdAt: 1000 + n++,
  date: 1000,
  userId: uid,
});
// A database that answers when told to.
const database = () => {
  const rows: any[] = [];
  let open!: () => void;
  const online = new Promise<void>((resolve) => (open = resolve));
  let next = 1;
  return {
    rows,
    open,
    io: {
      save: async (entry: any) => {
        const copy = { ...entry };
        await online;
        const id = `srv${next++}`;
        rows.push({ ...copy, id });
        return id;
      },
      remove: async (_uid: string, id: string) => {
        const at = rows.findIndex((row) => row.id === id);
        if (at >= 0) rows.splice(at, 1);
      },
    },
  };
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

test("an entry is saved once, and the outbox is emptied", async () => {
  const db = database();
  db.open();
  const { outboxId, stored } = queuePending(uid, tx(4.5));
  const id = await sendPending(uid, { outboxId, tx: tx(4.5) }, db.io, stored);
  assert.ok(id);
  assert.equal(db.rows.length, 1);
  assert.equal((await pendingOf(uid)).length, 0);
  // Sending the same one again (a second tap, a refresh) saves nothing more.
  await sendPending(uid, { outboxId, tx: tx(4.5) }, db.io, Promise.resolve());
  assert.equal(db.rows.length, 1);
});

test("a refresh that finds it already saved does not make it disappear", async () => {
  const db = database();
  const entry = tx(12);
  const { outboxId, stored } = queuePending(uid, entry);
  const sent = sendPending(uid, { outboxId, tx: entry }, db.io, stored);
  await tick();
  db.open();
  await tick();
  // The refresh sees it in the database and takes it out of the outbox.
  await settleArrived(uid, outboxId);
  assert.equal(await sent, "srv1");
  assert.equal(db.rows.length, 1, "still saved");
});

test("deleted while it was being sent: the saved copy is removed", async () => {
  const db = database();
  const entry = tx(7);
  const { outboxId, stored } = queuePending(uid, entry);
  const sent = sendPending(uid, { outboxId, tx: entry }, db.io, stored);
  await tick();
  await removePending(uid, outboxId);
  db.open();
  assert.equal(await sent, null);
  assert.equal(db.rows.length, 0);
});

test("edited while it was being sent: the edit reaches the saved entry", async () => {
  const db = database();
  const entry = tx(45);
  const { outboxId, stored } = queuePending(uid, entry);
  const sent = sendPending(uid, { outboxId, tx: entry }, db.io, stored);
  await tick();
  const running = sendingOf(outboxId);
  const replaced = await replacePending(uid, outboxId, { ...entry, amount: 4.5 });
  assert.ok(running, "a send is under way");
  assert.equal(replaced, true);
  db.open();
  const id = await sent;
  // What userData.updateTransaction then does: change the saved entry.
  const row = db.rows.find((r) => r.id === id)!;
  Object.assign(row, { amount: 4.5 });
  assert.equal(sentIdOf(outboxId), id);
  assert.equal(db.rows[0].amount, 4.5);
});

test("the phone could not keep a copy: the saved entry is kept, not removed", async () => {
  const db = database();
  db.open();
  storageControl.failWrites = true;
  try {
    const entry = tx(9);
    const { outboxId, stored } = queuePending(uid, entry);
    const id = await sendPending(uid, { outboxId, tx: entry }, db.io, stored);
    assert.ok(id);
    assert.equal(db.rows.length, 1);
  } finally {
    storageControl.failWrites = false;
  }
});

test("a save that fails keeps the entry waiting, to be sent again", async () => {
  const entry = tx(3);
  const { outboxId, stored } = queuePending(uid, entry);
  const failing = {
    save: async () => {
      throw new Error("offline");
    },
    remove: async () => {},
  };
  await assert.rejects(sendPending(uid, { outboxId, tx: entry }, failing, stored));
  assert.ok((await pendingOf(uid)).some((item) => item.outboxId === outboxId));
  const db = database();
  db.open();
  await sendPending(uid, { outboxId, tx: entry }, db.io, Promise.resolve());
  assert.equal(db.rows.length, 1);
});
