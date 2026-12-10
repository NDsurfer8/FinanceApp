import { useSyncExternalStore } from "react";
import { isGuest, onAccountChange } from "../services/guest";

/** True while the app is being used without an account. */
export const useIsGuest = () =>
  useSyncExternalStore(onAccountChange, isGuest, isGuest);
