// How the budget's plan (see savingsPlan.ts) is kept in step between this
// phone and the budget. The storage itself is handed in (savingsPlanSync.ts
// has the real one), so this can be run in tests with several phones and
// one database.
//
// Every change is one atomic step in the database that raises the plan's
// revision, so the order of changes is the server's, never a phone's clock:
//
//   - A change made while connected is applied on top of whatever the
//     budget holds at that moment.
//   - A change that could not be sent is kept on the phone together with
//     the revision it was made against. When the phone is back, it is
//     applied only if the budget is still at that revision. If someone
//     changed the plan in the meantime, theirs stands, the unsent change
//     is dropped, and the app is told so it can say so: a stale change
//     never silently replaces a newer one.
import type { BudgetPlan, PlanEdit } from "./savingsPlan";
import { cleanCurrency } from "../utils/budgetCurrency";
import {
  EMPTY_PLAN,
  SERVER_NOW,
  applyEdits,
  cleanPlan,
  migrate,
} from "./savingsPlan";

/** Where a phone keeps its copy of the plan of the budget of `owner`. */
export const planCacheKey = (owner: string) => `budget_plan_${owner}`;
/** The copy an earlier build kept (never released with a synced plan). */
export const oldPlanCacheKey = (owner: string) => `savings_plan_${owner}`;

export interface PlanCache {
  /** The plan as the budget last had it. */
  plan: BudgetPlan;
  /** This phone's changes the budget does not have yet, oldest first. */
  pending: PlanEdit[];
  /** The revision those were made against. */
  baseRev: number;
}

export interface LegacySettings {
  goal: number | null;
  carry: number | "off" | null;
}

export interface PlanStorage {
  readCache(owner: string): Promise<PlanCache | null>;
  writeCache(owner: string, cache: PlanCache): Promise<void>;
  clearCache(owner: string): Promise<void>;
  /** What older versions kept on the phone, per person. */
  readLegacy(uid: string): Promise<LegacySettings>;
  removeLegacy(uid: string): Promise<void>;
  /** The budget's plan. Throws when it cannot be reached. */
  fetchRemote(owner: string): Promise<BudgetPlan>;
  /**
   * One atomic change: `change` is given the plan as the database has it
   * and returns the plan to store, or null to leave it alone. Returns the
   * plan as it is afterwards, with SERVER_NOW replaced by the server's
   * time. Throws when the database cannot be reached.
   */
  commit(
    owner: string,
    change: (current: BudgetPlan) => BudgetPlan | null
  ): Promise<BudgetPlan>;
  clearRemote(owner: string): Promise<void>;
}

export interface PlanResult {
  plan: BudgetPlan;
  /** Unsent changes that were dropped because the plan had moved on. */
  conflict: boolean;
  /** False when the budget could not be reached (the phone's copy). */
  online: boolean;
}

const emptyCache = (): PlanCache => ({
  plan: EMPTY_PLAN,
  pending: [],
  baseRev: 0,
});

