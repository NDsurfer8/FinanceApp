import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from "@expo-google-fonts/plus-jakarta-sans";
import {
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
} from "@expo-google-fonts/bricolage-grotesque";

// Body text: Plus Jakarta Sans. The lighter keys map to Regular so existing
// call sites keep working without loading weights the app never shows.
export const fontFamily = {
  thin: "PlusJakartaSans_400Regular",
  extraLight: "PlusJakartaSans_400Regular",
  light: "PlusJakartaSans_400Regular",
  regular: "PlusJakartaSans_400Regular",
  medium: "PlusJakartaSans_500Medium",
  semiBold: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
  extraBold: "PlusJakartaSans_800ExtraBold",
  black: "PlusJakartaSans_800ExtraBold",
};

// Display text (screen titles, large amounts): Bricolage Grotesque.
export const displayFontFamily = {
  semiBold: "BricolageGrotesque_600SemiBold",
  bold: "BricolageGrotesque_700Bold",
  extraBold: "BricolageGrotesque_800ExtraBold",
};

export const fontsToLoad = {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
};

// Text at or above this size is treated as display text when it is bold.
const DISPLAY_MIN_SIZE = 24;

/**
 * Picks the font file for a given weight and size, so screens can keep
 * writing plain `fontWeight` / `fontSize` styles.
 */
export const resolveFontFamily = (
  weight: string | number | undefined,
  size: number
): string => {
  const w =
    weight === "bold"
      ? 700
      : weight === "normal" || weight === undefined
      ? 400
      : Number(weight) || 400;

  if (size >= DISPLAY_MIN_SIZE && w >= 600) {
    if (w >= 800) return displayFontFamily.extraBold;
    if (w >= 700) return displayFontFamily.bold;
    return displayFontFamily.semiBold;
  }

  if (w >= 800) return fontFamily.extraBold;
  if (w >= 700) return fontFamily.bold;
  if (w >= 600) return fontFamily.semiBold;
  if (w >= 500) return fontFamily.medium;
  return fontFamily.regular;
};
