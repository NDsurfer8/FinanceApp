// The shared contract of the money validation framework (see
// docs/money-rules/README.md and validation-report.md).
//
// A Scenario is a budget plus a list of real-world events in time order.
// Three independent pieces read it:
//   - model.ts   the reference ledger, written from the rules page only, in
//                integer minor units. It never imports app code.
//   - toApp.ts   turns the same events into the app's stored entries, the
//                way each entry method saves them, and asks the app's own
//                functions for every number.
//   - gen.ts     makes Scenarios from a seed.
// The tests compare the two and check the rules' invariants.
//
// All amounts are INTEGER MINOR UNITS (cents, whole yen, fils). Days are
// local calendar days written "YYYY-MM-DD"; moments are { day, minute }
// (minutes after local midnight), so no test depends on the machine's
// time zone.

export type Day = string; // "YYYY-MM-DD"
export interface Moment {
  day: Day;
  minute: number; // 0..1439
}

export type Rhythm =
  // 1..31, clamped to the month's last day. Contract R2 (README D23 point 5,
  // "quarterly, yearly ... their own step"): `interval` 3 or 12 makes it a
  // quarterly or yearly item, due only in the months m with
  // (m - anchorMonth) mod interval = 0 (anchorMonth 1..12, required then).
  // Absent = 1 = every month, so every older scenario reads the same.
  | { kind: "monthly"; day: number; interval?: 1 | 3 | 12; anchorMonth?: number }
  | { kind: "twiceMonthly"; days: [number, number] }
  | { kind: "weekly"; start: Day }
  | { kind: "biweekly"; start: Day };

export interface PayTemplate {
  id: string;
  name: string;
  amount: number; // expected amount per occurrence
  rhythm: Rhythm;
  directDeposit: boolean; // counts on its day without a tick
  from: Day; // first occurrence on or after this day
}

export interface BillTemplate {
  id: string;
  name: string;
  amount: number;
  rhythm: Rhythm;
  autoPay: boolean; // paid on its day without a tick
  amountVaries: boolean; // a lower payment settles it in full (D10)
  from: Day;
}

/**
 * One D19 answer given with a balance (README §8.4 D19, §11): is this item,
 * due on the balance's own day, already inside the typed figure? A repeating
 * occurrence is named by template and day (occurrenceId
 * `tick-<templateId>-<occurrence>`); an entry made ahead for that day by its
 * event index (occurrenceId `entry-<id>`). An item due that day that is
 * missing from the list is unanswered (D19 point 4 defaults).
 */
export type SameDayAnswer =
  | { templateId: string; occurrence: Day; inBalance: boolean }
  | { eventIndex: number; inBalance: boolean };

/** How an entry reached the app. Equivalent methods must give equal numbers. */
export type EntryMethod = "manual" | "quickAdd" | "receipt" | "applePay" | "partner";

