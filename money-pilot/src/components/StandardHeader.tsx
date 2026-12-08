import React, { useLayoutEffect } from "react";
import { StyleSheet } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { Text } from "./ui/Text";
import { useTheme } from "../contexts/ThemeContext";

interface StandardHeaderProps {
  title: string;
  subtitle?: string;
  /** Kept for existing call sites. The native header has its own back button. */
  onBack?: () => void;
  showBackButton?: boolean;
}

/**
 * Puts the screen title in the native navigation bar (so it gets the system
 * back button, swipe-back and the platform look) and renders the optional
 * subtitle as the first line of the screen.
 */
export const StandardHeader: React.FC<StandardHeaderProps> = ({
  title,
  subtitle,
}) => {
  const navigation = useNavigation();
  const { colors } = useTheme();

  useLayoutEffect(() => {
    navigation.setOptions({ title });
  }, [navigation, title]);

  if (!subtitle) return null;

  return (
    <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
      {subtitle}
    </Text>
  );
};

const styles = StyleSheet.create({
  subtitle: {
    fontSize: 15,
    lineHeight: 21,
    marginBottom: 20,
  },
});
