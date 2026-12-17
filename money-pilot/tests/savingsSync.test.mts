// The budget's plan kept in step between phones and the budget: several
// phones and one database, all in memory. The database refuses a write
// that was not worked out from the revision it holds, as the real rules
// do. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_PLAN,
  SERVER_NOW,
  carryStartOf,
  goalFor,
  monthIndexOf,
} from "../src/services/savingsPlan";
import type { BudgetPlan, PlanEdit } from "../src/services/savingsPlan";
import { createPlanStore } from "../src/services/savingsPlanStore";
import type { LegacySettings, PlanCache } from "../src/services/savingsPlanStore";

const NOW = new Date(2026, 11, 10, 12);
const DEC = monthIndexOf(NOW);
const saving = (month: number, amount: number): PlanEdit => ({ kind: "saving", month, amount });

/** The database: one plan per budget owner, and its own clock. */
const makeDatabase = () => {
  const plans = new Map<string, BudgetPlan>();
  const database = {
    plans,
    time: 1_800_000_000_000,
    writes: 0,
    get: (owner: string): BudgetPlan => structuredClone(plans.get(owner) ?? EMPTY_PLAN),
    /** Like the rules: only on top of the revision that is stored. */
    write: (owner: string, plan: BudgetPlan, base: number) => {
      const stored = plans.get(owner)?.rev ?? 0;
      if (base !== stored || plan.rev <= base) throw new Error("PERMISSION_DENIED");
      database.writes++;
      database.time += 1000;
      plans.set(owner, {
        ...structuredClone(plan),
        incomeFrom: plan.incomeFrom === SERVER_NOW ? database.time : plan.incomeFrom,
      });
    },
  };
  return database;
};

/** One phone: its own storage, and a connection that can be cut. */
const makePhone = (
  database: ReturnType<typeof makeDatabase>,
  legacy: Record<string, Partial<LegacySettings>> = {}
) => {
  const caches = new Map<string, PlanCache>();
  const old = new Map<string, LegacySettings>(
    Object.entries(legacy).map(([uid, value]) => [uid, { goal: null, carry: null, ...value }])
  );
  const phone = {
    online: true,
    /** Called between reading the plan and writing it, to stage a race. */
    beforeWrite: null as null | (() => void),
    caches,
    old,
    store: createPlanStore({
      readCache: async (owner) => (caches.has(owner) ? structuredClone(caches.get(owner)!) : null),
      writeCache: async (owner, cache) => void caches.set(owner, structuredClone(cache)),
      clearCache: async (owner) => void caches.delete(owner),
      readLegacy: async (uid) => old.get(uid) ?? { goal: null, carry: null },
      removeLegacy: async (uid) => void old.delete(uid),
      fetchRemote: async (owner) => {
        if (!phone.online) throw new Error("offline");
        return database.get(owner);
      },
      commit: async (owner, change) => {
        for (let attempt = 0; ; attempt++) {
          if (!phone.online) throw new Error("offline");
          const current = database.get(owner);
          const next = change(current);
          if (!next) return current;
          const race = phone.beforeWrite;
          phone.beforeWrite = null;
          race?.();
          try {
            database.write(owner, next, current.rev);
            return database.get(owner);
          } catch (error) {
            if (attempt >= 4) throw error;
          }
        }
      },
      clearRemote: async (owner) => {
        if (!phone.online) throw new Error("offline");
        database.plans.delete(owner);
      },
    }),
  };
  return phone;
};

const goalOf = (plan: BudgetPlan, month = DEC) => goalFor(plan.saving, month);

test("set on one phone, seen on another phone of the same account", async () => {
  const database = makeDatabase();
  const a = makePhone(database);
  const b = makePhone(database);
  const saved = await a.store.save("ann", "ann", saving(DEC, 200), NOW);
  assert.equal(saved.online, true);
  assert.equal(goalOf((await b.store.load("ann", "ann", NOW)).plan), 200);
});

test("a new phone or a reinstall: the plan comes back with the budget", async () => {
  const database = makeDatabase();
  const first = makePhone(database);
  await first.store.save("ann", "ann", saving(DEC - 3, 150), NOW);
  await first.store.save("ann", "ann", { kind: "carry", value: DEC - 2 }, NOW);
  const { plan } = await makePhone(database).store.load("ann", "ann", NOW);
  assert.equal(goalOf(plan), 150);
  assert.equal(goalOf(plan, DEC - 4), 0);
  assert.equal(carryStartOf(plan, NOW), DEC - 2);
});

