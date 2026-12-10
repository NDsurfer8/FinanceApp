// The monthly saving kept in step between phones and the budget: several
// phones and one database, all in memory. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { goalFor, monthIndexOf } from "../src/services/savingsPlan";
import type { SavingsPlan } from "../src/services/savingsPlan";
import { createPlanStore } from "../src/services/savingsPlanStore";
import type { PlanCache } from "../src/services/savingsPlanStore";

const NOW = new Date(2026, 11, 10, 12);
const DEC = monthIndexOf(NOW);

/** The database: one plan per budget owner. */
const makeDatabase = () => {
  const plans = new Map<string, SavingsPlan>();
  return {
    plans,
    get: (owner: string) => ({ ...(plans.get(owner) ?? {}) }),
  };
};

/** One phone: its own storage, and a connection that can be cut. */
const makePhone = (database: ReturnType<typeof makeDatabase>, legacy: Record<string, number> = {}) => {
  const caches = new Map<string, PlanCache>();
  const old = new Map<string, number>(Object.entries(legacy));
  const phone = {
    online: true,
    sends: 0,
    caches,
    old,
    store: createPlanStore({
      readCache: async (owner) => {
        const cache = caches.get(owner);
        return cache
          ? { plan: { ...cache.plan }, pending: { ...cache.pending } }
          : { plan: {}, pending: {} };
      },
      writeCache: async (owner, cache) => void caches.set(owner, cache),
      clearCache: async (owner) => void caches.delete(owner),
      readLegacy: async (uid) => (old.has(uid) ? old.get(uid)! : null),
      removeLegacy: async (uid) => void old.delete(uid),
      fetchRemote: async (owner) => {
        if (!phone.online) throw new Error("offline");
        return database.get(owner);
      },
      send: async (owner, changes) => {
        if (!phone.online) throw new Error("offline");
        phone.sends++;
        database.plans.set(owner, { ...database.get(owner), ...changes });
      },
      clearRemote: async (owner) => {
        if (!phone.online) throw new Error("offline");
        database.plans.delete(owner);
      },
    }),
  };
  return phone;
};

test("set on one phone, seen on another phone of the same account", async () => {
  const database = makeDatabase();
  const a = makePhone(database);
  const b = makePhone(database);
  const saved = await a.store.save("ann", "ann", DEC, 200, 1000);
  assert.equal(saved.synced, true);
  assert.equal(goalFor(await b.store.load("ann", "ann", NOW), DEC), 200);
});

test("a new phone or a reinstall: the saving comes back with the budget", async () => {
  const database = makeDatabase();
  await makePhone(database).store.save("ann", "ann", DEC - 3, 150, 1000);
  const fresh = makePhone(database); // nothing stored on it
  const plan = await fresh.store.load("ann", "ann", NOW);
  assert.equal(goalFor(plan, DEC), 150);
  assert.equal(goalFor(plan, DEC - 4), 0);
});

test("partners on a shared budget see and change the same saving", async () => {
  const database = makeDatabase();
  const owner = makePhone(database);
  const partner = makePhone(database);
  await owner.store.save("ann", "ann", DEC, 200, 1000);
  // The partner (their own account, on Ann's budget) sees Ann's saving.
  assert.equal(goalFor(await partner.store.load("bob", "ann", NOW), DEC), 200);
  // The partner changes it; Ann sees the change next time her app looks.
  await partner.store.save("bob", "ann", DEC, 350, 2000);
  const plan = await owner.store.load("ann", "ann", NOW);
  assert.equal(goalFor(plan, DEC), 350);
  assert.equal(plan[String(DEC)].by, "bob");
  // Bob's own budget is untouched.
  assert.deepEqual(database.get("bob"), {});
});

test("a change made offline is kept on the phone and sent later", async () => {
  const database = makeDatabase();
  const a = makePhone(database);
  a.online = false;
  const saved = await a.store.save("ann", "ann", DEC, 120, 1000);
  assert.equal(saved.synced, false);
  // Still known on the phone while offline, also after a restart.
  assert.equal(goalFor(await a.store.load("ann", "ann", NOW), DEC), 120);
  assert.deepEqual(database.get("ann"), {});
  a.online = true;
  assert.equal(goalFor(await a.store.load("ann", "ann", NOW), DEC), 120);
  assert.equal(database.get("ann")[String(DEC)].amount, 120);
  assert.deepEqual(a.caches.get("ann")!.pending, {});
  // Not sent again once the budget has it.
  const sends = a.sends;
  await a.store.load("ann", "ann", NOW);
  assert.equal(a.sends, sends);
});

test("an older offline change never overwrites a newer one made elsewhere", async () => {
  const database = makeDatabase();
  const a = makePhone(database);
  const partner = makePhone(database);
  a.online = false;
  await a.store.save("ann", "ann", DEC, 100, 1000); // offline, earlier
  await partner.store.save("bob", "ann", DEC, 300, 2000); // online, later
  a.online = true;
  const plan = await a.store.load("ann", "ann", NOW);
  assert.equal(goalFor(plan, DEC), 300);
  assert.equal(database.get("ann")[String(DEC)].amount, 300);
  assert.deepEqual(a.caches.get("ann")!.pending, {});
});

test("a newer offline change wins over an older one made elsewhere", async () => {
  const database = makeDatabase();
  const a = makePhone(database);
  const partner = makePhone(database);
  await partner.store.save("bob", "ann", DEC, 300, 1000);
  a.online = false;
  await a.store.save("ann", "ann", DEC, 100, 2000);
  a.online = true;
  await a.store.load("ann", "ann", NOW);
  assert.equal(goalFor(await partner.store.load("bob", "ann", NOW), DEC), 100);
});

