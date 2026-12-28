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
//   Update balance                  useSaveBalance.ts + CatchUpScreen.tsx
//                                   (planCorrection with carried = carryOf,
//                                   the D19 answers (sameDayIn), date atNoon,
//                                   earlier balances of the month kept;
//                                   entry ?? pin, with balanceAnchor and
//                                   balanceInside, README §11, D22)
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
//   wasInBalance (D7 question
//   does not exist), amountVaries on bills (no such field), applePay for
//   income/refunds (Apple Pay only sends purchases: saved through Quick add
//   instead), a tick of an autopay bill (the D6 answer "already paid": the
//   app has no such question and counts autopay from midnight anyway).
// REPRESENTED THE CLOSEST WAY (also tagged "no-feature:<event>"):
//   tickConflictIs     D11 "Which amount is right?" (TickConflictAsker,
//                      triage-3) for two people's saved amounts: the
//                      chosen entry gets `tickChosenAt`. One person's own
//                      bill payments add up: nothing. Otherwise (one
//                      person's two pay amounts; a tick that saved nothing
//                      because Plan showed it ticked) the wrong entry is
//                      deleted by hand, or the only one's amount edited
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
// CONTRACT R2 (types.ts, 2026-12-17), mapped only where the app already has it:
//   sameDay / openingSameDay  D19 answers ("Already in this balance?",
//                      CatchUpScreen / SetupScreen): correction.answersOf
//                      turns them into `sameDayIn` on the balance entry (an
//                      entry made ahead as `entry-<id>`, from
//                      correction.aheadTodayOf) and a `sameDayTick` for a
//                      pay or bill by hand answered Yes. An item not in the
//                      list is not answered (README D19 point 4). A balance
//                      the released app saved (before a legacy budget's
//                      update) is difference-only, with the D6 answers.
//   v1Phone            nothing more: the balance is saved the D6 way.
//   migratedAt         the app's rolloverFrom moment (setRolloverFrom), and
//                      the moment the replay runs the app's migration steps
//                      (services/migrations.runMigrations, M1-M4) on the
//                      stored data; a budget made by version 2 runs them at
//                      Setup (README §10.4). appMigrate (exported, for P9).
//   migrationRuns      the steps run again at each moment (appMigrate).
//   edit               the entry's amount changed in place (the edit screen,
//                      as for confirmIncome); date and creation time kept.
//   monthly interval   a quarterly / yearly template (the app's frequency
//                      "quarterly" / "yearly"), started on its first
//                      occurrence (recurring.ts occursInMonth).
//
// SCREEN SUMS (the app has no pure function for these; the screen's own
// one-line sum is repeated here):
//   Rcv  ExpensesScreen.tsx:83-93 (`received`)
//   Exp  useBudgetMonth.ts:150-182 (`pendingIncome`)
//   SaveNow when no pay is still to come: SavingsScreen.tsx:56-59 (keptSoFar)
//   today's displayed amount: TodayScreen.tsx:347-470 + useBudgetMonth.ts:107-117
//   graph path: TodayScreen.tsx:101-131 (pathWith)
//
// THE CANONICAL SOURCE (README §4.2, D2): P, H, DueBeforeP, Ahead, A,
// Short, cash(t) and the run-out day are read from
// monthFigures(...).today.waiting (until, horizon, dueFirst, ahead,
// available, short, cash, runsOut), which passes on cashInHand's figures
// with the months after this one (`later`), so protection runs past month
// end. When Today has no `waiting` (the month is over and not short) the
// same cashInHand call spendableToday makes is read directly.
//
// NUMBERS THE APP CANNOT PRODUCE TODAY (NaN or "n/a"):
//   (P, H, DueBeforeP, Ahead, cash and runOut when no repeating pay is
//   waiting at all are read from cashWithoutPay, the same window with P =
//   the 1st of next month: D23, stage fix-horizon.)
//   U        no unconfirmed-month figure (D14 not built: every automatic
//            month counts in the app)                                   -> NaN
//   LB       the app's figure (Carry.bridge): always 0 since D20 retired
//            the legacy bridge
//   most     when affordCheck returns null (no income / nothing left)   -> NaN
// READ FROM THE APP UNDER ITS OWN (OLDER) RULES, compared as they are:
//   R        = behindOf: the app has no rollover (D3 not built), only
//              "Behind"; positive leftovers are all savings in the app
//   S        = the Savings jar total (savingsJar): no D3/D18 split yet
// DERIVED (no app figure; the rules' identity applied to app figures):
//   SaveHeld = max(0, SaveNow + min(S, 0))
//   (A and Short when cashInHand is null: monthFigures' A, which is
//   cashWithoutPay's lowest cash(t) over the D23 window, and its Short.)
// ---------------------------------------------------------------------------
import { duplicateFieldsOf, payAsItCounts, samePairKeepOf, withDuplicateAnswer, withDupKeep } from "../../src/services/duplicates.ts";
import type { Day, Event, EventBody, Moment, Numbers, SameDayAnswer, Scenario } from "./types.ts";
import { cmpDay, cmpMoment, dayNum, localDate, localDayOf, localNoon, monthIndexOfDay, rhythmDays, addDays, ymd } from "./days.ts";
import { parseNoise, parsedText, templateDays } from "./gen.ts";
import { setActiveCurrency } from "../../src/utils/money.ts";
import { localDayKey, stampLocalDate } from "../../src/utils/dateUtils.ts";
import {
  atNoon,
  billLinkOf,
  dayKeyOf,
  editedFrom,
  entriesOfMonth,
  isAutoPaid,
  isByDays,
  isOccurrence,
  linkFieldsOf,
  isExpectedIncome,
  occurrencesForMonth,
  setIncomeConfirmedFrom,
  slotKeyOf,
  tickConflictsOf,
  withDueDay,
  withSkippedMonth,
  withoutSkippedMonth,
} from "../../src/services/recurring.ts";
import {
  billsStillDue,
  cashInHand,
  cashWithoutPay,
  graphDays,
  monthOnDaysFor,
  isCorrection,
  isFromSavings,
  isRefund,
  monthFigures,
  shortfallOf,
  summarizeMonth,
  toCents,
} from "../../src/services/monthSummary.ts";
import type { Carry } from "../../src/services/monthSummary.ts";
import { insideSameDayBalance, reversedSameDayAnswers, withChangedSameDayAnswer } from "../../src/services/balanceMoment.ts";
import { aheadTodayOf, answersOf, historyTicksFor, isAutomatic, isDueToday, isLateItem, overdueOf, paymentsFor, planCorrection } from "../../src/services/correction.ts";
import { cardEntry, cardOwed, paymentExcess } from "../../src/services/creditCard.ts";
import { canDeleteMove, carryOf, jarAfterRemoving, savingsSetEntry } from "../../src/services/savings.ts";
import { applyEdit, carryStartOf, expectedIncomeOnOf, goalFor, monthIndexOf, setExpectedIncomeOn, setRolloverFrom } from "../../src/services/savingsPlan.ts";
import { monthMoney } from "../../src/services/monthResult.ts";
import { dayReader } from "../../src/services/monthDays.ts";
import type { BudgetPlan } from "../../src/services/savingsPlan.ts";
import { affordCheck } from "../../src/services/afford.ts";
import { applyStepWrite, runMigrations, withBalancesAnchored } from "../../src/services/migrations.ts";
import { TransactionActionsService } from "../../src/services/TransactionActionsService.ts";

const ME = "me";
const PARTNER = "partner";

/** Events the app has no feature for yet, and how the adapter stores them instead (see the header). */
export const APP_NO_FEATURE: Record<string, string> = {
  tickConflictIs: "the D11 question (TickConflictAsker) shows only for two people's saved amounts; otherwise the wrong entry is deleted by hand (or the only one's amount edited)",
  datedMove: "the jar has no date: a move or take-out dated a later day is saved at the start of its day",
};

/**
 * When the app learns of an event: its entry moment, except jar moves dated
 * a later day (no date in the jar): those are saved at the start of their
 * day, since a dated entry counts for its whole day (README §2.2-2.3). A
 * move dated later the same day is saved when it is entered.
 */
/**
 * When a partner made an entry on their phone: its own moment, or when it
 * was entered if that was earlier (an entry made ahead for a later day).
 */
const madeAtOf = (e: Event): Moment => (cmpMoment(e.at, e.enteredAt) <= 0 ? e.at : e.enteredAt);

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
  // README §10: a legacy budget splits months from its update month on (the
  // server's moment, taken as the start of that month); a new one from the
  // start (no moment).
  setRolloverFrom(rolloverMomentOf(s));
};

/** The moment the app was updated for a legacy budget (README §10), or null for a new budget. */
const rolloverMomentOf = (s: Scenario) => {
  // Contract R2 (D20): the moment version 2 first opened the budget.
  if (s.migratedAt) return localDate(s.migratedAt).getTime();
  if (!s.rolloverFrom) return null;
  const [y, m] = s.rolloverFrom.split("-").map(Number);
  return new Date(y, m - 1, 1).getTime();
};

