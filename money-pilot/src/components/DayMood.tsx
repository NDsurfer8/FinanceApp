import React, { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useReducedMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Text } from "./ui/Text";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { seeThrough } from "../utils/color";

/** How today is going, as the geek's face: no words needed. */
export type Mood = "rich" | "fine" | "tight" | "over";

const LENS = 36;
const FRAME = 3.5;
const BRIDGE = 12;
const TEMPLE = 9;
const WIDTH = TEMPLE * 2 + LENS * 2 + BRIDGE;
/** Where the mouth sits, under the bridge. */
const MOUTH_TOP = LENS + 7;
/** The whole face, glasses and smile, from the top of the lenses. */
export const GEEK_HEIGHT = MOUTH_TOP + 10;
/** How thick the smile is drawn: thinner than the frame. */
const MOUTH = 2;

/**
 * The app icon's glasses over Today's number, with a face for the day:
 * green $ eyes with a shine across the lenses when the day's full share
 * (or more) is there; eyes glancing down at the number, blinking now and
 * then, once some of it is spent; a squint and a drop of sweat when money
 * is tight before payday; × eyes and the glasses knocked crooked when today
 * is over. A small mouth goes with it: a smile, a flat line, a frown. They float gently, and spring when the face changes. Drawn from
 * plain views, like the day chart.
 */
export const DayMood: React.FC<{ mood: Mood }> = ({ mood }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const float = useSharedValue(0);
  const pop = useSharedValue(1);
  const tilt = useSharedValue(0);
  const blink = useSharedValue(1);
  const shine = useSharedValue(-LENS);
  const drop = useSharedValue(0);

  // With Reduce Motion the face holds still (and the drop stays in view).
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    if (reduceMotion) return;
    float.value = withRepeat(
      withSequence(
        withTiming(-4, { duration: 1600, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1600, easing: Easing.inOut(Easing.sin) })
      ),
      -1
    );
    blink.value = withRepeat(
      withSequence(
        withDelay(2600, withTiming(0.1, { duration: 70 })),
        withTiming(1, { duration: 110 })
      ),
      -1
    );
    shine.value = withRepeat(
      withSequence(
        withTiming(-LENS, { duration: 0 }),
        withDelay(1800, withTiming(LENS, { duration: 650, easing: Easing.out(Easing.quad) }))
      ),
      -1
    );
    drop.value = withRepeat(
      withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: 1400, easing: Easing.in(Easing.quad) })),
      -1
    );
  }, [float, blink, shine, drop, reduceMotion]);

  // A new face: a little bounce, and the glasses knocked crooked when over.
  useEffect(() => {
    pop.value = 0.7;
    pop.value = withSpring(1, { damping: 8, stiffness: 200 });
    tilt.value = withSpring(mood === "over" ? -9 : 0, { damping: 6, stiffness: 120 });
  }, [mood, pop, tilt]);

  const whole = useAnimatedStyle(() => ({
    transform: [{ translateY: float.value }, { scale: pop.value }, { rotate: `${tilt.value}deg` }],
  }));
  const blinking = useAnimatedStyle(() => ({ transform: [{ scaleY: blink.value }] }));
  const shining = useAnimatedStyle(() => ({ transform: [{ translateX: shine.value }, { rotate: "25deg" }] }));
  const dripping = useAnimatedStyle(() => ({
    opacity: 1 - drop.value * 0.8,
    transform: [{ translateY: drop.value * 6 }, { rotate: "-45deg" }],
  }));

  const eye = (side: "left" | "right") => {
    switch (mood) {
      case "rich":
        return (
          <>
            <Text style={[styles.symbol, { color: colors.primary }]}>$</Text>
            <Animated.View style={[styles.shine, shining]} />
          </>
        );
      case "fine":
        return <Animated.View style={[styles.pupil, blinking]} />;
      case "tight":
        // Worried: the inner ends of the squint dip.
        return <View style={[styles.squint, { transform: [{ rotate: side === "left" ? "14deg" : "-14deg" }] }]} />;
      case "over":
        return <Text style={[styles.symbol, { color: colors.warning }]}>×</Text>;
    }
  };

  return (
    <Animated.View
      style={[styles.wrap, whole]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.temple, { left: 0 }]} />
      <View style={[styles.lens, { left: TEMPLE }]}>{eye("left")}</View>
      <View style={styles.bridge} />
      <View style={[styles.lens, { left: TEMPLE + LENS + BRIDGE }]}>{eye("right")}</View>
      <View style={[styles.temple, { right: 0 }]} />
      {mood === "tight" && <Animated.View style={[styles.drop, dripping]} />}
      <View style={[styles.mouth, styles[mood]]} />
    </Animated.View>
  );
};

