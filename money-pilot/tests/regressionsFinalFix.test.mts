// Regression tests for the findings of the final validation's first frozen
// run (iteration 1, freeze 2d9b5a90b676, 2026-12-18; stage fix-1,
// docs/money-rules/fixlog-R2-fix-1.md). Each finding is written out here
// with its figures worked by hand in whole minor units from
// docs/money-rules/README.md:
//   FF-1, FF-2  the generator's contract (harness items #46, #86403,
//               #82243): fixed in tests/money/gen.ts, active.
//   FF-3        D21 after a D22 delete (#82243 without the answer the app
//               never asked for): app and both models agree, active.
//   FF-4        D19 Yes, then skip, then tick (#10750): README gap
//               (PROPOSED P-13), a todo until the user rules.
//   FF-5, FF-6  the two reference models disagree on a part-paid bill on a
//               version-1 balance's own day (R-6, PROPOSED P-12), and the
//               saved disagreements of tests/money/found/oracles/: the
//               figures written out (active) and the agreement (a todo per
//               file until the user rules; no model changes before that).
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsFinalFix.test.mts
// REGRESSION_STRICT=1: a test whose fix has not landed fails instead of
// being a todo.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import type { Moment, Numbers, Scenario } from "./money/types.ts";
import { generate, templateSchedule } from "./money/gen.ts";
import { numbersAt as model1At } from "./money/model.ts";
import { numbersAt2 as model2At } from "./money/model2.ts";
import { cmpMoment } from "./money/days.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { setRolloverFrom } from "../src/services/savingsPlan.ts";

afterEach(() => {
  setIncomeConfirmedFrom(null);
  setRolloverFrom(null);
});

const ZONES = ["America/New_York", "Pacific/Auckland", "Pacific/Honolulu", "UTC"];
const inZones = (run: () => void) => {
  const was = process.env.TZ;
  try {
    for (const tz of ZONES) {
      process.env.TZ = tz;
      run();
    }
  } finally {
    process.env.TZ = was;
  }
};
const inZone = <T,>(tz: string, run: () => T): T => {
  const was = process.env.TZ;
  process.env.TZ = tz;
  try {
    return run();
  } finally {
    process.env.TZ = was;
  }
};

const mo = (day: string, minute: number): Moment => ({ day, minute });
type Key = keyof Numbers;
const appAt = (s: Scenario, at: Moment) => appNumbersAt(buildAppState({ ...s, checkDays: [at] }, at), at, { most: false });
const pick = (n: Numbers, keys: Key[]) => Object.fromEntries(keys.map((k) => [k, n[k]]));
const todo = (why: string) => ({ todo: process.env.REGRESSION_STRICT ? undefined : why });
const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

// ---------------------------------------------------------------------------
// FF-1, FF-2: the generator's contract. The app only offers occurrences its
// templates have, and only asks the D21 question about a payment above what
// it holds as owed. Checked here independently of gen.ts's own checker.

/** Ticks, payments of the rest and skips that name an occurrence their template does not have when they are made. */
const impossibleTicks = (s: Scenario): string[] => {
  const out: string[] = [];
  const templates = [...s.pay, ...s.bills];
  s.events.forEach((e, i) => {
    const b = e.body;
    if (!(b.type === "tickPay" || b.type === "tickBill" || b.type === "payRest" || b.type === "skip")) return;
    const t = templates.find((x) => x.id === b.templateId);
    if (!t) return;
    // The template's edits made before the entry, in the order made.
    const edits = s.events.slice(0, i).flatMap((x) =>
      x.body.type === "editTemplate" && x.body.templateId === t.id
        ? [{ fromMonth: x.body.fromMonth, ...(x.body.amount !== undefined ? { amount: x.body.amount } : {}), ...(x.body.day !== undefined ? { day: x.body.day } : {}) }]
        : []
    );
    if (!templateSchedule(t, edits, b.occurrence, b.occurrence).some((o) => o.day === b.occurrence)) out.push(`#${i} ${b.type} ${t.id} ${b.occurrence}`);
  });
  return out;
};

