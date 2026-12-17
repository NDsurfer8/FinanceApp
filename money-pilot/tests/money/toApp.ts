// The adapter: a Scenario turned into the app's own stored data, entry by
// entry, the way each screen saves it today, and every number read back
// from the app's own functions. Nothing here computes a money figure of its
// own (the few spots where the app has no pure function and a screen's
// one-line sum is repeated are listed under "SCREEN SUMS" below).
//
// Amounts: the scenario is in integer minor units; the app stores major
// units as floats (12.34), so amounts go in as minor / 10^digits and come
// back as Math.round(major * 10^digits).
//
// Time: a moment { day, minute } becomes a local Date in the process time
// zone (process.env.TZ, set by the test). Entries are stored the way the
// app stores them: dates at local noon where the screen does that, exact
// moments where it does not (savings moves, corrections' createdAt).
//
// ---------------------------------------------------------------------------
// ENTRY PAYLOADS REPLICATED (no shared pure builder in the app today; these
// are the spots to fold into one builder later):
//   manual spend / income / refund  AddTransactionScreen.tsx:885-941 (handleSave,
//                                   new entry: findBillMatch, findEarlyBillMatch,
//                                   date atNoon, paymentField, refund: true)
//   quickAdd / receipt              QuickAddScreen.tsx:877-937 (save(): same
//                                   matching, date = isoDateToTimestamp (noon),
//                                   paymentType = method; a receipt is the same
//                                   save() after a scan, dated the receipt's day)
//   applePay (Automatically add)    functions/applePay.js:680-697 (addEntry: no
//                                   bill matching, date = local noon of the
//                                   purchase, createdAt = server time,
//                                   source/unconfirmed/status/matchedAt)
//   partner                         same payload as the partner's own manual
//                                   entry (sharedBudget.ts: partners write the
//                                   owner's budget); createdAt = when the partner
//                                   made it (`at`), seen here once synced
//                                   (`enteredAt`); matched against the budget as
//                                   it stood then
//   tick (circle on Plan)           useBillPayment.ts:143-168 (togglePaid:
//                                   dated today at noon in the due month, else
//                                   the due day; scheduledFor; paidByCheck)
//   setup ticks                     SetupScreen.tsx:165-166 + correction.ts:325-343
//                                   (paymentsFor(overdueOf(..., payToday = true)))
//   skip                            useDeleteTransaction.ts:117 (withSkippedMonth
//                                   with slotKeyOf)
//   card payment / set              CardScreen.tsx:187-192 (cardEntry; dated the
//                                   day it is typed: the screen has no date)
//   move in / take out              useSavingsJar.ts:26-38 (date = the exact
//                                   moment, toSavings / fromSavings)
//   Update balance                  useSaveBalance.ts:52-91 + CatchUpScreen.tsx
//                                   (planCorrection with carried = carryInto,
//                                   date atNoon, replaced corrections removed;
//                                   entry ?? pin)
//   saving goal                     useSavingsGoal.ts:61-67 (applyEdit saving,
//                                   from this month)
//   reset savings                   SavingsScreen.tsx:257 (applyEdit carry = this
//                                   month): only "set to 0" exists in the app
//   templates                       TransactionActionsService.createRecurringTemplate
//                                   (AddTransactionScreen.tsx:826-843), day 29-31
//                                   via withDueDay (recurring.ts:130-145)
//   plan at setup                   savingsPlanStore.ts:137-141 (migrate fixes
//                                   carry at last month; incomeFrom = server now)
//   quickAdd / receipt amounts      QuickAddScreen.tsx:822-825 (toCents(parseFloat(
//                                   text))): the parsed text carries gen.ts
//                                   parseNoise's sub-unit remainder, rounded once
//   entry dated a later day         AddTransactionScreen / Quick add date picker:
//                                   the typed path dated `at` (a tick ahead is
//                                   typed with the bill's name: the circle on
//                                   Plan always dates today, useBillPayment.ts:134)
//   card payment for a later day    QuickAddScreen.tsx:913-915 (cardEntry("paid",
//                                   amount, now, uid, new Date(entryDate)))
//   confirmIncome                   AddTransactionScreen.tsx:713-723 (the entry
//                                   edited: amount and date to what arrived)
//   reimport (Apple Pay twice)      functions/applePay.js:50,880-899 (a repeat
//                                   within SAME_PURCHASE_MS = 120 s is "ask",
//                                   nothing added; later it is added again)
//   editTemplate                    AddTransactionScreen.tsx:583-631 (editedFrom
//                                   from the month on, with the month's first
//                                   occurrence key for by-days items; withDueDay
//                                   for a new day)
//   delete                          useDeleteTransaction.ts (the event's entries
//                                   removed); a goal change deleted = the goal set
//                                   back for that month (useSavingsGoal applyEdit)
//
// EVENTS THE APP CANNOT TAKE ("app has no feature yet"; each use is listed
// in state.notes with the tag "no-feature:<event>", see APP_NO_FEATURE):
//   cardExcessIs (D15 question does not exist), wasInBalance (D7 question
//   does not exist), amountVaries on bills (no such field), applePay for
//   income/refunds (Apple Pay only sends purchases: saved through Quick add
//   instead), a tick of an autopay bill (the D6 answer "already paid": the
//   app has no such question and counts autopay from midnight anyway).
// REPRESENTED THE CLOSEST WAY (also tagged "no-feature:<event>"):
//   setSavings X > 0   Reset (carry = this month) and a move of X into the
//                      jar (SavingsScreen.tsx:257 + useSavingsJar.ts:26-38)
//   tickConflictIs     the other partner tick of that occurrence with another
//                      amount is deleted by hand (the app never asks, D11)
//   payRest            typed with the bill's name (no link to the partly paid
//                      occurrence: findBillMatch finds it settled)
//   confirmIncome      the ahead entry edited (the app counts it on its date
//                      with no confirmation anyway, MR-67)
//   moveToSavings /    the jar has no date: one dated a later day is saved at
//   takeFromSavings    the start of its day (useSavingsJar.ts:30 date = now);
//                      a dated entry counts for its whole day (README §2.2-2.3)
//   rolloverFrom       nothing to store: the app has no D3 split (every month
//                      follows the legacy rule)
//
// SCREEN SUMS (the app has no pure function for these; the screen's own
// one-line sum is repeated here):
//   Rcv  ExpensesScreen.tsx:83-93 (`received`)
//   Exp  useBudgetMonth.ts:150-182 (`pendingIncome`)
//   SaveNow when no pay is still to come: SavingsScreen.tsx:56-59 (keptSoFar)
//   today's displayed amount: TodayScreen.tsx:347-470 + useBudgetMonth.ts:107-117
//   graph path: TodayScreen.tsx:101-131 (pathWith)
//
// NUMBERS THE APP CANNOT PRODUCE TODAY (NaN or "n/a"):
//   H        no horizon (cashInHand looks to the month's end)          -> "n/a"
//   cash     no per-day cash series                                     -> []
//   runOut   no run-out day                                            -> "n/a"
//   P, DueBeforeP, Ahead when no pay is still to come this month (no
//            cashInHand)                                                -> "n/a"/NaN
//   most     when affordCheck returns null (no income / nothing left)   -> NaN
// DERIVED (no app figure; the rules' identity applied to app figures):
//   U, LB    = 0 (the app has no unconfirmed-month or legacy-bridge figure:
//              every automatic month counts, and old savings count as cash
//              through cashInHand, MR-11)
//   SaveHeld = max(0, SaveNow + min(S, 0))
//   R        = behindOf (the legacy rule: the app has no rollover, only
//              "Behind"; positive leftovers are all savings in the app)
//   A        = Update balance's "left to spend" (planCorrection().result,
//              with the app's own balance typed back): until payday when
//              pay is still to come, else the month
//   Short    = waiting.short (Today), else the month's shortfall
// ---------------------------------------------------------------------------
import type { Day, Event, EventBody, Moment, Numbers, Scenario } from "./types.ts";
import { cmpDay, cmpMoment, dayNum, localDate, localDayOf, localNoon, monthIndexOfDay, rhythmDays, addDays, ymd } from "./days.ts";
import { parseNoise, parsedText } from "./gen.ts";
import { setActiveCurrency } from "../../src/utils/money.ts";
import {
  atNoon,
  editedFrom,
  entriesOfMonth,
  findBillMatch,
  findEarlyBillMatch,
  isByDays,
  isExpectedIncome,
  occurrencesForMonth,
  setIncomeConfirmedFrom,
  slotKeyOf,
  withDueDay,
  withSkippedMonth,
  withoutSkippedMonth,
} from "../../src/services/recurring.ts";
import {
  behindOf,
  billsStillDue,
  cashInHand,
  daysAhead,
  isCorrection,
  isFromSavings,
  isRefund,
  monthFigures,
  shortfallOf,
  toCents,
} from "../../src/services/monthSummary.ts";
import { overdueOf, paymentsFor, planCorrection } from "../../src/services/correction.ts";
import { cardEntry, cardOwed } from "../../src/services/creditCard.ts";
import { carryInto, savingsJar } from "../../src/services/savings.ts";
import { applyEdit, carryStartOf, goalFor, monthIndexOf } from "../../src/services/savingsPlan.ts";
import type { BudgetPlan } from "../../src/services/savingsPlan.ts";
import { affordCheck } from "../../src/services/afford.ts";
import { TransactionActionsService } from "../../src/services/TransactionActionsService.ts";

