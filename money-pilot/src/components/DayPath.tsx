import React, { useMemo, useState } from "react";
import { LayoutChangeEvent, StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";

/**
 * Where the money is heading: today, and the next days as they stand if
 * nothing more is spent today, joined by a line that climbs while money is
 * kept and drops when it is spent. Today's bubble holds the short sum that
 * makes today's amount: what earlier days left, today's own share, what
 * went today, and what is left.
 *
 * Every figure comes from the same sums as today's amount (see
 * monthSummary.spendableToday and daysAhead); this only draws them.
 */
export const DayPath: React.FC<{
  today: { fromEarlier: number; share: number; spent: number; left: number };
  ahead: { date: number; amount: number }[];
}> = ({ today, ahead }) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [width, setWidth] = useState(0);
  const over = today.left < 0;
  const accent = over ? colors.warning : colors.primary;
  const signed = (value: number, sign: "+" | "−") =>
    `${value < 0 ? (sign === "+" ? "−" : "+") : sign}${formatCurrency(Math.abs(value))}`;

  // Where each bubble sits: across the width, and up for more money.
  const values = [today.left, ...ahead.map((day) => day.amount)];
  const low = Math.min(...values, 0);
  const high = Math.max(...values, 1);
  const columns = values.length;
  // Today on the left; the days ahead share the rest of the width, each
  // narrower on a small phone so none overlap.
  const rest = Math.max(width - TODAY_W, 0);
  const dayW = Math.min(DAY_W, columns > 1 ? rest / (columns - 1) - 8 : DAY_W);
  const point = (index: number) => {
    const x =
      index === 0 ? TODAY_W / 2 : TODAY_W + rest * ((index - 0.5) / (columns - 1));
    // Today's bubble is the tallest: keep the line's ends within the box.
    const top = 48;
    const bottom = HEIGHT - 70;
    const y = bottom - ((values[index] - low) / (high - low || 1)) * (bottom - top);
    return { x, y };
  };

  // The line between neighbouring bubbles, drawn as a thin bar turned to
  // the angle between them.
  const segment = (from: number, to: number) => {
    const a = point(from);
    const b = point(to);
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    return (
      <View
        key={`line-${from}`}
        pointerEvents="none"
        style={[
          styles.line,
          {
            width: length,
            left: (a.x + b.x) / 2 - length / 2,
            top: (a.y + b.y) / 2 - 1.5,
            transform: [{ rotate: `${angle}rad` }],
            backgroundColor: colors.textTertiary,
          },
        ]}
      />
    );
  };

  const place = (index: number, w: number, h: number) => {
    const { x, y } = point(index);
    return {
      left: Math.min(Math.max(x - w / 2, 0), Math.max(width - w, 0)),
      top: Math.min(Math.max(y - h / 2, 0), HEIGHT - h),
    };
  };

  return (
    <View
      style={styles.box}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 && (
        <Animated.View entering={FadeIn.duration(220)} style={StyleSheet.absoluteFill}>
          {values.slice(1).map((_, index) => segment(index, index + 1))}

          {/* Today: the short sum. */}
          <View
            accessible
            accessibilityLabel={`${t("home.today")}: ${formatCurrency(today.left)}`}
            style={[styles.today, { borderColor: accent }, place(0, TODAY_W, TODAY_H)]}
          >
            <View style={[styles.todayTag, { backgroundColor: accent }]}>
              <Text style={styles.todayTagText}>{t("home.today")}</Text>
            </View>
            <Text style={styles.small}>{t("calendar.from_before")}</Text>
            <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
              {signed(today.fromEarlier, "+")}
            </Text>
            <Text style={styles.small}>{t("calendar.share")}</Text>
            <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
              {formatCurrency(today.share)}
            </Text>
            {today.spent !== 0 && (
              <Text style={[styles.spent, { color: colors.warning }]} numberOfLines={1} adjustsFontSizeToFit>
                {signed(today.spent, "−")}
              </Text>
            )}
            <View style={styles.rule} />
            <Text style={[styles.total, { color: accent }]} numberOfLines={1} adjustsFontSizeToFit>
              {over ? `−${formatCurrency(-today.left)}` : formatCurrency(today.left)}
            </Text>
          </View>

          {/* The days ahead, if nothing more is spent today. */}
          {ahead.map((day, index) => (
            <View
              key={day.date}
              accessible
              accessibilityLabel={`${new Date(day.date).toLocaleDateString(i18n.language, {
                weekday: "long",
              })}: ${formatCurrency(day.amount)}`}
              style={[styles.day, { width: dayW }, place(index + 1, dayW, DAY_H)]}
            >
              <Text style={styles.small}>
                {new Date(day.date).toLocaleDateString(i18n.language, { weekday: "short" })}
              </Text>
              <Text style={styles.dayValue} numberOfLines={1} adjustsFontSizeToFit>
                {formatCurrency(day.amount)}
              </Text>
            </View>
          ))}
        </Animated.View>
      )}
    </View>
  );
};

const HEIGHT = 270;
const TODAY_W = 132;
const TODAY_H = 196;
const DAY_W = 108;
const DAY_H = 64;

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    box: { height: HEIGHT, marginHorizontal: 12, marginBottom: 12 },
    line: { position: "absolute", height: 3, borderRadius: 2 },
    today: {
      position: "absolute",
      width: TODAY_W,
      minHeight: TODAY_H,
      borderRadius: 26,
      borderWidth: 3,
      paddingTop: 22,
      paddingBottom: 10,
      paddingHorizontal: 10,
      alignItems: "center",
      backgroundColor: colors.backdrop,
    },
    todayTag: {
      position: "absolute",
      top: -12,
      paddingHorizontal: 12,
      paddingVertical: 3,
      borderRadius: 999,
    },
    todayTagText: { fontSize: 13, fontWeight: "800", color: colors.buttonText },
    small: { fontSize: 12, fontWeight: "600", color: colors.textSecondary },
    value: {
      fontSize: 17,
      fontWeight: "800",
      color: colors.text,
      marginBottom: 2,
      fontVariant: ["tabular-nums"],
    },
    spent: { fontSize: 16, fontWeight: "700", marginTop: 2, fontVariant: ["tabular-nums"] },
    rule: {
      alignSelf: "stretch",
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginVertical: 6,
    },
    total: { fontSize: 20, fontWeight: "800", fontVariant: ["tabular-nums"] },
    day: {
      position: "absolute",
      height: DAY_H,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.backdrop,
    },
    dayValue: {
      fontSize: 18,
      fontWeight: "800",
      color: colors.text,
      fontVariant: ["tabular-nums"],
      paddingHorizontal: 6,
    },
  });
