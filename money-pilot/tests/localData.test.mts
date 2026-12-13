// What is taken off the phone when: resetting, leaving a shared budget,
// signing out and deleting the account.
import test from "node:test";
import assert from "node:assert/strict";
import {
  keysForDeletion,
  keysForLeaving,
  keysForReset,
  keysForSignOut,
  keysOfPerson,
} from "../src/services/localDataKeys.ts";

const ME = "me123";
const OWNER = "owner456";
const OTHER = "other789";
const PHONE = [
  "theme",
  "themeAccent",
  "hasSeenIntro",
  "selected_language",
  "notification_bill-reminders",
  "selected_currency",
  `outbox_${ME}`,
  `budget_plan_${ME}`,
  `finance_app_keyring_${ME}`,
  `budgetCategories_${ME}`,
  `quick_add_usage_${ME}_2026-12`,
  `shared_budget_${ME}`,
  `backup_nudge_dismissed_${ME}`,
  `setupChecklist:${ME}`,
  `setupChecklist:${OTHER}`,
  `finance_app_keyring_${OWNER}`,
  `budget_plan_${OWNER}`,
  `outbox_${OTHER}`,
  `finance_app_keyring_${OTHER}`,
  `budget_plan_${OTHER}`,
];

test("a reset removes entries still waiting to be sent, so they cannot come back", () => {
  const keys = keysForReset(ME);
  assert.ok(keys.includes(`outbox_${ME}`));
  assert.ok(keys.includes(`budget_plan_${ME}`));
  // Setup starts again for the empty budget.
  assert.ok(keys.includes(`setupChecklist:${ME}`));
  // The keys stay: the account is still there and writes again with them.
  assert.ok(!keys.includes(`finance_app_keyring_${ME}`));
});

test("leaving a shared budget removes the owner's keys and plan from the phone", () => {
  const keys = keysForLeaving(ME, OWNER);
  assert.ok(keys.includes(`finance_app_keyring_${OWNER}`));
  assert.ok(keys.includes(`budget_plan_${OWNER}`));
  // What was waiting to be sent was meant for the owner's budget.
  assert.ok(keys.includes(`outbox_${ME}`));
  // The person's own keys and plan are untouched.
  assert.ok(!keys.includes(`finance_app_keyring_${ME}`));
  assert.ok(!keys.includes(`budget_plan_${ME}`));
});

test("leaving nothing removes nothing", () => {
  assert.deepEqual(keysForLeaving(ME, ME), []);
  assert.deepEqual(keysForLeaving(ME, ""), []);
});

test("signing out keeps what cannot be fetched again", () => {
  const own = keysForSignOut(ME, null);
  assert.deepEqual(own, []);
  const shared = keysForSignOut(ME, OWNER);
  assert.ok(shared.includes(`finance_app_keyring_${OWNER}`));
  assert.ok(shared.includes(`budget_plan_${OWNER}`));
  assert.ok(!shared.includes(`outbox_${ME}`), "entries not yet sent are kept");
  assert.ok(!shared.includes(`finance_app_keyring_${ME}`), "own keys are kept");
});

test("deleting the account removes everything of that person and nothing of anyone else", () => {
  const keys = keysForDeletion(ME, OWNER, PHONE);
  for (const key of PHONE.filter((k) => k.includes(ME))) {
    assert.ok(keys.includes(key), `${key} should go`);
  }
  assert.ok(keys.includes(`finance_app_keyring_${OWNER}`));
  assert.ok(keys.includes(`budget_plan_${OWNER}`));
  for (const key of PHONE.filter((k) => k.includes(OTHER))) {
    assert.ok(!keys.includes(key), `${key} belongs to another account`);
  }
  for (const key of ["theme", "themeAccent", "hasSeenIntro", "selected_language", "notification_bill-reminders", "selected_currency"]) {
    assert.ok(!keys.includes(key), `${key} is the phone's own preference`);
  }
});

test("one person's id inside another's is not mistaken for it", () => {
  const all = ["outbox_abc", "outbox_abcdef", "quick_add_usage_abc_2026-12", "quick_add_usage_abcdef_2026-12"];
  assert.deepEqual(keysOfPerson("abc", all), ["outbox_abc", "quick_add_usage_abc_2026-12"]);
  assert.deepEqual(keysOfPerson("", all), []);
});
