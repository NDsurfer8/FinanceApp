// Category names that change what an entry means, in every language the
// app has. Entries keep their category as it was shown when saved, so a
// Spanish user's card payment says "Tarjeta de Crédito", and a partner on a
// shared budget may use another language: comparing with today's
// translation alone would miss them. Kept here, rather than read from the
// language files, because only English is loaded at start-up. A test checks
// these against the language files (tests/categoryNames.test.mts).

const CREDIT_CARD = [
  "Credit Card",
  "Tarjeta de Crédito",
  "Carte de Crédit",
  "Kreditkarte",
  "Cartão de Crédito",
  "Кредитная Карта",
  "信用卡",
  "クレジットカード",
  "क्रेडिट कार्ड",
  "بطاقة ائتمان",
];

const REFUND = [
  "Refund",
  "Reembolso",
  "Remboursement",
  "Rückerstattung",
  "Возврат",
  "退款",
  "返金",
  "रिफंड",
  "الاسترداد",
];

const plain = (name: unknown) =>
  String(name ?? "")
    .trim()
    .toLocaleLowerCase();

const matches = (list: string[], name: unknown) => {
  const value = plain(name);
  return value !== "" && list.some((item) => plain(item) === value);
};

/** The credit card category, in any language the app has. */
export const isCreditCardCategory = (name: unknown) => matches(CREDIT_CARD, name);

/** The refund income category, in any language the app has. */
export const isRefundCategory = (name: unknown) => matches(REFUND, name);

export const CATEGORY_NAMES = { CREDIT_CARD, REFUND };
