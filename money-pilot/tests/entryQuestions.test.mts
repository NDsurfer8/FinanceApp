// The questions a new entry may need before it is saved (stage W): D10 "Is
// this Rent for December?", D15 "older balance, or a credit on your card?"
// and D7 "Was this already in the balance you gave on <date>?". The screens
// (Add, Quick add with receipts and Apple Pay links, Plan's ticks, an Apple
// Pay purchase opened later, the card screen) all go through these
// functions; the asking is handed in here, so each test answers as a person
// would and checks what is saved and what the month then shows.
// Amounts are whole cents, shown in dollars in the comments.
process.env.TZ = "America/New_York";

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  billLinkFor,
  linkFields,
  withBalanceAnswer,
  withCardExcessAnswer,
} from "../src/services/entryQuestions.ts";
import { billLinkOf, isOccurrence, occurrenceDateOf, setIncomeConfirmedFrom } from "../src/services/recurring.ts";
import { monthFigures, summarizeMonth } from "../src/services/monthSummary.ts";
import { planCorrection } from "../src/services/correction.ts";
import { cardEntry, cardOwed } from "../src/services/creditCard.ts";

afterEach(() => setIncomeConfirmedFrom(null));

const DEC = 11;
const noon = (day: number, month = DEC, year = 2026) => new Date(year, month, day, 12).getTime();
const at = (day: number, hour: number, month = DEC, year = 2026) => new Date(year, month, day, hour);
let n = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `w${n++}`,
  type,
  amount,
  date,
  createdAt: date,
  description: type === "income" ? "Income" : "Spending",
  category: "Other",
  userId: "u",
  isManual: true,
  ...extra,
});
const repeating = (id: string, type: string, name: string, amount: number, extra: any = {}) => ({
  id,
  type,
  name,
  amount,
  category: type === "income" ? "Salary" : "Bills",
  frequency: "monthly",
  startDate: noon(1, 9),
  createdAt: noon(1, 9),
  isActive: true,
  userId: "u",
  ...extra,
});
/** An entry as the add screens now save it: linkFields of the match. */
const saved = (item: any, match: any) => ({ ...item, ...linkFields(match) });
/** What is still owed of one item in a month (cents). */
const owedOf = (txs: any[], rec: any[], id: string, year: number, month: number) =>
  Math.round(
    summarizeMonth(txs, rec, year, month)
      .expenses.filter((tx: any) => isOccurrence(tx) && tx.recurringTransactionId === id)
      .reduce((sum: number, tx: any) => sum + tx.amount, 0) * 100
  );
/** An "ask" that records what was asked and answers from a list. */
const asker = <T,>(answers: T[]) => {
  const asked: any[] = [];
  const ask = async (about: any) => {
    asked.push(about);
    return answers.shift() as T;
  };
  return { asked, ask };
};

// ---------------------------------------------------------------- D10

test("D10: exactly one occurrence fits on name, amount and date: linked with no question", async () => {
  const rent = repeating("rent", "expense", "Rent", 1200);
  const { asked, ask } = asker<boolean>([]);
  const match = await billLinkFor([rent], [], { description: "Rent", amount: 1200, date: noon(1), type: "expense" }, ask);
  assert.equal(asked.length, 0);
  assert.equal(match?.template.id, "rent");
  // Saved with the occurrence it pays, by its day (D10).
  assert.deepEqual(linkFields(match), { recurringTransactionId: "rent", paidFor: "2026-12-01" });
  const txs = [saved(entry("expense", 1200, noon(1), { description: "Rent" }), match)];
  assert.equal(owedOf(txs, [rent], "rent", 2026, DEC), 0);
  assert.equal(Math.round(summarizeMonth(txs, [rent], 2026, DEC).totalExpenses * 100), 120000);
});

