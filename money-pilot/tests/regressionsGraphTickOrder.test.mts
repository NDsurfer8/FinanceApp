// Regression test for the graph's same-day share order (inv16, 2026-12-25):
// on a coming day where a pay that waits for a tick and a direct deposit
// are both due, the graph (daysAhead) takes the pay as ticked at the start
// of its day. README §3 (same-day order, #6328): a direct deposit counts
// from the start of its day, a pay ticked from when it was entered, so the
// deposit comes first in the saving-share split, as Today has it once the
// pay is ticked. The graph had treated the assumed tick as a projected
// occurrence (there from the start of its day), tied it with the deposit
// and broke the tie by id, so the largest-remainder split gave the 1 fil of
// rounding to the other pay: the graph read 2028-09-01 showed 258.836 KWD
// short on Sep 30 and Today on Sep 30 showed 258.837 short (P7, seed
// 762764649 #41892, Pacific/Auckland; Salary not a direct deposit and Side
// job a direct deposit, both due Sep 20).
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsGraphTickOrder.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { generate } from "./money/gen.ts";
import { PROPERTIES, loadModel } from "./money/properties.ts";
import { appTriedSpend, buildAppStates } from "./money/toApp.ts";

test("graph tick order: a pay ticked on its day shares the saving after that day's direct deposit, as Today does (P7 seed 762764649 #41892, Pacific/Auckland)", async () => {
  const was = process.env.TZ;
  process.env.TZ = "Pacific/Auckland";
  try {
    const s = generate(762764649, 41892);
    const r = PROPERTIES.P7(s, { model: await loadModel(), tz: "Pacific/Auckland" } as any);
    for (const f of r.failures) console.log(JSON.stringify(f).slice(0, 300));
    assert.equal(r.failures.length, 0);
    // By hand: the graph's Sep 30 is Today's Sep 30, 258.837 KWD short.
    const k = s.checkDays.findIndex((m) => m.day === "2028-09-01");
    const at = s.checkDays[k];
    const [st] = buildAppStates(s, [at]);
    const g = appTriedSpend(st, at)!;
    const last = g[g.length - 1];
    assert.deepEqual(last, { day: "2028-09-30", amount: -258837, short: true });
  } finally {
    process.env.TZ = was;
  }
});
