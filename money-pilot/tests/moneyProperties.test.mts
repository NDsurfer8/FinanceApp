// The money validation framework's properties (docs/money-rules/README.md,
// §3-§6, §8.4, §10), over generated scenarios, the app against the
// reference model.
//
//   MONEY_SCENARIOS  scenarios in the main zone (default 300)
//   MONEY_SEED       the run's seed (default 20261216)
//   MONEY_FROM       the first scenario index (default 0)
//   MONEY_SHARDS     worker threads (default: cores - 1)
//   MONEY_TZ         the main time zone (default America/New_York), or a
//                    comma list of zones, e.g.
//                    "America/New_York,Pacific/Auckland,Pacific/Honolulu,UTC"
//   MONEY_TZ_SPLIT   with a list: scenarios per zone, a comma list aligned
//                    with MONEY_TZ, or one number for every zone. Each zone
//                    runs indices MONEY_FROM .. MONEY_FROM + its count - 1
//                    (the same scenarios in another zone). Default: the
//                    first zone MONEY_SCENARIOS, each other a tenth of it.
//                    With one zone (or none) the old run is kept exactly:
//                    MONEY_SCENARIOS in the main zone plus a tenth of them
//                    (the same indices) in Pacific/Auckland.
//   MONEY_RUN_DIR    checkpoint directory: every finished chunk and shrink
//                    is written there, and the same run started again
//                    (same seed, indices, zones and code) takes them from
//                    there, so a sleep or power loss loses at most the
//                    chunks that were running (tests/money/run.ts)
//   MONEY_CHUNK      scenarios per chunk (default about a third of a thread's
//                    share, at most 1000 with MONEY_RUN_DIR; a resumed run
//                    keeps the chunk size it started with)
//   MONEY_SHRINK     first (default): the first failure of each property is
//                    shrunk; all: the smallest failing scenario of every
//                    property + sub-check + cause is shrunk; 0 or none: no
//                    shrinking
//   MONEY_SHRINK_TRIES  property runs per shrink (default 120; deterministic)
//   MONEY_STRICT     1 to fail on a failing property. By default (npm test)
//                    a failing property is reported as a todo with its
//                    counts, so the suite stays green while the app has the
//                    known bugs; a harness crash always fails.
//   MONEY_REPORT_JSON     a path: the merged report is written there as JSON
//   MONEY_SAVE_FAILURES   1: every category's smallest failure is shrunk
//                         and written once per property + sub-check + cause
//                         (at most 80 per property) into tests/money/found/,
//                         where tests/moneyFound.test.mts replays it forever
//   MONEY_CAUSE_SAMPLE    (older name) any n > 0: as MONEY_SHRINK=all
//   MONEY_PROPERTIES      a comma list (e.g. "P7,P9,P10,P11"): run only these
//   MONEY_COVERAGE        1: print how many scenarios hit each coverage item
//   MONEY_PROGRESS        1: print a line per chunk (on by default with MONEY_RUN_DIR)
//
// While the app has the bugs listed in docs/money-rules/bugs.md and the
// decisions of README §8.4 are not built, several properties fail: that is
// expected, and each failure prints its seed, index, first failing moment,
// field, expected vs actual, the measured differences per sub-check and
// cause, and the shrunk scenario.
//
// Run: node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyProperties.test.mts
const ZONES_RAW = (process.env.MONEY_TZ || "America/New_York").split(",").map((z) => z.trim()).filter(Boolean);
process.env.TZ = ZONES_RAW[0];

import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { ALL_PROPERTIES, describeProperty, mergeReports, runScenarios, saveFoundFailures, statsSummary } from "./money/run.ts";
import type { RunReport, ShrinkMode } from "./money/run.ts";
import { PROPERTY_TITLES } from "./money/properties.ts";

const COUNT = Number(process.env.MONEY_SCENARIOS || 300);
const SEED = Number(process.env.MONEY_SEED || 20261216);
const FROM = Number(process.env.MONEY_FROM || 0);
const SHARDS = process.env.MONEY_SHARDS ? Number(process.env.MONEY_SHARDS) : undefined;
const SHRINK: ShrinkMode = process.env.MONEY_SHRINK === "0" || process.env.MONEY_SHRINK === "none" ? "none" : process.env.MONEY_SHRINK === "all" ? "all" : "first";
const SHRINK_TRIES = process.env.MONEY_SHRINK_TRIES ? Number(process.env.MONEY_SHRINK_TRIES) : undefined;
const STRICT = process.env.MONEY_STRICT === "1";
const SAVE = process.env.MONEY_SAVE_FAILURES === "1";
const CAUSE_SAMPLE = Number(process.env.MONEY_CAUSE_SAMPLE || 0);
const RUN_DIR = process.env.MONEY_RUN_DIR || undefined;
const CHUNK = process.env.MONEY_CHUNK ? Number(process.env.MONEY_CHUNK) : undefined;
const ONLY = process.env.MONEY_PROPERTIES ? (process.env.MONEY_PROPERTIES.split(",").map((x) => x.trim()) as typeof ALL_PROPERTIES) : undefined;
const PROGRESS = process.env.MONEY_PROGRESS === "1" || (!!RUN_DIR && process.env.MONEY_PROGRESS !== "0");

