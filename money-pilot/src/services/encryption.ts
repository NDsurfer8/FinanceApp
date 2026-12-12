import CryptoJS from "react-native-crypto-js";
import { budgetUid } from "./sharedBudget";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import { get, ref, set } from "firebase/database";
import { auth, db } from "./firebase";

// Encryption keys
//
// Each account has one key, used for everything it saves. The key is kept
// with the account (under the user's own, private part of the database) and
// cached on the phone, so the same person can read their data after
// reinstalling or on a new phone. Without that, signing in somewhere else
// would show a budget nobody can read.
//
// Keys are never thrown away. Older versions of the app made a new key
// every 90 days and forgot all but the most recent ones; every key this
// phone still has is kept in the account's "keyring" and tried when
// reading, and the first one stays the key for new writes.
const LEGACY_KEY = "finance_app_encryption_key";
const LEGACY_HISTORY = "finance_app_encryption_key_history";
const LEGACY_ADOPTED = "finance_app_encryption_keys_adopted";
const localRingKey = (uid: string) => `finance_app_keyring_${uid}`;
const REMOTE_TIMEOUT_MS = 6000;
const RETRY_AFTER_MS = 60000;

interface Keyring {
  uid: string;
  /** The first key encrypts; all of them are tried when decrypting. */
  keys: string[];
  /** Whether the account's copy is known to match. */
  synced: boolean;
  checkedAt: number;
}

let keyring: Keyring | null = null;
let loadingRing: { uid: string; promise: Promise<Keyring> } | null = null;

const generateEncryptionKey = (): string =>
  Array.from(Crypto.getRandomBytes(32))
    .map((byte: number) => byte.toString(16).padStart(2, "0"))
    .join("");

const unique = (keys: (string | null | undefined)[]) =>
  [...new Set(keys.filter((key): key is string => !!key))];

const readJson = async <T,>(key: string, fallback: T): Promise<T> => {
  try {
    const stored = await AsyncStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T) : fallback;
  } catch {
    return fallback;
  }
};

/** Keys left on this phone by older versions of the app, newest first. */
const legacyKeys = async (): Promise<string[]> => {
  if (await AsyncStorage.getItem(LEGACY_ADOPTED)) return [];
  const current = await AsyncStorage.getItem(LEGACY_KEY);
  const history = await readJson<{ key: string }[]>(LEGACY_HISTORY, []);
  return unique([current, ...history.map((item) => item.key).reverse()]);
};

const fetchRemote = async (uid: string): Promise<string[] | null> => {
  const snapshot = await Promise.race([
    get(ref(db, `users/${uid}/keyring`)),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("keyring timeout")), REMOTE_TIMEOUT_MS)
    ),
  ]);
  const value = snapshot.val();
  if (!value?.current) return [];
  const others = Array.isArray(value.others)
    ? value.others
    : Object.values(value.others || {});
  return unique([value.current, ...(others as string[])]);
};

const loadKeyring = async (uid: string): Promise<Keyring> => {
  const local = await readJson<string[]>(localRingKey(uid), []);
  // On a partner's shared budget the keys are the owner's: they are read,
  // never created or changed from here, and this phone's own old keys have
  // no place among them.
  const own = uid === auth.currentUser?.uid;
  const legacy = own ? await legacyKeys() : [];

  let remote: string[] | null = null;
  try {
    remote = await fetchRemote(uid);
  } catch {
    // Offline or slow: carry on with what this phone has, and check again
    // later. Whatever is written meanwhile is merged in then.
  }

  // The account's key wins, so every phone writes with the same one.
  let keys = unique([...(remote || []), ...local, ...legacy]);
  if (keys.length === 0) {
    if (!own) throw new Error("The shared budget's keys could not be read");
    keys = [generateEncryptionKey()];
  }

  await AsyncStorage.setItem(localRingKey(uid), JSON.stringify(keys));
  if (legacy.length > 0) await AsyncStorage.setItem(LEGACY_ADOPTED, uid);

  let synced = false;
  if (remote) {
    synced = true;
    if (own && keys.length !== remote.length) {
      try {
        await set(ref(db, `users/${uid}/keyring`), {
          current: keys[0],
          others: keys.slice(1),
          updatedAt: Date.now(),
        });
      } catch {
        synced = false;
      }
    }
  }
  return { uid, keys, synced, checkedAt: Date.now() };
};

