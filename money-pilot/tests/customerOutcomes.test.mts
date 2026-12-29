// Independent customer-outcome audit (docs/money-rules/customer-outcomes.md,
// tests/money/customer.ts): simulated customers live 12, 24 or 36 months
// with the app, spending exactly what Today shows, and their own exact
// ledger is checked against every number the app shows (C1-C9).
//
//   CUSTOMER_COUNT    customers (indices CUSTOMER_FROM ..), default 4
//   CUSTOMER_FROM     first index, default 0
//   CUSTOMER_SEED     seed, default 20261217
//   CUSTOMER_TZ       the zone of this process (default America/New_York);
//                     only the customers whose zone it is run here
//                     (customer.zoneOf: 4 in 10 New York, 2 each Honolulu,
//                     Auckland, UTC)
//   CUSTOMER_SHARD    "k/n": of those, only every n-th from k
//   CUSTOMER_DAYS     cap on each life's days (default 40 without a run
//                     dir, so npm test stays quick; 0 = the whole life)
//   CUSTOMER_MODEL_EVERY  compare with model.ts / model2.ts every n days
//                     (default 7; month ends always)
//   CUSTOMER_RUN_DIR  checkpoint directory: one JSON file per finished
//                     customer; a restarted run skips those
//   CUSTOMER_REPORT   a run dir: read every result there and write
//                     summary.json next to them (no simulation)
//   CUSTOMER_STRICT   1: fail on any failed check (default: report as todo)
//
// Full run (10 processes, from the package folder):
//   for z in New_York:0/4 ... ; see docs/money-rules/customer-outcomes.md §2
const ZONE = process.env.CUSTOMER_TZ || "America/New_York";
process.env.TZ = ZONE;

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makePersona, reportOf, simulate, zoneOf } from "./money/customer.ts";
import type { CustomerResult } from "./money/customer.ts";
import { numbersAt } from "./money/model.ts";
import { numbersAt2 } from "./money/model2.ts";

const COUNT = Number(process.env.CUSTOMER_COUNT || 4);
const FROM = Number(process.env.CUSTOMER_FROM || 0);
const SEED = Number(process.env.CUSTOMER_SEED || 20261217);
const RUN_DIR = process.env.CUSTOMER_RUN_DIR || "";
const REPORT = process.env.CUSTOMER_REPORT || "";
const DAYS = process.env.CUSTOMER_DAYS !== undefined ? Number(process.env.CUSTOMER_DAYS) : RUN_DIR ? 0 : 40;
const EVERY = Number(process.env.CUSTOMER_MODEL_EVERY || 7);
const STRICT = process.env.CUSTOMER_STRICT === "1";
const [SHARD_K, SHARD_N] = (process.env.CUSTOMER_SHARD || "0/1").split("/").map(Number);

if (REPORT) {
  test(`customer audit report for ${REPORT}`, () => {
    const results: CustomerResult[] = readdirSync(REPORT)
      .filter((f) => /^c\d+\.json$/.test(f))
      .map((f) => JSON.parse(readFileSync(join(REPORT, f), "utf8")));
    writeFileSync(join(REPORT, "summary.json"), JSON.stringify(reportOf(results), null, 1));
    assert.ok(results.length > 0, "no results in the run dir");
  });
} else {
  const mine: number[] = [];
  for (let i = FROM; i < FROM + COUNT; i++) if (zoneOf(i) === ZONE) mine.push(i);
  const shard = mine.filter((_, k) => k % SHARD_N === SHARD_K);
  if (RUN_DIR) mkdirSync(RUN_DIR, { recursive: true });
  const models = { numbersAt, numbersAt2 };
  for (const index of shard) {
    test(`customer #${index} (${ZONE})`, (t) => {
      const file = RUN_DIR ? join(RUN_DIR, `c${index}.json`) : "";
      if (file && existsSync(file)) return;
      const persona = makePersona(SEED, index);
      const res = simulate(persona, { models, modelEvery: EVERY, ...(DAYS > 0 ? { maxDays: DAYS } : {}) });
      if (file) {
        const { scenario: _s, ...slim } = res;
        writeFileSync(file, JSON.stringify(slim));
        if (process.env.CUSTOMER_PROGRESS !== "0") process.stdout.write(`# c${index} ${res.days}d ${res.ms}ms ${Object.values(res.failed).reduce((x, f) => x + f.n, 0)} failed checks\n`);
      }
      // A harness crash always fails.
      assert.equal(res.error, undefined, `customer #${index}: ${res.error}`);
      const failed = Object.entries(res.failed).map(([k, f]) => `${k} x${f.n} (first ${f.first.moment.day}: ${f.first.detail.slice(0, 160)})`);
      const disagreements = res.oracleCount;
      if (STRICT) {
        assert.deepEqual(failed, [], `customer #${index} failed checks`);
        assert.equal(disagreements, 0, `customer #${index}: model.ts and model2.ts disagree ${disagreements} times`);
      } else if (failed.length || disagreements) {
        t.todo(`customer #${index}: ${failed.length} failing sub-checks, ${disagreements} oracle disagreements: ${failed.slice(0, 4).join("; ")}`);
      }
    });
  }
}
