import { Ionicons } from "@expo/vector-icons";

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

// Categories the app gives entries itself, never offered to pick: money
// moved into or out of the savings jar (see useSavingsJar).
const APP_CATEGORY_KEYS: Record<string, string> = {
  Savings: "savings.title",
};

export const categoryLabel = (
  name: string,
  t: (key: string) => string
): string => {
  const key = DEFAULT_CATEGORY_KEYS[name] ?? APP_CATEGORY_KEYS[name];
  return key ? t(key) : name;
};

type IconName = keyof typeof Ionicons.glyphMap;

const VISUALS: Record<string, { icon: IconName; color: string }> = {
  Rent: { icon: "home", color: "#6366f1" },
  "Car Payment": { icon: "car-sport", color: "#0ea5e9" },
  Insurance: { icon: "shield-checkmark", color: "#14b8a6" },
  Utilities: { icon: "flash", color: "#f59e0b" },
  Internet: { icon: "wifi", color: "#3b82f6" },
  Phone: { icon: "phone-portrait", color: "#8b5cf6" },
  Subscriptions: { icon: "play-circle", color: "#ec4899" },
  "Credit Card": { icon: "card", color: "#64748b" },
  "Loan Payment": { icon: "business", color: "#a16207" },
  Food: { icon: "restaurant", color: "#f97316" },
  Transportation: { icon: "bus", color: "#06b6d4" },
  Health: { icon: "medkit", color: "#ef4444" },
  Entertainment: { icon: "film", color: "#a855f7" },
  Shopping: { icon: "bag-handle", color: "#d946ef" },
  Business: { icon: "briefcase", color: "#0d9488" },
  "Other Expenses": { icon: "ellipsis-horizontal", color: "#94a3b8" },
  Savings: { icon: "leaf", color: "#12a172" },
};

const CUSTOM_VISUAL = { icon: "pricetag" as IconName, color: "#64748b" };

/**
 * Icon and colour for a category, given either its stored English name or
 * the label shown in the user's language.
 */
export const categoryVisual = (
  name: string | undefined,
  t: (key: string) => string
) => {
  if (!name) return CUSTOM_VISUAL;
  if (VISUALS[name]) return VISUALS[name];
  const match = Object.keys(DEFAULT_CATEGORY_KEYS).find(
    (key) => t(DEFAULT_CATEGORY_KEYS[key]) === name
  );
  return match ? VISUALS[match] : CUSTOM_VISUAL;
};
