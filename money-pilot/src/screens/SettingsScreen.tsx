import { joinedBudget } from "../services/sharedBudget";
import React, { useMemo, useState, useEffect } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { useIsGuest } from "../hooks/useIsGuest";
import { Image } from "expo-image";
import { Text } from "../components/ui/Text";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useAuth } from "../hooks/useAuth";
import { useFocusEffect } from "@react-navigation/native";
import { useUser } from "../context/UserContext";
import { sendEmailVerificationLink } from "../services/auth";
import { useCarryOverSetting } from "../hooks/useCarryOver";
import { usePaywall } from "../hooks/usePaywall";
import revenueCatService from "../services/revenueCat";
import { useSubscription } from "../contexts/SubscriptionContext";
import {
  useTheme,
  ThemeColors,
  THEME_ACCENTS,
} from "../contexts/ThemeContext";
import { Card, GlassFill, glassClear } from "../components/ui/Card";
import { PressableScale } from "../components/ui/PressableScale";
import { useTranslation } from "react-i18next";
import { LanguageSelector } from "../components/LanguageSelector";
import { CurrencySelector } from "../components/CurrencySelector";
import { ExportYearSelector } from "../components/ExportYearSelector";
import { useLanguage } from "../contexts/LanguageContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useExportData } from "../hooks/useExportData";

