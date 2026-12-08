import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { useTheme } from "../contexts/ThemeContext";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";
import { tapFeedback } from "../utils/feedback";

/**
 * Previous / next month. Both tabs share the same month, so switching here
 * switches everywhere. Tapping the label jumps back to the current month.
 */
export const MonthSwitcher: React.FC = () => {
  const { colors } = useTheme();
  const { i18n } = useTranslation();
  const { selectedMonth, setSelectedMonth } = useSelectedMonth();

  const now = new Date();
  const isCurrent =
    selectedMonth.getMonth() === now.getMonth() &&
    selectedMonth.getFullYear() === now.getFullYear();

  const move = (delta: number) => {
    tapFeedback();
    setSelectedMonth(
      new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + delta, 1)
    );
  };

  const label = selectedMonth.toLocaleDateString(i18n.language, {
    month: "long",
    year: "numeric",
  });

  const arrow = (icon: "chevron-back" | "chevron-forward", delta: number) => (
    <Pressable
      onPress={() => move(delta)}
      hitSlop={8}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.arrow,
        { backgroundColor: colors.surfaceSecondary, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Ionicons name={icon} size={18} color={colors.text} />
    </Pressable>
  );

  return (
    <View style={styles.row}>
      {arrow("chevron-back", -1)}
      <Pressable
        disabled={isCurrent}
        onPress={() => {
          tapFeedback();
          setSelectedMonth(new Date());
        }}
        style={styles.label}
      >
        <Text style={[styles.labelText, { color: colors.text }]}>{label}</Text>
        {!isCurrent && (
          <Ionicons
            name="return-up-back"
            size={14}
            color={colors.primary}
            style={{ marginLeft: 6 }}
          />
        )}
      </Pressable>
      {arrow("chevron-forward", 1)}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  arrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  labelText: {
    fontSize: 17,
    fontWeight: "600",
    textTransform: "capitalize",
  },
});