test("FF-1: the generator never ticks an occurrence its template does not have when the tick is made (seed 762764649 #46, #86403; seed 20261216 #64801)", () => {
  // #46 (USD): Water 221.08 monthly on the 31st. Tue Jun 29, 2027 20:15:
  //   Water moves to the 1st from July. The generator's tick of "Jul 1" was
  //   made at 16:20 the same day, before that edit: the app had no Jul 1
  //   occurrence to tick (June's is Jun 30, July's would have been Jul 31).
  //   Now the tick is made at 20:16, just after the edit.
  const s46 = generate(762764649, 46);
  assert.deepEqual(impossibleTicks(s46), [], "#46");
  const edit = s46.events.findIndex((e) => e.body.type === "editTemplate" && e.body.templateId === "bill2");
  const tick = s46.events.findIndex((e) => e.body.type === "tickBill" && e.body.occurrence === "2027-07-01");
  assert.ok(edit >= 0 && tick > edit, "#46: the Jul 1 tick comes after the edit that creates Jul 1");
  assert.deepEqual(s46.events[tick].enteredAt, mo("2027-06-29", 1216));
  // #86403 (USD): Rent 3,006.33 monthly on the 15th. Two edits for February
  //   2028: Jan 4 "day 6", then Jan 26 "day 31". The later edit wins (the
  //   app and both models apply edits in the order made), so February's rent
  //   is due Feb 29. The generator followed the first edit and ticked "Feb 6",
  //   a day the rent no longer has. Now it ticks Feb 29.
  const s864 = generate(762764649, 86403);
  assert.deepEqual(impossibleTicks(s864), [], "#86403");
  const feb = s864.events.filter((e) => e.body.type === "tickBill" && e.body.templateId === "bill1" && e.body.occurrence.startsWith("2028-02"));
  assert.deepEqual(feb.map((e) => (e.body as any).occurrence), ["2028-02-29"], "#86403: February's rent tick names Feb 29");
  // #64801 (the known harness item of the big runs, same cause as #86403).
  assert.deepEqual(impossibleTicks(generate(20261216, 64801)), [], "#64801");
  // And none in a sweep of both seeds.
  for (const seed of [20261216, 762764649]) {
    const bad: string[] = [];
    for (let i = 0; i < 600; i++) for (const x of impossibleTicks(generate(seed, i))) bad.push(`${seed} #${i}: ${x}`);
    assert.deepEqual(bad, [], `seed ${seed} #0-599`);
  }
});

test("FF-1b: gen.ts contractIssues reports a tick the template cannot have (the shrinker rejects candidates that add one; run.ts validFor)", async () => {
  const gen: any = await import("./money/gen.ts");
  assert.equal(typeof gen.contractIssues, "function", "gen.ts exports contractIssues");
  // Shrunk #46 of the frozen run: the shrinker dropped the edit, which left
  // a tick of "Jul 1" for a bill due on the 31st.
  const s = json("./money/found/oracles/ORA_R6_legacyPartTickV1Day-762764649-749.json").scenario as Scenario;
  assert.deepEqual(gen.contractIssues(s), [], "a valid scenario has none");
  const bad: Scenario = {
    ...s,
    events: [{ at: mo("2028-12-20", 600), enteredAt: mo("2028-12-20", 600), body: { type: "tickBill", templateId: "bill3", occurrence: "2028-12-30", amount: 89643, method: "manual" } }],
  };
  assert.equal(gen.contractIssues(bad).length, 1, "Dec 30 is not an occurrence of a bill due on the 31st");
  assert.deepEqual(impossibleTicks(bad).length, 1);
});

test("FF-2: the generator answers the D21 question 'older debt' only for a payment above what the app holds as owed (seed 762764649 #82243; README D21 points 2-3)", () => {
  // #82243 (KWD, UTC). Card purchases before the Jan 27, 2028 18:32
  //   payment: 56.407 + 29.329 + 10.424 + 68.855 + 38.136 + 33.836 + 61.584
  //   + 40.878 + 96.879 (a purchase typed by mistake, deleted Jan 28) =
  //   436.328 owed as the app held it. The payment, 389.617, is not above
  //   that: the app asks nothing (D21 point 2: only a payment exceeding the
  //   verified outstanding debt is "extra"). The generator left the mistake
  //   out of its own figure (339.449), saw an extra of 50.168 and answered
  //   "older debt"; after the Jan 28 delete the payment is above what is
  //   owed, and model 1 read that stale answer (L 881.04 lower than the app).
  //   Now no answer is generated there.
  const s = generate(762764649, 82243);
  const pay = s.events.findIndex((e) => e.body.type === "cardPayment" && e.body.amount === 389617);
  assert.ok(pay >= 0, "the Jan 27 payment");
  assert.notEqual(s.events[pay + 1]?.body.type, "cardExcessIs", "no D21 answer after it");
  // Every "older debt" answer of this scenario follows a payment above model.ts's C at the payment's moment.
  inZone("UTC", () => {
    s.events.forEach((e, i) => {
      if (e.body.type !== "cardExcessIs" || e.body.answer !== "olderBalance") return;
      let j = i - 1;
      while (j >= 0 && s.events[j].body.type !== "cardPayment") j--;
      const p = s.events[j];
      const at = cmpMoment(p.at, p.enteredAt) > 0 ? p.at : p.enteredAt;
      const known: Scenario = { ...s, events: s.events.slice(0, j).filter((x) => cmpMoment(x.at, p.at) <= 0 || !/^card|refund/.test(x.body.type)), checkDays: [at] };
      assert.ok((p.body as any).amount > Math.max(model1At(known, at).C, 0), `answer #${i}: payment above C`);
    });
  });
});

