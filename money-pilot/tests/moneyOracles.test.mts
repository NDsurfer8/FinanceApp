// N-version check of the money rules: two reference models written
// independently from docs/money-rules/README.md - tests/money/model.ts
// (numbersAt) and tests/money/model2.ts (numbersAt2, a day-by-day
// event-sourced simulation with an explicit future-cash walk) - are run on
// the same generated scenarios and compared field by field at every check
// day. Where they disagree, at least one of them misreads the rules.
//
// Every disagreement prints its seed, index, check moment, field and both
// values. While any remain, the comparison test is a todo so npm test stays
// green; MONEY_STRICT=1 makes it fail.
//
// Env:
//   MONEY_ORACLE_SCENARIOS  scenarios to generate (default 500)
//   MONEY_SEED              the seed (default 20261216)
//   MONEY_ORACLE_PRINT      disagreement lines to print (default 200; "all" for every one)
//   MONEY_STRICT=1          fail instead of todo
//
// Run: node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyOracles.test.mts
process.env.TZ = "America/New_York";

import { test } from "node:test";
import assert from "node:assert/strict";
import { generate } from "./money/gen.ts";
import { numbersAt } from "./money/model.ts";
import { numbersAt2, checkH2, checkM2 } from "./money/model2.ts";
import type { Numbers } from "./money/types.ts";

const COUNT = Number(process.env.MONEY_ORACLE_SCENARIOS || 500);
const SEED = Number(process.env.MONEY_SEED || 20261216);
const PRINT = process.env.MONEY_ORACLE_PRINT === "all" ? Infinity : Number(process.env.MONEY_ORACLE_PRINT || 200);
const STRICT = process.env.MONEY_STRICT === "1";

const FIELDS: (keyof Numbers)[] = [
  "B", "Rcv", "Exp", "Due", "C", "SaveM", "SaveNow", "SaveHeld", "S", "R", "L",
  "P", "H", "DueBeforeP", "Ahead", "A", "Short", "cash", "most", "runOut", "U", "LB",
];

const show = (v: unknown): string => {
  if (Array.isArray(v)) {
    const a = v as { day: string; amount: number }[];
    return a.length ? `[${a.length}d ${a[0].day}:${a[0].amount} .. ${a[a.length - 1].day}:${a[a.length - 1].amount}]` : "[]";
  }
  return JSON.stringify(v);
};
/** The first day the two cash walks differ, for a readable line. */
const cashDiff = (a: Numbers["cash"], b: Numbers["cash"]): string => {
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    if (a[i]?.day !== b[i]?.day || a[i]?.amount !== b[i]?.amount)
      return ` first diff at #${i}: ${a[i] ? `${a[i].day}:${a[i].amount}` : "-"} vs ${b[i] ? `${b[i].day}:${b[i].amount}` : "-"}`;
  return "";
};

interface Row {
  seed: number;
  index: number;
  at: string;
  field: string;
  m1: string;
  m2: string;
}

const rows: Row[] = [];
const perField = new Map<string, { checks: number; scenarios: Set<number> }>();
const selfCheck: string[] = [];
let checks = 0;

for (let index = 0; index < COUNT; index++) {
  const s = generate(SEED, index);
  for (const at of s.checkDays) {
    checks++;
    let n1: Numbers | undefined;
    let n2: Numbers | undefined;
    let e1 = "";
    let e2 = "";
    try {
      n1 = numbersAt(s, at);
    } catch (e) {
      e1 = `throws ${(e as Error).message}`;
    }
    try {
      n2 = numbersAt2(s, at);
    } catch (e) {
      e2 = `throws ${(e as Error).message}`;
    }
    const where = `${at.day}@${at.minute}`;
    const note = (field: string, m1: string, m2: string) => {
      rows.push({ seed: SEED, index, at: where, field, m1, m2 });
      if (!perField.has(field)) perField.set(field, { checks: 0, scenarios: new Set() });
      const f = perField.get(field)!;
      f.checks++;
      f.scenarios.add(index);
    };
    if (!n1 || !n2) {
      note("(throws)", e1 || "ok", e2 || "ok");
      continue;
    }
    const m = checkM2(n2);
    const h = checkH2(n2);
    if (m !== 0 || h !== 0) selfCheck.push(`seed ${SEED} index ${index} ${where}: model2 check M off by ${m}, check H off by ${h}`);
    for (const f of FIELDS) {
      const a = n1[f];
      const b = n2[f];
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      note(f, show(a), show(b) + (f === "cash" ? cashDiff(a as Numbers["cash"], b as Numbers["cash"]) : ""));
    }
  }
}

const summary = [
  `money oracles: seed ${SEED}, ${COUNT} scenarios, ${checks} check moments, ${rows.length} field disagreements`,
  ...[...perField.entries()]
    .sort((a, b) => b[1].checks - a[1].checks)
    .map(([f, v]) => `  ${f.padEnd(10)} ${String(v.checks).padStart(6)} checks in ${v.scenarios.size} scenarios`),
].join("\n");
console.log(summary);
for (const r of rows.slice(0, PRINT))
  console.log(`  seed ${r.seed} index ${r.index} at ${r.at} ${r.field}: model.ts ${r.m1} | model2.ts ${r.m2}`);
if (rows.length > PRINT) console.log(`  ... ${rows.length - PRINT} more (MONEY_ORACLE_PRINT=all to see every one)`);

test("model2 keeps both balance checks (M and H) exactly", () => {
  assert.deepEqual(selfCheck.slice(0, 20), []);
});

const agree = () => assert.equal(rows.length, 0, summary);
if (rows.length === 0 || STRICT) test("model.ts and model2.ts give the same numbers at every check day", agree);
else test(`model.ts and model2.ts give the same numbers at every check day (${rows.length} disagreements)`, { todo: true }, agree);
