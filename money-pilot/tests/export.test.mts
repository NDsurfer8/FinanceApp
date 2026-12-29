// The spreadsheet export. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildExport, exportYears } from "../src/services/exportData";
import { buildWorkbook } from "../src/services/xlsx";

const noon = (year: number, month: number, day: number) =>
  new Date(year, month, day, 12).getTime();
let nextId = 1;
const entry = (type: string, amount: number, date: number, extra: any = {}) => ({
  id: `e${nextId++}`,
  type,
  amount,
  date,
  description: type === "income" ? "Paycheck" : "Thing",
  category: type === "income" ? "Salary" : "Food",
  createdAt: date,
  ...extra,
});
const labels: any = new Proxy(
  {
    period: (from: string, to: string) => `${from} – ${to}`,
    categoryName: (stored: string) => stored,
    formatDay: (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10),
    monthName: (timestamp: number) => `M${new Date(timestamp).getMonth() + 1}`,
  },
  { get: (target: any, key: string) => target[key] ?? key }
);
const options = (year?: number) => ({
  labels,
  currencySymbol: "$",
  now: noon(2026, 11, 9),
  year,
});
const txs = [
  entry("income", 3000, noon(2025, 10, 1)),
  entry("expense", 400, noon(2025, 10, 5), { category: "Rent" }),
  entry("income", 3000, noon(2026, 0, 1)),
  entry("income", 250, noon(2026, 2, 3), { description: "Side job" }),
  entry("expense", 120, noon(2026, 0, 9)),
  entry("expense", 80.5, noon(2026, 2, 9)),
  entry("expense", 900, noon(2026, 2, 1), { category: "Rent" }),
  entry("expense", 150, noon(2026, 2, 20), { isAdjustment: true, category: "Other Expenses", description: "Spending not tracked" }),
];
const valueOf = (cell: any) => (cell && typeof cell === "object" ? cell.value : cell);
const rowStarting = (rows: any[][], first: string) =>
  rows.find((row) => valueOf(row[0]) === first)!.map(valueOf);

test("the years on offer, newest first", () => {
  assert.deepEqual(exportYears(txs, [], noon(2026, 11, 9)), [2026, 2025]);
  assert.deepEqual(exportYears([], [], noon(2026, 11, 9)), []);
});

test("one year: only its entries, all twelve months, corrections kept apart", () => {
  const book = buildExport(txs, [], options(2026))!;
  const [summary, byMonth, ledger] = book.sheets;
  assert.equal(valueOf(summary.rows[0][0]), "title 2026");
  // Nothing from 2025 in the ledger.
  assert.equal(ledger.rows.length - 1, 6);
  // By month: twelve rows and a total. Income and expenses leave the
  // correction out, and so does Left, each month's result (D12); the
  // correction has its own column.
  const header = summary.rows.findIndex((row) => valueOf(row[0]) === "month");
  const months = summary.rows.slice(header + 1, header + 13);
  assert.equal(months.length, 12);
  assert.deepEqual(months[2].map(valueOf).slice(1), [250, 980.5, -150, -730.5]);
  const total = summary.rows[header + 13].map(valueOf);
  assert.deepEqual(total, ["total", 3250, 1100.5, -150, 2149.5]);
  // Income by source, and spending by category without the correction.
  assert.deepEqual(rowStarting(summary.rows, "Paycheck").slice(0, 2), ["Paycheck", 3000]);
  assert.deepEqual(rowStarting(summary.rows, "Side job").slice(0, 2), ["Side job", 250]);
  assert.deepEqual(rowStarting(summary.rows, "Rent").slice(0, 2), ["Rent", 900]);
  assert.deepEqual(rowStarting(summary.rows, "Food").slice(0, 2), ["Food", 200.5]);
  assert.ok(!summary.rows.some((row) => valueOf(row[0]) === "Other Expenses"));
  // Categories by month: twelve month columns and a total that adds up.
  assert.equal(byMonth.rows[0].length, 14);
  assert.deepEqual(rowStarting(byMonth.rows, "Food").slice(1, 4), [120, 0, 80.5]);
  assert.equal(rowStarting(byMonth.rows, "Food")[13], 200.5);
  assert.equal(rowStarting(byMonth.rows, "total")[13], 1100.5);
  // The correction's ledger row says what it is.
  assert.ok(ledger.rows.some((row) => valueOf(row[2]) === "corrections"));
});

