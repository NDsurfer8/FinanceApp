import AsyncStorage from "@react-native-async-storage/async-storage";

// Settings keys
const ENCRYPTION_ENABLED_KEY = "finance_app_encryption_enabled";
const BIOMETRIC_AUTH_ENABLED_KEY = "finance_app_biometric_auth_enabled";
const AUTO_LOCK_ENABLED_KEY = "finance_app_auto_lock_enabled";

// Default settings
const DEFAULT_SETTINGS = {
  encryptionEnabled: true,
  biometricAuthEnabled: false,
  autoLockEnabled: true,
};

// Get encryption enabled setting
export const getEncryptionEnabled = async (): Promise<boolean> => {
  try {
    const value = await AsyncStorage.getItem(ENCRYPTION_ENABLED_KEY);
    return value !== null
      ? value === "true"
      : DEFAULT_SETTINGS.encryptionEnabled;
  } catch (error) {
    console.error("Error getting encryption setting:", error);
    return DEFAULT_SETTINGS.encryptionEnabled;
  }
};

// Get biometric auth enabled setting
export const getBiometricAuthEnabled = async (): Promise<boolean> => {
  try {
    const value = await AsyncStorage.getItem(BIOMETRIC_AUTH_ENABLED_KEY);
    return value !== null
      ? value === "true"
      : DEFAULT_SETTINGS.biometricAuthEnabled;
  } catch (error) {
    console.error("Error getting biometric auth setting:", error);
    return DEFAULT_SETTINGS.biometricAuthEnabled;
  }
};

// Set biometric auth enabled setting
export const setBiometricAuthEnabled = async (
  enabled: boolean
): Promise<void> => {
  try {
    await AsyncStorage.setItem(BIOMETRIC_AUTH_ENABLED_KEY, enabled.toString());
  } catch (error) {
    console.error("Error setting biometric auth setting:", error);
  }
};

// Get auto lock enabled setting
export const getAutoLockEnabled = async (): Promise<boolean> => {
  try {
    const value = await AsyncStorage.getItem(AUTO_LOCK_ENABLED_KEY);
    return value !== null ? value === "true" : DEFAULT_SETTINGS.autoLockEnabled;
  } catch (error) {
    console.error("Error getting auto lock setting:", error);
    return DEFAULT_SETTINGS.autoLockEnabled;
  }
};

// Set auto lock enabled setting
export const setAutoLockEnabled = async (enabled: boolean): Promise<void> => {
  try {
    await AsyncStorage.setItem(AUTO_LOCK_ENABLED_KEY, enabled.toString());
  } catch (error) {
    console.error("Error setting auto lock setting:", error);
  }
};
