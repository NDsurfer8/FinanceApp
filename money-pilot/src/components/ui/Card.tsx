import React from "react";
import { StyleSheet, View, type ViewProps } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";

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
 * pressable and give the pressable `glassClear` when `glass` is on.
 */
export const GlassFill: React.FC<{ radius: number }> = ({ radius }) => {
  const { glass, isDark } = useTheme();
  if (!glass) return null;
  const GlassView = glassView();
  return (
    <GlassView
      glassEffectStyle="regular"
      colorScheme={isDark ? "dark" : "light"}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
    />
  );
};

const styles = StyleSheet.create({
  clear: { backgroundColor: "transparent" },
});

export const glassClear = styles.clear;
