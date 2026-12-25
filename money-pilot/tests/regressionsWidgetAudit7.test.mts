// Permanent regression tests from the audit of the it9 freeze (2026-12-24,
// audit7 probes): the widget's later days must be Today's own reading of
// each day for entries dated ahead, made later than the reading moment
// (Today first opened earlier in the day), the partner's clock ahead, a
// P-10 direct deposit in question, balances dated later today, plans by
// month and the month's last days. Both failed on it9 (the derived shortcut)
// and pass on it8 and here.
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsWidgetAudit7.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { monthFigures, laterMonthsOf } from "../src/services/monthSummary.ts";
import { widgetMonthOf, widgetReadingOn } from "../src/services/widgetFigures.ts";
import { budgetStatusOf } from "../src/services/budgetStatus.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { goalIn, monthIndexOf, carryStartOf } from "../src/services/savingsPlan.ts";
import { carryOf } from "../src/services/savings.ts";
import { cardOwed } from "../src/services/creditCard.ts";

const DEC = 11;
const at = (d: number, h = 12, mi = 0) => new Date(2026, DEC, d, h, mi).getTime();
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({ id: `e${n++}`, type, amount, date, createdAt: Math.min(date, at(3, 8)) - 3600000, description: "x", category: "Other", userId: "u", ...extra });
const template = (id: string, type: string, amount: number, start: number, extra: any = {}) => ({ id, type, amount, name: id, category: "Other", frequency: "monthly", startDate: start, createdAt: at(1) - 86400000 * 40, isActive: true, userId: "u", ...extra });
const tick = (t: any, d: number, extra: any = {}) => ({ id: `t${n++}`, type: t.type, amount: t.amount, description: t.name, recurringTransactionId: t.id, scheduledFor: at(d), date: at(d), createdAt: at(d), userId: t.userId ?? "u", ...extra });
const k = (o: any) => JSON.stringify(o && { left: o.left, short: o.held?.short ?? null, inHand: o.held?.inHand ?? null, until: o.held?.until ?? null, perDay: o.perDay, av: o.waiting?.available ?? null });

const base = () => {
  const pay = template("salary", "income", 2000, at(1));
  const pay2 = template("pay2", "income", 900, at(18));
  const rent = template("rent", "expense", 700, at(26));
  return { pay, pay2, rent, rec: [pay, pay2, rent], txs: [tick(pay, 1), entry("expense", 400, at(2))] as any[] };
};
const cases: [string, () => { txs: any[]; rec: any[]; plan: any; now: Date }][] = [
  ["one-off income entered ahead for Dec 10, never ticked (ahead + overdue)", () => {
    const b = base();
    b.txs.push(entry("income", 500, at(10), { createdAt: at(3, 8) }));
    return { ...b, plan: 300, now: new Date(2026, DEC, 3, 9) };
  }],
  ["card purchase dated Dec 20", () => {
    const b = base();
    b.txs.push(entry("expense", 250, at(20), { paymentType: "credit", createdAt: at(3, 8) }));
    return { ...b, plan: 300, now: new Date(2026, DEC, 3, 9) };
  }],
  ["refund + from-savings + jar move dated ahead", () => {
    const b = base();
    b.txs.push(entry("income", 60, at(12), { refund: true, createdAt: at(3, 8) }));
    b.txs.push(entry("income", 80, at(14), { fromSavings: true, createdAt: at(3, 8) }));
    b.txs.push(entry("expense", 100, at(16), { toSavings: true, createdAt: at(3, 8) }));
    return { ...b, plan: 300, now: new Date(2026, DEC, 3, 9) };
  }],
  ["partner clock 5 min ahead: spend dated Jan 5 made today 09:05, now 09:01", () => {
    const b = base();
    b.txs.push(entry("expense", 350, new Date(2027, 0, 5, 12).getTime(), { createdAt: at(3, 9, 5), userId: "p" }));
    return { ...b, plan: 300, now: new Date(2026, DEC, 3, 9, 1) };
  }],
  ["own spend dated Jan 5 made 08:00 + partner entry made 09:05 dated today", () => {
    const b = base();
    b.txs.push(entry("expense", 350, new Date(2027, 0, 5, 12).getTime(), { createdAt: at(3, 8) }));
    b.txs.push(entry("expense", 20, at(3, 9, 5), { createdAt: at(3, 9, 5), userId: "p" }));
    return { ...b, plan: 300, now: new Date(2026, DEC, 3, 9, 1) };
  }],
  ["P-10: direct deposit Dec 15 ticked ahead, held by a balance, tick deleted", () => {
    const pay = template("salary", "income", 2000, at(1));
    const dd = template("dd", "income", 900, at(15), { autoPay: true });
    const rent = template("rent", "expense", 700, at(26));
    const bal = { id: "bal", type: "income", amount: 0, isAdjustment: true, date: at(3, 8), createdAt: at(3, 8), userId: "u", aheadIn: ["tick-dd-2026-12-15"], description: "Balance" };
    return { rec: [pay, dd, rent], txs: [tick(pay, 1), entry("expense", 400, at(2)), bal], plan: 300, now: new Date(2026, DEC, 3, 9) };
  }],
  ["typed balance dated later today (18:00), now 09:00", () => {
    const b = base();
    b.txs.push({ id: "bal2", type: "expense", amount: 120, isAdjustment: true, date: at(3, 18), createdAt: at(3, 8, 50), userId: "u", description: "Balance" });
    return { ...b, plan: 300, now: new Date(2026, DEC, 3, 9) };
  }],
  ["pay in question (inQuestion on an occurrence via sameDay answer No) + plan change Jan", () => {
    const b = base();
    const plan = { [String(monthIndexOf(new Date(2026, DEC, 1)))]: { amount: 300, seq: 1 }, [String(monthIndexOf(new Date(2027, 0, 1)))]: { amount: 1200, seq: 2 } };
    return { ...b, plan, now: new Date(2026, DEC, 17, 22) };
  }],
  ["month's last-but-one day, pay Dec 31", () => {
    const pay = template("salary", "income", 2000, at(1));
    const pay2 = template("pay2", "income", 900, at(31));
    return { rec: [pay, pay2], txs: [tick(pay, 1), entry("expense", 1500, at(2))], plan: 300, now: new Date(2026, DEC, 30, 23, 50) };
  }],
];

