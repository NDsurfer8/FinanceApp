import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { Platform, AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

// Configure notification behavior
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export interface NotificationData {
  id: string;
  title: string;
  body: string;
  data?: any;
  trigger?: Notifications.NotificationTriggerInput;
}

export class NotificationService {
  private static instance: NotificationService;
  private expoPushToken: string | null = null;
  private badgeCount: number = 0;
  private sentNotifications: Set<string> = new Set(); // Track sent notifications to prevent duplicates

  private constructor() {}

  static getInstance(): NotificationService {
    if (!NotificationService.instance) {
      NotificationService.instance = new NotificationService();
    }
    return NotificationService.instance;
  }

  // Check if a specific notification type is enabled
  private async isNotificationTypeEnabled(
    notificationType: string
  ): Promise<boolean> {
    try {
      const enabled = await AsyncStorage.getItem(
        `notification_${notificationType}`
      );
      return enabled === "true";
    } catch (error) {
      console.error(`Error checking ${notificationType} permission:`, error);
      return false;
    }
  }

  // Check if notifications are enabled globally
  private async areNotificationsEnabled(): Promise<boolean> {
    try {
      // The Settings switch is saved as "notification_notifications_enabled";
      // "notifications_enabled" is an older name. Off in either is off (as
      // check-ins read it too); not set means on.
      const [current, older] = await Promise.all([
        AsyncStorage.getItem("notification_notifications_enabled"),
        AsyncStorage.getItem("notifications_enabled"),
      ]);
      return current !== "false" && older !== "false";
    } catch (error) {
      console.error("Error checking global notification permission:", error);
      return true; // Default to true on error
    }
  }

  // Check if notification was already sent to prevent duplicates
  private isDuplicateNotification(notificationId: string): boolean {
    return this.sentNotifications.has(notificationId);
  }

  // Mark notification as sent
  private markNotificationSent(notificationId: string): void {
    this.sentNotifications.add(notificationId);
    // Clean up old notifications after 24 hours to prevent memory leaks
    setTimeout(() => {
      this.sentNotifications.delete(notificationId);
    }, 24 * 60 * 60 * 1000);
  }

  // Check if app is currently active/foreground
  private isAppActive(): boolean {
    return AppState.currentState === "active";
  }

  // Update notification handler based on user preferences
  async updateNotificationHandler(badgeEnabled: boolean): Promise<void> {
    try {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: badgeEnabled,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });
    } catch (error) {
      console.error("Error updating notification handler:", error);
    }
  }

  // Badge count management
  async setBadgeCount(count: number): Promise<void> {
    try {
      this.badgeCount = Math.max(0, count);
      await Notifications.setBadgeCountAsync(this.badgeCount);

      // Persist badge count to AsyncStorage
      await AsyncStorage.setItem("app_badge_count", this.badgeCount.toString());
    } catch (error) {
      console.error("Error setting badge count:", error);
    }
  }

  async getBadgeCount(): Promise<number> {
    try {
      this.badgeCount = await Notifications.getBadgeCountAsync();
      return this.badgeCount;
    } catch (error) {
      console.error("Error getting badge count:", error);
      return this.badgeCount;
    }
  }

  async incrementBadge(): Promise<void> {
    this.badgeCount++;
    await this.setBadgeCount(this.badgeCount);
  }

  async decrementBadge(): Promise<void> {
    this.badgeCount = Math.max(0, this.badgeCount - 1);
    await this.setBadgeCount(this.badgeCount);
  }

  async clearBadge(): Promise<void> {
    this.badgeCount = 0;
    await this.setBadgeCount(0);
  }

  // Load persisted badge count
  async loadPersistedBadgeCount(): Promise<void> {
    try {
      const persistedCount = await AsyncStorage.getItem("app_badge_count");
      if (persistedCount) {
        this.badgeCount = parseInt(persistedCount, 10) || 0;
        await Notifications.setBadgeCountAsync(this.badgeCount);
      }
    } catch (error) {
      console.error("Error loading persisted badge count:", error);
    }
  }

  // Check permissions without requesting them
  async checkPermissions(): Promise<boolean> {
    if (Device.isDevice) {
      const { status } = await Notifications.getPermissionsAsync();
      return status === "granted";
    } else {
      return false;
    }
  }

  // Request permissions
  async requestPermissions(): Promise<boolean> {
    if (Device.isDevice) {
      // Set up Android notification channel first (required for permissions)
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("default", {
          name: "Default",
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: "#FF231F7C",
        });
      }

      const { status: existingStatus } =
        await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;

      if (existingStatus !== "granted") {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== "granted") {
        return false;
      }

      return true;
    } else {
      return false;
    }
  }

  // Get push token for push notifications
  async getPushToken(): Promise<string | null> {
    if (!this.expoPushToken) {
      const hasPermission = await this.requestPermissions();
      if (!hasPermission) return null;

      try {
        // Get the Expo push token for this device
        // Use the correct project ID from Constants as per Expo docs
        const projectId =
          Constants?.expoConfig?.extra?.eas?.projectId ??
          Constants?.easConfig?.projectId;

        if (!projectId) {
          throw new Error("Project ID not found in app configuration");
        }

        const token = await Notifications.getExpoPushTokenAsync({
          projectId,
        });
        this.expoPushToken = token.data;

        // Store the token for future use
        await AsyncStorage.setItem("expo_push_token", token.data);

        // Expo push token obtained
        return token.data;
      } catch (error) {
        console.error("Error getting push token:", error);
        return null;
      }
    }
    return this.expoPushToken;
  }

  // Initialize push notifications
  async initializePushNotifications(): Promise<void> {
    try {
      // Set up notification handler for when app is in foreground
      // This should be set BEFORE requesting permissions
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });

      // Get push token (this will also set up permissions)
      await this.getPushToken();
    } catch (error) {
      console.error("Error initializing push notifications:", error);
    }
  }

  // Enhanced scheduleNotification that automatically handles push notifications
  // Expo automatically sends push notifications when app is closed
  async scheduleNotificationWithPush(
    notification: NotificationData
  ): Promise<string> {
    try {
      // Expo automatically handles both local and push notifications
      // No need for Firebase storage or backend processing
      return await this.scheduleNotification(notification);
    } catch (error) {
      console.error("Error scheduling notification:", error);
      throw error;
    }
  }

  // Schedule a local notification
  async scheduleNotification(
    notification: NotificationData,
    notificationType?: string
  ): Promise<string> {
    // Check if notifications are enabled globally
    const notificationsEnabled = await this.areNotificationsEnabled();
    if (!notificationsEnabled) {
      console.warn(
        "Notifications are disabled globally, skipping notification"
      );
      return "";
    }

    // Check if specific notification type is enabled (if provided)
    if (notificationType) {
      const typeEnabled = await this.isNotificationTypeEnabled(
        notificationType
      );
      if (!typeEnabled) {
        console.warn(
          `Notification type ${notificationType} is disabled, skipping notification`
        );
        return "";
      }
    }

    // Check for duplicate notifications
    if (this.isDuplicateNotification(notification.id)) {
      console.warn(
        `Duplicate notification detected: ${notification.id}, skipping`
      );
      return "";
    }

    const hasPermission = await this.requestPermissions();
    if (!hasPermission) {
      console.warn(
        "Notification permissions not granted, skipping notification"
      );
      return "";
    }

    // For immediate notifications (like webhooks), always send them
    // For scheduled notifications, only skip if it's an immediate trigger (seconds: 0)
    if (
      notification.trigger &&
      this.isAppActive() &&
      "type" in notification.trigger &&
      notification.trigger.type ===
        Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL &&
      "seconds" in notification.trigger &&
      notification.trigger.seconds === 0
    ) {
      return "";
    }

    const notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title: notification.title,
        body: notification.body,
        data: notification.data || {},
        sound: "default",
      },
      trigger: notification.trigger || null,
    });

    // Mark notification as sent to prevent duplicates
    this.markNotificationSent(notification.id);

    return notificationId;
  }

  // Cancel a specific notification
  async cancelNotification(notificationId: string): Promise<void> {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  }

  // Cancel all scheduled notifications
  async cancelAllNotifications(): Promise<void> {
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
      console.log("All scheduled notifications cancelled");
    } catch (error) {
      console.error("Error cancelling all notifications:", error);
    }
  }

  // Cancel notifications by type
  async cancelNotificationsByType(type: string): Promise<void> {
    try {
      // Get all scheduled notifications
      const scheduledNotifications =
        await Notifications.getAllScheduledNotificationsAsync();

      // Filter notifications by type and cancel them
      const notificationsToCancel = scheduledNotifications.filter(
        (notification) => notification.content.data?.type === type
      );

      for (const notification of notificationsToCancel) {
        await Notifications.cancelScheduledNotificationAsync(
          notification.identifier
        );
      }
    } catch (error) {
      console.error(`Error cancelling notifications of type ${type}:`, error);
    }
  }

  // Get all scheduled notifications
  async getScheduledNotifications(): Promise<
    Notifications.NotificationRequest[]
  > {
    return await Notifications.getAllScheduledNotificationsAsync();
  }

  // Calculate and send dynamic budget reminder with current values
  async calculateAndSendDynamicBudgetReminder(
    userId: string,
    reminderType: "urgent" | "weekly" | "monthly"
  ): Promise<void> {
    try {
      // Import budget reminder service to get current status
      const { budgetReminderService, createBudgetNotificationContent } =
        await import("./budgetReminders");

      // Get current budget status (this will have the latest data)
      const budgetStatus = await budgetReminderService.getCurrentBudgetStatus(
        userId
      );
      const { remainingBudget, daysLeft, totalIncome, totalExpenses } =
        budgetStatus;

      // Use shared utility to create notification content
      const { title, body } = createBudgetNotificationContent(
        reminderType,
        budgetStatus
      );

      // Send the actual notification with current values
      await this.scheduleNotification({
        id: `budget-reminder-${reminderType}-${userId}-${Date.now()}`,
        title,
        body,
        data: {
          type: "budget-reminder",
          reminderType,
          remainingBudget,
          daysLeft,
          totalIncome,
          totalExpenses,
          calculatedAt: Date.now(),
        },
        trigger: null, // Send immediately
      });

    } catch (error) {
      console.error("Error calculating dynamic budget reminder:", error);
    }
  }

  // Cancel all weekly budget check notifications
  async cancelWeeklyBudgetCheck(): Promise<void> {
    const existingNotifications = await this.getScheduledNotifications();
    const weeklyBudgetChecks = existingNotifications.filter(
      (notification) =>
        notification.content.data?.type === "weekly-budget-check"
    );

    for (const notification of weeklyBudgetChecks) {
      await this.cancelNotification(notification.identifier);
    }
  }

  async scheduleBillReminder(
    billName: string,
    dueDate: Date,
    amount: number,
    reminderDays: number = 3
  ): Promise<string> {
    const reminderDate = new Date(dueDate);
    reminderDate.setDate(reminderDate.getDate() - reminderDays);

    // Don't schedule if the reminder date is in the past
    if (reminderDate <= new Date()) {
      return "";
    }

    return this.scheduleNotification({
      id: `bill-reminder-${billName}-${dueDate.getTime()}`,
      title: "📅 Bill Due Soon",
      body: `${billName} is due in ${reminderDays} day${
        reminderDays > 1 ? "s" : ""
      }. Amount: $${amount.toFixed(2)}`,
      data: {
        type: "bill-reminder",
        billName,
        amount,
        dueDate: dueDate.toISOString(),
        reminderDays,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(
          300, // Minimum 5 minute delay
          Math.floor((reminderDate.getTime() - Date.now()) / 1000)
        ),
      },
    });
  }



  // Setup notification listeners
  setupNotificationListeners(
    onNotificationReceived?: (notification: Notifications.Notification) => void,
    onNotificationResponse?: (
      response: Notifications.NotificationResponse
    ) => void
  ) {
    const notificationListener = Notifications.addNotificationReceivedListener(
      onNotificationReceived || this.handleNotificationReceived
    );

    const responseListener =
      Notifications.addNotificationResponseReceivedListener(
        onNotificationResponse || this.handleNotificationResponse
      );

    return () => {
      notificationListener.remove();
      responseListener.remove();
    };
  }

  private handleNotificationReceived = async (
    notification: Notifications.Notification
  ) => {
    // Increment badge count when notification is received
    try {
      await this.incrementBadge();
    } catch (error) {
      console.error("Error incrementing badge:", error);
    }

    // Handle dynamic budget reminder calculations
    const data = notification.request.content.data;
    if (data?.type === "dynamic-budget-reminder" && data?.needsCalculation) {
      try {
        const userId = data.userId as string;
        const reminderType = data.reminderType as
          | "urgent"
          | "weekly"
          | "monthly";
        await this.calculateAndSendDynamicBudgetReminder(userId, reminderType);
      } catch (error) {
        console.error("Error calculating dynamic budget reminder:", error);
      }
    }
  };

  private handleNotificationResponse = async (
    response: Notifications.NotificationResponse
  ) => {
    // Clear badge when notification is tapped
    try {
      await this.clearBadge();
    } catch (error) {
      console.error("Error clearing badge:", error);
    }

    // Handle notification tap - navigate to appropriate screen
    const data = response.notification.request.content.data;

    switch (data?.type) {
      case "budget-reminder":
      case "dynamic-budget-reminder":
        // Navigate to budget screen
        break;
      case "category-over-budget":
        // Navigate to budget categories screen to review over-budget categories
        break;
      case "weekly-budget-check":
        // Navigate to dashboard to review budget progress
        // Reschedule the next weekly notification
        if (data?.shouldReschedule) {
          const { budgetReminderService } = await import("./budgetReminders");
          budgetReminderService
            .rescheduleWeeklyBudgetCheck()
            .catch((error) =>
              console.error("Error rescheduling weekly budget check:", error)
            );
        }
        break;
      case "bill-reminder":
        // Navigate to bills/expenses screen
        break;
      case "weekly-report":
        // Navigate to reports screen
        break;
      case "monthly-report":
        // Navigate to reports screen
        break;

    }
  };
}

export const notificationService = NotificationService.getInstance();
