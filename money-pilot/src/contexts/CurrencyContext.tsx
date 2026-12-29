import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  ReactNode,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  AVAILABLE_CURRENCIES,
  CurrencyCode,
  getDeviceCurrency,
  getCurrencyForLanguage,
  formatCurrency as formatCurrencyUtil,
  getCurrencySymbol as getCurrencySymbolUtil,
  isCurrencySymbolAfter as isCurrencySymbolAfterUtil,
  getCurrencyByCode,
} from "../utils/currency";
import { setActiveCurrency } from "../utils/money";
import { budgetCurrency } from "../utils/budgetCurrency";
import { useTranslation } from "react-i18next";

interface CurrencyContextType {
  selectedCurrency: CurrencyCode;
  setSelectedCurrency: (currency: CurrencyCode) => Promise<void>;
  availableCurrencies: typeof AVAILABLE_CURRENCIES;
  formatCurrency: (amount: number) => string;
  getCurrencySymbol: () => string;
  isCurrencySymbolAfter: () => boolean;
  /**
   * Links the budget's currency (README §2.1, D11): `code` is the budget's
   * (null while it has none) and `save` stores a new choice with the
   * budget. Set by BudgetCurrencyLink, inside the budget's data.
   */
  linkBudget: (code: string | null, save: ((code: string) => void) | null) => void;
  /** The phone's own choice, once it has been read from the phone. */
  phoneCurrency: CurrencyCode | null;
}

const CurrencyContext = createContext<CurrencyContextType | undefined>(
  undefined
);

const CURRENCY_STORAGE_KEY = "selected_currency";

interface CurrencyProviderProps {
  children: ReactNode;
}

export const CurrencyProvider: React.FC<CurrencyProviderProps> = ({
  children,
}) => {
  const [phoneChoice, setSelectedCurrencyState] =
    useState<CurrencyCode>("USD");
  const [phoneRead, setPhoneRead] = useState(false);
  const [budgetCode, setBudgetCode] = useState<string | null>(null);
  const saveToBudget = useRef<((code: string) => void) | null>(null);
  const { i18n } = useTranslation();
  // The currency belongs to the budget, not the phone (README §2.1, D11):
  // the budget's once it has one, so partners see and round in one unit;
  // the phone's only before that.
  const selectedCurrency = budgetCurrency(
    { currency: budgetCode },
    phoneChoice
  ) as CurrencyCode;
  const linkBudget = useCallback(
    (code: string | null, save: ((code: string) => void) | null) => {
      setBudgetCode(code);
      saveToBudget.current = save;
    },
    []
  );

  // Load saved currency on mount
  useEffect(() => {
    loadSavedCurrency();
  }, []);

  // Rounding everywhere (the figures on screen, notifications written away
  // from the screens) follows the currency. Set while rendering, before the
  // screens below work out their figures, so none of them rounds with the
  // previous currency's decimals.
  setActiveCurrency(selectedCurrency, getCurrencyByCode(selectedCurrency).locale);

  // Auto-select currency based on language when language changes (never
  // once the budget has its own currency)
  useEffect(() => {
    if (budgetCode) return;
    const currentLanguage =
      i18n.language as keyof typeof getCurrencyForLanguage;
    if (currentLanguage) {
      const languageCurrency = getCurrencyForLanguage(currentLanguage);
      if (languageCurrency && languageCurrency.code !== selectedCurrency) {
        // Only auto-select if user hasn't manually chosen a currency
        AsyncStorage.getItem(CURRENCY_STORAGE_KEY).then((saved) => {
          if (!saved) {
            setSelectedCurrencyState(languageCurrency.code as CurrencyCode);
            AsyncStorage.setItem(CURRENCY_STORAGE_KEY, languageCurrency.code);
          }
        });
      }
    }
  }, [i18n.language, selectedCurrency, budgetCode]);

  const loadSavedCurrency = async () => {
    try {
      const saved = await AsyncStorage.getItem(CURRENCY_STORAGE_KEY);
      if (saved) {
        setSelectedCurrencyState(saved as CurrencyCode);
      } else {
        // Auto-detect currency based on device locale
        const deviceCurrency = getDeviceCurrency();
        setSelectedCurrencyState(deviceCurrency);
        await AsyncStorage.setItem(CURRENCY_STORAGE_KEY, deviceCurrency);
      }
    } catch (error) {
      console.error("Error loading saved currency:", error);
      setSelectedCurrencyState("USD");
    } finally {
      setPhoneRead(true);
    }
  };

  const setSelectedCurrency = async (currency: CurrencyCode) => {
    try {
      setSelectedCurrencyState(currency);
      // Stored with the budget too, for every phone on it. Amounts are
      // relabelled, never converted.
      saveToBudget.current?.(currency);
      await AsyncStorage.setItem(CURRENCY_STORAGE_KEY, currency);
    } catch (error) {
      console.error("Error saving currency:", error);
    }
  };

  const formatCurrency = (amount: number): string => {
    return formatCurrencyUtil(amount, selectedCurrency);
  };

  const getCurrencySymbol = (): string => {
    return getCurrencySymbolUtil(selectedCurrency);
  };

  const isCurrencySymbolAfter = (): boolean => {
    return isCurrencySymbolAfterUtil(selectedCurrency);
  };

  const value: CurrencyContextType = {
    selectedCurrency,
    setSelectedCurrency,
    availableCurrencies: AVAILABLE_CURRENCIES,
    formatCurrency,
    getCurrencySymbol,
    isCurrencySymbolAfter,
    linkBudget,
    phoneCurrency: phoneRead ? phoneChoice : null,
  };

  return (
    <CurrencyContext.Provider value={value}>
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = (): CurrencyContextType => {
  const context = useContext(CurrencyContext);
  if (context === undefined) {
    throw new Error("useCurrency must be used within a CurrencyProvider");
  }
  return context;
};