test("all years, an empty year, and a file that can be written", () => {
  const all = buildExport(txs, [], options())!;
  assert.equal(all.sheets[2].rows.length - 1, 8);
  assert.equal(valueOf(all.sheets[0].rows[0][0]), "title");
  assert.equal(buildExport(txs, [], options(2019)), null);
  // No corrections: no corrections column.
  const clean = buildExport(txs.filter((tx) => !tx.isAdjustment), [], options(2026))!;
  const header = clean.sheets[0].rows.find((row) => valueOf(row[0]) === "month")!;
  assert.equal(header.length, 4);
  for (const book of [all, clean, buildExport(txs, [], options(2026))!]) {
    const bytes = buildWorkbook(book);
    assert.ok(bytes.length > 1000);
    assert.equal(String.fromCharCode(bytes[0], bytes[1]), "PK");
  }
});

// --- A realistic budget over three years ---------------------------------
import { entriesToExport } from "../src/services/exportData";
import { AWKWARD_TEXT, SAMPLE_NOW, buildSample } from "./exportSample.mts";
import { isAutoPaid, isOccurrence } from "../src/services/recurring";

const sample = buildSample();
const sampleBook = (year?: number) =>
  buildExport(sample.transactions, sample.recurring, {
    labels,
    currencySymbol: "$",
    now: SAMPLE_NOW,
    year,
  })!;
