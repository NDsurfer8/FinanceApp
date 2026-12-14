import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "./Text";
import { useTheme } from "../../contexts/ThemeContext";
import { tapFeedback } from "../../utils/feedback";

// One size for every close and back button on a sheet, matching the
// buttons in the native navigation bar (see HeaderButton): a 36pt target
// with a 22pt glyph.
export const SHEET_BUTTON_SIZE = 36;
const GLYPH_SIZE = 22;

interface CloseButtonProps {
  onPress: () => void;
  /** "close" to dismiss a sheet, "chevron-back" to go back a step. */
  icon?: "close" | "chevron-back";
  accessibilityLabel?: string;
}

/** The round close / back button used on every sheet that draws its own. */
export const CloseButton: React.FC<CloseButtonProps> = ({
  onPress,
  icon = "close",
  accessibilityLabel,
}) => {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => {
        tapFeedback();
        onPress();
      }}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors.surface },
        pressed && { opacity: 0.5 },
      ]}
    >
      <Ionicons name={icon} size={GLYPH_SIZE} color={colors.text} />
    </Pressable>
  );
};

interface SheetHeaderProps {
  title: string;
  onClose: () => void;
  closeLabel?: string;
  /** A back arrow instead of the cross, for a step inside a sheet. */
  icon?: "close" | "chevron-back";
}

/**
 * The top of a sheet: close button on the left, title in the middle. No
 * dividing line, so the sheet's rounded top reads as one clean surface.
 */
export const SheetHeader: React.FC<SheetHeaderProps> = ({
  title,
  onClose,
  closeLabel,
  icon,
}) => {
  const { colors } = useTheme();
  return (
    <View style={styles.header}>
      <CloseButton onPress={onClose} accessibilityLabel={closeLabel} icon={icon} />
      <Text
        numberOfLines={1}
        style={[styles.title, { color: colors.text }]}
        accessibilityRole="header"
      >
        {title}
      </Text>
      {/* Balances the button so the title is truly centred. */}
      <View style={{ width: SHEET_BUTTON_SIZE }} />
    </View>
  );
};

const styles = StyleSheet.create({
  button: {
    width: SHEET_BUTTON_SIZE,
    height: SHEET_BUTTON_SIZE,
    borderRadius: SHEET_BUTTON_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
  },
  title: { flex: 1, textAlign: "center", fontSize: 17, fontWeight: "700" },
});
