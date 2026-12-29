import { moneyDigits } from "./money";

/**
 * One number as typed or pasted ("1,234.56", "12,50", "1.234", "$ 40"),
 * as a plain number string ("1234.56"). Money has two decimals, so:
 * - with both commas and points, the last mark is the decimal one and the
 *   others separate thousands ("1,234.56", "1.234,56");
 * - one kind of mark used more than once separates thousands ("1,234,567");
 * - one mark with exactly three digits after it separates thousands
 *   ("1,234", "2.450"): no price has three decimals (but "0,125" is a
 *   fraction);
 * - otherwise it is the decimal mark ("12,50", "4.5").
 */
export const normalizeNumber = (value: string): string => {
  const text = String(value ?? "").replace(/[^0-9.,]/g, "");
  const marks = text.match(/[.,]/g) || [];
  if (marks.length === 0) return text;
  const kinds = new Set(marks);
  let decimal: string | null;
  if (kinds.size > 1) {
    decimal = marks[marks.length - 1] ?? null;
  } else if (marks.length > 1) {
    decimal = null;
  } else {
    const at = text.search(/[.,]/);
    const after = text.length - at - 1;
    // "0,125" or ",125" is a fraction, never thousands.
    const whole = text.slice(0, at);
    // Not for a currency that has three decimals (a dinar's "1.235").
    decimal =
      after === 3 && moneyDigits() !== 3 && whole !== "" && !/^0+$/.test(whole)
        ? null
        : marks[0] ?? null;
  }
  let out = "";
  const decimalAt = decimal === null ? -1 : text.lastIndexOf(decimal);
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "." || char === ",") {
      if (i === decimalAt) out += ".";
    } else {
      out += char;
    }
  }
  return out;
};

/** What is typed into an amount field, cleaned to a plain number string. */
export const cleanTypedAmount = (value: string): string => normalizeNumber(value);

/** The phone's own marks for thousands and decimals (what its keypad types). */
export type TypingMarks = { group: string; decimal: string };

// Thin and non-breaking spaces group thousands in French and others; a
// plain space typed or pasted counts the same.
const SPACES = /[\s\u00a0\u202f]/g;
const isSpace = (mark: string) => mark.trim() === "" || /^[\u00a0\u202f]$/.test(mark);

/**
 * An amount field's plain text ("1234.5", or a sum such as "1200+30.5")
 * as it is shown while typing: thousands grouped and the phone's decimal
 * mark, so "1,234.5" (or "1.234,5", "1 234,5").
 */
export const groupTyped = (raw: string, marks: TypingMarks): string =>
  String(raw ?? "").replace(/(\d*)(\.\d*)?/g, (match, whole: string, fraction?: string) =>
    match
      ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, marks.group) +
        (fraction ? marks.decimal + fraction.slice(1) : "")
      : match
  );

/**
 * What is in an amount field, back to its plain text: the grouping marks
 * dropped and the decimal mark made a point. Operators of a sum are kept.
 */
export const ungroupTyped = (shown: string, marks: TypingMarks): string => {
  let text = String(shown ?? "");
  text = isSpace(marks.group) ? text.replace(SPACES, "") : text.split(marks.group).join("");
  if (marks.decimal !== ".") text = text.split(marks.decimal).join(".");
  return text;
};

// Holds the place of a decimal point typed by hand while the grouping
// marks are taken out.
const HELD = "\u0001";

/**
 * A field's new text, after a change, as plain text (points for decimals,
 * no grouping). Typing or deleting one character is read against what the
 * field showed: a "." or "," typed by hand is always the decimal point (a
 * person never types a thousands mark; some Android keypads offer only
 * "." whatever the phone's language), and the field's own grouping marks
 * are dropped. Anything bigger is a paste, and is read as written, either
 * way round ("1,234.56", "12,50"): `pasted` says so.
 */
export const plainFromField = (
  next: string,
  shownBefore: string,
  marks: TypingMarks
): { text: string; pasted: boolean } => {
  const grew = next.length - shownBefore.length;
  if (Math.abs(grew) > 1) return { text: next, pasted: true };
  let text = next;
  if (grew === -1) {
    // Backspace over a thousands mark: the mark comes straight back once
    // the field is grouped again, so it would seem to do nothing. The
    // digit in front of it goes instead, as a person means.
    let at = 0;
    while (at < next.length && shownBefore[at] === next[at]) at++;
    const gone = shownBefore[at];
    const isGroup = gone === marks.group || (isSpace(marks.group) && /[\s\u00a0\u202f]/.test(gone ?? ""));
    if (isGroup && at > 0) text = next.slice(0, at - 1) + next.slice(at);
  }
  if (grew === 1) {
    let at = 0;
    while (at < shownBefore.length && shownBefore[at] === next[at]) at++;
    const typed = next[at];
    if (typed === "." || typed === "," || typed === marks.decimal) {
      text = next.slice(0, at) + HELD + next.slice(at + 1);
    }
  }
  return { text: ungroupTyped(text, marks).split(HELD).join("."), pasted: false };
};

/**
 * One amount typed into a grouped field, as a plain number string: digits
 * and at most one point, with no more decimals than the currency has, and
 * no leading zeros ("0001" is 1). See plainFromField.
 */
export const readTypedAmount = (
  next: string,
  shownBefore: string,
  marks: TypingMarks,
  digits: number
): string => {
  const { text: plain, pasted } = plainFromField(next, shownBefore, marks);
  const text = (pasted ? normalizeNumber(plain) : plain)
    .replace(/[^0-9.]/g, "")
    .replace(/^0+(?=\d)/, "");
  const point = text.indexOf(".");
  if (point === -1) return text;
  if (digits === 0) return text.slice(0, point);
  return text.slice(0, point + 1) + text.slice(point + 1).replace(/\./g, "").slice(0, digits);
};

/**
 * Plain typed text (a number or a sum) with each number held to the
 * currency's decimals and one point: "1.250" is 1.25, never read later as
 * 1,250; "1.5.2" is 1.52. Operators are kept.
 */
export const capDecimals = (plain: string, digits: number): string =>
  String(plain ?? "").replace(/[0-9.]+/g, (number) => {
    const point = number.indexOf(".");
    if (point === -1) return number;
    const whole = number.slice(0, point);
    if (digits === 0) return whole;
    return whole + "." + number.slice(point + 1).replace(/\./g, "").slice(0, digits);
  });
