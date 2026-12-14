import React from "react";
import { StyleSheet, View, type ViewProps } from "react-native";
import { useTheme, ThemeColors } from "../../contexts/ThemeContext";
import { seeThrough } from "../../utils/color";

// Loaded only where the glass module exists, so builds without it never
// touch the native view.
const glassView = (): React.ComponentType<any> =>
  require("expo-glass-effect").GlassView;

/**
 * A card. In the Glass theme it is a pane of real Liquid Glass that blurs
 * and bends the colour behind it; in every other theme it is a plain view
 * and the caller's own background colour applies.
 */
export const Card: React.FC<ViewProps> = ({ style, children, ...rest }) => {
  const { glass, isDark } = useTheme();
  if (!glass) {
    return (
      <View style={style} {...rest}>
        {children}
      </View>
    );
  }
  const GlassView = glassView();
  return (
    <GlassView
      glassEffectStyle="regular"
      colorScheme={isDark ? "dark" : "light"}
      style={[style, styles.clear]}
      {...rest}
    >
      {children}
    </GlassView>
  );
};

/**
 * The same pane for a card that is itself a button: put it first inside the
 * pressable and give the pressable `glassClear` when `glass` is on. `tint`
 * colours the glass (as the band is tinted with the theme's colour).
 */
export const GlassFill: React.FC<{ radius: number; tint?: string }> = ({ radius, tint }) => {
  const { glass, isDark } = useTheme();
  if (!glass) return null;
  const GlassView = glassView();
  return (
    <GlassView
      glassEffectStyle="regular"
      tintColor={tint}
      colorScheme={isDark ? "dark" : "light"}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
    />
  );
};

/**
 * The colour band at the top of each tab, drawn behind its contents: the
 * theme's own colour (chosen in Settings), as a solid fill, or in the Glass
 * theme as a pane of Liquid Glass tinted with it. The caller gives the
 * band its shape and `overflow: "hidden"`, so the glass is cut to it.
 */
export const BandFill: React.FC = () => {
  const { glass, isDark, colors } = useTheme();
  if (!glass) {
    return (
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.hero }]}
      />
    );
  }
  const GlassView = glassView();
  return (
    <GlassView
      glassEffectStyle="regular"
      tintColor={colors.hero}
      colorScheme={isDark ? "dark" : "light"}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    />
  );
};

const styles = StyleSheet.create({
  clear: { backgroundColor: "transparent" },
});

export const glassClear = styles.clear;

/**
 * The panel at the top of Spent and Plan: outlined in the theme's colour
 * over a faint, see-through tint of it, like the bubbles on Today's chart.
 * Its words use the page's own text colours, so they read in light and dark.
 */
export const bandPane = (colors: ThemeColors) => ({
  borderWidth: 2,
  borderColor: colors.primary,
  backgroundColor: seeThrough(colors.primary, 0.12),
  // Large, smooth corners (Apple's continuous curve), like the tab bar's.
  borderRadius: 36,
  borderCurve: "continuous" as const,
  marginHorizontal: 16,
});
