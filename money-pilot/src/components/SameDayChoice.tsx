import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { useTheme } from "../contexts/ThemeContext";
import { tapFeedback } from "../utils/feedback";

/**
 * "Already in this balance?" for one item due today (README D19): Yes or
 * No, or neither until it is tapped (not answered). Used by Update balance
 * and Setup, beside the item's name and amount.
 */
export const SameDayChoice: React.FC<{
  value: boolean | undefined;
  onChange: (value: boolean) => void;
  /** The item, for screen readers. */
  label: string;
}> = ({ value, onChange, label }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {([true, false] as const).map((option) => {
        const on = value === option;
        return (
          <Pressable
            key={String(option)}
            onPress={() => {
              if (!on) tapFeedback();
              onChange(option);
            }}
            hitSlop={6}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={({ pressed }) => [
              styles.option,
              { backgroundColor: on ? (option ? colors.success : colors.surfaceSolid) : colors.surfaceSecondary },
              pressed && { opacity: 0.6 },
            ]}
          >
            <Text style={[styles.text, { color: on ? (option ? "#ffffff" : colors.text) : colors.textSecondary }]}>
              {t(option ? "common.yes" : "common.no")}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 6 },
  option: {
    minWidth: 48,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderCurve: "continuous",
    alignItems: "center",
  },
  text: { fontSize: 14, fontWeight: "600" },
});
