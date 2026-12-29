// The found/ regression set of the money validation framework: every
// failure the property run has found and saved (MONEY_SAVE_FAILURES=1, see
// tests/moneyProperties.test.mts and tests/money/run.ts saveFoundFailures)
// is replayed here, through the same property, forever.
//
// One test per file in tests/money/found/. Each is a shrunk scenario that
// made one sub-check of one property fail (P2: one Numbers field). The test
// passes when that sub-check passes on it again. While it still fails, the
// test is a todo naming its suspected MR id (docs/money-rules/bugs.md), so
// npm test stays green; MONEY_STRICT=1 makes it fail. A file is never
// rewritten by a later run.
//
// THE LOCK (tests/money/found/fixed.json, harness round 2). The saved
// failures that pass are listed there. A listed one that fails again is a
// hard FAIL in every run, MONEY_STRICT or not: a fixed bug must stay fixed.
// The list only grows:
//   MONEY_FOUND_LOCK=update   adds every saved failure that passes now and
//                             is not listed yet (it never removes one)
// An approved decision that intentionally changes what a listed file
// expects is recorded by ADDING an entry to "reopened" (file, decision,
// why; logged in docs/money-rules/test-changes.md): that file is then a
// todo again until it passes. Nothing is ever taken out of "fixed".
//
// Older P7 files (fields "day+N", from before decision D24) are read under
// D24 (docs/money-rules/test-changes.md, D24): a day before the dragged day
// is the sub-check "before", the dragged day "dayD", a later day "after",
// and a drag of today "dragToday".
//
// Run: node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyFound.test.mts
process.env.TZ = "America/New_York";

import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { PROPERTIES, loadModel } from "./money/properties.ts";
import type { PropertyName, PropertyRun } from "./money/properties.ts";
import { FOUND_DIR } from "./money/run.ts";
import type { FoundFailure } from "./money/run.ts";

const STRICT = process.env.MONEY_STRICT === "1";
const LOCK_FILE = `${FOUND_DIR}fixed.json`;
const files = existsSync(FOUND_DIR) ? readdirSync(FOUND_DIR).filter((f) => f.endsWith(".json") && f !== "fixed.json").sort() : [];
const model = await loadModel();

interface Lock {
  note?: string;
  fixed: string[];
  reopened: { file: string; decision: string; why: string }[];
}
const lock: Lock = existsSync(LOCK_FILE) ? JSON.parse(readFileSync(LOCK_FILE, "utf8")) : { fixed: [], reopened: [] };
lock.fixed ||= [];
lock.reopened ||= [];
const reopened = new Set(lock.reopened.map((r) => r.file));
const locked = new Set(lock.fixed.filter((f) => !reopened.has(f)));

/** The sub-check a saved failure is about, under today's properties (older P7 fields read under D24). */
const fieldNow = (f: FoundFailure): string => {
  if (f.property !== "P7") return f.field;
  const day = /^day\+(\d+)$/.exec(f.field);
  const ahead = /on day \+(\d+)/.exec(f.message || "");
  if (f.field === "graphShown") return ahead && Number(ahead[1]) === 0 ? "dragToday" : "graphShown";
  if (!day || !ahead) return f.field;
  const n = Number(day[1]);
  const a = Number(ahead[1]);
  return a === 0 ? "dragToday" : n < a ? "before" : n === a ? "dayD" : "after";
};

interface Replayed {
  file: string;
  found?: FoundFailure;
  field?: string;
  run?: PropertyRun;
  error?: string;
  ms: number;
}

// Replay first (each in its own saved time zone), then declare the tests,
// so each can be declared a todo while it still fails.
const replayed: Replayed[] = files.map((file) => {
  const t0 = performance.now();
  try {
    const found = JSON.parse(readFileSync(`${FOUND_DIR}${file}`, "utf8")) as FoundFailure;
    process.env.TZ = found.tz || "America/New_York";
    const run = PROPERTIES[found.property as PropertyName](found.scenario, { model, tz: process.env.TZ });
    return { file, found, field: fieldNow(found), run, ms: performance.now() - t0 };
  } catch (error: any) {
    return { file, error: String(error?.stack || error).split("\n").slice(0, 3).join(" | "), ms: performance.now() - t0 };
  } finally {
    process.env.TZ = "America/New_York";
  }
});

const stillFails = (r: Replayed) => !!r.run && (r.run.failedFields?.[r.field!] ?? 0) > 0;

if (process.env.MONEY_FOUND_LOCK === "update") {
  const add = replayed.filter((r) => r.run && !stillFails(r) && !lock.fixed.includes(r.file)).map((r) => r.file);
  if (add.length) {
    lock.fixed = [...lock.fixed, ...add.sort()];
    writeFileSync(LOCK_FILE, JSON.stringify(lock, null, 1) + "\n");
  }
  console.log(`money found/ lock: ${add.length} files added to fixed.json (${lock.fixed.length} listed)${add.length ? `: ${add.join(", ")}` : ""}`);
}

test("found/: every saved failure loads and replays", () => {
  const broken = replayed.filter((r) => r.error);
  assert.deepEqual(broken.map((r) => `${r.file}: ${r.error}`), []);
  const open = replayed.filter(stillFails).length;
  console.log(
    `money found/: ${replayed.length} saved failures replayed, ${open} still fail, ${replayed.length - open} pass; ` +
      `${locked.size} locked as fixed, ${reopened.size} reopened by a decision (${replayed.reduce((s, r) => s + r.ms, 0).toFixed(0)} ms)`
  );
});

test("found/ lock: every file listed in fixed.json exists, once, and every reopening names a decision", () => {
  const missing = [...lock.fixed, ...lock.reopened.map((r) => r.file)].filter((f) => !files.includes(f));
  assert.deepEqual(missing, [], "a file listed in fixed.json is gone from tests/money/found/ (files are never removed)");
  assert.equal(new Set(lock.fixed).size, lock.fixed.length, "fixed.json lists a file twice");
  for (const r of lock.reopened) assert.ok(r.decision && r.why && lock.fixed.includes(r.file), `reopened entry ${JSON.stringify(r)} needs a decision, a reason and a listed file`);
});

for (const r of replayed) {
  if (!r.found) continue;
  const f = r.found;
  const failing = stillFails(r);
  const isLocked = locked.has(r.file);
  // A locked file never becomes a todo: a fixed failure that comes back fails the suite.
  const todo = !STRICT && failing && !isLocked ? `${f.mr} (${f.cause}): ${f.why}. Still fails; MONEY_STRICT=1 makes it fail` : undefined;
  const name = `${f.property} ${r.field}${r.field !== f.field ? ` (saved as ${f.field})` : ""} [${f.mr}, ${f.cause}] ${r.file}${isLocked ? " (locked: fixed)" : reopened.has(r.file) ? " (reopened)" : ""}`;
  test(name, { todo }, (t) => {
    const now = r.run!.failures.find((x) => String(x.field ?? "-").split(":")[0] === r.field);
    if (r.run!.status === "skip") t.diagnostic(`${f.property} skipped it now: ${r.run!.skipReason}`);
    assert.ok(
      !failing,
      `${isLocked ? "REGRESSION (listed in found/fixed.json): " : ""}${f.property} ${r.field} still fails on seed ${f.seed} index ${f.index} (${f.tz}): ` +
        (now ? `${now.moment ? `${now.moment.day} minute ${now.moment.minute}: ` : ""}expected ${JSON.stringify(now.expected)} vs actual ${JSON.stringify(now.actual)}: ${now.message}` : "")
    );
  });
}