const getKeyring = async (): Promise<Keyring> => {
  if (!auth.currentUser?.uid) {
    throw new Error("No signed-in user for encryption");
  }
  // The budget being used: this person's own, or a partner's shared one.
  const uid = budgetUid();

  const fresh =
    keyring?.uid === uid &&
    (keyring.synced || Date.now() - keyring.checkedAt < RETRY_AFTER_MS);
  if (keyring && fresh) return keyring;

  if (loadingRing?.uid !== uid) {
    const promise = loadKeyring(uid).finally(() => {
      if (loadingRing?.promise === promise) loadingRing = null;
    });
    loadingRing = { uid, promise };
  }
  const settle = (loaded: Keyring) => {
    // A check that could not reach the account must not drop keys an
    // earlier one found.
    if (keyring?.uid === uid && !loaded.synced) {
      loaded.keys = unique([...keyring.keys, ...loaded.keys]);
    }
    if (budgetUid() === uid) keyring = loaded;
    return loaded;
  };
  const pending = loadingRing.promise.then(settle);
  // Already have keys for this user (the account just could not be reached
  // last time): keep working with them and let the re-check finish behind.
  if (keyring?.uid === uid) {
    keyring.checkedAt = Date.now();
    pending.catch(() => {});
    return keyring;
  }
  return pending;
};

/**
 * Drops the keys held in memory for a budget (or for whichever budget, with
 * null), when the person leaves it or signs out.
 */
export const forgetKeysOf = (uid: string | null) => {
  if (uid === null || keyring?.uid === uid) keyring = null;
  if (uid === null || loadingRing?.uid === uid) loadingRing = null;
};

/** The key new data is encrypted with. */
export const getEncryptionKey = async (): Promise<string> => {
  try {
    return (await getKeyring()).keys[0];
  } catch (error) {
    console.error("Error getting encryption key:", error);
    throw new Error("Failed to get encryption key");
  }
};

// Encrypt a single value
export const encryptValue = async (value: any): Promise<string> => {
  try {
    const key = await getEncryptionKey();
    const jsonString = JSON.stringify(value);
    const encrypted = CryptoJS.AES.encrypt(jsonString, key).toString();
    return encrypted;
  } catch (error) {
    console.error("Error encrypting value:", error);
    throw new Error("Failed to encrypt value");
  }
};

// Decrypt a single value with key rotation support
export const decryptValue = async (encryptedValue: string): Promise<any> => {
  try {
    // Validate input
    if (!encryptedValue || typeof encryptedValue !== "string") {
      return encryptedValue;
    }

    // Check if the value looks like it might be encrypted (CryptoJS format)
    if (
      !encryptedValue.includes("U2F") &&
      !encryptedValue.includes("U2FsdGVkX")
    ) {
      // This doesn't look like an encrypted value, return as-is
      return encryptedValue;
    }

    // Try the account's key, then every older key it still has.
    let jsonString = "";
    for (const key of (await getKeyring()).keys) {
      try {
        jsonString = CryptoJS.AES.decrypt(encryptedValue, key).toString(
          CryptoJS.enc.Utf8
        );
      } catch {
        jsonString = "";
      }
      if (jsonString && jsonString.trim() !== "") break;
    }

    // Check if decryption resulted in empty string
    if (!jsonString || jsonString.trim() === "") {
      // Return original value if decryption fails
      return encryptedValue;
    }

    // Validate UTF-8 encoding
    try {
      // Test if the string is valid UTF-8
      const testString = decodeURIComponent(escape(jsonString));
      if (testString !== jsonString) {
        return encryptedValue;
      }
    } catch (utf8Error) {
      return encryptedValue;
    }

    try {
      return JSON.parse(jsonString);
    } catch (parseError) {
      return encryptedValue;
    }
  } catch (error) {
    // Return the original encrypted value instead of throwing
    return encryptedValue;
  }
};

