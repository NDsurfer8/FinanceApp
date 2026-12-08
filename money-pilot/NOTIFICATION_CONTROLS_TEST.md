# Notification Controls Test Guide

## Overview

This document outlines how to test the enhanced notification controls that ensure notifications only work when toggles are enabled and prevent duplicate notifications.

## Key Features Implemented

### 1. Global Notification Toggle

- **Location**: Notification Settings Screen (top toggle)
- **Function**: Master switch to enable/disable all notifications
- **Storage Key**: `notifications_enabled`
- **Behavior**: When disabled, cancels all scheduled notifications

### 2. Individual Notification Type Controls

Each notification type has its own toggle:

- **Budget Reminders**: `notification_budget-reminders`
- **Bill Reminders**: `notification_bill-reminders`
- **Low Balance Alerts**: `notification_low-balance-alerts`
- **Goal Reminders**: `notification_goal-reminders`
- **Webhook Transactions**: `notification_webhook-transactions`
- **Webhook Accounts**: `notification_webhook-accounts`
- **Badge Indicators**: `notification_badge-indicators`

### 3. Duplicate Prevention

- **Method**: Tracks sent notifications using notification IDs
- **Storage**: In-memory Set with 24-hour cleanup
- **Behavior**: Prevents sending the same notification multiple times

## Testing Steps

### Test 1: Global Toggle Control

1. Open the app and go to Settings > Notifications
2. Toggle the "Notifications Enabled" switch to OFF
3. Verify that all other notification toggles become disabled (visual feedback)
4. Check that no notifications are sent for any type
5. Toggle back to ON and verify notifications work again

### Test 2: Individual Type Controls

1. Enable global notifications
2. Test each individual toggle:
   - Turn OFF budget reminders → verify no budget notifications
   - Turn OFF bill reminders → verify no bill notifications
   - Turn OFF webhook notifications → verify no webhook notifications
   - etc.

### Test 3: Duplicate Prevention

1. Enable notifications for a specific type
2. Trigger the same notification multiple times quickly
3. Verify only one notification is sent
4. Check console logs for "Duplicate notification detected" messages

### Test 4: Webhook Notifications

1. Enable webhook transaction notifications
2. Simulate new transactions from bank
3. Verify notification is sent
4. Disable webhook notifications
5. Simulate more transactions
6. Verify no notification is sent

### Test 5: Notification ID Uniqueness

1. Check that notification IDs include timestamps and unique identifiers
2. Verify IDs like:
   - `webhook-transactions-${Date.now()}`
   - `bill-reminder-${billName}-${dueDate.getTime()}`
   - `budget-reminder-${reminderType}-${userId}-${Date.now()}`

## Console Log Messages to Look For

### When Notifications Are Disabled:

- "Notifications are disabled globally, skipping notification"
- "Notification type [type] is disabled, skipping notification"
- "Webhook transaction notifications are disabled, skipping notification"

### When Duplicates Are Prevented:

- "Duplicate notification detected: [id], skipping"

### When Global Toggle Is Used:

- "All notifications cancelled due to global toggle being disabled"
- "All scheduled notifications cancelled"

## Storage Keys to Verify

Check AsyncStorage for these keys:

- `notifications_enabled` (global toggle)
- `notification_budget-reminders`
- `notification_bill-reminders`
- `notification_low-balance-alerts`
- `notification_goal-reminders`
- `notification_webhook-transactions`
- `notification_webhook-accounts`
- `notification_badge-indicators`

## Expected Behavior

1. **Respect Toggle Settings**: No notification should be sent if its corresponding toggle is disabled
2. **Global Override**: If global notifications are disabled, no notifications should be sent regardless of individual toggles
3. **No Duplicates**: The same notification should never be sent multiple times
4. **Proper Cleanup**: Old notification IDs should be cleaned up after 24 hours
5. **User Control**: Users should have full control over which notifications they receive

## Files Modified

- `src/services/notifications.ts` - Enhanced with toggle checks and duplicate prevention
- `src/services/billReminders.ts` - Updated to use enhanced notification system
- `src/services/budgetReminders.ts` - Updated to use enhanced notification system
- `src/screens/NotificationSettingsScreen.tsx` - Added global toggle and improved handling

