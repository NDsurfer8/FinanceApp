import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemeMode = "light" | "dark" | "system";

interface ThemeContextType {
  theme: ThemeMode;
  isDark: boolean;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  colors: ThemeColors;
}

const lightColors = {
  // Background colors
  background: "#f6f7f9",
  surface: "#ffffff",
  surfaceSecondary: "#eef1f4",

  // Text colors
  text: "#0f172a",
  textSecondary: "#5b6472",
  textTertiary: "#94a0b0",

  // Primary colors (one brand green in both themes)
  primary: "#059669",
  primaryLight: "#34d399",
  primaryDark: "#047857",

  // Status colors
  success: "#16a34a",
  successLight: "#dcfce7",
  warning: "#d97706",
  warningLight: "#fef3c7",
  error: "#dc2626",
  errorLight: "#fee2e2",
  info: "#0284c7",
  infoLight: "#e0f2fe",

  // Border colors
  border: "#e3e7ec",
  borderLight: "#eef1f4",

  // Shadow colors
  shadow: "#0f172a",

  // Card colors
  card: "#ffffff",
  cardSecondary: "#f6f7f9",

  // Input colors
  input: "#ffffff",
  inputBorder: "#d5dbe2",
  inputPlaceholder: "#94a0b0",

  // Button colors
  buttonPrimary: "#059669",
  buttonSecondary: "#eef1f4",
  buttonText: "#ffffff",
  buttonTextSecondary: "#334155",

  // Navigation colors
  tabBar: "#ffffff",
  tabBarInactive: "#94a0b0",
  tabBarActive: "#059669",

  // Modal colors
  modal: "#ffffff",
  modalOverlay: "rgba(15, 23, 42, 0.45)",

  // Chart colors
  chartGrid: "#e3e7ec",
  chartText: "#5b6472",
};

const darkColors: typeof lightColors = {
  // Background colors
  background: "#0b0f14",
  surface: "#141a21",
  surfaceSecondary: "#1d252e",

  // Text colors
  text: "#f4f6f8",
  textSecondary: "#b3bcc8",
  textTertiary: "#7d8896",

  // Primary colors
  primary: "#10b981",
  primaryLight: "#34d399",
  primaryDark: "#059669",

  // Status colors
  success: "#22c55e",
  successLight: "#11301f",
  warning: "#fbbf24",
  warningLight: "#3a2a08",
  error: "#f87171",
  errorLight: "#3b1414",
  info: "#38bdf8",
  infoLight: "#0c3550",

  // Border colors
  border: "#26303b",
  borderLight: "#1d252e",

  // Shadow colors
  shadow: "#000000",

  // Card colors
  card: "#141a21",
  cardSecondary: "#1d252e",

  // Input colors
  input: "#141a21",
  inputBorder: "#2c3743",
  inputPlaceholder: "#7d8896",

  // Button colors
  buttonPrimary: "#10b981",
  buttonSecondary: "#1d252e",
  buttonText: "#ffffff",
  buttonTextSecondary: "#e2e8f0",

  // Navigation colors
  tabBar: "#0f141a",
  tabBarInactive: "#7d8896",
  tabBarActive: "#10b981",

  // Modal colors
  modal: "#141a21",
  modalOverlay: "rgba(0, 0, 0, 0.7)",

  // Chart colors
  chartGrid: "#26303b",
  chartText: "#b3bcc8",
};

export type ThemeColors = typeof lightColors;

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};

interface ThemeProviderProps {
  children: React.ReactNode;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({ children }) => {
  const systemScheme = useColorScheme();
  // "system" until the user picks a theme explicitly.
  const [theme, setThemeState] = useState<ThemeMode>("system");

  useEffect(() => {
    AsyncStorage.getItem("theme")
      .then((savedTheme) => {
        if (savedTheme === "light" || savedTheme === "dark") {
          setThemeState(savedTheme);
        }
      })
      .catch((error) => console.error("Failed to load theme:", error));
  }, []);

  const isDark = theme === "system" ? systemScheme !== "light" : theme === "dark";

  const setTheme = useCallback((newTheme: ThemeMode) => {
    setThemeState(newTheme);
    const persist =
      newTheme === "system"
        ? AsyncStorage.removeItem("theme")
        : AsyncStorage.setItem("theme", newTheme);
    persist.catch((error) => console.error("Failed to save theme:", error));
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(isDark ? "light" : "dark");
  }, [isDark, setTheme]);

  const value = useMemo<ThemeContextType>(
    () => ({
      theme,
      isDark,
      toggleTheme,
      setTheme,
      colors: isDark ? darkColors : lightColors,
    }),
    [theme, isDark, toggleTheme, setTheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
};