test("D10: the name with another amount is asked about; yes leaves the rest due, unless the amount varies", async () => {
  const rent = repeating("rent", "expense", "Rent", 1200);
  const part = entry("expense", 600, noon(3), { description: "Rent" });
  const input = { description: "Rent", amount: 600, date: part.date, type: "expense" as const };
  // Never linked on its own.
  assert.equal(billLinkOf([rent], [], input).link, undefined);
  const { asked, ask } = asker([true]);
  const match = await billLinkFor([rent], [], input, ask);
  assert.equal(asked.length, 1);
  // "Is this Rent for December?"
  assert.equal(asked[0].template.name, "Rent");
  assert.equal(new Date(occurrenceDateOf(asked[0])).getMonth(), DEC);
  const txs = [saved(part, match)];
  // 1,200 − 600: 600 still to pay; the month's expenses 600 paid + 600 due.
  assert.equal(owedOf(txs, [rent], "rent", 2026, DEC), 60000);
  assert.equal(Math.round(summarizeMonth(txs, [rent], 2026, DEC).totalExpenses * 100), 120000);
  // A bill marked "amount varies": the payment settles it in full.
  const power = { ...rent, id: "power", name: "Power", amountVaries: true };
  const lower = entry("expense", 600, noon(3), { description: "Power" });
  const yes = await billLinkFor([power], [], { ...input, description: "Power" }, async () => true);
  assert.equal(yes?.template.id, "power");
  assert.equal(owedOf([saved(lower, yes)], [power], "power", 2026, DEC), 0);
});

test("D10: no, or a question dismissed, leaves an ordinary entry; with no name only the exact amount is offered", async () => {
  const rent = repeating("rent", "expense", "Rent", 1200);
  const input = { description: "Rent", amount: 600, date: noon(3), type: "expense" as const };
  assert.equal(await billLinkFor([rent], [], input, async () => false), null);
  assert.equal(await billLinkFor([rent], [], input, async () => null), null);
  // No name: 1,200 is asked about (never linked on amount alone); 50 is not.
  const unnamed = asker([true]);
  const match = await billLinkFor([rent], [], { amount: 1200, date: noon(3), type: "expense" }, unnamed.ask);
  assert.equal(unnamed.asked.length, 1);
  assert.equal(match?.template.id, "rent");
  const none = asker<boolean>([]);
  assert.equal(await billLinkFor([rent], [], { amount: 50, date: noon(3), type: "expense" }, none.ask), null);
  assert.equal(none.asked.length, 0);
});

test("D10: last month's rent paid late is asked about first, and settles last month's, keeping its own date", async () => {
  // November's and December's rent both unpaid (the budget in use since
  // October); 1,200 named Rent typed Dec 3.
  // Both fit: asked, the oldest first. "No" to November, "yes" to December.
  const rent = repeating("rent", "expense", "Rent", 1200);
  const income = entry("income", 3000, noon(30, 9)); // in use since Oct 30
  const { asked, ask } = asker([false, true]);
  const paid = entry("expense", 1200, noon(3), { description: "Rent" });
  const match = await billLinkFor([rent], [income], { description: "Rent", amount: 1200, date: paid.date, type: "expense" }, ask);
  assert.deepEqual(
    asked.map((candidate: any) => candidate.paidFor),
    ["2026-11-01", "2026-12-01"]
  );
  assert.equal(match?.paidFor, "2026-12-01");
  // Now the other way round: yes to November. The entry stays dated Dec 3,
  // and November's rent is the one settled; December's is still owed.
  const late = await billLinkFor([rent], [income], { description: "Rent", amount: 1200, date: paid.date, type: "expense" }, async () => true);
  const txs = [income, saved(paid, late)];
  assert.equal(txs[1].date, noon(3));
  assert.equal(owedOf(txs, [rent], "rent", 2026, 10), 0);
  assert.equal(owedOf(txs, [rent], "rent", 2026, DEC), 120000);
});

test("D10: January's rent paid on Dec 28 names January and keeps Dec 28", async () => {
  const rent = repeating("rent", "expense", "Rent", 1200);
  const dec = entry("expense", 1200, noon(1), { description: "Rent", recurringTransactionId: "rent", paidFor: "2026-12-01" });
  const early = entry("expense", 1200, noon(28), { description: "Rent" });
  const match = await billLinkFor([rent], [dec], { description: "Rent", amount: 1200, date: early.date, type: "expense" }, async () => true);
  assert.equal(match?.paidFor, "2027-01-01");
  const txs = [dec, saved(early, match)];
  assert.equal(txs[1].date, noon(28));
  assert.equal(owedOf(txs, [rent], "rent", 2027, 0), 0);
});

// ---------------------------------------------------------------- D7

