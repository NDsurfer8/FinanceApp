// The currency chosen in the app, for text written away from the screens
// (notifications). CurrencyProvider sets it whenever it changes. Kept apart
// from utils/currency, with nothing from the phone, so the services that
// write notifications can be tested on their own.

let active = { code: "USD", locale: "en-US" };

export const setActiveCurrency = (code: string, locale: string) => {
  active = { code, locale };
};

/** An amount in the app's chosen currency, written as the screens write it. */
export const formatMoney = (amount: number): string => {
  const digits = active.code === "JPY" ? 0 : 2;
  try {
    return new Intl.NumberFormat(active.locale, {
      style: "currency",
      currency: active.code,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${active.code}`;
  }
};
