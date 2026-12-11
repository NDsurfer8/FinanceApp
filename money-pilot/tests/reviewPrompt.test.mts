// When a rating is asked for. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { shouldAskForReview } from "../src/services/reviewPromptRules.ts";

const DAY = 86400000;
const NOW = new Date(2026, 11, 20, 12).getTime();

test("not in the first week, however much is logged", () => {
  assert.equal(
    shouldAskForReview({ firstSeen: NOW - 3 * DAY, lastAsked: 0, entries: 50 }, NOW),
    false
  );
});

test("not before a handful of entries, however long ago the app was installed", () => {
  assert.equal(
    shouldAskForReview({ firstSeen: NOW - 60 * DAY, lastAsked: 0, entries: 9 }, NOW),
    false
  );
});

test("after a week and ten entries, once", () => {
  const history = { firstSeen: NOW - 7 * DAY, lastAsked: 0, entries: 10 };
  assert.equal(shouldAskForReview(history, NOW), true);
  assert.equal(shouldAskForReview({ ...history, lastAsked: NOW }, NOW + DAY), false);
});

test("again only about four months later", () => {
  const history = { firstSeen: NOW - 300 * DAY, lastAsked: NOW - 119 * DAY, entries: 400 };
  assert.equal(shouldAskForReview(history, NOW), false);
  assert.equal(shouldAskForReview(history, NOW + DAY), true);
});

test("a phone with no history yet is not asked", () => {
  assert.equal(shouldAskForReview({ firstSeen: 0, lastAsked: 0, entries: 0 }, NOW), false);
});