// Check if a value is encrypted
export const isEncrypted = (value: any): boolean => {
  if (typeof value !== "string") return false;
  // Encrypted values are typically long base64-like strings
  return value.length > 20 && /^[A-Za-z0-9+/=]+$/.test(value);
};

// Encrypt specific fields in a data object
export const encryptFields = async (
  data: any,
  fieldsToEncrypt: string[]
): Promise<any> => {
  // Check if encryption is enabled
  const { getEncryptionEnabled } = await import("./settings");
  const encryptionEnabled = await getEncryptionEnabled();

  if (!encryptionEnabled) {
    // If encryption is disabled, return data as-is
    return data;
  }

  const encryptedData = { ...data };

  for (const field of fieldsToEncrypt) {
    if (data[field] !== undefined && data[field] !== null) {
      // Store encrypted value in a separate field to maintain Firebase validation
      encryptedData[`${field}Encrypted`] = await encryptValue(data[field]);
      // Keep original field for Firebase validation
      encryptedData[field] = data[field];
    } else if (data[field] === null) {
      // Cleared (a note taken out): the encrypted copy goes too, or the
      // old value would be read back from it.
      encryptedData[`${field}Encrypted`] = null;
    }
  }

  return encryptedData;
};

// Decrypt specific fields in a data object
export const decryptFields = async (
  data: any,
  fieldsToDecrypt: string[]
): Promise<any> => {
  // Check if encryption is enabled
  const { getEncryptionEnabled } = await import("./settings");
  const encryptionEnabled = await getEncryptionEnabled();

  if (!encryptionEnabled) {
    // If encryption is disabled, return data as-is
    return data;
  }

  const decryptedData = { ...data };

  for (const field of fieldsToDecrypt) {
    const encryptedField = `${field}Encrypted`;

    // Check if encrypted version exists
    if (data[encryptedField] !== undefined && data[encryptedField] !== null) {
      try {
        const decryptedValue = await decryptValue(data[encryptedField]);

        // If decryption failed and returned the original encrypted value,
        // use the original field value instead
        if (decryptedValue === data[encryptedField]) {
          decryptedData[field] = data[field];
        } else {
          decryptedData[field] = decryptedValue;
        }
      } catch (error) {
        console.error(`Error decrypting field ${field}:`, error);
        // Keep original value if decryption fails
        decryptedData[field] = data[field];
      }
    } else {
      // No encrypted version, use original field
      decryptedData[field] = data[field];
    }
  }

  return decryptedData;
};

// Transaction encryption/decryption (income and expense)
export const encryptTransaction = async (transaction: any): Promise<any> => {
  const fieldsToEncrypt = ["description", "amount", "category", "note"];
  return await encryptFields(transaction, fieldsToEncrypt);
};

export const decryptTransaction = async (transaction: any): Promise<any> => {
  const fieldsToDecrypt = ["description", "amount", "category", "note"];
  return await decryptFields(transaction, fieldsToDecrypt);
};

// Asset encryption/decryption
export const encryptAsset = async (asset: any): Promise<any> => {
  const fieldsToEncrypt = ["name", "balance"];
  return await encryptFields(asset, fieldsToEncrypt);
};

export const decryptAsset = async (asset: any): Promise<any> => {
  const fieldsToDecrypt = ["name", "balance"];
  return await decryptFields(asset, fieldsToDecrypt);
};

// Debt encryption/decryption
export const encryptDebt = async (debt: any): Promise<any> => {
  const fieldsToEncrypt = ["name", "balance", "rate", "payment"];
  return await encryptFields(debt, fieldsToEncrypt);
};