/** When the budget began asking for pay to be confirmed: set by the server on first run. */
const incomeFromOf = (s: Scenario) => localDate(s.start).getTime() - 10 * 60000;

/**
 * When version 2 first opened a legacy budget (README §11): migratedAt, or
 * the first minute of rolloverFrom's month; null for a budget made by
 * version 2 (the same reading as properties.migrationMomentOf).
 */
const legacyMigrationOf = (s: Scenario): Moment | null =>
  s.rolloverFrom && s.rolloverFrom > s.start.day.slice(0, 7) ? s.migratedAt ?? { day: `${s.rolloverFrom}-01`, minute: 0 } : null;

/**
 * The app's migration steps M1-M4 (services/migrations.runMigrations, README
 * D20, §10.2) run on a state's stored data at `at`, as a phone opening the
 * budget then runs them; the server's time it stamps (rolloverFrom,
 * legacy.at) is the budget's update moment. Returns a new state; the one
 * given is not changed. Used by the replay and by P9.
 */
export const appMigrate = (st: AppSnapshot, at: Moment): AppSnapshot => {
  prepareApp(st.scenario);
  const stamp = rolloverMomentOf(st.scenario) ?? incomeFromOf(st.scenario);
  const { data } = runMigrations(
    { plan: st.plan, transactions: st.transactions, recurringTransactions: st.recurringTransactions },
    { now: localDate(at).getTime(), stamp }
  );
  return { ...st, moment: at, plan: data.plan, transactions: data.transactions === st.transactions ? [...st.transactions] : data.transactions };
};

/**
 * The migration run cut off after its first `k` single writes (each
 * entry's fields one database write, a plan write one: migrationsSync), as
 * a phone closed part-way leaves the budget. Returns the state and how
 * many single writes the whole run makes. For README §10.6 ("an
 * interrupted run is finished by the next one"): P9 `interrupted`.
 */
