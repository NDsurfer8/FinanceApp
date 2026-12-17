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
// rewritten by a later run, so a fixed bug stays fixed: if it comes back,
// MONEY_STRICT=1 (and the test's own output) shows it.
//
// Run: node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyFound.test.mts
process.env.TZ = "America/New_York";

import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { PROPERTIES, loadModel } from "./money/properties.ts";
import type { PropertyName, PropertyRun } from "./money/properties.ts";
import { FOUND_DIR } from "./money/run.ts";
import type { FoundFailure } from "./money/run.ts";

const STRICT = process.env.MONEY_STRICT === "1";
const files = existsSync(FOUND_DIR) ? readdirSync(FOUND_DIR).filter((f) => f.endsWith(".json")).sort() : [];
const model = await loadModel();

interface Replayed {
  file: string;
  found?: FoundFailure;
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
    return { file, found, run, ms: performance.now() - t0 };
  } catch (error: any) {
    return { file, error: String(error?.stack || error).split("\n").slice(0, 3).join(" | "), ms: performance.now() - t0 };
  } finally {
    process.env.TZ = "America/New_York";
  }
});

const stillFails = (r: Replayed) => !!r.run && (r.run.failedFields?.[r.found!.field] ?? 0) > 0;

test("found/: every saved failure loads and replays", () => {
  const broken = replayed.filter((r) => r.error);
  assert.deepEqual(broken.map((r) => `${r.file}: ${r.error}`), []);
  const open = replayed.filter(stillFails).length;
  console.log(`money found/: ${replayed.length} saved failures replayed, ${open} still fail, ${replayed.length - open} fixed (${replayed.reduce((s, r) => s + r.ms, 0).toFixed(0)} ms)`);
});

for (const r of replayed) {
  if (!r.found) continue;
  const f = r.found;
  const failing = stillFails(r);
  const todo = !STRICT && failing ? `${f.mr} (${f.cause}): ${f.why}. Still fails; MONEY_STRICT=1 makes it fail` : undefined;
  test(`${f.property} ${f.field} [${f.mr}, ${f.cause}] ${r.file}`, { todo }, (t) => {
    const now = r.run!.failures.find((x) => String(x.field ?? "-").split(":")[0] === f.field);
    if (r.run!.status === "skip") t.diagnostic(`${f.property} skipped it now: ${r.run!.skipReason}`);
    assert.ok(
      !failing,
      `${f.property} ${f.field} still fails on seed ${f.seed} index ${f.index} (${f.tz}): ` +
        (now ? `${now.moment ? `${now.moment.day} minute ${now.moment.minute}: ` : ""}expected ${JSON.stringify(now.expected)} vs actual ${JSON.stringify(now.actual)}: ${now.message}` : "")
    );
  });
}
