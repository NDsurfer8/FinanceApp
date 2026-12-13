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

/**
 * Something extra on a special day (see TodayScreen): a party hat and
 * confetti on payday, a crown after a week kept within its amounts, a Santa
 * hat in December, a pumpkin at Halloween, sunglasses at the weekend.
 */
export type Extra = "party" | "crown" | "santa" | "pumpkin" | "shades";

// The app icon's glasses, to scale: lenses 348 by 284 with corners of 92,
// a frame of 36 and 52 between the lenses, in its 1024 square.
const LENS_W = 46;
const LENS_H = 38;
const CORNER = 12;
const FRAME = 4.6;
const GAP = 7;
const LENS = LENS_W;
const WIDTH = LENS_W * 2 + GAP;
/** Where the mouth sits, under the bridge, as on the icon. */
const MOUTH_TOP = LENS_H + 5;
/** The whole face, glasses and smile, from the top of the lenses. */
export const GEEK_HEIGHT = MOUTH_TOP + 10;
/** How thick the smile is drawn: thinner than the frame. */
const MOUTH = 2;
/** Room above the glasses for a hat or a crown. */
export const HAT_ROOM = 16;

/**
 * The app icon's glasses over Today's number, with a face for the day:
 * green $ eyes with a shine across the lenses when the day's full share
 * (or more) is there; eyes glancing down at the number, blinking now and
 * then, once some of it is spent; a squint and a drop of sweat when money
 * is tight before payday; × eyes and the glasses knocked crooked when today
 * is over. A small mouth goes with it: a smile, a flat line, a frown. They
 * float gently, and spring when the face changes. Drawn from plain views,
 * like the day chart, to the icon's proportions. On a special day there is
 * something extra on top (see Extra).
 */
export const DayMood: React.FC<{ mood: Mood; extra?: Extra | null }> = ({ mood, extra = null }) => {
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

  // Sunglasses on a good day: dark lenses, the shine still crossing them.
  const shades = extra === "shades" && (mood === "rich" || mood === "fine");
  const eye = (side: "left" | "right") => {
    if (shades) return <Animated.View style={[styles.shine, shining]} />;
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
      <View style={[styles.lens, { left: 0 }, shades ? styles.dark : {}]}>{eye("left")}</View>
      <View style={styles.bridge} />
      <View style={[styles.lens, { left: LENS_W + GAP }, shades ? styles.dark : {}]}>{eye("right")}</View>
      {mood === "tight" && <Animated.View style={[styles.drop, dripping]} />}
      <View style={[styles.mouth, styles[mood]]} />
      {extra && extra !== "shades" && <Topper extra={extra} styles={styles} />}
    </Animated.View>
  );
};

/** The extra on a special day, drawn above the glasses. */
const Topper: React.FC<{ extra: Exclude<Extra, "shades">; styles: ReturnType<typeof makeStyles> }> = ({
  extra,
  styles,
}) => {
  switch (extra) {
    case "party":
      return (
        <>
          <View style={[styles.cone, styles.partyCone]} />
          <View style={[styles.pom, styles.partyPom]} />
          {CONFETTI.map((bit, index) => (
            <View key={index} style={[styles.confetti, bit]} />
          ))}
        </>
      );
    case "santa":
      return (
        <>
          <View style={[styles.cone, styles.santaCone]} />
          <View style={styles.santaBand} />
          <View style={[styles.pom, styles.santaPom]} />
        </>
      );
    case "crown":
      return (
        <View style={styles.crown}>
          {[0, 1, 2].map((point) => (
            <View key={point} style={[styles.crownPoint, { left: point * 7 }]} />
          ))}
          <View style={styles.crownBand} />
        </View>
      );
    case "pumpkin":
      return (
        <>
          <View style={styles.pumpkin} />
          <View style={styles.stem} />
        </>
      );
  }
};

// A few bits of confetti around the face on payday.
const CONFETTI = [
  { left: -10, top: -4, backgroundColor: "#f2b705", transform: [{ rotate: "20deg" }] },
  { left: WIDTH + 4, top: -10, backgroundColor: "#5b5bd6", transform: [{ rotate: "-30deg" }] },
  { left: WIDTH + 8, top: 18, backgroundColor: "#cf3f57", transform: [{ rotate: "45deg" }] },
  { left: -14, top: 22, backgroundColor: "#12a172", transform: [{ rotate: "-15deg" }] },
];

const makeStyles = (colors: ThemeColors) => {
  const frame = colors.text;
  return StyleSheet.create({
    wrap: { width: WIDTH, height: GEEK_HEIGHT, alignSelf: "center", marginBottom: 8, marginTop: HAT_ROOM },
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
    // Wide lenses with round corners, open in the middle, as on the icon.
    lens: {
      position: "absolute",
      top: 0,
      width: LENS_W,
      height: LENS_H,
      borderRadius: CORNER,
      borderWidth: FRAME,
      borderColor: frame,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    dark: { backgroundColor: seeThrough(frame, 0.85) },
    // The bridge over the nose: a small arch joining the lenses.
    bridge: {
      position: "absolute",
      left: LENS_W - 3,
      top: 9,
      width: GAP + 6,
      height: 7,
      borderTopWidth: FRAME,
      borderLeftWidth: FRAME,
      borderRightWidth: FRAME,
      borderColor: frame,
      borderTopLeftRadius: 6,
      borderTopRightRadius: 6,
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
    // Hats: a cone (a triangle drawn with borders) tipped on the left lens.
    cone: {
      position: "absolute",
      width: 0,
      height: 0,
      borderLeftWidth: 9,
      borderRightWidth: 9,
      borderBottomWidth: 22,
      borderLeftColor: "transparent",
      borderRightColor: "transparent",
      transform: [{ rotate: "-18deg" }],
    },
    pom: { position: "absolute", width: 7, height: 7, borderRadius: 3.5 },
    partyCone: { left: 8, top: -21, borderBottomColor: "#5b5bd6" },
    partyPom: { left: 10, top: -24, backgroundColor: "#f2b705" },
    confetti: { position: "absolute", width: 5, height: 3, borderRadius: 1 },
    santaCone: { left: 8, top: -21, borderBottomColor: "#d63a3a" },
    santaBand: {
      position: "absolute",
      left: 3,
      top: -7,
      width: 24,
      height: 6,
      borderRadius: 3,
      backgroundColor: "#ffffff",
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      transform: [{ rotate: "-18deg" }],
    },
    santaPom: { left: 10, top: -24, backgroundColor: "#ffffff", borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
    // A small gold crown over the bridge.
    crown: { position: "absolute", left: WIDTH / 2 - 11, top: -15, width: 22, height: 13, alignItems: "center" },
    crownPoint: {
      position: "absolute",
      top: 0,
      width: 0,
      height: 0,
      borderLeftWidth: 4,
      borderRightWidth: 4,
      borderBottomWidth: 8,
      borderLeftColor: "transparent",
      borderRightColor: "transparent",
      borderBottomColor: "#f2b705",
    },
    crownBand: { position: "absolute", bottom: 0, width: 22, height: 5, borderRadius: 1.5, backgroundColor: "#f2b705" },
    // A pumpkin sitting on the right lens.
    pumpkin: {
      position: "absolute",
      left: LENS_W + GAP + 26,
      top: -11,
      width: 15,
      height: 12,
      borderRadius: 6,
      backgroundColor: "#f08a24",
    },
    stem: { position: "absolute", left: LENS_W + GAP + 32, top: -14, width: 3, height: 4, borderRadius: 1, backgroundColor: "#3f7d3a" },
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
