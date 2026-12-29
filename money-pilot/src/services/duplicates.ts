// Possible duplicates (README §8.5 round 3: Q-A, P-3 and P-7, one
// experience; docs/money-rules/round3-design.md §1).
//
// Automate the obvious, ask about genuine uncertainty, never interrupt
// ordinary entry:
// - Never a question: the same Apple Pay purchase delivered twice (one
//   purchase, functions/applePay.js), two Apple Pay purchases (Apple
//   reported two taps), two typed entries that look alike (two coffees).
//   Nothing is ever merged on merchant, amount and date alone.
// - A possible duplicate: a typed (or imported) entry that fits an
//   occurrence already settled (kind "tick": the person's own tick, or a
//   partner's), or a typed purchase with the amount and day of an Apple Pay
//   purchase (kind "applePay"). Saving never waits: the entry is marked
//   (`dupOf`, `dupKind`) and asked about only when it is opened.
// - While it is unanswered: spending counts in full (cautious); income is
//   held: it never raises the bank figure, what is left or what is
//   available (requirement 4).
// - Answers are stored on the entry and can be changed: "same" (a payment
//   of that occurrence, D11 with the other; or, for Apple Pay, counted with
//   the Apple Pay purchase and nothing more), "different" (an ordinary entry;
//   never asked about that record again: `notDupOf`).
import { settledMatchOf } from "./recurring";

export type DupKind = "tick" | "applePay";
export type DupAnswer = "same" | "different";

/** Marked a possible duplicate and not answered yet. */
export const isPendingDuplicate = (tx: any) => !!tx?.dupOf && tx?.dupAnswer !== "same" && tx?.dupAnswer !== "different";

/**
 * Counts nothing in any figure: income still waiting for the duplicate
 * answer (held), or a typed purchase answered "the same as the Apple Pay
 * purchase" (that purchase counts).
 */
export const isHeldDuplicate = (tx: any) =>
  (isPendingDuplicate(tx) && tx?.type === "income") ||
  (tx?.dupKind === "applePay" && tx?.dupAnswer === "same") ||
  // The same person's payment typed again and answered "Same one": the
  // same money as the one they recorded first, which stands (for pay, the
  // amount chosen decides which of the two counts: samePairKeepOf).
  (isSamePersonPair(tx) && tx?.type !== "income");

/** The same person's payment typed again and answered "Same one" (kind tick). */
const isSamePersonPair = (tx: any) => tx?.dupKind === "tick" && tx?.dupAnswer === "same" && tx?.dupSamePerson === true;

/**
 * The user's decision of 2026-12-23 ("Ask once, hold it"): pay typed again
 * and answered "Yes, the one I already ticked" is one pay; which amount is
 * right is the person's choice ("Which amount is right?", stored on the
 * entry typed again as `dupKeep`: "this" or "other"). Not chosen yet: the
 * cautious amount, the smaller (D11 for pay), the first record on a tie.
 * "this": the entry typed again counts and the first record counts
 * nothing; "other": the reverse. Bills keep the first record (unchanged).
 */
export const samePairKeepOf = (entry: any, other: any): "this" | "other" => {
  if (entry?.type !== "income") return "other";
  if (entry?.dupKeep === "this" || entry?.dupKeep === "other") return entry.dupKeep;
  return other && cents(entry.amount) < cents(other.amount) ? "this" : "other";
};

/** The same person's pay answered "Same one" with another amount: "Which amount is right?" is asked. */
export const needsAmountChoice = (entry: any, other: any) =>
  isSamePersonPair(entry) && entry?.type === "income" && !!other && cents(entry.amount) !== cents(other.amount) && entry?.dupKeep === undefined;

/** The amount chosen for the same person's pay answered "Same one" (`dupKeep`, when it was chosen). */
export const withDupKeep = (entry: any, keep: "this" | "other", now: number) => ({ ...entry, dupKeep: keep, dupKeptAt: now });

/**
 * The same person's pay typed again (once or more) and answered "Same one",
 * grouped by the record they were asked against (`dupOf`, the tick of the
 * occurrence), each group in the order typed.
 */
const samePayPairsOf = (list: any[]) => {
  const groups = new Map<string, any[]>();
  for (const tx of list) {
    if (!(isSamePersonPair(tx) && tx?.type === "income")) continue;
    const key = String(tx.dupOf);
    groups.set(key, [...(groups.get(key) ?? []), tx]);
  }
  for (const pairs of groups.values())
    pairs.sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0) || String(a.id).localeCompare(String(b.id)));
  return groups;
};

/**
 * The amount the one pay counts at after these entries typed again (in the
 * order typed): each is asked against the pay as it counts then (the
 * cautious reading of 2026-12-24 for a pay typed three times, round3-design
 * §1.5); "this" makes its amount the pay's, "other" keeps the pay's, not
 * chosen the smaller (samePairKeepOf).
 */
