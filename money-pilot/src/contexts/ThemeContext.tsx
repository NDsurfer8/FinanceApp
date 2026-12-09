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

// The palette: soft and warm rather than stark, so it is easy to look at
// for a long time. Light mode is cream paper with soft-ink text (no pure
// white, no pure black); dark mode is a warm plum-charcoal, not black. One
// friendly mint green is the accent, and the status colours are gentle
// corals and ambers rather than alarm red. Text shades are still chosen to
// stay readable on both the background and the cards.
const lightColors = {
  // Background colors
  background: "#f7f4ee",
  surface: "#fffdf8",
  surfaceSecondary: "#f0ece4",

  // Text colors
  text: "#2b2933",
  textSecondary: "#676472",
  textTertiary: "#7c7987",

  // Primary colors (one mint green, deeper in light, brighter in dark)
  primary: "#0e8562",
  primaryLight: "#5cc7a4",
  primaryDark: "#0a6a4e",
  // The filled card behind white text (today's number).
  hero: "#11916b",

  // Status colors
  success: "#157f52",
  successLight: "#e2f4ea",
  warning: "#a85a0c",
  warningLight: "#fbefd9",
  error: "#cf4037",
  errorLight: "#fde9e5",
  info: "#2f73c9",
  infoLight: "#e6effb",

  // Border colors
  border: "#e7e2d8",
  borderLight: "#f0ece4",

  // Shadow colors
  shadow: "#2b2933",

  // Card colors
  card: "#fffdf8",
  cardSecondary: "#f7f4ee",

  // Input colors
  input: "#fffdf8",
  inputBorder: "#dcd6ca",
  inputPlaceholder: "#7c7987",

  // Button colors
  buttonPrimary: "#0e8562",
  buttonSecondary: "#f0ece4",
  buttonText: "#ffffff",
  buttonTextSecondary: "#3d3a47",

  // Navigation colors
  tabBar: "#fffdf8",
  tabBarInactive: "#8f8c99",
  tabBarActive: "#0e8562",

  // Modal colors
  modal: "#fffdf8",
  modalOverlay: "rgba(43, 41, 51, 0.4)",

  // Chart colors
  chartGrid: "#e7e2d8",
  chartText: "#676472",
};

const darkColors: typeof lightColors = {
  // Background colors
  background: "#18171d",
  surface: "#22212a",
  surfaceSecondary: "#2d2b37",

  // Text colors
  text: "#f3f0f7",
  textSecondary: "#b6b2c2",
  textTertiary: "#8f8b9d",

  // Primary colors
  primary: "#22a37e",
  primaryLight: "#5fd0ab",
  primaryDark: "#1a8466",
  hero: "#1d8f6f",

  // Status colors
  success: "#4fd3a1",
  successLight: "#17302a",
  warning: "#f2bd5c",
  warningLight: "#362b17",
  error: "#f58a80",
  errorLight: "#3b2023",
  info: "#7db7f5",
  infoLight: "#1c2b40",

  // Border colors
  border: "#383543",
  borderLight: "#2d2b37",

  // Shadow colors
  shadow: "#000000",

  // Card colors
  card: "#22212a",
  cardSecondary: "#2d2b37",

  // Input colors
  input: "#22212a",
  inputBorder: "#423f4f",
  inputPlaceholder: "#8f8b9d",

  // Button colors
  buttonPrimary: "#22a37e",
  buttonSecondary: "#2d2b37",
  buttonText: "#ffffff",
  buttonTextSecondary: "#e8e5ee",

  // Navigation colors
  tabBar: "#1d1c23",
  tabBarInactive: "#8f8b9d",
  tabBarActive: "#22a37e",

  // Modal colors
  modal: "#22212a",
  modalOverlay: "rgba(0, 0, 0, 0.65)",

  // Chart colors
  chartGrid: "#383543",
  chartText: "#b6b2c2",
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
