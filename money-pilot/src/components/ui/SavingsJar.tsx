import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

interface SavingsJarProps {
  /** How full the jar is, 0 to 1. */
  level: number;
  color: string;
  /** Colour of the glass outline and lid. */
  outline: string;
  /** An empty, dashed jar: nothing is being saved yet. */
  empty?: boolean;
}

const BODY_HEIGHT = 40;

/** A small jar whose contents rise and fall with the money kept in it. */
export const SavingsJar: React.FC<SavingsJarProps> = ({
  level,
  color,
  outline,
  empty,
}) => {
  const clamped = Math.max(0, Math.min(Number.isFinite(level) ? level : 0, 1));
  const height = useSharedValue(0);

  useEffect(() => {
    height.value = withSpring(clamped * (BODY_HEIGHT - 4), {
      damping: 14,
      stiffness: 120,
    });
  }, [clamped, height]);

  const fillStyle = useAnimatedStyle(() => ({ height: height.value }));

  return (
    <View style={styles.jar} accessible={false}>
      <View style={[styles.lid, { backgroundColor: outline }]} />
      <View
        style={[
          styles.body,
          { borderColor: outline },
          empty && { borderStyle: "dashed" },
        ]}
      >
        <Animated.View
          style={[styles.fill, { backgroundColor: color }, fillStyle]}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  jar: { width: 38, alignItems: "center" },
  lid: { width: 24, height: 5, borderRadius: 2.5, marginBottom: 2 },
  body: {
    width: 38,
    height: BODY_HEIGHT,
    borderWidth: 2,
    borderRadius: 11,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  fill: { width: "100%" },
});