const ME = "me";
const PARTNER = "partner";

/** Events the app has no feature for yet, and how the adapter stores them instead (see the header). */
export const APP_NO_FEATURE: Record<string, string> = {
  wasInBalance: "D7 question does not exist: nothing stored",
  cardExcessIs: "D15 question does not exist: nothing stored",
  tickConflictIs: "D11 question does not exist: the other tick deleted by hand",
  setSavings: "only Reset exists: Reset and a move of the amount into the jar",
  payRest: "no link to a partly paid occurrence: typed with the bill's name",
  confirmIncome: "no confirmation of income entered ahead: the entry edited",
  datedMove: "the jar has no date: a move or take-out dated a later day is saved at the start of its day",
  rolloverFrom: "no D3 split: every month follows the legacy rule",
};

/**
 * When the app learns of an event: its entry moment, except jar moves dated
 * a later day (no date in the jar): those are saved at the start of their
 * day, since a dated entry counts for its whole day (README §2.2-2.3). A
 * move dated later the same day is saved when it is entered.
 */
export const appMomentOf = (e: Event): Moment => {
  if ((e.body.type !== "moveToSavings" && e.body.type !== "takeFromSavings") || cmpDay(e.at.day, e.enteredAt.day) <= 0) return e.enteredAt;
  return { day: e.at.day, minute: 0 };
};

export interface AppSnapshot {
  scenario: Scenario;
  /** The moment this state is as of (every event entered by then). */
  moment: Moment;
  transactions: any[];
  recurringTransactions: any[];
  plan: BudgetPlan;
  notes: string[];
}

/** Minor units -> the app's major-unit number, as typed (parseFloat of the text). */
const majorOf = (minor: number, digits: number) => Number((minor / 10 ** digits).toFixed(digits));
/** The app's major-unit number -> minor units. */
export const minorOf = (major: number, digits: number) =>
  Number.isFinite(major) ? Math.round(Number((major * 10 ** digits).toFixed(4))) || 0 : NaN;

/** Puts the app's global settings (currency, income changeover) for a scenario. */
export const prepareApp = (s: Scenario) => {
  setActiveCurrency(s.currency.code, "en-US");
  setIncomeConfirmedFrom(incomeFromOf(s));
};

/** When the budget began asking for pay to be confirmed: set by the server on first run. */
const incomeFromOf = (s: Scenario) => localDate(s.start).getTime() - 10 * 60000;

const BILL_CATEGORY: Record<string, string> = {
  Rent: "Rent",
  Phone: "Phone",
  Internet: "Internet",
  Gym: "Health",
  Insurance: "Insurance",
  Streaming: "Subscriptions",
  "Car loan": "Transportation",
  Electric: "Utilities",
  Water: "Utilities",
  Daycare: "Childcare",
};

