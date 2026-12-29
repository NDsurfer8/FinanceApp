import { useSyncExternalStore } from "react";
import { User } from "firebase/auth";
import { onAuthStateChange, getCurrentUser } from "../services/auth";

export interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
}

// One copy of who is signed in for the whole app. Every screen reads this
// same copy, so when the account changes (a guest signing in to an account
// they already have, say) they all see it in the same moment: none goes on
// working for the old account while another has moved on.
let state: AuthState = { user: getCurrentUser(), loading: true, error: null };
const listeners = new Set<() => void>();
const set = (next: AuthState) => {
  state = next;
  listeners.forEach((listener) => listener());
};

// Account problems that really mean the person must sign in again. Anything
// else, being offline above all, leaves them signed in: Firebase keeps the
// session on the phone, and the app works offline from what it has saved.
const SIGNED_OUT = new Set([
  "auth/user-disabled",
  "auth/user-not-found",
  "auth/user-token-expired",
  "auth/invalid-user-token",
]);

let started = false;
const start = () => {
  if (started) return;
  started = true;
  onAuthStateChange((user) => {
    set({ user, loading: false, error: null });
    if (!user) return;
    // Checked in the background: the person is shown as signed in at once.
    // Only an account that is really gone or disabled signs them out.
    user.getIdToken(true).catch((error: any) => {
      if (SIGNED_OUT.has(error?.code) && state.user?.uid === user.uid) {
        set({ user: null, loading: false, error: "Session expired. Please sign in again." });
      }
    });
  });
};

const subscribe = (listener: () => void) => {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const read = () => state;

export const useAuth = () => {
  const authState = useSyncExternalStore(subscribe, read, read);
  return {
    user: authState.user,
    loading: authState.loading,
    error: authState.error,
    setError: (error: string) => set({ ...state, error }),
    clearError: () => set({ ...state, error: null }),
    isAuthenticated: !!authState.user,
  };
};
