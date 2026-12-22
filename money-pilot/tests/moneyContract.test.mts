// The scenario contract of the money framework (tests/money/types.ts) and
// its generator (tests/money/gen.ts), contract R2 (README §8.4 D19-D23,
// §10, §11; docs/money-rules/fixlog-R2-contract.md):
//   - every generated scenario keeps the contract's own rules (D19 answers
//     only on version-2 balances and only for items due that day, no D7 or
//     D21 answer from the released app, migration moments in order, edit
//     targets, references in range);
//   - the same seed gives the same scenario;
//   - the helpers for quarterly / yearly items and for event references;
//   - failures found while building the contract stay found.
//
// Regression tests marked todo until their fix lands, so `npm test` stays
// green. To see them fail (or pass, once fixed):
//   REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyContract.test.mts
process.env.TZ = "America/New_York";

import { test } from "node:test";
import assert from "node:assert/strict";
import { eventRefsOf, generate, scenarioEnd, templateDays, withEventRefs } from "./money/gen.ts";
import { cmpMoment } from "./money/days.ts";
import { appNumbersAt, buildAppState } from "./money/toApp.ts";
import type { Event, Scenario } from "./money/types.ts";

const todo = (id: string) => (process.env.REGRESSION_STRICT ? undefined : `${id}: not fixed yet`);

/** Every contract rule a generated scenario must keep; returns the broken ones. */
const contractProblems = (s: Scenario): string[] => {
  const out: string[] = [];
  const ev = s.events;
  if (!!s.migratedAt !== !!s.rolloverFrom) out.push("migratedAt is set exactly when rolloverFrom is");
  if (s.migratedAt && s.migratedAt.day.slice(0, 7) !== s.rolloverFrom) out.push("migratedAt is in the rolloverFrom month");
  const before = (m: Event["enteredAt"]) => !!s.migratedAt && cmpMoment(m, s.migratedAt) < 0;
  if (s.openingSameDay && s.rolloverFrom) out.push("no Setup answers on a legacy budget");
  for (const a of s.openingSameDay ?? []) if (a.occurrence !== s.start.day) out.push("Setup answers are for the setup day");
  const runs = s.migrationRuns ?? [];
  runs.forEach((m, k) => {
    if (k && cmpMoment(runs[k - 1], m) > 0) out.push("migration runs sorted");
    if (cmpMoment(m, s.start) <= 0 || m.day > scenarioEnd(s)) out.push("migration runs inside the horizon");
    if (s.migratedAt && cmpMoment(m, s.migratedAt) <= 0) out.push("migration runs after the migration");
  });
  // D19 later answers: at most one per occurrence, over all its ticks (D11 duplicates included).
  const answersPerOcc = new Map<string, number>();
  ev.forEach((e, j) => {
    for (const r of eventRefsOf(e)) if (r < 0 || r >= j) out.push(`event ${j} refers to ${r}`);
    if ((e.body.type === "wasInBalance" || e.body.type === "cardExcessIs") && before(e.enteredAt)) out.push(`event ${j}: the released app had no ${e.body.type}`);
    if (e.body.type === "wasInBalance") {
      const t = ev[e.body.eventIndex]?.body;
      if (t && (t.type === "tickPay" || t.type === "tickBill")) {
        const k = `${t.templateId}|${t.occurrence}`;
        answersPerOcc.set(k, (answersPerOcc.get(k) ?? 0) + 1);
      }
    }
    if (e.body.type === "edit") {
      const t = ev[e.body.eventIndex];
      if (!t || !["spend", "cardSpend", "income", "refund", "tickBill"].includes(t.body.type)) out.push(`event ${j}: edit of a ${t?.body.type}`);
    }
    if (e.body.type === "updateBalance") {
      if ((e.body.sameDay || e.body.v1Phone) && before(e.enteredAt)) out.push(`event ${j}: D19 answers or v1Phone before the migration`);
      if (e.body.v1Phone && (e.body.sameDay || !s.rolloverFrom)) out.push(`event ${j}: a version-1 phone gives no D19 answer, on a legacy budget only`);
      const seen = new Set<string>();
      for (const a of e.body.sameDay ?? []) {
        const k = "templateId" in a ? `t:${a.templateId}|${a.occurrence}` : `e:${a.eventIndex}`;
        if (seen.has(k)) out.push(`event ${j}: one answer per item`);
        seen.add(k);
        if ("templateId" in a) {
          // README §8.5 P-4 (approved 2026-12-21): a late item, due on an earlier day of the same month, is asked too.
          const lateItem = a.occurrence < e.enteredAt.day && a.occurrence.slice(0, 7) === e.enteredAt.day.slice(0, 7);
          if (a.occurrence !== e.enteredAt.day && !lateItem) out.push(`event ${j}: answer for an item of another day`);
        } else {
          const t = ev[a.eventIndex];
          if (!t || !(t.body.type === "spend" || t.body.type === "income") || t.at.day !== e.enteredAt.day || t.enteredAt.day >= t.at.day)
            out.push(`event ${j}: an entry answer names spending or income entered ahead for that day`);
        }
      }
    }
  });
  for (const [k, n] of answersPerOcc) if (n > 1) out.push(`${n} "was it in the balance" answers for ${k}`);
  return out;
};

test("generator: every scenario keeps the contract (2,000 of seed 20261216, 500 of a fresh seed)", () => {
  const problems: string[] = [];
  for (const [seed, count] of [[20261216, 2000], [4242017, 500]] as const)
    for (let i = 0; i < count && problems.length < 10; i++) for (const p of contractProblems(generate(seed, i))) problems.push(`seed ${seed} #${i}: ${p}`);
  assert.deepEqual(problems, []);
});

