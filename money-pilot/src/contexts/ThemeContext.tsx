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
import { GLASS_AVAILABLE } from "../utils/glass";

export type ThemeMode = "light" | "dark" | "system";

interface ThemeContextType {
  theme: ThemeMode;
  isDark: boolean;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  accent: ThemeAccent;
  setAccent: (accent: ThemeAccent) => void;
  /** A gradient for the canvas behind each screen, in themes that have one. */
  backdropImage?: string;
  /** True while the Glass theme is on: cards are real Liquid Glass. */
  glass: boolean;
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
  // A solid stand-in for the canvas and for cards, for the few places that
  // must hide what is behind them (pop-ups, the launch screen, list rows
  // with a swipe action underneath). The same as `background` and `surface`
  // in every theme except Glass, where those two are see-through.
  backdrop: "#f5f1fb",
  surfaceSolid: "#ffffff",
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
  backdrop: "#15131f",
  surfaceSolid: "#201d2d",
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

// Colour themes: the same app in a different mood. Each swaps the accent
// (buttons, today's card, the active tab) and, in light mode, tints the
// canvas to match. Text, status colours and dark-mode surfaces stay as they
// are, so every theme is as readable as the first.
export type ThemeAccent =
  | "mint"
  | "ocean"
  | "sunset"
  | "grape"
  | "bubblegum"
  | "glass";

const accent = (
  primary: string,
  primaryLight: string,
  primaryDark: string,
  hero: string
) => ({
  primary,
  primaryLight,
  primaryDark,
  hero,
  buttonPrimary: primary,
  tabBarActive: primary,
});

const canvas = (background: string, secondary: string, border: string) => ({
  background,
  backdrop: background,
  surfaceSecondary: secondary,
  border,
  borderLight: secondary,
  cardSecondary: background,
  buttonSecondary: secondary,
  chartGrid: border,
});

// Glass: cards are panes of real Liquid Glass (see `Card`) over a wash of
// colour. The screens themselves are transparent and the navigator paints
// the wash behind each one (see `backdropImage`). The see-through colours
// here are for the smaller surfaces that are not glass panes: inputs, chips.
const glass = (
  solid: string,
  surfaceSolid: string,
  sheet: string,
  card: string,
  quiet: string,
  line: string
): Partial<ThemeColors> => ({
  background: "transparent",
  backdrop: solid,
  surfaceSolid,
  surface: card,
  surfaceSecondary: quiet,
  card,
  cardSecondary: quiet,
  input: card,
  inputBorder: line,
  border: line,
  borderLight: line,
  buttonSecondary: quiet,
  tabBar: sheet,
  modal: sheet,
  chartGrid: line,
});

const ACCENTS: Record<
  ThemeAccent,
  {
    light: Partial<ThemeColors>;
    dark: Partial<ThemeColors>;
    /** A gradient painted behind every screen, top to bottom. */
    image?: { light: string; dark: string };
  }
> = {
  glass: {
    light: {
      ...accent("#6f4bd8", "#b9a5f2", "#5938b8", "#7854e0"),
      ...glass(
        "#e6ecff",
        "#f8f7fe",
        "#f4f2fd",
        "rgba(255,255,255,0.6)",
        "rgba(255,255,255,0.42)",
        "rgba(42,36,64,0.1)"
      ),
    },
    dark: {
      ...accent("#8b6cf0", "#b9a5f2", "#7055cf", "#7b5ce2"),
      ...glass(
        "#16152e",
        "#2f2b47",
        "#1f1d38",
        "rgba(255,255,255,0.09)",
        "rgba(255,255,255,0.07)",
        "rgba(255,255,255,0.13)"
      ),
    },
    image: {
      // Soft pools of colour over the wash: glass needs something behind
      // it to blur and bend, and a flat gradient gives it nothing.
      light: [
        "radial-gradient(circle at 12% 8%, rgba(143,168,255,0.85) 0%, rgba(143,168,255,0) 42%)",
        "radial-gradient(circle at 95% 34%, rgba(255,160,200,0.8) 0%, rgba(255,160,200,0) 40%)",
        "radial-gradient(circle at 20% 78%, rgba(178,148,255,0.75) 0%, rgba(178,148,255,0) 44%)",
        "radial-gradient(circle at 90% 96%, rgba(140,220,235,0.7) 0%, rgba(140,220,235,0) 38%)",
        "linear-gradient(180deg, #e6ecff 0%, #efe4fb 50%, #ffe8f0 100%)",
      ].join(", "),
      dark: [
        "radial-gradient(circle at 12% 8%, rgba(74,92,220,0.7) 0%, rgba(74,92,220,0) 42%)",
        "radial-gradient(circle at 95% 34%, rgba(190,70,150,0.55) 0%, rgba(190,70,150,0) 40%)",
        "radial-gradient(circle at 20% 78%, rgba(120,80,230,0.6) 0%, rgba(120,80,230,0) 44%)",
        "radial-gradient(circle at 90% 96%, rgba(40,150,175,0.5) 0%, rgba(40,150,175,0) 38%)",
        "linear-gradient(180deg, #16152e 0%, #1f1a3a 55%, #2c1b3d 100%)",
      ].join(", "),
    },
  },
  // The original: nothing to change.
  mint: { light: {}, dark: {} },
  ocean: {
    light: {
      ...accent("#1f6fd0", "#8cbcf5", "#1759ab", "#2478dc"),
      ...canvas("#f0f5fc", "#e3edf9", "#d6e3f4"),
    },
    dark: accent("#3d8ef0", "#8cbcf5", "#2f74cc", "#2f7fe0"),
  },
  sunset: {
    light: {
      ...accent("#c9455a", "#f3a3ae", "#a83548", "#d24e62"),
      ...canvas("#fdf3f0", "#f9e6e1", "#f2d8d2"),
    },
    dark: accent("#e8647a", "#f3a3ae", "#c44f63", "#d9566b"),
  },
  grape: {
    light: {
      ...accent("#6f4bd8", "#b9a5f2", "#5938b8", "#7854e0"),
      ...canvas("#f5f1fd", "#ebe4fa", "#ddd3f3"),
    },
    dark: accent("#8b6cf0", "#b9a5f2", "#7055cf", "#7b5ce2"),
  },
  bubblegum: {
    light: {
      ...accent("#bf3a8c", "#eea0cf", "#9d2c72", "#c84495"),
      ...canvas("#fdf1f8", "#f9e3f0", "#f2d3e6"),
    },
    dark: accent("#e05aa8", "#eea0cf", "#bd4689", "#cf4c9a"),
  },
};

/**
 * The themes in the order they are offered, each with its swatch colour.
 * Two come with the app; the rest are part of Premium.
 */
const ALL_ACCENTS: {
  id: ThemeAccent;
  swatch: string;
  premium: boolean;
}[] = [
  { id: "mint", swatch: "#0e8d6b", premium: false },
  { id: "ocean", swatch: "#2478dc", premium: false },
  { id: "sunset", swatch: "#d24e62", premium: true },
  { id: "grape", swatch: "#7854e0", premium: true },
  { id: "bubblegum", swatch: "#c84495", premium: true },
  { id: "glass", swatch: "#b7c3f3", premium: true },
];

// Glass is offered only where the phone can draw it.
export const THEME_ACCENTS = ALL_ACCENTS.filter(
  (option) => option.id !== "glass" || GLASS_AVAILABLE
);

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

  const [savedAccent, setAccentState] = useState<ThemeAccent>("mint");
  // Glass needs iOS 26; a phone that cannot draw it gets the default look.
  const accentName: ThemeAccent =
    savedAccent === "glass" && !GLASS_AVAILABLE ? "mint" : savedAccent;

  useEffect(() => {
    AsyncStorage.getItem("themeAccent")
      .then((saved) => {
        if (saved && saved in ACCENTS) setAccentState(saved as ThemeAccent);
      })
      .catch((error) => console.error("Failed to load theme colour:", error));
  }, []);

  const setAccent = useCallback((next: ThemeAccent) => {
    setAccentState(next);
    AsyncStorage.setItem("themeAccent", next).catch((error) =>
      console.error("Failed to save theme colour:", error)
    );
  }, []);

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
      accent: accentName,
      setAccent,
      backdropImage: ACCENTS[accentName].image?.[isDark ? "dark" : "light"],
      glass: accentName === "glass",
      colors: isDark
        ? { ...darkColors, ...ACCENTS[accentName].dark }
        : { ...lightColors, ...ACCENTS[accentName].light },
    }),
    [theme, isDark, toggleTheme, setTheme, accentName, setAccent]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
};