for (const tz of ["America/New_York", "Pacific/Auckland"]) {
  test(`audit7 probe A7: widget later days = Today and the check-in, targeted cases (${tz})`, () => {
    const was = process.env.TZ;
    process.env.TZ = tz;
    try {
    const fails: string[] = [];
    for (const [name, make] of cases) {
      setIncomeConfirmedFrom(at(1) - 86400000 * 60);
      const { txs, rec, plan, now } = make();
      const carried = carryOf(txs, rec, plan, carryStartOf(plan, now), monthIndexOf(now), now);
      const later = laterMonthsOf(txs, rec, (d: Date) => goalIn(plan, d), now);
      const w = widgetMonthOf(txs, rec, plan, now, carried, cardOwed(txs, rec, now).owed, later);
      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      let diff = 0;
      for (let d = now.getDate() + 1; d <= last; d++) {
        const X = new Date(now.getFullYear(), now.getMonth(), d);
        const r = widgetReadingOn(w, X, false);
        const cX = carryOf(txs, rec, plan, carryStartOf(plan, X), monthIndexOf(X), X);
        const f = monthFigures(txs, rec, plan, X, cX);
        const X9 = new Date(now.getFullYear(), now.getMonth(), d, 9);
        const bs = budgetStatusOf(txs, rec, plan, X9, carryOf(txs, rec, plan, carryStartOf(plan, X9), monthIndexOf(X9), X9));
        if (r.left !== f.left || r.saving !== f.saving || k(r.reading) !== k(f.today) || bs.remainingBudget !== r.left) {
          diff++;
          if (diff <= 3) fails.push(`${tz} ${name} Dec ${d}: widget L ${r.left} S ${r.saving} ${k(r.reading)} | Today L ${f.left} S ${f.saving} ${k(f.today)} | check-in L ${bs.remainingBudget}`);
        }
      }
      console.log(`${tz} ${name}: ${diff} differing days`);
      setIncomeConfirmedFrom(null);
    }
    for (const x of fails) console.log(x);
    assert.equal(fails.length, 0);
    } finally {
      process.env.TZ = was;
      setIncomeConfirmedFrom(null);
    }
  });
}

test("audit7 probe A7b: an entry for Jan 5 typed at 10:00, with Today first read at 07:00, counts on every later widget day as on Today (L 1,350, not 1,700)", () => {
  const at = (d: number, h = 12) => new Date(2026, 11, d, h).getTime();
  setIncomeConfirmedFrom(at(1) - 86400000 * 60);
  const pay = { id: "salary", type: "income", amount: 2000, name: "s", category: "x", frequency: "monthly", startDate: at(1), createdAt: at(1) - 86400000 * 40, isActive: true, userId: "u" };
  const txs = [
    { id: "t1", type: "income", amount: 2000, recurringTransactionId: "salary", scheduledFor: at(1), date: at(1), createdAt: at(1), userId: "u", description: "s" },
    { id: "j", type: "expense", amount: 350, date: new Date(2027, 0, 5, 12).getTime(), createdAt: at(3, 10), userId: "u", description: "x", category: "Other" },
  ];
  const now = new Date(2026, 11, 3, 7), plan = 300, rec = [pay];
  const w = widgetMonthOf(txs, rec, plan, now, carryOf(txs, rec, plan, carryStartOf(plan, now), monthIndexOf(now), now), cardOwed(txs, rec, now).owed, laterMonthsOf(txs, rec, (d: Date) => goalIn(plan, d), now));
  const X = new Date(2026, 11, 4);
  const f = monthFigures(txs, rec, plan, X, carryOf(txs, rec, plan, carryStartOf(plan, X), monthIndexOf(X), X));
  console.log(`Dec 4: widget L ${widgetReadingOn(w, X, false).left} vs Today L ${f.left}`);
  assert.equal(widgetReadingOn(w, X, false).left, f.left);
  setIncomeConfirmedFrom(null);
});
