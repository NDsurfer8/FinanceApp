import React, { useEffect, useMemo, useRef, useState } from "react";
import { LayoutChangeEvent, StyleSheet, View } from "react-native";
import Animated, {
  FadeIn,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { PressableScale } from "./ui/PressableScale";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { seeThrough } from "../utils/color";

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
/** Short pieces the line is drawn with, so it can curve. */
const SEGMENTS = 48;
/** How far above today the line comes in when today is over. */
const DIP = 36;

/**
 * Where the money is heading: today and the next days, as they stand if
 * nothing more is spent today, on a line running across the screen that
 * climbs while money is kept and drops when it is spent, shaded below.
 * When today is over, the line is pulled down into it and climbs back out.
 *
 * Dragging a day down tries out a spend on it: the bubble shows the spend,
 * and the days after it are worked out again as if it had been entered
 * (by `tryOn`), live. Letting go springs everything back; nothing is saved.
 * Each day is a bubble on the line with its name and amount; tapping one
 * springs it open to show how that amount is made up. When an amount
 * changes, its day springs to its new height and the line follows.
 *
 * Every figure comes from the same sums as today's amount (see
 * monthSummary.spendableToday and daysAhead); this only draws them.
 */
export const DayPath: React.FC<{
  days: PathDay[];
  /** The days with a spend tried on one of them (today is 0). */
  tryOn?: (index: number, amount: number) => PathDay[] | null;
  /** A day is being held: the page should stay still. */
  onDragging?: (holding: boolean) => void;
}> = ({ days: given, tryOn, onDragging }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState<number | null>(null);

  // A spend being tried by dragging, and the scale as it was when the drag
  // began: held still, so the day follows the finger.
  const [trying, setTrying] = useState<{ index: number; amount: number } | null>(null);
  const held = useRef<{ low: number; high: number; perPx: number; step: number; max: number } | null>(null);
  const lastAmount = useRef(0);
  const days = ((trying && tryOn?.(trying.index, trying.amount)) || given).slice(0, MAX_DAYS);

  // Each day's point, moved by springs. A fixed number, so the hooks are
  // the same on every render.
  const xs = [useSharedValue(0), useSharedValue(0), useSharedValue(0)];
  const ys = [useSharedValue(LOW_Y), useSharedValue(LOW_Y), useSharedValue(LOW_Y)];
  const count = days.length;

  const over = (days[0]?.amount ?? 0) < 0;
  const values = days.map((day) => day.amount);
  const low = held.current?.low ?? Math.min(...values, 0);
  const high = held.current?.high ?? Math.max(...values, 1);
  const column = width / Math.max(count, 1);
  // Kept inside the box, so a day dragged far down rests at the bottom.
  const yOf = (value: number) =>
    Math.min(
      Math.max(LOW_Y - ((value - low) / (high - low || 1)) * (LOW_Y - HIGH_Y), BUBBLE_H / 2),
      HEIGHT - BUBBLE_H / 2
    );
  const target = (index: number) => ({ x: column * (index + 0.5), y: yOf(values[index]) });
  // Where the line comes in from the left edge. Over today, it comes in a
  // little higher and is pulled down into today, then climbs back out: a
  // dip. Otherwise it carries on at the slope into tomorrow.
  const edgeTarget = () => {
    const y0 = yOf(values[0]);
    if (count < 2) return over ? y0 - DIP : y0;
    const rise = yOf(values[1]) - y0;
    if (over) return y0 - Math.max(Math.abs(rise) * 0.3, DIP);
    // The first day sits half a column in: half the rise to the next.
    return y0 - rise / 2;
  };
  const edge = useSharedValue(LOW_Y);

  useEffect(() => {
    if (!width) return;
    days.forEach((_, index) => {
      const { x, y } = target(index);
      // The first time: straight there; after that, a spring.
      if (xs[index].value === 0) {
        xs[index].value = x;
        ys[index].value = y;
        if (index === 0) edge.value = edgeTarget();
      } else {
        xs[index].value = withSpring(x, SPRING);
        ys[index].value = withSpring(y, SPRING);
        if (index === 0) edge.value = withSpring(edgeTarget(), SPRING);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, count, values.join("|"), over]);

  const drag = {
    begin: () => onDragging?.(true),
    start: () => {
      // Money per point of drag, moved in round steps of about six points.
      const perPx = (high - low) / (LOW_Y - HIGH_Y);
      const step = roundStep(perPx * 6);
      held.current = { low, high, perPx, step, max: Math.floor((HEIGHT * perPx) / step) * step };
      lastAmount.current = 0;
      setOpen(null);
    },
    move: (index: number, dy: number) => {
      const h = held.current;
      if (!h) return;
      const amount = Math.min(Math.max(Math.round((dy * h.perPx) / h.step) * h.step, 0), h.max);
      if (amount === lastAmount.current) return;
      lastAmount.current = amount;
      Haptics.selectionAsync().catch(() => {});
      setTrying(amount > 0 ? { index, amount } : null);
    },
    end: () => {
      held.current = null;
      lastAmount.current = 0;
      setTrying(null);
      onDragging?.(false);
    },
  };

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
              edge={edge}
              count={count}
              color={strip < STRIPS / count && over ? colors.warning : colors.primary}
            />
          ))}

          {/* The line, from the left edge through each day to the right,
              drawn as short pieces so it can curve. */}
          {Array.from({ length: SEGMENTS }, (_, part) => (
            <Segment key={`line-${part}`} part={part} width={width} xs={xs} ys={ys} edge={edge} count={count} color={colors.text} />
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
              tried={trying?.index === index ? trying.amount : 0}
              drag={tryOn ? drag : null}
              index={index}
              styles={styles}
              colors={colors}
            />
          ))}
        </Animated.View>
      )}
    </View>
  );
};

