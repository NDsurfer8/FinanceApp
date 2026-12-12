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
