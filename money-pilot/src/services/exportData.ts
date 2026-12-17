// Turns the budget into a workbook for a yearly look at the household's
// money: a summary sheet (totals by month, income by source, spending by
// category), the categories laid out month by month, and a ledger with one
// row per entry. No React here, so the figures can be checked on their own.
import {
  summarizeMonth,
  toCents,
  isCarriedDue,
  isCorrection,
  isFromSavings,
  isRefund,
  isSavingsMove,
} from "./monthSummary";
import { moneyDigits } from "../utils/money";
import { onTheirDays } from "../utils/dateUtils";
import {
  isAutoPaid,
  isExpectedIncome,
  isOccurrence,
  periodDays,
  semiDaysOf,
} from "./recurring";
import { isCardEntry, isOlderCardBalance } from "./creditCard";
import { firstDayOfUse, monthIsTracked } from "./monthResult";
import { plannedLeft } from "./yearFigures";
import type { GoalSource, SavingsPlan } from "./savingsPlan";
import { columnName, excelDay } from "./xlsx";
import type { Cell, Workbook } from "./xlsx";

export interface ExportLabels {
  title: string;
  /** Receives the first and last day covered, already formatted. */
  period: (from: string, to: string) => string;
  amountsIn: string;
  summarySheet: string;
  entriesSheet: string;
  byMonth: string;
  byCategory: string;
  month: string;
  income: string;
  expenses: string;
  /**
   * Moves into and out of savings and card payments: neither income nor
   * spending (D12).
   */
  transfers: string;
  /** Each ended month's result (D12); this month's plan, marked `planned`. */
  left: string;
  /** Says this month's Left is its plan (L), not a result yet. */
  planned: string;
  /** A card payment's description in the ledger. */
  cardPayment: string;
  total: string;
  share: string;
  date: string;
  description: string;
  category: string;
  paidWith: string;
  repeats: string;
  note: string;
  debit: string;
  credit: string;
  monthly: string;
  everyTwoWeeks: string;
  twiceAMonth: string;
  weekly: string;
  quarterly: string;
  yearly: string;
  /** A category as the person sees it. */
  categoryName: (stored: string) => string;
  formatDay: (timestamp: number) => string;
  /** "Income by source": where the money came from, by name. */
  bySource: string;
  source: string;
  /** The sheet with one row per category and one column per month. */
  categoriesSheet: string;
  /** Balance corrections: neither income nor spending. */
  corrections: string;
  /** A month as a short column heading ("Jan"). */
  monthName: (timestamp: number) => string;
}

export interface ExportOptions {
  labels: ExportLabels;
  currencySymbol: string;
  symbolAfter?: boolean;
  rightToLeft?: boolean;
  now?: number;
  /** Only this calendar year (for a tax return, say); all years if left out. */
  year?: number;
  /** The monthly saving, for this month's planned Left (as Today has it). */
  goal?: SavingsPlan | GoalSource;
  /** The first month earlier months are counted from (savings), or null. */
  carryStart?: number | null;
}

/** The years there is anything to export for, newest first. */
export const exportYears = (
  transactions: any[],
  recurringTransactions: any[],
  now: number = Date.now()
): number[] =>
  [
    ...new Set(
      entriesToExport(transactions, recurringTransactions, now).map((entry) =>
        new Date(entry.date).getFullYear()
      )
    ),
  ].sort((a, b) => b - a);

// Far enough back for any real budget, and a guard against a template with
// a mistyped start year producing thousands of empty months.
const MAX_MONTHS = 120;

/**
 * Every entry that has really happened, oldest first: what was saved, bills
 * on autopay whose day has come, and repeating income whose day has come.
 * Bills not yet paid, paychecks not yet received and anything saved with a
 * date still to come are left out: the file is a record, not a plan.
 */
