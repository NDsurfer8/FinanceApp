import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

// The Geek's tips around the app (the savings jar, adding to it, updating
// the balance) can each be closed with their ×. Which are closed is kept on
// this phone; "Show the Geek's tips again" in Settings brings them all back.
// One shared list, so closing or restoring shows everywhere at once.

const KEY = "geekTipsHidden";
let hidden: Set<string> | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

const load = () => {
  if (hidden) return Promise.resolve();
  return AsyncStorage.getItem(KEY)
    .then((saved) => {
      const list = saved ? JSON.parse(saved) : [];
      hidden = new Set(Array.isArray(list) ? list.filter((id) => typeof id === "string") : []);
    })
    .catch(() => {
      hidden = new Set();
    })
    .finally(changed);
};

const save = () => {
  AsyncStorage.setItem(KEY, JSON.stringify([...(hidden ?? [])])).catch(() => {});
  changed();
};

/** Closes one tip for good (until shown again from Settings). */
export const hideGeekTip = (id: string) => {
  hidden = new Set(hidden ?? []);
  hidden.add(id);
  save();
};

/** Brings every closed tip back. */
export const showGeekTipsAgain = () => {
  hidden = new Set();
  save();
};

/**
 * Whether the tip `id` is to be shown. While the list is still loading it
 * is not, so a closed tip never flashes up first.
 */
export const useGeekTip = (id: string | undefined) => {
  const [, render] = useState(0);
  useEffect(() => {
    const listener = () => render((count) => count + 1);
    listeners.add(listener);
    load();
    return () => {
      listeners.delete(listener);
    };
  }, []);
  if (!id) return true;
  return !!hidden && !hidden.has(id);
};
