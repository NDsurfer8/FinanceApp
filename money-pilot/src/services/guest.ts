// Using the app without an account.
//
// A guest is signed in with an anonymous account made silently on first
// launch, so everything else (saving, encryption, purchases) works exactly
// as it does for anyone. Creating an account later attaches an email or
// Apple ID to that same user, so nothing has to be moved. The one thing a
// guest cannot do is get their budget back after deleting the app or
// changing phones, which is what the account is for.
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onIdTokenChanged, signInAnonymously } from "firebase/auth";
import i18n from "../config/i18n";
import { app, auth } from "./firebase";
import { keysOfPerson } from "./localDataKeys";

export const isGuest = () => !!auth.currentUser?.isAnonymous;

export const continueAsGuest = async () => {
  await signInAnonymously(auth);
};

/**
 * Calls back whenever the signed-in user changes, including a guest
 * becoming a full account (which does not count as a sign-in).
 */
export const onAccountChange = (callback: () => void) =>
  onIdTokenChanged(auth, callback);

// Long enough for a system sign-in sheet to finish sliding away.
const SHEET_CLOSING_MS = 700;

/** The error thrown when a guest decides not to switch accounts. */
export const GUEST_KEPT = "auth/guest-kept";

/**
 * Signing in to an existing account from guest mode leaves the guest
 * budget behind: two budgets cannot be merged. Asks first.
 *
 * After Apple's or Google's own sheet (`afterSheet`), the question waits a
 * moment: asked while that sheet is still closing, iOS does not show it at
 * all, and the sign-in would then wait for an answer nobody can give.
 */
export const confirmLeaveGuest = (afterSheet = false): Promise<boolean> =>
  new Promise((resolve) => {
    const ask = () =>
      Alert.alert(
        i18n.t("guest.switch_title"),
        i18n.t("guest.switch_message"),
        [
          {
            text: i18n.t("common.cancel"),
            style: "cancel",
            onPress: () => resolve(false),
          },
          {
            text: i18n.t("guest.switch_confirm"),
            style: "destructive",
            onPress: () => resolve(true),
          },
        ],
        { cancelable: false }
      );
    if (afterSheet) setTimeout(ask, SHEET_CLOSING_MS);
    else ask();
  });

// ---------------------------------------------------------------------
// Leaving the guest behind
//
// A guest who signs in to an account they already have stops being the
// guest. Nobody can ever sign back in to that guest, so once the sign-in
// has worked, the guest and whatever it held are removed: nothing is left
// stored that no one can reach.

/** The guest about to be left, with what is needed to remove it later. */
export interface LeftGuest {
  uid: string;
  /** Proof of being the guest; still accepted after the switch. */
  token: string | null;
  /** Whether it holds any entries: `null` until looked up. */
  hasBudget: boolean | null;
}

const WAIT_MS = 4000;

const request = async (url: string, init?: RequestInit) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WAIT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const guestUrl = (guest: LeftGuest, query = "") =>
  `${app.options.databaseURL}/users/${guest.uid}.json?auth=${guest.token}${query}`;

/** Call before signing in: afterwards it is too late to ask who this was. */
export const guestToLeave = async (): Promise<LeftGuest | null> => {
  const user = auth.currentUser;
  if (!user?.isAnonymous) return null;
  let token: string | null = null;
  try {
    token = await user.getIdToken();
  } catch {
    // Offline with an old token: the guest is left as it is.
  }
  return { uid: user.uid, token, hasBudget: null };
};

/**
 * Whether the guest has entered anything. When that cannot be found out,
 * the answer is yes: better one question too many than a budget dropped
 * without asking.
 */
export const guestHasBudget = async (guest: LeftGuest): Promise<boolean> => {
  if (guest.hasBudget !== null) return guest.hasBudget;
  let found = true;
  try {
    // Entries written offline and not yet sent count too.
    const waiting = await AsyncStorage.getItem(`outbox_${guest.uid}`);
    const unsent = !!waiting && waiting !== "[]" && waiting !== "{}";
    if (!unsent && guest.token) {
      const response = await request(guestUrl(guest, "&shallow=true"));
      if (response.ok) {
        const parts = (await response.json()) || {};
        found = "transactions" in parts || "recurringTransactions" in parts;
      }
    }
  } catch {
    // Not reachable: treated as having a budget.
  }
  guest.hasBudget = found;
  return found;
};

/**
 * Whether to go ahead and leave the guest. With nothing entered there is
 * nothing to lose and nothing to ask.
 */
export const agreeToLeaveGuest = async (
  guest: LeftGuest,
  afterSheet = false
): Promise<boolean> =>
  !(await guestHasBudget(guest)) || confirmLeaveGuest(afterSheet);

/**
 * Removes the guest that was left, once someone else is signed in. Does
 * nothing if the guest is still who is signed in (a guest who became an
 * account in place keeps everything). Never throws: the sign-in has
 * already worked, and this must not undo it.
 */
export const removeLeftGuest = async (guest: LeftGuest | null) => {
  try {
    const now = auth.currentUser;
    if (!guest || !now || now.isAnonymous || now.uid === guest.uid) return;

    // What it kept on this phone.
    const all = await AsyncStorage.getAllKeys();
    const mine = keysOfPerson(guest.uid, all);
    if (mine.length > 0) await AsyncStorage.multiRemove(mine);
    const { forgetKeysOf } = await import("./encryption");
    forgetKeysOf(guest.uid);

    if (!guest.token) return;
    // Its budget first; the guest itself only once that is gone, since
    // without the guest nothing could remove the budget afterwards.
    const erased = await request(guestUrl(guest), { method: "DELETE" });
    if (!erased.ok) {
      console.warn("Left guest: budget not removed", erased.status);
      return;
    }
    const gone = await request(
      `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${app.options.apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: guest.token }),
      }
    );
    if (!gone.ok) console.warn("Left guest: account not removed", gone.status);
  } catch (error: any) {
    console.warn("Left guest: not removed", error?.name || "unknown");
  }
};
