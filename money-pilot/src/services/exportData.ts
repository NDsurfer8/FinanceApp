// Turns the budget into a workbook for a yearly look at the household's
// money: a summary sheet (totals by month, income by source, spending by
// category), the categories laid out month by month, and a ledger with one
// row per entry. No React here, so the figures can be checked on their own.
import { summarizeMonth, toCents, isRefund } from "./monthSummary";
import { moneyDigits } from "../utils/money";
import {
  isAutoPaid,
  isExpectedIncome,
  isOccurrence,
  periodDays,
  semiDaysOf,
} from "./recurring";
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
  net: string;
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
  transactions: any[],
  recurringTransactions: any[],
  now: number = Date.now()
): any[] => {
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

  const rows: any[] = [];
  for (let month = first; month <= last; month++) {
    const { income, expenses } = summarizeMonth(
      transactions,
      recurringTransactions,
      Math.floor(month / 12),
      month % 12
    );
    rows.push(
      // Income that has arrived; pay still expected is not a record yet.
      ...income.filter((tx) => tx.date < tomorrow && !isExpectedIncome(tx, today)),
      ...expenses.filter(
        (tx) => tx.date < tomorrow && (!isOccurrence(tx) || isAutoPaid(tx, now))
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
  transactions: any[],
  recurringTransactions: any[],
  options: ExportOptions
): Workbook | null => {
  const { labels } = options;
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
  type MonthSums = { income: number; expenses: number; corrections: number };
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
    const month = months.get(key) || { income: 0, expenses: 0, corrections: 0 };
    months.set(key, month);
    const amount = centsOf(entry);
    if (entry.isAdjustment) {
      month.corrections += correctionOf(entry);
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
      months.set(key, { income: 0, expenses: 0, corrections: 0 });
    }
  }
  const monthKeys = [...months.keys()].sort((a, b) => a - b);
  const hasCorrections = entries.some((entry) => entry.isAdjustment);

  // --- Ledger: one row per entry -----------------------------------------
  // Its Income, Expenses and Balance corrections columns add up to the
  // totals on the summary sheet.
  const ledgerHeadings: Cell[] = [
    { value: labels.date, style: "header" },
    { value: labels.description, style: "header" },
    { value: labels.category, style: "header" },
    { value: labels.income, style: "headerRight" },
    { value: labels.expenses, style: "headerRight" },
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
      // A refund is spending reversed, as on the summary: a minus amount
      // in its category's Expenses, not income.
      const refund = isRefund(entry);
      const isIncome = entry.type === "income" && !refund;
      const category = entry.category ? labels.categoryName(entry.category) : "";
      const amount: Cell = { value: amountOf(entry), style: "money" };
      return [
        { value: excelDay(entry.date), style: "date" },
        String(entry.description || category || ""),
        // Income has no category in the app; the column says what it is.
        // A balance correction is neither, and is named as such.
        isCorrection ? labels.corrections : isIncome ? labels.income : category,
        !isCorrection && isIncome ? amount : null,
        !isCorrection && !isIncome
          ? refund
            ? ({ value: -amountOf(entry), style: "money" } as Cell)
            : amount
          : null,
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
      ...(hasCorrections
        ? [{ value: labels.corrections, style: "headerRight" as const }]
        : []),
      { value: labels.net, style: "headerRight" },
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
    const net = month.income - month.expenses + month.corrections;
    summary.push([
      { value: excelDay(key), style: "month" },
      { value: money(month.income), style: "money" },
      { value: money(month.expenses), style: "money" },
      ...(hasCorrections
        ? [{ value: money(month.corrections), style: "money" as const }]
        : []),
      {
        value: money(net),
        style: "money",
        formula: hasCorrections ? `B${row}-C${row}+D${row}` : `B${row}-C${row}`,
      },
    ]);
  });
  const sumOver = (pick: (month: MonthSums) => number) =>
    monthKeys.reduce((sum, key) => sum + pick(months.get(key)!), 0);
  const totalIncome = sumOver((month) => month.income);
  const totalExpenses = sumOver((month) => month.expenses);
  const totalCorrections = sumOver((month) => month.corrections);
  summary.push(
    totalRow(firstMonthRow, summary.length, [
      totalIncome,
      totalExpenses,
      ...(hasCorrections ? [totalCorrections] : []),
      totalIncome - totalExpenses + totalCorrections,
    ])
  );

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
  const totalColumn = columnName(monthKeys.length + 1);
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
        widths: [26, 18, 18, 20, 18],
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
