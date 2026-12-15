import React, { useEffect, useMemo } from "react";
import {
  ScrollView,
  View,
  Pressable,
  StyleSheet,
  Linking,
  Alert,
  Platform,
  Share,
} from "react-native";
import { Image } from "expo-image";
import { StandardHeader } from "../components/StandardHeader";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "../components/ui/Text";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { Card } from "../components/ui/Card";
import * as MailComposer from "expo-mail-composer";
import * as StoreReview from "expo-store-review";
import { useAuth } from "../hooks/useAuth";
import { useTranslation } from "react-i18next";
import { loadLanguageOnDemand } from "../config/i18n";

interface AboutScreenProps {
  navigation: any;
}

export const AboutScreen: React.FC<AboutScreenProps> = ({ navigation }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const appVersion = Constants.expoConfig?.version || "1.0.0";
  const appName = Constants.expoConfig?.name || "Budget Geek";

  // Ensure language is loaded when component mounts
  useEffect(() => {
    const loadLanguage = async () => {
      if (i18n.language && i18n.language !== "en") {
        await loadLanguageOnDemand(i18n.language);
      }
    };
    loadLanguage();
  }, [i18n.language]);

  const openPrivacyPolicy = () => {
    navigation.navigate("PrivacyPolicy");
  };

  const openTermsOfService = () => {
    navigation.navigate("TermsOfService");
  };

  const openSupportEmail = async () => {
    try {
      const isAvailable = await MailComposer.isAvailableAsync();

      if (!isAvailable) {
        Alert.alert(
          t("about.email_not_available"),
          t("about.email_not_available_message"),
          [{ text: t("common.ok") }]
        );
        return;
      }

      const userInfo = user
        ? `\n\nUser Information:\n- User ID: ${user.uid}\n- Email: ${
            user.email || "Not provided"
          }\n- Display Name: ${user.displayName || "Not provided"}`
        : "";

      const emailContent = {
        recipients: ["support@budgetgeek.ai"],
        subject: t("about.email_subject"),
        body: `${t("about.email_greeting")}

${t("about.email_body")}

${userInfo}

${t("about.email_issue_description")}:
[${t("about.email_issue_placeholder")}]

${t("about.email_device_info")}:
- ${t("about.email_app_version")}: ${appVersion}
- ${t("about.email_platform")}: ${Platform.OS}
- ${t("about.email_device")}: ${Platform.OS === "ios" ? "iOS" : "Android"}

${t("about.email_thanks")}

${t("about.email_best_regards")},
${user?.displayName || t("about.email_user")}`,
        isHtml: false,
      };

      const result = await MailComposer.composeAsync(emailContent);

      if (result.status === MailComposer.MailComposerStatus.SENT) {
        Alert.alert(t("about.email_sent"), t("about.email_sent_message"), [
          { text: t("common.ok") },
        ]);
      }
    } catch (error) {
      console.error("Error opening email composer:", error);
      Alert.alert(t("common.error"), t("about.email_composer_error"), [
        { text: t("common.ok") },
      ]);
    }
  };

  const openWebsite = () => {
    Linking.openURL("https://budgetgeek.ai/");
  };

  // const openGitHub = () => {
  //   Linking.openURL("https://github.com/ndsurf888/vectorfii");
  // };

  const shareApp = async () => {
    try {
      // Start with general share as the primary option
      // This is more reliable and doesn't require permissions
      shareAppGeneral();
    } catch (error) {
      console.error("Error sharing app:", error);
      Alert.alert(t("common.error"), t("about.share_error"), [
        { text: t("common.ok") },
      ]);
    }
  };

  const shareAppGeneral = async () => {
    try {
      // Prepare share content
      const shareContent = {
        title: t("about.share_title"),
        message: `${t("about.share_message")}

${t("about.share_download")}:
https://budgetgeek.ai/

#BudgetGeek #Finance #Budgeting #Investing`,
        url: "https://budgetgeek.ai/",
      };

      // Share the app using React Native's Share API
      const result = await Share.share(shareContent);

      if (result.action === Share.sharedAction) {
        if (result.activityType) {
          // Shared with activity type
        } else {
          // Shared successfully
        }
      } else if (result.action === Share.dismissedAction) {
        // Share dismissed
      }
    } catch (error) {
      console.error("Error sharing app:", error);

      // Fallback to a simpler share if the main one fails
      try {
        const simpleShare = {
          message: `${t("about.share_simple")} https://budgetgeek.ai/`,
        };
        await Share.share(simpleShare);
      } catch (fallbackError) {
        console.error("Fallback share also failed:", fallbackError);
        Alert.alert(
          t("about.sharing_unavailable"),
          t("about.sharing_unavailable_message"),
          [{ text: t("common.ok") }]
        );
      }
    }
  };

  const rateApp = async () => {
    try {
      // Check if the app is available for review
      const isAvailable = await StoreReview.isAvailableAsync();

      if (!isAvailable) {
        Alert.alert(
          t("about.rating_not_available"),
          t("about.rating_not_available_message"),
          [{ text: t("common.ok") }]
        );
        return;
      }

      // Check if the user has already rated the app
      const hasAction = await StoreReview.hasAction();

      if (!hasAction) {
        Alert.alert(
          t("about.rating_not_available"),
          t("about.rating_not_available_message"),
          [{ text: t("common.ok") }]
        );
        return;
      }

      // Request a review
      await StoreReview.requestReview();

      // Show thank you message after requesting review
      Alert.alert(t("about.thank_you"), t("about.thank_you_message"), [
        { text: t("common.ok") },
      ]);
    } catch (error) {
      console.error("Error requesting app review:", error);
      Alert.alert(t("common.error"), t("about.rating_error"), [
        { text: t("common.ok") },
      ]);
    }
  };

  // One tappable row, as in Settings.
  const linkRow = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    onPress: () => void,
    last = false
  ) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        !last && styles.divider,
        pressed && { opacity: 0.6 },
      ]}
    >
      <Ionicons name={icon} size={20} color={colors.textSecondary} />
      <Text style={styles.rowLabel} numberOfLines={1}>
        {label}
      </Text>
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </Pressable>
  );

  const features = [
    "feature_expense_tracking",
    "feature_budget_management",
    "feature_notifications",
    "feature_encryption",
  ];

  return (
    <SafeAreaView
      edges={["left", "right", "bottom"]}
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <StandardHeader
          title={t("about.title")}
          subtitle={t("about.subtitle")}
        />

        {/* The app itself: its icon and the wordmark as on the website,
            "Geek" in the softer grey. */}
        <View style={styles.hero}>
          <Image
            source={require("../../assets/appstore.png")}
            style={styles.appIcon}
            contentFit="cover"
          />
          <Text style={styles.appName} accessibilityLabel={appName}>
            Budget
            <Text style={{ color: colors.textTertiary }}>Geek</Text>
          </Text>
          <Text style={styles.version}>
            {t("about.version")} {appVersion}
          </Text>
          <Text style={styles.tagline}>{t("about.app_tagline")}</Text>
        </View>

        <Text style={styles.sectionTitle}>{t("about.about_vectorfi")}</Text>
        <Card style={[styles.group, styles.padded]}>
          <Text style={styles.body}>{t("about.description_1")}</Text>
          <Text style={[styles.body, { marginTop: 10 }]}>
            {t("about.description_2")}
          </Text>
        </Card>

        <Text style={styles.sectionTitle}>{t("about.key_features")}</Text>
        <Card style={styles.group}>
          {features.map((key, index) => (
            <View
              key={key}
              style={[styles.row, index < features.length - 1 && styles.divider]}
            >
              <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
              <Text style={styles.rowLabel}>{t(`about.${key}`)}</Text>
            </View>
          ))}
        </Card>

        <Text style={styles.sectionTitle}>{t("about.quick_actions")}</Text>
        <Card style={styles.group}>
          {linkRow("share-outline", t("about.share_app"), shareApp)}
          {linkRow("star-outline", t("about.rate_app"), rateApp)}
          {linkRow("mail-outline", t("about.contact_support"), openSupportEmail)}
          {linkRow("globe-outline", t("about.visit_website"), openWebsite, true)}
        </Card>

        <Text style={styles.sectionTitle}>{t("about.legal")}</Text>
        <Card style={styles.group}>
          {linkRow("document-text-outline", t("about.privacy_policy"), openPrivacyPolicy)}
          {linkRow("document-outline", t("about.terms_of_service"), openTermsOfService, true)}
        </Card>

        <Text style={styles.sectionTitle}>{t("about.developer")}</Text>
        <Card style={[styles.group, styles.padded, { alignItems: "center" }]}>
          <Text style={styles.developerName}>{t("about.developer_name")}</Text>
          <Text style={styles.small}>{t("about.developer_description")}</Text>
          <Text style={styles.small}>{t("about.developer_tech")}</Text>
        </Card>

        <View style={styles.footer}>
          <Text style={styles.small}>
            {t("about.copyright", { year: new Date().getFullYear() })}
          </Text>
          <Text style={styles.small}>{t("about.copyright_message")}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1 },
    scrollContent: { padding: 16, paddingBottom: 48 },
    hero: { alignItems: "center", paddingTop: 8, paddingBottom: 8 },
    appIcon: {
      width: 88,
      height: 88,
      borderRadius: 20,
      borderCurve: "continuous",
      marginBottom: 14,
    },
    appName: {
      fontSize: 26,
      fontWeight: "800",
      letterSpacing: -0.3,
      color: colors.text,
    },
    version: { fontSize: 14, color: colors.textTertiary, marginTop: 4 },
    tagline: {
      fontSize: 16,
      lineHeight: 22,
      color: colors.textSecondary,
      textAlign: "center",
      marginTop: 10,
      marginHorizontal: 12,
    },
    sectionTitle: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
      textTransform: "uppercase",
      letterSpacing: 0.4,
      marginTop: 18,
      marginBottom: 8,
      marginHorizontal: 16,
    },
    group: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      borderCurve: "continuous",
      paddingHorizontal: 16,
    },
    padded: { paddingVertical: 16 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 54,
      paddingVertical: 8,
    },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rowLabel: { flex: 1, fontSize: 16, color: colors.text },
    body: { fontSize: 15, lineHeight: 22, color: colors.textSecondary },
    developerName: {
      fontSize: 17,
      fontWeight: "700",
      color: colors.text,
      marginBottom: 6,
    },
    small: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
      textAlign: "center",
    },
    footer: { alignItems: "center", marginTop: 28, gap: 2 },
  });
