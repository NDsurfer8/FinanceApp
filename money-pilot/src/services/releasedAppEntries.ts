// Entries the released app (App Store 1.1.1, version 1) saved, read as that
// app counted them where the user's legacy decisions say so (README §10.2,
// round 3 Part D3c, 2026-12-22):
//   - MR-89: a late tick it dated on its occurrence's due day in an earlier
//     month counts when it was confirmed (P-2 (3)), as every late tick does;
//     P-2 (2) still moves it back to its due day when a balance given between
//     its due day and the tick holds it (balanceMoment.lateTicksOnDueDays).
//   - MR-90: one-off income it saved ahead of its day, dated on a day before
//     the update's day, counts as received on its date (recurring.enteredAhead).
import { rolloverFrom } from "./savingsPlan";

/**
 * Whether `tx` was saved by the released app: made before the budget's
 * update (rolloverFrom, the moment version 2 first opened it). Until the
 * server has stamped that moment (Infinity) every entry counts as the
 * released app's, except one this version saved (`rv`). With no legacy at
 * all (null) none does.
 */
let updateMoment: number | null = null;

/** Runs `work` with `moment` as the update moment where none is set (migrations.M3 run on its own). */
export const withUpdateMoment = <T,>(moment: number, work: () => T): T => {
  const before = updateMoment;
  updateMoment = moment;
  try {
    return work();
  } finally {
    updateMoment = before;
  }
};

export const madeByReleasedApp = (tx: any): boolean => {
  const from = updateMoment ?? rolloverFrom();
  if (from === null) return false;
  const made = Number(tx?.createdAt);
  if (!(made > 0) || !(made < from)) return false;
  return !(from === Infinity && tx?.rv !== undefined && tx?.rv !== null);
};

const startOfDay = (time: number) => {
  const day = new Date(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
};

/**
 * MR-89: the released app's tick of another month's occurrence, which it
 * dated on the due day (useBillPayment at 86b2dd4: `date: sameMonth ? today
 * : bill.date`, with `scheduledFor: bill.date`), read as version 2 dates a
 * tick: the day it was confirmed (its creation). The same entry otherwise.
 */
export const releasedAppTickOnConfirmation = <T>(tx: T): T => {
  const t: any = tx;
  if (t?.paidByCheck !== true || !t?.recurringTransactionId || typeof t?.actualDay === "string") return tx;
  const date = Number(t?.date);
  const due = Number(t?.scheduledFor);
  const made = Number(t?.createdAt);
  if (!(date > 0) || date !== due || !(made > 0)) return tx;
  const dueDay = new Date(date);
  const madeDay = new Date(made);
  // Only a late tick: confirmed in a later month than its due day.
  const madeMonth = madeDay.getFullYear() * 12 + madeDay.getMonth();
  if (madeMonth <= dueDay.getFullYear() * 12 + dueDay.getMonth()) return tx;
  if (!madeByReleasedApp(t)) return tx;
  const key = `${madeDay.getFullYear()}-${String(madeDay.getMonth() + 1).padStart(2, "0")}-${String(madeDay.getDate()).padStart(2, "0")}`;
  return { ...t, date: new Date(madeDay.getFullYear(), madeDay.getMonth(), madeDay.getDate(), 12).getTime(), localDate: key };
};

/**
 * MR-90: one-off income the released app saved ahead of its day and dated
 * on a day before the update's day: that app counted it on its date with no tick
 * (recurring.isExpectedIncome at 86b2dd4), so it was in every figure and
 * balance it showed. It is received on its date, never "expected".
 */
export const releasedAppIncomeOnItsDate = (tx: any): boolean => {
  if (!madeByReleasedApp(tx)) return false;
  const from = (updateMoment ?? rolloverFrom()) as number;
  // Dated on a day before the update's day: the released app counted it and
  // showed it. From the update's day on, version 2 handles the day (and its
  // balances' D19 questions), so the entry follows version 2's rule.
  return from === Infinity || startOfDay(Number(tx?.date) || 0) < startOfDay(from);
};
