import React, { useEffect } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

interface ProgressBarProps {
  /** 0 to 1; values outside are clamped. */
  ratio: number;
  color: string;
  trackColor: string;
  style?: ViewStyle;
}

/** A thin bar whose fill glides to its new length when the value changes. */
export const ProgressBar: React.FC<ProgressBarProps> = ({
  ratio,
  color,
  trackColor,
  style,
}) => {
  const clamped = Math.max(0, Math.min(Number.isFinite(ratio) ? ratio : 0, 1));
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(clamped, { duration: 450 });
  }, [clamped, progress]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${progress.value * 100}%`,
  }));

  return (
    <View style={[styles.track, { backgroundColor: trackColor }, style]}>
      <Animated.View
        style={[styles.fill, { backgroundColor: color }, fillStyle]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 4 },
});