export const entriesToExport = (
  entries: any[],
  recurringTransactions: any[],
  now: number = Date.now()
): any[] => {
  // Each entry on the local day it was made for (README §2.2, MR-59).
  const transactions = onTheirDays(entries);
  const today = new Date(now);
  const tomorrow = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + 1
  ).getTime();

  const starts = [
    ...transactions.map((tx) => Number(tx.date)),
    ...recurringTransactions
      .filter((template) => template?.isActive)
      .map((template) => Number(template.startDate || template.createdAt)),
  ].filter((date) => Number.isFinite(date) && date > 0);
  if (starts.length === 0) return [];

  const monthNumber = (date: Date) => date.getFullYear() * 12 + date.getMonth();
  const last = monthNumber(today);
  const first = Math.max(
    monthNumber(new Date(Math.min(...starts))),
    last - MAX_MONTHS + 1
  );

  // Repeating rows dated before the budget's first day are history: the
  // opening balance holds them (README §3 rulings). A month that has ended
  // with nothing entered in it was not being kept, and is left out (D12).
  const firstUse = firstDayOfUse(transactions, recurringTransactions);
  const isHistory = (tx: any) => isOccurrence(tx) && firstUse !== null && Number(tx.date) < firstUse;
  const rows: any[] = [];
  for (let month = first; month <= last; month++) {
    const year = Math.floor(month / 12);
    const monthIndex = month % 12;
    if (month < last && !monthIsTracked(transactions, recurringTransactions, year, monthIndex)) continue;
    const { income, expenses } = summarizeMonth(
      transactions,
      recurringTransactions,
      year,
      monthIndex,
      { carriedDue: false }
    );
    const from = new Date(year, monthIndex, 1).getTime();
    const until = new Date(year, monthIndex + 1, 1).getTime();
    rows.push(
      // Income that has arrived; pay still expected is not a record yet.
      ...income.filter((tx) => tx.date < tomorrow && !isExpectedIncome(tx, today) && !isHistory(tx)),
      ...expenses.filter(
        (tx) =>
          tx.date < tomorrow &&
          (!isOccurrence(tx) || isAutoPaid(tx, now)) &&
          !isHistory(tx) &&
          // Worked out from a card payment or "set" (D15): the payment
          // itself is the record.
          !isOlderCardBalance(tx) &&
          !isCarriedDue(tx)
      ),
      // Money paid to the card: a transfer (D12).
      ...transactions.filter(
        (tx) =>
          isCardEntry(tx) &&
          tx.cardAction === "paid" &&
          Number(tx.date) >= from &&
          Number(tx.date) < until &&
          Number(tx.date) < tomorrow
      )
    );
  }
  return rows
    // A balance that matched the entries: a correction of nothing.
    .filter((tx) => !(tx.isAdjustment && Number(tx.amount) === 0))
    .sort(
      (a, b) =>
        (a.date || 0) - (b.date || 0) || (a.createdAt || 0) - (b.createdAt || 0)
    );
};

const amountOf = (entry: any) => toCents(Number(entry.amount) || 0);
// Sums are kept in the currency's smallest unit (cents; yen; thousandths
// of a dinar), so a year of entries adds up to exactly the same figure
// whichever way it is grouped.
const unit = () => 10 ** moneyDigits();
const centsOf = (entry: any) => Math.round(amountOf(entry) * unit());
const money = (cents: number) => cents / unit();

