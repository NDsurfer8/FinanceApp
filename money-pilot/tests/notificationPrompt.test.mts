// The notification prompt: which reminders turn on when it is allowed.
// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { remindersToTurnOn, TURNED_ON } from "../src/services/notificationDefaults.ts";

test("allowed: bills, payday and the morning turn on", () => {
  assert.deepEqual([...TURNED_ON].sort(), ["bill-reminders", "daily-checkin", "payday"]);
  assert.deepEqual(remindersToTurnOn({}), [...TURNED_ON]);
});

test("a reminder already switched off, or on, is left as it is", () => {
  assert.deepEqual(
    remindersToTurnOn({ "bill-reminders": "false", payday: null, "daily-checkin": "true" }),
    ["payday"]
  );
});
