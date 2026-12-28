import { isExpectedIncome, isOccurrence } from "./recurring";
import { isCorrection } from "./monthSummary";
import { isInQuestion } from "./balanceMoment";

/** Something extra on the geek's glasses on a special day (see DayMood). */
export type DayExtra = "party" | "crown" | "santa" | "pumpkin" | "shades";

const sameDay = (time: number, now: Date) => {
  const day = new Date(time);
  return day.getFullYear() === now.getFullYear() && day.getMonth() === now.getMonth() && day.getDate() === now.getDate();
};

/**
 * Payday: a regular pay dated today that has been received (the user's
 * decision of 2026-12-27: the party hat only once the pay is confirmed).
 * Pay still expected (waiting for its tick), pay in question at a balance
 * (README D19) and a refund or correction never count.
 */
export const isPaydayToday = (income: any[], now: Date) =>
  income.some(
    (tx: any) =>
      (tx?.recurringTransactionId || isOccurrence(tx)) &&
      !tx.refund &&
      !isCorrection(tx) &&
      !isInQuestion(tx) &&
      !isExpectedIncome(tx, now) &&
      sameDay(Number(tx.date), now)
  );

/**
 * One extra at a time, the most special first: payday (received), a week
 * kept within its amounts, December 1–26, Halloween week, a weekend.
 */
export const dayExtraOf = (options: { income: any[]; now: Date; isThisMonth: boolean; streak: number }): DayExtra | null => {
  const { income, now, isThisMonth, streak } = options;
  if (!isThisMonth) return null;
  if (isPaydayToday(income, now)) return "party";
  if (streak >= 7) return "crown";
  if (now.getMonth() === 11 && now.getDate() <= 26) return "santa";
  if (now.getMonth() === 9 && now.getDate() >= 24) return "pumpkin";
  if (now.getDay() === 0 || now.getDay() === 6) return "shades";
  return null;
};