/** The workbook for the given budget, or null when there is nothing in it. */
export const buildExport = (
  onAnyDay: any[],
  recurringTransactions: any[],
  options: ExportOptions
): Workbook | null => {
  const transactions = onTheirDays(onAnyDay); // on their own days (MR-59)
  const { labels } = options;
  const nowDate = new Date(options.now ?? Date.now());
  const nowTomorrow = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + 1).getTime();
  const entries = entriesToExport(
    transactions,
    recurringTransactions,
    options.now
  ).filter(
    (entry) =>
      options.year === undefined ||
      new Date(entry.date).getFullYear() === options.year
  );
  if (entries.length === 0) return null;

  const templates = new Map<string, any>(
    recurringTransactions.map((template) => [template.id, template])
  );
  const repeatLabel = (entry: any) => {
    const template = templates.get(entry.recurringTransactionId);
    if (!template) return "";
    const days = periodDays(template);
    if (days === 7) return labels.weekly;
    if (days === 14) return labels.everyTwoWeeks;
    if (semiDaysOf(template)) return labels.twiceAMonth;
    if (template.frequency === "quarterly") return labels.quarterly;
    if (template.frequency === "yearly") return labels.yearly;
    return labels.monthly;
  };

  // --- Adding up: by month, income by source, spending by category ------
  // A balance correction keeps the net right but is neither income earned
  // nor money spent, so it has a column of its own and is in no category:
  // the income and expense totals are what a yearly review of the
  // household's money would want them to be.
  const monthStart = (timestamp: number) => {
    const date = new Date(timestamp);
    return new Date(date.getFullYear(), date.getMonth(), 1, 12).getTime();
  };
  type MonthSums = {
    income: number;
    expenses: number;
    transfers: number;
    corrections: number;
    /** Older card balance paid or set (D15): lowers Left, not spending. */
    olderCard: number;
  };
  const emptySums = (): MonthSums => ({ income: 0, expenses: 0, transfers: 0, corrections: 0, olderCard: 0 });
  /** A transfer as a signed figure: into savings or to the card minus, out of savings plus. */
  const isTransfer = (entry: any) => isSavingsMove(entry) || isFromSavings(entry) || isCardEntry(entry);
  const transferOf = (entry: any) => (isFromSavings(entry) ? centsOf(entry) : -centsOf(entry));
  const months = new Map<number, MonthSums>();
  const categories = new Map<string, number>();
  const sources = new Map<string, number>();
  // Category -> month -> amount, for the sheet that lays the year out.
  const grid = new Map<string, Map<number, number>>();
  /** A correction as a signed figure: money found is plus, money gone minus. */
  const correctionOf = (entry: any) =>
    entry.type === "income" ? centsOf(entry) : -centsOf(entry);
  entries.forEach((entry) => {
    const key = monthStart(entry.date);
    const month = months.get(key) || emptySums();
    months.set(key, month);
    const amount = centsOf(entry);
    if (entry.isAdjustment) {
      month.corrections += correctionOf(entry);
    } else if (isTransfer(entry)) {
      month.transfers += transferOf(entry);
    } else if (isRefund(entry)) {
      // Money back for something bought: spending reversed, not income.
      month.expenses -= amount;
      const name = labels.categoryName(entry.category || "") || "—";
      categories.set(name, (categories.get(name) || 0) - amount);
      const row = grid.get(name) || new Map<number, number>();
      row.set(key, (row.get(key) || 0) - amount);
      grid.set(name, row);
    } else if (entry.type === "income") {
      month.income += amount;
      const name = String(entry.description || "").trim() || labels.income;
      sources.set(name, (sources.get(name) || 0) + amount);
    } else {
      month.expenses += amount;
      const name = labels.categoryName(entry.category || "") || "—";
      categories.set(name, (categories.get(name) || 0) + amount);
      const row = grid.get(name) || new Map<number, number>();
      row.set(key, (row.get(key) || 0) + amount);
      grid.set(name, row);
    }
  });
  // No gaps: a chosen year shows all twelve months, so every year's file
  // lines up; everything shows each month from the first entry to the last.
  const firstDay = new Date(entries[0].date);
  const lastDay = new Date(entries[entries.length - 1].date);
  const from =
    options.year !== undefined
      ? options.year * 12
      : firstDay.getFullYear() * 12 + firstDay.getMonth();
  const to =
    options.year !== undefined
      ? options.year * 12 + 11
      : lastDay.getFullYear() * 12 + lastDay.getMonth();
  for (let index = from; index <= to; index++) {
    const key = new Date(Math.floor(index / 12), index % 12, 1, 12).getTime();
    if (!months.has(key)) {
      months.set(key, emptySums());
    }
  }
  const monthKeys = [...months.keys()].sort((a, b) => a - b);
  const hasCorrections = entries.some((entry) => entry.isAdjustment);
  const hasTransfers = entries.some(isTransfer);

  // Each ended month's Left is its result (README §3, D12): income less
  // spending, less any older card balance (not spending, but money gone).
  // Moves, card payments and corrections are not part of it.
  monthKeys.forEach((key) => {
    const date = new Date(key);
    const month = months.get(key)!;
    month.olderCard = summarizeMonth(transactions, recurringTransactions, date.getFullYear(), date.getMonth(), {
      carriedDue: false,
    })
      .expenses.filter((tx) => isOlderCardBalance(tx) && tx.date < nowTomorrow)
      .reduce((sum, tx) => sum + centsOf(tx), 0);
  });
  // This month, when it is in the file: Left is its plan, L (as Today
  // counts it), marked as planned. Earlier months' rollover is in L; the
  // year's total counts only this month's own part, so nothing twice.
  const thisMonthKey = new Date(nowDate.getFullYear(), nowDate.getMonth(), 1, 12).getTime();
  const plan = months.has(thisMonthKey)
    ? plannedLeft({
        transactions,
        recurringTransactions,
        plan: options.goal ?? 0,
        carryStart: options.carryStart ?? null,
        now: nowDate,
      })
    : null;
  const leftOf = (key: number) => {
    const month = months.get(key)!;
    return key === thisMonthKey && plan
      ? Math.round(toCents(plan.left) * unit())
      : month.income - month.expenses - month.olderCard;
  };
  const ownLeftOf = (key: number) =>
    key === thisMonthKey && plan
      ? Math.round(toCents(plan.left) * unit()) - Math.round(toCents(plan.rollover) * unit())
      : leftOf(key);

  // --- Ledger: one row per entry -----------------------------------------
  // Its Income, Expenses and Balance corrections columns add up to the
  // totals on the summary sheet.
  const ledgerHeadings: Cell[] = [
    { value: labels.date, style: "header" },
    { value: labels.description, style: "header" },
    { value: labels.category, style: "header" },
    { value: labels.income, style: "headerRight" },
    { value: labels.expenses, style: "headerRight" },
    ...(hasTransfers ? [{ value: labels.transfers, style: "headerRight" as const }] : []),
    ...(hasCorrections
      ? [{ value: labels.corrections, style: "headerRight" as const }]
      : []),
    { value: labels.paidWith, style: "header" },
    { value: labels.repeats, style: "header" },
    { value: labels.note, style: "header" },
  ];
  const ledger: Cell[][] = [
    ledgerHeadings,
    ...entries.map((entry): Cell[] => {
      const isCorrection = Boolean(entry.isAdjustment);
      // A move into or out of savings, or a card payment: a transfer, in a
      // column of its own (signed), neither income nor spending.
      const transfer = !isCorrection && isTransfer(entry);
      // A refund is spending reversed, as on the summary: a minus amount
      // in its category's Expenses, not income.
      const refund = isRefund(entry);
      const isIncome = entry.type === "income" && !refund;
      const category = entry.category ? labels.categoryName(entry.category) : "";
      const amount: Cell = { value: amountOf(entry), style: "money" };
      const plain = !isCorrection && !transfer;
      return [
        { value: excelDay(entry.date), style: "date" },
        String(entry.description || (isCardEntry(entry) ? labels.cardPayment : category) || ""),
        // Income has no category in the app; the column says what it is.
        // A balance correction is neither, and is named as such.
        isCorrection
          ? labels.corrections
          : transfer
          ? labels.transfers
          : isIncome
          ? labels.income
          : category,
        plain && isIncome ? amount : null,
        plain && !isIncome
          ? refund
            ? ({ value: -amountOf(entry), style: "money" } as Cell)
            : amount
          : null,
        ...(hasTransfers
          ? [transfer ? ({ value: money(transferOf(entry)), style: "money" } as Cell) : null]
          : []),
        ...(hasCorrections
          ? [
              isCorrection
                ? ({ value: money(correctionOf(entry)), style: "money" } as Cell)
                : null,
            ]
          : []),
        entry.paymentType === "credit"
          ? labels.credit
          : entry.paymentType === "debit"
          ? labels.debit
          : null,
        repeatLabel(entry) || null,
        entry.note ? String(entry.note) : null,
      ];
    }),
  ];

  const summary: Cell[][] = [
    [
      {
        value:
          options.year !== undefined
            ? `${labels.title} ${options.year}`
            : labels.title,
        style: "title",
      },
    ],
    [
      {
        value: `${labels.period(
          labels.formatDay(entries[0].date),
          labels.formatDay(entries[entries.length - 1].date)
        )} · ${labels.amountsIn}`,
        style: "muted",
      },
    ],
    [],
    [{ value: labels.byMonth, style: "section" }],
    [
      { value: labels.month, style: "header" },
      { value: labels.income, style: "headerRight" },
      { value: labels.expenses, style: "headerRight" },
      ...(hasTransfers ? [{ value: labels.transfers, style: "headerRight" as const }] : []),
      ...(hasCorrections
        ? [{ value: labels.corrections, style: "headerRight" as const }]
        : []),
      { value: labels.left, style: "headerRight" },
    ],
  ];

  // Totals are formulas, so they follow if the person edits a figure. Each
  // also carries its worked-out value for previews that don't calculate.
  const totalRow = (
    firstRow: number,
    lastRow: number,
    values: number[]
  ): Cell[] => [
    { value: labels.total, style: "totalLabel" },
    ...values.map(
      (value, index): Cell => ({
        value: money(value),
        style: "totalMoney",
        formula: `SUM(${columnName(index + 1)}${firstRow}:${columnName(
          index + 1
        )}${lastRow})`,
      })
    ),
  ];
  /** A table of name, amount and share of the total, largest first. */
  const shareTable = (
    title: string,
    nameHeading: string,
    amountHeading: string,
    items: Map<string, number>,
    total: number
  ) => {
    if (items.size === 0) return;
    summary.push(
      [],
      [{ value: title, style: "section" }],
      [
        { value: nameHeading, style: "header" },
        { value: amountHeading, style: "headerRight" },
        { value: labels.share, style: "headerRight" },
      ]
    );
    const sorted = [...items.entries()].sort((a, b) => b[1] - a[1]);
    const firstRow = summary.length + 1;
    const totalAt = firstRow + sorted.length;
    sorted.forEach(([name, amount]) => {
      const row = summary.length + 1;
      summary.push([
        name,
        { value: money(amount), style: "money" },
        {
          value: total > 0 ? amount / total : 0,
          style: "percent",
          formula: `IF(B$${totalAt}=0,0,B${row}/B$${totalAt})`,
        },
      ]);
    });
    summary.push(totalRow(firstRow, summary.length, [total]));
  };

  const firstMonthRow = summary.length + 1;
  monthKeys.forEach((key) => {
    const month = months.get(key)!;
    const row = summary.length + 1;
    const planned = key === thisMonthKey && !!plan;
    // Left = Income − Expenses when nothing else is in the result; a
    // formula then, so it follows an edited figure.
    const exact = !planned && month.olderCard === 0;
    summary.push([
      { value: excelDay(key), style: "month" },
      { value: money(month.income), style: "money" },
      { value: money(month.expenses), style: "money" },
      ...(hasTransfers ? [{ value: money(month.transfers), style: "money" as const }] : []),
      ...(hasCorrections
        ? [{ value: money(month.corrections), style: "money" as const }]
        : []),
      exact
        ? { value: money(leftOf(key)), style: "money", formula: `B${row}-C${row}` }
        : { value: money(leftOf(key)), style: "money" },
      ...(planned ? [{ value: labels.planned, style: "muted" as const }] : []),
    ]);
  });
  const sumOver = (pick: (month: MonthSums) => number) =>
    monthKeys.reduce((sum, key) => sum + pick(months.get(key)!), 0);
  const totalIncome = sumOver((month) => month.income);
  const totalExpenses = sumOver((month) => month.expenses);
  const totalTransfers = sumOver((month) => month.transfers);
  const totalCorrections = sumOver((month) => month.corrections);
  const totalLeft = monthKeys.reduce((sum, key) => sum + ownLeftOf(key), 0);
  const totals = totalRow(firstMonthRow, summary.length, [
    totalIncome,
    totalExpenses,
    ...(hasTransfers ? [totalTransfers] : []),
    ...(hasCorrections ? [totalCorrections] : []),
    totalLeft,
  ]);
  // With this month's plan in the column, its total is worked out (this
  // month's own part only), not a SUM of the cells.
  if (plan) {
    const last = totals[totals.length - 1] as { value: number; style: "totalMoney"; formula?: string };
    totals[totals.length - 1] = { value: last.value, style: last.style };
  }
  summary.push(totals);

  shareTable(labels.bySource, labels.source, labels.income, sources, totalIncome);
  shareTable(
    labels.byCategory,
    labels.category,
    labels.expenses,
    categories,
    totalExpenses
  );

  // --- Categories by month: the year at a glance --------------------------
  const byMonthSheet: Cell[][] = [
    [
      { value: labels.category, style: "header" },
      ...monthKeys.map(
        (key): Cell => ({
          value:
            options.year !== undefined
              ? labels.monthName(key)
              : `${labels.monthName(key)} ${new Date(key).getFullYear()}`,
          style: "headerRight",
        })
      ),
      { value: labels.total, style: "headerRight" },
    ],
  ];
  const lastMonthColumn = columnName(monthKeys.length);
  [...categories.entries()]
    .sort((a, b) => b[1] - a[1])
    .forEach(([name, total]) => {
      const row = byMonthSheet.length + 1;
      byMonthSheet.push([
        name,
        ...monthKeys.map(
          (key): Cell => ({
            value: money(grid.get(name)?.get(key) || 0),
            style: "money",
          })
        ),
        {
          value: money(total),
          style: "totalMoney",
          formula: `SUM(B${row}:${lastMonthColumn}${row})`,
        },
      ]);
    });
  if (categories.size > 0) {
    const lastRow = byMonthSheet.length;
    byMonthSheet.push([
      { value: labels.total, style: "totalLabel" },
      ...[...monthKeys.map((key) => months.get(key)!.expenses), totalExpenses].map(
        (value, index): Cell => ({
          value: money(value),
          style: "totalMoney",
          formula: `SUM(${columnName(index + 1)}2:${columnName(index + 1)}${lastRow})`,
        })
      ),
    ]);
  }

  return {
    currencySymbol: options.currencySymbol,
    symbolAfter: options.symbolAfter,
    sheets: [
      {
        name: labels.summarySheet,
        // Month, Income, Expenses, Transfers, Corrections, Left, a note.
        widths: [26, 18, 18, 18, 20, 18, 14],
        rows: summary,
        rightToLeft: options.rightToLeft,
      },
      ...(categories.size > 0
        ? [
            {
              name: labels.categoriesSheet,
              widths: [
                24,
                ...monthKeys.map(() => (options.year !== undefined ? 12 : 13)),
                14,
              ],
              rows: byMonthSheet,
              // The headings and the category names stay in view.
              frozenRows: 1,
              frozenColumns: 1,
              rightToLeft: options.rightToLeft,
            },
          ]
        : []),
      {
        name: labels.entriesSheet,
        widths: [
          13,
          32,
          22,
          15,
          15,
          ...(hasTransfers ? [15] : []),
          ...(hasCorrections ? [20] : []),
          12,
          16,
          40,
        ],
        rows: ledger,
        frozenRows: 1,
        filter: `A1:${columnName(ledgerHeadings.length - 1)}${ledger.length}`,
        rightToLeft: options.rightToLeft,
      },
    ],
  };
};
