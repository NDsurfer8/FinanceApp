import { useCallback, useEffect, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "./useAuth";

// One shared value so the Settings switch updates every screen at once.
let enabled = false;
let loadedFor: string | null = null;
const listeners = new Set<() => void>();

const setEnabled = (value: boolean) => {
  enabled = value;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const storageKey = (userId: string) => `show_calories_${userId}`;

/**
 * Whether to estimate and show calories for food logged with Quick add.
 * Off unless the person turns it on in Settings.
 */
export const useCaloriesSetting = () => {
  const { user } = useAuth();
  const userId = user?.uid;
  const showCalories = useSyncExternalStore(subscribe, () => enabled);

  useEffect(() => {
    if (!userId || loadedFor === userId) return;
    loadedFor = userId;
    AsyncStorage.getItem(storageKey(userId))
      .then((stored) => setEnabled(stored === "true"))
      .catch(() => setEnabled(false));
  }, [userId]);

  const toggleCalories = useCallback(() => {
    const next = !enabled;
    setEnabled(next);
    if (userId) {
      AsyncStorage.setItem(storageKey(userId), String(next)).catch(() => {});
    }
  }, [userId]);

  return { showCalories, toggleCalories };
};
