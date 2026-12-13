// The app's design scale: the few sizes everything is drawn from, so every
// screen looks like part of one app. New styles should pick from here
// rather than invent a number. (Existing screens were moved onto these
// steps; colours live in contexts/ThemeContext.)

/**
 * Text, after Apple's text styles. Each has one size and one weight; money
 * shown large uses the display sizes. Line heights keep wrapped lines even.
 */
export const type = {
  /** Big money figures: today's number, a month total. */
  hero: { fontSize: 72, fontWeight: "800", lineHeight: 80 },
  display: { fontSize: 56, fontWeight: "800", lineHeight: 64 },
  amount: { fontSize: 40, fontWeight: "800", lineHeight: 46 },
  largeTitle: { fontSize: 34, fontWeight: "800", lineHeight: 41 },
  title1: { fontSize: 28, fontWeight: "800", lineHeight: 34 },
  title2: { fontSize: 22, fontWeight: "700", lineHeight: 28 },
  title3: { fontSize: 20, fontWeight: "700", lineHeight: 25 },
  headline: { fontSize: 17, fontWeight: "700", lineHeight: 22 },
  body: { fontSize: 17, fontWeight: "500", lineHeight: 22 },
  callout: { fontSize: 16, fontWeight: "600", lineHeight: 21 },
  subhead: { fontSize: 15, fontWeight: "600", lineHeight: 20 },
  footnote: { fontSize: 13, fontWeight: "600", lineHeight: 18 },
  caption: { fontSize: 12, fontWeight: "600", lineHeight: 16 },
} as const;

/** Corners: thin bars, chips and icons, buttons and inputs, cards, panels. */
export const radius = {
  bar: 4,
  chip: 10,
  control: 16,
  card: 22,
  panel: 28,
  /** Fully round ends (half the height). */
  pill: 999,
} as const;

/** Spacing, on a 4-point grid. */
export const space = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

/**
 * Depth: a resting card barely lifts; something floating over the page (the
 * dock, the + button, a sheet) casts a soft, wider shadow. Tinted with the
 * theme's shadow colour.
 */
export const shadow = (color: string) =>
  ({
    card: {
      shadowColor: color,
      shadowOpacity: 0.06,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 2,
    },
    float: {
      shadowColor: color,
      shadowOpacity: 0.16,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
      elevation: 6,
    },
  }) as const;
