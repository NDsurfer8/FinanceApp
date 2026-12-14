import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LayoutChangeEvent, ScrollView, StyleSheet, View } from "react-native";
import Animated, {
  FadeIn,
  interpolateColor,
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
  /** Spent on it so far (today), or a spend tried on it. */
  spent?: number;
  /** Pay due on it (see monthSummary.daysAhead). */
  pay?: number;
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
/** Opened, a payday has one more line: the pay. */
const PAY_H = 36;
// An open bubble stays this far inside the edges of what is on screen.
const INSET = 8;
/** Days on screen at once; the rest are a swipe away. */
const VISIBLE = 3;
/** At most this many days (today and the rest of the longest month). */
const MAX_DAYS = 32;
/** Days drawn either side of those on screen when the chart first appears. */
const AHEAD = 2;
/** Short pieces each day's stretch of the line is drawn with, so it curves. */
const PIECES = 8;
/** Over how many points above zero the line blends into the warning colour. */
const BLEND = 40;
/** How thick the line is. */
const LINE = 2.5;
/** How far above today the line comes in when today is over. */
const DIP = 36;

/**
 * Where the money is heading: today and the rest of the month, as they
 * stand if nothing more is spent, on a line that climbs while money is kept
 * and drops when it is spent. Three days fit on screen;
 * swiping sideways goes on, a day at a time, to the month's end, and the
 * height springs to fit the days in view. A payday is marked, and the days
 * from it on show that pay there (see daysAhead). When today is over, the
 * line is pulled down into it and climbs back out.
 *
 * Dragging a day down tries out a spend on it: the bubble shows the spend,
 * and the days after it are worked out again as if it had been entered
 * (by `tryOn`), live. Letting go springs everything back; nothing is saved.
 * Each day is a bubble on the line with its name and amount; tapping one
 * springs it open to show how that amount is made up.
 *
 * Every figure comes from the same sums as today's amount (see
 * monthSummary.spendableToday and daysAhead); this only draws them. The
 * first days are drawn at once and the rest of the month just after, so
 * the chart appears straight away and swiping is seamless.
 */
export const DayPath: React.FC<{
  days: PathDay[];
  /** The days with a spend tried on one of them (today is 0). */
  tryOn?: (index: number, amount: number) => PathDay[] | null;
  /** A day is being held: the page should stay still. */
  onDragging?: (holding: boolean) => void;
}> = ({ days: given, tryOn, onDragging }) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  // The first day on screen, as the chart is swiped.
  const [first, setFirst] = useState(0);
  // Where what is on screen starts in the swiped strip, so an open bubble
  // can be kept on screen.
  const viewLeft = useSharedValue(0);
  // A day is being dragged: the chart holds still sideways too.
  const [holding, setHolding] = useState(false);

  // A spend being tried by dragging, and how the drag was set up when it
  // began: the chart's scale held still, the day dragged, where it started,
  // and how much money a point of drag is.
  const [trying, setTrying] = useState<{ index: number; amount: number } | null>(null);
  const held = useRef<{
    low: number;
    high: number;
    index: number;
    startY: number;
    perPx: number;
    step: number;
    max: number;
  } | null>(null);
  const lastAmount = useRef(0);
  const days = ((trying && tryOn?.(trying.index, trying.amount)) || given).slice(0, MAX_DAYS);
  const count = days.length;

  // Each day's height on the line, moved by springs. A fixed number, so the
  // hooks are the same on every render; the list is kept from the first.
  const made = Array.from({ length: MAX_DAYS }, () => useSharedValue(LOW_Y)); // eslint-disable-line react-hooks/rules-of-hooks
  const ys = useMemo(() => made, []); // eslint-disable-line react-hooks/exhaustive-deps
  const placed = useRef(0);
  const edge = useSharedValue(LOW_Y);
  // Where zero sits on the chart: the line turns red below it.
  const zeroY = useSharedValue(LOW_Y);
  // The line's colours: bright where a day is high, the theme's own colour
  // as it gets low, the warning colour where it dips below zero.
  const lineColors = useMemo(
    () => ({ high: colors.primaryLight, low: colors.primary, over: colors.warning }),
    [colors.primaryLight, colors.primary, colors.warning]
  );

  const column = width / VISIBLE;
  const over = (days[0]?.amount ?? 0) < 0;
  const values = days.map((day) => day.amount);
  // The scale fits the days in view (a payday can dwarf an ordinary day).
  const inView = values.slice(first, first + VISIBLE);
  const low = held.current?.low ?? Math.min(...inView, 0);
  const high = held.current?.high ?? Math.max(...inView, 1);
  // Kept inside the box, so a day dragged far down rests at the bottom.
  const yOf = (value: number) =>
    Math.min(
      Math.max(LOW_Y - ((value - low) / (high - low || 1)) * (LOW_Y - HIGH_Y), BUBBLE_H / 2),
      HEIGHT - BUBBLE_H / 2
    );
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

  useEffect(() => {
    if (!width || !count) return;
    days.forEach((_, index) => {
      // The day being dragged stays under the finger (see drag.move).
      if (held.current?.index === index) return;
      const y = yOf(values[index]);
      // The first time: straight there; after that, a spring.
      ys[index].value = index < placed.current ? withSpring(y, SPRING) : y;
    });
    edge.value = placed.current ? withSpring(edgeTarget(), SPRING) : edgeTarget();
    zeroY.value = placed.current ? withSpring(yOf(0), SPRING) : yOf(0);
    placed.current = Math.max(placed.current, count);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, count, values.join("|"), over, low, high]);

  const drag = {
    begin: () => onDragging?.(true),
    start: (index: number) => {
      const day = days[index];
      if (!day) return;
      // The day's own money sets the pace: dragging it down to the bottom
      // of the chart spends all of it (nothing left that day), and further
      // goes over, up to as much again. Moved in round steps of about four
      // points, never less than one whole unit.
      const startY = yOf(values[index]);
      const money = Math.max(day.amount, day.share, 1);
      const room = Math.max(HEIGHT - BUBBLE_H / 2 - startY, 90);
      const perPx = money / room;
      const step = roundStep(perPx * 4);
      held.current = {
        low,
        high,
        index,
        startY,
        perPx,
        step,
        max: Math.ceil((money * 2) / step) * step,
      };
      lastAmount.current = 0;
      setHolding(true);
      setOpen(null);
    },
    move: (index: number, dy: number) => {
      const h = held.current;
      if (!h || h.index !== index) return;
      // The bubble, and the line through it, stay under the finger.
      ys[index].value = Math.min(
        Math.max(h.startY + Math.max(dy, 0), BUBBLE_H / 2),
        HEIGHT - BUBBLE_H / 2
      );
      const amount = Math.min(Math.max(Math.round((dy * h.perPx) / h.step) * h.step, 0), h.max);
      if (amount === lastAmount.current) return;
      lastAmount.current = amount;
      Haptics.selectionAsync().catch(() => {});
      setTrying(amount > 0 ? { index, amount } : null);
    },
    end: () => {
      const h = held.current;
      held.current = null;
      lastAmount.current = 0;
      // Back to where it was, with a bounce.
      if (h) ys[h.index].value = withSpring(h.startY, SPRING);
      setTrying(null);
      setHolding(false);
      onDragging?.(false);
    },
  };
  // The bubbles reach the drag through this, so their gestures are set up
  // once rather than again on every step of a drag.
  const dragRef = useRef<typeof drag | null>(null);
  dragRef.current = tryOn ? drag : null;
  // Stable, so a bubble only draws again when something about it changes.
  const toggle = useCallback((index: number) => setOpen((now) => (now === index ? null : index)), []);
  const settle = (event: { nativeEvent: { contentOffset: { x: number } } }) => {
    if (!column) return;
    viewLeft.value = event.nativeEvent.contentOffset.x;
    const at = Math.min(
      Math.max(Math.round(event.nativeEvent.contentOffset.x / column), 0),
      Math.max(count - 1, 0)
    );
    if (at !== first) setFirst(at);
  };

  // The days drawn: the first ones straight away, then, a moment later, the
  // whole month, so swiping never finds a day still to be drawn.
  const [allDrawn, setAllDrawn] = useState(false);
  useEffect(() => {
    if (!width || allDrawn) return;
    const later = setTimeout(() => setAllDrawn(true), 250);
    return () => clearTimeout(later);
  }, [width, allDrawn]);
  const from = allDrawn ? 0 : Math.max(first - AHEAD, 0);
  const to = allDrawn ? count : Math.min(first + VISIBLE + AHEAD, count);
  const drawn = Array.from({ length: Math.max(to - from, 0) }, (_, i) => from + i);
  // After the last day, a tile for the month to come: its figures start fresh.
  const nextMonth = days.length
    ? new Date(
        new Date(days[count - 1].date).getFullYear(),
        new Date(days[count - 1].date).getMonth() + 1,
        1
      )
    : null;
  const contentWidth = column * (count + 1);

  return (
    <View
      style={styles.box}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 && count > 0 && (
        <Animated.View entering={FadeIn.duration(260)} style={StyleSheet.absoluteFill}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            scrollEnabled={!holding}
            snapToInterval={column}
            decelerationRate="fast"
            // The height fits the days in view once a swipe settles, not
            // while it moves: re-fitting mid-swipe moves the whole line.
            onMomentumScrollEnd={settle}
            onScrollEndDrag={settle}
            contentContainerStyle={{ width: contentWidth, height: HEIGHT }}
          >
            {/* The line, each day's stretch drawn as short pieces so it can
                curve; from the left edge to the last day's column. */}
            {drawn.map((index) =>
              Array.from({ length: PIECES }, (_, piece) => (
                <Segment
                  key={`line-${index}-${piece}`}
                  ax={column * index + (column / PIECES) * piece}
                  bx={column * index + (column / PIECES) * (piece + 1)}
                  column={column}
                  ys={ys}
                  edge={edge}
                  count={count}
                  color={colors.text}
                  zeroY={zeroY}
                  lineColors={lineColors}
                />
              ))
            )}

            {drawn.map((index) => (
              <Bubble
                key={days[index].date}
                day={days[index]}
                x={column * (index + 0.5)}
                y={ys[index]}
                width={contentWidth}
                viewWidth={width}
                viewLeft={viewLeft}
                closedW={Math.min(BUBBLE_W, column - 8)}
                open={open === index}
                onToggle={toggle}
                tried={trying?.index === index ? trying.amount : 0}
                dragRef={dragRef}
                canDrag={!!tryOn}
                index={index}
                styles={styles}
                colors={colors}
              />
            ))}

            {/* The month to come: a new month needs its own figures. */}
            {nextMonth && (allDrawn || first + VISIBLE + AHEAD >= count) && (
              <View style={[styles.next, { left: column * count, width: column }]}>
                <Text style={styles.nextTitle} numberOfLines={1} adjustsFontSizeToFit>
                  {t("calendar.next")}
                </Text>
                <Text style={styles.label} numberOfLines={1}>
                  {nextMonth.toLocaleDateString(i18n.language, { month: "short", day: "numeric" })}
                </Text>
              </View>
            )}
          </ScrollView>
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
// each day (half a column into its own), and on past the last day to the
// end of its column at the same slope. Each point's slope is the average of
// its two sides, and flat at a low or high point, so the curve never swings
// past a day (a rounded dip at today when it is over). The days are evenly
// spaced, so the stretch `x` falls in is found straight away.
const lineAt = (
  x: number,
  column: number,
  ys: SharedValue<number>[],
  edge: SharedValue<number>,
  count: number
) => {
  "worklet";
  if (count < 1 || column <= 0) return LOW_Y;
  const px = (k: number) => (k === 0 ? 0 : k <= count ? (k - 0.5) * column : count * column);
  const py = (k: number) => {
    if (k === 0) return edge.value;
    if (k <= count) return ys[k - 1].value;
    const lastY = ys[count - 1].value;
    return count > 1 ? lastY + (lastY - ys[count - 2].value) / 2 : lastY;
  };
  const end = count + 1;
  const slope = (k: number) => {
    if (k === 0) return (py(1) - py(0)) / (px(1) - px(0) || 1);
    if (k === end) return (py(k) - py(k - 1)) / (px(k) - px(k - 1) || 1);
    if ((py(k) - py(k - 1)) * (py(k + 1) - py(k)) <= 0) return 0;
    return (py(k + 1) - py(k - 1)) / (px(k + 1) - px(k - 1) || 1);
  };
  const i = x <= column / 2 ? 0 : Math.min(Math.floor(x / column - 0.5) + 1, count);
  const h = px(i + 1) - px(i);
  if (h <= 0) return py(i);
  const t = Math.min(Math.max((x - px(i)) / h, 0), 1);
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * py(i) +
    (t3 - 2 * t2 + t) * h * slope(i) +
    (3 * t2 - 2 * t3) * py(i + 1) +
    (t3 - t2) * h * slope(i + 1)
  );
};

type LineProps = {
  column: number;
  ys: SharedValue<number>[];
  edge: SharedValue<number>;
  count: number;
  color: string;
};

/**
 * One short piece of the line, from `ax` to `bx`. Its colour follows its
 * height (bright high up, the theme's colour lower down, blending into the
 * warning colour as it nears zero and below it), with a soft glow of the same colour, so the line changes
 * colour as the money moves.
 */
const Segment = React.memo<
  LineProps & {
    ax: number;
    bx: number;
    zeroY: SharedValue<number>;
    lineColors: { high: string; low: string; over: string };
  }
>(({ ax, bx, column, ys, edge, count, zeroY, lineColors }) => {
  const style = useAnimatedStyle(() => {
    const ay = lineAt(ax, column, ys, edge, count);
    const by = lineAt(bx, column, ys, edge, count);
    const length = Math.hypot(bx - ax, by - ay) + 1;
    const middle = (ay + by) / 2;
    // Blends into the warning colour as it nears zero, fully so just below.
    const base = interpolateColor(middle, [HIGH_Y, LOW_Y], [lineColors.high, lineColors.low]);
    const toward = Math.min(Math.max((middle - (zeroY.value - BLEND)) / (BLEND + 6), 0), 1);
    const tint = interpolateColor(toward, [0, 1], [base, lineColors.over]);
    return {
      width: length,
      left: (ax + bx) / 2 - length / 2,
      top: middle - LINE / 2,
      backgroundColor: tint,
      shadowColor: tint,
      transform: [{ rotate: `${Math.atan2(by - ay, bx - ax)}rad` }],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          height: LINE,
          borderRadius: LINE / 2,
          shadowOpacity: 0.55,
          shadowRadius: 5,
          shadowOffset: { width: 0, height: 0 },
        },
        style,
      ]}
    />
  );
});

/** One day: its name and amount on the line; opened, how it is made up. */
const BubbleView: React.FC<{
  day: PathDay;
  /** The middle of its column. */
  x: number;
  y: SharedValue<number>;
  width: number;
  /** How much of the strip is on screen, and where that starts. */
  viewWidth: number;
  viewLeft: SharedValue<number>;
  closedW: number;
  open: boolean;
  onToggle: (index: number) => void;
  /** A spend being tried on it by dragging. */
  tried: number;
  dragRef: React.MutableRefObject<{
    begin: () => void;
    start: (index: number) => void;
    move: (index: number, dy: number) => void;
    end: () => void;
  } | null>;
  canDrag: boolean;
  index: number;
  styles: ReturnType<typeof makeStyles>;
  colors: ThemeColors;
}> = ({ day, x, y, width, viewWidth, viewLeft, closedW, open, onToggle, tried, dragRef, canDrag, index, styles, colors }) => {
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  // Dragged up or down (not sideways, and not a tap); run on the JS side,
  // where the days are worked out.
  // The same set-up on every render (only `canDrag` or the day can change
  // it): a new one mid-drag would be sent to the phone again and could lose
  // the finger. The handlers read the chart's latest through `dragRef`.
  const panConfig = useMemo(
    () => ({
      enabled: canDrag,
      runOnJS: true,
      activeOffsetY: [-8, 8] as [number, number],
      failOffsetX: [-24, 24] as [number, number],
      onBegin: () => dragRef.current?.begin(),
      onActivate: () => dragRef.current?.start(index),
      onUpdate: (event: { translationY: number }) => dragRef.current?.move(index, event.translationY),
      onFinalize: () => dragRef.current?.end(),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canDrag, index]
  );
  const pan = usePanGesture(panConfig);
  const over = day.amount < 0;
  const accent = over ? colors.warning : colors.primary;
  // Today, or the day and date ("Fri 19"); a payday says so.
  const name = day.isToday
    ? t("home.today")
    : new Date(day.date).toLocaleDateString(i18n.language, { weekday: "short", day: "numeric" });
  const label = day.pay ? `${name} · ${t("calendar.payday")}` : name;
  const money = (value: number) =>
    value < 0 ? `−${formatCurrency(-value)}` : formatCurrency(value);

  // Opened, wide enough for its longest figure (a big amount need not
  // shrink to fit), but never wider than the screen allows. Anything longer
  // still shrinks to fit (adjustsFontSizeToFit below).
  const figures = [
    money(day.amount),
    `+${formatCurrency(Math.abs(day.fromEarlier))}`,
    formatCurrency(day.share),
    ...(day.pay ? [`+${formatCurrency(day.pay)}`] : []),
    ...(day.spent ? [`−${formatCurrency(day.spent)}`] : []),
  ];
  const needed = Math.max(...figures.map((text) => text.length)) * 12.5 + 30;
  const openW = Math.min(Math.max(closedW, OPEN_W, needed), Math.max(viewWidth - INSET * 2, closedW));

  // Its size springs open and shut.
  const w = useSharedValue(closedW);
  const h = useSharedValue(BUBBLE_H);
  useEffect(() => {
    w.value = withSpring(open ? openW : closedW, SPRING);
    h.value = withSpring(open ? OPEN_H + (day.pay ? PAY_H : 0) : BUBBLE_H, SPRING);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, closedW, openW, !!day.pay]);

  // Centred on the line; kept inside the box, and inside what is on screen
  // (so a day at the screen's edge opens inward, never past it).
  const style = useAnimatedStyle(() => {
    const inStrip = Math.min(Math.max(x - w.value / 2, 0), Math.max(width - w.value, 0));
    // Closed, a bubble sits 4 in from its column's edges; the margin grows
    // to INSET as it opens, so a closed one never moves off its point.
    const opened = openW > closedW ? Math.min(Math.max((w.value - closedW) / (openW - closedW), 0), 1) : 0;
    const margin = 4 + (INSET - 4) * opened;
    const lowest = viewLeft.value + margin;
    const highest = viewLeft.value + viewWidth - w.value - margin;
    // Only a day on screen: the others stay where they are on the strip.
    const onScreen = x >= viewLeft.value && x <= viewLeft.value + viewWidth;
    return {
      width: w.value,
      height: h.value,
      left: onScreen && highest >= lowest ? Math.min(Math.max(inStrip, lowest), highest) : inStrip,
      top: Math.min(Math.max(y.value - h.value / 2, 0), HEIGHT - h.value),
    };
  });

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.place, { zIndex: open || tried ? 3 : 2 }, style]}>
        <PressableScale
          haptic
          scaleTo={0.92}
          onPress={() => onToggle(index)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${label}: ${money(day.amount)}`}
          style={[styles.bubble, { borderColor: accent }]}
        >
          {/* Tinted with its colour, a little see-through, still dark
              enough for the line not to cross its words. */}
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: seeThrough(accent, 0.16) }]}
          />
          {/* While a spend is tried on it, the spend takes the name's place. */}
          <Text
            style={[styles.label, !!tried && { color: colors.warning }, !tried && !!day.pay && { color: colors.primary }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {tried ? money(-tried) : label}
          </Text>
          {open && (
            <Animated.View entering={FadeIn.delay(80).duration(160)} style={styles.sum}>
              {!!day.pay && (
                <>
                  <Text style={styles.small}>{t("calendar.payday")}</Text>
                  <Text style={[styles.part, { color: colors.primary }]} numberOfLines={1} adjustsFontSizeToFit>
                    +{formatCurrency(day.pay)}
                  </Text>
                </>
              )}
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

/** A day's bubble, drawn again only when something about it changes. */
const Bubble = React.memo(BubbleView);

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    box: { height: HEIGHT, marginBottom: 12, overflow: "hidden" },
    place: { position: "absolute" },
    bubble: {
      flex: 1,
      // Fully round ends on a day's bubble (half its height), with the
      // smooth curve of the tab bar; opened, the same corners.
      borderRadius: BUBBLE_H / 2,
      borderCurve: "continuous",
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
    small: { fontSize: 12, fontWeight: "600", color: colors.textSecondary },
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
    next: {
      position: "absolute",
      top: 0,
      height: HEIGHT,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 8,
    },
    nextTitle: { fontSize: 15, fontWeight: "700", color: colors.textSecondary, marginBottom: 2 },
  });
