// How repeating bills and income work:
//
// A repeating item is stored once, as a template. Every month from its start
// to its end (if it has one) shows one occurrence, worked out here from the
// template; nothing is written per month. Removing one month adds it to
// `skippedMonths`; ending the series sets `endDate`, so earlier months keep
// their history. A month can carry its own amount in `monthOverrides`.
//
// An item can instead repeat every 7 or 14 days (`everyDays`), counted from
// its start date: a paycheck every other Friday. Such a month has two to
// five occurrences, each known by its day ("2026-12-18", its
// `occurrenceKey`). One of them can be removed (its day goes in
// `skippedMonths`), settled (a saved entry carrying its `occurrenceKey`) or
// be the last one (`endDay`), without touching the others.
//
// Or it can come twice a month on two set days (`semiDays`, such as
// [15, 31]: the 15th and the last day). It is stored as a monthly item
// with those days, and works like one that repeats by days: each of the
// two is known by its day and can be settled, removed or be the last on
// its own. A day past the end of a short month falls on its last day.

import { moneyDigits, roundMoney } from "../utils/money";
import { dayOfEntry, localDayKey } from "../utils/dateUtils";
import { releasedAppIncomeOnItsDate } from "./releasedAppEntries";

const MAX_FROZEN_MONTHS = 120;

/** An amount in whole minor units of the active currency (cents, fils, yen). */
const unitsOf = (value: number) =>
  Math.round(roundMoney(Number(value) || 0) * 10 ** moneyDigits());

// Expected and received income
//
// Repeating income is expected until it is marked as received (ticked, or
// entered), the same way a bill is unpaid until it is ticked. Expected pay
// is part of the month's plan, never of the money in hand.
//
// Budgets kept before this was so counted repeating income as received
// once its day came. That history is left as it was: only income dated on
// or after the moment the budget changed over (kept with the budget, set
// once by the server) waits to be confirmed. With no such moment known,
// nothing changes.
let confirmFrom: number | null = null;

/** Sets the moment from which repeating income waits to be confirmed. */
export const setIncomeConfirmedFrom = (timestamp: number | null | undefined) => {
  confirmFrom =
    typeof timestamp === "number" && Number.isFinite(timestamp) && timestamp > 0
      ? timestamp
      : null;
};

export const incomeConfirmedFrom = () => confirmFrom;

// From when an item's pay waits to be confirmed: the changeover, or, for an
// item added after it, the start of the month it was added in. Someone
// setting up their budget on the 20th who adds a paycheck dated the 5th
// ticks it like any other; there is no earlier count of it to protect.
// Months before the one it was added in stay as history.
//
// An item added in the same month as the changeover is new too, even when
// its stamp is a few minutes before the changeover moment (the phone's
// clock behind the server's, or first set up offline): it was never
// counted the old way long enough to protect (MR-50).
const awaitsFrom = (template: any): number | null => {
  if (confirmFrom === null) return null;
  const added = Number(template?.createdAt);
  const changeover = new Date(confirmFrom);
  const changeoverMonth = new Date(
    changeover.getFullYear(),
    changeover.getMonth(),
    1
  ).getTime();
  if (!(added >= changeoverMonth)) return confirmFrom;
  const month = new Date(added);
  return Math.min(
    confirmFrom,
    new Date(month.getFullYear(), month.getMonth(), 1).getTime()
  );
};

const startOfTomorrow = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();

