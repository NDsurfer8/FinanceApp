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

// The palette: soft lavender and fresh mint, with coral and sunny amber for
// the moments that need attention. The canvas has a hint of colour so the
// white cards float on it, the text is a deep plum ink rather than black,
// and dark mode is a midnight violet rather than grey. It is meant to feel
// friendly and a little sweet while staying calm: one accent, gentle status
// colours, and text shades that remain readable on canvas and cards alike.
const lightColors = {
  // Background colors
  background: "#f5f1fb",
  surface: "#ffffff",
  surfaceSecondary: "#ede7f7",

  // Text colors
  text: "#2a2440",
  textSecondary: "#655f7c",
  textTertiary: "#7b7592",

  // Primary colors (one mint green, deeper in light, brighter in dark)
  primary: "#0b8361",
  primaryLight: "#62d1ac",
  primaryDark: "#08694d",
  // The filled card behind white text (today's number).
  hero: "#0e8d6b",

  // Status colors
  success: "#0f8558",
  successLight: "#def6ec",
  warning: "#a9600a",
  warningLight: "#fdf0d5",
  error: "#cf3f57",
  errorLight: "#fde6ea",
  info: "#5b5bd6",
  infoLight: "#e9e9fc",

  // Border colors
  border: "#e4ddf1",
  borderLight: "#ede7f7",

  // Shadow colors
  shadow: "#2a2440",

  // Card colors
  card: "#ffffff",
  cardSecondary: "#f5f1fb",

  // Input colors
  input: "#ffffff",
  inputBorder: "#d8cfe9",
  inputPlaceholder: "#7b7592",

  // Button colors
  buttonPrimary: "#0b8361",
  buttonSecondary: "#ede7f7",
  buttonText: "#ffffff",
  buttonTextSecondary: "#3b3555",

  // Navigation colors
  tabBar: "#ffffff",
  tabBarInactive: "#8d87a3",
  tabBarActive: "#0b8361",

  // Modal colors
  modal: "#ffffff",
  modalOverlay: "rgba(42, 36, 64, 0.4)",

  // Chart colors
  chartGrid: "#e4ddf1",
  chartText: "#655f7c",
};

const darkColors: typeof lightColors = {
  // Background colors
  background: "#15131f",
  surface: "#201d2d",
  surfaceSecondary: "#2b273b",

  // Text colors
  text: "#f4f1fb",
  textSecondary: "#b8b2cc",
  textTertiary: "#918ba8",

  // Primary colors
  primary: "#22a27e",
  primaryLight: "#66d8b3",
  primaryDark: "#198365",
  hero: "#1e9374",

  // Status colors
  success: "#55dba9",
  successLight: "#16302b",
  warning: "#f7c35f",
  warningLight: "#372c18",
  error: "#ff8fa0",
  errorLight: "#3d1f2a",
  info: "#a5a5ff",
  infoLight: "#25254a",

  // Border colors
  border: "#363149",
  borderLight: "#2b273b",

  // Shadow colors
  shadow: "#000000",

  // Card colors
  card: "#201d2d",
  cardSecondary: "#2b273b",

  // Input colors
  input: "#201d2d",
  inputBorder: "#413b57",
  inputPlaceholder: "#918ba8",

  // Button colors
  buttonPrimary: "#22a27e",
  buttonSecondary: "#2b273b",
  buttonText: "#ffffff",
  buttonTextSecondary: "#e9e5f3",

  // Navigation colors
  tabBar: "#1a1826",
  tabBarInactive: "#918ba8",
  tabBarActive: "#22a27e",

  // Modal colors
  modal: "#201d2d",
  modalOverlay: "rgba(0, 0, 0, 0.65)",

  // Chart colors
  chartGrid: "#363149",
  chartText: "#b8b2cc",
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

  // Follows the phone's own light / dark setting unless one was chosen.
  const isDark = theme === "system" ? systemScheme === "dark" : theme === "dark";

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