const payAmountAfter = (root: any, pairs: any[]) =>
  pairs.reduce((amount, tx) => (samePairKeepOf(asTyped(tx), { amount }) === "this" ? Number(asTyped(tx).amount) || 0 : amount), Number(asTyped(root)?.amount) || 0);

/**
 * An entry with the amount it was saved with: countedEntries keeps it
 * (`enteredAmount`) on what it changes, so reading a list twice reads the
 * same figures.
 */
const asTyped = (tx: any) => (tx && tx.enteredAmount !== undefined ? { ...tx, amount: tx.enteredAmount } : tx);

/**
 * The record a pay typed again is asked against, as it counts when the
 * entry is opened: its amount is the pay's after the entries typed again
 * before this one ("Which amount is right?" compares these two).
 */
export const payAsItCounts = (list: any[], entry: any, other: any) => {
  if (!other || entry?.type !== "income" || !Array.isArray(list)) return other;
  const typed = Number(entry?.createdAt) || 0;
  const before = (samePayPairsOf(list).get(String(other.id)) ?? []).filter(
    (tx) => String(tx.id) !== String(entry?.id) && (Number(tx.createdAt) || 0) <= typed
  );
  return before.length === 0 ? other : { ...other, amount: payAmountAfter(other, before) };
};

/**
 * The entries as every figure reads them: a held duplicate counts nothing
 * (its amount is read as 0; the stored entry is untouched). The same list
 * when there is none.
 *
 * The same person's pay answered "Same one" is one pay (the user's decision
 * of 2026-12-23): the record first ticked stands for it, at its own moment
 * and with its link, so the occurrence's D19 answer applies to it (README
 * D19: a pay's answer at a balance applies to that pay), whichever amount is
 * kept; it is read with the amount kept (payAmountAfter), and every entry
 * typed again counts nothing (audit of 2026-12-24, R3-PAY-5, R3-PAY-6).
 */
export const countedEntries = <T,>(list: T[]): T[] => {
  if (!Array.isArray(list)) return list;
  const groups = samePayPairsOf(list as any[]);
  if (groups.size === 0 && !list.some(isHeldDuplicate)) return list;
  const zero = new Set<string>();
  const amountOf = new Map<string, number>();
  for (const [rootId, pairs] of groups) {
    const root = (list as any[]).find((o) => String(o?.id) === rootId);
    if (!root) {
      // The record asked against is gone: as before, an entry chosen
      // ("this") counts, otherwise it counts nothing.
      for (const tx of pairs) if (samePairKeepOf(tx, undefined) !== "this") zero.add(String(tx.id));
      continue;
    }
    for (const tx of pairs) zero.add(String(tx.id));
    const amount = payAmountAfter(root, pairs);
    if (cents(amount) !== cents(asTyped(root).amount)) amountOf.set(rootId, amount);
  }
  return list.map((tx: any) => {
    const entered = tx?.enteredAmount ?? tx?.amount;
    if (isHeldDuplicate(tx) || zero.has(String(tx?.id))) return { ...tx, amount: 0, heldDuplicate: true, enteredAmount: entered };
    const id = String(tx?.id);
    if (amountOf.has(id)) return { ...tx, amount: amountOf.get(id), enteredAmount: entered };
    return tx?.enteredAmount !== undefined ? { ...tx, amount: tx.enteredAmount } : tx;
  });
};

const sameDay = (a: number, b: number) => {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
};
const words = (value: string | undefined) =>
  (value || "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
const cents = (value: any) => Math.round((Number(value) || 0) * 1000);

const isImport = (tx: any) => tx?.source === "applePay";

/**
 * Kind "applePay" (P-7): a typed purchase (not an import) with the amount
 * and day of an Apple Pay purchase, whose merchant the description names
 * (or with no description of its own). The oldest such purchase not
 * already paired with another typed entry, and not one the person said it
 * is not.
 */
export const applePayMatchOf = (entries: any[], entry: any) => {
  if (!entry || entry.type !== "expense" || isImport(entry) || entry.refund || entry.isAdjustment) return undefined;
  const amount = cents(entry.amount);
  if (!(amount > 0)) return undefined;
  const paired = new Set(entries.filter((tx) => tx?.dupKind === "applePay" && tx?.dupAnswer !== "different").map((tx) => String(tx.dupOf)));
  const own = words(entry.description);
  const named = (merchant: string) => {
    const theirs = words(merchant);
    if (own.length === 0 || theirs.length === 0) return own.length === 0;
    return own.every((w) => theirs.includes(w)) || theirs.every((w) => own.includes(w));
  };
  return entries
    .filter(
      (tx) =>
        tx &&
        String(tx.id) !== String(entry.id) &&
        isImport(tx) &&
        tx.type === "expense" &&
        !tx.refund &&
        cents(tx.amount) === amount &&
        sameDay(Number(tx.date), Number(entry.date)) &&
        !paired.has(String(tx.id)) &&
        String(entry.notDupOf ?? "") !== String(tx.id) &&
        named(String(tx.description ?? ""))
    )
    .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0))[0];
};

