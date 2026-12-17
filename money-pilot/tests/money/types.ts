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
  | { kind: "monthly"; day: number } // 1..31, clamped to the month's last day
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
  // tick a pay occurrence as received (amount may differ from expected)
  | { type: "tickPay"; templateId: string; occurrence: Day; amount: number; method: EntryMethod }
  // tick a bill occurrence as paid (amount may be partial or more)
  | { type: "tickBill"; templateId: string; occurrence: Day; amount: number; method: EntryMethod }
  // skip an occurrence for good ("didn't come" / "not this month")
  | { type: "skip"; templateId: string; occurrence: Day }
  // pay the credit card from the bank
  | { type: "cardPayment"; amount: number }
  // answer to the D15 question for the last card payment above what was owed
  | { type: "cardExcessIs"; answer: "olderBalance" | "credit" }
  // the card app's own figure for what is owed (D17, or a "set")
  | { type: "cardSet"; owed: number }
  // move money into, or take it out of, protected savings
  | { type: "moveToSavings"; amount: number }
  | { type: "takeFromSavings"; amount: number }
  // Update balance: the user types the bank's available balance
  | { type: "updateBalance"; typed: number }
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
  | { type: "tickConflictIs"; eventIndex: number };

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
}
