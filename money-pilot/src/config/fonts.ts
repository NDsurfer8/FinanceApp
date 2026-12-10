import {
  Nunito_400Regular,
  Nunito_500Medium,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
} from "@expo-google-fonts/nunito";
import {
  Fredoka_500Medium,
  Fredoka_600SemiBold,
  Fredoka_700Bold,
} from "@expo-google-fonts/fredoka";

// Body text: Nunito, a rounded sans that stays easy to read in lists and
// small labels. The lighter keys map to Regular so existing call sites keep
// working without loading weights the app never shows.
export const fontFamily = {
  thin: "Nunito_400Regular",
  extraLight: "Nunito_400Regular",
  light: "Nunito_400Regular",
  regular: "Nunito_400Regular",
  medium: "Nunito_500Medium",
  semiBold: "Nunito_600SemiBold",
  bold: "Nunito_700Bold",
  extraBold: "Nunito_800ExtraBold",
  black: "Nunito_800ExtraBold",
};

// Display text (screen titles, large amounts): Fredoka, soft and bubbly.
// It is heavy by nature, so each step uses one weight lighter than asked.
// Scripts it does not cover (Cyrillic, Chinese, Japanese, Hindi, Arabic)
// fall back to the system typeface automatically.
export const displayFontFamily = {
  semiBold: "Fredoka_500Medium",
  bold: "Fredoka_600SemiBold",
  extraBold: "Fredoka_700Bold",
};

export const fontsToLoad = {
  Nunito_400Regular,
  Nunito_500Medium,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  Fredoka_500Medium,
  Fredoka_600SemiBold,
  Fredoka_700Bold,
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
