// Found in the it12 validation runs (2026-12-28), a permanent test.
//
// K-1 Today is never more than Left to spend (README §5.4: today ≤ min(L, A)).
// Since the user's rule of 2026-12-26 a take-out counts in full on its day.
// In a month already overspent without it, the run spreads the deficit thin
// over the days left while the take-out comes in whole today, so the run
// alone gave more than the whole month holds; Today was only held to A.
// Run B (seed 762764649), scenario #74937, Pacific/Honolulu, read Aug 1 2028
// at 18:00: weekly pay; 1,176.12 taken out of savings that afternoon. The
// app and both reference calculators agree: L = 639.30, A = 660.45 (this
// scenario's currency has three digits). it12 showed 660.45 for today:
// 21.15 more than the month has left. Today now shows L, 639.30.
process.env.TZ = "Pacific/Honolulu";

import { test } from "node:test";
import assert from "node:assert/strict";
import { generate } from "./money/gen.ts";
import { numbersAt } from "./money/model.ts";
import { numbersAt2 } from "./money/model2.ts";
import { buildAppStates, appNumbersAt, appTodayAmount } from "./money/toApp.ts";

test("K-1 a take-out in an overspent month never lifts Today above Left to spend (generated #74937, seed 762764649)", () => {
  const s = generate(762764649, 74937);
  const at = { day: "2028-08-01", minute: 1080 };
  // The take-out of the afternoon is there.
  assert.ok(s.events.some((e) => e.body.type === "takeFromSavings" && e.at.day === at.day && e.at.minute < at.minute));
  const st = buildAppStates(s, [at])[0];
  const app = appNumbersAt(st, at, { most: false });
  const m = numbersAt(s, at);
  const m2 = numbersAt2(s, at);
  for (const [name, n] of [["model.ts", m], ["model2.ts", m2]] as const) {
    assert.equal(n.L, 63930, `${name} L`);
    assert.equal(n.A, 66045, `${name} A`);
  }
  assert.equal(app.L, 63930);
  assert.equal(app.A, 66045);
  const today = appTodayAmount(st, at);
  assert.equal(today.kind, "today");
  assert.ok(today.amount <= Math.min(app.L, app.A), `today ${today.amount} must not pass min(L, A) = ${Math.min(app.L, app.A)}`);
  assert.equal(today.amount, 63930, "Left to spend, the smaller of the two (it12: 66045)");
});
