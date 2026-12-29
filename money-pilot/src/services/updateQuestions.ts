// The update-day question (README §8.5 round 3, Part D3; the user's decision
// of 2026-12-21, "Ask once"). The released app (version 1) did not ask
// whether money in that was marked after a balance was already inside it,
// and it counted it on top. The legacy-balance decision reads such money in
// as already inside (D7's cautious reading: never counted twice), which is
// an assumption, not a verified fact. So once, after the update, the person
// is asked about the few items where it matters: money in marked (made, or
// confirmed "Received") after the newest balance the released app saved, for a day on or before it, not
// answered yet. At most 3, newest first. Yes or no answer: inside (the bank
// does not rise); No: it came after that balance (counted on top). Each
// answer is saved on the entry (`inBalance`, `inBalanceBy: "update"`) and
// can be changed later on Update balance ("Change").
import { bankChangeOf, cameAfterBalance, moneyDayOf } from "./balanceMoment";
import { isCorrection } from "./monthSummary";
import { isExpectedIncome, isOccurrence } from "./recurring";
import { RULES_VERSION, rulesVersionOf } from "./migrations";
import type { BudgetPlan } from "./savingsPlan";

/** At most this many items are asked about. */
export const UPDATE_QUESTIONS_MAX = 3;

const madeAt = (tx: any) => Number(tx?.createdAt) || Number(tx?.date) || 0;
/** When it was marked: made, or for income entered ahead, confirmed ("Received"). */
const markedAt = (tx: any) => Math.max(madeAt(tx), Number(tx?.confirmedAt) || 0);
const startOfDay = (value: number) => {
  const date = new Date(value);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

export interface UpdateQuestion {
  /** The entry asked about. */
  entry: any;
  /** The released app's balance it may already be inside. */
  balance: any;
}

/**
 * The items the update-day question asks about (see above), newest first,
 * or none: before the update (rules version below 3, or no `rolloverFrom`),
 * or when nothing is open.
 */
export const updateQuestionsOf = (transactions: any[], plan: Pick<BudgetPlan, "rulesVersion" | "rolloverFrom"> | null | undefined): UpdateQuestion[] => {
  const from = typeof plan?.rolloverFrom === "number" && plan.rolloverFrom > 0 ? plan.rolloverFrom : null;
  if (from === null || rulesVersionOf(plan as any) < RULES_VERSION) return [];
  const released = (transactions ?? []).filter((tx) => isCorrection(tx) && madeAt(tx) < from);
  if (released.length === 0) return [];
  const balance = released.reduce((newest, tx) =>
    madeAt(tx) > madeAt(newest) || (madeAt(tx) === madeAt(newest) && String(tx.id) > String(newest.id)) ? tx : newest
  );
  const day = startOfDay(madeAt(balance));
  return (transactions ?? [])
    .filter(
      (tx) =>
        !isCorrection(tx) &&
        !isOccurrence(tx) &&
        typeof tx?.inBalance !== "boolean" &&
        bankChangeOf(tx) > 0 &&
        !isExpectedIncome(tx, new Date(from)) &&
        markedAt(tx) < from &&
        (cameAfterBalance(tx, balance) || Number(tx?.confirmedAt) > madeAt(balance)) &&
        moneyDayOf(tx) <= day
    )
    .sort((a, b) => markedAt(b) - markedAt(a) || String(b.id).localeCompare(String(a.id)))
    .slice(0, UPDATE_QUESTIONS_MAX)
    .map((entry) => ({ entry, balance }));
};

/** The entry with the update-day answer saved on it (changeable later). */
export const withUpdateAnswer = (entry: any, answer: boolean, at: number = Date.now()) => ({
  ...entry,
  inBalance: answer,
  inBalanceBy: "update",
  updatedAt: at,
});

/** The entries answered by the update-day question, for Update balance's "Change" list. */
export const updateAnswersOf = (transactions: any[]) =>
  (transactions ?? []).filter((tx) => tx?.inBalanceBy === "update" && typeof tx?.inBalance === "boolean");
