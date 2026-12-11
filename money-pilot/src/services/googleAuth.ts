// Sign in with Google.
//
// Needs two things outside the code: the native Google Sign-In module in
// the build, and the app's Google client IDs in app.json under
// `extra.googleSignIn` ({ iosClientId, webClientId }). Until both are
// there, isGoogleAvailable() is false and the button is simply not shown.
import { Platform, TurboModuleRegistry } from "react-native";
import Constants from "expo-constants";
import {
  AuthCredential,
  GoogleAuthProvider,
  linkWithCredential,
  signInWithCredential,
  updateProfile,
} from "firebase/auth";
import { auth } from "./firebase";
import {
  agreeToLeaveGuest,
  GUEST_KEPT,
  guestToLeave,
  removeLeftGuest,
} from "./guest";
import { saveUserProfile } from "./userData";

interface GoogleConfig {
  iosClientId?: string;
  webClientId?: string;
}

const config: GoogleConfig = Constants.expoConfig?.extra?.googleSignIn || {};

/** The error thrown when the person closes Google's sheet. */
export const GOOGLE_CANCELLED = "auth/google-cancelled";

export const isGoogleAvailable = () => {
  const configured =
    Platform.OS === "ios" ? !!config.iosClientId : !!config.webClientId;
  // The module is only there in a build made after the package was added.
  return configured && !!TurboModuleRegistry.get("RNGoogleSignin");
};

let configured = false;

/** Shows Google's sign-in sheet and returns a credential for Firebase. */
export const googleCredential = async (): Promise<AuthCredential> => {
  // Loaded here, not at the top of the file: importing it in a build
  // without the native module would stop the whole app from starting.
  const { GoogleSignin, isSuccessResponse } =
    require("@react-native-google-signin/google-signin") as typeof import("@react-native-google-signin/google-signin");

  if (!configured) {
    GoogleSignin.configure({
      iosClientId: config.iosClientId,
      webClientId: config.webClientId,
    });
    configured = true;
  }
  if (Platform.OS === "android") {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  }

  const response = await GoogleSignin.signIn();
  if (!isSuccessResponse(response)) {
    throw { code: GOOGLE_CANCELLED, message: "" };
  }
  const idToken = response.data.idToken;
  if (!idToken) {
    throw {
      code: "auth/missing-identity-token",
      message: "Google did not return a sign-in token. Please try again.",
    };
  }
  return GoogleAuthProvider.credential(idToken);
};

/**
 * Signs in with Google, or for a guest attaches the Google account to the
 * user they already are, so their budget stays where it is.
 */
export const signInWithGoogle = async (): Promise<void> => {
  // Before the sheet: afterwards the phone may be slow to answer.
  const left = await guestToLeave();
  const credential = await googleCredential();

  const guest = auth.currentUser?.isAnonymous ? auth.currentUser : null;
  let user;
  if (guest) {
    try {
      user = (await linkWithCredential(guest, credential)).user;
      await guest.getIdToken(true);
    } catch (error: any) {
      if (error?.code !== "auth/credential-already-in-use") throw error;
      // This Google account already has a budget. Open it only if the
      // person agrees to leave the guest one behind (not asked when the
      // guest has entered nothing).
      if (!left || !(await agreeToLeaveGuest(left, true))) {
        throw { code: GUEST_KEPT, message: "" };
      }
      // Firebase hands back a credential for that account; failing that,
      // Google's own is used again. The sign-in must never just stop here
      // without a word.
      const existing = GoogleAuthProvider.credentialFromError(error);
      try {
        if (!existing) throw { code: "auth/no-credential-in-error" };
        user = (await signInWithCredential(auth, existing)).user;
      } catch (reuseError: any) {
        console.warn(
          "Guest switching to a Google account: using Google's credential",
          reuseError?.code
        );
        user = (await signInWithCredential(auth, credential)).user;
      }
    }
  } else {
    user = (await signInWithCredential(auth, credential)).user;
  }

  // The guest that was left, if one was: not waited for.
  void removeLeftGuest(left);

  // A guest upgraded in place has no name yet; take Google's.
  const google = user.providerData.find(
    (provider) => provider.providerId === "google.com"
  );
  const displayName = user.displayName || google?.displayName || "";
  if (displayName && displayName !== user.displayName) {
    await updateProfile(user, { displayName }).catch(() => {});
  }
  const email = user.email || google?.email || null;
  if (email) {
    await saveUserProfile({
      uid: user.uid,
      email: email.toLowerCase().trim(),
      displayName: displayName || "User",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }).catch((error) =>
      // Signing in worked; only the profile record could not be saved.
      console.error("Error saving Google user profile:", error)
    );
  }
};

/** Signing out of the app also lets go of the Google account on the phone. */
export const signOutOfGoogle = async (): Promise<void> => {
  if (!isGoogleAvailable()) return;
  const { GoogleSignin } =
    require("@react-native-google-signin/google-signin") as typeof import("@react-native-google-signin/google-signin");
  if (!configured) {
    GoogleSignin.configure({
      iosClientId: config.iosClientId,
      webClientId: config.webClientId,
    });
    configured = true;
  }
  await GoogleSignin.signOut();
};