export const createPlanStore = (storage: PlanStorage) => {
  // Changes to the copy on this phone are made one at a time.
  let queue: Promise<unknown> = Promise.resolve();
  const serially = <T,>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work, work);
    queue = run.catch(() => {});
    return run;
  };

  const cacheOf = async (owner: string): Promise<PlanCache> => {
    const cache = await storage.readCache(owner);
    return cache
      ? {
          plan: cleanPlan(cache.plan),
          pending: Array.isArray(cache.pending) ? cache.pending : [],
          baseRev: Number.isInteger(cache.baseRev) ? cache.baseRev : 0,
        }
      : emptyCache();
  };

  /** The plan as this phone shows it: its copy with its unsent changes. */
  const shown = (cache: PlanCache, uid: string) =>
    applyEdits(cache.plan, cache.pending, uid);

  /** With what older versions kept on this phone, until it is moved. */
  const withLegacy = async (
    plan: BudgetPlan,
    uid: string,
    owner: string,
    now: Date
  ) =>
    migrate(plan, await storage.readLegacy(uid), {
      ownBudget: owner === uid,
      now,
      by: uid,
    }) ?? plan;

  /**
   * Sends what this phone still holds, in one atomic step. Returns the
   * plan afterwards and whether unsent changes had to be dropped.
   */
  const settle = async (uid: string, owner: string, now: Date) => {
    const before = await cacheOf(owner);
    const legacy = await storage.readLegacy(uid);
    let dropped = false;
    const plan = await storage.commit(owner, (current) => {
      let next = current;
      dropped = false;
      if (before.pending.length > 0) {
        if (current.rev === before.baseRev) {
          next = applyEdits(next, before.pending, uid);
        } else {
          dropped = true;
        }
      }
      next =
        migrate(next, legacy, { ownBudget: owner === uid, now, by: uid }) ?? next;
      if (next.incomeFrom === null) {
        // From here on, repeating income counts once it is confirmed.
        next = { ...next, incomeFrom: SERVER_NOW, rev: next.rev + 1 };
      }
      return next === current ? null : next;
    });
    // From here on, a finished month's leftover beyond its kept saving stays
    // available as rollover (README D3, §10). Set once, at the server's time,
    // in a step of its own: if the budget cannot take it (a database whose
    // rules do not know it yet), everything else above still stands, and
    // the figures keep the legacy rule until it is set.
    let settled = plan;
    if (settled.rolloverFrom === undefined || settled.rolloverFrom === null) {
      try {
        settled = await storage.commit(owner, (current) =>
          current.rolloverFrom === undefined || current.rolloverFrom === null
            ? { ...current, rolloverFrom: SERVER_NOW, rev: current.rev + 1 }
            : null
        );
      } catch {
        // Not taken: tried again next time.
      }
    }
    await serially(async () => {
      // Changes made on this phone while that was going on stay unsent.
      const latest = await cacheOf(owner);
      const added = latest.pending.slice(before.pending.length);
      await storage.writeCache(owner, {
        plan: settled,
        pending: added,
        baseRev: settled.rev,
      });
    });
    if (owner === uid && (legacy.goal !== null || legacy.carry !== null)) {
      // The budget has them now (or had newer ones): the old copies go.
      await storage.removeLegacy(uid);
    }
    return { plan: shown(await cacheOf(owner), uid), conflict: dropped };
  };

  /**
   * The plan of the budget of `owner`, for the person `uid` (the owner, or
   * a partner on it). Also sends this phone's unsent changes and moves
   * settings kept only on this phone into the budget.
   */
  const load = async (
    uid: string,
    owner: string,
    now: Date = new Date()
  ): Promise<PlanResult> => {
    if (!uid || !owner) {
      return { plan: EMPTY_PLAN, conflict: false, online: false };
    }
    try {
      return { ...(await settle(uid, owner, now)), online: true };
    } catch {
      return {
        plan: await withLegacy(shown(await cacheOf(owner), uid), uid, owner, now),
        conflict: false,
        online: false,
      };
    }
  };

  /**
   * A plan that arrived from the database on its own (someone changed it):
   * kept as the phone's copy, under this phone's unsent changes.
   */
  const receive = (
    uid: string,
    owner: string,
    remote: BudgetPlan
  ): Promise<BudgetPlan> =>
    serially(async () => {
      const cache = await cacheOf(owner);
      if (remote.rev < cache.plan.rev) return shown(cache, uid);
      const next = { ...cache, plan: remote };
      await storage.writeCache(owner, next);
      return shown(next, uid);
    });

  /**
   * The plan as last known, without sending or moving anything: for work
   * done in the background (reminders).
   */
  const read = async (
    uid: string,
    owner: string,
    now: Date = new Date()
  ): Promise<BudgetPlan> => {
    if (!uid || !owner) return EMPTY_PLAN;
    let cache = await cacheOf(owner);
    try {
      cache = { ...cache, plan: await storage.fetchRemote(owner) };
    } catch {
      // Offline: the phone's copy.
    }
    return withLegacy(shown(cache, uid), uid, owner, now);
  };

  /**
   * Makes a change. Connected, it is applied to the budget as it is now.
   * Otherwise it is kept on the phone and sent later, provided nobody has
   * changed the plan by then.
   */
  const save = async (
    uid: string,
    owner: string,
    edit: PlanEdit,
    now: Date = new Date()
  ): Promise<PlanResult> => {
    const waiting = await cacheOf(owner);
    if (waiting.pending.length === 0) {
      try {
        const plan = await storage.commit(owner, (current) =>
          applyEdits(current, [edit], uid)
        );
        const cache = await serially(async () => {
          const latest = await cacheOf(owner);
          const next = { ...latest, plan, baseRev: plan.rev };
          await storage.writeCache(owner, next);
          return next;
        });
        return { plan: shown(cache, uid), conflict: false, online: true };
      } catch {
        // Not reachable: kept below.
      }
    }
    // Unsent changes go in order, behind any already waiting.
    const cache = await serially(async () => {
      const latest = await cacheOf(owner);
      const next = {
        ...latest,
        pending: [...latest.pending, edit],
        baseRev: latest.pending.length > 0 ? latest.baseRev : latest.plan.rev,
      };
      await storage.writeCache(owner, next);
      return next;
    });
    if (waiting.pending.length > 0) {
      // Earlier changes were waiting: try to send them all now.
      try {
        return { ...(await settle(uid, owner, now)), online: true };
      } catch {
        // Still not reachable.
      }
    }
    return { plan: shown(cache, uid), conflict: false, online: false };
  };

  /** Erases the plan (Reset all data): in the budget and on this phone. */
  const clear = async (uid: string, owner: string) => {
    await serially(() => storage.clearCache(owner));
    await storage.removeLegacy(uid);
    await storage.clearRemote(owner);
  };

  /**
   * Stores the budget's currency (README §2.1, D11), so a partner's phone
   * shows and rounds in the same unit. It only relabels amounts. Sent on
   * its own, like rolloverFrom, and never queued: a database whose rules
   * do not know the field yet refuses it without holding up the saving
   * changes behind it. Returns the plan afterwards, or null when not sent.
   */
  const setCurrency = async (
    owner: string,
    code: string
  ): Promise<BudgetPlan | null> => {
    if (!owner || !cleanCurrency(code)) return null;
    try {
      const plan = await storage.commit(owner, (current) =>
        current.currency === code ? null : { ...current, currency: code, rev: current.rev + 1 }
      );
      await serially(async () => {
        const latest = await cacheOf(owner);
        // Only when nothing else is waiting on the old revision.
        if (latest.pending.length === 0) {
          await storage.writeCache(owner, { ...latest, plan, baseRev: plan.rev });
        }
      });
      return plan;
    } catch {
      return null;
    }
  };

  /**
   * One atomic change worked out from the plan as the database has it at
   * that moment (`change` returns the plan to store, or null for none), sent
   * on its own and never queued, like setCurrency: the migration steps
   * (services/migrations, README §10.6) add their fields this way, each
   * only where it is still absent, so two phones running them at once write
   * them once. Returns the plan afterwards, or null when not sent.
   */
  const commitChange = async (
    owner: string,
    change: (current: BudgetPlan) => BudgetPlan | null
  ): Promise<BudgetPlan | null> => {
    if (!owner) return null;
    try {
      const plan = await storage.commit(owner, change);
      await serially(async () => {
        const latest = await cacheOf(owner);
        if (latest.pending.length === 0) {
          await storage.writeCache(owner, { ...latest, plan, baseRev: plan.rev });
        }
      });
      return plan;
    } catch {
      return null;
    }
  };

  return { load, read, receive, save, clear, setCurrency, commitChange };
};
