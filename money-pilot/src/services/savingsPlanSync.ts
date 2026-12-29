// Keeping the budget's plan with the budget (see savingsPlan.ts for what
// it holds and savingsPlanStore.ts for how phone and budget are kept in
// step). It lives with the rest of the budget, so a partner on a shared
// budget has the same one, and it survives a new phone, reinstalling and
// signing back in:
//
//   users/{budget owner}/budgetPlan:
//     { rev, base, saving: { {month}: { amount (encrypted), seq, by } },
//       carry, incomeFrom, rolloverFrom, currency }
//
// `base` is the revision a write was worked out from. The database rules
// accept a write only when `base` is the revision stored at that moment,
// so two phones can never both replace the same plan: the second is
// refused, reads the plan again and applies its change on top.
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  get,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
} from "firebase/database";
import { db } from "./firebase";
import { budgetUid } from "./sharedBudget";
import { SAMPLE_BUDGET, SAMPLE_GOAL } from "../dev/sampleBudget";
import type { BudgetPlan, PlanEdit } from "./savingsPlan";
import {
  EMPTY_PLAN,
  SERVER_NOW,
  applyEdits,
  cleanPlan,
  monthIndexOf,
  rolloverFromOf,
  expectedIncomeOnOf,
  setExpectedIncomeOn,
  setRolloverFrom,
} from "./savingsPlan";
import {
  createPlanStore,
  oldPlanCacheKey,
  planCacheKey,
} from "./savingsPlanStore";
import type { PlanResult, PlanStorage } from "./savingsPlanStore";

const remotePath = (owner: string) => `users/${owner}/budgetPlan`;
/** Where versions before this one kept these, per person, on the phone. */
const legacyGoalKey = (uid: string) => `savings_goal_${uid}`;
const legacyCarryKey = (uid: string) => `carry_over_from_${uid}`;

const REMOTE_TIMEOUT_MS = 6000;
const COMMIT_TRIES = 5;

const withTimeout = <T,>(promise: Promise<T>): Promise<T> =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), REMOTE_TIMEOUT_MS)
    ),
  ]);

const isDenied = (error: any) =>
  /permission[_ ]denied/i.test(String(error?.code || error?.message || ""));

/** The plan as stored, amounts decrypted. */
const decode = async (value: any): Promise<BudgetPlan> => {
  if (!value || typeof value !== "object") return EMPTY_PLAN;
  const { decryptValue } = await import("./encryption");
  const saving: Record<string, any> = {};
  await Promise.all(
    Object.entries(value.saving ?? {}).map(async ([key, stored]: [string, any]) => {
      const decrypted = await decryptValue(stored?.amount);
      // An entry that cannot be read (another key, damaged) is left out
      // rather than guessed.
      if (typeof decrypted !== "number") return;
      saving[key] = { ...stored, amount: decrypted };
    })
  );
  return cleanPlan({ ...value, saving });
};

const encode = async (plan: BudgetPlan, base: number) => {
  const { encryptValue } = await import("./encryption");
  const saving: Record<string, any> = {};
  for (const [key, change] of Object.entries(plan.saving)) {
    saving[key] = {
      amount: await encryptValue(change.amount),
      seq: change.seq,
      ...(change.by ? { by: change.by } : {}),
    };
  }
  return {
    schema: 1,
    rev: plan.rev,
    base,
    saving,
    ...(plan.carry !== null ? { carry: plan.carry } : {}),
    ...(plan.incomeFrom !== null
      ? {
          incomeFrom:
            plan.incomeFrom === SERVER_NOW ? serverTimestamp() : plan.incomeFrom,
        }
      : {}),
    ...(typeof plan.rolloverFrom === "number"
      ? {
          rolloverFrom:
            plan.rolloverFrom === SERVER_NOW ? serverTimestamp() : plan.rolloverFrom,
        }
      : {}),
    ...(plan.currency ? { currency: plan.currency } : {}),
    // P-5: kept on every write once set (sent first on its own, see
    // setExpectedIncome: a database whose rules do not know it refuses it).
    ...(typeof plan.expectedIncomeOn === "number" && plan.expectedIncomeOn > 0
      ? { expectedIncomeOn: plan.expectedIncomeOn }
      : {}),
    // README §11 (D20): kept on every write once set, so no later write
    // drops them (the database also refuses one that would).
    ...(typeof plan.rulesVersion === "number" ? { rulesVersion: plan.rulesVersion } : {}),
    ...(plan.legacy
      ? {
          legacy: {
            net: plan.legacy.net,
            moved: plan.legacy.moved,
            ...(plan.legacy.carryStart !== null ? { carryStart: plan.legacy.carryStart } : {}),
            through: plan.legacy.through,
            at: plan.legacy.at === SERVER_NOW ? serverTimestamp() : plan.legacy.at,
          },
        }
      : {}),
  };
};