/** The scenario's templates as the app stores them (created at setup). */
const templatesOf = (s: Scenario, setupMs: number) => {
  const out: any[] = [];
  const all = [
    ...s.pay.map((p) => ({ t: p, type: "income" as const, auto: p.directDeposit, category: "Salary" })),
    ...s.bills.map((b) => ({ t: b, type: "expense" as const, auto: b.autoPay, category: BILL_CATEGORY[b.name] || "Other Expenses" })),
  ];
  all.forEach(({ t, type, auto, category }, k) => {
    const rhythm = t.rhythm;
    const first =
      rhythm.kind === "weekly" || rhythm.kind === "biweekly"
        ? rhythmDays(rhythm, t.from, addDays(t.from, 62))[0] ?? rhythm.start
        : rhythm.kind === "monthly"
        ? rhythmDays(rhythm, t.from, addDays(t.from, 62))[0]
        : t.from;
    const frequency =
      rhythm.kind === "weekly" ? "weekly" : rhythm.kind === "biweekly" ? "biweekly" : rhythm.kind === "twiceMonthly" ? "semimonthly" : "monthly";
    let template: any = TransactionActionsService.createRecurringTemplate(
      {
        description: t.name,
        amount: String(majorOf(t.amount, s.currency.digits)),
        category,
        type,
        frequency: frequency as any,
        ...(rhythm.kind === "twiceMonthly" ? { semiDays: [rhythm.days[0], rhythm.days[1]] as [number, number] } : {}),
        date: localNoon(first),
        paymentType: type === "expense" ? "debit" : undefined,
        ...(auto ? { autoPay: true } : {}),
        endDate: undefined,
      },
      ME
    );
    // A day the first month lacks (29-31): the day is kept for later months.
    if (rhythm.kind === "monthly") {
      const { y, m, d } = ymd(first);
      if (rhythm.day > d) template = withDueDay(template, rhythm.day, y, m - 1);
    }
    const created = setupMs - 9 * 60000 + k * 1000;
    out.push({ ...template, id: t.id, createdAt: created, updatedAt: created });
  });
  return out;
};

/**
 * Replays a scenario into app state, one event at a time, in the order the
 * app learns of them (enteredAt, then position). Use `snapshot()` to read
 * the state as of a moment.
 */
export class AppReplay {
  readonly s: Scenario;
  readonly digits: number;
  transactions: any[] = [];
  recurring: any[] = [];
  plan: BudgetPlan;
  notes: string[] = [];
  /** Entries made by each event, by event index. */
  made = new Map<number, string[]>();
  /** Template changes made by each skip event. */
  skipped = new Map<number, { id: string; key: string }>();
  /** The goal each setGoal event replaced (to set it back when the change is deleted). */
  goalBefore = new Map<number, { month: number; amount: number }>();
  /** Events deleted before the app took them (a jar move dated later). */
  cancelled = new Set<number>();
  /** Entries made within one minute, so each gets its own instant inside it. */
  private perMinute = new Map<number, number>();
  /** Index of the next scenario event to apply. */
  next = 0;
  /** Event indices in the order the app takes them. */
  order: number[];

  constructor(s: Scenario) {
    this.s = s;
    this.digits = s.currency.digits;
    prepareApp(s);
    const startMs = localDate(s.start).getTime();
    const startIdx = monthIndexOfDay(s.start.day);
    // The plan as the first run settles it, then the saving goal.
    this.plan = { rev: 2, saving: {}, carry: startIdx - 1, incomeFrom: incomeFromOf(s) };
    if (s.goal > 0) this.plan = applyEdit(this.plan, { kind: "saving", month: startIdx, amount: majorOf(s.goal, this.digits) }, ME);
    this.recurring = templatesOf(s, startMs);
    // Setup's balance step: overdue bills and pay (pay due today too) are
    // ticked, then the balance is saved.
    const now = new Date(startMs);
    const paid = paymentsFor(overdueOf(this.transactions, this.recurring, now, true), ME, startMs).map((tx, i) => ({
      ...tx,
      id: `setup-tick-${i}`,
    }));
    this.saveBalance(s.openingBalance, now, paid, "setup-balance");
    if (s.rolloverFrom) this.notes.push(`no-feature:rolloverFrom ${s.rolloverFrom}: ${APP_NO_FEATURE.rolloverFrom}`);
    this.order = s.events
      .map((e, i) => ({ e, i }))
      .sort((a, b) => cmpMoment(appMomentOf(a.e), appMomentOf(b.e)) || a.i - b.i)
      .map((x) => x.i);
  }

  /** The instant an entry is made at: inside its minute, in the order made. */
  private stamp(m: Moment) {
    const base = localDate(m).getTime();
    const n = Math.min((this.perMinute.get(base) ?? 0) + 1, 5000);
    this.perMinute.set(base, n);
    return base + n * 10;
  }

  private add(eventIndex: number, tx: any) {
    const id = tx.id ?? `e${eventIndex}-${(this.made.get(eventIndex)?.length ?? 0) + 1}`;
    const entry = { ...tx, id };
    this.transactions = [...this.transactions, entry];
    this.made.set(eventIndex, [...(this.made.get(eventIndex) ?? []), id]);
    return entry;
  }

  /** useSaveBalance.saveBalance: one correction (or pin) for the difference. */
  private saveBalance(typedMinor: number, now: Date, payments: any[], id: string) {
    const balance = majorOf(typedMinor, this.digits);
    const withPayments = [...this.transactions, ...payments];
    const thisIdx = monthIndexOf(now);
    const carryStart = carryStartOf(this.plan, now);
    const carried = carryInto(withPayments, this.recurring, carryStart, thisIdx, now);
    const { entry, pin, replaced } = planCorrection({
      transactions: withPayments,
      recurringTransactions: this.recurring,
      goal: goalFor(this.plan.saving, thisIdx),
      now,
      balance,
      carried,
      uid: ME,
      date: atNoon(now.getTime()),
      labels: { less: "Spending not tracked", more: "Balance adjustment" },
    });
    const kept = entry ?? pin;
    this.transactions = [
      ...withPayments.filter((tx) => !replaced.includes(tx)),
      ...(kept ? [{ ...kept, id }] : []),
    ];
    return kept ? id : null;
  }

