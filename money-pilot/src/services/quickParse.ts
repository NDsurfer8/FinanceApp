// Reading a quick add on the phone itself, with no round trip to the
// server, when it is something simple that has been entered before:
// "coffee 4.50", "12 lunch", "gas 40, coffee 4.50". No React and no device
// APIs here, so it can be tested.
//
// Only what is certain is handled here. Each part must be a name and one
// amount, and the name must match an earlier entry, whose category and kind
// (expense or income) are then reused. Anything else (a new name, a date,
// "every month", a sentence) is left for the full reading, which is slower
// but understands it.
import type { ParsedEntry } from "./aiEntry";

const AMOUNT = "[$€£¥₹]?\\s?(\\d{1,7}(?:[.,]\\d{1,2})?)\\s?[$€£¥₹]?";
const NAME_FIRST = new RegExp(`^(\\D+?)\\s+${AMOUNT}$`, "u");
const AMOUNT_FIRST = new RegExp(`^${AMOUNT}\\s+(\\D+)$`, "u");

const normal = (value: string) =>
  value.toLowerCase().replace(/\s+/g, " ").trim();

export const quickParse = (
  text: string,
  options: {
    /** Saved entries, any order: the newest with the same name is used. */
    history: any[];
    /** YYYY-MM-DD for the entries. */
    today: string;
    /** Words that say how it was paid ("credit", "debit"), left out of names. */
    ignoreWords?: string[];
  }
): ParsedEntry[] | null => {
  const known = new Map<string, any>();
  for (const tx of options.history) {
    if (!tx || tx.isAdjustment || !tx.description || !tx.category) continue;
    const key = normal(String(tx.description));
    const seen = known.get(key);
    if (!seen || Number(tx.date) > Number(seen.date)) known.set(key, tx);
  }
  if (known.size === 0) return null;

  const ignored = (options.ignoreWords || []).map(normal).filter(Boolean);
  const parts = text
    // A comma between digits is a decimal comma ("4,50"), not a divider.
    .split(/[;\n]+|,(?!\d)/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0 || parts.length > 10) return null;

  const found: ParsedEntry[] = [];
  for (const part of parts) {
    const words = part
      .split(/\s+/)
      .filter((word) => !ignored.includes(normal(word)))
      .join(" ");
    const nameFirst = NAME_FIRST.exec(words);
    const amountFirst = nameFirst ? null : AMOUNT_FIRST.exec(words);
    const name = nameFirst?.[1] ?? amountFirst?.[2];
    const digits = nameFirst?.[2] ?? amountFirst?.[1];
    if (!name || !digits) return null;
    const amount = parseFloat(digits.replace(",", "."));
    const before = known.get(normal(name));
    if (!before || !(amount > 0)) return null;
    found.push({
      type: before.type === "income" ? "income" : "expense",
      amount,
      description: String(before.description),
      category: String(before.category),
      date: options.today,
      repeats: "none",
    });
  }
  return found;
};

/**
 * What was typed, as a start for the full form: the one amount in it and
 * the words around it. With no amount, or more than one, the words are kept
 * and the amount is left to fill in, so nothing typed is thrown away.
 */
export const typedStart = (
  text: string
): { description: string; amount: string } => {
  const clean = text.replace(/\s+/g, " ").trim();
  const numbers = clean.match(/\d+(?:[.,]\d{1,2})?(?!\d)/g) || [];
  if (numbers.length !== 1) return { description: clean, amount: "" };
  const description = clean
    .replace(numbers[0], " ")
    .replace(/[$€£¥₹₽]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, "");
  return { description, amount: numbers[0].replace(",", ".") };
};
