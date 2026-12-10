import { useCallback, useEffect, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "./useAuth";
import { SAMPLE_BUDGET, SAMPLE_GOAL } from "../dev/sampleBudget";

// The amount the user wants to keep back every month. Zero means no goal.
// It is set aside before the daily number is worked out, the same way bills
// are, so saving happens first instead of being whatever is left.
let amount = 0;
let loadedFor: string | null = null;
const listeners = new Set<() => void>();

const setAmount = (value: number) => {
  amount = value;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const storageKey = (userId: string) => `savings_goal_${userId}`;

export const useSavingsGoal = () => {
  const { user } = useAuth();
  const userId = user?.uid;
  const goal = useSyncExternalStore(subscribe, () => amount);

  useEffect(() => {
    if (!userId || loadedFor === userId) return;
    loadedFor = userId;
    // The development sample budget comes with its own monthly saving,
    // kept in memory: the real one saved on this device is neither read
    // nor changed.
    if (SAMPLE_BUDGET) {
      setAmount(SAMPLE_GOAL);
      return;
    }
    AsyncStorage.getItem(storageKey(userId))
      .then((stored) => setAmount(stored ? parseFloat(stored) || 0 : 0))
      .catch(() => setAmount(0));
  }, [userId]);

  const setGoal = useCallback(
    (value: number) => {
      const next = value > 0 ? value : 0;
      setAmount(next);
      if (userId && !SAMPLE_BUDGET) {
        const write =
          next === 0
            ? AsyncStorage.removeItem(storageKey(userId))
            : AsyncStorage.setItem(storageKey(userId), String(next));
        write.catch(() => {});
      }
    },
    [userId]
  );

  return { goal, setGoal };
};
