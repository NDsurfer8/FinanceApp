import React, { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../contexts/ThemeContext";

/** How today is going, as weather: no words needed. */
export type Mood = "sunny" | "partly" | "cloudy" | "rainy";

/**
 * The day's weather over Today's number: sunny with the day's full share
 * (or more), partly sunny once some of it is spent, cloudy when money is
 * tight before payday, rain when today is over. It floats gently, and
 * springs in when the weather changes.
 */
export const DayMood: React.FC<{ mood: Mood }> = ({ mood }) => {
  const { colors } = useTheme();
  const float = useSharedValue(0);
  const pop = useSharedValue(1);

  useEffect(() => {
    float.value = withRepeat(
      withSequence(
        withTiming(-4, { duration: 1600, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1600, easing: Easing.inOut(Easing.sin) })
      ),
      -1
    );
  }, [float]);
  useEffect(() => {
    pop.value = 0.6;
    pop.value = withSpring(1, { damping: 9, stiffness: 180 });
  }, [mood, pop]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: float.value }, { scale: pop.value }],
  }));

  const { icon, color } = {
    sunny: { icon: "sunny" as const, color: colors.sun },
    partly: { icon: "partly-sunny" as const, color: colors.sun },
    cloudy: { icon: "cloudy" as const, color: colors.textTertiary },
    rainy: { icon: "rainy" as const, color: colors.info },
  }[mood];

  return (
    <Animated.View style={[styles.wrap, style]} accessible={false} importantForAccessibility="no-hide-descendants">
      <Ionicons name={icon} size={34} color={color} />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignItems: "center", marginBottom: 6 },
});