const makeStyles = (colors: ThemeColors) => {
  const frame = colors.textSecondary;
  return StyleSheet.create({
    wrap: { width: WIDTH, height: GEEK_HEIGHT, alignSelf: "center", marginBottom: 8 },
    // The mouth, centred under the bridge; each face shapes it.
    mouth: { position: "absolute", top: MOUTH_TOP, alignSelf: "center" },
    // A smile: the bottom of a small circle, drawn as a thin line. Wider
    // on a good day.
    rich: {
      top: MOUTH_TOP + 1,
      width: 16,
      height: 6,
      borderBottomLeftRadius: 8,
      borderBottomRightRadius: 8,
      borderLeftWidth: MOUTH,
      borderRightWidth: MOUTH,
      borderBottomWidth: MOUTH,
      borderColor: frame,
    },
    fine: {
      top: MOUTH_TOP + 1,
      width: 12,
      height: 5,
      borderBottomLeftRadius: 6,
      borderBottomRightRadius: 6,
      borderLeftWidth: MOUTH,
      borderRightWidth: MOUTH,
      borderBottomWidth: MOUTH,
      borderColor: frame,
    },
    // Not sure: a short flat line.
    tight: {
      top: MOUTH_TOP + 3,
      width: 9,
      height: MOUTH,
      borderRadius: MOUTH / 2,
      backgroundColor: frame,
    },
    // A small frown: the smile turned over.
    over: {
      top: MOUTH_TOP + 3,
      width: 10,
      height: 4,
      borderTopLeftRadius: 5,
      borderTopRightRadius: 5,
      borderLeftWidth: MOUTH,
      borderRightWidth: MOUTH,
      borderTopWidth: MOUTH,
      borderColor: frame,
    },
    lens: {
      position: "absolute",
      top: 0,
      width: LENS,
      height: LENS,
      borderRadius: LENS / 2,
      borderWidth: FRAME,
      borderColor: frame,
      backgroundColor: seeThrough(colors.primaryLight, 0.12),
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    // The bridge over the nose: a small arch.
    bridge: {
      position: "absolute",
      left: TEMPLE + LENS - 1,
      top: LENS / 2 - 7,
      width: BRIDGE + 2,
      height: 9,
      borderTopWidth: FRAME,
      borderLeftWidth: FRAME,
      borderRightWidth: FRAME,
      borderColor: frame,
      borderTopLeftRadius: 7,
      borderTopRightRadius: 7,
    },
    temple: {
      position: "absolute",
      top: LENS / 2 - 8,
      width: TEMPLE + 1,
      height: FRAME,
      borderRadius: FRAME / 2,
      backgroundColor: frame,
    },
    symbol: { fontSize: 21, fontWeight: "900", lineHeight: 25 },
    pupil: {
      width: 9,
      height: 9,
      borderRadius: 4.5,
      backgroundColor: colors.text,
      marginTop: 9,
    },
    squint: { width: 13, height: FRAME, borderRadius: FRAME / 2, backgroundColor: colors.text },
    shine: {
      position: "absolute",
      width: 6,
      height: LENS * 1.6,
      backgroundColor: "rgba(255,255,255,0.55)",
    },
    // A drop of sweat by the right lens.
    drop: {
      position: "absolute",
      right: 2,
      top: -2,
      width: 8,
      height: 8,
      borderRadius: 4,
      borderTopRightRadius: 0,
      backgroundColor: colors.info,
    },
  });
};