test("partners on a shared budget see and change the same plan", async () => {
  const database = makeDatabase();
  const owner = makePhone(database);
  const partner = makePhone(database);
  await owner.store.save("ann", "ann", saving(DEC, 200), NOW);
  await owner.store.save("ann", "ann", { kind: "carry", value: DEC - 5 }, NOW);
  // The partner (their own account, on Ann's budget) sees Ann's settings.
  const seen = (await partner.store.load("bob", "ann", NOW)).plan;
  assert.equal(goalOf(seen), 200);
  assert.equal(carryStartOf(seen, NOW), DEC - 5);
  // The partner changes them; Ann sees it next time her app looks.
  await partner.store.save("bob", "ann", saving(DEC, 350), NOW);
  await partner.store.save("bob", "ann", { kind: "carry", value: DEC - 2 }, NOW);
  const { plan } = await owner.store.load("ann", "ann", NOW);
  assert.equal(goalOf(plan), 350);
  assert.equal(plan.saving[String(DEC)].by, "bob");
  assert.equal(carryStartOf(plan, NOW), DEC - 2);
  // Both phones hold the identical plan; Bob's own budget is untouched.
  assert.deepEqual((await partner.store.load("bob", "ann", NOW)).plan, plan);
  assert.equal(database.plans.has("bob"), false);
});

test("a change that arrives on its own (a partner's) replaces the phone's copy", async () => {
  const database = makeDatabase();
  const owner = makePhone(database);
  const partner = makePhone(database);
  await owner.store.load("ann", "ann", NOW);
  await partner.store.save("bob", "ann", saving(DEC, 90), NOW);
  const plan = await owner.store.receive("ann", "ann", database.get("ann"));
  assert.equal(goalOf(plan), 90);
  // An older copy arriving late does not put the plan back.
  const stale = { ...database.get("ann"), rev: 1, saving: {} };
  assert.equal(goalOf(await owner.store.receive("ann", "ann", stale)), 90);
});

test("a change made offline is kept on the phone and sent later", async () => {
  const database = makeDatabase();
  const a = makePhone(database);
  await a.store.load("ann", "ann", NOW);
  a.online = false;
  const saved = await a.store.save("ann", "ann", saving(DEC, 120), NOW);
  assert.equal(saved.online, false);
  // Still known on the phone while offline, also after a restart.
  assert.equal(goalOf((await a.store.load("ann", "ann", NOW)).plan), 120);
  assert.equal(goalOf(database.get("ann")), 0);
  a.online = true;
  const back = await a.store.load("ann", "ann", NOW);
  assert.equal(back.conflict, false);
  assert.equal(goalOf(back.plan), 120);
  assert.equal(goalOf(database.get("ann")), 120);
  assert.deepEqual(a.caches.get("ann")!.pending, []);
  // Not sent again once the budget has it.
  const writes = database.writes;
  await a.store.load("ann", "ann", NOW);
  assert.equal(database.writes, writes);
});

test("a stale offline change never replaces a newer one: it is dropped and reported", async () => {
  const database = makeDatabase();
  const a = makePhone(database);
  const partner = makePhone(database);
  await a.store.load("ann", "ann", NOW);
  a.online = false;
  await a.store.save("ann", "ann", saving(DEC, 100), NOW);
  // Meanwhile the partner, connected, changes the plan.
  await partner.store.save("bob", "ann", saving(DEC, 300), NOW);
  a.online = true;
  const back = await a.store.load("ann", "ann", NOW);
  assert.equal(back.conflict, true);
  assert.equal(goalOf(back.plan), 300);
  assert.equal(goalOf(database.get("ann")), 300);
  assert.deepEqual(a.caches.get("ann")!.pending, []);
  // Said once; the next load has nothing left to report.
  assert.equal((await a.store.load("ann", "ann", NOW)).conflict, false);
});

