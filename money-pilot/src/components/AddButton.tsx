import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../contexts/ThemeContext";
import { PressableScale } from "./ui/PressableScale";

// On iPhone the tab bar floats over the bottom of the screen (wider with
// three tabs), so the button sits above it: the phone's bottom edge, the
// bar, and a little room. On Android the screen already ends above the bar.
const ABOVE_TAB_BAR = Platform.OS === "ios" ? 74 : 16;

/** How far up from the bottom the + (and anything beside it) sits. */
export const useFloatingBottom = () => {
  const insets = useSafeAreaInsets();
  return Platform.OS === "ios" ? insets.bottom + ABOVE_TAB_BAR : ABOVE_TAB_BAR;
};

/**
 * The round + in the corner of Today and Spent: logging what is spent is
 * the one thing done every day.
 */
export const AddButton: React.FC<{
  onPress: () => void;
  accessibilityLabel: string;
}> = ({ onPress, accessibilityLabel }) => {
  const { colors } = useTheme();
  const bottom = useFloatingBottom();
  return (
    <View pointerEvents="box-none" style={[styles.area, { bottom }]}>
      <PressableScale
        haptic
        scaleTo={0.92}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={[
          styles.button,
          { backgroundColor: colors.primary, shadowColor: colors.shadow },
        ]}
      >
        <Ionicons name="add" size={32} color={colors.buttonText} />
      </PressableScale>
    </View>
  );
};

const styles = StyleSheet.create({
  area: { position: "absolute", right: 20 },
  button: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
});