export const decryptDebt = async (debt: any): Promise<any> => {
  const fieldsToDecrypt = ["name", "balance", "rate", "payment"];
  return await decryptFields(debt, fieldsToDecrypt);
};

// Goal encryption/decryption
export const encryptGoal = async (goal: any): Promise<any> => {
  const fieldsToEncrypt = [
    "name",
    "targetAmount",
    "currentAmount",
    "monthlyContribution",
    "category",
  ];
  return await encryptFields(goal, fieldsToEncrypt);
};

export const decryptGoal = async (goal: any): Promise<any> => {
  const fieldsToDecrypt = [
    "name",
    "targetAmount",
    "currentAmount",
    "monthlyContribution",
    "category",
  ];
  return await decryptFields(goal, fieldsToDecrypt);
};

// Recurring Transaction encryption/decryption
export const encryptRecurringTransaction = async (
  transaction: any
): Promise<any> => {
  const fieldsToEncrypt = ["name", "amount", "category"];
  let encryptedTransaction = await encryptFields(transaction, fieldsToEncrypt);

  // Handle monthOverrides encryption
  if (
    transaction.monthOverrides &&
    typeof transaction.monthOverrides === "object"
  ) {
    const encryptedMonthOverrides: any = {};

    for (const [monthKey, override] of Object.entries(
      transaction.monthOverrides
    )) {
      if (override && typeof override === "object") {
        const overrideFieldsToEncrypt = ["amount", "category", "name"];
        encryptedMonthOverrides[monthKey] = await encryptFields(
          override,
          overrideFieldsToEncrypt
        );
      } else {
        encryptedMonthOverrides[monthKey] = override;
      }
    }

    encryptedTransaction.monthOverrides = encryptedMonthOverrides;
  }

  return encryptedTransaction;
};

export const decryptRecurringTransaction = async (
  transaction: any
): Promise<any> => {
  const fieldsToDecrypt = ["name", "amount", "category"];
  let decryptedTransaction = await decryptFields(transaction, fieldsToDecrypt);

  // Handle monthOverrides decryption
  if (
    transaction.monthOverrides &&
    typeof transaction.monthOverrides === "object"
  ) {
    const decryptedMonthOverrides: any = {};

    for (const [monthKey, override] of Object.entries(
      transaction.monthOverrides
    )) {
      if (override && typeof override === "object") {
        const overrideFieldsToDecrypt = ["amount", "category", "name"];
        decryptedMonthOverrides[monthKey] = await decryptFields(
          override,
          overrideFieldsToDecrypt
        );
      } else {
        decryptedMonthOverrides[monthKey] = override;
      }
    }

    decryptedTransaction.monthOverrides = decryptedMonthOverrides;
  }

  return decryptedTransaction;
};

// Budget Settings encryption/decryption
export const encryptBudgetSettings = async (settings: any): Promise<any> => {
  const fieldsToEncrypt = ["savingsPercentage", "debtPayoffPercentage"];
  return await encryptFields(settings, fieldsToEncrypt);
};

export const decryptBudgetSettings = async (settings: any): Promise<any> => {
  const fieldsToDecrypt = ["savingsPercentage", "debtPayoffPercentage"];
  return await decryptFields(settings, fieldsToDecrypt);
};

// Emergency Fund encryption/decryption
export const encryptEmergencyFund = async (fund: any): Promise<any> => {
  const fieldsToEncrypt = [
    "currentBalance",
    "targetMonths",
    "monthlyContribution",
  ];
  return await encryptFields(fund, fieldsToEncrypt);
};

export const decryptEmergencyFund = async (fund: any): Promise<any> => {
  const fieldsToDecrypt = [
    "currentBalance",
    "targetMonths",
    "monthlyContribution",
  ];
  return await decryptFields(fund, fieldsToDecrypt);
};