const cents = (value: number) => Math.round(value * 100);
const columnIndex = (letters: string) =>
  [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;

/** Works out a sheet's formulas from its cells and compares the stored values. */
const checkFormulas = (rows: any[][]) => {
  let checked = 0;
  const at = (ref: string) => {
    const [, letters, digits] = /^\$?([A-Z]+)\$?(\d+)$/.exec(ref)!;
    return Number(valueOf(rows[Number(digits) - 1]?.[columnIndex(letters)]) || 0);
  };
  rows.forEach((row) =>
    row.forEach((cell) => {
      if (!cell || typeof cell !== "object" || !cell.formula) return;
      const formula: string = cell.formula;
      let expected: number;
      const sum = /^SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/.exec(formula);
      const share = /^IF\((B\$\d+)=0,0,(B\d+)\/B\$\d+\)$/.exec(formula);
      if (sum) {
        expected = 0;
        for (let r = Number(sum[2]); r <= Number(sum[4]); r++) {
          for (let c = columnIndex(sum[1]); c <= columnIndex(sum[3]); c++) {
            expected += cents(Number(valueOf(rows[r - 1]?.[c]) || 0));
          }
        }
        assert.equal(cents(cell.value), expected, formula);
      } else if (share) {
        expected = at(share[1]) === 0 ? 0 : at(share[2]) / at(share[1]);
        assert.ok(Math.abs(cell.value - expected) < 1e-12, formula);
      } else {
        const terms = formula.match(/[+-]?[A-Z]+\d+/g)!;
        assert.equal(terms.join(""), formula, `unknown formula ${formula}`);
        expected = terms.reduce(
          (total, term) =>
            total + (term.startsWith("-") ? -1 : 1) * cents(at(term.replace(/^[+-]/, ""))),
          0
        );
        assert.equal(cents(cell.value), expected, formula);
      }
      checked++;
    })
  );
  return checked;
};

/** Income, expenses, corrections and net from the summary's total row. */
const totalsOf = (book: any) => {
  const rows = book.sheets[0].rows;
  const header = rows.findIndex((row: any[]) => valueOf(row[0]) === "month");
  const end = rows.findIndex(
    (row: any[], index: number) => index > header && valueOf(row[0]) === "total"
  );
  const head = rows[header].map(valueOf);
  const total = rows[end].map(valueOf);
  const pick = (name: string) =>
    head.includes(name) ? cents(total[head.indexOf(name)]) : 0;
  return {
    head,
    months: rows.slice(header + 1, end),
    income: pick("income"),
    expenses: pick("expenses"),
    corrections: pick("corrections"),
    left: pick("left"),
  };
};
/** The same three figures added up from the ledger's own columns. */
const ledgerSums = (book: any) => {
  const ledger = book.sheets[book.sheets.length - 1].rows;
  const head = ledger[0].map(valueOf);
  const sum = (name: string) =>
    head.includes(name)
      ? ledger
          .slice(1)
          .reduce(
            (total: number, row: any[]) =>
              total + cents(Number(valueOf(row[head.indexOf(name)]) || 0)),
            0
          )
      : 0;
  return {
    income: sum("income"),
    expenses: sum("expenses"),
    corrections: sum("corrections"),
  };
};

test("only what has happened is exported", () => {
  const entries = entriesToExport(sample.transactions, sample.recurring, SAMPLE_NOW);
  const named = (name: string) => entries.filter((entry) => entry.description === name);
  // Nothing dated after today, saved or worked out.
  assert.ok(entries.every((entry) => entry.date <= SAMPLE_NOW));
  assert.equal(named("Holiday flights").length, 0);
  assert.equal(named("Bonus").length, 0);
  // Bills worked out from a template count only on autopay.
  assert.ok(
    entries.every(
      (entry) =>
        entry.type !== "expense" || !isOccurrence(entry) || isAutoPaid(entry, SAMPLE_NOW)
    )
  );
  // Electricity: the months ticked as paid, 10 in 2025 and 10 in 2026.
  const power = named("Electricity");
  assert.equal(power.length, 20);
  assert.ok(power.every((entry) => !isOccurrence(entry)));
  // Rent on autopay: every month from January 2025 to December 2026.
  assert.equal(named("Rent").filter((entry) => entry.date > noon(2024, 11, 31)).length, 24);
  // Yearly insurance twice; the gym until it ended; the switched-off plan never.
  assert.equal(named("Car insurance").length, 2);
  assert.equal(named("Gym").length, 6);
  assert.equal(named("Old streaming plan").length, 0);
  // Pay every two weeks from 3 Jan 2025; the last one before today is 4 Dec 2026.
  const pay = named("Paycheck").filter((entry) => entry.date > noon(2024, 11, 31));
  assert.equal(pay.length, 51);
  assert.equal(new Date(pay[pay.length - 1].date).toDateString(), new Date(2026, 11, 4).toDateString());
});

test("totals reconcile: months, entries, corrections, years", () => {
  assert.deepEqual(exportYears(sample.transactions, sample.recurring, SAMPLE_NOW), [2026, 2025, 2024]);
  const all = sampleBook();
  const years = [2024, 2025, 2026].map((year) => sampleBook(year));
  let formulas = 0;
  for (const book of [all, ...years]) {
    book.sheets.forEach((sheet) => (formulas += checkFormulas(sheet.rows)));
    const totals = totalsOf(book);
    // The summary agrees with the ledger, column by column.
    assert.deepEqual(
      { income: totals.income, expenses: totals.expenses, corrections: totals.corrections },
      ledgerSums(book)
    );
    // Left (D12): each ended month's result, income less expenses (the
    // sample has no older card balance); this month's plan, marked
    // "planned". The total adds them (no rollover counted from earlier
    // months here, so it is the column's sum).
    const leftAt = totals.head.indexOf("left");
    for (const row of totals.months) {
      if (row.length > totals.head.length) {
        assert.equal(valueOf(row[row.length - 1]), "planned");
        continue;
      }
      assert.equal(cents(valueOf(row[leftAt])), cents(valueOf(row[1])) - cents(valueOf(row[2])));
    }
    assert.equal(
      totals.left,
      totals.months.reduce((sum: number, row: any[]) => sum + cents(valueOf(row[leftAt])), 0)
    );
    // Income by source and spending by category each add up to the total.
    const rows = book.sheets[0].rows;
    const tableTotal = (title: string) => {
      const start = rows.findIndex((row) => valueOf(row[0]) === title);
      const end = rows.findIndex((row, index) => index > start && valueOf(row[0]) === "total");
      return cents(valueOf(rows[end][1]));
    };
    assert.equal(tableTotal("bySource"), totals.income);
    assert.equal(tableTotal("byCategory"), totals.expenses);
    // The month-by-month sheet ends on the same expenses, month for month.
    const grid = book.sheets[1].rows;
    const last = grid[grid.length - 1].map(valueOf);
    assert.equal(cents(last[last.length - 1]), totals.expenses);
    assert.deepEqual(
      last.slice(1, -1).map(cents),
      totals.months.map((row: any[]) => cents(valueOf(row[2])))
    );
  }
  assert.ok(formulas > 200);
  // The three years together are the all-years file.
  const whole = totalsOf(all);
  for (const key of ["income", "expenses", "corrections", "left"] as const) {
    assert.equal(
      years.reduce((sum, book) => sum + totalsOf(book)[key], 0),
      whole[key],
      key
    );
  }
  // And against figures worked out separately from the sample itself.
  const y2025 = totalsOf(years[1]);
  assert.equal(y2025.corrections, -15000);
  assert.equal(totalsOf(years[2]).corrections, 8000);
  assert.equal(totalsOf(years[0]).corrections, 0);
  assert.equal(y2025.income, 26 * 161245 + 12999 + 40000);
  assert.equal(totalsOf(years[0]).income, 560000);
  assert.equal(totalsOf(years[0]).expenses, 140000 * 2 + 6137 + 4820);
});

test("empty months are shown, and each month says its year", () => {
  // 2024 on its own: twelve rows, most of them empty.
  const y2024 = totalsOf(sampleBook(2024));
  assert.equal(y2024.months.length, 12);
  assert.equal(y2024.months.filter((row: any[]) => valueOf(row[1]) === 0 && valueOf(row[2]) === 0).length, 9);
  // No corrections that year, so no corrections column anywhere.
  assert.ok(!sampleBook(2024).sheets.some((sheet) => sheet.rows[0].some((cell) => valueOf(cell) === "corrections")));
  // Everything: March 2024 to December 2026 without a gap.
  const all = sampleBook();
  assert.equal(totalsOf(all).months.length, 34);
  assert.ok(totalsOf(all).months.every((row: any[]) => row[0].style === "month"));
  const headings = all.sheets[1].rows[0].map(valueOf);
  assert.equal(headings.length, 36);
  assert.equal(headings[1], "M3 2024");
  assert.equal(headings[11], "M1 2025");
  assert.equal(headings[34], "M12 2026");
  assert.equal(new Set(headings).size, headings.length);
  // One year: plain month names.
  assert.equal(valueOf(sampleBook(2026).sheets[1].rows[0][1]), "M1");
});

/** The parts of a written workbook, by path (it is a zip without compression). */
const unpack = (bytes: Uint8Array) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts = new Map<string, string>();
  let offset = 0;
  while (view.getUint32(offset, true) === 0x04034b50) {
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const start = offset + 30 + nameLength;
    const decoder = new TextDecoder("utf-8", { fatal: true });
    parts.set(
      decoder.decode(bytes.subarray(offset + 30, start)),
      decoder.decode(bytes.subarray(start, start + size))
    );
    offset = start + size;
  }
  return parts;
};