test("phone clocks do not matter: the order is the order the budget received them", async () => {
  // Nothing in the plan carries a phone's time, so a phone whose clock is
  // years wrong changes nothing. The same sequence, with the clocks any way
  // round, ends the same.
  for (const [annClock, bobClock] of [
    [new Date(2031, 0, 1), new Date(2019, 0, 1)],
    [new Date(2019, 0, 1), new Date(2031, 0, 1)],
  ]) {
    const database = makeDatabase();
    const ann = makePhone(database);
    const bob = makePhone(database);
    await ann.store.save("ann", "ann", saving(DEC, 111), annClock);
    await bob.store.save("bob", "ann", saving(DEC, 222), bobClock);
    assert.equal(goalOf(database.get("ann")), 222);
    assert.equal(goalOf((await ann.store.load("ann", "ann", annClock)).plan), 222);
  }
});

test("two phones writing at the same moment: both changes land, one after the other", async () => {
  const database = makeDatabase();
  const ann = makePhone(database);
  const bob = makePhone(database);
  await ann.store.load("ann", "ann", NOW);
  // Bob's write lands between Ann's read and Ann's write.
  let raced: Promise<unknown> | null = null;
  ann.beforeWrite = () => {
    const before = database.get("ann");
    database.write(
      "ann",
      { ...before, rev: before.rev + 1, carry: DEC - 2 },
      before.rev
    );
  };
  await ann.store.save("ann", "ann", saving(DEC, 80), NOW);
  await raced;
  const plan = database.get("ann");
  // Ann's first try was refused; her change was applied on top of Bob's.
  assert.equal(plan.carry, DEC - 2);
  assert.equal(goalOf(plan), 80);
  assert.deepEqual((await bob.store.load("bob", "ann", NOW)).plan, (await ann.store.load("ann", "ann", NOW)).plan);
});

test("old phone-only settings move into the budget once, and are not lost", async () => {
  const database = makeDatabase();
  const a = makePhone(database, { ann: { goal: 200, carry: DEC - 8 } });
  const { plan } = await a.store.load("ann", "ann", NOW);
  assert.equal(goalOf(plan), 200);
  assert.equal(goalOf(plan, DEC - 1), 200); // last month too, as before
  assert.equal(goalOf(plan, DEC - 2), 0);
  assert.equal(carryStartOf(plan, NOW), DEC - 8);
  assert.equal(goalOf(database.get("ann")), 200);
  assert.equal(a.old.has("ann"), false);
  // A second phone with different old settings does not overwrite them.
  const b = makePhone(database, { ann: { goal: 999, carry: "off" } });
  const second = (await b.store.load("ann", "ann", NOW)).plan;
  assert.equal(goalOf(second), 200);
  assert.equal(carryStartOf(second, NOW), DEC - 8);
  assert.equal(b.old.has("ann"), false);
});

test("moving old settings waits until the budget can be reached", async () => {
  const database = makeDatabase();
  const a = makePhone(database, { ann: { goal: 200, carry: "off" } });
  a.online = false;
  // Offline straight after updating: they are still shown.
  const offline = await a.store.load("ann", "ann", NOW);
  assert.equal(offline.online, false);
  assert.equal(goalOf(offline.plan), 200);
  // An old "off" (there is no switch now) counts from this month.
  assert.equal(carryStartOf(offline.plan, NOW), DEC);
  assert.equal(goalOf(await a.store.read("ann", "ann", NOW)), 200);
  assert.equal(a.old.get("ann")!.goal, 200); // not thrown away yet
  assert.equal(database.plans.has("ann"), false);
  a.online = true;
  assert.equal(goalOf((await a.store.load("ann", "ann", NOW)).plan), 200);
  assert.equal(goalOf(database.get("ann")), 200);
  assert.equal(database.get("ann").carry, DEC); // fixed in the budget for good
  assert.equal(a.old.has("ann"), false);
});

test("old settings do not overwrite newer ones already in the budget", async () => {
  const database = makeDatabase();
  // Ann's budget already has a saving, set by her partner.
  await makePhone(database).store.save("bob", "ann", saving(DEC, 500), NOW);
  const ann = makePhone(database, { ann: { goal: 200 } });
  assert.equal(goalOf((await ann.store.load("ann", "ann", NOW)).plan), 500);
  assert.equal(goalOf(database.get("ann")), 500);
});

