import React, { useState, useEffect, useCallback } from "react";
import {
  ScrollView,
  View,
  TouchableOpacity,
  Switch,
  Alert,
  StyleSheet,
  Platform,
  Linking,
} from "react-native";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import {
  DEFAULT_CHECK_IN_TIME,
  applyCheckIns,
  checkInSettingsChanged,
  readCheckInSettings,
  saveCheckInTime,
} from "../services/checkInSchedule";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text, TextInput } from "../components/ui/Text";
import { Ionicons } from "@expo/vector-icons";
import { notificationService } from "../services/notifications";
import { billReminderService } from "../services/billReminders";
import { budgetReminderService } from "../services/budgetReminders";
import { useAuth } from "../hooks/useAuth";
import { useFocusEffect } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTheme } from "../contexts/ThemeContext";
import { useTranslation } from "react-i18next";
import { StandardHeader } from "../components/StandardHeader";

interface NotificationSettingsScreenProps {
  navigation: any;
}

interface NotificationSetting {
  id: string;
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  enabled: boolean;
  type: string;
}

export const NotificationSettingsScreen: React.FC<
  NotificationSettingsScreenProps
> = ({ navigation }) => {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [settings, setSettings] = useState<NotificationSetting[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [permissionGranted, setPermissionGranted] = useState(false);
  // When the morning notification arrives, on the phone's own clock.
  const [checkInTime, setCheckInTime] = useState(DEFAULT_CHECK_IN_TIME);
  useEffect(() => {
    readCheckInSettings()
      .then(({ hour, minute }) => setCheckInTime({ hour, minute }))
      .catch(() => {});
  }, []);
  const checkInDate = new Date();
  checkInDate.setHours(checkInTime.hour, checkInTime.minute, 0, 0);
  const pickCheckInTime = (date?: Date) => {
    if (!date) return;
    const next = { hour: date.getHours(), minute: date.getMinutes() };
    setCheckInTime(next);
    saveCheckInTime(next.hour, next.minute).catch(() => {});
  };
  useEffect(() => {
    checkPermissions();
    loadSavedSettings();
  }, []);

  // Re-check permissions when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      checkPermissions();
    }, [])
  );

  const loadSavedSettings = async () => {
    try {
      // Loading saved settings

      // First, check badge indicator preference and update notification handler
      const badgeEnabled = await AsyncStorage.getItem(
        "notification_badge-indicators"
      );
      if (badgeEnabled === "true") {
        await updateNotificationHandler(true);
        // Initialize badge count when badge indicators are enabled
        try {
          const { notificationService } = await import(
            "../services/notifications"
          );
          await notificationService.getBadgeCount();
          // Badge count initialized
        } catch (error) {
          console.error("Error initializing badge count:", error);
        }
      }

      const defaultSettings: NotificationSetting[] = [
        {
          id: "notifications_enabled",
          title: t("notification_settings.notifications_enabled"),
          description: t(
            "notification_settings.notifications_enabled_description"
          ),
          icon: "notifications",
          enabled: true,
          type: "global",
        },
        // (No badge switch: no notification sets a badge number, so it
        // would do nothing.)
        {
          id: "budget-reminders",
          title: t("notification_settings.budget_reminders"),
          description: t("notification_settings.budget_reminders_description"),
          icon: "wallet",
          enabled: false,
          type: "budget",
        },
        {
          id: "bill-reminders",
          title: t("notification_settings.bill_due_reminders"),
          description: t(
            "notification_settings.bill_due_reminders_description"
          ),
          icon: "calendar",
          enabled: false,
          type: "bills",
        },
        {
          id: "daily-checkin",
          title: t("notification_settings.daily_checkin"),
          description: t("notification_settings.daily_checkin_description"),
          icon: "sunny",
          enabled: false,
          type: "checkin",
        },
        {
          id: "payday",
          title: t("notification_settings.payday"),
          description: t("notification_settings.payday_description"),
          icon: "cash",
          enabled: false,
          type: "checkin",
        },
        {
          id: "hide-amounts",
          title: t("notification_settings.hide_amounts"),
          description: t("notification_settings.hide_amounts_description"),
          icon: "eye-off",
          enabled: false,
          type: "privacy",
        },
      ];

      const savedSettings = await Promise.all(
        defaultSettings.map(async (setting) => {
          const savedValue = await AsyncStorage.getItem(
            `notification_${setting.id}`
          );
          // The switch for all notifications is on unless switched off
          // (as the app reads it when scheduling); every other kind is off
          // until switched on.
          const isEnabled =
            setting.id === "notifications_enabled"
              ? savedValue !== "false"
              : savedValue === "true";
          // Loaded from AsyncStorage
          return {
            ...setting,
            enabled: isEnabled,
          };
        })
      );
      // Final saved settings loaded
      setSettings(savedSettings);

      // Then check actual notification status
      await checkBillReminderStatus();
      setIsLoading(false);
    } catch (error) {
      console.error("Error loading saved settings:", error);
      checkBillReminderStatus();
      setIsLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadSavedSettings();
    }, [])
  );

  const checkBillReminderStatus = async () => {
    try {
      const scheduledNotifications =
        await notificationService.getScheduledNotifications();
      const hasBillReminders = scheduledNotifications.some(
        (notification) =>
          notification.content.data?.type === "bill-reminder" ||
          notification.content.data?.type === "bill-due-today"
      );

      const hasBudgetReminders = scheduledNotifications.some(
        (notification) => notification.content.data?.type === "budget-reminder"
      );

      // Found scheduled notifications

      // Check saved state and update if needed for bill reminders
      const savedBillValue = await AsyncStorage.getItem(
        `notification_bill-reminders`
      );
      const savedBillEnabled = savedBillValue === "true";

      // Bill reminder status check

      // Only update if there are actual notifications and they don't match saved state
      // If saved is true but no notifications exist, keep the saved state (user wants them enabled)
      if (savedBillEnabled && !hasBillReminders) {
        // Saved state is true but no notifications found - keeping saved state
        // Don't update - keep the saved state
      } else if (savedBillEnabled !== hasBillReminders) {
        // Updating bill reminder state
        await AsyncStorage.setItem(
          `notification_bill-reminders`,
          hasBillReminders ? "true" : "false"
        );
        setSettings((prev) =>
          prev.map((setting) =>
            setting.id === "bill-reminders"
              ? { ...setting, enabled: hasBillReminders }
              : setting
          )
        );
      } else {
        // Bill reminder state matches, no update needed
      }

      // Check saved state and update if needed for budget reminders
      const savedBudgetValue = await AsyncStorage.getItem(
        `notification_budget-reminders`
      );
      const savedBudgetEnabled = savedBudgetValue === "true";

      // Budget reminder status check

      if (savedBudgetEnabled && !hasBudgetReminders) {
        // Saved budget state is true but no notifications found - keeping saved state
        // Don't update - keep the saved state
      } else if (savedBudgetEnabled !== hasBudgetReminders) {
        // Updating budget reminder state
        await AsyncStorage.setItem(
          `notification_budget-reminders`,
          hasBudgetReminders ? "true" : "false"
        );
        setSettings((prev) =>
          prev.map((setting) =>
            setting.id === "budget-reminders"
              ? { ...setting, enabled: hasBudgetReminders }
              : setting
          )
        );
      } else {
        // Budget reminder state matches, no update needed
      }
    } catch (error) {
      console.error("Error checking reminder status:", error);
    }
  };

  const checkPermissions = async () => {
    const hasPermission = await notificationService.checkPermissions();
    setPermissionGranted(hasPermission);
  };

  const toggleSetting = async (settingId: string) => {
    // Toggling setting

    const updatedSettings = settings.map((setting) =>
      setting.id === settingId
        ? { ...setting, enabled: !setting.enabled }
        : setting
    );
    setSettings(updatedSettings);

    const setting = updatedSettings.find((s) => s.id === settingId);
    // New setting state

    // Save the setting state to AsyncStorage
    const storageKey = `notification_${settingId}`;
    const storageValue = setting?.enabled ? "true" : "false";
    await AsyncStorage.setItem(storageKey, storageValue);
    // Saved to AsyncStorage

    // The morning notifications are written by the app itself whenever a
    // setting or the budget changes (see useCheckInSchedule).
    if (setting?.type === "checkin" || settingId === "notifications_enabled") {
      // Switched off: taken off the phone now, not at the next refresh.
      // Whatever is still switched on is written again right after.
      if (!setting?.enabled) await applyCheckIns([]);
      checkInSettingsChanged();
      if (setting?.type === "checkin") return;
    }

    // Amounts shown or hidden: every reminder already on the phone is
    // written again in the new wording.
    if (settingId === "hide-amounts") {
      checkInSettingsChanged();
      if (user) {
        const [bills, budget] = await Promise.all([
          AsyncStorage.getItem("notification_bill-reminders"),
          AsyncStorage.getItem("notification_budget-reminders"),
        ]);
        if (bills === "true") {
          billReminderService.scheduleAllBillReminders(user.uid).catch(() => {});
        }
        if (budget === "true") {
          budgetReminderService
            .scheduleAllBudgetReminders(user.uid)
            .catch(() => {});
        }
      }
      return;
    }

    // Special handling for global notifications toggle
    if (settingId === "notifications_enabled") {
      if (!setting?.enabled) {
        // If global notifications are disabled, cancel all notifications
        const { notificationService } = await import(
          "../services/notifications"
        );
        await notificationService.cancelAllNotifications();
        console.log(
          "All notifications cancelled due to global toggle being disabled"
        );
      } else if (user) {
        // Back on: every kind still switched on is written again now (the
        // mornings were, just above), not at the next refresh.
        const [bills, budget] = await Promise.all([
          AsyncStorage.getItem("notification_bill-reminders"),
          AsyncStorage.getItem("notification_budget-reminders"),
        ]);
        if (bills === "true") {
          billReminderService.scheduleAllBillReminders(user.uid).catch(() => {});
        }
        if (budget === "true") {
          budgetReminderService.scheduleAllBudgetReminders(user.uid).catch(() => {});
        }
      }
      return; // Don't schedule/cancel individual notifications for global toggle
    }

    if (setting?.enabled) {
      await scheduleNotification(setting);
    } else {
      await cancelNotification(settingId);
    }

    // Special handling for badge indicators
    if (settingId === "badge-indicators") {
      await updateNotificationHandler(setting?.enabled || false);
    }
  };

  const updateNotificationHandler = async (badgeEnabled: boolean) => {
    try {
      const { notificationService } = await import("../services/notifications");
      await notificationService.updateNotificationHandler(badgeEnabled);
      // Updated notification handler
    } catch (error) {
      console.error("Error updating notification handler:", error);
    }
  };

  const scheduleNotification = async (setting: NotificationSetting) => {
    try {
      switch (setting.type) {
        case "badge":
          // Update notification handler for badge setting
          await updateNotificationHandler(setting.enabled);
          break;
        case "budget":
          if (user) {
            await budgetReminderService.scheduleAllBudgetReminders(user.uid);
          }
          break;
        case "bills":
          if (user) {
            await billReminderService.scheduleAllBillReminders(user.uid);
          }
          break;
      }
    } catch (error) {
      console.error("Error scheduling notification:", error);
      Alert.alert(
        t("common.error"),
        t("notification_settings.failed_to_schedule_notification")
      );
    }
  };

  const cancelNotification = async (settingId: string) => {
    try {
      if (settingId === "bill-reminders") {
        // Cancel all bill reminders specifically
        await billReminderService.cancelAllBillReminders();
      } else if (settingId === "budget-reminders") {
        // Cancel all budget reminders specifically
        await budgetReminderService.cancelAllBudgetReminders();
      } else {
        // Cancel all notifications for this setting type
        const scheduledNotifications =
          await notificationService.getScheduledNotifications();
        for (const notification of scheduledNotifications) {
          if (notification.content.data?.type === settingId) {
            await notificationService.cancelNotification(
              notification.identifier
            );
          }
        }
      }
    } catch (error) {
      console.error("Error canceling notification:", error);
    }
  };

  const requestPermissions = async () => {
    const granted = await notificationService.requestPermissions();
    setPermissionGranted(granted);

    if (!granted) {
      // The phone asks only once: after "Don't Allow", notifications can
      // only be turned on in its Settings, so that is where this goes.
      Alert.alert(
        t("notification_settings.permissions_required"),
        t("notification_settings.permissions_required_message"),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("notification_settings.open_settings"),
            onPress: () => Linking.openSettings().catch(() => {}),
          },
        ]
      );
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <StandardHeader
            title={t("notification_settings.title")}
            subtitle={t("common.loading")}
            onBack={() => navigation.goBack()}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Header */}
        <StandardHeader
          title={t("notification_settings.title")}
          subtitle={t("notification_settings.subtitle")}
          onBack={() => navigation.goBack()}
        />

        {/* Permission Status */}
        <View
          style={[
            styles.permissionCard,
            { backgroundColor: colors.surface, shadowColor: colors.shadow },
          ]}
        >
          <View style={styles.permissionHeader}>
            <Ionicons
              name={permissionGranted ? "checkmark-circle" : "alert-circle"}
              size={24}
              color={permissionGranted ? "#16a34a" : "#f59e0b"}
            />
            <Text style={[styles.permissionTitle, { color: colors.text }]}>
              {permissionGranted
                ? t("notification_settings.notifications_enabled")
                : t("notification_settings.permissions_required")}
            </Text>
          </View>
          <Text
            style={[
              styles.permissionDescription,
              { color: colors.textSecondary },
            ]}
          >
            {permissionGranted
              ? t("notification_settings.notifications_enabled_description")
              : t("notification_settings.permissions_required_description")}
          </Text>
          {!permissionGranted && (
            <TouchableOpacity
              style={[
                styles.permissionButton,
                { backgroundColor: colors.primary },
              ]}
              onPress={requestPermissions}
            >
              <Text
                style={[
                  styles.permissionButtonText,
                  { color: colors.buttonText },
                ]}
              >
                {t("notification_settings.enable_notifications")}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Notification Settings */}
        <View style={styles.settingsContainer}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t("notification_settings.notification_types")}
          </Text>

          {settings.map((setting) => (
            <View
              key={setting.id}
              style={[
                styles.settingItem,
                { backgroundColor: colors.surface, shadowColor: colors.shadow },
              ]}
            >
              <View style={styles.settingInfo}>
                <View
                  style={[
                    styles.settingIcon,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Ionicons
                    name={setting.icon}
                    size={20}
                    color={colors.primary}
                  />
                </View>
                <View style={styles.settingText}>
                  <Text style={[styles.settingTitle, { color: colors.text }]}>
                    {setting.title}
                  </Text>
                  <Text
                    style={[
                      styles.settingDescription,
                      { color: colors.textSecondary },
                    ]}
                    numberOfLines={0}
                  >
                    {setting.description}
                  </Text>
                </View>
                <Switch
                  value={setting.enabled}
                  onValueChange={() => toggleSetting(setting.id)}
                  disabled={!permissionGranted}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={
                    setting.enabled
                      ? colors.buttonText
                      : colors.surfaceSecondary
                  }
                />
              </View>
            </View>
          ))}

          {settings.some(
            (setting) => setting.type === "checkin" && setting.enabled
          ) && (
            <View
              style={[
                styles.settingItem,
                { backgroundColor: colors.surface, shadowColor: colors.shadow },
              ]}
            >
              <View style={styles.settingInfo}>
                <View
                  style={[
                    styles.settingIcon,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Ionicons name="time" size={20} color={colors.primary} />
                </View>
                <View style={styles.settingText}>
                  <Text style={[styles.settingTitle, { color: colors.text }]}>
                    {t("notification_settings.checkin_time")}
                  </Text>
                  <Text
                    style={[
                      styles.settingDescription,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {t("notification_settings.checkin_time_description")}
                  </Text>
                </View>
                {Platform.OS === "ios" ? (
                  <DateTimePicker
                    value={checkInDate}
                    mode="time"
                    display="compact"
                    minuteInterval={5}
                    accentColor={colors.primary}
                    onChange={(_, date) => pickCheckInTime(date)}
                  />
                ) : (
                  <TouchableOpacity
                    hitSlop={8}
                    onPress={() =>
                      DateTimePickerAndroid.open({
                        value: checkInDate,
                        mode: "time",
                        onChange: (event, date) => {
                          if (event.type === "set") pickCheckInTime(date);
                        },
                      })
                    }
                  >
                    <Text
                      style={[styles.settingTitle, { color: colors.primary }]}
                    >
                      {checkInDate.toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}
        </View>

      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  permissionCard: {
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  permissionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  permissionTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginLeft: 8,
  },
  permissionDescription: {
    fontSize: 15,
    marginBottom: 16,
  },
  permissionButton: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 16,
    alignSelf: "flex-start",
  },
  permissionButtonText: {
    fontSize: 15,
    fontWeight: "600",
  },

  settingsContainer: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "600",
    marginBottom: 16,
  },
  settingItem: {
    borderRadius: 16,
    padding: 20,
    marginBottom: 12,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  settingInfo: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  settingIcon: {
    padding: 8,
    borderRadius: 10,
    marginRight: 12,
  },
  settingText: {
    flex: 1,
    marginRight: 16,
  },
  settingTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 4,
  },
  settingDescription: {
    fontSize: 15,
  },
  quickActions: {
    marginBottom: 24,
  },
  actionButton: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  actionButtonText: {
    fontSize: 16,
    fontWeight: "600",
    marginLeft: 12,
  },
  thresholdCard: {
    borderRadius: 16,
    padding: 20,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  thresholdDescription: {
    fontSize: 15,
    marginBottom: 16,
    lineHeight: 20,
  },
  thresholdItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f3f4f6",
  },
  accountName: {
    fontSize: 16,
    fontWeight: "500",
    flex: 1,
  },
  thresholdInput: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: 120,
  },
  currencySymbol: {
    fontSize: 16,
    fontWeight: "600",
    marginRight: 8,
  },
  input: {
    fontSize: 16,
    fontWeight: "600",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 80,
    textAlign: "center",
  },
  thresholdHintContainer: {
    marginTop: 8,
    paddingHorizontal: 4,
  },
  thresholdHint: {
    fontSize: 12,
    fontStyle: "italic",
    lineHeight: 16,
  },
});