test("the written file: text stays text, headers freeze, entries filter", () => {
  const book = sampleBook(2026);
  const parts = unpack(buildWorkbook(book));
  const strings = parts.get("xl/sharedStrings.xml")!;
  const sheets = [1, 2, 3].map((n) => parts.get(`xl/worksheets/sheet${n}.xml`)!);
  // Whatever someone typed is a text cell; the only formulas are our own.
  const formulas = sheets.flatMap((xml) => [...xml.matchAll(/<f>([^<]*)<\/f>/g)].map((m) => m[1]));
  assert.ok(formulas.length > 0);
  assert.ok(formulas.every((formula) => /^(SUM\([A-Z]+\d+:[A-Z]+\d+\)|IF\(B\$\d+=0,0,B\d+\/B\$\d+\)|B\d+-C\d+(\+D\d+)?)$/.test(formula)));
  assert.ok(strings.includes("<t xml:space=\"preserve\">=SUM(A1:A9)</t>"));
  assert.ok(strings.includes("<t xml:space=\"preserve\">-cmd|' /C calc'!A0</t>"));
  assert.ok(strings.includes("Café &amp; &lt;Bar&gt; &quot;Luna&quot;"));
  assert.ok(strings.includes("<t xml:space=\"preserve\">  two leading spaces</t>"));
  assert.ok(strings.includes("Sushi 🍣 night"));
  assert.ok(strings.includes("broken  emoji"));
  assert.ok(strings.includes("tab\therebell"));
  assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(strings));
  // Every awkward description is in the ledger as itself.
  const ledger = book.sheets[2].rows.map((row) => valueOf(row[1]));
  for (const text of AWKWARD_TEXT) assert.ok(ledger.includes(text), text);
  // Formats: currency with red negatives, dates, month and year, percent.
  const styles = parts.get("xl/styles.xml")!;
  assert.ok(styles.includes('formatCode="&quot;$&quot;#,##0.00;[Red]-&quot;$&quot;#,##0.00"'));
  assert.ok(styles.includes('formatCode="mmm yyyy"'));
  assert.ok(styles.includes('numFmtId="14"') && styles.includes('numFmtId="10"'));
  // Frozen headings; the ledger can be sorted and filtered over all its rows.
  assert.ok(!sheets[0].includes("<pane"));
  assert.ok(sheets[1].includes('<pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/>'));
  assert.ok(sheets[2].includes('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'));
  assert.ok(sheets[2].includes(`<autoFilter ref="A1:I${book.sheets[2].rows.length}"/>`));
  // A width for every column in use.
  book.sheets.forEach((sheet) =>
    assert.ok(sheet.widths.length >= Math.max(...sheet.rows.map((row) => row.length)), sheet.name)
  );
});
