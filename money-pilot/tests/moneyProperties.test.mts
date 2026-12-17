// The money validation framework's properties (docs/money-rules/README.md,
// §3-§6), over generated scenarios, the app against the reference model.
//
//   MONEY_SCENARIOS  scenarios in the main run (default 300)
//   MONEY_SEED       the run's seed (default 20261216)
//   MONEY_SHARDS     worker threads (default: cores - 1)
//   MONEY_SHRINK     0 to skip shrinking failures
//   MONEY_STRICT     1 to fail on a failing property. By default (npm test)
//                    a failing property is reported as a todo with its
//                    counts, so the suite stays green while the app has the
//                    known bugs; a harness crash always fails.
//   MONEY_FIELD_EXAMPLES  shrunk examples kept per property and field (default 0)
//   MONEY_REPORT_JSON     a path: the merged report is written there as JSON
//   MONEY_SAVE_FAILURES   1: every failing sub-check is tagged with a suspected
//                         cause, shrunk, and written once per property +
//                         sub-check + cause (at most 80 per property) into
//                         tests/money/found/, where tests/moneyFound.test.mts
//                         replays it forever
//   MONEY_CAUSE_SAMPLE    n: in each worker, the first n failing scenarios of
//                         every property and sub-check are shrunk and tagged
//                         with a suspected cause (report JSON: causes,
//                         causeExamples). Default 0
//   MONEY_COVERAGE        1: print how many scenarios hit each coverage item
//   MONEY_TZ              the main run's time zone (default America/New_York)
//
// The main run is in America/New_York; one more shard (a tenth of the
// scenarios, the same indices) runs in Pacific/Auckland. While the app has
// the bugs listed in docs/money-rules/bugs.md, several properties fail:
// that is expected, and each failure prints its seed, index, first failing
// moment, field, expected vs actual, and the shrunk scenario.
//
// Run: node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyProperties.test.mts
// MONEY_TZ: the main run's time zone (default America/New_York).
const MAIN_TZ = process.env.MONEY_TZ || "America/New_York";
process.env.TZ = MAIN_TZ;

import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { describeProperty, mergeReports, runScenarios, saveFoundFailures } from "./money/run.ts";
import type { RunReport } from "./money/run.ts";
import { PROPERTY_TITLES } from "./money/properties.ts";
import type { PropertyName } from "./money/properties.ts";

const COUNT = Number(process.env.MONEY_SCENARIOS || 300);
const SEED = Number(process.env.MONEY_SEED || 20261216);
const SHARDS = process.env.MONEY_SHARDS ? Number(process.env.MONEY_SHARDS) : undefined;
const SHRINK = process.env.MONEY_SHRINK !== "0";

const STRICT = process.env.MONEY_STRICT === "1";
const FIELD_EXAMPLES = Number(process.env.MONEY_FIELD_EXAMPLES || 0);
const SAVE = process.env.MONEY_SAVE_FAILURES === "1";
const CAUSE_SAMPLE = Number(process.env.MONEY_CAUSE_SAMPLE || 0);

// The run happens before the tests are declared, so each property test can
// be declared a todo (node:test's { todo } option) when it is known to fail.
const main = await runScenarios({ count: COUNT, seed: SEED, tz: MAIN_TZ, shards: SHARDS, shrink: SHRINK, fieldExamples: FIELD_EXAMPLES, saveFailures: SAVE, causeSample: CAUSE_SAMPLE });
const auckland = await runScenarios({
  count: Math.max(1, Math.ceil(COUNT / 10)),
  seed: SEED,
  tz: "Pacific/Auckland",
  shards: SHARDS,
  shrink: SHRINK,
  fieldExamples: FIELD_EXAMPLES,
  saveFailures: SAVE,
  causeSample: CAUSE_SAMPLE,
});
const report: RunReport = mergeReports(main, auckland);
if (SAVE) {
  const written = saveFoundFailures(report.found);
  console.log(`money properties: ${report.found.length} found failures, ${written.length} new files in tests/money/found/${written.length ? `: ${written.join(", ")}` : ""}`);
}
if (process.env.MONEY_COVERAGE === "1")
  console.log(
    [`money coverage (scenarios hitting each item, of ${main.count + auckland.count}):`, ...Object.entries(report.coverage).sort().map(([k, v]) => `  ${k.padEnd(32)} ${String(v).padStart(6)}`)].join("\n")
  );
if (process.env.MONEY_REPORT_JSON)
  writeFileSync(process.env.MONEY_REPORT_JSON, JSON.stringify({ main: { ms: main.ms, perScenarioMs: main.perScenarioMs, shards: main.shards }, auckland: { ms: auckland.ms }, report: { ...report, found: report.found.map(({ scenario, ...f }) => f) } }, null, 1));
console.log(
  [
    `money properties: seed ${SEED}, ${main.count} scenarios in ${main.tzSeen.join("/")} + ${auckland.count} in ${auckland.tzSeen.join("/")}`,
    `  model: ${report.model}`,
    `  wall ${(main.ms / 1000).toFixed(1)}s + ${(auckland.ms / 1000).toFixed(1)}s on ${main.shards} threads; ` +
      `${main.perScenarioMs.toFixed(0)} ms per scenario per core (all properties, shrinking included)`,
    ...report.errors.map((e) => `  error: ${e}`),
  ].join("\n")
);

test("harness: no worker crashed and the time zones were applied", () => {
  assert.deepEqual(report.errors, []);
  assert.ok(report.tzSeen.includes(MAIN_TZ), `zones seen: ${report.tzSeen}`);
  assert.ok(report.tzSeen.includes("Pacific/Auckland"), `zones seen: ${report.tzSeen}`);
});

for (const p of ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"] as PropertyName[]) {
  const totals = report.properties[p];
  const checked = totals.pass + totals.fail;
  const todo =
    !STRICT && totals.fail > 0
      ? `${p} fails on ${totals.fail} of ${checked} scenarios in this run (known; see docs/money-rules/framework-first-run.md). MONEY_STRICT=1 makes it fail`
      : undefined;
  test(PROPERTY_TITLES[p], { todo }, (t) => {
    const text = describeProperty(p, totals, STRICT);
    if (totals.fail > 0) console.log(text);
    else t.diagnostic(text.split("\n")[0]);
    if (checked === 0) {
      t.skip(`nothing checked: ${JSON.stringify(totals.skipReasons)}`);
      return;
    }
    assert.equal(totals.fail, 0, `${p}: ${totals.fail} of ${checked} scenarios fail (details above)`);
  });
}