// ---------------------------------------------------------------------------
// FF-3: D21 after a D22 delete, as the app sees it.

test("FF-3: a card payment that becomes 'extra' only when an earlier purchase is deleted stays a card credit; app and both models agree (seed 762764649 #82243 without the unasked answer; README D21 points 2-3, D22 points 1-2)", () => {
  // KWD, UTC. Card purchases Jan 5-25, 2028: 56.407 + 29.329 + 10.424 +
  //   68.855 + 33.836 + 61.584 + 40.878 = 301.313; Jan 27 15:05 Fuel 96.879
  //   (deleted Jan 28 17:05); Jan 27 18:32 card payment 389.617 (not above
  //   the 398.192 then owed: no question); Jan 30 refund 68.756 to the card.
  // After the delete: 301.313 - 389.617 = -88.304, a card credit (D21: never
  //   discarded, not bank cash); the refund lowers it to -157.060.
  // B = 195.586 - 389.617 = -194.031 (the payment is the only bank entry).
  // No pay, no bills, goal 0: L = B - C = -194.031 + 157.060 = -36.971, and
  //   A = B = -194.031 (a card credit is never bank cash).
  // Open README question (PROPOSED P-14): should the D21 question be asked
  //   when a later change (this delete) makes a payment extra?
  const purchases: [string, number, number, number][] = [
    ["2028-01-05", 1314, 1316, 56407],
    ["2028-01-05", 1393, 1410, 29329],
    ["2028-01-11", 1141, 1145, 10424],
    ["2028-01-15", 734, 736, 68855],
    ["2028-01-22", 1256, 1256, 33836],
    ["2028-01-24", 1220, 1220, 61584],
    ["2028-01-25", 1193, 1193, 40878],
    ["2028-01-27", 905, 905, 96879],
  ];
  const s: Scenario = {
    seed: 762764649,
    index: 82243,
    currency: { code: "KWD", digits: 3 },
    start: mo("2028-01-05", 1158),
    openingBalance: 195586,
    goal: 0,
    pay: [],
    bills: [],
    events: [
      ...purchases.map(([day, at, entered, amount]) => ({ at: mo(day, at), enteredAt: mo(day, entered), body: { type: "cardSpend" as const, amount, name: "Card", category: "Shopping", method: "manual" as const } })),
      { at: mo("2028-01-27", 1112), enteredAt: mo("2028-01-27", 1112), body: { type: "cardPayment", amount: 389617 } },
      { at: mo("2028-01-28", 1025), enteredAt: mo("2028-01-28", 1025), body: { type: "delete", eventIndex: 7 } },
      { at: mo("2028-01-30", 1012), enteredAt: mo("2028-01-30", 1031), body: { type: "refund", amount: 68756, to: "card", name: "Refund", method: "manual" } },
    ],
    checkDays: [],
    note: "regressionsFinalFix FF-3",
  };
  const at = mo("2028-01-31", 810);
  inZones(() => {
    const want = { B: -194031, C: -157060, L: -36971, A: -194031 };
    const keys: Key[] = ["B", "C", "L", "A"];
    assert.deepEqual(pick(appAt(s, at), keys), want, `app ${process.env.TZ}`);
    assert.deepEqual(pick(model1At({ ...s, checkDays: [at] }, at), keys), want, `model.ts ${process.env.TZ}`);
    assert.deepEqual(pick(model2At({ ...s, checkDays: [at] }, at), keys), want, `model2.ts ${process.env.TZ}`);
  });
});