test("on a partner's budget, a person's own old settings stay theirs", async () => {
  const database = makeDatabase();
  const bob = makePhone(database, { bob: { goal: 75, carry: "off" } });
  // Bob is on Ann's budget: his old settings are not put into hers.
  const onAnns = (await bob.store.load("bob", "ann", NOW)).plan;
  assert.equal(goalOf(onAnns), 0);
  assert.equal(database.get("ann").carry, null);
  assert.equal(carryStartOf(onAnns, NOW), DEC - 1); // the default, not Bob's "off"
  assert.equal(bob.old.get("bob")!.goal, 75);
  // Back on his own budget, they move there.
  const own = (await bob.store.load("bob", "bob", NOW)).plan;
  assert.equal(goalOf(own), 75);
  assert.equal(carryStartOf(own, NOW), DEC); // his old "off": from this month
});

test("income confirmation starts once per budget, at the server's time", async () => {
  const database = makeDatabase();
  const ann = makePhone(database);
  const first = (await ann.store.load("ann", "ann", new Date(2031, 0, 1))).plan;
  assert.ok(first.incomeFrom! > 0);
  // The database's clock, not the phone's (2031). (rolloverFrom is set in a
  // step of its own after it, §10, so the clock has moved on since.)
  assert.ok(first.incomeFrom! >= 1_800_000_000_000 && first.incomeFrom! <= database.time);
  assert.equal(first.incomeFrom, database.get("ann").incomeFrom);
  // Later loads, a partner, a change, another phone: it never moves.
  await makePhone(database).store.save("bob", "ann", saving(DEC, 10), NOW);
  assert.equal((await makePhone(database).store.load("bob", "ann", NOW)).plan.incomeFrom, first.incomeFrom);
  assert.equal((await ann.store.load("ann", "ann", NOW)).plan.incomeFrom, first.incomeFrom);
});

test("a guest's plan stays when they create an account (same account id)", async () => {
  const database = makeDatabase();
  const phone = makePhone(database);
  await phone.store.save("guest-uid", "guest-uid", saving(DEC, 60), NOW);
  assert.equal(goalOf((await phone.store.load("guest-uid", "guest-uid", NOW)).plan), 60);
  assert.equal(goalOf((await makePhone(database).store.load("guest-uid", "guest-uid", NOW)).plan), 60);
});

test("reset erases the plan everywhere and it does not come back", async () => {
  const database = makeDatabase();
  const a = makePhone(database, { ann: { goal: 200 } });
  await a.store.load("ann", "ann", NOW);
  await a.store.save("ann", "ann", saving(DEC, 250), NOW);
  await a.store.clear("ann", "ann");
  assert.equal(database.plans.has("ann"), false);
  assert.equal(goalOf((await a.store.load("ann", "ann", NOW)).plan), 0);
  assert.equal(goalOf((await makePhone(database).store.load("ann", "ann", NOW)).plan), 0);
});

test("history is kept through syncing: each month keeps its own saving", async () => {
  const database = makeDatabase();
  const a = makePhone(database);
  await a.store.save("ann", "ann", saving(DEC - 2, 100), NOW);
  await a.store.save("ann", "ann", saving(DEC, 200), NOW);
  await a.store.save("ann", "ann", saving(DEC + 2, 400), NOW);
  const { plan } = await makePhone(database).store.load("ann", "ann", NOW);
  assert.deepEqual(
    [DEC - 3, DEC - 2, DEC - 1, DEC, DEC + 1, DEC + 2, DEC + 6].map((month) => goalOf(plan, month)),
    [0, 100, 100, 200, 200, 400, 400]
  );
});

test("several offline changes are sent together, in the order they were made", async () => {
  const database = makeDatabase();
  const a = makePhone(database);
  await a.store.load("ann", "ann", NOW);
  a.online = false;
  await a.store.save("ann", "ann", saving(DEC + 2, 300), NOW);
  await a.store.save("ann", "ann", saving(DEC, 180), NOW); // "from now on": over the one above
  await a.store.save("ann", "ann", { kind: "carry", value: DEC - 2 }, NOW);
  a.online = true;
  const { plan, conflict } = await a.store.load("ann", "ann", NOW);
  assert.equal(conflict, false);
  assert.equal(goalOf(plan, DEC + 3), 180);
  assert.equal(plan.carry, DEC - 2);
  assert.deepEqual(database.get("ann"), plan);
});
