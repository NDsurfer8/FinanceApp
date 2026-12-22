import { anchoredSavingsSets } from "./savingsSetAnchor";
import { releasedAppTickOnConfirmation } from "../services/releasedAppEntries";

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

// --- The day an entry belongs to (README §2.2, MR-59) ----------------------
//
// An entry belongs to the local calendar date it was made for. New entries
// store it as `localDate` ("YYYY-MM-DD"), so a phone in another time zone
// (a trip, or a partner abroad) still counts the entry on that day and in
// that month. Entries saved before it was stored have only the moment
// (`date`) and are read on this phone's calendar, as before: no stored
// entry is rewritten.

const DAY_MS = 86400000;
const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (value: number) => String(value).padStart(2, "0");

/** A moment's calendar day on this phone, as "YYYY-MM-DD". */
export const localDayKey = (moment: number | Date) => {
  const date = new Date(moment);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const momentOf = (tx: any) => {
  const moment = Number(tx?.date);
  return Number.isFinite(moment) && moment > 0 ? moment : null;
};

/**
 * The stored day, when there is one that can be believed: a real date, and
 * within a day of the entry's moment in UTC (every time zone is within 14
 * hours of UTC, so the day it was made for always is). One further off was
 * left behind by an edit that moved the moment, and is not used.
 */
const storedDayOf = (tx: any) => {
  const key = tx?.localDate;
  if (typeof key !== "string") return null;
  const match = DAY_KEY.exec(key);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  const moment = momentOf(tx);
  if (moment !== null && Math.abs(utc - Math.floor(moment / DAY_MS) * DAY_MS) > DAY_MS) {
    return null;
  }
  return { key, year, monthIndex: month - 1, day };
};

/**
 * The calendar day an entry belongs to, "YYYY-MM-DD": its stored
 * `localDate`, or for an older entry its moment read on this phone. Its
 * month is the first seven characters. Empty when the entry has no date.
 */
export const dayOfEntry = (tx: any): string => {
  const stored = storedDayOf(tx);
  if (stored) return stored.key;
  const moment = momentOf(tx);
  return moment === null ? "" : localDayKey(moment);
};

/**
 * The entry as this phone counts it: when its moment falls on another
 * day here than the day it belongs to (the phone is in another time zone
 * than the one it was made in), `date` is moved to noon of its own day.
 * Otherwise the same entry, unchanged.
 */
export const onItsDay = <T>(tx: T): T => {
  const stored = storedDayOf(tx);
  if (!stored) return tx;
  const here = new Date(Number((tx as any).date));
  if (
    here.getFullYear() === stored.year &&
    here.getMonth() === stored.monthIndex &&
    here.getDate() === stored.day
  ) {
    return tx;
  }
  return {
    ...tx,
    date: new Date(stored.year, stored.monthIndex, stored.day, 12).getTime(),
  };
};

/**
 * Every entry on its own day (see onItsDay), and each "set savings" entry
 * as it counts now (README D18 with D22, utils/savingsSetAnchor). A late
 * tick the released app dated on its due day counts on the day it was
 * confirmed, as version 2 dates one (MR-89, services/releasedAppEntries).
 * The same list when nothing changes.
 */
export const onTheirDays = <T>(list: T[]): T[] => {
  if (!Array.isArray(list)) return list;
  let moved: T[] | null = null;
  for (let index = 0; index < list.length; index++) {
    const tx = list[index];
    const placed = releasedAppTickOnConfirmation(onItsDay(tx));
    if (placed !== tx && !moved) moved = list.slice(0, index);
    if (moved) moved.push(placed);
  }
  return anchoredSavingsSets(moved ?? list);
};

/** The entry with the day its moment falls on here stored as its own. */
export const withLocalDate = <T>(tx: T): T => {
  const moment = momentOf(tx);
  return moment === null ? tx : { ...tx, localDate: localDayKey(moment) };
};

/**
 * A new entry as it is saved: the day it was made for is kept when it
 * already says (queued earlier, or an entry put back), else it is the day
 * its moment falls on here.
 */
export const stampLocalDate = <T>(tx: T): T => (storedDayOf(tx) ? tx : withLocalDate(tx));