export type EventBody =
  // spending paid from the bank (cash or debit)
  | { type: "spend"; amount: number; name: string; category: string; method: EntryMethod; cardId?: undefined }
  // spending on the credit card
  | { type: "cardSpend"; amount: number; name: string; category: string; method: EntryMethod }
  // one-off income (gift, gig, bonus); `ahead` = entered before it arrives
  | { type: "income"; amount: number; name: string; method: EntryMethod }
  // a refund; `to` is where the money comes back (D16)
  | { type: "refund"; amount: number; to: "bank" | "card"; name: string; method: EntryMethod }
  // tick a pay occurrence as received (amount may differ from expected).
  // actualDay (README §8.5 P-2, 2026-12-21): the day the person gave as when
  // the money really moved ("Received on"); without it the app knows only
  // when the tick was confirmed (or, typed, its typed date = at).
  | { type: "tickPay"; templateId: string; occurrence: Day; amount: number; method: EntryMethod; actualDay?: Day }
  // tick a bill occurrence as paid (amount may be partial or more); actualDay: "Paid on", as above
  | { type: "tickBill"; templateId: string; occurrence: Day; amount: number; method: EntryMethod; actualDay?: Day }
  // skip an occurrence for good ("didn't come" / "not this month").
  // reversal (README §8.5 P-13, 2026-12-21): the item was answered "Yes,
  // already in this balance" and the person chose "Skip it" at "Skip it
  // anyway?": the answer becomes No (an explicit reversal). Without it a
  // skip never erases a standing Yes (an older phone's skip).
  | { type: "skip"; templateId: string; occurrence: Day; reversal?: true }
  // pay the credit card from the bank
  | { type: "cardPayment"; amount: number }
  // answer to the D15 question for the last card payment above what was owed
  // README §8.5 round 3 (P-6): "split" = "Part of it": `part` (minor units,
  // 0 < part < the extra) was older debt, the rest is a card credit.
  | { type: "cardExcessIs"; answer: "olderBalance" | "credit" | "split"; part?: number }
  // the card app's own figure for what is owed (D17, or a "set")
  | { type: "cardSet"; owed: number }
  // move money into, or take it out of, protected savings
  | { type: "moveToSavings"; amount: number }
  | { type: "takeFromSavings"; amount: number }
  // Update balance: the user types the bank's available balance.
  // sameDay: the D19 answers given on this screen (README §11; absent or
  // missing items = unanswered). v1Phone: saved after the migration by a
  // partner's phone still on version 1 (README §10.2 M3, P-8): no D19
  // answers, anchored at its typed figure; the D6 tick of an autopay due that
  // day is still made by that phone (the released app asked D6).
  | { type: "updateBalance"; typed: number; sameDay?: SameDayAnswer[]; v1Phone?: true }
  // the D7 question for an entry created after a balance but dated before it
  | { type: "wasInBalance"; eventIndex: number; answer: boolean }
  // D18: set protected savings to an amount (confirmed)
  | { type: "setSavings"; amount: number }
  // the monthly saving goal changes from this month on
  | { type: "setGoal"; amount: number }
  // delete an earlier event's entry (add-then-delete must leave no trace)
  | { type: "delete"; eventIndex: number }
  // confirm that a one-off income entered ahead has arrived (README §2.3)
  | { type: "confirmIncome"; eventIndex: number; amount: number }
  // a payment toward a bill occurrence that is already partly paid (they add up)
  | { type: "payRest"; templateId: string; occurrence: Day; amount: number; method: EntryMethod }
  // the same Apple Pay transaction delivered again (must count once)
  | { type: "reimport"; eventIndex: number }
  // a template edited from a month on (new amount and/or day), earlier months unchanged
  | { type: "editTemplate"; templateId: string; fromMonth: string; amount?: number; day?: number }
  // the D11 question when two partners tick one occurrence with different amounts
  | { type: "tickConflictIs"; eventIndex: number }
  // Contract R2 (README D22): an earlier entry edited in place. From this
  // event's moment on, the entry made by event `eventIndex` has amount
  // `amount`; its date, method, creation time (so whether it is inside a
  // balance) and everything else stay. at = enteredAt = when edited.
  // Targets: spend, cardSpend, income (received), refund, tickBill.
  | { type: "edit"; eventIndex: number; amount: number }
  // P-5 (round 3, README §8.5): Plan's optional "Next income expected" for
  // a budget with no repeating pay: a day only (never an amount, never
  // received), or null to clear it. The newest one entered counts.
  | { type: "expectedIncome"; on: Day | null }
  // Round 3 (README §8.5, Q-A / P-3 / P-7): the answer to "Is this the same
  // one?" on an entry marked a possible duplicate (event `eventIndex`, a
  // typed tick or purchase). "same": a payment of that occurrence (D11 with
  // the other), or a purchase counted with the Apple Pay purchase; "different":
  // a separate entry. The newest answer wins (Change).
  | { type: "answerDuplicate"; eventIndex: number; answer: "same" | "different" }
  // Round 3 (README §8.5 P-13, "Already in this balance: Yes · Change" on
  // Update balance): the answer a balance (event `eventIndex`, an
  // updateBalance) holds for an occurrence is changed to `answer`, an
  // explicit reversal (balanceMoment.withChangedSameDayAnswer). From then on
  // the balance reads as if it had been answered so.
  | { type: "changeSameDay"; eventIndex: number; templateId: string; occurrence: Day; answer: boolean };

