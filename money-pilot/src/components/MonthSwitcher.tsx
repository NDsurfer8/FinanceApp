import React from "react";
import { ActionSheetIOS, Alert, Platform, Pressable, StyleSheet, View } from "react-native";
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

/**
 * The top of both tabs, in place of a navigation bar: the date (or the
 * month on screen) as the title, the calendar and the settings gear. Both
 * tabs share the same month, so switching here switches everywhere.
 * Swiping across the bar moves a month at a time; the calendar opens the
 * month day by day or the whole year, where any month can be picked. Away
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

  // The title: today's date in the current month ("December 12"), the
  // month with its year in another year ("March 2027"), otherwise the month.
  const written = isCurrent
    ? now.toLocaleDateString(i18n.language, { month: "long", day: "numeric" })
    : selectedMonth.toLocaleDateString(
        i18n.language,
        selectedMonth.getFullYear() === now.getFullYear()
          ? { month: "long" }
          : { month: "long", year: "numeric" }
      );
  // Only the first letter is raised: some languages write months in small
  // letters, and words such as "de" in "12 de diciembre" stay as they are.
  const label = written.charAt(0).toUpperCase() + written.slice(1);

  // The calendar button: the month day by day, or the whole year.
  const openCalendar = () => {
    tapFeedback();
    const month = t("calendar.open");
    const year = t("calendar.year_view");
    const go = (screen: "Calendar" | "Year") => navigation.navigate(screen);
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [month, year, t("common.cancel")], cancelButtonIndex: 2 },
        (index) => {
          if (index === 0) go("Calendar");
          if (index === 1) go("Year");
        }
      );
    } else {
      Alert.alert(undefined as unknown as string, undefined, [
        { text: month, onPress: () => go("Calendar") },
        { text: year, onPress: () => go("Year") },
        { text: t("common.cancel"), style: "cancel" },
      ]);
    }
  };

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
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        accessibilityRole="header"
        style={[styles.titleText, { color: ink }]}
      >
        {label}
      </Text>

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
      {/* The month day by day, or the whole year. */}
      {button("calendar-outline", openCalendar, t("calendar.title"))}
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
  titleText: {
    flex: 1,
    fontSize: 30,
    fontWeight: "800",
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
