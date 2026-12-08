import React from "react";
import { Platform, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "./Text";
import { useTheme } from "../../contexts/ThemeContext";
import { tapFeedback } from "../../utils/feedback";

interface HeaderButtonProps {
  /** Glyph for an icon button. Leave out when `label` is given. */
  icon?: keyof typeof Ionicons.glyphMap;
  /** Text for a confirming action such as Save. */
  label?: string;
  onPress: () => void;
  accessibilityLabel?: string;
  disabled?: boolean;
}

/**
 * Button for the native navigation bar: an icon, or a short word for the
 * confirming action. On iOS 26 the system wraps bar items in glass by
 * itself, so this only draws the content.
 */
export const HeaderButton: React.FC<HeaderButtonProps> = ({
  icon,
  label,
  onPress,
  accessibilityLabel,
  disabled,
}) => {
  const { colors } = useTheme();

  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        tapFeedback();
        onPress();
      }}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => ({
        minWidth: 36,
        height: 36,
        paddingHorizontal: label ? 8 : 0,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.35 : pressed ? 0.5 : 1,
        marginHorizontal: Platform.OS === "android" ? 4 : 0,
      })}
    >
      {label ? (
        <Text
          numberOfLines={1}
          style={{ fontSize: 17, fontWeight: "700", color: colors.primary }}
        >
          {label}
        </Text>
      ) : (
        <Ionicons name={icon} size={22} color={colors.text} />
      )}
    </Pressable>
  );
};