// A round amount to move in: 1, 2 or 5 times a power of ten.
const roundStep = (raw: number) => {
  const power = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
  const f = raw / power;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * power;
};

// The line's height at `x`: a smooth curve through the left edge's point,
// each day, and on past the last day to the right edge at the same slope.
// Each point's slope is the average of its two sides, and flat at a low or
// high point, so the curve never swings past a day (a rounded dip at today
// when it is over).
const lineAt = (
  x: number,
  xs: SharedValue<number>[],
  ys: SharedValue<number>[],
  edge: SharedValue<number>,
  count: number,
  width: number
) => {
  "worklet";
  const px = [0];
  const py = [edge.value];
  for (let d = 0; d < count; d++) {
    px.push(xs[d].value);
    py.push(ys[d].value);
  }
  const n = px.length;
  const runOn =
    count > 1 ? (py[n - 1] - py[n - 2]) / (px[n - 1] - px[n - 2] || 1) : 0;
  px.push(width);
  py.push(py[n - 1] + runOn * (width - px[n - 1]));
  const m = px.length;
  const slope = (k: number) => {
    if (k === 0) return (py[1] - py[0]) / (px[1] - px[0] || 1);
    if (k === m - 1) return (py[k] - py[k - 1]) / (px[k] - px[k - 1] || 1);
    if ((py[k] - py[k - 1]) * (py[k + 1] - py[k]) <= 0) return 0;
    return (py[k + 1] - py[k - 1]) / (px[k + 1] - px[k - 1] || 1);
  };
  let i = 0;
  while (i < m - 2 && x > px[i + 1]) i++;
  const h = px[i + 1] - px[i];
  if (h <= 0) return py[i];
  const t = Math.min(Math.max((x - px[i]) / h, 0), 1);
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * py[i] +
    (t3 - 2 * t2 + t) * h * slope(i) +
    (3 * t2 - 2 * t3) * py[i + 1] +
    (t3 - t2) * h * slope(i + 1)
  );
};

/** One short piece of the line. */
const Segment: React.FC<{
  part: number;
  width: number;
  xs: SharedValue<number>[];
  ys: SharedValue<number>[];
  edge: SharedValue<number>;
  count: number;
  color: string;
}> = ({ part, width, xs, ys, edge, count, color }) => {
  const style = useAnimatedStyle(() => {
    const ax = (width * part) / SEGMENTS;
    const bx = (width * (part + 1)) / SEGMENTS;
    const ay = lineAt(ax, xs, ys, edge, count, width);
    const by = lineAt(bx, xs, ys, edge, count, width);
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
  edge: SharedValue<number>;
  count: number;
  color: string;
}> = ({ strip, width, xs, ys, edge, count, color }) => {
  const stripW = width / STRIPS;
  const style = useAnimatedStyle(() => {
    const top = lineAt(stripW * (strip + 0.5), xs, ys, edge, count, width);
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
  /** A spend being tried on it by dragging. */
  tried: number;
  drag: {
    begin: () => void;
    start: () => void;
    move: (index: number, dy: number) => void;
    end: () => void;
  } | null;
  index: number;
  styles: ReturnType<typeof makeStyles>;
  colors: ThemeColors;
}> = ({ day, x, y, width, closedW, open, onToggle, tried, drag, index, styles, colors }) => {
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  // Dragged up or down (not sideways, and not a tap); run on the JS side,
  // where the days are worked out.
  const pan = usePanGesture({
    enabled: !!drag,
    runOnJS: true,
    activeOffsetY: [-8, 8],
    failOffsetX: [-24, 24],
    onBegin: () => drag?.begin(),
    onActivate: () => drag?.start(),
    onUpdate: (event) => drag?.move(index, event.translationY),
    onFinalize: () => drag?.end(),
  });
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
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.place, { zIndex: open || tried ? 3 : 2 }, style]}>
        <PressableScale
          haptic
          scaleTo={0.92}
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${label}: ${money(day.amount)}`}
          style={[styles.bubble, { borderColor: accent }]}
        >
          {/* Tinted with its colour, a little see-through (the shading shows
              faintly), still dark enough for the line not to cross its words. */}
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: seeThrough(accent, 0.16) }]}
          />
          {/* While a spend is tried on it, the spend takes the name's place. */}
          <Text style={[styles.label, !!tried && { color: colors.warning }]} numberOfLines={1}>
            {tried ? money(-tried) : label}
          </Text>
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
    </GestureDetector>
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
      backgroundColor: seeThrough(colors.backdrop, 0.9),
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
