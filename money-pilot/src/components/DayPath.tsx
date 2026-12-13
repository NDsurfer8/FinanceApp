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
  /** Its own share, and what the days before it left (below zero: took). */
  share: number;
  fromEarlier: number;
  /** Spent on it so far (today only). */
  spent?: number;
  isToday?: boolean;
};

// A little bounce: it overshoots once and settles.
const SPRING = { damping: 12, stiffness: 190, mass: 0.7 };

const HEIGHT = 320;
// Where the line runs, inside the box.
const LOW_Y = HEIGHT - 70;
const HIGH_Y = 70;
const BUBBLE_W = 112;
const BUBBLE_H = 60;
const OPEN_W = 136;
const OPEN_H = 168;
/** At most this many days are drawn (today and two ahead). */
const MAX_DAYS = 3;
/** Thin strips the shading under the line is drawn with. */
const STRIPS = 40;

/**
 * Where the money is heading: today and the next days, as they stand if
 * nothing more is spent today, on a line running across the screen that
 * climbs while money is kept and drops when it is spent, shaded below.
 * Each day is a bubble on the line with its name and amount; tapping one
 * springs it open to show how that amount is made up. When an amount
 * changes, its day springs to its new height and the line follows.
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

  // Each day's point, moved by springs. A fixed number, so the hooks are
  // the same on every render.
  const xs = [useSharedValue(0), useSharedValue(0), useSharedValue(0)];
  const ys = [useSharedValue(LOW_Y), useSharedValue(LOW_Y), useSharedValue(LOW_Y)];
  const count = days.length;

  const values = days.map((day) => day.amount);
  const low = Math.min(...values, 0);
  const high = Math.max(...values, 1);
  const column = width / Math.max(count, 1);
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
  }, [width, count, values.join("|")]);

  const over = (days[0]?.amount ?? 0) < 0;

  return (
    <View
      style={styles.box}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 && count > 0 && (
        <Animated.View entering={FadeIn.duration(260)} style={StyleSheet.absoluteFill}>
          {/* Faint guides between the days. */}
          {days.slice(1).map((_, index) => (
            <View key={`guide-${index}`} pointerEvents="none" style={[styles.guide, { left: column * (index + 1) }]} />
          ))}

          {/* Shading under the line: today's colour while it is over. */}
          {Array.from({ length: STRIPS }, (_, strip) => (
            <Strip
              key={`strip-${strip}`}
              strip={strip}
              width={width}
              xs={xs}
              ys={ys}
              count={count}
              color={strip < STRIPS / count && over ? colors.warning : colors.primary}
            />
          ))}

          {/* The line, from the left edge through each day to the right. */}
          {Array.from({ length: count + 1 }, (_, part) => (
            <Segment key={`line-${part}`} part={part} width={width} xs={xs} ys={ys} count={count} color={colors.text} />
          ))}

          {days.map((day, index) => (
            <Bubble
              key={day.date}
              day={day}
              x={xs[index]}
              y={ys[index]}
              width={width}
              closedW={Math.min(BUBBLE_W, column - 8)}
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

// The line's height at `x`: straight between neighbouring days, carried on
// at the same slope past the first and the last to the edges.
const lineAt = (x: number, xs: SharedValue<number>[], ys: SharedValue<number>[], count: number) => {
  "worklet";
  if (count === 1) return ys[0].value;
  let i = 0;
  while (i < count - 2 && x > xs[i + 1].value) i++;
  const x0 = xs[i].value;
  const x1 = xs[i + 1].value;
  const t = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
  return ys[i].value + (ys[i + 1].value - ys[i].value) * t;
};

/** One stretch of the line: edge to first day, day to day, last to edge. */
const Segment: React.FC<{
  part: number;
  width: number;
  xs: SharedValue<number>[];
  ys: SharedValue<number>[];
  count: number;
  color: string;
}> = ({ part, width, xs, ys, count, color }) => {
  const style = useAnimatedStyle(() => {
    const ax = part === 0 ? 0 : xs[part - 1].value;
    const bx = part === count ? width : xs[part].value;
    const ay = lineAt(ax, xs, ys, count);
    const by = lineAt(bx, xs, ys, count);
    const length = Math.hypot(bx - ax, by - ay) + 1;
    return {
      width: length,
      left: (ax + bx) / 2 - length / 2,
      top: (ay + by) / 2 - 2,
      transform: [{ rotate: `${Math.atan2(by - ay, bx - ax)}rad` }],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: "absolute", height: 4, borderRadius: 2, backgroundColor: color }, style]}
    />
  );
};

/** A thin upright strip of the shading, from the line down to the bottom. */
const Strip: React.FC<{
  strip: number;
  width: number;
  xs: SharedValue<number>[];
  ys: SharedValue<number>[];
  count: number;
  color: string;
}> = ({ strip, width, xs, ys, count, color }) => {
  const stripW = width / STRIPS;
  const style = useAnimatedStyle(() => {
    const top = lineAt(stripW * (strip + 0.5), xs, ys, count);
    return { top, height: Math.max(HEIGHT - top, 0) };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: "absolute", left: stripW * strip, width: stripW + 0.5, backgroundColor: color, opacity: 0.1 },
        style,
      ]}
    />
  );
};

/** One day: its name and amount on the line; opened, how it is made up. */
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

  // Centred on the line; kept inside the box.
  const style = useAnimatedStyle(() => ({
    width: w.value,
    height: h.value,
    left: Math.min(Math.max(x.value - w.value / 2, 0), Math.max(width - w.value, 0)),
    top: Math.min(Math.max(y.value - h.value / 2, 0), HEIGHT - h.value),
  }));

  return (
    <Animated.View style={[styles.place, { zIndex: open ? 3 : 2 }, style]}>
      <PressableScale
        haptic
        scaleTo={0.92}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label}: ${money(day.amount)}`}
        style={[styles.bubble, { borderColor: accent }]}
      >
        <Text style={styles.label}>{label}</Text>
        {open && (
          <Animated.View entering={FadeIn.delay(80).duration(160)} style={styles.sum}>
            <Text style={styles.small}>{t("calendar.from_before")}</Text>
            <Text
              style={[styles.part, { color: day.fromEarlier < 0 ? colors.warning : accent }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {day.fromEarlier < 0 ? money(day.fromEarlier) : `+${formatCurrency(day.fromEarlier)}`}
            </Text>
            <Text style={styles.small}>{t("calendar.share")}</Text>
            <Text style={[styles.part, { color: accent }]} numberOfLines={1} adjustsFontSizeToFit>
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
        <Text style={[styles.amount, { color: accent }]} numberOfLines={1} adjustsFontSizeToFit>
          {money(day.amount)}
        </Text>
      </PressableScale>
    </Animated.View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    box: { height: HEIGHT, marginBottom: 12, overflow: "hidden" },
    guide: {
      position: "absolute",
      top: 0,
      bottom: 0,
      width: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    place: { position: "absolute" },
    bubble: {
      flex: 1,
      borderRadius: 24,
      borderWidth: 3,
      paddingVertical: 6,
      paddingHorizontal: 8,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
      backgroundColor: colors.backdrop,
    },
    label: { fontSize: 13, fontWeight: "600", color: colors.textSecondary },
    amount: {
      fontSize: 20,
      fontWeight: "800",
      fontVariant: ["tabular-nums"],
      paddingHorizontal: 2,
    },
    sum: { alignSelf: "stretch", alignItems: "center", marginTop: 4 },
    small: { fontSize: 11, fontWeight: "600", color: colors.textSecondary },
    part: {
      fontSize: 16,
      fontWeight: "800",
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