export interface Event {
  /** When the money really moved (the entry's own date). */
  at: Moment;
  /** When the entry was made in the app (>= at for most, may be later: forgotten, delayed import, partner sync). */
  enteredAt: Moment;
  body: EventBody;
}

export interface Scenario {
  seed: number;
  index: number;
  currency: { code: string; digits: 0 | 2 | 3 };
  /** The day the budget was set up (first day of use). */
  start: Moment;
  /** Bank balance typed at setup (an Update balance at `start`). */
  openingBalance: number;
  goal: number;
  pay: PayTemplate[];
  bills: BillTemplate[];
  events: Event[];
  /** Days on which the numbers are read and compared (sorted). */
  checkDays: Moment[];
  /** The real bank, outside the app (for D7/D14 tests): what the bank shows at each event. */
  note?: string;
  /** Legacy budget (README §10): months before this "YYYY-MM" follow the legacy rule. Absent = new budget. */
  rolloverFrom?: string;
  /**
   * Contract R2 (README D20, §11): when version 2 first opened this legacy
   * budget (M1). Always inside the month `rolloverFrom` names, and set
   * exactly when rolloverFrom is. Events entered before it were made by the
   * released app: balances are difference-only (no sameDay), and there are
   * no D7 (wasInBalance), D19 or D21 (cardExcessIs) answers. Absent with a
   * rolloverFrom (older saved scenarios) = the first minute of that month.
   */
  migratedAt?: Moment;
  /**
   * Contract R2 (README D20 point 8, §10.6): later moments (sorted, after
   * migratedAt when there is one) at which a version-2 app opens the budget
   * again and runs the migration steps once more. Each run must write
   * nothing and change no number. On a budget made by version 2 the steps
   * must write nothing at all.
   */
  migrationRuns?: Moment[];
  /**
   * Contract R2 (README D19, "Setup ... asks about items due on the setup day
   * itself"): Setup's D19 answers for repeating items due on start.day that
   * no setup tick settles. Template form only. Absent or missing = unanswered.
   * Never present on a legacy budget (its setup was the released app's).
   */
  openingSameDay?: Extract<SameDayAnswer, { templateId: string }>[];
}

/** Every number the rules define, at one moment. Amounts in minor units. */
export interface Numbers {
  B: number;
  Rcv: number;
  Exp: number;
  Due: number;
  C: number;
  SaveM: number;
  SaveNow: number;
  SaveHeld: number;
  /**
   * Round 4 decision 3 (the user's, 2026-12-24): the saving of income
   * received that the caps could not fund (unfunded). Held in A all the
   * same; never in the Savings total, never taken out; it lapses at month
   * end. SaveBehind = max(0, shares held − SaveNow) (README §3).
   */
  SaveBehind: number;
  S: number;
  R: number;
  L: number;
  P: Day;
  H: Day;
  DueBeforeP: number;
  Ahead: number;
  A: number;
  Short: number;
  /** cash(t) for t = today .. H-1 */
  cash: { day: Day; amount: number }[];
  most: number;
  /** First day cash goes below 0, "overdrawn" if B < 0, null if never. */
  runOut: Day | "overdrawn" | null;
  /** Unconfirmed money from automatic-only months (README §3, D14). */
  U: number;
  /** Update-month legacy bridge (README §10). */
  LB: number;
  /** P-5: the projected gap after the planning period (no repeating pay); 0 otherwise. */
  G: number;
}
