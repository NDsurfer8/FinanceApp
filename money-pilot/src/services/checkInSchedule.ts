// Puts the morning check-ins (see ./checkIn) on the phone as local
// notifications, and keeps the settings for them. Nothing is sent from a
// server: the phone itself shows them, so no push setup is involved.
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { CheckIn } from "./checkIn";

export const CHECK_IN_TYPE = "daily-checkin";
const DAILY_KEY = "notification_daily-checkin";
const PAYDAY_KEY = "notification_payday";
const TIME_KEY = "checkin_time";
const HIDE_KEY = "notification_hide-amounts";

/** True when amounts are to be kept out of every notification. */
export const amountsHidden = async () =>
  (await AsyncStorage.getItem(HIDE_KEY).catch(() => null)) === "true";

export type CheckInSettings = {
  daily: boolean;
  payday: boolean;
  hideAmounts: boolean;
  /** The time of the morning notification, on the phone's own clock. */
  hour: number;
  minute: number;
};

export const DEFAULT_CHECK_IN_TIME = { hour: 8, minute: 0 };

const listeners = new Set<() => void>();
/** Runs when a setting changes, so the mornings are written again. */
export const onCheckInSettingsChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const checkInSettingsChanged = () =>
  listeners.forEach((listener) => listener());

export const readCheckInSettings = async (): Promise<CheckInSettings> => {
  const [daily, payday, time, all, allSwitch, hide] = await Promise.all([
    AsyncStorage.getItem(DAILY_KEY),
    AsyncStorage.getItem(PAYDAY_KEY),
    AsyncStorage.getItem(TIME_KEY),
    AsyncStorage.getItem("notifications_enabled"),
    AsyncStorage.getItem("notification_notifications_enabled"),
    AsyncStorage.getItem(HIDE_KEY),
  ]);
  const [hour, minute] = String(time || "").split(":").map(Number);
  const valid =
    Number.isInteger(hour) &&
    Number.isInteger(minute) &&
    hour >= 0 &&
    hour < 24 &&
    minute >= 0 &&
    minute < 60;
  // The switch for all notifications, under either of its two names.
  const allowed = all !== "false" && allSwitch !== "false";
  return {
    daily: allowed && daily === "true",
    payday: allowed && payday === "true",
    hideAmounts: hide === "true",
    ...(valid ? { hour, minute } : DEFAULT_CHECK_IN_TIME),
  };
};

export const saveCheckInTime = async (hour: number, minute: number) => {
  await AsyncStorage.setItem(
    TIME_KEY,
    `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
  );
  checkInSettingsChanged();
};

const cancelCheckIns = async () => {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((item) => item.content.data?.type === CHECK_IN_TYPE)
      .map((item) =>
        Notifications.cancelScheduledNotificationAsync(item.identifier)
      )
  );
};

// One at a time: two runs side by side would each cancel the other's work
// or leave every morning twice.
let queue: Promise<void> = Promise.resolve();

/** Replaces the mornings on the phone with the given ones. */
export const applyCheckIns = (plan: CheckIn[]): Promise<void> => {
  queue = queue
    .then(async () => {
      await cancelCheckIns();
      if (plan.length === 0) return;
      // Asked for when the setting is turned on, never from here.
      const { status } = await Notifications.getPermissionsAsync();
      if (status !== "granted") return;

      for (const item of plan) {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: item.title,
            body: item.body,
            data: { type: CHECK_IN_TYPE, payday: item.payday },
          },
          trigger:
            Platform.OS === "ios"
              ? {
                  // Parts of a date with no time zone attached: the
                  // iPhone shows it when its own clock reads this, so it
                  // follows the person when they travel.
                  type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
                  year: item.year,
                  month: item.month,
                  day: item.day,
                  hour: item.hour,
                  minute: item.minute,
                  second: 0,
                }
              : {
                  // Android takes an instant. It is worked out from the
                  // phone's time zone now, and again every time the app
                  // is opened, so a change of zone is picked up then.
                  type: Notifications.SchedulableTriggerInputTypes.DATE,
                  date: new Date(
                    item.year,
                    item.month - 1,
                    item.day,
                    item.hour,
                    item.minute
                  ),
                  channelId: "default",
                },
        });
      }
    })
    .catch((error) => {
      console.error("Error scheduling check-ins:", error);
    });
  return queue;
};
