import React, { useLayoutEffect, useMemo } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { showToast } from "../components/Toast";
import { useAuth } from "../hooks/useAuth";
import { useCarryOverSetting } from "../hooks/useCarryOver";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useData } from "../contexts/DataContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";

interface ManageAccountScreenProps {
  navigation: any;
  onLogout?: () => void;
}

/**
 * The three things that end or wipe something, kept off the main Settings
 * list and ordered mildest first: log out, erase all data, delete the
 * account. Each explains itself and asks before doing anything.
 */
export const ManageAccountScreen: React.FC<ManageAccountScreenProps> = ({
  navigation,
  onLogout,
}) => {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { carryOver, toggleCarryOver } = useCarryOverSetting();
  const { setGoal } = useSavingsGoal();
  const {
    updateTransactionsOptimistically,
    updateRecurringTransactionsOptimistically,
    refreshData,
  } = useData();

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("settings.manage_account") });
  }, [navigation, t]);

  const logout = () =>
    Alert.alert(t("settings.logout"), undefined, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("settings.logout"),
        style: "destructive",
        onPress: async () => {
          try {
            const { signOutUser } = await import("../services/auth");
            await signOutUser();
            onLogout?.();
          } catch (error) {
            console.error("Logout error:", error);
            Alert.alert(t("common.error"), t("errors.server_error"));
          }
        },
      },
    ]);

  const eraseEverything = async () => {
    if (!user?.uid) return;
    try {
      const { resetUserData } = await import("../services/userData");
      await resetUserData(user.uid);
      updateTransactionsOptimistically([]);
      updateRecurringTransactionsOptimistically([]);
      setGoal(0);
      if (carryOver) toggleCarryOver();
      // Reminders were scheduled from the data that is now gone.
      const Notifications = await import("expo-notifications");
      await Notifications.cancelAllScheduledNotificationsAsync().catch(
        () => {}
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast({ message: t("settings.reset_all_done") });
    } catch (error) {
      console.error("Error resetting data:", error);
      // Show what is really still there.
      refreshData().catch(() => {});
      Alert.alert(t("common.error"), t("errors.server_error"));
    }
  };

  // Erasing cannot be undone, so it takes two deliberate confirmations.
  const resetAll = () =>
    Alert.alert(t("settings.reset_all"), t("settings.reset_all_message"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("settings.reset_all_confirm"),
        style: "destructive",
        onPress: () =>
          Alert.alert(
            t("settings.reset_all_final"),
            t("settings.reset_all_final_message"),
            [
              { text: t("common.cancel"), style: "cancel" },
              {
                text: t("settings.reset_all_confirm"),
                style: "destructive",
                onPress: eraseEverything,
              },
            ]
          ),
      },
    ]);

  // The delete flow (its warnings, then confirming it is really you) lives
  // on the Privacy screen; this opens it straight away.
  const deleteAccount = () =>
    navigation.navigate("PrivacySecurity", { startDelete: true });

  const action = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    note: string,
    onPress: () => void,
    danger = false
  ) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.6 }]}
    >
      <View
        style={[
          styles.icon,
          { backgroundColor: danger ? `${colors.error}1f` : colors.surfaceSecondary },
        ]}
      >
        <Ionicons
          name={icon}
          size={20}
          color={danger ? colors.error : colors.text}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.label, danger && { color: colors.error }]}>
          {label}
        </Text>
        <Text style={styles.note}>{note}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </Pressable>
  );

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    >
      {action(
        "log-out-outline",
        t("settings.logout"),
        t("settings.logout_note"),
        logout
      )}
      {action(
        "refresh-outline",
        t("settings.reset_all"),
        t("settings.reset_all_note"),
        resetAll,
        true
      )}
      {action(
        "trash-outline",
        t("privacy_security.delete_account"),
        t("privacy_security.delete_account_description"),
        deleteAccount,
        true
      )}
    </ScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 16, paddingBottom: 48, gap: 12 },
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 16,
    },
    icon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    label: { fontSize: 17, fontWeight: "600", color: colors.text },
    note: {
      fontSize: 14,
      lineHeight: 19,
      color: colors.textSecondary,
      marginTop: 2,
    },
  });
