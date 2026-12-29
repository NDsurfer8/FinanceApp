// Which reminders the notification prompt turns on when it is allowed (see
// ./notificationPrompt). Kept apart from the phone so it can be tested.

/** Switched on when notifications are allowed from the first-time prompt. */
export const TURNED_ON = ["bill-reminders", "payday", "daily-checkin"] as const;

/** Those not yet set either way: one already switched off stays off. */
export const remindersToTurnOn = (saved: Record<string, string | null>) =>
  TURNED_ON.filter((id) => saved[id] == null);