  /** The typed entry a screen saves, with the app's own bill matching. */
  private typed(
    eventIndex: number,
    method: "manual" | "quickAdd" | "receipt" | "partner",
    f: { description: string; amountMinor: number; category: string; type: "income" | "expense"; day: Day; paymentType?: "debit" | "credit"; refund?: boolean; chosen?: boolean; noise?: number },
    createdAt: number
  ) {
    // Quick add and receipts save the parsed text rounded once
    // (QuickAddScreen.tsx:822-825); a manual entry is typed exactly.
    const parsed = (method === "quickAdd" || method === "receipt") && f.noise;
    const amount = parsed ? toCents(parseFloat(parsedText(f.amountMinor, this.digits, f.noise!))) : majorOf(f.amountMinor, this.digits);
    const matchInput = { description: f.description, amount, type: f.type };
    let entryDate = localNoon(f.day);
    const match = findBillMatch(this.recurring, entriesOfMonth(this.transactions, entryDate), { ...matchInput, date: entryDate });
    let bill = match?.template;
    const occurrenceKey = match?.occurrenceKey;
    if (!bill) {
      const early = findEarlyBillMatch(this.recurring, this.transactions, { ...matchInput, date: entryDate });
      if (early) {
        bill = early.template;
        entryDate = early.date;
      }
    }
    const pay = f.paymentType ?? "debit";
    const paymentType = bill && !f.chosen && bill.paymentType && f.type === "expense" ? bill.paymentType : pay;
    const userId = method === "partner" ? PARTNER : ME;
    const base = {
      ...(bill ? { recurringTransactionId: bill.id } : {}),
      ...(occurrenceKey ? { occurrenceKey } : {}),
      description: f.description,
      amount,
      category: f.category,
      type: f.type,
      date: entryDate,
      userId,
      createdAt,
      updatedAt: createdAt,
      isManual: true,
      ...(f.type === "expense" || f.refund ? { paymentType: f.refund ? pay : paymentType } : {}),
      ...(f.refund ? { refund: true } : {}),
    };
    return this.add(eventIndex, base);
  }

  /** functions/applePay.js addEntry: an automatic Apple Pay import. */
  private applePay(eventIndex: number, f: { description: string; amountMinor: number; category: string; day: Day; credit: boolean }, createdAt: number) {
    return this.add(eventIndex, {
      type: "expense",
      amount: majorOf(f.amountMinor, this.digits),
      description: f.description,
      category: f.category,
      date: localNoon(f.day),
      userId: ME,
      createdAt,
      updatedAt: createdAt,
      isManual: true,
      status: "paid",
      matchedAt: createdAt,
      paymentType: f.credit ? "credit" : "debit",
      source: "applePay",
      unconfirmed: true,
    });
  }

  private template(id: string) {
    return this.recurring.find((t) => t.id === id);
  }

  /** The app's open row for an occurrence day of a template, if it has one. */
  private rowFor(template: any, day: Day, ignoreEntries = false) {
    const noon = localNoon(day);
    const { y, m } = ymd(day);
    const rows = occurrencesForMonth([template], ignoreEntries ? [] : entriesOfMonth(this.transactions, noon), y, m - 1);
    return rows.find((row: any) => localDayOf(row.date) === day);
  }

  private tick(i: number, e: Event, body: Extract<EventBody, { type: "tickPay" | "tickBill" }>) {
    const template = this.template(body.templateId);
    if (!template) {
      this.notes.push(`event ${i}: template ${body.templateId} not in the app`);
      return;
    }
    if (body.type === "tickBill" && template.autoPay) {
      // The D6 answer "this autopay is already paid": the app asks nothing
      // and already counts autopay from midnight on its day (MR-06).
      this.notes.push(`event ${i}: autopay ${template.id} ${body.occurrence} confirmed paid (D6): nothing to enter in the app`);
      return;
    }
    const partner = body.method === "partner";
    const row = this.rowFor(template, body.occurrence, partner);
    const expected = row ? minorOf(Number(row.amount), this.digits) : NaN;
    const type = template.type === "income" ? "income" : "expense";
    // A tick made ahead of its day is typed with a date: the circle on Plan
    // always dates the payment today (useBillPayment.ts:131-134).
    const ahead = e.at.day > e.enteredAt.day;
    const circle = (body.method === "manual" || partner) && row && expected === body.amount && !ahead;
    if (circle) {
      // useBillPayment.togglePaid, on this phone or the partner's.
      const nowMs = partner ? this.stamp(e.at) : this.stamp(e.enteredAt);
      const now = new Date(nowMs);
      const due = new Date(row.date);
      const sameMonth = due.getMonth() === now.getMonth() && due.getFullYear() === now.getFullYear();
      this.add(i, {
        description: row.description,
        amount: row.amount,
        category: row.category,
        type,
        date: sameMonth ? atNoon(now.getTime()) : row.date,
        scheduledFor: row.date,
        userId: partner ? PARTNER : ME,
        recurringTransactionId: template.id,
        ...(row.occurrenceKey ? { occurrenceKey: row.occurrenceKey } : {}),
        ...(row.paymentType ? { paymentType: row.paymentType } : {}),
        isManual: true,
        paidByCheck: true,
        createdAt: nowMs,
        updatedAt: nowMs,
      });
      return;
    }
    if (!row && body.method === "manual") this.notes.push(`event ${i}: no open ${body.occurrence} row for ${template.id}; typed instead`);
    // Typed by hand (or Quick add, a receipt, Apple Pay) with the item's name.
    if (body.method === "applePay") {
      if (type === "expense") {
        this.applePay(i, { description: template.name, amountMinor: body.amount, category: template.category, day: e.at.day, credit: false }, this.stamp(e.enteredAt));
        return;
      }
      this.notes.push(`event ${i}: Apple Pay cannot bring income; saved through Quick add`);
    }
    const method = body.method === "applePay" ? "quickAdd" : body.method;
    this.typed(
      i,
      method,
      { description: template.name, amountMinor: body.amount, category: template.category, type, day: e.at.day, noise: parseNoise(e) },
      method === "partner" ? this.stamp(e.at) : this.stamp(e.enteredAt)
    );
  }

  /** The other ticks of one occurrence (made by earlier events), by event index. */
  private ticksOfOccurrence(templateId: string, occurrence: Day, except: number) {
    const out: number[] = [];
    this.s.events.forEach((x, j) => {
      if (j === except || !this.made.has(j)) return;
      const b = x.body;
      if ((b.type === "tickPay" || b.type === "tickBill") && b.templateId === templateId && b.occurrence === occurrence) out.push(j);
    });
    return out;
  }

