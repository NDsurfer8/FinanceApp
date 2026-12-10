// Turns the budget into a workbook: a summary sheet (totals by month and by
// category) and a ledger sheet with one row per entry. No React here, so
// the figures can be checked on their own.
import { summarizeMonth, toCents } from "./monthSummary";
import { isAutoPaid, isOccurrence, periodDays } from "./recurring";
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
  weekly: string;
  quarterly: string;
  yearly: string;
  /** A category as the person sees it. */
  categoryName: (stored: string) => string;
  formatDay: (timestamp: number) => string;
}

export interface ExportOptions {
  labels: ExportLabels;
  currencySymbol: string;
  symbolAfter?: boolean;
  rightToLeft?: boolean;
  now?: number;
}

// Far enough back for any real budget, and a guard against a template with
// a mistyped start year producing thousands of empty months.
const MAX_MONTHS = 120;

/**
 * Every entry that has really happened, oldest first: what was saved, bills
 * on autopay whose day has come, and repeating income whose day has come.
 * Bills not yet paid and paychecks not yet received are left out, the same
 * way the app's own totals treat them.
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
  // Through this month, or later if something was saved with a later date.
  const last = Math.max(
    monthNumber(today),
    ...transactions.map((tx) => monthNumber(new Date(Number(tx.date) || now)))
  );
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
      ...income.filter((tx) => !isOccurrence(tx) || tx.date < tomorrow),
      ...expenses.filter((tx) => !isOccurrence(tx) || isAutoPaid(tx, now))
    );
  }
  return rows.sort(
    (a, b) =>
      (a.date || 0) - (b.date || 0) || (a.createdAt || 0) - (b.createdAt || 0)
  );
};

const amountOf = (entry: any) => toCents(Number(entry.amount) || 0);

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
    if (template.frequency === "quarterly") return labels.quarterly;
    if (template.frequency === "yearly") return labels.yearly;
    return labels.monthly;
  };

  // --- Ledger: one row per entry -----------------------------------------
  const ledger: Cell[][] = [
    [
      { value: labels.date, style: "header" },
      { value: labels.description, style: "header" },
      { value: labels.category, style: "header" },
      { value: labels.income, style: "headerRight" },
      { value: labels.expenses, style: "headerRight" },
      { value: labels.paidWith, style: "header" },
      { value: labels.repeats, style: "header" },
      { value: labels.note, style: "header" },
    ],
    ...entries.map((entry): Cell[] => {
      const isIncome = entry.type === "income";
      const category = entry.category ? labels.categoryName(entry.category) : "";
      const money: Cell = { value: amountOf(entry), style: "money" };
      return [
        { value: excelDay(entry.date), style: "date" },
        String(entry.description || category || ""),
        // Income has no category in the app; the column says what it is.
        isIncome ? labels.income : category,
        isIncome ? money : null,
        isIncome ? null : money,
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

  // --- Summary: by month, then by category -------------------------------
  const months = new Map<number, { income: number; expenses: number }>();
  const categories = new Map<string, number>();
  entries.forEach((entry) => {
    const date = new Date(entry.date);
    const key = new Date(date.getFullYear(), date.getMonth(), 1, 12).getTime();
    const month = months.get(key) || { income: 0, expenses: 0 };
    if (entry.type === "income") month.income += amountOf(entry);
    else {
      month.expenses += amountOf(entry);
      // A correction keeps the month's net right, but it is not spending
      // in any category.
      if (entry.isAdjustment) {
        months.set(key, month);
        return;
      }
      const name = labels.categoryName(entry.category || "") || "—";
      categories.set(name, (categories.get(name) || 0) + amountOf(entry));
    }
    months.set(key, month);
  });

  const summary: Cell[][] = [
    [{ value: labels.title, style: "title" }],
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
        value: toCents(value),
        style: "totalMoney",
        formula: `SUM(${columnName(index + 1)}${firstRow}:${columnName(
          index + 1
        )}${lastRow})`,
      })
    ),
  ];

  const monthKeys = [...months.keys()].sort((a, b) => a - b);
  const firstMonthRow = summary.length + 1;
  monthKeys.forEach((key) => {
    const month = months.get(key)!;
    const row = summary.length + 1;
    summary.push([
      { value: excelDay(key), style: "month" },
      { value: toCents(month.income), style: "money" },
      { value: toCents(month.expenses), style: "money" },
      {
        value: toCents(month.income - month.expenses),
        style: "money",
        formula: `B${row}-C${row}`,
      },
    ]);
  });
  const totalIncome = monthKeys.reduce((sum, k) => sum + months.get(k)!.income, 0);
  const totalExpenses = monthKeys.reduce(
    (sum, k) => sum + months.get(k)!.expenses,
    0
  );
  summary.push(
    totalRow(firstMonthRow, summary.length, [
      totalIncome,
      totalExpenses,
      totalIncome - totalExpenses,
    ])
  );

  if (categories.size > 0) {
    summary.push(
      [],
      [{ value: labels.byCategory, style: "section" }],
      [
        { value: labels.category, style: "header" },
        { value: labels.expenses, style: "headerRight" },
        { value: labels.share, style: "headerRight" },
      ]
    );
    const sorted = [...categories.entries()].sort((a, b) => b[1] - a[1]);
    const firstRow = summary.length + 1;
    const totalAt = firstRow + sorted.length;
    sorted.forEach(([name, amount]) => {
      const row = summary.length + 1;
      summary.push([
        name,
        { value: toCents(amount), style: "money" },
        {
          value: totalExpenses > 0 ? amount / totalExpenses : 0,
          style: "percent",
          formula: `IF(B$${totalAt}=0,0,B${row}/B$${totalAt})`,
        },
      ]);
    });
    summary.push(totalRow(firstRow, summary.length, [totalExpenses]));
  }

  return {
    currencySymbol: options.currencySymbol,
    symbolAfter: options.symbolAfter,
    sheets: [
      {
        name: labels.summarySheet,
        widths: [26, 16, 16, 16],
        rows: summary,
        rightToLeft: options.rightToLeft,
      },
      {
        name: labels.entriesSheet,
        widths: [13, 32, 22, 15, 15, 12, 16, 40],
        rows: ledger,
        frozenRows: 1,
        filter: `A1:H${ledger.length}`,
        rightToLeft: options.rightToLeft,
      },
    ],
  };
};
