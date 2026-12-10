// Keeping the monthly saving with the budget (see savingsPlan.ts for the
// rules and savingsPlanStore.ts for how phone and budget are kept in step).
// It lives with the rest of the budget, encrypted the same way, so a
// partner on a shared budget sees the same saving, and it survives a new
// phone, reinstalling and signing back in:
//
//   users/{budget owner}/savingsPlan/{month}: { amount (encrypted), updatedAt, by }
import AsyncStorage from "@react-native-async-storage/async-storage";
import { get, ref, remove, update } from "firebase/database";
import { db } from "./firebase";
import { budgetUid } from "./sharedBudget";
import { SAMPLE_BUDGET, SAMPLE_GOAL } from "../dev/sampleBudget";
import type { PlanChange, SavingsPlan } from "./savingsPlan";
import { changeFrom, monthIndexOf } from "./savingsPlan";
import { createPlanStore, planCacheKey } from "./savingsPlanStore";
import type { PlanCache, PlanStorage } from "./savingsPlanStore";

const remotePath = (owner: string) => `users/${owner}/savingsPlan`;
const cacheKey = planCacheKey;
/** Where versions before this one kept a single amount, per person. */
const legacyKey = (uid: string) => `savings_goal_${uid}`;

const storage: PlanStorage = {
  readCache: async (owner): Promise<PlanCache> => {
    try {
      const stored = await AsyncStorage.getItem(cacheKey(owner));
      const value = stored ? JSON.parse(stored) : null;
      const part = (name: "plan" | "pending") =>
        value?.[name] && typeof value[name] === "object" ? value[name] : {};
      return { plan: part("plan"), pending: part("pending") };
    } catch {
      return { plan: {}, pending: {} };
    }
  },
  writeCache: async (owner, cache) => {
    await AsyncStorage.setItem(cacheKey(owner), JSON.stringify(cache)).catch(
      () => {}
    );
  },
  clearCache: async (owner) => {
    await AsyncStorage.removeItem(cacheKey(owner)).catch(() => {});
  },
  readLegacy: async (uid) => {
    try {
      const stored = await AsyncStorage.getItem(legacyKey(uid));
      if (stored === null) return null;
      const amount = parseFloat(stored);
      return Number.isFinite(amount) ? amount : null;
    } catch {
      return null;
    }
  },
  removeLegacy: async (uid) => {
    await AsyncStorage.removeItem(legacyKey(uid)).catch(() => {});
  },
  // The plan as stored, amounts decrypted. An entry that cannot be read
  // (another key, damaged) is left out rather than guessed.
  fetchRemote: async (owner) => {
    const snapshot = await get(ref(db, remotePath(owner)));
    const value = snapshot.val();
    if (!value || typeof value !== "object") return {};
    const { decryptValue } = await import("./encryption");
    const plan: SavingsPlan = {};
    await Promise.all(
      Object.entries(value).map(async ([key, stored]: [string, any]) => {
        const decrypted = await decryptValue(stored?.amount);
        const amount = typeof decrypted === "number" ? decrypted : NaN;
        if (!Number.isFinite(amount) || !Number.isFinite(stored?.updatedAt)) {
          console.warn("Savings plan: an entry could not be read");
          return;
        }
        plan[key] = {
          amount,
          updatedAt: stored.updatedAt,
          ...(typeof stored.by === "string" ? { by: stored.by } : {}),
        };
      })
    );
    return plan;
  },
  send: async (owner, changes) => {
    const { encryptValue } = await import("./encryption");
    const writes: Record<string, any> = {};
    for (const [key, change] of Object.entries(changes)) {
      writes[key] = {
        amount: await encryptValue(change.amount),
        updatedAt: change.updatedAt,
        ...(change.by ? { by: change.by } : {}),
      };
    }
    await update(ref(db, remotePath(owner)), writes);
  },
  clearRemote: async (owner) => {
    await remove(ref(db, remotePath(owner)));
  },
};

const store = createPlanStore(storage);

const samplePlan = (): SavingsPlan => {
  const month = monthIndexOf(new Date()) - 1;
  return { [String(month)]: changeFrom(month, SAMPLE_GOAL, 1).change };
};

/**
 * The budget's plan, for the person `uid` (on their own budget or a
 * partner's). Offline, the phone's copy is used.
 */
export const loadSavingsPlan = async (uid: string): Promise<SavingsPlan> =>
  SAMPLE_BUDGET ? samplePlan() : store.load(uid, budgetUid(uid));

/** The plan as last known, without sending anything (for reminders). */
export const readSavingsPlan = async (uid: string): Promise<SavingsPlan> =>
  SAMPLE_BUDGET ? samplePlan() : store.read(uid, budgetUid(uid));

/** Saves `amount` a month from the month `month` (year * 12 + month) on. */
export const saveSavingsGoal = async (
  uid: string,
  month: number,
  amount: number,
  at = Date.now()
): Promise<{ key: string; change: PlanChange; synced: boolean }> => {
  if (SAMPLE_BUDGET) return { ...changeFrom(month, amount, at, uid), synced: true };
  return store.save(uid, budgetUid(uid), month, amount, at);
};

/** Erases the plan (Reset all data): in the budget and on this phone. */
export const clearSavingsPlan = async (uid: string) => {
  if (SAMPLE_BUDGET) return;
  await store.clear(uid, budgetUid(uid));
};

/** Forgets this phone's copies for an account being deleted. */
export const forgetSavingsPlan = async (uid: string) => {
  await AsyncStorage.multiRemove([cacheKey(uid), legacyKey(uid)]).catch(
    () => {}
  );
};
