// Taking a person's data off the phone at the right moments (see
// localDataKeys.ts for what goes when).
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  keysForDeletion,
  keysForLeaving,
  keysForReset,
  keysForSignOut,
} from "./localDataKeys";

const removeKeys = async (keys: string[]) => {
  if (keys.length > 0) await AsyncStorage.multiRemove(keys).catch(() => {});
};

/** Reminders are written from the budget; with it gone they are wrong. */
const cancelReminders = async () => {
  try {
    const Notifications = await import("expo-notifications");
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // Nothing scheduled, or notifications not available.
  }
};

export const clearAfterReset = async (uid: string) => {
  await removeKeys(keysForReset(uid));
  await cancelReminders();
};

export const clearAfterLeaving = async (uid: string, owner: string) => {
  await removeKeys(keysForLeaving(uid, owner));
  const { forgetKeysOf } = await import("./encryption");
  forgetKeysOf(owner);
  await cancelReminders();
};

/**
 * Before signing out (while it is still known who is signed in and whose
 * budget they are on).
 */
export const clearForSignOut = async (uid: string, owner: string | null) => {
  await removeKeys(keysForSignOut(uid, owner));
  const { forgetKeysOf } = await import("./encryption");
  forgetKeysOf(null);
  await cancelReminders();
  // The next person to sign in must not inherit this one's purchases or
  // Google account.
  try {
    const { default: revenueCatService } = await import("./revenueCat");
    await revenueCatService.clearUser();
  } catch {}
  try {
    const { signOutOfGoogle } = await import("./googleAuth");
    await signOutOfGoogle();
  } catch {}
};

export const clearAfterDeletion = async (uid: string, owner: string | null) => {
  let all: readonly string[] = [];
  try {
    all = await AsyncStorage.getAllKeys();
  } catch {}
  await removeKeys(keysForDeletion(uid, owner, all));
  const { forgetKeysOf } = await import("./encryption");
  forgetKeysOf(null);
  await cancelReminders();
  try {
    const { default: revenueCatService } = await import("./revenueCat");
    await revenueCatService.clearUser();
  } catch {}
  try {
    const { signOutOfGoogle } = await import("./googleAuth");
    await signOutOfGoogle();
  } catch {}
};
