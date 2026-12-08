import React from "react";
import { Platform, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../contexts/ThemeContext";
import { tapFeedback } from "../../utils/feedback";

interface HeaderButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  accessibilityLabel: string;
}

/**
 * Icon button for the native navigation bar. On iOS 26 the system wraps bar
 * items in glass by itself, so this only draws the glyph.
 */
export const HeaderButton: React.FC<HeaderButtonProps> = ({
  icon,
  onPress,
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
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.5 : 1,
        marginHorizontal: Platform.OS === "android" ? 4 : 0,
      })}
    >
      <Ionicons name={icon} size={22} color={colors.text} />
    </Pressable>
  );
};
