// Asks for notifications once, the first time someone reaches Today (after
// signing in or continuing as a guest, and after setup). Every reminder is
// off until switched on, so without this most people were never asked and
// never got one.
//
// Allowed: bill reminders, the payday message and the morning check-in are
// switched on, except any the person already switched off, and written to
// the phone at once. Not allowed: nothing changes, and iOS never asks again
// (Settings → Notifications can still turn them on).
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { checkInSettingsChanged } from "./checkInSchedule";
import { billReminderService } from "./billReminders";
import { remindersToTurnOn, TURNED_ON } from "./notificationDefaults";

export const ASKED_KEY = "notification_prompt_asked";

export const askForNotificationsOnce = async (uid: string): Promise<void> => {
  if (Platform.OS === "web") return;
  if (await AsyncStorage.getItem(ASKED_KEY)) return;
  await AsyncStorage.setItem(ASKED_KEY, "1");

  // Already decided on this phone (allowed or refused before): leave it.
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== "undetermined") return;
  const answer = await Notifications.requestPermissionsAsync();
  if (answer.status !== "granted") return;

  const saved = Object.fromEntries(
    await Promise.all(
      TURNED_ON.map(async (id) => [id, await AsyncStorage.getItem(`notification_${id}`)] as const)
    )
  );
  const turnOn = remindersToTurnOn(saved);
  await Promise.all(turnOn.map((id) => AsyncStorage.setItem(`notification_${id}`, "true")));
  // Written to the phone now, not at the next refresh.
  checkInSettingsChanged();
  if (turnOn.includes("bill-reminders")) {
    billReminderService.scheduleAllBillReminders(uid).catch(() => {});
  }
};