/** Pay 3,000 ticked Dec 1, groceries 200 Dec 5, balance 2,750 typed Dec 9 10:00. */
const withBalance = () => {
  const pay = repeating("pay", "income", "Pay", 3000);
  const base = [
    entry("income", 3000, noon(1), { recurringTransactionId: "pay", scheduledFor: noon(1), paidByCheck: true, description: "Pay" }),
    entry("expense", 200, noon(5)),
  ];
  const typed = planCorrection({ transactions: base, recurringTransactions: [pay], goal: 0, now: at(9, 10), balance: 2750, uid: "u" });
  return { pay, txs: [...base, { ...typed.entry, id: "balance" }] };
};
const bankOf = (txs: any[], rec: any[], now: Date) =>
  planCorrection({ transactions: txs, recurringTransactions: rec, goal: 0, now }).appBalance;

test("D7: an entry made after a balance but dated before it is asked about once, and the answer is saved", async () => {
  setIncomeConfirmedFrom(noon(1, 10));
  const { pay, txs } = withBalance();
  const lunch = { ...entry("expense", 50, noon(6)), createdAt: at(10, 10).getTime() };
  const { asked, ask } = asker([true]);
  const answered = await withBalanceAnswer(lunch, txs, ask);
  // Asked about the balance given Dec 9 (its moment).
  assert.equal(asked.length, 1);
  assert.equal(asked[0], at(9, 10).getTime());
  assert.equal(answered.inBalance, true);
  // Yes: the balance absorbs it (2,750 as typed). No: it counts (2,700).
  assert.equal(bankOf([...txs, answered], [pay], at(10, 11)), 2750);
  const no = await withBalanceAnswer(lunch, txs, async () => false);
  assert.equal(no.inBalance, false);
  assert.equal(bankOf([...txs, no], [pay], at(10, 11)), 2700);
  // Dismissed: nothing saved, the cautious reading (spending not in it).
  const dismissed = await withBalanceAnswer(lunch, txs, async () => null);
  assert.equal("inBalance" in dismissed, false);
  assert.equal(bankOf([...txs, dismissed], [pay], at(10, 11)), 2700);
  // Answered once: not asked again.
  const again = asker([false]);
  assert.equal(await withBalanceAnswer(answered, [...txs, answered], again.ask), answered);
  assert.equal(again.asked.length, 0);
});

test("D7: nothing is asked for an entry dated after the balance, or made before it, or for a card purchase", async () => {
  const { txs } = withBalance();
  const { asked, ask } = asker([true]);
  const after = { ...entry("expense", 50, noon(10)), createdAt: at(10, 10).getTime() };
  const before = { ...entry("expense", 50, noon(6)), createdAt: at(6, 13).getTime() };
  const onCard = { ...entry("expense", 50, noon(6), { paymentType: "credit" }), createdAt: at(10, 10).getTime() };
  for (const tx of [after, before, onCard]) assert.equal(await withBalanceAnswer(tx, txs, ask), tx);
  assert.equal(asked.length, 0);
});

test("D7: an Apple Pay purchase that arrives after a balance, dated before it, is asked about when it is opened", async () => {
  setIncomeConfirmedFrom(noon(1, 10));
  const { pay, txs } = withBalance();
  // As functions/applePay.js saves it: dated noon of the purchase's day,
  // made when it reached the server.
  const imported = {
    ...entry("expense", 50, noon(8), { source: "applePay", unconfirmed: true, paymentType: "debit" }),
    createdAt: at(9, 18).getTime(),
  };
  // Not opened yet: the cautious reading.
  assert.equal(bankOf([...txs, imported], [pay], at(10, 11)), 2700);
  const opened = await withBalanceAnswer(imported, [...txs, imported], async () => true);
  assert.equal(opened.inBalance, true);
  assert.equal(bankOf([...txs, opened], [pay], at(10, 11)), 2750);
});

test("D7: a bill due before the balance, ticked after it, is asked about; pay is cautiously already in it", async () => {
  setIncomeConfirmedFrom(noon(1, 10));
  const { pay, txs } = withBalance();
  const phone = repeating("phone", "expense", "Phone", 80);
  // Ticked Dec 10 for its Dec 1 occurrence, as Plan saves it.
  const ticked = {
    ...entry("expense", 80, noon(10), {
      recurringTransactionId: "phone",
      scheduledFor: noon(1),
      paidFor: "2026-12-01",
      paidByCheck: true,
      description: "Phone",
    }),
    createdAt: at(10, 9).getTime(),
  };
  const { asked, ask } = asker([true]);
  const answered = await withBalanceAnswer(ticked, txs, ask);
  assert.equal(asked.length, 1);
  // In the balance: the typed 2,750 holds; the phone bill is settled.
  assert.equal(bankOf([...txs, answered], [pay, phone], at(10, 11)), 2750);
  assert.equal(owedOf([...txs, answered], [pay, phone], "phone", 2026, DEC), 0);
  // Unanswered: a bill is not yet in it (2,670).
  assert.equal(bankOf([...txs, ticked], [pay, phone], at(10, 11)), 2670);
});

