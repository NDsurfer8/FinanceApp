// The budget's currency (README §2.1, D11): it belongs to the budget, not
// to the phone, so partners always see the same unit. Changing it relabels
// amounts; it never converts them. No device APIs here, so it can be
// tested (and used by the plan, savingsPlan.ts).

/** An ISO 4217 code as the app stores it ("USD", "JPY", "KWD"). */
export const isCurrencyCode = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Z]{3}$/.test(value);

/** A stored currency kept as it is when it is a code, else left out (null). */
export const cleanCurrency = (value: unknown): string | null => (isCurrencyCode(value) ? value : null);

/**
 * The currency to show and round in: the budget's, once it has one; the
 * phone's only before that (a new budget, or one made before the currency
 * was kept with it).
 */
export const budgetCurrency = (plan: { currency?: unknown } | null | undefined, phoneCurrency: string): string =>
  isCurrencyCode(plan?.currency) ? plan!.currency : phoneCurrency;