  /** Applies scenario event `i` (its own index in s.events). */
  apply(i: number) {
    if (this.cancelled.has(i)) return;
    const e = this.s.events[i];
    const body = e.body;
    const isSetupTick = (body.type === "tickPay" || body.type === "tickBill") && cmpMoment(e.enteredAt, this.s.start) <= 0;
    if (isSetupTick) return; // setup ticked it already (paymentsFor(overdueOf))
    const now = () => new Date(this.stamp(e.enteredAt));
    switch (body.type) {
      case "spend":
      case "cardSpend": {
        const credit = body.type === "cardSpend";
        if (body.method === "applePay") {
          this.applePay(i, { description: body.name, amountMinor: body.amount, category: body.category, day: e.at.day, credit }, this.stamp(e.enteredAt));
          return;
        }
        this.typed(
          i,
          body.method,
          { description: body.name, amountMinor: body.amount, category: body.category, type: "expense", day: e.at.day, paymentType: credit ? "credit" : "debit", chosen: credit, noise: parseNoise(e) },
          body.method === "partner" ? this.stamp(e.at) : this.stamp(e.enteredAt)
        );
        return;
      }
      case "income":
      case "refund": {
        let method = body.method;
        if (method === "applePay") {
          this.notes.push(`event ${i}: Apple Pay cannot bring ${body.type}; saved through Quick add`);
          method = "quickAdd";
        }
        const refund = body.type === "refund";
        this.typed(
          i,
          method,
          {
            description: body.name,
            amountMinor: body.amount,
            category: refund ? "Refund" : "Other Income",
            type: "income",
            day: e.at.day,
            refund,
            paymentType: refund && body.to === "card" ? "credit" : "debit",
            noise: method === body.method ? parseNoise(e) : 0,
          },
          method === "partner" ? this.stamp(e.at) : this.stamp(e.enteredAt)
        );
        return;
      }
      case "tickPay":
      case "tickBill":
        this.tick(i, e, body);
        return;
      case "skip": {
        const template = this.template(body.templateId);
        if (!template) return;
        const row = { date: localNoon(body.occurrence), ...(isByDays(template) ? { occurrenceKey: body.occurrence } : {}) };
        const key = slotKeyOf(template, row);
        this.recurring = this.recurring.map((t) => (t.id === template.id ? withSkippedMonth(t, key) : t));
        this.skipped.set(i, { id: template.id, key });
        return;
      }
      case "cardPayment": {
        const n = now();
        // The card screen has no date; a payment for a later day is typed in
        // Quick add, which dates it (QuickAddScreen.tsx:913-915).
        const on = e.at.day > e.enteredAt.day ? new Date(localNoon(e.at.day)) : n;
        this.add(i, { ...cardEntry("paid", majorOf(body.amount, this.digits), n, ME, on), id: undefined });
        return;
      }
      case "cardSet": {
        const n = now();
        this.add(i, { ...cardEntry("set", majorOf(body.owed, this.digits), n, ME), id: undefined });
        return;
      }
      case "cardExcessIs":
        this.notes.push(`event ${i}: no-feature:cardExcessIs ${APP_NO_FEATURE.cardExcessIs}`);
        return;
      case "moveToSavings":
      case "takeFromSavings": {
        const deferred = cmpDay(e.at.day, e.enteredAt.day) > 0;
        if (deferred) this.notes.push(`event ${i}: no-feature:datedMove ${APP_NO_FEATURE.datedMove}`);
        const ms = this.stamp(appMomentOf(e));
        const into = body.type === "moveToSavings";
        this.add(i, {
          description: into ? "Moved to savings" : "Taken from savings",
          amount: toCents(majorOf(body.amount, this.digits)),
          category: "Savings",
          type: into ? "expense" : "income",
          date: ms,
          userId: ME,
          createdAt: ms,
          updatedAt: ms,
          isManual: true,
          ...(into ? { toSavings: true } : { fromSavings: true }),
        });
        return;
      }
      case "updateBalance": {
        const id = this.saveBalance(body.typed, now(), [], `bal-${i}`);
        if (id) this.made.set(i, [id]);
        return;
      }
      case "wasInBalance":
        this.notes.push(`event ${i}: no-feature:wasInBalance ${APP_NO_FEATURE.wasInBalance}`);
        return;
      case "setSavings": {
        const n = now();
        this.plan = applyEdit(this.plan, { kind: "carry", value: monthIndexOf(n) }, ME);
        if (body.amount !== 0) {
          // Closest today: Reset, then the amount moved into the jar.
          this.notes.push(`event ${i}: no-feature:setSavings(${body.amount}) ${APP_NO_FEATURE.setSavings}`);
          const ms = this.stamp(e.enteredAt);
          this.add(i, {
            description: "Moved to savings",
            amount: toCents(majorOf(body.amount, this.digits)),
            category: "Savings",
            type: "expense",
            date: ms,
            userId: ME,
            createdAt: ms,
            updatedAt: ms,
            isManual: true,
            toSavings: true,
          });
        }
        return;
      }
      case "setGoal": {
        const n = now();
        const month = monthIndexOf(n);
        this.goalBefore.set(i, { month, amount: goalFor(this.plan.saving, month) });
        this.plan = applyEdit(this.plan, { kind: "saving", month, amount: majorOf(body.amount, this.digits) }, ME);
        return;
      }
      case "confirmIncome": {
        // The app has no confirmation: the person edits the entry to what
        // arrived and when (AddTransactionScreen.tsx:713-723).
        this.notes.push(`event ${i}: no-feature:confirmIncome ${APP_NO_FEATURE.confirmIncome}`);
        const ids = this.made.get(body.eventIndex) ?? [];
        if (!ids.length) {
          this.notes.push(`event ${i}: confirmIncome of event ${body.eventIndex} found no entry`);
          return;
        }
        const nowMs = this.stamp(e.enteredAt);
        const amount = majorOf(body.amount, this.digits);
        this.transactions = this.transactions.map((tx) =>
          ids.includes(String(tx.id)) ? { ...tx, amount, date: atNoon(localNoon(e.at.day)), updatedAt: nowMs } : tx
        );
        return;
      }
      case "payRest": {
        // No link to the partly paid occurrence: typed with the bill's name.
        this.notes.push(`event ${i}: no-feature:payRest ${APP_NO_FEATURE.payRest}`);
        const template = this.template(body.templateId);
        if (!template) return;
        if (body.method === "applePay") {
          this.applePay(i, { description: template.name, amountMinor: body.amount, category: template.category, day: e.at.day, credit: false }, this.stamp(e.enteredAt));
          return;
        }
        this.typed(
          i,
          body.method,
          { description: template.name, amountMinor: body.amount, category: template.category, type: "expense", day: e.at.day, noise: parseNoise(e) },
          body.method === "partner" ? this.stamp(e.at) : this.stamp(e.enteredAt)
        );
        return;
      }
      case "reimport": {
        const first = this.s.events[body.eventIndex];
        const ids = this.made.get(body.eventIndex) ?? [];
        if (!first || !("method" in first.body) || first.body.method !== "applePay" || !ids.length) {
          this.notes.push(`event ${i}: reimport of event ${body.eventIndex}, which is not a saved Apple Pay import: nothing`);
          return;
        }
        // functions/applePay.js:880-899: the same amount, merchant and card
        // within SAME_PURCHASE_MS (120 s) of the first add is a duplicate:
        // the shortcut asks instead of adding, and the person (who knows it
        // is the same purchase) adds nothing. Later, it is added again.
        const firstMs = Number(this.transactions.find((tx) => ids.includes(String(tx.id)))?.createdAt);
        const againMs = this.stamp(e.enteredAt);
        if (Number.isFinite(firstMs) && againMs - firstMs < 120_000) {
          this.notes.push(`event ${i}: reimport within 120 s: asked, nothing added`);
          return;
        }
        const b = first.body as Extract<EventBody, { type: "spend" | "cardSpend" }>;
        this.applePay(i, { description: b.name, amountMinor: b.amount, category: b.category, day: first.at.day, credit: b.type === "cardSpend" }, againMs);
        return;
      }
      case "editTemplate": {
        const template = this.template(body.templateId);
        if (!template) return;
        const [y, m] = body.fromMonth.split("-").map(Number);
        const row = occurrencesForMonth([template], [], y, m - 1)[0] as any;
        const shownAmount = row ? Number(row.amount) : Number(template.amount);
        let next = editedFrom(
          template,
          y,
          m - 1,
          {
            name: template.name,
            amount: body.amount !== undefined ? majorOf(body.amount, this.digits) : shownAmount,
            category: template.category,
            type: template.type,
          },
          false,
          row?.occurrenceKey
        );
        if (body.day !== undefined) next = withDueDay(next, body.day, y, m - 1);
        this.recurring = this.recurring.map((t) => (t.id === template.id ? next : t));
        return;
      }
      case "tickConflictIs": {
        // D11 does not exist: the person deletes the other tick by hand.
        this.notes.push(`event ${i}: no-feature:tickConflictIs ${APP_NO_FEATURE.tickConflictIs}`);
        const right = this.s.events[body.eventIndex];
        if (!right || (right.body.type !== "tickPay" && right.body.type !== "tickBill")) return;
        const rb = right.body;
        for (const j of this.ticksOfOccurrence(rb.templateId, rb.occurrence, body.eventIndex)) {
          const other = this.s.events[j].body as Extract<EventBody, { type: "tickPay" | "tickBill" }>;
          if (other.amount === rb.amount) continue;
          const ids = this.made.get(j)!;
          this.transactions = this.transactions.filter((tx) => !ids.includes(String(tx.id)));
          this.made.delete(j);
        }
        return;
      }
      case "delete": {
        const ids = this.made.get(body.eventIndex);
        const skip = this.skipped.get(body.eventIndex);
        const goal = this.goalBefore.get(body.eventIndex);
        if (ids && ids.length) {
          this.transactions = this.transactions.filter((tx) => !ids.includes(String(tx.id)));
          this.made.delete(body.eventIndex);
        } else if (skip) {
          this.recurring = this.recurring.map((t) => (t.id === skip.id ? withoutSkippedMonth(t, skip.key) : t));
          this.skipped.delete(body.eventIndex);
        } else if (goal) {
          // The goal set back to what it was for that month.
          this.plan = applyEdit(this.plan, { kind: "saving", month: goal.month, amount: goal.amount }, ME);
          this.goalBefore.delete(body.eventIndex);
        } else if (body.eventIndex >= 0 && this.order.indexOf(body.eventIndex) >= this.next) {
          // Not taken by the app yet (a jar move dated later): never taken.
          this.cancelled.add(body.eventIndex);
        } else this.notes.push(`event ${i}: delete of event ${body.eventIndex} found nothing to delete`);
        return;
      }
    }
  }

