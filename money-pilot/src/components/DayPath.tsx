import React, { useEffect, useMemo, useState } from "react";
import { LayoutChangeEvent, StyleSheet, View } from "react-native";
import Animated, {
  FadeIn,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { PressableScale } from "./ui/PressableScale";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";

export type PathDay = {
  date: number;
  /** What the day has to spend (today: what is left of it). */
  amount: number;
  /** Its own share, and what the days before it left. */
  share: number;
  fromEarlier: number;
  /** Spent on it so far (today only). */
  spent?: number;
  isToday?: boolean;
};

// A little bounce: it overshoots once and settles.
const SPRING = { damping: 12, stiffness: 190, mass: 0.7 };

const HEIGHT = 196;
// The line's lowest and highest points, inside the box.
const LOW_Y = HEIGHT - 36;
const HIGH_Y = 36;
const BUBBLE_W = 92;
const BUBBLE_H = 52;
const OPEN_W = 116;
const OPEN_H = 168;
/** At most this many days are drawn (today and two ahead). */
const MAX_DAYS = 3;

/**
 * Where the money is heading: today and the next days, as they stand if
 * nothing more is spent today, joined by a line that climbs while money is
 * kept and drops when it is spent. Every day looks the same, its name and
 * its amount; tapping one springs it open to show how that amount is made
 * up. When an amount changes, its day springs to its new height and the
 * line follows.
 *
 * Every figure comes from the same sums as today's amount (see
 * monthSummary.spendableToday and daysAhead); this only draws them.
 */
export const DayPath: React.FC<{ days: PathDay[] }> = ({ days: given }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const days = given.slice(0, MAX_DAYS);
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState<number | null>(null);

  // Each day's point on the line, moved by springs. A fixed number of them,
  // so the hooks are the same on every render.
  const xs = [useSharedValue(0), useSharedValue(0), useSharedValue(0)];
  const ys = [useSharedValue(LOW_Y), useSharedValue(LOW_Y), useSharedValue(LOW_Y)];

  const values = days.map((day) => day.amount);
  const low = Math.min(...values, 0);
  const high = Math.max(...values, 1);
  const column = width / Math.max(days.length, 1);
  const bubbleW = Math.max(Math.min(BUBBLE_W, column - 8), 60);
  const target = (index: number) => ({
    x: column * (index + 0.5),
    y: LOW_Y - ((values[index] - low) / (high - low || 1)) * (LOW_Y - HIGH_Y),
  });

  useEffect(() => {
    if (!width) return;
    days.forEach((_, index) => {
      const { x, y } = target(index);
      // The first time: straight there; after that, a spring.
      if (xs[index].value === 0) {
        xs[index].value = x;
        ys[index].value = y;
      } else {
        xs[index].value = withSpring(x, SPRING);
        ys[index].value = withSpring(y, SPRING);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, days.length, values.join("|")]);

  return (
    <View
      style={styles.box}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 && (
        <Animated.View entering={FadeIn.duration(220)} style={StyleSheet.absoluteFill}>
          {days.slice(1).map((_, index) => (
            <Segment
              key={`line-${index}`}
              ax={xs[index]}
              ay={ys[index]}
              bx={xs[index + 1]}
              by={ys[index + 1]}
              color={colors.textTertiary}
            />
          ))}
          {days.map((day, index) => (
            <Bubble
              key={day.date}
              day={day}
              x={xs[index]}
              y={ys[index]}
              width={width}
              closedW={bubbleW}
              open={open === index}
              onToggle={() => setOpen(open === index ? null : index)}
              styles={styles}
              colors={colors}
            />
          ))}
        </Animated.View>
      )}
    </View>
  );
};

/** The line between two days, stretching and turning as they move. */
const Segment: React.FC<{
  ax: SharedValue<number>;
  ay: SharedValue<number>;
  bx: SharedValue<number>;
  by: SharedValue<number>;
  color: string;
}> = ({ ax, ay, bx, by, color }) => {
  const style = useAnimatedStyle(() => {
    const length = Math.hypot(bx.value - ax.value, by.value - ay.value);
    return {
      width: length,
      left: (ax.value + bx.value) / 2 - length / 2,
      top: (ay.value + by.value) / 2 - 1.5,
      transform: [{ rotate: `${Math.atan2(by.value - ay.value, bx.value - ax.value)}rad` }],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: "absolute", height: 3, borderRadius: 2, backgroundColor: color }, style]}
    />
  );
};

/** One day: its name and amount; opened, how the amount is made up. */
const Bubble: React.FC<{
  day: PathDay;
  x: SharedValue<number>;
  y: SharedValue<number>;
  width: number;
  closedW: number;
  open: boolean;
  onToggle: () => void;
  styles: ReturnType<typeof makeStyles>;
  colors: ThemeColors;
}> = ({ day, x, y, width, closedW, open, onToggle, styles, colors }) => {
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const over = day.amount < 0;
  const accent = over ? colors.warning : colors.primary;
  const label = day.isToday
    ? t("home.today")
    : new Date(day.date).toLocaleDateString(i18n.language, { weekday: "short" });
  const money = (value: number) =>
    value < 0 ? `−${formatCurrency(-value)}` : formatCurrency(value);

  // Its size springs open and shut.
  const w = useSharedValue(closedW);
  const h = useSharedValue(BUBBLE_H);
  useEffect(() => {
    w.value = withSpring(open ? Math.max(closedW, OPEN_W) : closedW, SPRING);
    h.value = withSpring(open ? OPEN_H : BUBBLE_H, SPRING);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, closedW]);

  // Centred on its point, kept inside the box.
  const style = useAnimatedStyle(() => ({
    width: w.value,
    height: h.value,
    left: Math.min(Math.max(x.value - w.value / 2, 0), Math.max(width - w.value, 0)),
    top: Math.min(Math.max(y.value - h.value / 2, 0), HEIGHT - h.value),
  }));

  return (
    <Animated.View style={[styles.place, { zIndex: open ? 2 : 1 }, style]}>
      <PressableScale
        haptic
        scaleTo={0.92}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label}: ${money(day.amount)}`}
        style={[styles.bubble, { borderColor: accent }]}
      >
        <Text style={[styles.label, day.isToday && { color: accent }]}>{label}</Text>
        {open && (
          <Animated.View entering={FadeIn.delay(80).duration(160)} style={styles.sum}>
            <Text style={styles.small}>{t("calendar.from_before")}</Text>
            <Text style={styles.part} numberOfLines={1} adjustsFontSizeToFit>
              +{formatCurrency(day.fromEarlier)}
            </Text>
            <Text style={styles.small}>{t("calendar.share")}</Text>
            <Text style={styles.part} numberOfLines={1} adjustsFontSizeToFit>
              {formatCurrency(day.share)}
            </Text>
            {!!day.spent && (
              <Text style={[styles.part, { color: colors.warning }]} numberOfLines={1} adjustsFontSizeToFit>
                −{formatCurrency(day.spent)}
              </Text>
            )}
            <View style={styles.rule} />
          </Animated.View>
        )}
        <Text style={[styles.amount, over && { color: colors.warning }]} numberOfLines={1} adjustsFontSizeToFit>
          {money(day.amount)}
        </Text>
      </PressableScale>
    </Animated.View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    box: { height: HEIGHT, marginHorizontal: 16, marginBottom: 10 },
    place: { position: "absolute" },
    bubble: {
      flex: 1,
      borderRadius: 18,
      borderWidth: 2,
      paddingVertical: 6,
      paddingHorizontal: 6,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
      backgroundColor: colors.backdrop,
    },
    label: { fontSize: 11, fontWeight: "700", color: colors.textSecondary },
    amount: {
      fontSize: 15,
      fontWeight: "800",
      color: colors.text,
      fontVariant: ["tabular-nums"],
      paddingHorizontal: 2,
    },
    sum: { alignSelf: "stretch", alignItems: "center", marginTop: 4 },
    small: { fontSize: 10, fontWeight: "600", color: colors.textSecondary },
    part: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.text,
      marginBottom: 2,
      fontVariant: ["tabular-nums"],
    },
    rule: {
      alignSelf: "stretch",
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginVertical: 4,
    },
  });
