// Amount fields show thousands grouped as they are typed ("1,234.50"),
// in the phone's own marks, the ones its number keypad types. The field's
// state keeps the plain number ("1234.50"); these turn one into the other.
import { getLocales } from "expo-localization";
import { moneyDigits } from "./money";
import { TypingMarks, groupTyped, readTypedAmount, ungroupTyped } from "./typedAmount";

let marks: TypingMarks | null = null;

/** The phone's marks for thousands and decimals (read once). */
export const typingMarks = (): TypingMarks => {
  if (marks) return marks;
  try {
    const locale = getLocales()[0];
    const decimal = locale?.decimalSeparator || ".";
    const group = locale?.digitGroupingSeparator || (decimal === "," ? "." : ",");
    marks = group !== decimal ? { group, decimal } : { group: ",", decimal: "." };
  } catch {
    marks = { group: ",", decimal: "." };
  }
  return marks;
};

/** A plain amount or sum as the field shows it: "1234.5" → "1,234.5". */
export const showTyped = (raw: string) => groupTyped(raw, typingMarks());

/** A sum field's text back to plain text, operators kept. */
export const unshowTyped = (shown: string) => ungroupTyped(shown, typingMarks());

/** One amount field's text back to a plain number string. */
export const readTyped = (shown: string) => readTypedAmount(shown, typingMarks(), moneyDigits());
