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

// The palette: neutral graphite and paper, with one restrained green.
// Surfaces carry no colour tint, so the only colour on a screen is the
// accent and the status colours, the way banking apps do it. Text and
// accent shades are chosen to stay readable on both the background and
// the cards (body text 7:1 or better, secondary text 5:1 or better).
const lightColors = {
  // Background colors
  background: "#f4f5f7",
  surface: "#ffffff",
  surfaceSecondary: "#eceef1",

  // Text colors
  text: "#111318",
  textSecondary: "#5c6370",
  textTertiary: "#727987",

  // Primary colors (one brand green, deeper in light, calmer in dark)
  primary: "#0a7d5a",
  primaryLight: "#3fb58f",
  primaryDark: "#06624a",
  // The filled card behind white text (today's number).
  hero: "#0a7d5a",

  // Status colors
  success: "#15803d",
  successLight: "#e3f3e8",
  warning: "#b45309",
  warningLight: "#fbf0dc",
  error: "#d92d20",
  errorLight: "#fde8e6",
  info: "#0b6bcb",
  infoLight: "#e3effb",

  // Border colors
  border: "#e2e5e9",
  borderLight: "#eceef1",

  // Shadow colors
  shadow: "#111318",

  // Card colors
  card: "#ffffff",
  cardSecondary: "#f4f5f7",

  // Input colors
  input: "#ffffff",
  inputBorder: "#d3d7dd",
  inputPlaceholder: "#727987",

  // Button colors
  buttonPrimary: "#0a7d5a",
  buttonSecondary: "#eceef1",
  buttonText: "#ffffff",
  buttonTextSecondary: "#2b303a",

  // Navigation colors
  tabBar: "#ffffff",
  tabBarInactive: "#868d99",
  tabBarActive: "#0a7d5a",

  // Modal colors
  modal: "#ffffff",
  modalOverlay: "rgba(17, 19, 24, 0.45)",

  // Chart colors
  chartGrid: "#e2e5e9",
  chartText: "#5c6370",
};

const darkColors: typeof lightColors = {
  // Background colors
  background: "#0c0d0f",
  surface: "#17181b",
  surfaceSecondary: "#222428",

  // Text colors
  text: "#f5f5f7",
  textSecondary: "#a3a7b0",
  textTertiary: "#80858f",

  // Primary colors
  primary: "#1f9c72",
  primaryLight: "#4cc39a",
  primaryDark: "#167a59",
  hero: "#167a59",

  // Status colors
  success: "#34c98a",
  successLight: "#12291f",
  warning: "#f5b544",
  warningLight: "#33270e",
  error: "#f2726a",
  errorLight: "#361816",
  info: "#5aa9f0",
  infoLight: "#12283d",

  // Border colors
  border: "#2a2d32",
  borderLight: "#222428",

  // Shadow colors
  shadow: "#000000",

  // Card colors
  card: "#17181b",
  cardSecondary: "#222428",

  // Input colors
  input: "#17181b",
  inputBorder: "#33363c",
  inputPlaceholder: "#80858f",

  // Button colors
  buttonPrimary: "#1f9c72",
  buttonSecondary: "#222428",
  buttonText: "#ffffff",
  buttonTextSecondary: "#e4e5e9",

  // Navigation colors
  tabBar: "#111214",
  tabBarInactive: "#80858f",
  tabBarActive: "#1f9c72",

  // Modal colors
  modal: "#17181b",
  modalOverlay: "rgba(0, 0, 0, 0.7)",

  // Chart colors
  chartGrid: "#2a2d32",
  chartText: "#a3a7b0",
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