export const appMigrateCut = (st: AppSnapshot, at: Moment, k: number): { state: AppSnapshot; total: number } => {
  prepareApp(st.scenario);
  const stamp = rolloverMomentOf(st.scenario) ?? incomeFromOf(st.scenario);
  const data = { plan: st.plan, transactions: st.transactions, recurringTransactions: st.recurringTransactions };
  const { writes } = runMigrations(data, { now: localDate(at).getTime(), stamp });
  const atoms: any[] = [];
  for (const { write } of writes) {
    if (write.plan) atoms.push({ plan: write.plan });
    for (const entry of write.entries ?? []) atoms.push({ entries: [entry] });
  }
  let cut: any = data;
  for (const w of atoms.slice(0, k)) cut = applyStepWrite(cut, w);
  return { state: { ...st, moment: at, plan: cut.plan, transactions: cut.transactions, recurringTransactions: cut.recurringTransactions }, total: atoms.length };
};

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
    // Contract R2: a quarterly / yearly item starts on its first occurrence.
    const every = rhythm.kind === "monthly" ? rhythm.interval ?? 1 : 1;
    const first =
      rhythm.kind === "weekly" || rhythm.kind === "biweekly"
        ? rhythmDays(rhythm, t.from, addDays(t.from, 62))[0] ?? rhythm.start
        : rhythm.kind === "monthly" && every !== 1
        ? templateDays(rhythm, t.from, addDays(t.from, 400))[0] ?? t.from
        : rhythm.kind === "monthly"
        ? rhythmDays(rhythm, t.from, addDays(t.from, 62))[0]
        : t.from;
    const frequency =
      rhythm.kind === "weekly"
        ? "weekly"
        : rhythm.kind === "biweekly"
        ? "biweekly"
        : rhythm.kind === "twiceMonthly"
        ? "semimonthly"
        : every === 12
        ? "yearly"
        : every === 3
        ? "quarterly"
        : "monthly";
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
    // The bill editor's "Amount varies" switch (D10): a lower payment settles it.
    if (type === "expense" && (t as any).amountVaries) template = { ...template, amountVaries: true };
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
  /** Round 3 (Q-B): the income entries a "Received" (confirmIncome) event confirmed, for its D7 answer. */
  confirmedBy = new Map<number, string[]>();
  /** Template changes made by each skip event. */
  skipped = new Map<number, { id: string; key: string }>();
  /** Ticks a skip withdrew (R-4, the newest action wins), to put back if the skip is deleted. */
  skipWithdrew = new Map<number, { j: number; ids: string[]; txs: any[] }[]>();
  /** Skips a later tick withdrew (R-4, the newest action wins), by skip event, with the ticks that hold them withdrawn: the skip is back once those ticks are all deleted. */
  tickWithdrew = new Map<number, { id: string; key: string; ticks: number[] }>();
  /** The goal each setGoal event replaced (to set it back when the change is deleted). */
  goalBefore = new Map<number, { month: number; amount: number }>();
  /** Autopay occurrences answered "already paid" (D6), by `template|day`. */
  autopayPaid = new Set<string>();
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
    // Setup's balance step (SetupScreen.balanceAnswers): what was due before
    // today is ticked as history (historyTicksFor); what is due today is
    // asked about (D19: "Already in this balance?", Yes / No, or left
    // unanswered). An item the scenario ticks at setup is answered Yes. A
    // legacy budget's setup was the released app's (D6): automatic items
    // due today in the opening balance.
    const now = new Date(startMs);
    const atSetup = new Set(
      s.events
        .filter((e) => (e.body.type === "tickPay" || e.body.type === "tickBill") && cmpMoment(e.enteredAt, s.start) <= 0)
        .map((e) => {
          const b = e.body as Extract<EventBody, { type: "tickPay" | "tickBill" }>;
          return `${b.templateId}|${b.occurrence}`;
        })
    );
    const dueToday = overdueOf(this.transactions, this.recurring, now).filter((item: any) => isDueToday(item, now));
    // Contract R2 (D19): Setup's own answers, where the screen has them.
    const setupAnswer = this.sameDayAnswer(s.openingSameDay, "setup");
    const legacySetup = !!legacyMigrationOf(s);
    const setupMarked = (item: any): boolean | undefined =>
      setupAnswer(item) ??
      (atSetup.has(`${item.recurringTransactionId}|${localDayOf(item.date)}`) || (legacySetup && isAutomatic(item)) ? true : undefined);
    const asked = answersOf(dueToday, setupMarked, ME, startMs);
    // An answer given here is kept on the balance (sameDayIn): a later
    // Update balance the same day reads it from there (D19 point 3), so
    // nothing more is remembered on this side.
    // A legacy budget's setup was the released app's: nothing before today
    // is marked history (README §10.3: the first-day-of-use ruling does not
    // apply to legacy months); what the scenario ticks at setup is a plain
    // tick (paymentsFor).
    const before = legacySetup
      ? paymentsFor(
          overdueOf(this.transactions, this.recurring, now).filter(
            (item: any) => !isDueToday(item, now) && atSetup.has(`${item.recurringTransactionId}|${item.occurrenceKey ?? localDayOf(item.date)}`)
          ),
          ME,
          startMs
        )
      : historyTicksFor(this.transactions, this.recurring, ME, now);
    const paid = [...before, ...asked.payments].map((tx, i) => ({
      ...tx,
      id: `setup-tick-${i}`,
    }));
    this.saveBalance(s.openingBalance, now, paid, "setup-balance", asked.sameDayIn);
    // README D20, §10.4: a budget made by version 2 runs the migration steps
    // when it is first opened (Setup); a legacy budget when version 2 first
    // opens it (migratedAt). Every later run (Scenario.migrationRuns) too.
    const mig = legacyMigrationOf(s);
    if (mig) this.runsLeft.push(mig);
    else this.migrateAt(s.start);
    this.runsLeft.push(...(s.migrationRuns ?? []));
    this.runsLeft.sort(cmpMoment);
    this.order = s.events
      .map((e, i) => ({ e, i }))
      .sort((a, b) => cmpMoment(appMomentOf(a.e), appMomentOf(b.e)) || a.i - b.i)
      .map((x) => x.i);
  }

  /**
   * Contract R2 (D19): the answer given on a balance screen for an item due
   * that day ("Already in this balance?", correction.answersOf: Yes ticks a
   * pay or bill by hand, and every answer is kept on the balance as
   * `sameDayIn`), an entry made ahead for that day included
   * (correction.aheadTodayOf: the entries the event made).
   */
  private sameDayAnswer(answers: readonly SameDayAnswer[] | undefined, _where: string) {
    const byKey = new Map<string, boolean>();
    for (const a of answers ?? []) {
      if ("templateId" in a) byKey.set(`${a.templateId}|${a.occurrence}`, a.inBalance);
      else for (const id of this.made.get(a.eventIndex) ?? []) byKey.set(`entry|${id}`, a.inBalance);
    }
    return (item: any): boolean | undefined =>
      item?.aheadEntry
        ? byKey.get(`entry|${item.id}`)
        : byKey.get(`${item.recurringTransactionId}|${item.occurrenceKey ?? localDayOf(item.date)}`);
  }

  /** The instant an entry is made at: inside its minute, in the order made. */
  private stamp(m: Moment) {
    const base = localDate(m).getTime();
    const n = Math.min((this.perMinute.get(base) ?? 0) + 1, 5000);
    this.perMinute.set(base, n);
    return base + n * 10;
  }

  /** When an event's entry reached the budget (the server's savedAt), by event index. */
  private arrived = new Map<number, number>();

  private add(eventIndex: number, tx: any) {
    const id = tx.id ?? `e${eventIndex}-${(this.made.get(eventIndex)?.length ?? 0) + 1}`;
    // saveTransaction stamps when it reached the budget (savedAt, server
    // time): a partner's entry, made at `at`, arrives when it syncs.
    let savedAt = Number(tx.createdAt);
    if (tx.userId === PARTNER && eventIndex >= 0 && this.s.events[eventIndex]) {
      if (!this.arrived.has(eventIndex)) this.arrived.set(eventIndex, this.stamp(this.s.events[eventIndex].enteredAt));
      savedAt = Math.max(savedAt, this.arrived.get(eventIndex)!);
    }
    // Saved with the local day it was made for, as saveTransaction does (MR-59).
    const entry = stampLocalDate({ ...tx, id, ...(savedAt > 0 ? { savedAt } : {}) });
    this.transactions = [...this.transactions, entry];
    this.made.set(eventIndex, [...(this.made.get(eventIndex) ?? []), id]);
    return entry;
  }

  /**
   * useSaveBalance.saveBalance: one correction (or pin) for the difference,
   * kept with its typed figure, what was inside it and the D19 answers
   * (README §11). A balance the released app saved (before a legacy
   * budget's update) was difference-only: those fields are left off, and
   * the migration adds them (README §10.2 M3, M3i).
   */
  private saveBalance(typedMinor: number, now: Date, payments: any[], id: string, sameDayIn?: Record<string, boolean>, lateAsked?: string) {
    const mig = legacyMigrationOf(this.s);
    const released = mig && now.getTime() < localDate(mig).getTime();
    // The released app asked nothing (D19 is version 2): its ticks are plain ticks.
    if (released) payments = payments.map(({ sameDayTick: _t, ...rest }: any) => rest);
    const balance = majorOf(typedMinor, this.digits);
    const withPayments = [...this.transactions, ...payments];
    const thisIdx = monthIndexOf(now);
    const carryStart = carryStartOf(this.plan, now);
    // useSaveBalance: the split, as Today has it.
    const carried = carryOf(withPayments, this.recurring, this.plan.saving, carryStart, thisIdx, now);
    const { entry, pin } = planCorrection({
      transactions: withPayments,
      recurringTransactions: this.recurring,
      goal: goalFor(this.plan.saving, thisIdx),
      now,
      balance,
      carried,
      uid: ME,
      sameDayIn,
      lateAsked,
      date: atNoon(now.getTime()),
      labels: { less: "Balance adjustment", more: "Balance adjustment" }, // useSaveBalance (round 4 decision 4: an adjustment either way)
    });
    const saved = entry ?? pin;
    const kept = saved && released ? (({ balanceAnchor: _a, balanceInside: _i, sameDayIn: _s, ...rest }: any) => rest)(saved) : saved;
    // Earlier balances of the month stay (only the newest counts).
    // saveTransaction stamps savedAt (server time) on each.
    const arrived = (tx: any) => (tx.savedAt ? tx : { ...tx, savedAt: Number(tx.createdAt) || now.getTime() });
    this.transactions = [...this.transactions, ...payments.map(arrived), ...(kept ? [arrived({ ...kept, id })] : [])];
    return kept ? id : null;
  }

  /**
   * The typed entry a screen saves, with the app's own D10 linking
   * (entryQuestions.billLinkFor): linked with no question when exactly one
   * open occurrence fits on name, amount and date; otherwise "Is this Rent
   * for December?" for each candidate, answered yes only for the occurrence
   * the event is for (`forOcc`). The entry keeps its own date.
   */
  private typed(
    eventIndex: number,
    method: "manual" | "quickAdd" | "receipt" | "partner",
    f: { description: string; amountMinor: number; category: string; type: "income" | "expense"; day: Day; paymentType?: "debit" | "credit"; refund?: boolean; chosen?: boolean; noise?: number },
    createdAt: number,
    forOcc?: { templateId: string; occurrence: Day }
  ) {
    // Quick add and receipts save the parsed text rounded once
    // (QuickAddScreen.tsx:822-825); a manual entry is typed exactly.
    const parsed = (method === "quickAdd" || method === "receipt") && f.noise;
    const amount = parsed ? toCents(parseFloat(parsedText(f.amountMinor, this.digits, f.noise!))) : majorOf(f.amountMinor, this.digits);
    const entryDate = localNoon(f.day);
    // Refunds are never matched (AddTransactionScreen / QuickAddScreen).
    const found = f.refund
      ? { ask: [] as any[] }
      : billLinkOf(this.recurring, this.transactions, { description: f.description, amount, type: f.type, date: entryDate, madeAt: createdAt });
    const match =
      found.link ??
      found.ask.find((c: any) => !!forOcc && c.template.id === forOcc.templateId && c.paidFor === forOcc.occurrence) ??
      null;
    const bill = match?.template;
    const pay = f.paymentType ?? "debit";
    const paymentType = bill && !f.chosen && bill.paymentType && f.type === "expense" ? bill.paymentType : pay;
    const userId = method === "partner" ? PARTNER : ME;
    const base = {
      ...(match ? linkFieldsOf(match) : {}),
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
    // Round 3 (P-3, Q-A, P-7): saved at once, marked a possible duplicate
    // when it fits an occurrence already settled or an Apple Pay purchase
    // (QuickAddScreen / AddTransactionScreen save: duplicateFieldsOf).
    const dup = match || f.refund ? {} : duplicateFieldsOf(this.recurring, this.transactions, base);
    return this.add(eventIndex, { ...base, ...dup });
  }

  /**
   * functions/applePay.js addEntry: an automatic Apple Pay import. When it
   * comes, the app links it to a bill when exactly one open occurrence fits
   * (ImportLinker, entryQuestions.importsToLink); otherwise, opened from its
   * "check this" dot, it asks "Is this Rent for December?"
   * (AddTransactionScreen), answered yes only for the occurrence the event
   * is for (`forOcc`).
   */
  private applePay(
    eventIndex: number,
    f: { description: string; amountMinor: number; category: string; day: Day; credit: boolean; at?: Moment },
    createdAt: number,
    forOcc?: { templateId: string; occurrence: Day }
  ) {
    const entry = this.addImport(eventIndex, f, createdAt);
    if (f.credit) return entry;
    const others = this.transactions.filter((tx) => tx.id !== entry.id);
    const found = billLinkOf(this.recurring, others, { description: entry.description, amount: Number(entry.amount), type: "expense", date: Number(entry.date) });
    const match =
      found.link ??
      found.ask.find((c: any) => !!forOcc && c.template.id === forOcc.templateId && c.paidFor === forOcc.occurrence) ??
      null;
    if (!match) {
      // Round 3 (P-3, Q-A): an import paying an occurrence already settled is a possible duplicate.
      if (!found.dup?.tick) return entry;
      const marked = { ...entry, dupOf: String(found.dup.tick.id), dupKind: "tick" };
      this.transactions = this.transactions.map((tx) => (tx.id === entry.id ? marked : tx));
      return marked;
    }
    const linked = { ...entry, ...linkFieldsOf(match) };
    this.transactions = this.transactions.map((tx) => (tx.id === entry.id ? linked : tx));
    return linked;
  }

  private addImport(eventIndex: number, f: { description: string; amountMinor: number; category: string; day: Day; credit: boolean; at?: Moment }, createdAt: number) {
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
      // functions/applePay.js: Wallet's own purchase time.
      ...(f.at ? { purchasedAt: localDate(f.at).getTime() } : {}),
    });
  }

  private template(id: string) {
    return this.recurring.find((t) => t.id === id);
  }

  /** The app's open row for an occurrence day of a template, if it has one. */
  private rowFor(template: any, day: Day, ignoreEntries = false) {
    const { y, m } = ymd(day);
    // The month as the app lists it: a payment made in a neighbouring month
    // that names the occurrence settles it (summarizeMonth, MR-07/MR-30).
    const rows = ignoreEntries
      ? occurrencesForMonth([template], [], y, m - 1)
      : (() => {
          const month = summarizeMonth(this.transactions, [template], y, m - 1, { carriedDue: false });
          // With P-10's direct deposits in question, which Plan shows open (useBudgetMonth).
          return [...month.income, ...month.expenses, ...(month.questionAhead ?? [])].filter((row: any) => isOccurrence(row));
        })();
    return rows.find((row: any) => localDayOf(row.date) === day);
  }

  private tick(i: number, e: Event, body: Extract<EventBody, { type: "tickPay" | "tickBill" }>) {
    const template = this.template(body.templateId);
    if (!template) {
      this.notes.push(`event ${i}: template ${body.templateId} not in the app`);
      return;
    }
    // The user's ruling of 2026-12-24 (gap #4378, R-4): the newest action
    // wins. A skipped occurrence is ticked on the phone by bringing its row
    // back first (Plan's skipped row, withoutSkippedMonth), then ticking it.
    for (const [j, sk] of [...this.skipped]) {
      const c = this.s.events[j]?.body as any;
      if (sk.id !== template.id || c?.type !== "skip" || c.occurrence !== body.occurrence) continue;
      this.recurring = this.recurring.map((t) => (t.id === sk.id ? withoutSkippedMonth(t, sk.key) : t));
      this.skipped.delete(j);
      this.tickWithdrew.set(j, { ...sk, ticks: [] });
    }
    // Every tick of the occurrence made after the skip is newer than it: the
    // skip comes back only when they are all deleted (see `delete`).
    for (const [j, w] of this.tickWithdrew) {
      const c = this.s.events[j]?.body as any;
      if (w.id === template.id && c?.occurrence === body.occurrence && !w.ticks.includes(i)) w.ticks.push(i);
    }
    // An autopay that Plan shows open (not paid): due on the day of a
    // balance whose D19 question was left unanswered, it is "still due" and
    // not taken until answered or ticked (README D19 point 4,
    // balanceMoment.sameDayReading: sameDayPaid null). Its circle is an
    // ordinary tick then (useBillPayment.togglePaid: isAutoPaid is false),
    // saved and asked the D7 question, as any bill's (CUST-3).
    const shown = template.autoPay ? this.rowFor(template, body.occurrence) : undefined;
    const openOnPlan = !!shown && shown.sameDayPaid === null && !isAutoPaid(shown, this.stamp(e.enteredAt));
    if (body.type === "tickBill" && template.autoPay && !openOnPlan) {
      const auto = this.rowFor(template, body.occurrence, true);
      if (!auto || minorOf(Number(auto.amount), this.digits) === body.amount) {
        // The D6 answer "this autopay is already paid": given on Update
        // balance (CatchUpScreen), where it keeps the autopay out of
        // notInBalance; the app counts autopay from midnight on its day.
        this.autopayPaid.add(`${template.id}|${body.occurrence}`);
        return;
      }
      // Autopay took another amount: the circle cannot say so (it offers to
      // switch autopay off), so the real amount is typed with the bill's
      // name, and D10 links it to the occurrence.
    }
    const partner = body.method === "partner";
    const row = this.rowFor(template, body.occurrence, partner);
    if ((body.method === "manual" || partner) && !this.rowFor(template, body.occurrence)) {
      // Plan already shows it ticked (by the other partner, or earlier):
      // the circle is done, so nothing more is entered (D11: one record per
      // occurrence; the read side keeps the cautious amount).
      const settledByOther = this.rowFor(template, body.occurrence, true);
      // Ticked already by the same person: a second payment of their own
      // (README §3 rulings: the same person's ticks add up). The circle is
      // done, so it is typed with the item's name (below). By the other
      // partner: the same payment (D11), nothing more is entered.
      const samePerson = this.ticksOfOccurrence(template.id, body.occurrence, i).some((j) => {
        const other = this.s.events[j].body as Extract<EventBody, { type: "tickPay" | "tickBill" }>;
        return (other.method === "partner") === partner;
      });
      // Shown ticked only by a balance screen's "Yes, already in this
      // balance" (`sameDayTick`, README D19 point 5), with another amount:
      // the real amount is typed with the item's name (below). D10 links it
      // to the occurrence (recurring.billLinkOf leaves the answer's tick
      // out) and it replaces the answer's tick, once
      // (balanceMoment.withoutReplacedSameDayTicks). The same amount is
      // that answer: nothing more is entered.
      const settling = this.transactions.filter(
        (tx) => tx.recurringTransactionId === template.id && (tx.paidFor === body.occurrence || tx.occurrenceKey === body.occurrence)
      );
      const answerOnly =
        settling.length > 0 &&
        settling.every((tx) => tx.sameDayTick === true) &&
        settling.every((tx) => minorOf(Number(tx.amount), this.digits) !== body.amount);
      if (settledByOther && !samePerson && !answerOnly) {
        this.notes.push(`event ${i}: ${template.id} ${body.occurrence} already ticked on Plan: nothing entered`);
        return;
      }
    }
    const expected = row ? minorOf(Number(row.amount), this.digits) : NaN;
    const type = template.type === "income" ? "income" : "expense";
    // A tick made ahead of its day is typed with a date: the circle on Plan
    // always dates the payment today (useBillPayment.ts:131-134).
    const ahead = e.at.day > e.enteredAt.day;
    const circle = (body.method === "manual" || partner) && row && expected === body.amount && !ahead;
    if (circle) {
      // useBillPayment.togglePaid, on this phone or the partner's.
      const nowMs = partner ? this.stamp(madeAtOf(e)) : this.stamp(e.enteredAt);
      const now = new Date(nowMs);
      // Made before a legacy budget's update, the circle was the released
      // app's (App Store 1.1.1, useBillPayment.ts at 86b2dd4): it dated a tick
      // of another month's occurrence on its due day, a tick of this month's
      // the day it was confirmed. Version 2 dates every tick the day it was
      // confirmed (MR-07, MR-30). Legacy balance case #1620.
      const update = legacyMigrationOf(this.s);
      const due = new Date(row.date);
      const v1OtherMonth =
        update !== null && nowMs < this.stamp(update) &&
        !(due.getMonth() === now.getMonth() && due.getFullYear() === now.getFullYear());
      this.add(i, {
        description: row.description,
        amount: row.amount,
        category: row.category,
        type,
        // Dated the day it was confirmed, whatever month the occurrence is
        // in (it names it in paidFor); the released app's rule before the
        // update (above).
        date: v1OtherMonth ? row.date : atNoon(now.getTime()),
        scheduledFor: row.date,
        userId: partner ? PARTNER : ME,
        recurringTransactionId: template.id,
        // The occurrence it pays (D10).
        paidFor: row.occurrenceKey || dayKeyOf(row.date),
        ...(row.occurrenceKey ? { occurrenceKey: row.occurrenceKey } : {}),
        ...(row.paymentType ? { paymentType: row.paymentType } : {}),
        // Plan's row for the rest of a partly paid bill (useBillPayment).
        ...(row.partlyPaid ? { paidRest: true } : {}),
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
        this.applePay(i, { description: template.name, amountMinor: body.amount, category: template.category, day: e.at.day, credit: false, at: e.at }, this.stamp(e.enteredAt), { templateId: template.id, occurrence: body.occurrence });
        return;
      }
      this.notes.push(`event ${i}: Apple Pay cannot bring income; saved through Quick add`);
    }
    const method = body.method === "applePay" ? "quickAdd" : body.method;
    this.typed(
      i,
      method,
      { description: template.name, amountMinor: body.amount, category: template.category, type, day: e.at.day, noise: parseNoise(e) },
      method === "partner" ? this.stamp(madeAtOf(e)) : this.stamp(e.enteredAt),
      { templateId: template.id, occurrence: body.occurrence }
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

  /** The card payment entered last before event `i` (in the app's order), as saved. */
  private lastCardPayment(i: number) {
    for (let k = this.next - 1; k >= 0; k--) {
      const j = this.order[k];
      if (j === i) continue;
      if (this.s.events[j].body.type !== "cardPayment") continue;
      const ids = this.made.get(j) ?? [];
      const found = this.transactions.find((tx) => ids.includes(String(tx.id)));
      // A payment deleted before the answer was never the one asked about:
      // the app asks when a payment is saved, so the answer belongs to the
      // payment before it (README Appendix A.2.1, as the models read it;
      // add-then-delete leaves no trace; big-runs BR-5, #6351).
      if (!found) continue;
      return found;
    }
    return undefined;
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
          this.applePay(i, { description: body.name, amountMinor: body.amount, category: body.category, day: e.at.day, credit, at: e.at }, this.stamp(e.enteredAt));
          return;
        }
        this.typed(
          i,
          body.method,
          { description: body.name, amountMinor: body.amount, category: body.category, type: "expense", day: e.at.day, paymentType: credit ? "credit" : "debit", chosen: credit, noise: parseNoise(e) },
          body.method === "partner" ? this.stamp(madeAtOf(e)) : this.stamp(e.enteredAt)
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
          method === "partner" ? this.stamp(madeAtOf(e)) : this.stamp(e.enteredAt)
        );
        return;
      }
      case "tickPay":
      case "tickBill": {
        this.tick(i, e, body);
        // README §8.5 P-2: the day the money really moved given on the
        // entry ("Paid on" / "Received on", AddTransactionScreen): the entry
        // is dated that day and keeps it as `actualDay`.
        if (body.actualDay) {
          const ids = this.made.get(i) ?? [];
          const day = localNoon(body.actualDay);
          this.transactions = this.transactions.map((tx) =>
            ids.includes(String(tx.id)) ? { ...tx, date: day, localDate: localDayKey(day), actualDay: body.actualDay } : tx
          );
        }
        return;
      }
      case "skip": {
        const template = this.template(body.templateId);
        if (!template) return;
        const row = { date: localNoon(body.occurrence), ...(isByDays(template) ? { occurrenceKey: body.occurrence } : {}) };
        const key = slotKeyOf(template, row);
        // README §8.5 P-13: "Skip it" at "Skip it anyway?" (PlanScreen) reverses
        // a stored Yes first (balanceMoment.reversedSameDayAnswers).
        if (body.reversal) {
          const changed = reversedSameDayAnswers(this.transactions, `tick-${template.id}-${body.occurrence}`, this.stamp(e.enteredAt));
          if (changed.length) {
            const byId = new Map(changed.map((tx) => [String(tx.id), tx]));
            this.transactions = this.transactions.map((tx) => byId.get(String(tx.id)) ?? tx);
          }
        }
        // The user's ruling of 2026-12-24 (gap #4378, R-4): the newest action
        // wins. On the phone a ticked occurrence is skipped from its tick's
        // own row, which deletes the tick and skips it (useDeleteTransaction:
        // removeSaved, then withSkippedMonth), so a skip after a tick
        // withdraws the ticks taken so far.
        // (Deleting the skip event later puts them back, as both calculators
        // read a skip that is gone: see `delete`.)
        const withdrew: { j: number; ids: string[]; txs: any[] }[] = [];
        for (const [j, ids] of [...this.made]) {
          const c = this.s.events[j]?.body;
          if (!c || (c.type !== "tickPay" && c.type !== "tickBill")) continue;
          if (c.templateId !== body.templateId || c.occurrence !== body.occurrence) continue;
          withdrew.push({ j, ids, txs: this.transactions.filter((tx) => ids.includes(String(tx.id))) });
          this.transactions = this.transactions.filter((tx) => !ids.includes(String(tx.id)));
          this.made.delete(j);
        }
        if (withdrew.length) this.skipWithdrew.set(i, withdrew);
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
      case "cardExcessIs": {
        // D21 (CardScreen / AddTransactionScreen / QuickAddScreen through
        // entryQuestions.withCardExcessAnswer): asked once, when the card
        // payment entered just before is saved, only when it is above what
        // was owed (after refunds) and not answered yet. Not answered, the
        // extra is a credit (creditCard.runCard); "No, I owed more" is
        // cardExcess "older".
        const last = this.lastCardPayment(i);
        if (!last) return;
        const n = now();
        if (last.cardExcess) return;
        if (!(paymentExcess(this.transactions, this.recurring, last, n) > 0)) return;
        const answer = body.answer === "credit" ? "credit" : body.answer === "split" ? "split" : "older";
        // Round 3 (P-6): "Part of it" with its amount (CardScreen's sheet).
        const part = body.answer === "split" ? { cardOlderPart: majorOf(body.part ?? 0, this.digits) } : {};
        this.transactions = this.transactions.map((tx) => (tx.id === last.id ? { ...tx, cardExcess: answer, ...part } : tx));
        return;
      }
      case "moveToSavings":
      case "takeFromSavings": {
        const deferred = cmpDay(e.at.day, e.enteredAt.day) > 0;
        if (deferred) this.notes.push(`event ${i}: no-feature:datedMove ${APP_NO_FEATURE.datedMove}`);
        const ms = this.stamp(appMomentOf(e));
        const into = body.type === "moveToSavings";
        if (!into) {
          // MoveToSavingsScreen (D9): never more than the savings total
          // (the jar's total; the button is off at 0 and "too much" cannot
          // be saved), so a larger take-out is refused and saves nothing.
          const n = new Date(ms);
          const idx = monthIndexOf(n);
          const carried = carryOf(this.transactions, this.recurring, this.plan.saving, carryStartOf(this.plan, n), idx, n);
          const total = monthFigures(this.transactions, this.recurring, this.plan.saving, n, carried).savingsTotal;
          if (majorOf(body.amount, this.digits) > total + 10 ** -this.digits / 2) {
            this.notes.push(`event ${i}: take-out of ${body.amount} above the savings total ${total}: refused by the screen`);
            return;
          }
        }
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
        // CatchUpScreen asks about today's autopay and direct deposit (D6):
        // direct deposit starts as in the balance; autopay is in it when
        // answered "paid".
        const n = now();
        // CatchUpScreen asks about everything due today (D19): "Already in
        // this balance?" Yes / No, or left unanswered. An autopay the
        // scenario ticked earlier (the D6 "already paid") is answered Yes.
        // A balance the released app saved (legacy, before the update) had
        // the D6 question only: today's direct deposit in, autopay in when
        // answered "paid".
        const released = (() => {
          const mig = legacyMigrationOf(this.s);
          return !!mig && n.getTime() < localDate(mig).getTime();
        })();
        const listed = overdueOf(this.transactions, this.recurring, n);
        const dueToday = [
          ...listed.filter((item: any) => isDueToday(item, n) && (!released || isAutomatic(item))),
          ...(released ? [] : aheadTodayOf(this.transactions, n)),
          // README §8.5 P-4: late pay and bills, asked on Update balance (CatchUpScreen); not by the released app.
          ...(released ? [] : listed.filter((item: any) => !isDueToday(item, n) && isLateItem(item))),
        ];
        const answer = this.sameDayAnswer(body.sameDay, `event ${i}`);
        const paidBefore = (item: any) => this.autopayPaid.has(`${item.recurringTransactionId}|${localDayOf(item.date)}`);
        const asked = answersOf(
          dueToday,
          (item: any) =>
            answer(item) ??
            (released
              ? item.type === "income" || paidBefore(item)
              : isAutomatic(item) && item.type === "expense" && paidBefore(item)
              ? true
              : undefined),
          ME,
          n.getTime()
        );
        const paid = asked.payments.map((tx, k) => ({ ...tx, id: `bal-${i}-tick-${k}` }));
        const id = this.saveBalance(body.typed, n, paid, `bal-${i}`, asked.sameDayIn, asked.lateAsked);
        if (id) this.made.set(i, [id]);
        return;
      }
      case "wasInBalance": {
        // D7 (entryQuestions.withBalanceAnswer): the answer saved on the
        // entry as `inBalance`.
        const ids = this.made.get(body.eventIndex) ?? this.confirmedBy.get(body.eventIndex) ?? [];
        this.transactions = this.transactions.map((tx) => (ids.includes(String(tx.id)) ? { ...tx, inBalance: body.answer } : tx));
        return;
      }
      case "setSavings": {
        // D18 (SavingsScreen, savings.savingsSetEntry): the difference to
        // the savings total as a move in or a take-out.
        const n = now();
        const idx = monthIndexOf(n);
        const carried = carryOf(this.transactions, this.recurring, this.plan.saving, carryStartOf(this.plan, n), idx, n);
        const total = monthFigures(this.transactions, this.recurring, this.plan.saving, n, carried).savingsTotal;
        // useSavingsJar.setTo: with the jar's net before it (MR-34 anchor).
        const made = savingsSetEntry(total, majorOf(body.amount, this.digits), n, ME, { transactions: this.transactions, carryStart: carryStartOf(this.plan, n) });
        if (made) this.add(i, { ...made, description: made.type === "income" ? "Taken from savings" : "Moved to savings" });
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
        // Plan's "Received" circle (PlanScreen.confirmIncome): paidByCheck,
        // dated today when it came before the day it was entered for. A
        // different amount is put right on the entry first
        // (AddTransactionScreen), dated the day it arrived.
        // Round 3 D3c: the released app (App Store 1.1.1) had no confirmation
        // for one-off income (it counted it on its date: recurring.
        // isExpectedIncome at 86b2dd4), so one made before a legacy budget's
        // update is not stored (MR-85 #1974's harness item; MR-90).
        const update = legacyMigrationOf(this.s);
        if (update !== null && this.stamp(e.enteredAt) < this.stamp(update)) {
          this.notes.push(`event ${i}: confirmIncome before the update: the released app could not store it`);
          return;
        }
        const ids = this.made.get(body.eventIndex) ?? [];
        if (!ids.length) {
          this.notes.push(`event ${i}: confirmIncome of event ${body.eventIndex} found no entry`);
          return;
        }
        const nowMs = this.stamp(e.enteredAt);
        const amount = majorOf(body.amount, this.digits);
        const arrived = atNoon(localNoon(e.at.day));
        const all = this.transactions;
        // Round 3 (Q-B): the D7 answer given at "Received" (a wasInBalance
        // event naming this one) is saved on the income entry.
        this.confirmedBy.set(i, ids);
        this.transactions = this.transactions.map((tx) =>
          ids.includes(String(tx.id))
            ? {
                ...tx,
                amount,
                paidByCheck: true,
                confirmedAt: nowMs,
                ...(atNoon(Number(tx.date)) !== arrived && !insideSameDayBalance(tx, all)
                  ? { date: arrived, localDate: localDayKey(arrived), enteredFor: Number(tx.date) }
                  : {}),
                updatedAt: nowMs,
              }
            : tx
        );
        return;
      }
      case "payRest": {
        // The rest of a partly paid bill, typed with its name: D10 asks "Is
        // this Rent for December?" and the answer links it.
        const template = this.template(body.templateId);
        if (!template) return;
        if (body.method === "applePay") {
          this.applePay(i, { description: template.name, amountMinor: body.amount, category: template.category, day: e.at.day, credit: false, at: e.at }, this.stamp(e.enteredAt), { templateId: template.id, occurrence: body.occurrence });
          return;
        }
        this.typed(
          i,
          body.method,
          { description: template.name, amountMinor: body.amount, category: template.category, type: "expense", day: e.at.day, noise: parseNoise(e) },
          body.method === "partner" ? this.stamp(madeAtOf(e)) : this.stamp(e.enteredAt),
          { templateId: template.id, occurrence: body.occurrence }
        );
        return;
      }
      case "expectedIncome": {
        // P-5: Plan's "Next income expected" (a day only), shared in the plan.
        this.plan = { ...this.plan, expectedIncomeOn: body.on ? localDate({ day: body.on, minute: 0 }).getTime() : null };
        return;
      }
      case "reimport": {
        const first = this.s.events[body.eventIndex];
        const ids = this.made.get(body.eventIndex) ?? [];
        if (!first || !("method" in first.body) || first.body.method !== "applePay" || !ids.length) {
          this.notes.push(`event ${i}: reimport of event ${body.eventIndex}, which is not a saved Apple Pay import: nothing`);
          return;
        }
        // functions/applePay.js (dedupeKey with the purchase's own time
        // `at`, kept 31 days, claimed atomically): the same purchase sent
        // again at any later time is the same one, and nothing is added.
        this.notes.push(`event ${i}: reimport of an Apple Pay purchase: the same purchase, nothing added`);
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
      case "edit": {
        // Contract R2 (D22): the entry edited in place (the edit screen, as
        // confirmIncome above): a new amount; its date and creation time stay.
        const ids = this.made.get(body.eventIndex) ?? [];
        if (!ids.length) {
          this.notes.push(`event ${i}: edit of event ${body.eventIndex} found no entry`);
          return;
        }
        const nowMs = this.stamp(e.enteredAt);
        const amount = majorOf(body.amount, this.digits);
        this.transactions = this.transactions.map((tx) => (ids.includes(String(tx.id)) ? { ...tx, amount, updatedAt: nowMs } : tx));
        return;
      }
      case "changeSameDay": {
        // Round 3 (README §8.5 P-13): "Already in this balance: Yes · Change"
        // on Update balance (CatchUpScreen), balanceMoment.withChangedSameDayAnswer
        // on the balance that holds the answer.
        const ids = (this.made.get(body.eventIndex) ?? []).map(String);
        const nowMs = this.stamp(e.enteredAt);
        const id = `tick-${body.templateId}-${body.occurrence}`;
        this.transactions = this.transactions.map((tx) =>
          ids.includes(String(tx.id)) ? { ...withChangedSameDayAnswer(tx, id, body.answer, nowMs), updatedAt: nowMs } : tx
        );
        return;
      }
      case "answerDuplicate": {
        // Round 3 (Q-A, P-3, P-7; AddTransactionScreen's open question "Is
        // this the same one?"): saved on the entry marked a possible duplicate.
        const ids = (this.made.get(body.eventIndex) ?? []).map(String);
        const nowMs = this.stamp(e.enteredAt);
        this.transactions = this.transactions.map((tx) => {
          if (!ids.includes(String(tx.id)) || !tx.dupOf) return tx;
          const other = this.transactions.find((o) => String(o.id) === String(tx.dupOf));
          return { ...withDuplicateAnswer(tx, body.answer, other, nowMs), updatedAt: nowMs };
        });
        return;
      }
      case "tickConflictIs": {
        const right = this.s.events[body.eventIndex];
        if (!right || (right.body.type !== "tickPay" && right.body.type !== "tickBill")) return;
        const rb = right.body;
        const rightIds = this.made.get(body.eventIndex) ?? [];
        const rightSaved = rightIds.length > 0;
        const template = this.template(rb.templateId);
        const nowMs = this.stamp(e.enteredAt);
        // Round 3 (P-3, Q-A): "Which amount is right?" between a payment and
        // one typed again that waits as a possible duplicate: opened, it was
        // answered "Same one" first (AddTransactionScreen), which makes it a
        // payment of that occurrence (D11 with the other).
        const ofOccurrence = new Set(
          this.transactions
            .filter((tx) => tx.recurringTransactionId === rb.templateId && (tx.paidFor === rb.occurrence || tx.occurrenceKey === rb.occurrence))
            .map((tx) => String(tx.id))
        );
        const otherIds = new Set(this.ticksOfOccurrence(rb.templateId, rb.occurrence, body.eventIndex).flatMap((j) => this.made.get(j) ?? []).map(String));
        this.transactions = this.transactions.map((tx) => {
          if (!(tx.dupKind === "tick" && !tx.dupAnswer && tx.dupOf)) return tx;
          const mine = rightIds.includes(String(tx.id)) || otherIds.has(String(tx.id));
          if (!mine || !ofOccurrence.has(String(tx.dupOf))) return tx;
          const other = this.transactions.find((o) => String(o.id) === String(tx.dupOf));
          return { ...withDuplicateAnswer(tx, "same", other, nowMs), updatedAt: nowMs };
        });
        // The user's decision of 2026-12-23 (duplicates.samePairKeepOf): the same
        // person's pay typed again and answered "Same one": "Which amount is
        // right?" chooses which of the two records counts (dupKeep).
        // A pay typed again more than once (the cautious reading of
        // 2026-12-24): each is asked against the pay as it counts then (the
        // first record, or the newest one typed again that replaced it), so
        // the named entry is "this" for itself and "other" for an entry typed
        // again after it while it counted.
        {
          const pairs = this.transactions
            .filter(
              (tx) =>
                tx.dupKind === "tick" && tx.dupAnswer === "same" && tx.dupSamePerson === true && tx.type === "income" &&
                (rightIds.includes(String(tx.id)) || otherIds.has(String(tx.id)) || rightIds.includes(String(tx.dupOf))) &&
                (ofOccurrence.has(String(tx.dupOf)) || rightIds.includes(String(tx.dupOf)) || otherIds.has(String(tx.dupOf)))
            )
            .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0) || String(a.id).localeCompare(String(b.id)));
          if (pairs.length > 0) {
            const keepOf = new Map<string, "this" | "other">();
            let current = String(pairs[0].dupOf);
            for (const pair of pairs) {
              const id = String(pair.id);
              const keep = rightIds.includes(id) ? "this" : rightIds.includes(current) ? "other" : undefined;
              if (keep) keepOf.set(id, keep);
              const stands = keep ?? pair.dupKeep ?? samePairKeepOf(pair, payAsItCounts(this.transactions, pair, this.transactions.find((o) => String(o.id) === String(pair.dupOf))));
              if (stands === "this") current = id;
            }
            if (keepOf.size > 0) {
              this.transactions = this.transactions.map((tx) =>
                keepOf.has(String(tx.id)) ? { ...withDupKeep(tx, keepOf.get(String(tx.id))!, nowMs), updatedAt: nowMs } : tx
              );
              return;
            }
          }
        }
        // The right one may have been typed while the occurrence showed
        // ticked, so D10 left it unlinked: resolving it, the person links it
        // to the occurrence (it is that payment, D11).
        if (rightSaved && template)
          this.transactions = this.transactions.map((tx) =>
            rightIds.includes(String(tx.id)) && !tx.recurringTransactionId && tx.dupAnswer !== "different"
              ? { ...tx, recurringTransactionId: template.id, paidFor: rb.occurrence, ...(isByDays(template) ? { occurrenceKey: rb.occurrence } : {}) }
              : tx
          );
        // Round 3 (round3-design §1.5): an entry answered "Different" is an
        // ordinary entry, never asked about that record again: no D11
        // question names it (TickConflictAsker lists linked entries only).
        // The scenario's own answer counts too: "Different" given (answerDuplicate) for the named tick
        // before this answer, also when the app never marked it (nothing is then deleted by hand either).
        const saidDifferent = (() => {
          let a: string | undefined;
          for (let k = 0; k < this.next; k++) {
            const x = this.s.events[this.order[k]]?.body as any;
            if (x?.type === "answerDuplicate" && x.eventIndex === body.eventIndex) a = x.answer;
          }
          return a === "different";
        })();
        if (saidDifferent || this.transactions.some((tx) => rightIds.includes(String(tx.id)) && tx.dupAnswer === "different")) {
          this.notes.push(`event ${i}: no-feature:tickConflictIs names an entry answered "Different" (round3-design §1.5)`);
          return;
        }
        // README D11 (TickConflictAsker): two people's amounts for one
        // occurrence: "Two amounts were entered for Rent. Which is right?".
        // The chosen person's newest entry carries the answer.
        if (rightSaved) {
          const conflict = tickConflictsOf(this.transactions, this.recurring).find((c) =>
            c.choices.some((choice) => rightIds.includes(String(choice.entry?.id)))
          );
          const person = this.transactions.find((tx) => rightIds.includes(String(tx.id)))?.userId;
          const choice = conflict?.choices.find((c) => c.entry?.userId === person);
          if (choice) {
            this.transactions = this.transactions.map((tx) => (tx.id === choice.entry.id ? { ...tx, tickChosenAt: nowMs } : tx));
            return;
          }
        }
        const others = this.ticksOfOccurrence(rb.templateId, rb.occurrence, body.eventIndex);
        // One person's own bill payments add up (README §3 rulings): there
        // is nothing to choose between, and the app asks nothing.
        const samePerson = others.every((j) => {
          const other = this.s.events[j].body as Extract<EventBody, { type: "tickPay" | "tickBill" }>;
          return (other.method === "partner") === (rb.method === "partner");
        });
        if (rb.type === "tickBill" && samePerson) return;
        // No question in the app (one person's two amounts for one pay, or
        // a tick that saved nothing because Plan already showed it ticked):
        // the person corrects it by hand, deleting the wrong entry, or
        // editing the amount of the only one there.
        this.notes.push(`event ${i}: no-feature:tickConflictIs ${APP_NO_FEATURE.tickConflictIs}`);
        let kept = rightSaved;
        for (const j of others) {
          const other = this.s.events[j].body as Extract<EventBody, { type: "tickPay" | "tickBill" }>;
          if (other.amount === rb.amount) {
            kept = true;
            continue;
          }
          const ids = this.made.get(j)!;
          if (!kept) {
            const amount = majorOf(rb.amount, this.digits);
            this.transactions = this.transactions.map((tx) => (ids.includes(String(tx.id)) ? { ...tx, amount } : tx));
            kept = true;
            continue;
          }
          this.transactions = this.transactions.filter((tx) => !ids.includes(String(tx.id)));
          this.made.delete(j);
        }
        return;
      }
      case "delete": {
        // The user's decision of 2026-12-27: the Savings screen refuses to
        // delete a move in when what was taken out since leaves less in the
        // jar than the move (savings.canDeleteMove): nothing is deleted.
        {
          const made = this.made.get(body.eventIndex);
          const moved = made?.length === 1 ? this.transactions.find((tx) => String(tx.id) === made[0]) : undefined;
          if (moved && moved.toSavings === true) {
            const n = new Date(this.stamp(appMomentOf(e)));
            const after = jarAfterRemoving(this.transactions, this.recurring, this.plan.saving, carryStartOf(this.plan, n), String(moved.id), n);
            if (!canDeleteMove(after)) {
              this.notes.push(`event ${i}: delete of a move of ${moved.amount} would leave the jar at ${after}: refused by the screen`);
              return;
            }
          }
        }
        // The user's ruling of 2026-12-24 (gap #4378, R-4): the newest action
        // wins. A tick that withdrew a skip (see `tick`) deleted, and no other
        // tick made after that skip left, the skip is the newest action
        // again: the occurrence is skipped, as in the history without the
        // tick (the mirror of a deleted skip putting its ticks back).
        for (const [j, w] of [...this.tickWithdrew]) {
          if (!w.ticks.includes(body.eventIndex)) continue;
          w.ticks = w.ticks.filter((k) => k !== body.eventIndex);
          if (w.ticks.length) continue;
          this.recurring = this.recurring.map((t) => (t.id === w.id ? withSkippedMonth(t, w.key) : t));
          this.skipped.set(j, { id: w.id, key: w.key });
          this.tickWithdrew.delete(j);
        }
        const ids = this.made.get(body.eventIndex);
        const skip = this.skipped.get(body.eventIndex);
        const goal = this.goalBefore.get(body.eventIndex);
        if (ids && ids.length) {
          this.transactions = this.transactions.filter((tx) => !ids.includes(String(tx.id)));
          this.made.delete(body.eventIndex);
        } else if (skip) {
          this.recurring = this.recurring.map((t) => (t.id === skip.id ? withoutSkippedMonth(t, skip.key) : t));
          this.skipped.delete(body.eventIndex);
          for (const w of this.skipWithdrew.get(body.eventIndex) ?? []) {
            this.transactions = [...this.transactions, ...w.txs];
            this.made.set(w.j, w.ids);
          }
          this.skipWithdrew.delete(body.eventIndex);
        } else if (this.tickWithdrew.has(body.eventIndex)) {
          // A skip a later tick withdrew, deleted: the tick stands, nothing comes back.
          this.tickWithdrew.delete(body.eventIndex);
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

  /**
   * Migration runs still to come (README D20, §10.2): the moment version 2
   * first opened a legacy budget, then Scenario.migrationRuns, in order. A
   * run at the same moment as an event comes first (that event is made by
   * version 2: README §11, migratedAt).
   */
  private runsLeft: Moment[] = [];

  /** The app's migration steps (services/migrations.runMigrations) on the stored data, as a phone opening the budget runs them. */
  private migrateAt(at: Moment) {
    const after = appMigrate({ scenario: this.s, moment: at, transactions: this.transactions, recurringTransactions: this.recurring, plan: this.plan, notes: this.notes }, at);
    this.transactions = after.transactions;
    this.plan = after.plan;
  }

  /** Every migration run due by `moment` (inclusive). */
  private runsDue(moment: Moment) {
    while (this.runsLeft.length && cmpMoment(this.runsLeft[0], moment) <= 0) this.migrateAt(this.runsLeft.shift()!);
  }

  /** Applies every event entered by `moment` (inclusive). */
  advanceTo(moment: Moment) {
    while (this.next < this.order.length) {
      const i = this.order[this.next];
      if (cmpMoment(appMomentOf(this.s.events[i]), moment) > 0) break;
      this.runsDue(appMomentOf(this.s.events[i]));
      this.apply(i);
      this.next += 1;
    }
    this.runsDue(moment);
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
    this.runsDue(appMomentOf(this.s.events[i]));
    this.apply(i);
    this.next += 1;
    return i;
  }

  snapshot(moment: Moment): AppSnapshot {
    // The state as of `moment` includes every migration run due by then
    // (a replay read between events, as P3, P6 and P10 do).
    this.runsDue(moment);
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
  /** Money from earlier months, split (savings.carryOf), as useCarry gives it. */
  carried: Carry;
  carryStart: number;
  figures: ReturnType<typeof monthFigures>;
  /** The entries the figures read (shownEntries). */
  entries: any[];
}

/**
 * The instant numbers are read at a moment: the end of its minute, so every
 * entry made during that minute is in (as "entered by the moment" says).
 */
export const readTime = (at: Moment) => localDate(at).getTime() + 59_999;

const read = (st: AppSnapshot, at: Moment): Read => {
  // P-5: the plan's expected income day, as DataContext sets it.
  setExpectedIncomeOn(expectedIncomeOnOf(st.plan));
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

/**
 * The entries as the app's figures read them (DataContext `transactions`,
 * MR-84): balances the released app saved anchored as the migration anchors
 * them, applied in memory; the snapshot's own list stays as stored.
 */
const shownMemo = new WeakMap<AppSnapshot, Map<number, any[]>>();
const shownEntries = (st: AppSnapshot, now: Date): any[] => {
  let byNow = shownMemo.get(st);
  if (!byNow) shownMemo.set(st, (byNow = new Map()));
  const key = now.getTime();
  let hit = byNow.get(key);
  if (!hit) {
    hit = withBalancesAnchored({ plan: st.plan, transactions: st.transactions, recurringTransactions: st.recurringTransactions }, key);
    byNow.set(key, hit);
  }
  return hit;
};

const readUncached = (st: AppSnapshot, at: Moment): Read => {
  const now = new Date(readTime(at));
  const carryStart = carryStartOf(st.plan, now);
  const entries = shownEntries(st, now);
  const carried = carryOf(entries, st.recurringTransactions, st.plan.saving, carryStart, monthIndexOf(now), now);
  const figures = monthFigures(entries, st.recurringTransactions, st.plan.saving, now, carried);
  return { now, carried, carryStart, figures, entries };
};

/** monthFigures as the app reads it at `at` (round 4: the overdue line, SaveBehind, the review notice). */
export const appFiguresAt = (st: AppSnapshot, at: Moment) => {
  prepareApp(st.scenario);
  return read(st, at).figures;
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
  const { now, carried, figures, entries } = read(st, at);
  const { month, saving, left, today } = figures;
  const tx = entries;
  const rec = st.recurringTransactions;
  const thisIdx = monthIndexOf(now);
  // B: Update balance's own figure for the bank (planCorrection.appBalance,
  // with the split carry as useSaveBalance passes it).
  const pc = planCorrection({ transactions: tx, recurringTransactions: rec, goal: goalFor(st.plan.saving, thisIdx), now, carried });
  // Rcv: Spent's "Received" (ExpensesScreen, monthResult.monthMoney), this month to today.
  const received = monthMoney(tx, rec, now.getFullYear(), now.getMonth(), now).received;
  // useBudgetMonth.ts (`pendingIncome`, this month)
  // useBudgetMonth.ts (`pendingIncome`, this month): overdue income is not
  // still to come (round 4 decision 2).
  const pending = toCents(
    month.income
      .filter((t: any) => isExpectedIncome(t, now) && !(month.overdue ?? []).includes(t))
      .reduce((sum: number, t: any) => sum + (Number(t.amount) || 0), 0)
  );
  const due = billsStillDue(month.expenses, now);
  // P, H, DueBeforeP, Ahead, cash(t), run-out: Today's `waiting` (see the
  // header); without it, the same cashInHand call spendableToday makes.
  const hand = handOf(figures, now, carried);
  // A, signed, and most: monthFigures (README §4.2, §6), as Today, Spent,
  // How Today and "Can I afford it?" read them.
  const A = m(figures.available);
  const short = hand ? m(hand.short) : Math.max(0, -A);
  return {
    B: m(pc.appBalance),
    Rcv: m(received),
    Exp: m(pending),
    Due: m(due),
    C: m(figures.card),
    SaveM: m(saving),
    SaveNow: m(figures.savingNow),
    SaveHeld: m(figures.savingHeld),
    // Round 4 decision 3: the unfunded saving held in A (monthFigures).
    SaveBehind: m(figures.savingBehind),
    S: m(figures.savings),
    R: m(figures.rollover),
    L: m(left),
    P: hand ? localDayOf(hand.until) : "n/a",
    H: hand ? localDayOf(hand.horizon) : "n/a",
    DueBeforeP: hand ? m(hand.dueFirst) : NaN,
    Ahead: hand ? m(hand.ahead) : NaN,
    A,
    Short: short,
    cash: hand ? hand.cash.map((c) => ({ day: localDayOf(c.day), amount: m(c.amount) })) : [],
    most: options.most === false ? NaN : m(figures.most),
    runOut: !hand ? "n/a" : hand.runsOut === null ? null : hand.runsOut.overdrawn ? "overdrawn" : localDayOf(hand.runsOut.date),
    U: m(figures.unconfirmed),
    LB: m(figures.bridge),
    // P-5: the projected gap, from monthFigures (Plan's line).
    G: figures.planning ? m(figures.planning.gap) : 0,
  };
};

/**
 * README §4.2's figures as the app works them out: Today's `waiting`
 * (monthFigures(...).today.waiting) when it is there, else the very
 * cashInHand call spendableToday makes (same income, expenses, saving, L,
 * later months and card). Null when no repeating pay is waiting at all.
 */
const handOf = (figures: ReturnType<typeof monthFigures>, now: Date, carried: Carry) => {
  const w = figures.today?.waiting;
  if (w)
    return { until: w.until, horizon: w.horizon, dueFirst: w.dueFirst, ahead: w.ahead, available: w.available, short: w.short, cash: w.cash, runsOut: w.runsOut };
  const c = cashInHand(figures.month.income, figures.month.expenses, now, carried, {
    saving: figures.saving,
    left: figures.left,
    later: figures.later,
    card: figures.card,
  });
  if (c) return { until: c.payday, horizon: c.horizon, dueFirst: c.dueFirst, ahead: c.ahead, available: c.available, short: c.short, cash: c.cash, runsOut: c.runsOut };
  // No repeating pay waiting at all: the same window, from cashWithoutPay
  // (P = the 1st of next month, D23), as monthFigures and Today read it.
  const w0 = cashWithoutPay(figures.month.income, figures.month.expenses, now, carried, figures.saving, figures.left, figures.card, figures.later);
  return { until: w0.payday, horizon: w0.horizon, dueFirst: w0.dueFirst, ahead: w0.ahead, available: w0.available, short: w0.short, cash: w0.cash, runsOut: w0.runsOut };
};

/** Fields the app cannot produce (always NaN / "n/a" / []), for P2. */
export const APP_UNAVAILABLE: (keyof Numbers)[] = [];
/** Fields that are derived from other app figures, not read (see header): Short when cashInHand is null. */
export const APP_DERIVED: (keyof Numbers)[] = ["Short"];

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
  // P-5: the plan's expected income day, as DataContext sets it.
  setExpectedIncomeOn(expectedIncomeOnOf(st.plan));
  const digits = st.scenario.currency.digits;
  const { figures } = read(st, at);
  const { month, left, saving, today } = figures;
  // TodayScreen's `nothingYet`: no income, nothing short, nothing left.
  if (month.totalIncome <= 0 && !shortfallOf(left, saving) && left <= 0) return { kind: "none", amount: NaN, short: false, basis: "none" };
  if (today) {
    // useBudgetMonth's `tight`: short (or nothing in hand) until P, with or
    // without repeating pay (`held`, README §4.2).
    const tight = !!today.held && today.held.inHand <= 0;
    if (tight) {
      const s = minorOf(today.held!.short, digits);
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
  // P-5: the plan's expected income day, as DataContext sets it.
  setExpectedIncomeOn(expectedIncomeOnOf(st.plan));
  const digits = st.scenario.currency.digits;
  const { now, carried, figures, entries } = read(st, at);
  const { month, left, saving } = figures;
  // TodayScreen's pathWith: no graph only when there is nothing yet.
  if (month.totalIncome <= 0 && !shortfallOf(left, saving) && left <= 0) return null;
  const pretend = tried ? { ahead: tried.ahead, amount: majorOf(tried.amount, digits) } : undefined;
  return graphDays(
    month.income,
    month.expenses,
    left,
    now,
    month.usedBefore,
    saving,
    carried,
    31,
    pretend,
    figures.later,
    (day: Date) => cardOwed(entries, st.recurringTransactions, day).owed,
    // TodayScreen passes useBudgetMonth's monthOnDay: the same sums.
    monthOnDaysFor(entries, st.recurringTransactions, st.plan.saving, now, carried)
  ).map((d) => ({ day: localDayOf(d.date), amount: minorOf(d.amount, digits), short: d.short }));
};

/**
 * P-5 (round 3): whether the no-payday planning period applies at `at`
 * (monthFigures `planning`: no repeating pay waiting at all). The daily
 * spread changed there (month plus bill deadlines, decision of 2026-12-21).
 */
export const appNoPayday = (st: AppSnapshot, at: Moment): boolean => {
  setExpectedIncomeOn(expectedIncomeOnOf(st.plan));
  return read(st, at).figures.planning !== null;
};

/** One day of the calendar and the week strip, in minor units (monthDays.DayFigures). */
export interface PastDay {
  day: Day;
  allowance: number | null;
  spent: number;
  leftover: number | null;
  rolledOver: number;
  short: number;
  until: Day | null;
}

/**
 * The calendar's figures for `days` (CalendarScreen.tsx:49-58 and the week
 * strip: monthDays.dayReader with the budget's plan and carry start, read
 * at `at`), each day in minor units. Used for README §5.5 "past days are
 * frozen as shown" (P7 frozen, six-checks C-3).
 */
export const appPastDays = (st: AppSnapshot, at: Moment, days: Day[]): PastDay[] => {
  // P-5: the plan's expected income day, as DataContext sets it.
  setExpectedIncomeOn(expectedIncomeOnOf(st.plan));
  prepareApp(st.scenario);
  const digits = st.scenario.currency.digits;
  const now = new Date(readTime(at));
  const { read } = dayReader({ transactions: shownEntries(st, now), recurringTransactions: st.recurringTransactions, plan: st.plan.saving, carryStart: carryStartOf(st.plan, now), now });
  return days.map((day) => {
    const [y, m, d] = day.split("-").map(Number);
    const f = read(new Date(y, m - 1, d));
    const minor = (v: number | null) => (v === null ? null : minorOf(v, digits));
    return { day, allowance: minor(f.allowance), spent: minorOf(f.spent, digits), leftover: minor(f.leftover), rolledOver: minorOf(f.rolledOver, digits), short: minorOf(f.short, digits), until: f.until ? localDayOf(f.until) : null };
  });
};

export type Verdict = "today" | "spread" | "no" | "none";

/** "Can I afford it?" for a price in minor units, as the app answers it (afford.ts affordCheck; null = no answer). */
export const appVerdict = (st: AppSnapshot, at: Moment, priceMinor: number): Verdict => {
  // P-5: the plan's expected income day, as DataContext sets it.
  setExpectedIncomeOn(expectedIncomeOnOf(st.plan));
  const { now, carried, entries } = read(st, at);
  const answer = affordCheck(entries, st.recurringTransactions, st.plan.saving, now, majorOf(priceMinor, st.scenario.currency.digits), carried);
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
  // Open bills of this month as the app lists them (Plan's circles).
  const rows = summarizeMonth(
    st.transactions,
    st.recurringTransactions.filter((t) => t.type === "expense"),
    y,
    m - 1,
    { carriedDue: false }
  ).expenses
    .filter((row: any) => isOccurrence(row) && row.recurringTransactionId)
    .filter((row: any) => !row.autoPay || row.date >= localNoon(addDays(at.day, 1)))
    .sort((a: any, b: any) => a.date - b.date);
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
    // As Plan's circle saves it (useBillPayment.togglePaid): the occurrence
    // it pays (D10), and for the rest of a partly paid bill, paidRest.
    paidFor: row.occurrenceKey || dayKeyOf(row.date),
    ...(row.occurrenceKey ? { occurrenceKey: row.occurrenceKey } : {}),
    ...(row.paymentType ? { paymentType: row.paymentType } : {}),
    ...(row.partlyPaid ? { paidRest: true } : {}),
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
