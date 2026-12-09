import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { useTheme } from "../contexts/ThemeContext";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";
import { tapFeedback } from "../utils/feedback";

/**
 * The top of both tabs, in place of a navigation bar: the month as the
 * title, previous / next, and the settings gear. Both tabs share the same
 * month, so switching here switches everywhere. Tapping the title opens the
 * year, where any month (including the current one) can be picked.
 */
export const MonthSwitcher: React.FC = () => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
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

  // The year is shown on the calendar page beside the title.
  const label = selectedMonth.toLocaleDateString(i18n.language, {
    month: "long",
  });

  const button = (
    icon: keyof typeof Ionicons.glyphMap,
    onPress: () => void,
    accessibilityLabel?: string
  ) => (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors.surface, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Ionicons name={icon} size={19} color={colors.text} />
    </Pressable>
  );

  return (
    <View
      style={[
        styles.bar,
        { paddingTop: insets.top + 8, backgroundColor: colors.background },
      ]}
    >
      <Pressable
        onPress={() => {
          tapFeedback();
          navigation.navigate("Year");
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label} ${selectedMonth.getFullYear()}`}
        style={({ pressed }) => [styles.title, pressed && { opacity: 0.6 }]}
      >
        {/* A small calendar page showing the year: the way into the year
            view. */}
        <View style={[styles.page, { backgroundColor: colors.surface }]}>
          <View
            style={[styles.pageTop, { backgroundColor: colors.primary }]}
          />
          <Text style={[styles.pageYear, { color: colors.text }]}>
            {selectedMonth.getFullYear()}
          </Text>
        </View>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[styles.titleText, { color: colors.text }]}
        >
          {label}
        </Text>
      </Pressable>

      {button("chevron-back", () => move(-1))}
      {button("chevron-forward", () => move(1))}
      {button(
        "settings-outline",
        () => {
          tapFeedback();
          navigation.navigate("Settings");
        },
        t("navigation.settings")
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  title: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  page: {
    width: 44,
    height: 44,
    borderRadius: 11,
    overflow: "hidden",
    alignItems: "center",
  },
  pageTop: { alignSelf: "stretch", height: 11 },
  pageYear: {
    fontSize: 13,
    fontWeight: "800",
    marginTop: 7,
    fontVariant: ["tabular-nums"],
  },
  titleText: {
    flexShrink: 1,
    fontSize: 30,
    fontWeight: "800",
    textTransform: "capitalize",
  },
  button: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
});