  /** Applies every event entered by `moment` (inclusive). */
  advanceTo(moment: Moment) {
    while (this.next < this.order.length) {
      const i = this.order[this.next];
      if (cmpMoment(appMomentOf(this.s.events[i]), moment) > 0) break;
      this.apply(i);
      this.next += 1;
    }
  }

  /**
   * For a scenario grown while it is replayed (P4): the event just pushed
   * onto s.events, entered no earlier than every event before it, is
   * applied now.
   */
  pushed() {
    this.order.push(this.s.events.length - 1);
    this.advanceTo(appMomentOf(this.s.events[this.s.events.length - 1]));
  }

  /** Applies the next event in entry order; returns its index, or -1. */
  step(): number {
    if (this.next >= this.order.length) return -1;
    const i = this.order[this.next];
    this.apply(i);
    this.next += 1;
    return i;
  }

  snapshot(moment: Moment): AppSnapshot {
    return {
      scenario: this.s,
      moment,
      transactions: [...this.transactions],
      recurringTransactions: [...this.recurring],
      plan: this.plan,
      notes: [...this.notes],
    };
  }
}

/** The app's state as of a moment: every event entered by then. */
export const buildAppState = (s: Scenario, moment: Moment): AppSnapshot => {
  const replay = new AppReplay(s);
  replay.advanceTo(moment);
  return replay.snapshot(moment);
};

// Memos. Several properties read the same scenario at the same moments
// (P2, P3, P5 and P7 all build the states at the check days, and P2 and P3
// both ask for every number). Snapshots are never changed after they are
// made (probes copy them), so results are kept per snapshot object and
// moment. The app's global settings are put again on every read.
const statesMemo = new WeakMap<Scenario, WeakMap<Moment[], AppSnapshot[]>>();
const readMemo = new WeakMap<AppSnapshot, Map<string, Read>>();
const numbersMemo = new WeakMap<AppSnapshot, Map<string, Numbers>>();
const memoKey = (at: Moment) => `${at.day}@${at.minute}`;

