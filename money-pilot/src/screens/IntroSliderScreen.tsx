import React, { useEffect, useMemo } from "react";
import { Pressable, View, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppIntroSlider from "react-native-app-intro-slider";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { loadLanguageOnDemand } from "../config/i18n";
import { Text } from "../components/ui/Text";
import { useTheme, type ThemeColors } from "../contexts/ThemeContext";

interface IntroSlide {
  key: string;
  title: string;
  text: string;
  icon: keyof typeof Ionicons.glyphMap;
}

interface IntroSliderScreenProps {
  onDone: () => void;
  /** For someone who already has an account. */
  onSignIn?: () => void;
}

export const IntroSliderScreen: React.FC<IntroSliderScreenProps> = ({
  onDone,
  onSignIn,
}) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // Make sure the device language is loaded before the first slide shows.
  useEffect(() => {
    if (i18n.language && i18n.language !== "en") {
      loadLanguageOnDemand(i18n.language);
    }
  }, [i18n.language]);

  const slides: IntroSlide[] = [
    {
      key: "welcome",
      title: t("intro.slide1.title"),
      text: t("intro.slide1.text"),
      icon: "wallet",
    },
    {
      key: "quick-add",
      title: t("intro.slide5.title"),
      text: t("intro.slide5.text"),
      icon: "sparkles",
    },
    {
      key: "expenses",
      title: t("intro.slide4.title"),
      text: t("intro.slide4.text"),
      icon: "receipt",
    },
    {
      key: "security",
      title: t("intro.slide6.title"),
      text: t("intro.slide6.text"),
      icon: "lock-closed",
    },
  ];

  const renderItem = ({ item }: { item: IntroSlide }) => (
    <View style={[styles.slide, { paddingTop: insets.top }]}>
      <View style={styles.iconHalo}>
        <View style={styles.iconCircle}>
          <Ionicons name={item.icon} size={56} color="#ffffff" />
        </View>
      </View>
      <Text style={styles.title}>{item.title}</Text>
      <Text style={styles.text}>{item.text}</Text>
    </View>
  );

  const renderCircleButton = (icon: keyof typeof Ionicons.glyphMap) => () =>
    (
      <View style={styles.buttonCircle}>
        <Ionicons name={icon} color="#ffffff" size={24} />
      </View>
    );

  return (
    <View style={styles.container}>
      <AppIntroSlider
        data={slides}
        renderItem={renderItem}
        renderDoneButton={renderCircleButton("checkmark")}
        renderNextButton={renderCircleButton("arrow-forward")}
        renderSkipButton={() => (
          <View style={styles.skipButton}>
            <Text style={styles.skipText}>{t("common.skip")}</Text>
          </View>
        )}
        onDone={onDone}
        onSkip={onDone}
        showSkipButton
        dotStyle={styles.dot}
        activeDotStyle={styles.activeDot}
      />
      {!!onSignIn && (
        <Pressable
          onPress={onSignIn}
          hitSlop={10}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.signIn,
            { top: insets.top + 12 },
            pressed && { opacity: 0.5 },
          ]}
        >
          <Text style={styles.signInText}>{t("guest.have_account")}</Text>
        </Pressable>
      )}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    signIn: { position: "absolute", right: 20 },
    signInText: { fontSize: 15, fontWeight: "600", color: colors.primary },
    slide: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 32,
      paddingBottom: 96,
      backgroundColor: colors.background,
    },
    iconHalo: {
      width: 184,
      height: 184,
      borderRadius: 92,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary + "1f",
      marginBottom: 48,
    },
    iconCircle: {
      width: 120,
      height: 120,
      borderRadius: 60,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    title: {
      fontSize: 30,
      fontWeight: "700",
      color: colors.text,
      textAlign: "center",
      marginBottom: 14,
      letterSpacing: -0.5,
    },
    text: {
      fontSize: 17,
      lineHeight: 25,
      color: colors.textSecondary,
      textAlign: "center",
    },
    buttonCircle: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    skipButton: {
      height: 48,
      justifyContent: "center",
      paddingHorizontal: 12,
    },
    skipText: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      marginHorizontal: 4,
      backgroundColor: colors.border,
    },
    activeDot: {
      width: 24,
      height: 8,
      borderRadius: 4,
      marginHorizontal: 4,
      backgroundColor: colors.primary,
    },
  });
