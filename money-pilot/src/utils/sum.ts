// Sums typed straight into an amount field: "12.50+3.20", "84÷3", "20×4−5".
import { normalizeNumber } from "./typedAmount";
import { roundMoney } from "./money";

/** Keeps only what an amount or a sum may hold, with one style of operator. */
export const cleanSum = (text: string): string =>
  // Each number's marks are read as on their own (see normalizeNumber):
  // "1,234.56+10" and "12,50+3" both come out right. While typing, a
  // trailing mark is kept so "12," can become "12,50".
  text
    .replace(/[0-9][0-9.,]*/g, (number) =>
      /[.,]$/.test(number)
        ? normalizeNumber(number.slice(0, -1)) + "."
        : normalizeNumber(number)
    )
    .replace(/[*x]/gi, "×")
    .replace(/\//g, "÷")
    .replace(/-/g, "−")
    .replace(/[^0-9.+−×÷]/g, "")
    // A sum starts with a number, and operators never sit side by side:
    // the later one replaces the earlier.
    .replace(/^[+−×÷]+/, "")
    .replace(/[+−×÷]+([+−×÷])/g, "$1");

/** True when the text is a sum, not just a number. */
export const isSum = (text: string): boolean => /[+−×÷]/.test(text);

/**
 * What a sum comes to, rounded to cents. An operator left hanging at the
 * end is ignored, so the total follows along while typing. Null when the
 * text is not a sum that can be worked out.
 */
export const evaluateSum = (text: string): number | null => {
  const tokens = cleanSum(text)
    .replace(/[+−×÷]$/, "")
    .split(/([+−×÷])/)
    .filter((part) => part !== "");
  if (tokens.length === 0) return null;

  // Multiply and divide first, then add and subtract, left to right.
  const terms: number[] = [];
  const signs: number[] = [];
  let pending = "+";
  for (let i = 0; i < tokens.length; i += 2) {
    const value = Number(tokens[i]);
    if (tokens[i] === "." || !Number.isFinite(value)) return null;
    if (pending === "×") terms[terms.length - 1] *= value;
    else if (pending === "÷") {
      if (value === 0) return null;
      terms[terms.length - 1] /= value;
    } else {
      terms.push(value);
      signs.push(pending === "−" ? -1 : 1);
    }
    pending = tokens[i + 1] || "+";
  }
  const total = terms.reduce((sum, term, i) => sum + signs[i] * term, 0);
  return Number.isFinite(total) ? roundMoney(total) : null;
};
