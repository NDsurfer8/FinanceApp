import AsyncStorage from "@react-native-async-storage/async-storage";

// How everyday spending is usually paid: debit or credit. Asked once when
// getting started, then the last one used. Quick add and the Add screen
// both start from it, so an entry is marked right without a tap. (Kept on
// the phone: it is a habit of the person holding it, not of the budget.)

export type PaidWith = "debit" | "credit";

const KEY = "quick_add_paid_with";

export const readPaidWith = async (): Promise<PaidWith | null> => {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    return saved === "credit" || saved === "debit" ? saved : null;
  } catch {
    return null;
  }
};

export const savePaidWith = (value: PaidWith) =>
  AsyncStorage.setItem(KEY, value).catch(() => {});
