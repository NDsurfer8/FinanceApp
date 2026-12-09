import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import { summarizeMonth, toCents } from "./useMonthData";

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
// A safety limit only (50 years); savings never drop out of the total.
const MAX_MONTHS = 600;

/** The Settings switch for carrying leftover money into the next month. */
export const useCarryOverSetting = () => {
  const { user } = useAuth();
  const userId = user?.uid;
  const start = useSyncExternalStore(subscribe, () => startMonth);

  useEffect(() => {
    if (!userId || loadedFor === userId) return;
    loadedFor = userId;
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
    if (userId) {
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
      if (userId) {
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

/**
 * What earlier months left over (or overspent, as a negative amount) that
 * rolls into the month numbered `target` (year * 12 + month). Zero when
 * carry-over is off.
 */
export const carryInto = (
  transactions: any[],
  recurringTransactions: any[],
  carryStart: number | null,
  target: number
): number => {
  if (carryStart === null || target <= carryStart) return 0;
  let total = 0;
  const first = Math.max(carryStart, target - MAX_MONTHS);
  const now = new Date();
  const thisMonth = now.getFullYear() * 12 + now.getMonth();
  for (let value = first; value < target; value++) {
    const { income, expenses, totalIncome, totalExpenses } = summarizeMonth(
      transactions,
      recurringTransactions,
      Math.floor(value / 12),
      value % 12
    );
    // A past month in which nothing was ever entered or ticked was not
    // being tracked. Its repeating income and bills are only expectations,
    // so it adds nothing: savings are never made up from guesses.
    const tracked = [...income, ...expenses].some((tx) => !tx.isProjected);
    if (value < thisMonth && !tracked) continue;
    total += totalIncome - totalExpenses;
  }
  return toCents(total);
};

export const useCarryInto = (month: Date): number => {
  const { carryStart } = useCarryOverSetting();
  const { transactions, recurringTransactions } = useData();
  const target = month.getFullYear() * 12 + month.getMonth();

  return useMemo(
    () => carryInto(transactions, recurringTransactions, carryStart, target),
    [carryStart, target, transactions, recurringTransactions]
  );
};