/**
 * The marker a newly saved entry gets (fields to save with it), or {} when
 * it is no possible duplicate. `templates` are the repeating items.
 */
export const duplicateFieldsOf = (templates: any[], entries: any[], entry: any): { dupOf?: string; dupKind?: DupKind } => {
  if (!entry || entry.isAdjustment || entry.refund || entry.recurringTransactionId) return {};
  const settled = settledMatchOf(templates, entries, {
    description: entry.description,
    amount: Number(entry.amount) || 0,
    date: Number(entry.date) || 0,
    type: entry.type === "income" ? "income" : "expense",
    id: entry.id,
    notDupOf: entry.notDupOf,
    madeAt: Number(entry.createdAt) || undefined,
  });
  if (settled?.tick?.id !== undefined) return { dupOf: String(settled.tick.id), dupKind: "tick" };
  const bought = applePayMatchOf(entries, entry);
  if (bought?.id !== undefined) return { dupOf: String(bought.id), dupKind: "applePay" };
  return {};
};

/**
 * The entry with the person's answer (round3-design §1.5). "same", kind
 * "tick": a payment of the occurrence the other record pays (its link
 * fields), one payment with it under D11. "same", kind "applePay": counted
 * with the Apple Pay purchase. "different": an ordinary entry, never asked
 * about that record again. Answering again changes it (Change).
 */
export const withDuplicateAnswer = (entry: any, answer: DupAnswer, other: any, now: number) => {
  const changed = entry?.dupAnswer && entry.dupAnswer !== answer ? { dupChangedAt: now } : {};
  if (answer === "different") {
    const { recurringTransactionId, paidFor, occurrenceKey, dupSamePerson, dupKeep, dupKeptAt, ...rest } = entry;
    const keep = entry.dupKind === "tick" && entry.dupAnswer === "same" ? rest : { ...entry, dupSamePerson: undefined };
    return { ...keep, dupAnswer: "different", dupAnsweredAt: Number(entry.dupAnsweredAt) || now, notDupOf: String(entry.dupOf), ...changed };
  }
  // The same person: the same money as their first record (it stands, this
  // one counts nothing). The other person: one payment under D11 (linked).
  const samePerson = entry.dupKind === "tick" && !!other && (other.userId ?? null) === (entry.userId ?? null);
  if (samePerson) {
    const { notDupOf, ...rest } = entry;
    return { ...rest, dupAnswer: "same", dupSamePerson: true, dupAnsweredAt: Number(entry.dupAnsweredAt) || now, ...changed };
  }
  const link =
    entry.dupKind === "tick" && other?.recurringTransactionId
      ? {
          recurringTransactionId: other.recurringTransactionId,
          paidFor: other.paidFor ?? other.occurrenceKey,
          ...(other.occurrenceKey ? { occurrenceKey: other.occurrenceKey } : {}),
        }
      : {};
  const { notDupOf, ...rest } = entry;
  return { ...rest, ...link, dupAnswer: "same", dupAnsweredAt: Number(entry.dupAnsweredAt) || now, ...changed };
};

/**
 * The question for a possible duplicate, in words (round3-design §1.4):
 * "Salary · $2,227.64 was already marked received on Feb 28 by your
 * partner. Is this the same one?" or "This looks like the Apple Pay purchase
 * at Blue Bottle · $5.40 on Dec 3. Same purchase?".
 */
export const duplicateQuestionOf = (
  t: (...args: any[]) => any,
  language: string,
  entry: any,
  other: any,
  me: string | undefined,
  money: (amount: number) => string
) => {
  const on = new Date(Number(other?.date) || Number(entry?.date) || 0).toLocaleDateString(language, { month: "short", day: "numeric" });
  if (entry?.dupKind === "applePay")
    return t("dup.question_apple_pay", { merchant: other?.description || "", amount: money(Number(other?.amount) || 0), date: on });
  return t("dup.question_tick", {
    name: other?.description || entry?.description || "",
    amount: money(Number(other?.amount) || 0),
    state: t(entry?.type === "income" ? "dup.state_received" : "dup.state_paid"),
    date: on,
    by: other?.userId && me && other.userId !== me ? t("dup.by_partner") : "",
  });
};
