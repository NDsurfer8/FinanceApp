import React, { useEffect, useMemo } from "react";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { Text } from "./ui/Text";
import { useTheme } from "../contexts/ThemeContext";

const BILL_WIDTH = 68;
const BILL_HEIGHT = 36;

const COIN_SIZE = 28;
const GOLD = "#f6c644";
const GOLD_EDGE = "#d79e12";
const GOLD_INK = "#8a6200";

const BILL_COUNT = 20;
const COIN_COUNT = 14;

interface Drifter {
  kind: "bill" | "coin";
  /** Column across the screen, 0-1. */
  x: number;
  /** How long one fall takes, and when the first one starts (ms). */
  duration: number;
  delay: number;
  /** How far it sways and tilts, and its size. */
  sway: number;
  tilt: number;
  scale: number;
}

// Worked out from each item's position in the list rather than at random,
// so the screen is evenly scattered and looks the same every time. The
// golden ratio spreads the columns without two landing on top of each other.
const drifter = (kind: Drifter["kind"], index: number, seed: number): Drifter => {
  const n = index + seed;
  return {
    kind,
    x: (n * 0.618034 + 0.04) % 1,
    // Coins are heavier: they fall a little faster than bills.
    duration: (kind === "coin" ? 3600 : 4800) + ((n * 733) % 3000),
    delay: (n * 557) % 6500,
    sway: kind === "coin" ? 6 + ((n * 5) % 10) : 12 + ((n * 7) % 20),
    tilt: ((n * 37) % 50) - 25,
    scale: 0.7 + ((n * 13) % 50) / 100,
  };
};

const DRIFTERS: Drifter[] = [
  ...Array.from({ length: BILL_COUNT }, (_, index) => drifter("bill", index, 0)),
  ...Array.from({ length: COIN_COUNT }, (_, index) => drifter("coin", index, 31)),
];

interface BillProps {
  bill: Drifter;
  width: number;
  height: number;
  color: string;
  ink: string;
}

const Bill: React.FC<BillProps> = ({ bill, width, height, color, ink }) => {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      bill.delay,
      withRepeat(
        withTiming(1, { duration: bill.duration, easing: Easing.linear }),
        -1
      )
    );
  }, [bill, progress]);

  const style = useAnimatedStyle(() => {
    const turn = progress.value * Math.PI * 2;
    return {
      // Hidden until its turn comes, then fades in at the top and out at
      // the bottom so nothing pops.
      opacity:
        progress.value === 0
          ? 0
          : Math.min(1, progress.value * 6, (1 - progress.value) * 6),
      transform: [
        { translateX: Math.sin(turn) * bill.sway },
        {
          translateY:
            -BILL_HEIGHT * 2 + progress.value * (height + BILL_HEIGHT * 4),
        },
        { rotate: `${bill.tilt + Math.sin(turn * 1.5) * 14}deg` },
        { scale: bill.scale },
      ],
    };
  });

  if (bill.kind === "coin") {
    return (
      <Animated.View
        style={[styles.coin, { left: bill.x * (width - COIN_SIZE) }, style]}
      >
        <View style={styles.coinRim}>
          <Text style={styles.coinSign}>$</Text>
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      style={[
        styles.bill,
        { left: bill.x * (width - BILL_WIDTH), backgroundColor: color },
        style,
      ]}
    >
      <View style={[styles.billFrame, { borderColor: ink }]}>
        <View style={[styles.billSeal, { borderColor: ink }]}>
          <Text style={[styles.billSign, { color: ink }]}>$</Text>
        </View>
      </View>
    </Animated.View>
  );
};

/**
 * What is shown for the moment before the first data arrives: dollar bills
 * and gold coins raining down the screen behind the app's name.
 */
export const LoadingBills: React.FC = () => {
  const { colors, isDark } = useTheme();
  const { width, height } = useWindowDimensions();
  // Two greens, alternating, so the bills do not look stamped out.
  const tones = useMemo(
    () => [colors.hero, colors.primaryLight],
    [colors.hero, colors.primaryLight]
  );

  return (
    <View
      style={[styles.container, { backgroundColor: colors.backdrop }]}
      accessibilityRole="progressbar"
      accessibilityLabel="Budget Geek"
    >
      {DRIFTERS.map((bill, index) => (
        <Bill
          key={index}
          bill={bill}
          width={width}
          height={height}
          color={tones[index % tones.length]}
          ink={
            index % tones.length === 0
              ? "rgba(255,255,255,0.85)"
              : isDark
              ? "rgba(21,19,31,0.7)"
              : "rgba(8,105,77,0.75)"
          }
        />
      ))}
      <View style={[styles.badge, { backgroundColor: colors.surface }]}>
        <Image
          source={require("../../assets/logo-mark.png")}
          style={[styles.mark, { tintColor: colors.primary }]}
          resizeMode="contain"
        />
        <Text style={[styles.name, { color: colors.text }]}>
          Budget<Text style={{ color: colors.primary }}>Geek</Text>
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  bill: {
    position: "absolute",
    top: 0,
    width: BILL_WIDTH,
    height: BILL_HEIGHT,
    borderRadius: 8,
    padding: 3,
  },
  billFrame: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  billSeal: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  billSign: { fontSize: 13, fontWeight: "800", lineHeight: 16 },
  coin: {
    position: "absolute",
    top: 0,
    width: COIN_SIZE,
    height: COIN_SIZE,
    borderRadius: COIN_SIZE / 2,
    backgroundColor: GOLD,
    borderWidth: 2,
    borderColor: GOLD_EDGE,
    padding: 2,
  },
  coinRim: {
    flex: 1,
    borderRadius: COIN_SIZE / 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: GOLD_EDGE,
    alignItems: "center",
    justifyContent: "center",
  },
  coinSign: {
    fontSize: 13,
    fontWeight: "800",
    lineHeight: 16,
    color: GOLD_INK,
  },
  badge: {
    alignItems: "center",
    paddingVertical: 18,
    paddingHorizontal: 26,
    borderRadius: 22,
  },
  // The shape of the glasses-and-smile mark.
  mark: { width: 96, height: 51, marginBottom: 10 },
  name: { fontSize: 30, fontWeight: "800" },
});