const startOfDayOf = (time: number) => {
  const day = new Date(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
};

/**
 * One-off income entered ahead of its day (a promised gig, a bonus typed
 * before it came): it stays expected until it is ticked, also after its
 * day (README 2.3, D1). Typing income on or after its day confirms it.
 * Saved with `awaitsConfirming` by the add screens; older entries are
 * known by being made before their day, from the changeover on (before
 * it, income entered ahead counted on its day, and that history stays).
 * Refunds and money taken out of savings count on their day as before.
 */
export const enteredAhead = (entry: any) => {
  if (entry?.type !== "income" || isOccurrence(entry)) return false;
  if (entry.isAdjustment || entry.refund === true || entry.fromSavings === true) {
    return false;
  }
  if (entry.awaitsConfirming === true) return true;
  // MR-90 (round 3 D3c): the released app counted one-off income saved ahead
  // on its date with no tick; dated before the update's day, it stays so.
  if (releasedAppIncomeOnItsDate(entry)) return false;
  const made = Number(entry.createdAt);
  return (
    confirmFrom !== null &&
    made >= confirmFrom &&
    made < startOfDayOf(Number(entry.date))
  );
};

/**
 * Income that has not been received as far as the budget knows: its day
 * is still to come, or it waits to be confirmed and has not been. That
 * includes income entered by hand for a later day (a bonus entered ahead):
 * it waits for a tick, on its day and after (see enteredAhead).
 */
export const isExpectedIncome = (entry: any, now: Date) =>
  entry?.type === "income" &&
  !entry.isAdjustment &&
  (entry.date >= startOfTomorrow(now) ||
    (isOccurrence(entry)
      ? !!entry.awaitsConfirming
      : enteredAhead(entry) && entry.paidByCheck !== true));

/**
 * An entry whose day has come: today or earlier, whatever the hour. A
 * paycheck ticked in the morning is dated noon today and has arrived.
 */
export const dayHasCome = (entry: any, now: Date) =>
  Number(entry?.date) < startOfTomorrow(now);

/** Expected income whose day has come or gone without it being confirmed. */
export const isLateIncome = (entry: any, now: Date) =>
  isExpectedIncome(entry, now) && entry.date < startOfTomorrow(now);

/**
 * Overdue income (the user's decision of 2026-12-24, round 4 decision 2):
 * income of the month being lived, due before today, not received and not
 * in question (D19, P-4 unanswered: neither received nor still to come).
 * Pay answered "No, not in this balance" at a balance is overdue too once
 * its day has passed unticked (the user's answer of 2026-12-24).
 * It is in neither L nor A nor SaveM, and is shown on its own ("Pay not
 * received yet"). Pay due today is not overdue. Months already ended follow
 * D12 (pay that never came), so they are never "overdue" here.
 */
export const isOverdueIncome = (entry: any, now: Date) => {
  if (!isExpectedIncome(entry, now) || entry?.inQuestion === true) return false;
  const date = Number(entry.date);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  return date < today && date >= monthStart;
};

const monthNumber = (date: Date) => date.getFullYear() * 12 + date.getMonth();

export const monthKeyOf = (year: number, monthIndex: number) =>
  `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

const keyOfNumber = (value: number) =>
  monthKeyOf(Math.floor(value / 12), value % 12);

const list = (value: any): string[] =>
  Array.isArray(value) ? value : Object.values(value || {});

const startOf = (template: any) =>
  new Date(template.startDate || template.createdAt || 0);

// The day of the month an item that comes once a month falls on in a
// given month. A change of day ("rent is now due on the 5th") applies from
// the month it was made for on (`dueDays`, by month); months before keep
// the day they had, so history does not move. `dueDay` is the older form,
// one day for the whole series. Otherwise it is the day it started on. A
// month shorter than that takes its last day.
const monthDayOf = (template: any, year: number, monthIndex: number): number => {
  const valid = (value: any) => {
    const day = Math.floor(Number(value));
    return day >= 1 && day <= 31 ? day : 0;
  };
  const key = monthKeyOf(year, monthIndex);
  const changes = Object.keys(template?.dueDays || {})
    .filter((from) => from <= key && valid(template.dueDays[from]))
    .sort();
  if (changes.length > 0) {
    return valid(template.dueDays[changes[changes.length - 1]]);
  }
  return valid(template?.dueDay) || startOf(template).getDate();
};

/**
 * Moves an item that comes once a month to another day of the month, from
 * the given month on. Earlier months keep their day. An item that repeats
 * by days is left alone: its days follow from its start. Payments already
 * saved keep the day they were made.
 */
export const withDueDay = (
  template: any,
  day: number,
  year: number,
  monthIndex: number
): any =>
  isByDays(template) || !(day >= 1 && day <= 31)
    ? template
    : {
        ...template,
        dueDays: {
          ...(template.dueDays || {}),
          [monthKeyOf(year, monthIndex)]: Math.floor(day),
        },
      };

const DAY_MS = 86400000;

/** 7 or 14 for an item that repeats every week or two, otherwise 0. */
export const periodDays = (template: any): number =>
  template?.everyDays === 7 || template?.everyDays === 14
    ? template.everyDays
    : 0;

/** The two days of the month of an item that comes twice a month, or null. */
export const semiDaysOf = (template: any): [number, number] | null => {
  const days = Array.isArray(template?.semiDays) ? template.semiDays : null;
  if (!days || days.length !== 2) return null;
  const [a, b] = days.map((value: any) => Math.floor(Number(value)));
  if (!(a >= 1 && a <= 31 && b >= 1 && b <= 31) || a === b) return null;
  return a < b ? [a, b] : [b, a];
};

/**
 * True for an item whose occurrences are known by their day (every week or
 * two, or twice a month), false for one known by its month.
 */
export const isByDays = (template: any): boolean =>
  periodDays(template) > 0 || semiDaysOf(template) !== null;

/**
 * For an item that comes twice a month: the first of its days on or after
 * the given day, in that month, as its occurrence key ("2026-12-15"); null
 * when none is left that month. An entry made into such a series settles
 * that day, not a day the series does not have.
 */
export const semiKeyFrom = (template: any, timestamp: number): string | null => {
  const semi = semiDaysOf(template);
  if (!semi) return null;
  const date = new Date(timestamp);
  const day = semiDaysIn(semi, date.getFullYear(), date.getMonth()).find(
    (value) => value >= date.getDate()
  );
  return day ? keyOfDay(dayNumber(new Date(date.getFullYear(), date.getMonth(), day))) : null;
};

/**
 * The days of a month an item that comes twice a month falls on: always
 * two. A day past the month's end falls on its last day; when both do,
 * the earlier one moves to the day before (README 2.2, MR-47).
 */
const semiDaysIn = (semi: [number, number], year: number, monthIndex: number) => {
  const last = new Date(year, monthIndex + 1, 0).getDate();
  const first = Math.min(semi[0], last);
  const second = Math.min(semi[1], last);
  return [first === second ? second - 1 : first, second];
};

// Calendar days are counted as whole numbers, so that adding 14 days is
// exact whatever the time zone or daylight saving does.
const dayNumber = (date: Date) =>
  Math.round(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS
  );

const keyOfDay = (value: number) =>
  new Date(value * DAY_MS).toISOString().slice(0, 10);

const dayOfKey = (key: string) => {
  const [year, month, day] = key.split("-").map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
};

const dateOfKey = (key: string) => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
};

/** The calendar day of a timestamp, as "YYYY-MM-DD". */
export const dayKeyOf = (timestamp: number) =>
  keyOfDay(dayNumber(new Date(timestamp)));

/**
 * The days in a month on which an item that repeats by days falls, after
 * removed ones and the end of the series are taken out.
 */
const daysInMonth = (template: any, year: number, monthIndex: number) => {
  const period = periodDays(template);
  const semi = semiDaysOf(template);
  if ((!period && !semi) || !template?.id || !template.isActive) return [];
  if (
    template.endDate &&
    year * 12 + monthIndex > monthNumber(new Date(template.endDate))
  ) {
    return [];
  }
  const skipped = list(template.skippedMonths);
  if (skipped.includes(monthKeyOf(year, monthIndex))) return [];

  const start = dayNumber(startOf(template));
  const first = dayNumber(new Date(year, monthIndex, 1));
  const last = Math.min(
    dayNumber(new Date(year, monthIndex + 1, 0)),
    template.endDay ? dayOfKey(template.endDay) : Infinity
  );
  const days: string[] = [];
  if (semi) {
    // Its two days this month, from the day it began until its last.
    for (const date of semiDaysIn(semi, year, monthIndex)) {
      const day = dayNumber(new Date(year, monthIndex, date));
      const key = keyOfDay(day);
      if (day >= start && day <= last && !skipped.includes(key)) days.push(key);
    }
    return days;
  }
  for (
    let day = start + Math.max(0, Math.ceil((first - start) / period)) * period;
    day <= last;
    day += period
  ) {
    const key = keyOfDay(day);
    if (!skipped.includes(key)) days.push(key);
  }
  return days;
};

/**
 * The occurrence a saved entry names as the one it pays: its day
 * ("2026-12-01"). `occurrenceKey` is the older field, used by items that
 * repeat by days; `paidFor` is written on every payment linked since D10
 * (template id + occurrence day), for items of either kind. Undefined for
 * an entry that names none (it pays the occurrence of its own month).
 */
export const paidForOf = (entry: any): string | undefined => {
  const named = entry?.occurrenceKey || entry?.paidFor;
  return typeof named === "string" && /^\d{4}-\d{2}-\d{2}$/.test(named)
    ? named
    : undefined;
};

/**
 * What identifies one occurrence of a series: its day for an item that
 * repeats by days, its month otherwise. A payment made in another month
 * (December's rent paid on Jan 3, January's paid on Dec 28) names the
 * occurrence it pays, and is that occurrence's, not its own month's.
 */
export const slotKeyOf = (template: any, entry: any) => {
  const named = paidForOf(entry);
  // Its own day and month: the local day it was made for (MR-59).
  if (isByDays(template)) {
    return named || dayOfEntry(entry);
  }
  if (named) return named.slice(0, 7);
  return dayOfEntry(entry).slice(0, 7);
};

/** The month ("YYYY-MM") of the occurrence an entry pays. */
const paidMonthOf = (entry: any) => {
  const named = paidForOf(entry);
  if (named) return named.slice(0, 7);
  return dayOfEntry(entry).slice(0, 7);
};

/**
 * Shared budgets (D11): one payment per occurrence tick. When partners
 * both tick the same occurrence (each phone saving its own tick), it is
 * one payment and counts once; if their amounts differ, the cautious one
 * counts (for a bill the larger, for pay the smaller) until one is
 * removed. Ticks by the same person are separate payments and add up.
 * Everything else is kept as it is, in the same order.
 */
/**
 * The ticks and linked payments of each occurrence (D10, D11), by
 * "<template>|<occurrence>": a payment of the rest of a partly paid bill is
 * its own payment, never one of these.
 */
const tickGroupsOf = (entries: any[], templates: any[]) => {
  const byId = new Map(templates.map((template) => [template?.id, template]));
  const slotOf = (entry: any) => {
    const template = byId.get(entry.recurringTransactionId);
    if (template) return slotKeyOf(template, entry);
    const named = paidForOf(entry);
    if (named) return named;
    const due = Number(entry.scheduledFor);
    return due > 0 ? dayKeyOf(due) : paidMonthOf(entry);
  };
  const groups = new Map<string, any[]>();
  for (const entry of entries) {
    // A tick (the circle), or a payment linked to its occurrence (D10) that
    // is not a payment of the rest of a partly paid bill: two people's are
    // the same payment (D11); the rest of a bill adds up.
    if (!entry?.recurringTransactionId) continue;
    // A payment of the rest (Plan's circle on a partly paid bill saves it
    // with paidRest, paidByCheck too) is its own payment whoever makes it:
    // it adds up (README §3 rulings), never a partner's duplicate.
    if (entry.paidRest === true) continue;
    if (!entry.paidByCheck && !paidForOf(entry)) continue;
    const key = `${entry.recurringTransactionId}|${slotOf(entry)}`;
    groups.set(key, [...(groups.get(key) || []), entry]);
  }
  return groups;
};

const personOf = (tick: any) => String(tick.userId || "");

/**
 * README D11: the person whose amount was chosen when asked "Which amount
 * is right?" (`tickChosenAt` on their entry), while no tick of the
 * occurrence came after the answer; undefined when not answered.
 */
const chosenPersonOf = (ticks: any[]) => {
  const chosen = ticks
    .filter((tick) => Number(tick.tickChosenAt) > 0)
    .sort((a, b) => Number(b.tickChosenAt) - Number(a.tickChosenAt))[0];
  if (!chosen) return undefined;
  const at = Number(chosen.tickChosenAt);
  return ticks.every((tick) => (Number(tick.createdAt) || 0) <= at) ? personOf(chosen) : undefined;
};

/** Each person's total for one occurrence, in minor units (their own ticks add up). */
const totalsByPerson = (ticks: any[]) => {
  const totals = new Map<string, number>();
  for (const tick of ticks) totals.set(personOf(tick), (totals.get(personOf(tick)) ?? 0) + unitsOf(tick.amount));
  return totals;
};

export const oneTickPerOccurrence = (entries: any[], templates: any[] = []) => {
  const groups = tickGroupsOf(entries, templates);
  const dropped = new Set<any>();
  for (const ticks of groups.values()) {
    const people = [...new Set(ticks.map(personOf))];
    if (people.length < 2) continue;
    const totals = totalsByPerson(ticks);
    const totalOf = (person: string) => totals.get(person) ?? 0;
    const pay = ticks[0].type === "income";
    const firstAt = (person: string) =>
      Math.min(...ticks.filter((tick) => personOf(tick) === person).map((tick) => Number(tick.createdAt) || 0));
    // Answered (D11): the amount chosen. Until then the cautious one: for a
    // bill the larger, for pay the smaller.
    const kept =
      chosenPersonOf(ticks) ??
      [...people].sort(
        (a, b) =>
          (pay ? totalOf(a) - totalOf(b) : totalOf(b) - totalOf(a)) ||
          firstAt(a) - firstAt(b) ||
          (a < b ? -1 : 1)
      )[0];
    ticks.filter((tick) => personOf(tick) !== kept).forEach((tick) => dropped.add(tick));
  }
  return dropped.size === 0 ? entries : entries.filter((entry) => !dropped.has(entry));
};

/**
 * README D11: occurrences ticked (or paid) by two people with different
 * amounts and not answered yet: "Which amount is right?". One per
 * occurrence, oldest first: the item's name and each person's amount with
 * the entry that carries the answer when chosen (their newest).
 */
export const tickConflictsOf = (entries: any[], templates: any[] = []) => {
  const out: { key: string; name: string; type: string; choices: { amount: number; entry: any }[] }[] = [];
  for (const [key, ticks] of tickGroupsOf(entries, templates)) {
    const people = [...new Set(ticks.map(personOf))];
    if (people.length < 2 || chosenPersonOf(ticks) !== undefined) continue;
    const totals = totalsByPerson(ticks);
    if (new Set(totals.values()).size < 2) continue;
    const unit = 10 ** moneyDigits();
    const choices = people.map((person) => {
      const own = ticks.filter((tick) => personOf(tick) === person);
      const entry = own.reduce((a, b) => ((Number(b.createdAt) || 0) > (Number(a.createdAt) || 0) ? b : a));
      return { amount: (totals.get(person) ?? 0) / unit, entry };
    });
    out.push({ key, name: String(ticks[0].description || ""), type: String(ticks[0].type || "expense"), choices });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
};

/**
 * The fixed key a tick of one occurrence is saved under
 * ("tick-<template>-<day>"), so two phones ticking the same occurrence
 * write the same record instead of two (D11).
 */
export const tickIdOf = (templateId: string, occurrenceDay: string) =>
  `tick-${templateId}-${occurrenceDay}`;

/** Whether the series has anything left after the given occurrence. */
export const continuesPast = (template: any, entry: any) => {
  const period = periodDays(template);
  const semi = semiDaysOf(template);
  const date = new Date(entry.date);
  if (!period && !semi) {
    return continuesAfter(template, date.getFullYear(), date.getMonth());
  }
  const current = dayOfKey(slotKeyOf(template, entry));
  // The next day it comes: a week or two on, or its other day this month
  // (or the first of next month's two).
  const next = period
    ? current + period
    : (() => {
        const on = dateOfKey(keyOfDay(current));
        const later = semiDaysIn(semi!, on.getFullYear(), on.getMonth()).find(
          (day) => day > on.getDate()
        );
        return later
          ? dayNumber(new Date(on.getFullYear(), on.getMonth(), later))
          : dayNumber(
              new Date(
                on.getFullYear(),
                on.getMonth() + 1,
                semiDaysIn(semi!, on.getFullYear(), on.getMonth() + 1)[0]
              )
            );
      })();
  if (template.endDay && next > dayOfKey(template.endDay)) return false;
  return (
    !template.endDate ||
    monthNumber(dateOfKey(keyOfDay(next))) <=
      monthNumber(new Date(template.endDate))
  );
};

/** Whether the series is still running after the given month. */
export const continuesAfter = (
  template: any,
  year: number,
  monthIndex: number
) =>
  !template.endDate ||
  monthNumber(new Date(template.endDate)) > year * 12 + monthIndex;

export const occursInMonth = (
  template: any,
  year: number,
  monthIndex: number
): boolean => {
  if (!template?.id || !template.isActive) return false;
  if (isByDays(template)) {
    return daysInMonth(template, year, monthIndex).length > 0;
  }
  const target = year * 12 + monthIndex;
  const since = target - monthNumber(startOf(template));
  if (since < 0) return false;
  if (template.endDate && target > monthNumber(new Date(template.endDate))) {
    return false;
  }
  if (list(template.skippedMonths).includes(monthKeyOf(year, monthIndex))) {
    return false;
  }
  if (template.frequency === "quarterly") return since % 3 === 0;
  if (template.frequency === "yearly") return since % 12 === 0;
  return true;
};

// ---------------------------------------------------------------------
// Autopay (a bill) and direct deposit (income): when it was on
//
// "On" is not a single yes or no. Switching it off because one payment
// failed must not undo the months it had already been counted for, and
// switching it on must not count pay that was missed long ago. So a
// repeating item remembers the periods it was on:
//
//   autoPay         on now
//   autoPayFrom     since when (absent: since the item began)
//   autoPayPeriods  earlier periods it was on, [{ from, to }]
//
// An occurrence is automatic when its date falls in one of them.

const startOfDay = (time: number) => {
  const day = new Date(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
};

const pastPeriods = (template: any): { from: number; to: number }[] =>
  (Array.isArray(template?.autoPayPeriods) ? template.autoPayPeriods : []).filter(
    (period: any) =>
      Number.isFinite(period?.from) &&
      Number.isFinite(period?.to) &&
      period.to > period.from
  );

/** Whether an occurrence on this date happens by itself. */
export const autoPayOn = (template: any, date: number): boolean => {
  if (!template) return false;
  if (template.autoPay && date >= (Number(template.autoPayFrom) || 0)) {
    return true;
  }
  return pastPeriods(template).some(
    (period) => date >= period.from && date < period.to
  );
};

/**
 * The item with autopay switched on or off from the day of `at` onward.
 * What happened before that day is left exactly as it was. Switching off
 * from a day in the past (a payment that turned out not to have gone
 * through) makes that day and everything after it manual.
 */
export const withAutoPay = (template: any, on: boolean, at: number): any => {
  const day = startOfDay(at);
  if (on) {
    if (template.autoPay) return template;
    return { ...template, autoPay: true, autoPayFrom: day };
  }
  const periods = pastPeriods(template);
  if (template.autoPay) {
    periods.push({
      from: Number(template.autoPayFrom) || 0,
      to: Number.MAX_SAFE_INTEGER,
    });
  }
  const kept = periods
    .filter((period) => period.from < day)
    .map((period) => ({ from: period.from, to: Math.min(period.to, day) }));
  return {
    ...template,
    autoPay: false,
    // null, not left out: the save merges, so only null removes them.
    autoPayFrom: null,
    autoPayPeriods: kept.length > 0 ? kept : null,
  };
};

/**
 * The repeating items that belong to a month and have not been entered by
 * hand for it, shaped like ordinary entries.
 *
 * `entries` may be the month's own entries or every entry: a payment
 * counts for the occurrence it names (`paidFor` / `occurrenceKey`), or,
 * naming none, for its own month. So December's rent paid on Jan 3 settles
 * December's, and January's paid on Dec 28 settles January's.
 *
 * Pay settles at the amount received. A bill paid short by payments made
 * since D10 (they carry `paidFor`) leaves the rest due, as a row of the
 * amount still to pay, unless the bill's amount varies (`amountVaries`).
 * Older payments settle their occurrence in full, as they always did.
 */
export const occurrencesForMonth = (
  templates: any[],
  monthEntries: any[],
  year: number,
  monthIndex: number
): any[] => {
  const key = monthKeyOf(year, monthIndex);
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const row = (template: any, slot: string, date: Date) => {
    const values = valuesIn(template, slot);
    return {
      id: `projected-${template.id}-${slot}`,
      amount: values.amount,
      type: template.type,
      category: values.category,
      description: values.name,
      date: date.getTime(),
      userId: template.userId,
      recurringTransactionId: template.id,
      isProjected: true,
      // When the item was set up: with nothing entered yet, it shows when
      // the budget began to be kept (see monthSummary.countStart).
      ...(Number(template.createdAt) > 0 ? { setUpAt: Number(template.createdAt) } : {}),
      ...(template.paymentType ? { paymentType: template.paymentType } : {}),
      ...(autoPayOn(template, date.getTime()) ? { autoPay: true } : {}),
      // Pay on direct deposit (the same switch as a bill's autopay) arrives
      // by itself, so it counts on its day without being ticked.
      ...(template.type === "income" &&
      !autoPayOn(template, date.getTime()) &&
      awaitsFrom(template) !== null &&
      date.getTime() >= (awaitsFrom(template) as number)
        ? { awaitsConfirming: true }
        : {}),
    };
  };
  // What is still to pay of an occurrence after the payments made for it:
  // the whole row, a row for the rest, or nothing.
  const rest = (template: any, open: any, payments: any[]) => {
    if (payments.length === 0) return [open];
    if (template.type !== "expense" || template.amountVaries) return [];
    if (payments.some((payment) => typeof payment.paidFor !== "string")) return [];
    // The payment of an item a balance's day answered "Yes, already in
    // this balance" replaces that answer: its amount is the bill's, paid
    // (README D19 point 5; balanceMoment.withoutReplacedSameDayTicks).
    if (payments.some((payment) => payment.replacesSameDayTick === true)) return [];
    const paid = oneTickPerOccurrence(payments, [template]).reduce(
      (sum, payment) => sum + unitsOf(payment.amount),
      0
    );
    const left = unitsOf(open.amount) - paid;
    if (left < 1) return [];
    return [{ ...open, amount: left / 10 ** moneyDigits(), partlyPaid: true }];
  };

  return templates.flatMap((template) => {
    const linked = monthEntries.filter(
      (entry) => entry?.recurringTransactionId === template.id
    );

    if (!isByDays(template)) {
      if (!occursInMonth(template, year, monthIndex)) return [];
      const day = Math.min(monthDayOf(template, year, monthIndex), lastDay);
      const open = row(template, key, new Date(year, monthIndex, day, 12));
      return rest(
        template,
        open,
        linked.filter((entry) => paidMonthOf(entry) === key)
      );
    }

    // Repeats by days. A saved entry settles the day it names. One that
    // names no day (logged by hand, in this month) settles the earliest
    // day still open, so it is never counted on top of the occurrence it
    // paid. One that names a day the series no longer has (it was ended or
    // skipped after being paid) is a payment for that day only: it settles
    // no other.
    const days = daysInMonth(template, year, monthIndex);
    const named = linked.filter((entry) => paidForOf(entry)?.slice(0, 7) === key);
    const open = days.flatMap((day) =>
      rest(
        template,
        { ...row(template, day, dateOfKey(day)), occurrenceKey: day },
        named.filter((entry) => paidForOf(entry) === day)
      )
    );
    const loose = linked.filter(
      (entry) => !paidForOf(entry) && paidMonthOf(entry) === key
    ).length;
    return open.slice(loose);
  });
};

/**
 * A bill whose amount varies, paid below its planned amount, is settled in
 * full (D10); what it came in under is new money from the day it was paid
 * (README §5.1, D16; MR-64). Marks the last payment made for each such
 * occurrence with `settledLower`: the planned amount less what was paid
 * for it, in the currency's units. Nothing is saved; other entries are
 * returned as they are.
 */
export const withSettledLower = (entries: any[], templates: any[]) => {
  const byId = new Map(templates.map((template) => [template?.id, template]));
  const groups = new Map<string, { template: any; slot: string; payments: any[] }>();
  for (const entry of entries) {
    if (entry?.type !== "expense" || !entry.recurringTransactionId || isOccurrence(entry) || entry.isAdjustment) continue;
    const template = byId.get(entry.recurringTransactionId);
    if (!template || template.type !== "expense" || template.amountVaries !== true) continue;
    const slot = slotKeyOf(template, entry);
    const key = `${template.id}|${slot}`;
    const group = groups.get(key) ?? { template, slot, payments: [] };
    group.payments.push(entry);
    groups.set(key, group);
  }
  if (groups.size === 0) return entries;
  const madeAt = (entry: any) => Number(entry.createdAt) || Number(entry.date) || 0;
  const marked = new Map<any, number>();
  for (const { template, slot, payments } of groups.values()) {
    // Only an occurrence the series has: a monthly item in its month.
    if (!isByDays(template) && !occursInMonth(template, Number(slot.slice(0, 4)), Number(slot.slice(5, 7)) - 1)) continue;
    const under = unitsOf(valuesIn(template, slot).amount) - payments.reduce((sum, entry) => sum + unitsOf(entry.amount), 0);
    if (under < 1) continue;
    const last = payments.reduce((latest, entry) => (madeAt(entry) >= madeAt(latest) ? entry : latest));
    marked.set(last, under / 10 ** moneyDigits());
  }
  return marked.size === 0 ? entries : entries.map((entry) => (marked.has(entry) ? { ...entry, settledLower: marked.get(entry) } : entry));
};

/**
 * A bill whose amount does not vary counts at its scheduled amount in a
 * paycheck's pay-period cap (README §3, Q4: "otherwise at its scheduled
 * amount"), whatever was paid for it. Where its payments leave no row for
 * the rest (paid in full or above, or settled in full by an older payment:
 * see occurrencesForMonth), marks the last payment with `plannedGap`: the
 * scheduled amount less what was paid, in the currency's units. Only the
 * saving share's cap reads it; nothing is saved.
 */
export const withPlannedGap = (
  entries: any[],
  templates: any[],
  /**
   * Each payment as occurrencesForMonth is given it (monthSummary's
   * namingItsDue: a tick saved in another month names its due day), so the
   * payments are grouped by the occurrence they pay there: a version-1 late
   * tick moved to another month is grouped with its own occurrence (it11
   * review, defect 3). Only the grouping reads it; the entry is marked.
   */
  view: (entry: any) => any = (entry) => entry
) => {
  const byId = new Map(templates.map((template) => [template?.id, template]));
  const groups = new Map<string, { template: any; slot: string; payments: any[]; seen: any[] }>();
  for (const entry of entries) {
    if (entry?.type !== "expense" || !entry.recurringTransactionId || isOccurrence(entry) || entry.isAdjustment) continue;
    const template = byId.get(entry.recurringTransactionId);
    if (!template || template.type !== "expense" || template.amountVaries === true) continue;
    const seen = view(entry);
    const slot = slotKeyOf(template, seen);
    const key = `${template.id}|${slot}`;
    const group = groups.get(key) ?? { template, slot, payments: [], seen: [] };
    group.payments.push(entry);
    group.seen.push(seen);
    groups.set(key, group);
  }
  if (groups.size === 0) return entries;
  const madeAt = (entry: any) => Number(entry.createdAt) || Number(entry.date) || 0;
  const marked = new Map<any, number>();
  for (const { template, slot, payments, seen } of groups.values()) {
    if (!isByDays(template) && !occursInMonth(template, Number(slot.slice(0, 4)), Number(slot.slice(5, 7)) - 1)) continue;
    const gap = unitsOf(valuesIn(template, slot).amount) - payments.reduce((sum, entry) => sum + unitsOf(entry.amount), 0);
    if (gap === 0) continue;
    // A row for the rest is left (occurrencesForMonth `rest`): it already
    // brings the occurrence to its scheduled amount.
    const restLeft =
      gap >= 1 && seen.every((payment) => typeof payment.paidFor === "string") && !seen.some((payment) => payment.replacesSameDayTick === true);
    if (restLeft) continue;
    const last = payments.reduce((latest, entry) => (madeAt(entry) >= madeAt(latest) ? entry : latest));
    marked.set(last, gap / 10 ** moneyDigits());
  }
  return marked.size === 0 ? entries : entries.map((entry) => (marked.has(entry) ? { ...entry, plannedGap: marked.get(entry) } : entry));
};

/** True for rows worked out from a template, as opposed to saved entries. */
export const isOccurrence = (entry: any) =>
  String(entry?.id || "").startsWith("projected-");

/**
 * A bill on autopay whose day has come: the bank has paid it, so it counts
 * as paid without anyone ticking it. Nothing is saved for this; turning
 * autopay off simply makes it an ordinary unpaid bill again.
 */
export const isAutoPaid = (entry: any, now: number = Date.now()) => {
  // A bill due on the day a balance was given is paid as the answer to
  // "Already in this balance?" says (README D19, balanceMoment.sameDayReading):
  // from `sameDayPaid`, or (null) not until it is answered or ticked.
  if (isOccurrence(entry) && entry?.sameDayPaid !== undefined) {
    return entry.sameDayPaid !== null && now >= Number(entry.sameDayPaid);
  }
  if (!entry?.autoPay || !isOccurrence(entry)) return false;
  const today = new Date(now);
  const tomorrow = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + 1
  ).getTime();
  return entry.date < tomorrow;
};

export const withSkippedMonth = (template: any, key: string) => ({
  ...template,
  skippedMonths: [...new Set([...list(template.skippedMonths), key])],
});

export const withoutSkippedMonth = (template: any, key: string) => ({
  ...template,
  skippedMonths: list(template.skippedMonths).filter((item) => item !== key),
});

/** Keeps the given month, stops everything after it. */
export const endedAfter = (template: any, year: number, monthIndex: number) => ({
  ...template,
  // Only the month of the end date matters. The middle of the month is
  // stored, so the series ends in the same month in every time zone (the
  // last second of the month would be next month a few zones to the east).
  endDate: new Date(year, monthIndex, 15, 12).getTime(),
});

/**
 * Ends a series at the given day (kept). A series that already ends
 * earlier keeps its earlier end: stopping must never bring anything back.
 */
const endedOnDay = (template: any, day: number) => {
  const key = keyOfDay(day);
  if (template.endDay && template.endDay <= key) return { ...template };
  const date = dateOfKey(key);
  const month = new Date(date.getFullYear(), date.getMonth(), 15, 12).getTime();
  return {
    ...template,
    endDay: key,
    endDate: template.endDate ? Math.min(template.endDate, month) : month,
  };
};

/** Keeps the given occurrence, stops everything after it. */
export const stoppedAfter = (template: any, entry: any) => {
  if (isByDays(template)) {
    return endedOnDay(template, dayOfKey(slotKeyOf(template, entry)));
  }
  const date = new Date(entry.date);
  return endedAfter(template, date.getFullYear(), date.getMonth());
};

/**
 * Stops the series before the given occurrence. Returns null when that
 * leaves nothing, meaning the template itself should be removed.
 */
export const stoppedBefore = (template: any, entry: any) => {
  if (isByDays(template)) {
    const day = dayOfKey(slotKeyOf(template, entry));
    if (day <= dayNumber(startOf(template))) return null;
    return endedOnDay(template, day - 1);
  }
  const date = new Date(entry.date);
  return endedBefore(template, date.getFullYear(), date.getMonth());
};

/**
 * The same calendar day at midday. Entries are saved at midday so that an
 * entry made late at night stays on its day, and in its month, when the
 * phone is later in another time zone.
 */
export const atNoon = (timestamp: number) => {
  const date = new Date(timestamp);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    12
  ).getTime();
};

/**
 * Stops the series before the given month. Returns null when that leaves
 * nothing, meaning the template itself should be removed.
 */
export const endedBefore = (template: any, year: number, monthIndex: number) => {
  if (year * 12 + monthIndex <= monthNumber(startOf(template))) return null;
  const ended = endedAfter(template, year, monthIndex - 1);
  // A series that already stops earlier keeps its earlier end: stopping it
  // must never bring months back.
  return template.endDate && template.endDate < ended.endDate
    ? { ...template }
    : ended;
};

interface Values {
  name: string;
  amount: number;
  category: string;
}

/** Gives one month its own values without touching the others. */
export const withMonthValues = (template: any, key: string, values: Values) => ({
  ...template,
  monthOverrides: { ...(template.monthOverrides || {}), [key]: values },
});

/** What a month shows: its own values if it has them, else the series'. */
function valuesIn(template: any, key: string): Values {
  // A day's own values come first, then its month's, then the series'.
  const override =
    template.monthOverrides?.[key] ??
    template.monthOverrides?.[key.slice(0, 7)];
  return {
    name: override?.name ?? template.name,
    amount: Number(override?.amount ?? template.amount) || 0,
    category: override?.category ?? template.category,
  };
}

/**
 * Changes the series from the given month on. Only the fields the user
 * actually changed (compared with what that month showed) are applied, to
 * the series and to any later month that has values of its own. Earlier
 * months are pinned to what they showed, so history does not change, and
 * saving without changing anything changes nothing.
 */
export const editedFrom = (
  template: any,
  year: number,
  monthIndex: number,
  values: Values & { type: "income" | "expense" },
  resume: boolean,
  // For an item that repeats by days: the occurrence the change starts at.
  // Earlier ones of the same month keep what they showed.
  occurrenceKey?: string
) => {
  const target = year * 12 + monthIndex;
  const targetKey = keyOfNumber(target);
  const fromDay = isByDays(template) ? occurrenceKey : undefined;
  const shown = valuesIn(template, fromDay || targetKey);
  const resumed = resume ? { endDate: null, endDay: null } : {};
  const changes: Partial<Values> = {};
  if (values.name !== shown.name) changes.name = values.name;
  // Changed by at least one unit of the currency (a fil, a cent, a yen).
  if (unitsOf(values.amount) !== unitsOf(shown.amount)) {
    changes.amount = values.amount;
  }
  if (values.category !== shown.category) changes.category = values.category;
  const changed = Object.keys(changes).length > 0;

  if (!changed) {
    return { ...template, ...resumed };
  }

  const overrides: Record<string, Values> = {};
  Object.entries(template.monthOverrides || {}).forEach(([key, value]) => {
    // Earlier months are untouched; this month and later ones that have
    // their own values take the changed fields and keep the rest.
    const earlier =
      key < targetKey || (!!fromDay && key.length > 7 && key < fromDay);
    overrides[key] = earlier
      ? (value as Values)
      : { ...(value as Values), ...changes };
  });
  if (fromDay) {
    daysInMonth(template, year, monthIndex)
      .filter((day) => day < fromDay && !overrides[day])
      .forEach((day) => {
        overrides[day] = valuesIn(template, day);
      });
  }
  const first = Math.max(
    monthNumber(startOf(template)),
    target - MAX_FROZEN_MONTHS
  );
  for (let month = first; month < target; month++) {
    const key = keyOfNumber(month);
    if (!overrides[key]) overrides[key] = valuesIn(template, key);
  }

  return {
    ...template,
    ...changes,
    monthOverrides: overrides,
    ...resumed,
  };
};

/**
 * For a change made on a saved payment of a series (a ticked bill, a
 * paycheck that arrived): carries the fields that were changed over to the
 * series from that occurrence on. The payment itself is saved separately.
 */
export const editedFromPayment = (
  template: any,
  entry: any,
  changes: Partial<Values>
) => {
  const date = new Date(entry.date);
  const shown = valuesIn(template, slotKeyOf(template, entry));
  return editedFrom(
    template,
    date.getFullYear(),
    date.getMonth(),
    { ...shown, ...changes, type: template.type },
    false,
    entry.occurrenceKey
  );
};

const words = (value: string | undefined) =>
  (value || "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const sameTitle = (a: string | undefined, b: string | undefined) => {
  const first = words(a);
  const second = words(b);
  if (!first.join("") || !second.join("")) return false;
  if (first.join("").length < 3 || second.join("").length < 3) return false;
  const within = (inner: string[], outer: string[]) =>
    inner.every((word) => outer.includes(word));
  return within(first, second) || within(second, first);
};

// How far the amount of an item whose amount varies (`amountVaries`, such
// as electricity) may be from its usual one and still fit.
const AMOUNT_TOLERANCE = 0.25;
// How many days before its day a payment can be for an occurrence of the
// next month (rent due on the 1st paid on the 28th; pay that came early).
const EARLY_DAYS = 7;

/** An entry being added, to be matched against what is still open. */
interface MatchInput {
  description?: string;
  amount: number;
  date: number;
  type?: "income" | "expense";
  /** The entry's own id, when it is saved already (left out of the search). */
  id?: string;
  /** Records the person said this entry is not a duplicate of (README §8.5 round 3, `notDupOf`). */
  notDupOf?: string;
  /**
   * When the entry was typed (ms; its createdAt). The day of the same-day
   * rule for pay (the user's decision of 2026-12-23: "ticked that day" is
   * the day it is typed, not the day it is dated). Absent: its date.
   */
  madeAt?: number;
}

/**
 * README §8.5 round 3 (P-3, Q-A; round3-design §1.2 kind T): an occurrence
 * already settled that a newly logged entry fits on name, amount and date,
 * with the record that settled it (`tick`, the oldest). The entry may be
 * that same payment typed again (by the same person, or after a partner
 * ticked it): a possible duplicate, asked about when the entry is opened,
 * never linked on its own to another occurrence (that one stays open, and
 * a balance on its day asks about it, D19).
 *
 * - Settled: a payment linked to it (a tick, a typed or imported payment)
 *   and no rest still to pay. A balance screen's "Yes, already in this
 *   balance" tick (sameDayTick) is not counted: a payment typed for it is
 *   that same money and replaces it (D19 point 5).
 * - Fits: the name agrees (D10's rule); the amount is the occurrence's or
 *   the settling payment's, to the unit (within a quarter for an item whose
 *   amount varies); the day is in D10's window for the occurrence.
 * - Only when no open occurrence that fits is due by the entry's day (late
 *   pay, an unpaid bill: owed, so D10 links it); and, when a later open one
 *   fits (a payment made ahead), only for the occurrence due on the entry's
 *   own day: rent paid on Dec 28 for Jan 1 is January's rent, even with
 *   December's paid; a weekly bill paid on the 23rd is the 28th's.
 */
/**
 * The user's decision of 2026-12-23 (#5844, "Ask once, hold it"): a tick of
 * a pay occurrence made on day `day` (its createdAt), so a pay typed again
 * that day, by hand or in Quick add, is a possible duplicate whatever its
 * amount. Used by settledMatchOf, which duplicates.ts's duplicateFieldsOf
 * reads as the one definition of a possible duplicate.
 */
export const payTickedThatDay = (ticks: any[], day: number) =>
  ticks.some((tx) => tx?.type === "income" && dayNumber(new Date(Number(tx.createdAt) || 0)) === day);

export const settledMatchOf = (
  templates: any[],
  entries: any[],
  entry: MatchInput
): { template: any; paidFor: string; occurrenceKey?: string; tick: any } | undefined => {
  const type = entry.type || "expense";
  const kind = templates.filter((template) => template?.type === type);
  if (kind.length === 0 || !(Number(entry.amount) > 0) || words(entry.description).length === 0) return undefined;
  const others = entries.filter((tx) => tx && (entry.id === undefined || String(tx.id) !== String(entry.id)));
  const date = new Date(entry.date);
  const day = dayNumber(date);
  const thisMonth = monthNumber(date);
  // The day it was typed (MatchInput.madeAt), for the same-day rule for pay.
  const madeDay = Number(entry.madeAt) > 0 ? dayNumber(new Date(Number(entry.madeAt))) : day;
  const units = unitsOf(entry.amount);
  const fits = (template: any, scheduled: number, paid: number) => {
    const near = (base: number) =>
      template.amountVaries
        ? Math.abs(units - unitsOf(base)) <= unitsOf(base) * AMOUNT_TOLERANCE
        : units === unitsOf(base);
    return near(scheduled) || near(paid);
  };
  // Open as D10 sees it (billLinkOf): an item answered "already in this
  // balance" stays open for the payment typed for it (D19 point 5).
  const open = findBillMatches(withStandingYes(templates, others), others.filter((tx) => tx?.sameDayTick !== true), entry);
  const openKeys = new Set(open.map((match) => `${match.template.id}|${match.paidFor}`));
  // An open occurrence due by the entry's day fits: that is money owed (late
  // pay, an unpaid bill), never a duplicate.
  const owed = open.some((match) => dayNumber(dateOfKey(match.paidFor)) <= day);
  let found: { template: any; key: string; dueDay: number; tick: any; byDays: boolean; sameDay: boolean } | undefined;
  for (const offset of [-1, 0, 1]) {
    const month = thisMonth + offset;
    for (const occurrence of occurrencesForMonth(kind, [], Math.floor(month / 12), month % 12)) {
      const template = kind.find((item) => item.id === occurrence.recurringTransactionId);
      if (!template || !sameTitle(occurrence.description, entry.description)) continue;
      const key = occurrence.occurrenceKey || dayKeyOf(occurrence.date);
      if (openKeys.has(`${template.id}|${key}`)) continue;
      const dueDay = dayNumber(new Date(occurrence.date));
      if ((offset > 0 || type === "income") && day < dueDay - EARLY_DAYS) continue;
      const ticks = others
        .filter(
          (tx) =>
            tx.recurringTransactionId === template.id &&
            (tx.paidFor === key || tx.occurrenceKey === key) &&
            tx.sameDayTick !== true &&
            !tx.isAdjustment &&
            !isOccurrence(tx)
        )
        .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
      if (ticks.length === 0) continue;
      if (entry.notDupOf && ticks.some((tx) => String(tx.id) === String(entry.notDupOf))) continue;
      // The user's decision of 2026-12-23 (duplicates.ts, payTickedThatDay):
      // pay typed again the day it was ticked is a possible duplicate
      // whatever its amount.
      if (!fits(template, Number(occurrence.amount) || 0, Number(ticks[0].amount) || 0) && !(type === "income" && payTickedThatDay(ticks, madeDay))) continue;
      const away = Math.abs(dueDay - day);
      if (!found || away < Math.abs(found.dueDay - day)) found = { template, key, dueDay, tick: ticks[0], byDays: isByDays(template), sameDay: payTickedThatDay(ticks, madeDay) };
    }
  }
  // A later open occurrence fits too (a payment made ahead, D10): only the
  // occurrence due on the entry's own day, already settled, makes it a
  // possible duplicate (today's pay typed again after it was marked today).
  // README §8.5 round 3 (Q-A, P-3): a tick made on the entry's own day (by
  // either person) is "already ticked that day": the entry typed again is a
  // possible duplicate even when a later open occurrence would fit, never
  // that occurrence's pay received early (Q-A: "Today the app links your
  // entry to the next Salary").
  // "That day": the entry's own day (Q-A) or the day it was typed (madeDay,
  // the user's decision of 2026-12-23; audit of 2026-12-24). Either makes it
  // a possible duplicate, never a payment linked ahead (found case
  // P11_B_d11-typedForSettledNextOccurrence, seed 20261216 #5391).
  const tickDay = dayNumber(new Date(Number(found?.tick?.createdAt) || 0));
  const tickedThatDay = !!found && (tickDay === day || tickDay === madeDay || (type === "income" && found.sameDay));
  // Money owed (an open occurrence due by the entry's day) is never a
  // duplicate: D10 asks which it pays ("Is this Salary for Aug 31?"). The
  // same-day rule for pay (the user's decision of 2026-12-23) applies when
  // nothing of that pay is still owed (customer #508: the Aug 31 pay typed
  // on Sep 2, the day Aug 30's was ticked, is Aug 31's, asked, never held).
  if (owed) return undefined;
  if (!found || (open.length > 0 && found.dueDay !== day && !tickedThatDay)) return undefined;
  return { template: found.template, paidFor: found.key, ...(found.byDays ? { occurrenceKey: found.key } : {}), tick: found.tick };
};

/**
 * One open occurrence an entry may be paying. `occurrenceKey` (items that
 * repeat by days) or `paidFor` (once a month) names it: save them with
 * the entry, with `recurringTransactionId: template.id`. `ask` is set when
 * the app must ask first ("Is this Rent for December?").
 */
export interface BillMatch {
  template: any;
  occurrenceKey?: string;
  paidFor: string;
  /** The rest of an occurrence already partly paid (it adds up, D10). */
  rest?: true;
  ask?: true;
}

/**
 * Every open occurrence a newly logged entry may be paying, best first,
 * for README D10 (no matching by name alone):
 *
 * - An occurrence fits fully when the name agrees, the amount is what is
 *   still to pay (to the unit; within a quarter for an item whose amount
 *   varies) and the date is in its window: its own month; for a bill, the
 *   month before when it is still unpaid (a late bill paid next month);
 *   and the next month from EARLY_DAYS before its day.
 * - With exactly one full fit, that one comes back alone, to be linked.
 * - Otherwise everything that fits in part comes back, marked `ask`: more
 *   than one full fit (the oldest bill first); the name with a different
 *   amount (a partial payment, or pay that came in lower); or, with no
 *   name, the exact amount (never linked on amount alone).
 *
 * `entries` should be every saved entry (or at least those of the month
 * before, the month and the month after), so payments for other months'
 * occurrences are known.
 */
export const findBillMatches = (
  templates: any[],
  entries: any[],
  entry: MatchInput
): BillMatch[] => {
  const type = entry.type || "expense";
  const kind = templates.filter((template) => template?.type === type);
  if (kind.length === 0 || !(Number(entry.amount) > 0)) return [];
  const date = new Date(entry.date);
  const day = dayNumber(date);
  const thisMonth = monthNumber(date);

  type Open = { template: any; key: string; due: number; dueDay: number; amount: number; name: string; rest?: boolean };
  const open: Open[] = [];
  // The budget's first day of use: last month's bills from before it are
  // history (the opening balance holds them), never still to pay.
  const firstUse = entries.reduce((first, item) => {
    if (!item || isOccurrence(item)) return first;
    const made = Math.min(Number(item.createdAt) || Infinity, Number(item.date) || Infinity);
    return Math.min(first, made);
  }, Infinity);
  const firstUseDay = Number.isFinite(firstUse) ? startOfDay(firstUse) : Infinity;
  for (const offset of [-1, 0, 1]) {
    const month = thisMonth + offset;
    const year = Math.floor(month / 12);
    const index = month % 12;
    for (const occurrence of occurrencesForMonth(kind, entries, year, index)) {
      const template = kind.find((item) => item.id === occurrence.recurringTransactionId);
      if (!template) continue;
      const dueDay = dayNumber(new Date(occurrence.date));
      // The month before: a bill still unpaid (not one autopay paid), or pay
      // that has not come (not a direct deposit): late pay received now is
      // that paycheck (README D10, D7; MR-07), never new money.
      if (offset < 0 && isAutoPaid(occurrence, entry.date)) continue;
      if (offset < 0 && Number(occurrence.date) < firstUseDay) continue;
      // The month after: only from a few days before its day. Pay is taken
      // as arriving early only within those few days in its own month too
      // (MR-30): pay two weeks before its day is not that paycheck.
      if ((offset > 0 || type === "income") && day < dueDay - EARLY_DAYS) continue;
      open.push({
        template,
        key: occurrence.occurrenceKey || dayKeyOf(occurrence.date),
        due: occurrence.date,
        dueDay,
        amount: Number(occurrence.amount) || 0,
        name: occurrence.description,
        ...(occurrence.partlyPaid ? { rest: true } : {}),
      });
    }
  }

  const named = words(entry.description).length > 0;
  const units = unitsOf(entry.amount);
  const amountFits = (bill: Open) =>
    bill.template.amountVaries
      ? Math.abs(units - unitsOf(bill.amount)) <= unitsOf(bill.amount) * AMOUNT_TOLERANCE
      : units === unitsOf(bill.amount);
  const nameFits = (bill: Open) => sameTitle(bill.name, entry.description);
  const away = (bill: Open) => Math.abs(bill.dueDay - day);
  const byAmount = (a: Open, b: Open) =>
    Math.abs(units - unitsOf(a.amount)) - Math.abs(units - unitsOf(b.amount));
  // Several that fit: a bill's oldest first (a late one settles the oldest
  // open occurrence); pay nearest its day first.
  const byDate = (a: Open, b: Open) =>
    type === "expense" ? a.dueDay - b.dueDay : away(a) - away(b) || a.dueDay - b.dueDay;
  const result = (bills: Open[], ask: boolean): BillMatch[] =>
    bills.map((bill) => ({
      template: bill.template,
      ...(isByDays(bill.template) ? { occurrenceKey: bill.key } : {}),
      paidFor: bill.key,
      // Paying the rest: no more than is still to pay. More than that is the
      // same payment again (a partner's tick of it, D11), not the rest.
      ...(bill.rest && units <= unitsOf(bill.amount) ? { rest: true as const } : {}),
      ...(ask ? { ask: true as const } : {}),
    }));

  if (named) {
    const full = open.filter((bill) => nameFits(bill) && amountFits(bill)).sort(byDate);
    // A partly paid occurrence of the same name, paid again with more than
    // its rest: possibly the same payment by the other person (README D11:
    // two people's payments of one occurrence are one payment, the cautious
    // amount until answered), so it is asked about with the ones that fit
    // (oldest first), never linked on its own (D10: only some evidence
    // fits). Without it, a bill due every week with later occurrences of
    // the same amount never offered the one the payment was for (triage-3).
    const paidAgain = open.filter((bill) => bill.rest && nameFits(bill) && !amountFits(bill) && units > unitsOf(bill.amount));
    if (full.length > 0 && paidAgain.length > 0) return result([...full, ...paidAgain].sort(byDate), true);
    if (full.length > 0) return result(full, full.length > 1);
    // The name with another amount (a partial payment, or the rest of a
    // partly paid bill): asked about, never linked on its own (README D10:
    // "with partial evidence it asks: Is this Rent for December?"), the
    // month before's unpaid bills included (paid late in parts, D8).
    const partly = open
      .filter((bill) => nameFits(bill))
      .sort((a, b) => byAmount(a, b) || away(a) - away(b));
    return result(partly, true);
  }
  const exact = open
    .filter((bill) => units === unitsOf(bill.amount))
    .sort((a, b) => away(a) - away(b) || byDate(a, b));
  return result(exact, true);
};

/**
 * The open occurrence a newly logged entry pays, if any (the first of
 * findBillMatches): `ask` set when the person must be asked first.
 */
export const findBillMatch = (
  templates: any[],
  entries: any[],
  entry: MatchInput
): BillMatch | undefined => findBillMatches(templates, entries, entry)[0];

/**
 * README D10 for an entry typed with no occurrence named: `link` when
 * exactly one open occurrence fits on name, amount and date (it is linked
 * with no question); otherwise `ask`, the occurrences to ask about one at a
 * time, best first ("Is this Rent for December?"), at most `limit`. Both
 * empty when nothing fits: an ordinary entry.
 *
 * Every occurrence that fits is asked about by default (one question at a
 * time; "No" goes on to the next, dismissing stops): with a cap, a bill
 * with several open occurrences (late ones first) could leave the one the
 * entry pays, which fits name, amount and date, impossible to link, so it
 * stayed Due while the payment counted too (triage-2, R4).
 */
export const billLinkOf = (
  templates: any[],
  entries: any[],
  entry: MatchInput,
  limit = Infinity
): { link?: BillMatch; ask: BillMatch[]; dup?: ReturnType<typeof settledMatchOf> } => {
  // README §8.5 round 3 (P-3, Q-A): the same payment typed again, for an
  // occurrence already settled, is a possible duplicate: never linked on its
  // own to another occurrence (#50469: the next one stays open and is asked
  // about at its balance). Asked when the entry is opened.
  const dup = settledMatchOf(templates, entries, entry);
  if (dup) return { ask: [], dup };
  // A tick a balance screen saved for an item answered "already in this
  // balance" (README D19 point 5) leaves it open to link: the payment typed
  // for it is the same money and replaces that tick (balanceMoment).
  // README §8.5 P-13: a skip never erases a standing Yes.
  const matches = findBillMatches(withStandingYes(templates, entries), entries.filter((tx) => tx?.sameDayTick !== true), entry);
  if (matches.length === 1 && !matches[0].ask) return { link: matches[0], ask: [] };
  return { ask: matches.filter((match) => match.ask).slice(0, limit) };
};

/**
 * What a payment linked to an occurrence is saved with (D10): the item and
 * the occurrence it pays, by its day. The entry keeps its own date, so a
 * payment made in another month than the occurrence still counts on the
 * day it was made.
 */
export const linkFieldsOf = (match: BillMatch) => ({
  recurringTransactionId: match.template.id,
  paidFor: match.paidFor,
  ...(match.occurrenceKey ? { occurrenceKey: match.occurrenceKey } : {}),
  // Paying the rest of a partly paid bill: it adds up with what was paid,
  // whoever pays it (README §3 rulings).
  ...(match.rest ? { paidRest: true } : {}),
});

/** The day (noon) of the occurrence a match names, for "… for December?". */
export const occurrenceDateOf = (match: Pick<BillMatch, "paidFor">) =>
  dateOfKey(match.paidFor).getTime();

/**
 * A bill or pay of next month the entry pays ahead (rent due on the 1st
 * paid on the 28th): from EARLY_DAYS before its day, by name. Its due date
 * is given for showing; the payment keeps its own date and names the
 * occurrence in `paidFor`. Undefined when nothing fits, or when something
 * of the entry's own month (or an unpaid bill of the month before) does.
 */
export const findEarlyBillMatch = (
  templates: any[],
  entries: any[],
  entry: MatchInput
): (BillMatch & { date: number }) | undefined => {
  if (words(entry.description).length === 0) return undefined;
  const match = findBillMatch(templates, entries, entry);
  if (!match) return undefined;
  const date = new Date(entry.date);
  const due = dateOfKey(match.paidFor);
  return monthNumber(due) > monthNumber(date)
    ? { ...match, date: due.getTime() }
    : undefined;
};

/**
 * The reverse of findBillMatch, for when a repeating item is created after
 * its first payment was already logged: the entry of the item's first month
 * that is this item (same kind, matching name, amount within a quarter), so
 * it can be linked instead of the month counting both.
 */
export const findEntryForBill = (
  entries: any[],
  bill: {
    name: string;
    amount: number;
    type: "income" | "expense";
    startDate: number;
    /** 7 or 14 for one that repeats by days. */
    everyDays?: number;
    /** The two days of one that comes twice a month. */
    semiDays?: number[];
  }
): any | undefined => {
  const amount = Number(bill.amount) || 0;
  const distance = (item: any) => Math.abs((Number(item.amount) || 0) - amount);
  // An item that repeats by days (every week or two, or twice a month)
  // starts on its own day: a payment from
  // weeks before is an earlier one, not this one's first. A few days early
  // still counts (pay that came before the day it was set up for).
  const start = new Date(bill.startDate);
  const earliest =
    bill.everyDays === 7 || bill.everyDays === 14 || semiDaysOf(bill) !== null
      ? new Date(start.getFullYear(), start.getMonth(), start.getDate() - 3).getTime()
      : -Infinity;
  return entriesOfMonth(entries, bill.startDate)
    .filter(
      (item) =>
        Number(item.date) >= earliest &&
        item.type === bill.type &&
        !item.recurringTransactionId &&
        !item.isAdjustment &&
        !String(item.id || "").startsWith("temp-") &&
        sameTitle(bill.name, item.description) &&
        unitsOf(distance(item)) <= unitsOf(amount * AMOUNT_TOLERANCE)
    )
    .sort((a, b) => distance(a) - distance(b))[0];
};

/** Entries of the same calendar month as the given date. */
export const entriesOfMonth = (entries: any[], date: number) => {
  const month = localDayKey(date).slice(0, 7);
  // Each entry's month is that of the local day it was made for (MR-59).
  return entries.filter((item) => dayOfEntry(item).slice(0, 7) === month);
};


/**
 * README §8.5 P-13 (approved with a change, 2026-12-21): dismissing is not
 * reversing. An item a balance's screen answered "Yes, already in this
 * balance" stays settled inside that balance when it is skipped without the
 * explicit reversal ("Skip it anyway?" → Skip it, which stores No with
 * `sameDayChanged`). A skip that reaches the data without that step (an
 * older phone) leaves the Yes standing: its occurrence is read as not
 * skipped, so the answer's reading applies and a later payment is the same
 * money (D19 point 5). Answers the migration recorded as the released app's
 * readings (`sameDayBy` "v1") are no answers of the person and do not count.
 * Returns the templates with those skips left out (the same array when
 * there are none). Only for reading: a template is always saved as stored.
 */
const standingYesCache = new WeakMap<any[], { templates: any[]; out: any[] }>();
export const withStandingYes = (templates: any[], entries: any[]): any[] => {
  if (!Array.isArray(templates) || !Array.isArray(entries)) return templates;
  if (!templates.some((t) => Array.isArray(t?.skippedMonths) && t.skippedMonths.length > 0)) return templates;
  const cached = standingYesCache.get(entries);
  if (cached && cached.templates === templates) return cached.out;
  const days = new Map<string, Set<string>>();
  for (const tx of entries) {
    const answers = tx?.isAdjustment ? tx.sameDayIn : null;
    if (!answers || typeof answers !== "object") continue;
    for (const [id, value] of Object.entries(answers)) {
      if (value !== true || !id.startsWith("tick-") || tx.sameDayBy?.[id] === "v1") continue;
      const day = id.slice(-10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      const template = id.slice(5, -11);
      const set = days.get(template) ?? new Set<string>();
      set.add(day);
      days.set(template, set);
    }
  }
  let changed = false;
  const out = templates.map((template) => {
    const answered = days.get(String(template?.id));
    const skipped: string[] = Array.isArray(template?.skippedMonths) ? template.skippedMonths : [];
    if (!answered || skipped.length === 0) return template;
    // An item that repeats by days is skipped by its day; a monthly one by its month.
    const keys = new Set([...answered].map((day) => (isByDays(template) ? day : day.slice(0, 7))));
    if (!skipped.some((key) => keys.has(key))) return template;
    changed = true;
    return { ...template, skippedMonths: skipped.filter((key) => !keys.has(key)) };
  });
  const result = changed ? out : templates;
  standingYesCache.set(entries, { templates, out: result });
  return result;
};