/** States at several moments in one pass (aligned with `moments`); the same arrays give the same (shared, read-only) states. */
export const buildAppStates = (s: Scenario, moments: Moment[]): AppSnapshot[] => {
  let byMoments = statesMemo.get(s);
  if (!byMoments) statesMemo.set(s, (byMoments = new WeakMap()));
  const hit = byMoments.get(moments);
  if (hit) return hit;
  const out = buildAppStatesUncached(s, moments);
  byMoments.set(moments, out);
  return out;
};

const buildAppStatesUncached = (s: Scenario, moments: Moment[]): AppSnapshot[] => {
  const replay = new AppReplay(s);
  const order = moments.map((m, i) => ({ m, i })).sort((a, b) => cmpMoment(a.m, b.m));
  const out: AppSnapshot[] = new Array(moments.length);
  for (const { m, i } of order) {
    replay.advanceTo(m);
    out[i] = replay.snapshot(m);
  }
  return out;
};

// ---------------------------------------------------------------------------
// Reading the numbers back.

interface Read {
  now: Date;
  carried: number;
  carryStart: number;
  figures: ReturnType<typeof monthFigures>;
}

/**
 * The instant numbers are read at a moment: the end of its minute, so every
 * entry made during that minute is in (as "entered by the moment" says).
 */
export const readTime = (at: Moment) => localDate(at).getTime() + 59_999;

const read = (st: AppSnapshot, at: Moment): Read => {
  prepareApp(st.scenario);
  let byMoment = readMemo.get(st);
  if (!byMoment) readMemo.set(st, (byMoment = new Map()));
  const key = memoKey(at);
  const hit = byMoment.get(key);
  if (hit) return hit;
  const r = readUncached(st, at);
  byMoment.set(key, r);
  return r;
};

const readUncached = (st: AppSnapshot, at: Moment): Read => {
  const now = new Date(readTime(at));
  const carryStart = carryStartOf(st.plan, now);
  const carried = carryInto(st.transactions, st.recurringTransactions, carryStart, monthIndexOf(now), now);
  const figures = monthFigures(st.transactions, st.recurringTransactions, st.plan.saving, now, carried);
  return { now, carried, carryStart, figures };
};

export interface AppNumberOptions {
  /** Work out "Can I afford it?"'s most (a binary search: the slow part). */
  most?: boolean;
}

/** Every Numbers field the app can give, from its own functions (see the header). */
export const appNumbersAt = (st: AppSnapshot, at: Moment, options: AppNumberOptions = {}): Numbers => {
  prepareApp(st.scenario);
  let byMoment = numbersMemo.get(st);
  if (!byMoment) numbersMemo.set(st, (byMoment = new Map()));
  const key = `${memoKey(at)}|${options.most !== false}`;
  const hit = byMoment.get(key) ?? (options.most === false ? byMoment.get(`${memoKey(at)}|true`) : undefined);
  if (hit) return hit;
  const n = appNumbersAtUncached(st, at, options);
  byMoment.set(key, n);
  return n;
};

const appNumbersAtUncached = (st: AppSnapshot, at: Moment, options: AppNumberOptions): Numbers => {
  const digits = st.scenario.currency.digits;
  const m = (x: number) => minorOf(x, digits);
  const { now, carried, carryStart, figures } = read(st, at);
  const { month, saving, left, today } = figures;
  const tx = st.transactions;
  const rec = st.recurringTransactions;
  const thisIdx = monthIndexOf(now);
  const pc = planCorrection({ transactions: tx, recurringTransactions: rec, goal: goalFor(st.plan.saving, thisIdx), now, carried });
  // ExpensesScreen.tsx:83-93
  const received = toCents(
    month.income
      .filter((t: any) => !isCorrection(t) && !isRefund(t) && !isFromSavings(t) && !isExpectedIncome(t, now))
      .reduce((sum: number, t: any) => sum + (Number(t.amount) || 0), 0)
  );
  // useBudgetMonth.ts:150-182 (this month)
  const pending = toCents(
    month.income.filter((t: any) => isExpectedIncome(t, now)).reduce((sum: number, t: any) => sum + (Number(t.amount) || 0), 0)
  );
  const due = billsStillDue(month.expenses, now);
  const owed = cardOwed(tx, rec, now).owed;
  const jar = savingsJar(tx, rec, carryStart, 0, now).total;
  const used = Math.min(Math.max(-left, 0), saving);
  const saveNow = today?.waiting ? today.waiting.saving : toCents(saving - used);
  const cash = cashInHand(month.income, month.expenses, now, carried);
  // Update balance's "left to spend", as it stands: planCorrection without
  // a balance previews the entries without this month's correction, so the
  // app's own balance is typed back (which, by the app's design, changes
  // nothing) and the result read off that.
  const asIs = planCorrection({
    transactions: tx,
    recurringTransactions: rec,
    goal: goalFor(st.plan.saving, thisIdx),
    now,
    carried,
    balance: pc.appBalance,
  });
  const A = m(asIs.result);
  const shortfall = shortfallOf(left, saving);
  const short = today?.waiting ? m(today.waiting.short) : shortfall ? m(shortfall.amount) : 0;
  let most = NaN;
  if (options.most !== false) {
    const bound = Math.max(Math.abs(left), Math.abs(pc.appBalance), Math.abs(today?.left ?? 0), 1);
    const price = toCents(bound * 2 + 1);
    const answer = affordCheck(tx, rec, st.plan.saving, now, price, carried);
    most = answer && answer.kind === "no" ? m(answer.most) : NaN;
  }
  const S = m(jar);
  const SaveNow = m(saveNow);
  return {
    B: m(pc.appBalance),
    Rcv: m(received),
    Exp: m(pending),
    Due: m(due),
    C: m(owed),
    SaveM: m(saving),
    SaveNow,
    SaveHeld: Math.max(0, SaveNow + Math.min(S, 0)),
    S,
    R: m(behindOf(month.income, month.expenses, carried)),
    L: m(left),
    P: cash ? localDayOf(cash.payday) : "n/a",
    H: "n/a",
    DueBeforeP: cash ? m(cash.dueFirst) : NaN,
    Ahead: cash ? m(cash.ahead) : NaN,
    A,
    Short: short,
    cash: [],
    most,
    runOut: "n/a",
    U: 0,
    LB: 0,
  };
};

