import React, { useLayoutEffect, useMemo } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { showToast } from "../components/Toast";
import { useAuth } from "../hooks/useAuth";
import { useIsGuest } from "../hooks/useIsGuest";
import { useData } from "../contexts/DataContext";
import { EMPTY_PLAN } from "../services/savingsPlan";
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
  const isGuest = useIsGuest();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const {
    updateBudgetPlan,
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
    // On a partner's shared budget there is nothing of one's own on screen
    // to erase, and the partner's is not this person's to wipe.
    const { joinedBudget } = await import("../services/sharedBudget");
    if (joinedBudget()) {
      Alert.alert(t("share.title"), t("share.reset_blocked"));
      return;
    }
    try {
      const { resetUserData } = await import("../services/userData");
      await resetUserData(user.uid);
      // The monthly saving is part of what is erased ("your savings
      // settings"), in the budget and on this phone.
      const { clearBudgetPlan } = await import("../services/savingsPlanSync");
      await clearBudgetPlan(user.uid);
      updateTransactionsOptimistically([]);
      updateRecurringTransactionsOptimistically([]);
      updateBudgetPlan(() => EMPTY_PLAN);
      // Entries still waiting to be sent would come back after the reset,
      // and reminders were scheduled from the data that is now gone.
      const { clearAfterReset } = await import("../services/localData");
      await clearAfterReset(user.uid);
      // The budget is empty again: setup opens again on Today.
      const { forgetSetup } = await import("../components/SetupChecklist");
      forgetSetup(user.uid);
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

  // A guest has no account to confirm: their data and the silent guest
  // user are simply removed, and the app goes back to its first screen.
  const deleteGuestData = () =>
    Alert.alert(t("guest.delete_data"), t("guest.delete_data_message"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          if (!user?.uid) return;
          try {
            const { deleteUserAccount } = await import("../services/userData");
            const { deleteUser } = await import("firebase/auth");
            const { signOutUser } = await import("../services/auth");
            await deleteUserAccount(user.uid);
            const Notifications = await import("expo-notifications");
            await Notifications.cancelAllScheduledNotificationsAsync().catch(
              () => {}
            );
            const { clearTodayWidget } = await import("../hooks/useTodayWidget");
            clearTodayWidget();
            // Removing the guest user signs out; if it cannot be removed,
            // sign out anyway (its data is already gone).
            await deleteUser(user).catch(() => signOutUser());
            onLogout?.();
          } catch (error) {
            console.error("Error deleting guest data:", error);
            Alert.alert(t("common.error"), t("errors.server_error"));
          }
        },
      },
    ]);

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
      {isGuest ? (
        <>
          {action(
            "person-add-outline",
            t("guest.create_account"),
            t("guest.create_account_note"),
            () => navigation.navigate("CreateAccount")
          )}
          {action(
            "log-in-outline",
            t("guest.have_account"),
            t("guest.sign_in_note"),
            () => navigation.navigate("SignIn")
          )}
        </>
      ) : (
        // Logging out would lose a guest's budget, so only an account has it.
        action(
          "log-out-outline",
          t("settings.logout"),
          t("settings.logout_note"),
          logout
        )
      )}
      {action(
        "refresh-outline",
        t("settings.reset_all"),
        t("settings.reset_all_note"),
        resetAll,
        true
      )}
      {isGuest
        ? action(
            "trash-outline",
            t("guest.delete_data"),
            t("guest.delete_data_note"),
            deleteGuestData,
            true
          )
        : action(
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
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
    },
    label: { fontSize: 17, fontWeight: "600", color: colors.text },
    note: {
      fontSize: 15,
      lineHeight: 19,
      color: colors.textSecondary,
      marginTop: 2,
    },
  });