// ---------------------------------------------------------------------------
// FF-4: D19 Yes, then skip, then tick (README gap, PROPOSED P-13).

test("FF-4: a bill answered 'Yes, already in this balance' at Setup, then skipped, then ticked keeps B at the balance (seed 762764649 #10750; README D19 points 2 and 5)", todo("D19 Yes then skip (README gap, triage-2 #4495; PROPOSED P-13): after the skip the app treats the later tick as new money out"), () => {
  // Found P11_B_d19-billYesSkipThenTick.json (Run B, New York, 2 events),
  // KWD. Set up Sun Aug 9, 2026 20:28 with 1,946.214. Water 13.059 every
  // week from Sun Aug 9, by hand. Setup asks "Is Water (Aug 9) already in
  // this balance?" Yes (D19 point 2: paid, inside the balance).
  // 21:27: the Aug 9 Water is skipped. 23:14: it is ticked, 13.059.
  // D19 point 5: "Answered Yes: the tick is the same money. It counts once;
  //   ... B does not change": B = 1,946.214 (both models).
  // The app: 1,946.214 - 13.059 = 1,933.155 (the skip undid the Yes, so the
  //   tick is read as new money out; the cautious side, 13.059 under).
  // Due after the tick: Aug 16, 23 and 30, 3 x 13.059 = 39.177 (all agree).
  const f = json("./money/found/P11_B_d19-billYesSkipThenTick.json");
  const s = f.scenario as Scenario;
  inZones(() => {
    assert.deepEqual(pick(appAt(s, mo("2026-08-09", 1300)), ["B", "Due"]), { B: 1946214, Due: 39177 }, "after the skip");
    assert.deepEqual(pick(appAt(s, mo("2026-08-09", 1394)), ["B", "Due"]), { B: 1946214, Due: 39177 }, "after the tick");
  });
});

// ---------------------------------------------------------------------------
// FF-5, FF-6: the reference models' disagreement R-6 and the saved
// disagreements (tests/money/found/oracles/).

test("FF-5 (R-6, written out): a bill due on a version-1 balance's own day in a legacy month, part-paid before it: app = model.ts take the rest after the balance, model2.ts does not (seed 762764649 #749; README §10.2 M3 (b), §10.3, D19 point 1)", () => {
  // ORA_R6_legacyPartTickV1Day-762764649-749 (BHD). Set up Dec 9, 2028 with
  //   786.060; Streaming 89.643 monthly on the 31st, by hand. Legacy budget:
  //   rolloverFrom January 2029, migrated Jan 1 00:00.
  // Dec 31 16:11 (entered 16:19): Streaming ticked 37.291, below its amount.
  // Dec 31 20:11: Update balance 146.867 (saved before the migration: a
  //   version-1 balance, M3 records the released app's readings).
  // Rest of the bill: 89.643 - 37.291 = 52.352.
  // model.ts and the app: the rest is still unpaid (A.4.4 "a partly paid
  //   bill is not settled"); M3 (b) records false for it (the released app
  //   counted a bill by hand when ticked), and §10.3 treats a legacy bill
  //   left unpaid as paid on its day, so it leaves B after the balance:
  //   B = 146.867 - 52.352 = 94.515; S (legacy, protected) = 94.515.
  // model2.ts: the tick made before the balance settles the occurrence (D19
  //   point 1, "ticked" items are not asked): B = S = 146.867.
  // L (-89.643) and A agree. PROPOSED P-12: the cautious first reading.
  const f = json("./money/found/oracles/ORA_R6_legacyPartTickV1Day-762764649-749.json");
  const s = f.scenario as Scenario;
  const at = f.moment as Moment;
  inZones(() => {
    assert.deepEqual(pick(appAt(s, at), ["B", "S", "L"]), { B: 94515, S: 94515, L: -89643 }, `app ${process.env.TZ}`);
    assert.deepEqual(pick(model1At(s, at), ["B", "S", "L"]), { B: 94515, S: 94515, L: -89643 }, `model.ts ${process.env.TZ}`);
    assert.deepEqual(pick(model2At(s, at), ["B", "S", "L"]), { B: 146867, S: 146867, L: -89643 }, `model2.ts ${process.env.TZ}`);
  });
  // The other five of the class differ by exactly the unpaid rest (scheduled - ticked).
  for (const [name, rest] of [
    ["ORA_R6_legacyPartTickV1Day-762764649-1403", 20394 - 20008],
    ["ORA_R6_legacyPartTickV1Day-762764649-3101", 42370 - 40935],
    ["ORA_R6_legacyPartTickV1Day-762764649-3740", 2906 - 2786],
    ["ORA_R6_legacyPartTickV1Day-762764649-6421", 859018 - 673728],
    ["ORA_R6_legacyPartTickV1Day-20261216-4835", 766 - 431],
  ] as const) {
    const g = json(`./money/found/oracles/${name}.json`);
    const [a, b] = inZone(g.tz, () => [model1At(g.scenario, g.moment), model2At(g.scenario, g.moment)]);
    assert.equal(b.B - a.B, rest, `${name}: B differs by the unpaid rest`);
  }
});

