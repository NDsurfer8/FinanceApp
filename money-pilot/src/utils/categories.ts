// The built-in expense categories are stored under their English names and
// shown in the user's language.
const DEFAULT_CATEGORY_KEYS: Record<string, string> = {
  Rent: "categories.rent",
  "Car Payment": "categories.car_payment",
  Insurance: "categories.insurance",
  Utilities: "categories.utilities",
  Internet: "categories.internet",
  Phone: "categories.phone",
  Subscriptions: "categories.subscriptions",
  "Credit Card": "categories.credit_card",
  "Loan Payment": "categories.loan_payment",
  Food: "categories.food",
  Transportation: "categories.transportation",
  Health: "categories.health",
  Entertainment: "categories.entertainment",
  Shopping: "categories.shopping",
  Business: "categories.business",
  "Other Expenses": "categories.other_expenses",
};

export const isDefaultCategory = (name: string): boolean =>
  name in DEFAULT_CATEGORY_KEYS;

export const categoryLabel = (
  name: string,
  t: (key: string) => string
): string => {
  const key = DEFAULT_CATEGORY_KEYS[name];
  return key ? t(key) : name;
};
