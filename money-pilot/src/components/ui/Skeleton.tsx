import React, { useEffect } from "react";
import { View, type DimensionValue, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "../../contexts/ThemeContext";

interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: ViewStyle;
}

/**
 * A softly pulsing placeholder block. Used in place of spinners so a screen
 * keeps its shape while content loads.
 */
export const Skeleton: React.FC<SkeletonProps> = ({
  width = "100%",
  height = 16,
  radius = 8,
  style,
}) => {
  const { colors } = useTheme();
  const opacity = useSharedValue(0.55);

  useEffect(() => {
    opacity.value = withRepeat(
      withTiming(1, { duration: 800, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: colors.surfaceSecondary,
        },
        style,
        animatedStyle,
      ]}
    />
  );
};

const SkeletonCard: React.FC<{ lines?: number; tall?: boolean }> = ({
  lines = 2,
  tall = false,
}) => {
  const { colors } = useTheme();
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: 20,
        padding: 20,
        marginBottom: 16,
      }}
    >
      <Skeleton width="45%" height={14} />
      <Skeleton
        width="70%"
        height={tall ? 36 : 24}
        radius={10}
        style={{ marginTop: 14 }}
      />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          width={i % 2 === 0 ? "100%" : "82%"}
          height={12}
          style={{ marginTop: 14 }}
        />
      ))}
    </View>
  );
};

/**
 * Full-screen placeholder shaped like the app's card layouts. Shown while the
 * first batch of data arrives.
 */
export const ScreenSkeleton: React.FC = () => {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingHorizontal: 20,
        paddingTop: 72,
      }}
      accessibilityLabel="Loading"
      accessibilityRole="progressbar"
    >
      <Skeleton width="50%" height={28} radius={10} />
      <Skeleton width="32%" height={14} style={{ marginTop: 10 }} />
      <View style={{ height: 24 }} />
      <SkeletonCard tall lines={1} />
      <SkeletonCard lines={3} />
      <SkeletonCard lines={2} />
    </View>
  );
};
