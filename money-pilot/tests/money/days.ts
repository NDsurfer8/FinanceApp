// Calendar helpers for the test side of the money framework (generator,
// adapter, harness). Plain day strings "YYYY-MM-DD" and whole-day numbers,
// computed in UTC so nothing depends on the machine's time zone.
import type { Day, Moment, Rhythm } from "./types.ts";

const DAY_MS = 86400000;

export const dayNum = (day: Day): number => {
  const [y, m, d] = day.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
};

export const dayOf = (num: number): Day => new Date(num * DAY_MS).toISOString().slice(0, 10);

export const addDays = (day: Day, n: number): Day => dayOf(dayNum(day) + n);

export const ymd = (day: Day) => {
  const [y, m, d] = day.split("-").map(Number);
  return { y, m, d };
};

export const makeDay = (y: number, m: number, d: number): Day =>
  `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Days in month m (1-12) of year y. */
export const lastDayOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** year * 12 + month (0-11), as the app numbers months. */
export const monthIndexOfDay = (day: Day) => {
  const { y, m } = ymd(day);
  return y * 12 + (m - 1);
};

export const firstOfMonth = (day: Day): Day => {
  const { y, m } = ymd(day);
  return makeDay(y, m, 1);
};

export const lastOfMonth = (day: Day): Day => {
  const { y, m } = ymd(day);
  return makeDay(y, m, lastDayOf(y, m));
};

/** The first day of the month `k` months after the month of `day`. */
export const monthStartPlus = (day: Day, k: number): Day => {
  const { y, m } = ymd(day);
  const idx = y * 12 + (m - 1) + k;
  return makeDay(Math.floor(idx / 12), (idx % 12) + 1, 1);
};

export const cmpDay = (a: Day, b: Day) => (a < b ? -1 : a > b ? 1 : 0);

export const cmpMoment = (a: Moment, b: Moment) => cmpDay(a.day, b.day) || a.minute - b.minute;

export const momentLE = (a: Moment, b: Moment) => cmpMoment(a, b) <= 0;

export const addMinutes = (m: Moment, minutes: number): Moment => {
  let total = dayNum(m.day) * 1440 + m.minute + minutes;
  const d = Math.floor(total / 1440);
  return { day: dayOf(d), minute: total - d * 1440 };
};

export const momentKey = (m: Moment) => `${m.day}@${String(m.minute).padStart(4, "0")}`;

/** A local Date for a moment, in the process time zone. */
export const localDate = (m: Moment): Date => {
  const { y, m: mo, d } = ymd(m.day);
  return new Date(y, mo - 1, d, Math.floor(m.minute / 60), m.minute % 60);
};

/** Local noon of a day, in ms. */
export const localNoon = (day: Day): number => {
  const { y, m, d } = ymd(day);
  return new Date(y, m - 1, d, 12).getTime();
};

/** The local calendar day of a timestamp. */
export const localDayOf = (ms: number): Day => {
  const date = new Date(ms);
  return makeDay(date.getFullYear(), date.getMonth() + 1, date.getDate());
};

/**
 * The days a rhythm falls on, from `from` to `until` (both included), by
 * the rules page (README §2.2): a missing day falls on the month's last;
 * a twice-monthly pair that lands on one day moves the earlier to the day
 * before; weekly items count whole days from their start.
 */
export const rhythmDays = (rhythm: Rhythm, from: Day, until: Day): Day[] => {
  const out: Day[] = [];
  if (cmpDay(from, until) > 0) return out;
  if (rhythm.kind === "weekly" || rhythm.kind === "biweekly") {
    const period = rhythm.kind === "weekly" ? 7 : 14;
    const start = dayNum(rhythm.start);
    const lo = dayNum(from);
    const hi = dayNum(until);
    const k = Math.max(0, Math.ceil((lo - start) / period));
    for (let n = start + k * period; n <= hi; n += period) out.push(dayOf(n));
    return out;
  }
  let idx = monthIndexOfDay(from);
  // One month past `until`: a [1, 1] pair puts next month's earlier day on
  // this month's last day.
  const last = monthIndexOfDay(until) + 1;
  for (; idx <= last; idx++) {
    const y = Math.floor(idx / 12);
    const m = (idx % 12) + 1;
    const len = lastDayOf(y, m);
    let days: number[];
    if (rhythm.kind === "monthly") days = [Math.min(rhythm.day, len)];
    else {
      let a = Math.min(rhythm.days[0], len);
      let b = Math.min(rhythm.days[1], len);
      if (a > b) [a, b] = [b, a];
      // Both on one day: the earlier moves to the day before (README §2.2),
      // which for [1, 1] is the previous month's last day (day 0 below).
      if (a === b) a = b - 1;
      days = [a, b];
    }
    for (const d of days) {
      const day = d >= 1 ? makeDay(y, m, d) : addDays(makeDay(y, m, 1), d - 1);
      if (cmpDay(day, from) >= 0 && cmpDay(day, until) <= 0) out.push(day);
    }
  }
  return out;
};

/** The month "YYYY-MM" of a day. */
export const monthKeyOfDay = (day: Day): string => day.slice(0, 7);

/** A template change from a month on (types.ts editTemplate), as the generator and the adapter read it. */
export interface TemplateEdit {
  fromMonth: string; // "YYYY-MM"
  amount?: number;
  day?: number;
}

/**
 * The occurrences of a template with its edits applied (types.ts
 * editTemplate: from `fromMonth` on, earlier months unchanged). A new day
 * applies to a monthly rhythm only; a new amount to every rhythm. The latest
 * edit (by fromMonth, then list order) for a month wins, field by field.
 */
export const scheduleOf = (
  t: { rhythm: Rhythm; from: Day; amount: number },
  edits: readonly TemplateEdit[],
  from: Day,
  until: Day
): { day: Day; amount: number }[] => {
  const sorted = [...edits].map((e, i) => ({ e, i })).sort((a, b) => (a.e.fromMonth < b.e.fromMonth ? -1 : a.e.fromMonth > b.e.fromMonth ? 1 : a.i - b.i));
  const fieldFor = (month: string, field: "amount" | "day"): number | undefined => {
    let v: number | undefined;
    for (const { e } of sorted) if (e.fromMonth <= month && e[field] !== undefined) v = e[field];
    return v;
  };
  const lo = cmpDay(from, t.from) > 0 ? from : t.from;
  if (cmpDay(lo, until) > 0) return [];
  let days: Day[];
  if (t.rhythm.kind === "monthly" && sorted.some(({ e }) => e.day !== undefined)) {
    days = [];
    for (let k = 0; ; k++) {
      const m0 = monthStartPlus(lo, k);
      if (cmpDay(m0, until) > 0) break;
      const a = cmpDay(m0, lo) < 0 ? lo : m0;
      const end = lastOfMonth(m0);
      const b = cmpDay(end, until) > 0 ? until : end;
      const day = fieldFor(monthKeyOfDay(m0), "day") ?? t.rhythm.day;
      days.push(...rhythmDays({ kind: "monthly", day }, a, b));
    }
  } else days = rhythmDays(t.rhythm, lo, until);
  return days.map((day) => ({ day, amount: fieldFor(monthKeyOfDay(day), "amount") ?? t.amount }));
};