interface SettingsScreenProps {
  onLogout?: () => void;
  navigation?: any;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  onLogout,
  navigation,
}) => {
  const { user } = useAuth();
  const { currentUser, forceRefresh } = useUser();
  const [photoKey, setPhotoKey] = useState(Date.now());
  const { presentPaywall } = usePaywall();
  const [showLanguageSelector, setShowLanguageSelector] = useState(false);
  const [showCurrencySelector, setShowCurrencySelector] = useState(false);
  const { currentLanguage, availableLanguages } = useLanguage();
  const { selectedCurrency, availableCurrencies, formatCurrency } =
    useCurrency();
  const { t } = useTranslation();
  const { exportNow, years: exportYears, pickYear, closeYears } =
    useExportData();

  const handlePaywallPress = async () => {
    setLoading(true);
    try {
      await presentPaywall();
    } finally {
      setLoading(false);
    }
  };
  const { subscriptionStatus, isEligibleForIntroOffer, hasPremiumAccess, refreshSubscriptionStatus } =
    useSubscription();
  // Bought before, on this phone or another, or as a guest whose account is
  // gone: the store gives it back to whoever is signed in now.
  const [restoring, setRestoring] = useState(false);
  const restorePurchases = async () => {
    setRestoring(true);
    try {
      // Decided from the store's own answer to the restore: a later check
      // that fails must not read as "nothing found".
      const info = await revenueCatService.restorePurchases();
      const back = revenueCatService.hasPremium(info);
      refreshSubscriptionStatus(true).catch(() => {});
      Alert.alert(t(back ? "settings.restore_done" : "settings.restore_none"));
    } catch {
      Alert.alert(t("settings.restore_failed"));
    } finally {
      setRestoring(false);
    }
  };
  const {
    theme,
    setTheme,
    isDark,
    colors,
    accent,
    setAccent,
    glass,
    setGlass,
    glassAvailable,
  } = useTheme();
  const { carryOver, toggleCarryOver } = useCarryOverSetting();
  const [loading, setLoading] = useState(false);
  const [emailVerificationLoading, setEmailVerificationLoading] =
    useState(false);

  // Haptic feedback wrapper functions
  const chooseTheme = (mode: "system" | "light" | "dark") => {
    if (mode === theme) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setTheme(mode);
  };

  const handleEmailVerification = async () => {
    if (!currentUser?.email) {
      Alert.alert("Error", "No email address found for this account.");
      return;
    }

    if (currentUser.emailVerified) {
      Alert.alert("Already Verified", "Your email is already verified.");
      return;
    }

    setEmailVerificationLoading(true);
    try {
      await sendEmailVerificationLink();
      Alert.alert(
        "Verification Email Sent",
        `We've sent a verification email to ${currentUser.email}. Please check your inbox and click the verification link.`,
        [{ text: "OK" }]
      );
    } catch (error: any) {
      console.error("Email verification error:", error);
      Alert.alert(
        "Verification Failed",
        error.message || "Failed to send verification email. Please try again."
      );
    } finally {
      setEmailVerificationLoading(false);
    }
  };

  // Function to format display name for long names
  const formatDisplayName = (displayName: string | null | undefined) => {
    if (!displayName) return { firstName: "User", lastName: "" };

    const nameParts = displayName.trim().split(" ");
    if (nameParts.length === 1) {
      return { firstName: nameParts[0], lastName: "" };
    }

    // If name is longer than 20 characters, split it
    if (displayName.length > 20) {
      const firstName = nameParts[0];
      const lastName = nameParts.slice(1).join(" ");
      return { firstName, lastName };
    }

    // For shorter names, keep on one line
    return { firstName: displayName, lastName: "" };
  };

  // Get introductory offer eligibility from RevenueCat
  const introOfferEligible = isEligibleForIntroOffer();

  // Force re-render when photo URL changes
  useEffect(() => {
    if (currentUser?.photoURL) {
      // Photo URL changed, updating key
      setPhotoKey(Date.now()); // Use timestamp for unique key
    }
  }, [currentUser?.photoURL]);

  // Refresh user data when screen comes into focus (optimized)
  useFocusEffect(
    React.useCallback(() => {
      // Screen focused, checking data freshness

      // Only refresh user data if it's stale (older than 5 minutes)
      const lastRefresh = (forceRefresh as any).lastCallTime || 0;
      const timeSinceLastRefresh = Date.now() - lastRefresh;
      const FIVE_MINUTES = 5 * 60 * 1000;

      if (timeSinceLastRefresh > FIVE_MINUTES) {
        // Data is stale, refreshing
        forceRefresh();
        (forceRefresh as any).lastCallTime = Date.now();
      } else {
        // Data is fresh, skipping refresh
      }
    }, [forceRefresh])
  );


  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Their own subscription, or their partner's on a shared budget.
  const isPremium = hasPremiumAccess();
  const sharedBy = !subscriptionStatus?.isPremium ? joinedBudget() : null;
  const { firstName, lastName } = formatDisplayName(currentUser?.displayName);
  const isGuest = useIsGuest();
  const displayName = [firstName, lastName].filter(Boolean).join(" ");
  const languageName =
    availableLanguages.find((lang) => lang.code === currentLanguage)
      ?.nativeName || "English";

  const linkRow = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    onPress: () => void,
    options: { value?: string; last?: boolean } = {}
  ) => (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !options.last && styles.divider,
        pressed && { opacity: 0.6 },
      ]}
    >
      <Ionicons name={icon} size={20} color={colors.textSecondary} />
      <Text style={styles.rowLabel} numberOfLines={1}>
        {label}
      </Text>
      {!!options.value && (
        <Text style={styles.rowValue} numberOfLines={1}>
          {options.value}
        </Text>
      )}
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </Pressable>
  );

  const switchRow = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    value: boolean,
    onChange: () => void
  ) => (
    <View style={[styles.row, styles.divider]}>
      <Ionicons name={icon} size={20} color={colors.textSecondary} />
      <Text style={styles.rowLabel} numberOfLines={2}>
        {label}
      </Text>
      {/* A box of its own keeps the switch in the middle of the row
          however tall the label makes it. */}
      <View style={styles.switchBox}>
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ false: colors.border, true: colors.primary }}
        />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Profile, or for a guest the way to an account. */}
        {isGuest ? (
          <Pressable
            onPress={() => navigation?.navigate("CreateAccount")}
            style={({ pressed }) => [
              styles.profile,
              glass && glassClear,
              pressed && { opacity: 0.7 },
            ]}
          >
            <GlassFill radius={22} />
            <View style={styles.avatar}>
              <Ionicons
                name="cloud-upload-outline"
                size={26}
                color={colors.primary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {t("guest.create_account")}
              </Text>
              <Text style={styles.email} numberOfLines={2}>
                {t("guest.create_account_note")}
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.textTertiary}
            />
          </Pressable>
        ) : (
        <Pressable
          onPress={() => navigation?.navigate("EditProfile")}
          style={({ pressed }) => [
            styles.profile,
            glass && glassClear,
            pressed && { opacity: 0.7 },
          ]}
        >
          <GlassFill radius={22} />
          <View style={styles.avatar}>
            {currentUser?.photoURL ? (
              <Image
                key={photoKey}
                source={{ uri: currentUser.photoURL }}
                style={styles.avatarImage}
                contentFit="cover"
                transition={150}
              />
            ) : (
              <Text style={styles.avatarInitial}>
                {(displayName || "U").charAt(0).toUpperCase()}
              </Text>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>
              {displayName}
            </Text>
            {!!currentUser?.email && (
              <Text style={styles.email} numberOfLines={1}>
                {currentUser.email}
              </Text>
            )}
          </View>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={colors.textTertiary}
          />
        </Pressable>
        )}

        {!!currentUser?.email && !currentUser.emailVerified && (
          <Pressable
            onPress={handleEmailVerification}
            disabled={emailVerificationLoading}
            style={({ pressed }) => [
              styles.verify,
              (pressed || emailVerificationLoading) && { opacity: 0.5 },
            ]}
          >
            <Ionicons name="mail-outline" size={18} color={colors.warning} />
            <Text style={styles.verifyText}>{t("settings.verify_email")}</Text>
          </Pressable>
        )}

        {/* Plan */}
        <Card style={styles.plan}>
          <View style={styles.planHeader}>
            <Ionicons
              name={isPremium ? "star" : "star-outline"}
              size={20}
              color={colors.primary}
            />
            <Text style={styles.planTitle}>
              {isPremium ? t("settings.premium") : t("settings.free")}
            </Text>
          </View>
          <Text style={styles.planText}>
            {t("settings.premium_active_description")}
          </Text>
          {isPremium && sharedBy ? (
            <Text style={styles.planMeta}>
              {t("settings.premium_shared", {
                name: sharedBy.ownerName || t("share.partner"),
              })}
            </Text>
          ) : isPremium ? (
            subscriptionStatus?.expirationDate && (
              <Text style={styles.planMeta}>
                {t("settings.renews")}{" "}
                {subscriptionStatus.expirationDate.toLocaleDateString()}
              </Text>
            )
          ) : (
            <PressableScale
              haptic
              disabled={loading}
              onPress={handlePaywallPress}
              style={[styles.planButton, { opacity: loading ? 0.6 : 1 }]}
            >
              <Ionicons
                name={introOfferEligible ? "gift" : "star"}
                size={18}
                color={colors.buttonText}
              />
              <Text style={styles.planButtonText}>
                {t("settings.see_plans_pricing")}
              </Text>
            </PressableScale>
          )}
          {!isPremium && (
            <Pressable
              onPress={restorePurchases}
              disabled={restoring}
              accessibilityRole="button"
              hitSlop={8}
              style={({ pressed }) => [styles.restore, (pressed || restoring) && { opacity: 0.5 }]}
            >
              <Text style={styles.restoreText}>{t("settings.restore_purchases")}</Text>
            </Pressable>
          )}
        </Card>

        {/* Preferences */}
        <Card style={styles.group}>
          {/* Appearance: follows the phone unless light or dark is picked. */}
          <View style={[styles.row, styles.divider]}>
            <Ionicons
              name={isDark ? "moon-outline" : "sunny-outline"}
              size={20}
              color={colors.textSecondary}
            />
            <Text style={styles.rowLabel} numberOfLines={1}>
              {t("settings.appearance")}
            </Text>
            <View style={styles.themeChoice}>
              {(["system", "light", "dark"] as const).map((mode) => {
                const active = theme === mode;
                return (
                  <Pressable
                    key={mode}
                    onPress={() => chooseTheme(mode)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.themeOption,
                      active && { backgroundColor: colors.surface },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.themeOptionText,
                        active && { color: colors.text },
                      ]}
                    >
                      {t(`settings.theme_${mode}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          {/* Colour theme: one tap on a dot repaints the app. */}
          <View style={[styles.row, styles.divider]}>
            <Ionicons
              name="color-palette-outline"
              size={20}
              color={colors.textSecondary}
            />
            <Text style={styles.rowLabel} numberOfLines={1}>
              {t("settings.theme_color")}
            </Text>
            <View style={styles.swatches}>
              {THEME_ACCENTS.map((option) => {
                const active = option.id === accent;
                // A theme already in use is never taken away.
                const locked = option.premium && !isPremium && !active;
                return (
                  <Pressable
                    key={option.id}
                    onPress={() => {
                      if (active) return;
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      if (locked) {
                        presentPaywall();
                        return;
                      }
                      setAccent(option.id);
                    }}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={option.id}
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.swatchRing,
                      active && { borderColor: option.swatch },
                    ]}
                  >
                    <View
                      style={[
                        styles.swatch,
                        { backgroundColor: option.swatch },
                      ]}
                    >
                      {locked && (
                        <Ionicons name="lock-closed" size={10} color="#ffffff" />
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
          {/* Glass goes with any colour. Part of Premium; switching it off
              is always allowed. */}
          {glassAvailable &&
            switchRow("layers-outline", t("settings.theme_glass"), glass, () => {
              if (!glass && !isPremium) {
                presentPaywall();
                return;
              }
              setGlass(!glass);
            })}
          {switchRow(
            "arrow-redo-outline",
            t("settings.carry_over_title"),
            carryOver,
            toggleCarryOver
          )}
          {linkRow(
            "language-outline",
            t("settings.language"),
            () => setShowLanguageSelector(true),
            { value: languageName }
          )}
          {linkRow(
            "cash-outline",
            t("settings.currency"),
            () => setShowCurrencySelector(true),
            { value: selectedCurrency, last: true }
          )}
        </Card>

        <Card style={styles.group}>
          {linkRow("people-outline", t("share.title"), () =>
            navigation?.navigate("ShareBudget")
          )}
          {linkRow("notifications-outline", t("settings.notifications"), () =>
            navigation?.navigate("NotificationSettings")
          )}
          {linkRow("lock-closed-outline", t("settings.privacy"), () =>
            navigation?.navigate("PrivacySecurity")
          )}
          {linkRow("download-outline", t("export.row"), exportNow)}
          {linkRow("help-circle-outline", t("settings.help"), () =>
            navigation?.navigate("HelpSupport")
          )}
          {linkRow(
            "information-circle-outline",
            t("settings.about"),
            () => navigation?.navigate("About"),
            { last: true }
          )}
        </Card>

        {/* Logging out, erasing data and deleting the account are one tap
            further away, on their own screen. */}
        <Card style={styles.group}>
          {linkRow(
            "person-circle-outline",
            t("settings.manage_account"),
            () => navigation?.navigate("ManageAccount"),
            { last: true }
          )}
        </Card>
      </ScrollView>

      <LanguageSelector
        visible={showLanguageSelector}
        onClose={() => setShowLanguageSelector(false)}
      />
      <CurrencySelector
        visible={showCurrencySelector}
        onClose={() => setShowCurrencySelector(false)}
      />
      <ExportYearSelector
        years={exportYears}
        onPick={pickYear}
        onClose={closeYears}
      />
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 16, paddingBottom: 48 },
    profile: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 16,
      marginBottom: 16,
    },
    avatar: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 14,
      overflow: "hidden",
    },
    avatarImage: { width: 56, height: 56 },
    avatarInitial: { fontSize: 22, fontWeight: "700", color: colors.buttonText },
    name: { fontSize: 17, fontWeight: "700", color: colors.text },
    email: { fontSize: 15, color: colors.textSecondary, marginTop: 2 },
    verify: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: colors.warningLight,
      borderRadius: 16,
      paddingVertical: 12,
      paddingHorizontal: 16,
      marginBottom: 16,
    },
    verifyText: { fontSize: 15, fontWeight: "600", color: colors.text },
    plan: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 18,
      marginBottom: 16,
    },
    planHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
    planTitle: { fontSize: 17, fontWeight: "700", color: colors.text },
    planText: {
      fontSize: 15,
      lineHeight: 20,
      color: colors.textSecondary,
      marginTop: 6,
    },
    planMeta: { fontSize: 13, color: colors.textTertiary, marginTop: 8 },
    planButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      marginTop: 14,
      backgroundColor: colors.primary,
      borderRadius: 16,
      paddingVertical: 14,
    },
    planButtonText: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.buttonText,
    },
    restore: { alignSelf: "center", marginTop: 12, paddingVertical: 4 },
    restoreText: { fontSize: 15, fontWeight: "600", color: colors.primary },
    group: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingHorizontal: 16,
      marginBottom: 16,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 54,
      paddingVertical: 8,
    },
    switchBox: { alignSelf: "center", justifyContent: "center" },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rowLabel: { flex: 1, fontSize: 16, color: colors.text },
    themeChoice: {
      flexDirection: "row",
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 10,
      padding: 3,
      alignSelf: "center",
      alignItems: "center",
    },
    themeOption: {
      minHeight: 30,
      paddingHorizontal: 10,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    themeOptionText: {
      textAlign: "center",
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    swatches: { flexDirection: "row", alignItems: "center", gap: 4 },
    swatchRing: {
      width: 30,
      height: 30,
      borderRadius: 15,
      borderWidth: 2,
      borderColor: "transparent",
      alignItems: "center",
      justifyContent: "center",
    },
    swatch: {
      width: 20,
      height: 20,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    rowValue: { fontSize: 15, color: colors.textSecondary, maxWidth: 140 },
    logout: { alignItems: "center", padding: 14, marginTop: 4 },
    logoutText: { fontSize: 16, fontWeight: "600", color: colors.error },
  });
