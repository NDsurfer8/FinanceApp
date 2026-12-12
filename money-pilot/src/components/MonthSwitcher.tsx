import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { useTheme } from "../contexts/ThemeContext";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";
import { tapFeedback } from "../utils/feedback";
import { BandFill } from "./ui/Card";

// The band on the little calendar page, one colour per month, moving
// through the year like the seasons: icy blues in winter, greens in
// spring, warm tones in summer and autumn. Moving between months is then
// visible at a glance.
const MONTH_COLORS = [
  "#3b82f6", // January
  "#ec4899", // February
  "#14b8a6", // March
  "#22c55e", // April
  "#84cc16", // May
  "#eab308", // June
  "#f97316", // July
  "#ef4444", // August
  "#d97706", // September
  "#b45309", // October
  "#8b5cf6", // November
  "#0ea5e9", // December
];

/**
 * The top of both tabs, in place of a navigation bar: the month as the
 * title and the settings gear. Both tabs share the same month, so switching
 * here switches everywhere. Swiping across the bar moves a month at a time;
 * tapping the title opens the year, where any month can be picked. Away
 * from the current month, one button comes back to it.
 */
export const MonthSwitcher: React.FC<{
  /** The bar is the top of the screen's colour band (see BandFill). */
  onBand?: boolean;
}> = ({ onBand }) => {
  const { colors } = useTheme();
  // On the band: its own ink, and soft fills instead of surfaces.
  const tint = onBand;
  const ink = tint ? colors.onBand : colors.text;
  const fill = tint ? colors.bandSoft : colors.surface;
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

  // Swipe left for the next month, right for the one before, like turning
  // the pages of a calendar.
  const swipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-20, 20])
    .failOffsetY([-14, 14])
    .onEnd((event) => {
      if (Math.abs(event.translationX) > 36) {
        move(event.translationX < 0 ? 1 : -1);
      }
    });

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
        { backgroundColor: fill, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Ionicons name={icon} size={19} color={ink} />
    </Pressable>
  );

  return (
    <GestureDetector gesture={swipe}>
    <View
      style={[
        styles.bar,
        { paddingTop: insets.top + 8 },
        tint ? styles.onBand : { backgroundColor: colors.background },
      ]}
    >
      {tint && <BandFill />}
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
        <View style={[styles.page, { backgroundColor: fill }]}>
          <View
            style={[
              styles.pageTop,
              { backgroundColor: MONTH_COLORS[selectedMonth.getMonth()] },
            ]}
          />
          <Text style={[styles.pageYear, { color: ink }]}>
            {selectedMonth.getFullYear()}
          </Text>
        </View>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[styles.titleText, { color: ink }]}
        >
          {label}
        </Text>
        {/* Says the title can be tapped to pick a month. */}
        <Ionicons name="chevron-down" size={18} color={tint ? ink : colors.textTertiary} />
      </Pressable>

      {!isCurrent && (
        <Pressable
          onPress={() => {
            tapFeedback();
            setSelectedMonth(new Date(now.getFullYear(), now.getMonth(), 1));
          }}
          hitSlop={6}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.today,
            { backgroundColor: fill, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Text style={[styles.todayText, { color: tint ? ink : colors.primary }]}>
            {t("home.today")}
          </Text>
        </Pressable>
      )}
      {/* The month day by day: what each day had and what went out. */}
      {button(
        "calendar-outline",
        () => {
          tapFeedback();
          navigation.navigate("Calendar");
        },
        t("calendar.open")
      )}
      {button(
        "settings-outline",
        () => {
          tapFeedback();
          navigation.navigate("Settings");
        },
        t("navigation.settings")
      )}
    </View>
    </GestureDetector>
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
  onBand: { overflow: "hidden" },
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
  today: {
    height: 40,
    borderRadius: 20,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  todayText: { fontSize: 15, fontWeight: "700" },
  button: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
});