test("generator: the same seed and index give the same scenario", () => {
  for (const i of [0, 1, 32, 1117, 2860]) assert.equal(JSON.stringify(generate(20261216, i)), JSON.stringify(generate(20261216, i)));
});

test("generator: every contract R2 feature shows up in 2,000 scenarios", () => {
  const seen = { sameDayTemplate: 0, sameDayEntry: 0, unansweredDue: 0, migratedMid: 0, reruns: 0, v1Phone: 0, cardRefundNearPayment: 0, deleteAfterBalance: 0 };
  for (let i = 0; i < 2000; i++) {
    const s = generate(20261216, i);
    if (s.migratedAt && s.migratedAt.minute > 0) seen.migratedMid++;
    if ((s.migrationRuns ?? []).length) seen.reruns++;
    if (/d6left=/.test(s.note || "")) seen.unansweredDue++;
    if (/d21cardRefunds=/.test(s.note || "")) seen.cardRefundNearPayment++;
    if (/d22dup=/.test(s.note || "")) seen.deleteAfterBalance++;
    for (const e of s.events)
      if (e.body.type === "updateBalance") {
        if (e.body.v1Phone) seen.v1Phone++;
        for (const a of e.body.sameDay ?? []) "templateId" in a ? seen.sameDayTemplate++ : seen.sameDayEntry++;
      }
  }
  for (const [k, v] of Object.entries(seen)) assert.ok(v >= 20, `${k}: only ${v}`);
});

test("templateDays: quarterly and yearly items fall in their own months only (README D23 point 5)", () => {
  // Yearly on the 31st of February's cycle: clamped to the month's last day.
  assert.deepEqual(templateDays({ kind: "monthly", day: 31, interval: 12, anchorMonth: 2 }, "2027-01-01", "2028-12-31"), ["2027-02-28", "2028-02-29"]);
  // Quarterly from March: March, June, September, December.
  assert.deepEqual(templateDays({ kind: "monthly", day: 15, interval: 3, anchorMonth: 3 }, "2027-01-01", "2027-12-31"), ["2027-03-15", "2027-06-15", "2027-09-15", "2027-12-15"]);
  // Anchor month 12 with interval 3 is the same cycle.
  assert.deepEqual(templateDays({ kind: "monthly", day: 15, interval: 3, anchorMonth: 12 }, "2027-01-01", "2027-06-30"), ["2027-03-15", "2027-06-15"]);
  // No interval: every month, as before.
  assert.equal(templateDays({ kind: "monthly", day: 1 }, "2027-01-01", "2027-12-31").length, 12);
});

test("eventRefsOf / withEventRefs: D19 entry answers are references too, and go with their entry", () => {
  const bal: Event = {
    at: { day: "2027-01-05", minute: 600 },
    enteredAt: { day: "2027-01-05", minute: 600 },
    body: { type: "updateBalance", typed: 1000, sameDay: [{ eventIndex: 3, inBalance: true }, { templateId: "pay1", occurrence: "2027-01-05", inBalance: false }, { eventIndex: 1, inBalance: false }] },
  };
  assert.deepEqual(eventRefsOf(bal), [3, 1]);
  const moved = withEventRefs(bal, (i) => (i === 3 ? 2 : undefined));
  assert.deepEqual((moved.body as any).sameDay, [{ eventIndex: 2, inBalance: true }, { templateId: "pay1", occurrence: "2027-01-05", inBalance: false }]);
  const del: Event = { at: bal.at, enteredAt: bal.enteredAt, body: { type: "delete", eventIndex: 4 } };
  assert.deepEqual(eventRefsOf(del), [4]);
  assert.equal((withEventRefs(del, () => 0).body as any).eventIndex, 0);
});

// Found while building the contract (seed 20261216 #32, P3 balanceB, shrunk
// by hand): an autopay due on the balance's own day that the person left
// unanswered. README D19 point 4: it is "still due", held in Due and
// cash(t), and NOT taken from B until answered or ticked; D22: B equals the
// typed figure at the balance's moment, always.
// Hand calculation: setup Feb 1 with 5,000.00; Rent 833.71 autopay on the
// 29th, really taken in the night of Feb 29, so the bank shows 4,166.29;
// Update balance at 17:12 types 4,166.29 and gives no answer.
// B at 17:13 = X = 416629 (the app takes the autopay again: 333258).
// B at 23:59 = 416629 too (not taken from B while unanswered).
// Activated (fix-residue, 2026-12-17): passes since the fix-balance stage's D19/D22 work.
test("regression (contract R2, D19/D22): an unanswered autopay due on the balance's day leaves B at the typed figure", () => {
  const s: Scenario = {
    seed: 0,
    index: 0,
    currency: { code: "USD", digits: 2 },
    start: { day: "2028-02-01", minute: 540 },
    openingBalance: 500000,
    goal: 0,
    pay: [],
    bills: [{ id: "bill1", name: "Rent", amount: 83371, rhythm: { kind: "monthly", day: 29 }, autoPay: true, amountVaries: false, from: "2028-02-01" }],
    events: [{ at: { day: "2028-02-29", minute: 1032 }, enteredAt: { day: "2028-02-29", minute: 1032 }, body: { type: "updateBalance", typed: 416629 } }],
    checkDays: [{ day: "2028-02-29", minute: 1033 }],
    note: "budget=feasible; end=2028-02-29",
  };
  for (const at of [{ day: "2028-02-29", minute: 1033 }, { day: "2028-02-29", minute: 1439 }]) {
    const n = appNumbersAt(buildAppState(s, at), at);
    assert.equal(n.B, 416629, `B at ${at.day} ${at.minute}`);
  }
});
