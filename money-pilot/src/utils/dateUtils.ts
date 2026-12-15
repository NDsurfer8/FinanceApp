/**
 * Whole calendar days from today to `date`: 0 today, 1 tomorrow, -1
 * yesterday. Rounded, so a clock change in between does not matter.
 */
export const daysUntil = (date: number, now: Date = new Date()) => {
  const day = new Date(date);
  return Math.round(
    (new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      86400000
  );
};
