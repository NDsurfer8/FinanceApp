// The currency chosen in the app, for sums and for text written away from
// the screens (notifications). CurrencyProvider sets it whenever it
// changes. Kept apart from utils/currency, with nothing from the phone, so
// the money sums can be tested on their own.

// Each currency's smallest unit (ISO 4217): no decimals for yen or won,
// three for the dinars below, two for the rest. Sums are rounded to it and
// amounts are shown with it, so what is shown always adds up.
const NO_DECIMALS = new Set([
  "JPY", "KRW", "HUF", "CLP", "COP", "LBP", "UGX", "XOF", "XAF",
]);
const THREE_DECIMALS = new Set(["KWD", "BHD", "OMR", "JOD", "TND", "LYD"]);

/** How many decimals a currency's amounts have. */
export const minorDigitsOf = (code: string): number =>
  NO_DECIMALS.has(code) ? 0 : THREE_DECIMALS.has(code) ? 3 : 2;

let active = { code: "USD", locale: "en-US", digits: 2 };

export const setActiveCurrency = (code: string, locale: string) => {
  active = { code, locale, digits: minorDigitsOf(code) };
};

/** Decimals of the app's chosen currency. */
export const moneyDigits = () => active.digits;

/**
 * An amount rounded to the chosen currency's smallest unit, the way it is
 * written: half a unit away from zero (as Intl formats it; plain
 * Math.round(9.995 * 100) reads 999.4999… and gives 9.99). Never -0, which
 * would show as "-$0.00".
 */
export const roundMoney = (value: number) => {
  const factor = 10 ** active.digits;
  return (
    (Math.sign(value) *
      Math.round(Number((Math.abs(value) * factor).toFixed(6)))) /
      factor || 0
  );
};

/** An amount in the app's chosen currency, written as the screens write it. */
export const formatMoney = (amount: number): string => {
  try {
    return new Intl.NumberFormat(active.locale, {
      style: "currency",
      currency: active.code,
      minimumFractionDigits: active.digits,
      maximumFractionDigits: active.digits,
    }).format(amount);
  } catch {
    return `${amount.toFixed(active.digits)} ${active.code}`;
  }
};

/**
 * An amount in whole units, for tight spaces such as a calendar day:
 * "$43" for 42.50. Never used where amounts are added up by the reader.
 */
export const formatMoneyShort = (amount: number): string => {
  try {
    return new Intl.NumberFormat(active.locale, {
      style: "currency",
      currency: active.code,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${Math.round(amount)} ${active.code}`;
  }
};
