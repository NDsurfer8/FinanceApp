/**
 * What is typed or pasted into an amount field, cleaned to a plain number
 * string ("1234.56"). A comma is the decimal mark when it is the only mark
 * ("12,50" on a keypad that has a comma); with both a comma and a point,
 * the commas are thousands separators ("1,234.56"). Only the first decimal
 * mark is kept, and nothing but digits.
 */
export const cleanTypedAmount = (value: string): string => {
  let text = String(value ?? "").replace(/\s/g, "");
  text = text.includes(".") && text.includes(",")
    ? text.replace(/,/g, "")
    : text.replace(/,/g, ".");
  text = text.replace(/[^0-9.]/g, "");
  const point = text.indexOf(".");
  return point < 0
    ? text
    : text.slice(0, point + 1) + text.slice(point + 1).replace(/\./g, "");
};