/**
 * Every plan read from here also sets from when the figures split a month's
 * result into kept saving and rollover (savingsPlan.setRolloverFrom), as
 * incomeFrom sets when income waits to be confirmed: reminders and widgets
 * that run before any screen get the same rule.
 */
const noted = (plan: BudgetPlan): BudgetPlan => {
  setRolloverFrom(rolloverFromOf(plan));
  setExpectedIncomeOn(expectedIncomeOnOf(plan));
  return plan;
};

const fetchRemote = async (owner: string) =>
  decode((await withTimeout(get(ref(db, remotePath(owner))))).val());

const storage: PlanStorage = {
  readCache: async (owner) => {
    try {
      const stored = await AsyncStorage.getItem(planCacheKey(owner));
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  },
  writeCache: async (owner, cache) => {
    await AsyncStorage.setItem(planCacheKey(owner), JSON.stringify(cache)).catch(
      () => {}
    );
  },
  clearCache: async (owner) => {
    await AsyncStorage.multiRemove([
      planCacheKey(owner),
      oldPlanCacheKey(owner),
    ]).catch(() => {});
  },
  readLegacy: async (uid) => {
    try {
      const [goal, carry] = await Promise.all([
        AsyncStorage.getItem(legacyGoalKey(uid)),
        AsyncStorage.getItem(legacyCarryKey(uid)),
      ]);
      const amount = goal === null ? NaN : parseFloat(goal);
      const start = carry === null ? NaN : parseInt(carry, 10);
      return {
        goal: Number.isFinite(amount) ? amount : null,
        carry: carry === "off" ? "off" : start > 0 ? start : null,
      };
    } catch {
      return { goal: null, carry: null };
    }
  },
  removeLegacy: async (uid) => {
    await AsyncStorage.multiRemove([
      legacyGoalKey(uid),
      legacyCarryKey(uid),
    ]).catch(() => {});
  },
  fetchRemote,
  commit: async (owner, change) => {
    // Reading first also means nothing is written while offline (a write
    // made offline would be held by Firebase and sent whenever it could).
    let current = await fetchRemote(owner);
    for (let attempt = 0; ; attempt++) {
      const next = change(current);
      if (!next) return current;
      try {
        await withTimeout(
          set(ref(db, remotePath(owner)), await encode(next, current.rev))
        );
        return await fetchRemote(owner);
      } catch (error) {
        if (!isDenied(error) || attempt + 1 >= COMMIT_TRIES) throw error;
        // Refused. When someone else changed the plan in between (its
        // revision moved), again, on top of theirs. When nothing changed,
        // the rules refuse this change itself (a database whose rules do
        // not know a field yet): trying again would be refused again, so
        // stop at the first refusal (it is tried again on a later load).
        const latest = await fetchRemote(owner);
        if (latest.rev === current.rev) throw error;
        current = latest;
      }
    }
  },
  clearRemote: async (owner) => {
    await remove(ref(db, remotePath(owner)));
  },
};

const store = createPlanStore(storage);

const samplePlan = (): BudgetPlan => {
  const month = monthIndexOf(new Date()) - 1;
  return {
    ...applyEdits(EMPTY_PLAN, [{ kind: "saving", month, amount: SAMPLE_GOAL }]),
    carry: month,
    // The sample is a new budget: the D3 rule from its first month.
    rolloverFrom: new Date(Math.floor(month / 12), month % 12, 1).getTime(),
  };
};
let sample: BudgetPlan | null = null;

/**
 * The budget's plan, for the person `uid` (on their own budget or a
 * partner's). Offline, the phone's copy is used.
 */
export const loadBudgetPlan = async (uid: string): Promise<PlanResult> => {
  const result = SAMPLE_BUDGET
    ? { plan: (sample ??= samplePlan()), conflict: false, online: true }
    : await store.load(uid, budgetUid(uid));
  noted(result.plan);
  return result;
};

/** The plan as last known, without sending anything (for reminders). */
export const readBudgetPlan = async (uid: string): Promise<BudgetPlan> =>
  noted(SAMPLE_BUDGET ? (sample ??= samplePlan()) : await store.read(uid, budgetUid(uid)));

/** Makes one change to the plan. */
export const saveBudgetPlanEdit = async (
  uid: string,
  edit: PlanEdit
): Promise<PlanResult> => {
  if (SAMPLE_BUDGET) {
    sample = applyEdits((sample ??= samplePlan()), [edit], uid);
    return { plan: noted(sample), conflict: false, online: true };
  }
  const result = await store.save(uid, budgetUid(uid), edit);
  noted(result.plan);
  return result;
};

/**
 * Stores the budget's currency (README §2.1, D11): every phone on the
 * budget then shows and rounds in it. Relabels only. Returns the plan
 * afterwards, or null when it could not be stored (offline, or a database
 * whose rules do not take it yet); the phone keeps its own choice then.
 */
export const saveBudgetCurrency = async (
  uid: string,
  code: string
): Promise<BudgetPlan | null> => {
  if (SAMPLE_BUDGET) {
    sample = { ...(sample ??= samplePlan()), currency: code };
    return noted(sample);
  }
  const plan = await store.setCurrency(budgetUid(uid), code);
  return plan ? noted(plan) : null;
};

/**
 * One atomic change to the budget's plan, worked out from the plan as the
 * database has it (see savingsPlanStore.commitChange): for the migration
 * steps (services/migrationsSync). Returns the plan afterwards, or null when
 * it could not be stored (offline, or refused).
 */
export const commitBudgetPlanChange = async (
  uid: string,
  change: (current: BudgetPlan) => BudgetPlan | null
): Promise<BudgetPlan | null> => {
  if (SAMPLE_BUDGET) return null;
  const plan = await store.commitChange(budgetUid(uid), change);
  return plan ? noted(plan) : null;
};

/**
 * Tells `listener` whenever the budget's plan changes in the database (a
 * partner, or another phone). Returns the function that stops it.
 */
export const watchBudgetPlan = (
  uid: string,
  listener: (plan: BudgetPlan) => void
): (() => void) => {
  if (SAMPLE_BUDGET) return () => {};
  const owner = budgetUid(uid);
  if (!owner) return () => {};
  let stopped = false;
  const stop = onValue(
    ref(db, remotePath(owner)),
    (snapshot) => {
      decode(snapshot.val())
        .then((remote) => store.receive(uid, owner, remote))
        .then((plan) => {
          if (!stopped) listener(noted(plan));
        })
        .catch(() => {});
    },
    () => {
      // Not allowed (sharing ended) or cut off: the next load sorts it out.
    }
  );
  return () => {
    stopped = true;
    stop();
  };
};

/** Erases the plan (Reset all data): in the budget and on this phone. */
export const clearBudgetPlan = async (uid: string) => {
  if (SAMPLE_BUDGET) {
    sample = null;
    return;
  }
  await store.clear(uid, budgetUid(uid));
};

/** Forgets this phone's copies for an account being deleted. */
export const forgetBudgetPlan = async (uid: string) => {
  await AsyncStorage.multiRemove([
    planCacheKey(uid),
    oldPlanCacheKey(uid),
    legacyGoalKey(uid),
    legacyCarryKey(uid),
  ]).catch(() => {});
};