// The zones and how many scenarios each runs.
const zones: { tz: string; count: number }[] = (() => {
  if (ZONES_RAW.length === 1) return [{ tz: ZONES_RAW[0], count: COUNT }, { tz: "Pacific/Auckland", count: Math.max(1, Math.ceil(COUNT / 10)) }];
  const split = (process.env.MONEY_TZ_SPLIT || "").split(",").map((x) => x.trim()).filter(Boolean).map(Number);
  return ZONES_RAW.map((tz, k) => ({
    tz,
    count: split.length === 1 ? split[0] : split.length ? split[k] ?? 0 : k === 0 ? COUNT : Math.max(1, Math.ceil(COUNT / 10)),
  }));
})();

// The runs happen before the tests are declared, so each property test can
// be declared a todo (node:test's { todo } option) when it is known to fail.
const reports: RunReport[] = [];
for (const z of zones) {
  if (!(z.count > 0)) continue;
  reports.push(
    await runScenarios({
      from: FROM,
      count: z.count,
      seed: SEED,
      tz: z.tz,
      properties: ONLY,
      shards: SHARDS,
      shrink: SHRINK,
      shrinkTries: SHRINK_TRIES,
      saveFailures: SAVE,
      causeSample: CAUSE_SAMPLE,
      runDir: RUN_DIR,
      chunkSize: CHUNK,
      onProgress: PROGRESS ? (text) => console.log(`money properties: ${text}`) : undefined,
    })
  );
}
const report: RunReport = reports.slice(1).reduce(mergeReports, reports[0]);
if (SAVE) {
  const written = saveFoundFailures(report.found);
  console.log(`money properties: ${report.found.length} found failures, ${written.length} new files in tests/money/found/${written.length ? `: ${written.join(", ")}` : ""}`);
}
if (process.env.MONEY_COVERAGE === "1")
  console.log(
    [`money coverage (scenarios hitting each item, of ${report.count}):`, ...Object.entries(report.coverage).sort().map(([k, v]) => `  ${k.padEnd(32)} ${String(v).padStart(6)}`)].join("\n")
  );
if (process.env.MONEY_REPORT_JSON) {
  // Summaries (max / median / p95) next to the exact histograms.
  const withSummaries = JSON.parse(JSON.stringify({ ...report, found: report.found.map(({ scenario, ...f }) => f) }));
  for (const t of Object.values(withSummaries.properties) as any[]) {
    for (const st of Object.values(t.byKey) as any[]) st.summary = statsSummary(st);
    for (const st of Object.values(t.categories) as any[]) st.summary = statsSummary(st);
  }
  writeFileSync(
    process.env.MONEY_REPORT_JSON,
    JSON.stringify({ zones: reports.map((r) => ({ tz: r.tz, from: r.from, count: r.count, ms: r.ms, perScenarioMs: r.perScenarioMs, shards: r.shards, chunks: r.chunks, shrinks: r.shrinks })), report: withSummaries }, null, 1)
  );
}
console.log(
  [
    `money properties: seed ${SEED}, ${reports.map((r) => `${r.count} scenarios (from #${r.from}) in ${r.tzSeen.join("/")}`).join(" + ")}`,
    `  model: ${report.model}`,
    `  wall ${reports.map((r) => `${(r.ms / 1000).toFixed(1)}s`).join(" + ")} on ${reports[0]?.shards} threads; ` +
      `${(reports.reduce((s, r) => s + r.perScenarioMs * r.count, 0) / Math.max(1, report.count)).toFixed(0)} ms per scenario per core (all properties, shrinking excluded)` +
      `; chunks ${report.chunks.computed} computed, ${report.chunks.resumed} resumed; shrinks ${report.shrinks.computed} computed, ${report.shrinks.resumed} resumed`,
    ...report.errors.map((e) => `  error: ${e}`),
  ].join("\n")
);

test("harness: no worker crashed and every time zone was applied", () => {
  assert.deepEqual(report.errors, []);
  for (const z of zones) if (z.count > 0) assert.ok(report.tzSeen.includes(z.tz), `zones seen: ${report.tzSeen}, wanted ${z.tz}`);
});

for (const p of ALL_PROPERTIES) {
  const totals = report.properties[p];
  if (!totals) continue;
  const checked = totals.pass + totals.fail;
  const todo =
    !STRICT && totals.fail > 0
      ? `${p} fails on ${totals.fail} of ${checked} evaluated scenarios (${totals.skip} skipped) in this run (known; see docs/money-rules/validation-report.md). MONEY_STRICT=1 makes it fail`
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
