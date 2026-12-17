import { test } from "node:test";
import assert from "node:assert/strict";
import { carryStartOf, migrate, EMPTY_PLAN, applyEdit } from "../src/services/savingsPlan.ts";
import { savingsJar, carryInto } from "../src/services/savings.ts";
import { monthFigures } from "../src/services/monthSummary.ts";

const noon = (day: number, month: number, year = 2026) => new Date(year, month, day, 12).getTime();
let n = 0;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `t${++n}`, type, amount, date, description: type, category: type === "income" ? "Salary" : "Food", createdAt: date, ...extra,
});
const OCT = 2026 * 12 + 9, NOV = OCT + 1, DEC = OCT + 2;

test("a budget that had the switch off: counts from this month, fixed for good, then adds up month after month", () => {
  const nov20 = new Date(2026, 10, 20, 15);
  const old = { ...EMPTY_PLAN, carry: "off" as const };
  // Before the owner's phone fixes it: this month (November), as nothing
  // earlier was kept apart (a balance given in November already counts it).
  assert.equal(carryStartOf(old, nov20), NOV);
  // The owner's phone fixes it once, from this month.
  const fixed = migrate(old, { goal: null, carry: null }, { ownBudget: true, now: nov20, by: "u" })!;
  assert.equal(fixed.carry, NOV);
  assert.equal(fixed.rev, old.rev + 1);
  // A month later it has not moved: November and December both count.
  const jan5 = new Date(2027, 0, 5, 9);
  assert.equal(carryStartOf(fixed, jan5), NOV);
  // Never chosen: from last month, as before.
  assert.equal(migrate(EMPTY_PLAN, { goal: null, carry: null }, { ownBudget: true, now: nov20 })!.carry, OCT);
  // Nothing more to fix next time.
  assert.equal(migrate(fixed, { goal: null, carry: null }, { ownBudget: true, now: jan5 }), null);
  // A partner never changes it.
  assert.equal(migrate(old, { goal: null, carry: null }, { ownBudget: false, now: nov20 }), null);
});

test("the jar with leftover always on: months, moves and take-outs add up, and a reset starts again", () => {
  // September (before the start) left 999: not counted. October left 400,
  // November 250 with 100 moved in; December: 60 taken out, 30 moved in.
  const txs = [
    entry("income", 2000, noon(1, 8)), entry("expense", 1001, noon(5, 8)),
    entry("income", 2000, noon(1, 9)), entry("expense", 1600, noon(5, 9)),
    entry("income", 2000, noon(1, 10)), entry("expense", 1650, noon(5, 10)),
    entry("expense", 100, noon(15, 10), { toSavings: true, category: "Savings" }),
    entry("income", 2000, noon(1, 11)),
    entry("income", 60, noon(3, 11), { fromSavings: true, category: "Savings" }),
    entry("expense", 30, noon(4, 11), { toSavings: true, category: "Savings" }),
  ];
  const now = new Date(2026, 11, 5, 15);
  const start = carryStartOf({ ...EMPTY_PLAN, carry: OCT }, now);
  const jar = savingsJar(txs, [], start, 0, now);
  // October 400 + November 250 (after its 100 move) + moves 100 + 30 − 60.
  assert.equal(jar.total, 400 + 250 + 100 + 30 - 60);
  assert.equal(carryInto(txs, [], start, DEC, now), 650);
  // The reset ("start counting from this month") leaves only the moves.
  const reset = applyEdit({ ...EMPTY_PLAN, carry: OCT }, { kind: "carry", value: DEC });
  assert.equal(savingsJar(txs, [], carryStartOf(reset, now), 0, now).total, 100 + 30 - 60);
  // Today: the take-out raises the day, the move lowers it (December). The
  // jar holds 100 moved in on Dec 2, so the 60 taken out is savings coming
  // back (D3: a take-out beyond the savings is refused and is not cash).
  const base = [txs[7], entry("expense", 100, noon(2, 11), { toSavings: true, category: "Savings" })];
  const plain = monthFigures(base, [], 0, now).today!.perDay;
  const withTake = monthFigures([...base, txs[8]], [], 0, now).today!.perDay;
  assert.ok(withTake > plain, "taking out gives more to spend");
  const withMove = monthFigures([...base, txs[8], txs[9]], [], 0, now).today!;
  assert.ok(withMove.left < monthFigures([...base, txs[8]], [], 0, now).today!.left, "moving in takes from today");
});