// Net Worth Entry encryption/decryption
export const encryptNetWorthEntry = async (entry: any): Promise<any> => {
  const fieldsToEncrypt = ["netWorth", "assets", "debts", "date", "userId"];
  return await encryptFields(entry, fieldsToEncrypt);
};

export const decryptNetWorthEntry = async (entry: any): Promise<any> => {
  const fieldsToDecrypt = ["netWorth", "assets", "debts", "date", "userId"];
  return await decryptFields(entry, fieldsToDecrypt);
};

// Batch operations for arrays
export const encryptTransactions = async (
  transactions: any[]
): Promise<any[]> => {
  return await Promise.all(
    transactions.map((transaction) => encryptTransaction(transaction))
  );
};

export const decryptTransactions = async (
  transactions: any[]
): Promise<any[]> => {
  return await Promise.all(
    transactions.map((transaction) => decryptTransaction(transaction))
  );
};

export const encryptAssets = async (assets: any[]): Promise<any[]> => {
  return await Promise.all(assets.map((asset) => encryptAsset(asset)));
};

export const decryptAssets = async (assets: any[]): Promise<any[]> => {
  return await Promise.all(assets.map((asset) => decryptAsset(asset)));
};

export const encryptDebts = async (debts: any[]): Promise<any[]> => {
  return await Promise.all(debts.map((debt) => encryptDebt(debt)));
};

export const decryptDebts = async (debts: any[]): Promise<any[]> => {
  return await Promise.all(debts.map((debt) => decryptDebt(debt)));
};

export const encryptGoals = async (goals: any[]): Promise<any[]> => {
  return await Promise.all(goals.map((goal) => encryptGoal(goal)));
};

export const decryptGoals = async (goals: any[]): Promise<any[]> => {
  return await Promise.all(goals.map((goal) => decryptGoal(goal)));
};

// ===== FINANCIAL PLAN ENCRYPTION =====

export const encryptFinancialPlan = async (plan: any): Promise<any> => {
  try {
    const key = await getEncryptionKey();
    const planDataString = JSON.stringify(plan.planData);
    const csvDataString = plan.csvData;

    const encryptedPlanData = CryptoJS.AES.encrypt(
      planDataString,
      key
    ).toString();
    const encryptedCsvData = CryptoJS.AES.encrypt(
      csvDataString,
      key
    ).toString();

    return {
      ...plan,
      planData: encryptedPlanData,
      csvData: encryptedCsvData,
    };
  } catch (error) {
    console.error("Error encrypting financial plan:", error);
    return plan;
  }
};

export const decryptFinancialPlan = async (plan: any): Promise<any> => {
  try {
    const key = await getEncryptionKey();

    if (typeof plan.planData === "string") {
      const decryptedPlanData = CryptoJS.AES.decrypt(
        plan.planData,
        key
      ).toString(CryptoJS.enc.Utf8);
      plan.planData = JSON.parse(decryptedPlanData);
    }

    if (typeof plan.csvData === "string") {
      const decryptedCsvData = CryptoJS.AES.decrypt(plan.csvData, key).toString(
        CryptoJS.enc.Utf8
      );
      plan.csvData = decryptedCsvData;
    }

    return plan;
  } catch (error) {
    console.error("Error decrypting financial plan:", error);
    return plan;
  }
};

export const encryptRecurringTransactions = async (
  transactions: any[]
): Promise<any[]> => {
  return await Promise.all(
    transactions.map((transaction) => encryptRecurringTransaction(transaction))
  );
};

export const decryptRecurringTransactions = async (
  transactions: any[]
): Promise<any[]> => {
  return await Promise.all(
    transactions.map((transaction) => decryptRecurringTransaction(transaction))
  );
};

export const decryptNetWorthEntries = async (
  entries: any[]
): Promise<any[]> => {
  return await Promise.all(entries.map((entry) => decryptNetWorthEntry(entry)));
};
