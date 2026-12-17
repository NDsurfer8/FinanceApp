// A small writer for Excel workbooks (.xlsx), enough for the budget export:
// several sheets, a handful of fixed styles, dates, money and formulas. The
// result opens in Excel, Numbers and Google Sheets. No React and no native
// code here, so it can be tested on its own.
import { moneyDigits } from "../utils/money";

export type CellStyle =
  | "title"
  | "muted"
  | "section"
  | "header"
  | "headerRight"
  | "date"
  | "month"
  | "money"
  | "percent"
  | "totalLabel"
  | "totalMoney";

export type Cell =
  | null
  | string
  | number
  | {
      /** Text, or a number. For a formula, the value it works out to. */
      value: string | number;
      style?: CellStyle;
      /** A formula without the leading "=", such as "SUM(B2:B9)". */
      formula?: string;
    };

export interface Sheet {
  name: string;
  /** Column widths, in characters. */
  widths: number[];
  rows: Cell[][];
  /** Keeps the first rows in view while scrolling. */
  frozenRows?: number;
  /** Keeps the first columns in view while scrolling sideways. */
  frozenColumns?: number;
  /** Adds sort and filter buttons to a table, e.g. "A1:G40". */
  filter?: string;
  /** Lays the sheet out right to left (Arabic). */
  rightToLeft?: boolean;
}

export interface Workbook {
  sheets: Sheet[];
  /** Shown before amounts, e.g. "$". */
  currencySymbol: string;
  /** True when the symbol belongs after the amount, e.g. "10,00 €". */
  symbolAfter?: boolean;
}

const STYLE_INDEX: Record<CellStyle, number> = {
  title: 1,
  muted: 2,
  section: 3,
  header: 4,
  headerRight: 5,
  date: 6,
  month: 7,
  money: 8,
  percent: 9,
  totalLabel: 10,
  totalMoney: 11,
};

// The most a single cell may hold in Excel.
const MAX_TEXT = 32767;

// Anything typed by the person is written as plain text (never as a
// formula), without the characters a workbook may not contain: control
// characters, halves of a broken emoji, and two reserved code points.
const escapeXml = (text: string) =>
  text
    .slice(0, MAX_TEXT)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(
      /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g,
      ""
    )
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** "A", "B", … "Z", "AA" for a column counted from zero. */
export const columnName = (index: number): string => {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
};

/**
 * The number Excel stores for a calendar day. Built from the day as the
 * person sees it on their phone, so the sheet shows the same date whatever
 * time zone it is opened in.
 */
export const excelDay = (timestamp: number): number => {
  const date = new Date(timestamp);
  return (
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000 +
    25569
  );
};

/** Sheet names may not be long or hold certain characters. */
const sheetName = (name: string, fallback: string) =>
  name.replace(/[\[\]:*?\/\\]/g, " ").trim().slice(0, 31) || fallback;

const moneyFormat = (symbol: string, after: boolean) => {
  const quoted = symbol ? `"${symbol.replace(/"/g, "")}"` : "";
  // The currency's own decimals (README §2.1): none for yen, three for
  // dinars, two for the rest.
  const digits = moneyDigits();
  const amount = digits > 0 ? `#,##0.${"0".repeat(digits)}` : "#,##0";
  const positive = after ? `${amount}${quoted && ` ${quoted}`}` : `${quoted}${amount}`;
  return `${positive};[Red]-${positive}`;
};

const stylesXml = (book: Workbook) => {
  const money = escapeXml(
    moneyFormat(book.currencySymbol, Boolean(book.symbolAfter))
  );
  const xf = (
    font: number,
    fill: number,
    border: number,
    numFmt: number,
    align = ""
  ) =>
    `<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"` +
    ` applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1"` +
    (align
      ? ` applyAlignment="1"><alignment horizontal="${align}"/></xf>`
      : "/>");

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<numFmts count="2">` +
    `<numFmt numFmtId="164" formatCode="${money}"/>` +
    `<numFmt numFmtId="165" formatCode="mmm yyyy"/>` +
    `</numFmts>` +
    `<fonts count="5">` +
    `<font><sz val="11"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="18"/><color rgb="FF0B8361"/><name val="Calibri"/></font>` +
    `<font><sz val="11"/><color rgb="FF6B7280"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="3">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF0E8D6B"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="2">` +
    `<border><left/><right/><top/><bottom/><diagonal/></border>` +
    `<border><left/><right/><top style="thin"><color rgb="FF2A2440"/></top><bottom/><diagonal/></border>` +
    `</borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="12">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    xf(1, 0, 0, 0) + // title
    xf(2, 0, 0, 0) + // muted
    xf(3, 0, 0, 0) + // section
    xf(4, 2, 0, 0) + // header
    xf(4, 2, 0, 0, "right") + // headerRight
    xf(0, 0, 0, 14, "left") + // date
    xf(0, 0, 0, 165, "left") + // month
    xf(0, 0, 0, 164) + // money
    xf(0, 0, 0, 10) + // percent
    xf(3, 0, 1, 0) + // totalLabel
    xf(3, 0, 1, 164) + // totalMoney
    `</cellXfs>` +
    `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
    `</styleSheet>`
  );
};

