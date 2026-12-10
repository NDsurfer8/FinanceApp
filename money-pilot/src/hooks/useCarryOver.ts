import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import { SAMPLE_BUDGET } from "../dev/sampleBudget";

// Carry-over (rollover) is on unless switched off in Settings. When on, the
// value is the first month whose leftover counts, as year * 12 + month: the
// month before it was switched on, or for someone who never touched the
// switch, the month before they first opened the app with it. Earlier
// history is left out on purpose, so old months that were never fully
// tracked cannot distort today's numbers.
let startMonth: number | null = null;
let loadedFor: string | null = null;
const listeners = new Set<() => void>();

const setStart = (value: number | null) => {
  startMonth = value;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const storageKey = (userId: string) => `carry_over_from_${userId}`;
// Stored when it is switched off, to tell that apart from "never chosen".
const OFF = "off";

const lastMonth = () => {
  const now = new Date();
  return now.getFullYear() * 12 + now.getMonth() - 1;
};

/** The Settings switch for carrying leftover money into the next month. */
export const useCarryOverSetting = () => {
  const { user } = useAuth();
  const userId = user?.uid;
  const start = useSyncExternalStore(subscribe, () => startMonth);

  useEffect(() => {
    if (!userId || loadedFor === userId) return;
    loadedFor = userId;
    // The development sample budget keeps its own setting, in memory: the
    // real one saved on this device is neither read nor changed.
    if (SAMPLE_BUDGET) {
      setStart(lastMonth());
      return;
    }
    AsyncStorage.getItem(storageKey(userId))
      .then((stored) => {
        if (stored === OFF) {
          setStart(null);
          return;
        }
        const saved = stored ? parseInt(stored, 10) || null : null;
        if (saved !== null) {
          setStart(saved);
          return;
        }
        // Never chosen: on by default, counting from last month. Saved, so
        // the starting month stays the same from here on.
        const start = lastMonth();
        setStart(start);
        AsyncStorage.setItem(storageKey(userId), String(start)).catch(() => {});
      })
      .catch(() => setStart(lastMonth()));
  }, [userId]);

  const toggleCarryOver = useCallback(() => {
    const next = startMonth === null ? lastMonth() : null;
    setStart(next);
    if (userId && !SAMPLE_BUDGET) {
      AsyncStorage.setItem(
        storageKey(userId),
        next === null ? OFF : String(next)
      ).catch(() => {});
    }
  }, [userId]);

  /** Moves the month carry-over counts from, dropping everything before. */
  const setCarryStart = useCallback(
    (value: number) => {
      setStart(value);
      if (userId && !SAMPLE_BUDGET) {
        AsyncStorage.setItem(storageKey(userId), String(value)).catch(() => {});
      }
    },
    [userId]
  );

  return {
    carryOver: start !== null,
    carryStart: start,
    toggleCarryOver,
    setCarryStart,
  };
};

export { carryInto } from "../services/savings";
import { carryInto } from "../services/savings";

export const useCarryInto = (month: Date): number => {
  const { carryStart } = useCarryOverSetting();
  const { transactions, recurringTransactions } = useData();
  const target = month.getFullYear() * 12 + month.getMonth();
  // A month becomes savings when it ends, so the figure is worked out
  // again when the calendar month changes while the app stays open.
  const now = new Date();
  const thisMonth = now.getFullYear() * 12 + now.getMonth();

  return useMemo(
    () => carryInto(transactions, recurringTransactions, carryStart, target),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [carryStart, target, transactions, recurringTransactions, thisMonth]
  );
};
