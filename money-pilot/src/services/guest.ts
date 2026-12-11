// Using the app without an account.
//
// A guest is signed in with an anonymous account made silently on first
// launch, so everything else (saving, encryption, purchases) works exactly
// as it does for anyone. Creating an account later attaches an email or
// Apple ID to that same user, so nothing has to be moved. The one thing a
// guest cannot do is get their budget back after deleting the app or
// changing phones, which is what the account is for.
import { Alert } from "react-native";
import { onIdTokenChanged, signInAnonymously } from "firebase/auth";
import i18n from "../config/i18n";
import { auth } from "./firebase";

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