/** Fields the app cannot produce (always NaN / "n/a" / []), for P2. */
export const APP_UNAVAILABLE: (keyof Numbers)[] = ["H", "cash", "runOut"];
/** Fields that are derived from other app figures, not read (see header). */
export const APP_DERIVED: (keyof Numbers)[] = ["SaveHeld", "R", "A", "Short", "U", "LB"];

export interface TodayShown {
  /** none: no income (no number); today: today's amount; short: short until payday; month: another view (over by / left). */
  kind: "none" | "today" | "short" | "month";
  /** The figure shown, in minor units; negative when it is a shortfall or "over". */
  amount: number;
  /** A shortfall is shown (amber, short until payday, today over, or month over). */
  short: boolean;
  /** How it was reached: "hand" (until payday) or "month". */
  basis: string;
}

/** Today's number as TodayScreen shows it (TodayScreen.tsx:347-470). */
export const appTodayAmount = (st: AppSnapshot, at: Moment): TodayShown => {
  const digits = st.scenario.currency.digits;
  const { figures } = read(st, at);
  const { month, left, saving, today } = figures;
  if (month.totalIncome <= 0) return { kind: "none", amount: NaN, short: false, basis: "none" };
  if (today) {
    const tight = !!today.waiting && today.waiting.inHand <= 0;
    if (tight) {
      const s = minorOf(today.waiting!.short, digits);
      return { kind: "short", amount: -s, short: s > 0, basis: today.basis.kind };
    }
    const amount = minorOf(today.left, digits);
    return { kind: "today", amount, short: amount < 0, basis: today.basis.kind };
  }
  const short = shortfallOf(left, saving);
  return { kind: "month", amount: minorOf(short ? -short.amount : left, digits), short: !!short, basis: "month" };
};

export interface GraphDay {
  day: Day;
  amount: number;
  short: boolean;
}

/**
 * The graph on Today (TodayScreen.tsx:101-131), optionally with a spend
 * tried on a day (`ahead` days from today; 0 is today). Null when Today
 * shows no graph (no number, or short until payday).
 */
export const appTriedSpend = (st: AppSnapshot, at: Moment, tried?: { ahead: number; amount: number }): GraphDay[] | null => {
  const digits = st.scenario.currency.digits;
  const { now, carried, figures } = read(st, at);
  const { month, left, saving, today } = figures;
  if (month.totalIncome <= 0 || !today) return null;
  if (today.waiting && today.waiting.inHand <= 0) return null;
  const pretend = tried ? { index: tried.ahead, amount: majorOf(tried.amount, digits) } : undefined;
  const onToday = pretend?.index === 0 && pretend.amount > 0 ? toCents(pretend.amount) : 0;
  const days = [
    { day: at.day, amount: minorOf(toCents(today.left - onToday), digits), short: false },
    ...daysAhead(
      month.income,
      month.expenses,
      left,
      now,
      month.usedBefore,
      saving,
      carried,
      31,
      pretend && { ahead: pretend.index, amount: pretend.amount }
    ).map((d) => ({ day: localDayOf(d.date), amount: minorOf(d.amount, digits), short: d.short })),
  ];
  return days;
};

export type Verdict = "today" | "spread" | "no" | "none";

/** "Can I afford it?" for a price in minor units, as the app answers it (afford.ts affordCheck; null = no answer). */
export const appVerdict = (st: AppSnapshot, at: Moment, priceMinor: number): Verdict => {
  const { now, carried } = read(st, at);
  const answer = affordCheck(st.transactions, st.recurringTransactions, st.plan.saving, now, majorOf(priceMinor, st.scenario.currency.digits), carried);
  return answer ? answer.kind : "none";
};

/** The state with a manual purchase entered now for a day `ahead` days on (AddTransactionScreen payload). */
export const withPurchase = (st: AppSnapshot, at: Moment, ahead: number, amountMinor: number, extra: any = {}): AppSnapshot => {
  const digits = st.scenario.currency.digits;
  const nowMs = readTime(at);
  const day = addDays(at.day, ahead);
  const tx = {
    id: `probe-${ahead}-${amountMinor}`,
    description: "Probe purchase",
    amount: majorOf(amountMinor, digits),
    category: "Shopping",
    type: "expense",
    date: localNoon(day),
    userId: ME,
    createdAt: nowMs,
    updatedAt: nowMs,
    isManual: true,
    paymentType: "debit",
    ...extra,
  };
  return { ...st, transactions: [...st.transactions, tx] };
};

/** The state with an open bill occurrence of this month ticked now (togglePaid), or null if none is open. */
export const withBillTicked = (st: AppSnapshot, at: Moment): { state: AppSnapshot; amount: number } | null => {
  prepareApp(st.scenario);
  const now = new Date(readTime(at));
  const { y, m } = ymd(at.day);
  const rows = occurrencesForMonth(
    st.recurringTransactions.filter((t) => t.type === "expense"),
    entriesOfMonth(st.transactions, localNoon(at.day)),
    y,
    m - 1
  ).filter((row: any) => !row.autoPay || row.date >= localNoon(addDays(at.day, 1)));
  const row = rows[0];
  if (!row) return null;
  const nowMs = now.getTime();
  const tick = {
    id: "probe-tick",
    description: row.description,
    amount: row.amount,
    category: row.category,
    type: "expense",
    date: atNoon(nowMs),
    scheduledFor: row.date,
    userId: ME,
    recurringTransactionId: row.recurringTransactionId,
    ...(row.occurrenceKey ? { occurrenceKey: row.occurrenceKey } : {}),
    isManual: true,
    paidByCheck: true,
    createdAt: nowMs,
    updatedAt: nowMs,
  };
  return { state: { ...st, transactions: [...st.transactions, tick] }, amount: minorOf(Number(row.amount), st.scenario.currency.digits) };
};

/** The state with a card payment typed now on the card screen (cardEntry). */
export const withCardPayment = (st: AppSnapshot, at: Moment, amountMinor: number): AppSnapshot => {
  const now = new Date(readTime(at));
  const entry = { ...cardEntry("paid", majorOf(amountMinor, st.scenario.currency.digits), now, ME), id: "probe-card" };
  return { ...st, transactions: [...st.transactions, entry] };
};

export const dayDiff = (a: Day, b: Day) => dayNum(b) - dayNum(a);