const ORACLE_DIR = new URL("./money/found/oracles/", import.meta.url);
/** Each saved disagreement: model.ts and model2.ts give the same numbers at its moment. */
const modelsAgree = (base: string) => () => {
  const f = json(`./money/found/oracles/${base}.json`);
  const [a, b] = inZone(f.tz, () => [model1At(f.scenario, f.moment), model2At(f.scenario, f.moment)]);
  const differ = Object.keys(a).filter((k) => JSON.stringify((a as any)[k]) !== JSON.stringify((b as any)[k]));
  assert.deepEqual(differ, [], `${base} at ${f.moment.day} ${f.moment.minute}: ${differ.map((k) => `${k} ${JSON.stringify((a as any)[k])} vs ${JSON.stringify((b as any)[k])}`).join("; ").slice(0, 400)}`);
};
const R6 = "R-6 (README gap, PROPOSED P-12): a part-paid bill on a version-1 balance's day; no model change before the user rules";

test("FF-6: every saved disagreement of the two models has its own test below", () => {
  const files = readdirSync(ORACLE_DIR).filter((f) => f.endsWith(".json"));
  const self = readFileSync(new URL(import.meta.url), "utf8");
  assert.equal(files.length, 8, "saved disagreements");
  for (const f of files) assert.ok(self.includes(`test("FF-6 ${f.replace(/\.json$/, "")}:`), `${f} has a test`);
});
test("FF-6 ORA_R6_legacyPartTickV1Day-762764649-749: model.ts and model2.ts agree (BHD, New York)", todo(R6), modelsAgree("ORA_R6_legacyPartTickV1Day-762764649-749"));
test("FF-6 ORA_R6_legacyPartTickV1Day-762764649-1403: model.ts and model2.ts agree (JPY, New York)", todo(R6), modelsAgree("ORA_R6_legacyPartTickV1Day-762764649-1403"));
test("FF-6 ORA_R6_legacyPartTickV1Day-762764649-3101: model.ts and model2.ts agree (KWD, New York)", todo(R6), modelsAgree("ORA_R6_legacyPartTickV1Day-762764649-3101"));
test("FF-6 ORA_R6_legacyPartTickV1Day-762764649-3740: model.ts and model2.ts agree (EUR, New York)", todo(R6), modelsAgree("ORA_R6_legacyPartTickV1Day-762764649-3740"));
test("FF-6 ORA_R6_legacyPartTickV1Day-762764649-6421: model.ts and model2.ts agree (KWD, New York)", todo(R6), modelsAgree("ORA_R6_legacyPartTickV1Day-762764649-6421"));
test("FF-6 ORA_R6_legacyPartTickV1Day-20261216-4835: model.ts and model2.ts agree (GBP, New York)", todo(R6), modelsAgree("ORA_R6_legacyPartTickV1Day-20261216-4835"));
test("FF-6 ORA_R4_payTickThenSkip-20261216-4378: model.ts and model2.ts agree (USD, New York)", todo("R-4 (README gap, model-changes.md model2 readings): a pay tick and then a 'didn't come' skip of the same occurrence"), modelsAgree("ORA_R4_payTickThenSkip-20261216-4378"));
test("FF-6 ORA_shareOrder_samePayDay-762764649-6328: model.ts and model2.ts agree (USD, New York)", todo("same-day share order (README gap, triage-2): the order of two pays on one day for the cumulative rounding of saving shares, 1 minor unit"), modelsAgree("ORA_shareOrder_samePayDay-762764649-6328"));