test("the old phone-only saving moves into the budget once, and is not lost", async () => {
  const database = makeDatabase();
  const a = makePhone(database, { ann: 200 });
  const plan = await a.store.load("ann", "ann", NOW);
  assert.equal(goalFor(plan, DEC), 200);
  assert.equal(goalFor(plan, DEC - 1), 200); // last month too, as before
  assert.equal(goalFor(plan, DEC - 2), 0);
  assert.equal(goalFor(database.get("ann"), DEC), 200);
  assert.equal(a.old.has("ann"), false);
  // A second phone with a different old amount does not overwrite it.
  const b = makePhone(database, { ann: 999 });
  assert.equal(goalFor(await b.store.load("ann", "ann", NOW), DEC), 200);
  assert.equal(goalFor(database.get("ann"), DEC), 200);
  assert.equal(b.old.has("ann"), false);
});

test("moving the old saving waits until the budget can be reached", async () => {
  const database = makeDatabase();
  const a = makePhone(database, { ann: 200 });
  a.online = false;
  // Offline straight after updating: the amount is still shown.
  assert.equal(goalFor(await a.store.load("ann", "ann", NOW), DEC), 200);
  assert.equal(goalFor(await a.store.read("ann", "ann", NOW), DEC), 200);
  assert.equal(a.old.get("ann"), 200); // not thrown away yet
  assert.deepEqual(database.get("ann"), {});
  a.online = true;
  assert.equal(goalFor(await a.store.load("ann", "ann", NOW), DEC), 200);
  assert.equal(goalFor(database.get("ann"), DEC), 200);
  assert.equal(a.old.has("ann"), false);
});

test("the old saving does not overwrite a newer setting on a shared budget", async () => {
  const database = makeDatabase();
  // Ann's budget already has a saving, set by her partner.
  await makePhone(database).store.save("bob", "ann", DEC, 500, 5000);
  const ann = makePhone(database, { ann: 200 });
  assert.equal(goalFor(await ann.store.load("ann", "ann", NOW), DEC), 500);
  assert.equal(goalFor(database.get("ann"), DEC), 500);
  // A change made offline just after updating is not undone by the move.
  const other = makeDatabase();
  const cy = makePhone(other, { cy: 200 });
  cy.online = false;
  await cy.store.save("cy", "cy", DEC, 80, 9000);
  cy.online = true;
  assert.equal(goalFor(await cy.store.load("cy", "cy", NOW), DEC), 80);
  assert.equal(goalFor(other.get("cy"), DEC), 80);
});

test("on a partner's budget, a person's own old saving stays theirs", async () => {
  const database = makeDatabase();
  const bob = makePhone(database, { bob: 75 });
  // Bob is on Ann's budget: his old saving is not put into hers.
  assert.equal(goalFor(await bob.store.load("bob", "ann", NOW), DEC), 0);
  assert.deepEqual(database.get("ann"), {});
  assert.equal(bob.old.get("bob"), 75);
  // Back on his own budget, it moves there.
  assert.equal(goalFor(await bob.store.load("bob", "bob", NOW), DEC), 75);
  assert.equal(goalFor(database.get("bob"), DEC), 75);
});

test("a guest's saving stays when they create an account (same account id)", async () => {
  const database = makeDatabase();
  const phone = makePhone(database);
  await phone.store.save("guest-uid", "guest-uid", DEC, 60, 1000);
  // Creating an account attaches a sign-in to the same id: nothing moves.
  assert.equal(goalFor(await phone.store.load("guest-uid", "guest-uid", NOW), DEC), 60);
  assert.equal(goalFor(await makePhone(database).store.load("guest-uid", "guest-uid", NOW), DEC), 60);
});

test("reset erases the saving everywhere and it does not come back", async () => {
  const database = makeDatabase();
  const a = makePhone(database, { ann: 200 });
  await a.store.load("ann", "ann", NOW);
  await a.store.save("ann", "ann", DEC, 250, 2000);
  await a.store.clear("ann", "ann");
  assert.deepEqual(database.get("ann"), {});
  assert.deepEqual(await a.store.load("ann", "ann", NOW), {});
  assert.deepEqual(await makePhone(database).store.load("ann", "ann", NOW), {});
});

test("history is kept through syncing: each month keeps its own saving", async () => {
  const database = makeDatabase();
  const a = makePhone(database);
  await a.store.save("ann", "ann", DEC - 2, 100, 1000);
  await a.store.save("ann", "ann", DEC, 200, 2000);
  await a.store.save("ann", "ann", DEC + 2, 400, 3000);
  const plan = await makePhone(database).store.load("ann", "ann", NOW);
  assert.deepEqual(
    [DEC - 3, DEC - 2, DEC - 1, DEC, DEC + 1, DEC + 2, DEC + 6].map((month) => goalFor(plan, month)),
    [0, 100, 100, 200, 200, 400, 400]
  );
});

test("two quick changes on one phone end on the last one", async () => {
  const database = makeDatabase();
  const a = makePhone(database);
  await Promise.all([
    a.store.save("ann", "ann", DEC, 100, 1000),
    a.store.save("ann", "ann", DEC, 180, 1001),
  ]);
  assert.equal(goalFor(await a.store.load("ann", "ann", NOW), DEC), 180);
  assert.deepEqual(a.caches.get("ann")!.pending, {});
});