// ---------------------------------------------------------------- D15

test("D15: a card payment above what was owed is asked about once; a credit stays on the card", async () => {
  const now = at(10, 12);
  const bought = entry("expense", 100, noon(5), { paymentType: "credit" });
  const paid = cardEntry("paid", 300, now, "u");
  const list = [bought, paid];
  const { asked, ask } = asker<"older" | "credit" | null>(["credit"]);
  const answered = await withCardExcessAnswer(paid, list, [], now, ask);
  assert.deepEqual(asked, [200]);
  assert.equal(answered.cardExcess, "credit");
  assert.equal(cardOwed([bought, answered], [], now).owed, -200);
  // "Older balance": nothing left owed, and no credit.
  const older = await withCardExcessAnswer(paid, list, [], now, async () => "older");
  assert.equal(older.cardExcess, "older");
  assert.equal(cardOwed([bought, older], [], now).owed, 0);
  // Dismissed: nothing saved (the cautious reading, an older balance).
  const dismissed = await withCardExcessAnswer(paid, list, [], now, async () => null);
  assert.equal("cardExcess" in dismissed, false);
  // Answered, or not above what was owed: not asked.
  const none = asker<"older" | "credit" | null>([]);
  await withCardExcessAnswer(answered, [bought, answered], [], now, none.ask);
  const exact = cardEntry("paid", 100, now, "u");
  await withCardExcessAnswer(exact, [bought, exact], [], now, none.ask);
  assert.equal(none.asked.length, 0);
});

test("D10: a typed payment the person says is the rent is linked; Left to spend counts the rent once", async () => {
  setIncomeConfirmedFrom(noon(1, 10));
  const pay = repeating("pay", "income", "Pay", 3000);
  const rent = repeating("rent", "expense", "Rent", 1200);
  const income = entry("income", 3000, noon(1), { recurringTransactionId: "pay", scheduledFor: noon(1), paidByCheck: true });
  const typed = entry("expense", 1200, noon(2), { description: "rent payment" });
  const match = await billLinkFor([pay, rent], [income], { ...typed, type: "expense" }, async () => true);
  const left = (txs: any[]) => monthFigures(txs, [pay, rent], 0, at(3, 12), 0).left;
  // Linked: 3,000 − 1,200 = 1,800 (not 600, with rent counted twice).
  assert.equal(left([income, saved(typed, match)]), 1800);
});

// ---------------------------------------------------------------- Plan ticks (D8, D10)

test("a tick of last month's bill still owed is dated today and names its occurrence: settled once", () => {
  // In use since October. November's phone bill (80, Nov 1) was never
  // ticked: in December it is still owed (D8). Ticked on Plan on Dec 16, as
  // useBillPayment now saves it: dated today, scheduledFor its day, paidFor.
  const phone = repeating("phone", "expense", "Phone", 80);
  const income = entry("income", 3000, noon(30, 9));
  const lunch = entry("expense", 20, noon(10, 10)); // November was kept
  const now = at(16, 12);
  const owedRows = (txs: any[]) =>
    summarizeMonth(txs, [phone], 2026, DEC, { now }).expenses.filter((tx: any) => tx.carriedDue);
  assert.equal(owedRows([income, lunch]).length, 1, "November's bill is still owed in December");
  const ticked = entry("expense", 80, noon(16), {
    recurringTransactionId: "phone",
    scheduledFor: noon(1, 10),
    paidFor: "2026-11-01",
    paidByCheck: true,
    description: "Phone",
  });
  const txs = [income, lunch, ticked];
  assert.equal(owedRows(txs).length, 0);
  assert.equal(owedOf(txs, [phone], "phone", 2026, 10), 0);
  // December: its own bill still due (80) and November's paid today (80),
  // counted once each: 160.
  assert.equal(Math.round(summarizeMonth(txs, [phone], 2026, DEC, { now }).totalExpenses * 100), 16000);
});