const sheetXml = (sheet: Sheet, shared: (text: string) => number) => {
  const rows = sheet.rows
    .map((cells, rowIndex) => {
      const body = cells
        .map((cell, columnIndex) => {
          if (cell === null || cell === "") return "";
          const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
          const value = typeof cell === "object" ? cell.value : cell;
          const style =
            typeof cell === "object" && cell.style
              ? ` s="${STYLE_INDEX[cell.style]}"`
              : "";
          const formula =
            typeof cell === "object" && cell.formula
              ? `<f>${escapeXml(cell.formula)}</f>`
              : "";
          if (typeof value === "number") {
            const number = Number.isFinite(value) ? value : 0;
            return `<c r="${ref}"${style}>${formula}<v>${number}</v></c>`;
          }
          return `<c r="${ref}"${style} t="s"><v>${shared(value)}</v></c>`;
        })
        .join("");
      return body ? `<row r="${rowIndex + 1}">${body}</row>` : "";
    })
    .join("");

  const down = sheet.frozenRows || 0;
  const across = sheet.frozenColumns || 0;
  const frozen =
    down || across
      ? `<pane${across ? ` xSplit="${across}"` : ""}${
          down ? ` ySplit="${down}"` : ""
        } topLeftCell="${columnName(across)}${down + 1}" activePane="${
          down && across ? "bottomRight" : down ? "bottomLeft" : "topRight"
        }" state="frozen"/>`
      : "";

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"${
      sheet.rightToLeft ? ` rightToLeft="1"` : ""
    }>${frozen}</sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="16"/>` +
    `<cols>${sheet.widths
      .map(
        (width, index) =>
          `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`
      )
      .join("")}</cols>` +
    `<sheetData>${rows}</sheetData>` +
    (sheet.filter ? `<autoFilter ref="${sheet.filter}"/>` : "") +
    `</worksheet>`
  );
};

// --- Packing the parts into one file (a zip without compression) ---------

const utf8 = (text: string): Uint8Array => {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 63),
        0x80 | (code & 63)
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 63),
        0x80 | ((code >> 6) & 63),
        0x80 | (code & 63)
      );
    }
  }
  return Uint8Array.from(bytes);
};

let crcTable: Uint32Array | undefined;
const crc32 = (bytes: Uint8Array) => {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const zip = (files: { path: string; text: string }[]): Uint8Array => {
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;

  const header = (size: number) => {
    const bytes = new Uint8Array(size);
    return { bytes, view: new DataView(bytes.buffer) };
  };

  files.forEach((file) => {
    const name = utf8(file.path);
    const data = utf8(file.text);
    const crc = crc32(data);

    const local = header(30);
    local.view.setUint32(0, 0x04034b50, true);
    local.view.setUint16(4, 20, true); // version needed
    local.view.setUint16(6, 0x0800, true); // names are UTF-8
    local.view.setUint16(8, 0, true); // stored, not compressed
    local.view.setUint16(10, 0, true); // time
    local.view.setUint16(12, 0x21, true); // date: 1 Jan 1980
    local.view.setUint32(14, crc, true);
    local.view.setUint32(18, data.length, true);
    local.view.setUint32(22, data.length, true);
    local.view.setUint16(26, name.length, true);
    local.view.setUint16(28, 0, true);

    const central = header(46);
    central.view.setUint32(0, 0x02014b50, true);
    central.view.setUint16(4, 20, true);
    central.view.setUint16(6, 20, true);
    central.view.setUint16(8, 0x0800, true);
    central.view.setUint16(10, 0, true);
    central.view.setUint16(12, 0, true);
    central.view.setUint16(14, 0x21, true);
    central.view.setUint32(16, crc, true);
    central.view.setUint32(20, data.length, true);
    central.view.setUint32(24, data.length, true);
    central.view.setUint16(28, name.length, true);
    central.view.setUint32(42, offset, true);

    parts.push(local.bytes, name, data);
    directory.push(central.bytes, name);
    offset += 30 + name.length + data.length;
  });

  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  const end = header(22);
  end.view.setUint32(0, 0x06054b50, true);
  end.view.setUint16(8, files.length, true);
  end.view.setUint16(10, files.length, true);
  end.view.setUint32(12, directorySize, true);
  end.view.setUint32(16, offset, true);

  const all = [...parts, ...directory, end.bytes];
  const result = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let position = 0;
  all.forEach((part) => {
    result.set(part, position);
    position += part.length;
  });
  return result;
};

/** The bytes of an .xlsx file holding the given sheets. */
export const buildWorkbook = (book: Workbook): Uint8Array => {
  const strings: string[] = [];
  const positions = new Map<string, number>();
  const shared = (text: string) => {
    let index = positions.get(text);
    if (index === undefined) {
      index = strings.length;
      strings.push(text);
      positions.set(text, index);
    }
    return index;
  };

  const sheets = book.sheets.map((sheet, index) => ({
    name: sheetName(sheet.name, `Sheet${index + 1}`),
    xml: sheetXml(sheet, shared),
  }));
  // Two sheets may not share a name.
  sheets.forEach((sheet, index) => {
    const clash = sheets
      .slice(0, index)
      .some((other) => other.name.toLowerCase() === sheet.name.toLowerCase());
    if (clash) sheet.name = `${sheet.name.slice(0, 29)} ${index + 1}`;
  });

  const head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`;
  const pkg = "http://schemas.openxmlformats.org/package/2006";
  const office = "http://schemas.openxmlformats.org/officeDocument/2006";
  const sheetType =
    "application/vnd.openxmlformats-officedocument.spreadsheetml";

  return zip([
    {
      path: "[Content_Types].xml",
      text:
        head +
        `<Types xmlns="${pkg}/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="${sheetType}.sheet.main+xml"/>` +
        sheets
          .map(
            (_, index) =>
              `<Override PartName="/xl/worksheets/sheet${
                index + 1
              }.xml" ContentType="${sheetType}.worksheet+xml"/>`
          )
          .join("") +
        `<Override PartName="/xl/styles.xml" ContentType="${sheetType}.styles+xml"/>` +
        `<Override PartName="/xl/sharedStrings.xml" ContentType="${sheetType}.sharedStrings+xml"/>` +
        `</Types>`,
    },
    {
      path: "_rels/.rels",
      text:
        head +
        `<Relationships xmlns="${pkg}/relationships">` +
        `<Relationship Id="rId1" Type="${office}/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`,
    },
    {
      path: "xl/workbook.xml",
      text:
        head +
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${office}/relationships">` +
        `<bookViews><workbookView/></bookViews>` +
        `<sheets>${sheets
          .map(
            (sheet, index) =>
              `<sheet name="${escapeXml(sheet.name)}" sheetId="${
                index + 1
              }" r:id="rId${index + 1}"/>`
          )
          .join("")}</sheets>` +
        // Formulas are worked out again when the file is opened.
        `<calcPr fullCalcOnLoad="1"/>` +
        `</workbook>`,
    },
    {
      path: "xl/_rels/workbook.xml.rels",
      text:
        head +
        `<Relationships xmlns="${pkg}/relationships">` +
        sheets
          .map(
            (_, index) =>
              `<Relationship Id="rId${
                index + 1
              }" Type="${office}/relationships/worksheet" Target="worksheets/sheet${
                index + 1
              }.xml"/>`
          )
          .join("") +
        `<Relationship Id="rId${
          sheets.length + 1
        }" Type="${office}/relationships/styles" Target="styles.xml"/>` +
        `<Relationship Id="rId${
          sheets.length + 2
        }" Type="${office}/relationships/sharedStrings" Target="sharedStrings.xml"/>` +
        `</Relationships>`,
    },
    ...sheets.map((sheet, index) => ({
      path: `xl/worksheets/sheet${index + 1}.xml`,
      text: sheet.xml,
    })),
    { path: "xl/styles.xml", text: stylesXml(book) },
    {
      path: "xl/sharedStrings.xml",
      text:
        head +
        `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">` +
        strings
          .map((text) => `<si><t xml:space="preserve">${escapeXml(text)}</t></si>`)
          .join("") +
        `</sst>`,
    },
  ]);
};
