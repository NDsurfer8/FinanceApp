// How the monthly saving is kept in step between this phone and the
// budget. The storage itself is handed in (see savingsPlanSync.ts for the
// real one), so this can be run in tests with several phones and one
// database.
//
// The phone keeps a copy of the plan, so the saving is known offline, and a
// list of its own changes not yet confirmed. Those are sent the next time
// the plan is loaded, unless a later change was made elsewhere meanwhile.
import type { PlanChange, SavingsPlan } from "./savingsPlan";
import {
  MIGRATED_AT,
  changeFrom,
  mergePlans,
  migrationOf,
  monthIndexOf,
  withChange,
} from "./savingsPlan";

/** Where a phone keeps its copy of the plan of the budget of `owner`. */
export const planCacheKey = (owner: string) => `savings_plan_${owner}`;

export interface PlanCache {
  plan: SavingsPlan;
  /** This phone's changes the budget does not have yet. */
  pending: SavingsPlan;
}

export interface PlanStorage {
  /** The phone's copy for the budget of `owner`. */
  readCache(owner: string): Promise<PlanCache>;
  writeCache(owner: string, cache: PlanCache): Promise<void>;
  clearCache(owner: string): Promise<void>;
  /** The single amount older versions kept on the phone, per person. */
  readLegacy(uid: string): Promise<number | null>;
  removeLegacy(uid: string): Promise<void>;
  /** The budget's plan. Throws when it cannot be reached. */
  fetchRemote(owner: string): Promise<SavingsPlan>;
  /** Writes changes to the budget. Throws when it cannot be reached. */
  send(owner: string, changes: SavingsPlan): Promise<void>;
  clearRemote(owner: string): Promise<void>;
}

export const createPlanStore = (storage: PlanStorage) => {
  // Changes to the copy on this phone are made one at a time.
  let queue: Promise<unknown> = Promise.resolve();
  const serially = <T,>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work, work);
    queue = run.catch(() => {});
    return run;
  };

  /** Takes the sent changes off the list still to send. */
  const markSent = (owner: string, sent: SavingsPlan) =>
    serially(async () => {
      const cache = await storage.readCache(owner);
      const pending = { ...cache.pending };
      for (const [key, change] of Object.entries(sent)) {
        if (pending[key] && pending[key].updatedAt <= change.updatedAt) {
          delete pending[key];
        }
      }
      await storage.writeCache(owner, { ...cache, pending });
    });

  /** What the phone knows when the budget cannot be reached. */
  const offline = async (uid: string, owner: string, now: Date) => {
    const cache = await storage.readCache(owner);
    const known = mergePlans(cache.plan, cache.pending).merged;
    if (Object.keys(known).length > 0 || owner !== uid) return known;
    // Not loaded on this phone since updating: the amount it had before,
    // shown but not stored, so it is moved properly once online.
    const legacy = await storage.readLegacy(uid);
    return legacy !== null && legacy > 0
      ? withChange(
          {},
          String(monthIndexOf(now) - 1),
          changeFrom(monthIndexOf(now) - 1, legacy, MIGRATED_AT, uid).change
        )
      : known;
  };

  /**
   * The plan of the budget of `owner`, for the person `uid` (the owner, or
   * a partner on it). Also sends this phone's unsent changes, and moves a
   * saving kept only on this phone into the budget (see migrationOf).
   */
  const load = async (
    uid: string,
    owner: string,
    now: Date = new Date()
  ): Promise<SavingsPlan> => {
    if (!uid || !owner) return {};
    let remote: SavingsPlan;
    try {
      remote = await storage.fetchRemote(owner);
    } catch {
      return offline(uid, owner, now);
    }

    const cache = await storage.readCache(owner);
    const { merged, toSend } = mergePlans(remote, cache.pending);
    let plan = merged;
    const ownBudget = owner === uid;
    const legacy = ownBudget ? await storage.readLegacy(uid) : null;
    const moved = migrationOf({
      remote: merged,
      legacyAmount: legacy,
      ownBudget,
      now,
      by: uid,
    });
    if (moved) {
      plan = withChange(plan, moved.key, moved.change);
      toSend[moved.key] = moved.change;
    }

    await serially(async () => {
      // Changes made on this phone while the budget was being read stay.
      const latest = await storage.readCache(owner);
      const again = mergePlans(plan, latest.pending);
      plan = again.merged;
      await storage.writeCache(owner, {
        plan,
        pending: { ...toSend, ...again.toSend },
      });
    });

    if (Object.keys(toSend).length > 0) {
      try {
        await storage.send(owner, toSend);
        await markSent(owner, toSend);
      } catch {
        // Kept as unsent (and the old amount where it was): tried again
        // next time.
        return plan;
      }
    }
    // The old copy is no longer needed once the budget has a plan.
    if (legacy !== null && Object.keys(plan).length > 0) {
      await storage.removeLegacy(uid);
    }
    return plan;
  };

  /**
   * The plan as last known, without sending or moving anything: for work
   * done in the background (reminders).
   */
  const read = async (
    uid: string,
    owner: string,
    now: Date = new Date()
  ): Promise<SavingsPlan> => {
    if (!uid || !owner) return {};
    try {
      const remote = await storage.fetchRemote(owner);
      const cache = await storage.readCache(owner);
      const known = mergePlans(remote, cache.pending).merged;
      return Object.keys(known).length > 0 ? known : offline(uid, owner, now);
    } catch {
      return offline(uid, owner, now);
    }
  };

  /**
   * Saves `amount` a month from the month `month` (year * 12 + month) on.
   * Kept on the phone first, so it holds offline; `synced` says whether
   * the budget has it yet.
   */
  const save = async (
    uid: string,
    owner: string,
    month: number,
    amount: number,
    at: number
  ): Promise<{ key: string; change: PlanChange; synced: boolean }> => {
    const { key, change } = changeFrom(month, amount, at, uid);
    await serially(async () => {
      const cache = await storage.readCache(owner);
      await storage.writeCache(owner, {
        plan: withChange(cache.plan, key, change),
        pending: withChange(cache.pending, key, change),
      });
    });
    try {
      await storage.send(owner, { [key]: change });
      await markSent(owner, { [key]: change });
      return { key, change, synced: true };
    } catch {
      return { key, change, synced: false };
    }
  };

  /** Erases the plan (Reset all data): in the budget and on this phone. */
  const clear = async (uid: string, owner: string) => {
    await serially(() => storage.clearCache(owner));
    await storage.removeLegacy(uid);
    await storage.clearRemote(owner);
  };

  return { load, read, save, clear };
};
