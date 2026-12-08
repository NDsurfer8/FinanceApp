import React, { useMemo, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Switch, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Text, TextInput } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "../hooks/useAuth";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useTranslation } from "react-i18next";
import { useCurrency } from "../contexts/CurrencyContext";
import { StandardHeader } from "../components/StandardHeader";
import { useZeroLoading } from "../hooks/useZeroLoading";
import { useData } from "../contexts/DataContext";
import {
  saveTransaction,
  updateTransaction,
  removeTransaction,
  getUserBudgetCategories,
  BudgetCategory,
} from "../services/userData";
import { billReminderService } from "../services/billReminders";
import { useTransactionLimits } from "../hooks/useTransactionLimits";
import { usePaywall } from "../hooks/usePaywall";
import { removeCommas } from "../utils/formatNumber";
import { useTransactionActions } from "../hooks/useTransactionActions";
import { TransactionBusinessService } from "../services/TransactionBusinessService";
import { TransactionActionsService } from "../services/TransactionActionsService";
import { successFeedback, tapFeedback, warningFeedback } from "../utils/feedback";
import { useCaloriesSetting } from "../hooks/useCaloriesSetting";

interface AddTransactionScreenProps {
  navigation: any;
  route: any;
}

interface RouteParams {
  type?: "income" | "expense";
  selectedMonth?: string;
  editMode?: boolean;
  transaction?: any;
  description?: string;
  amount?: string;
  category?: string;
  isRecurring?: boolean;
  frequency?: "weekly" | "biweekly" | "monthly";
}

export const AddTransactionScreen: React.FC<AddTransactionScreenProps> = ({
  navigation,
  route,
}) => {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { formatCurrency, getCurrencySymbol } = useCurrency();
  const { transactions, updateDataOptimistically } = useZeroLoading();
  const { refreshRecurringTransactions, refreshTransactions } = useData();
  const [loading, setLoading] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [stopFutureLoading, setStopFutureLoading] = useState(false);
  const [budgetCategories, setBudgetCategories] = useState<BudgetCategory[]>(
    []
  );
  const {
    type: initialType,
    selectedMonth,
    editMode,
    transaction,
  } = (route.params as RouteParams) || {};
  const {
    canAddTransaction,
    canAddIncomeSource,
    getTransactionLimitInfo,
    getIncomeSourceLimitInfo,
  } = useTransactionLimits();
  const { presentPaywall } = usePaywall();

  // Use selectedMonth if provided, otherwise use today's date
  const getInitialDate = () => {
    if (selectedMonth) {
      return new Date(selectedMonth).getTime();
    }
    return Date.now();
  };

  const [formState, setFormData] = useState({
    description: editMode ? transaction?.description || "" : "",
    amount: editMode ? transaction?.amount?.toString() || "" : "",
    category: editMode ? transaction?.category || "" : "",
    type: editMode
      ? transaction?.type || initialType || "expense"
      : initialType || "expense",
    date: editMode
      ? typeof transaction?.date === "number"
        ? transaction.date
        : new Date(transaction?.date || Date.now()).getTime()
      : new Date(getInitialDate()).getTime(),
    isRecurring: editMode
      ? transaction?.isRecurring || transaction?.recurringTransactionId || false
      : false,
  });

  const formData = formState;
  const { showCalories } = useCaloriesSetting();
  const [calories, setCalories] = useState<string>(
    transaction?.calories ? String(transaction.calories) : ""
  );

  // Store original recurring transaction data for comparison
  const [originalRecurringData, setOriginalRecurringData] = useState<{
    amount: number;
    category: string;
    name: string;
  } | null>(null);

  // Use the custom hook for transaction actions
  const {
    actions,
    isFutureMonth,
    monthKey,
    isModified,
    canShowDeleteButton,
    canShowStopFutureButton,
    canShowModificationIndicator,
    deleteButtonText,
    stopFutureButtonText,
  } = useTransactionActions({
    transaction,
    originalRecurringData,
    isEditMode: editMode || false,
  });

  // Ensure recurring status is set when transaction has recurringTransactionId
  React.useEffect(() => {
    if (editMode && transaction?.recurringTransactionId) {
      setFormData((prev) => ({
        ...prev,
        isRecurring: true,
      }));
    }
  }, [editMode, transaction?.recurringTransactionId]);

  // Fetch associated recurring transaction data when editing
  React.useEffect(() => {
    const fetchRecurringTransactionData = async () => {
      if (editMode && transaction?.recurringTransactionId && user) {
        try {
          const { getUserRecurringTransactions } = await import(
            "../services/userData"
          );
          const recurringTransactions = await getUserRecurringTransactions(
            user.uid
          );
          const associatedRecurringTransaction = recurringTransactions.find(
            (rt) => rt.id === transaction.recurringTransactionId
          );

          if (associatedRecurringTransaction) {
            // Found associated recurring transaction
            setFormData((prev) => ({
              ...prev,
              frequency: associatedRecurringTransaction.frequency,
              endDate: associatedRecurringTransaction.endDate || undefined,
            }));

            // Store original data for comparison
            setOriginalRecurringData({
              amount: associatedRecurringTransaction.amount,
              category: associatedRecurringTransaction.category,
              name: associatedRecurringTransaction.name,
            });
          }
        } catch (error) {
          console.error(
            "Error fetching associated recurring transaction:",
            error
          );
        }
      }
    };

    fetchRecurringTransactionData();
  }, [editMode, transaction?.recurringTransactionId, user]);

  // Load budget categories for expense categories
  React.useEffect(() => {
    const loadBudgetCategories = async () => {
      if (user?.uid) {
        try {
          const categories = await getUserBudgetCategories(user.uid);
          setBudgetCategories(categories);
        } catch (error) {
          console.error("Error loading budget categories:", error);
        }
      }
    };

    loadBudgetCategories();
  }, [user?.uid]);

  // Function to translate category names
  const translateCategoryName = (categoryName: string): string => {
    const categoryMap: { [key: string]: string } = {
      Rent: t("categories.rent"),
      "Car Payment": t("categories.car_payment"),
      Insurance: t("categories.insurance"),
      Utilities: t("categories.utilities"),
      Internet: t("categories.internet"),
      Phone: t("categories.phone"),
      Subscriptions: t("categories.subscriptions"),
      "Credit Card": t("categories.credit_card"),
      "Loan Payment": t("categories.loan_payment"),
      Food: t("categories.food"),
      Transportation: t("categories.transportation"),
      Health: t("categories.health"),
      Entertainment: t("categories.entertainment"),
      Shopping: t("categories.shopping"),
      Business: t("categories.business"),
      "Other Expenses": t("categories.other_expenses"),
    };

    return categoryMap[categoryName] || categoryName; // Return translated name or original if not found
  };

  // Get categories based on transaction type
  const getCategories = (type: string) => {
    if (type === "income") {
      return [
        t("add_transaction.income_categories.salary"),
        t("add_transaction.income_categories.va_disability"),
        t("add_transaction.income_categories.social_security"),
        t("add_transaction.income_categories.freelance"),
        t("add_transaction.income_categories.business"),
        t("add_transaction.income_categories.investment"),
        t("add_transaction.income_categories.rental_income"),
        t("add_transaction.income_categories.side_hustle"),
        t("add_transaction.income_categories.bonus"),
        t("add_transaction.income_categories.commission"),
        t("add_transaction.income_categories.tips"),
        t("add_transaction.income_categories.gift"),
        t("add_transaction.income_categories.refund"),
        t("add_transaction.income_categories.other_income"),
      ];
    } else {
      // Use budget categories for expenses, fallback to defaults if not loaded yet
      if (budgetCategories.length > 0) {
        return budgetCategories.map((cat) => translateCategoryName(cat.name));
      } else {
        // Fallback to default categories while budget categories are loading
        return [
          t("categories.rent"),
          t("categories.car_payment"),
          t("categories.insurance"),
          t("categories.utilities"),
          t("categories.internet"),
          t("categories.phone"),
          t("categories.subscriptions"),
          t("categories.credit_card"),
          t("categories.loan_payment"),
          t("categories.food"),
          t("categories.transportation"),
          t("categories.health"),
          t("categories.entertainment"),
          t("categories.shopping"),
          t("categories.business"),
          t("categories.other_expenses"),
        ];
      }
    }
  };

  const categories = getCategories(formData.type);

  const handleSave = async () => {
    if (!(parseFloat(removeCommas(formState.amount)) > 0)) {
      warningFeedback();
      return;
    }

    // Only the amount is required. A missing category falls back to "Other",
    // and a missing description to the category name.
    const category =
      formState.category ||
      (formState.type === "income"
        ? t("add_transaction.income_categories.other_income")
        : t("categories.other_expenses"));
    const formData = {
      ...formState,
      category,
      description: formState.description.trim() || category,
    };
    const caloriesNumber = parseInt(calories, 10);
    const caloriesField =
      showCalories && formData.type === "expense"
        ? { calories: caloriesNumber > 0 ? caloriesNumber : null }
        : {};

    if (!user) {
      Alert.alert("Error", t("add_transaction.error_must_be_logged_in"));
      return;
    }

    // Check transaction limits (only for new transactions, not edits)
    // TEMPORARILY DISABLED - Commented out subscription checks for transactions
    /*
    if (!editMode) {
      if (formData.type === "income") {
        if (!canAddIncomeSource()) {
          const limitInfo = getIncomeSourceLimitInfo();
          // Only show upgrade alert if not unlimited (i.e., not subscribed)
          if (!limitInfo.isUnlimited) {
            Alert.alert(
              "Income Source Limit Reached",
              `You've reached your limit of ${limitInfo.limit} income source${
                limitInfo.limit !== 1 ? "s" : ""
              } on the free plan.\n\nUpgrade to Premium for unlimited income sources!`,
              [
                { text: "Cancel", style: "cancel" },
                { text: "Upgrade to Premium", onPress: presentPaywall },
              ]
            );
          }
          return;
        }
      } else {
        if (!canAddTransaction()) {
          const limitInfo = getTransactionLimitInfo();
          // Only show upgrade alert if not unlimited (i.e., not subscribed)
          if (!limitInfo.isUnlimited) {
            Alert.alert(
              "Transaction Limit Reached",
              `You've reached your limit of ${limitInfo.limit} transactions on the free plan.\n\nUpgrade to Premium for unlimited transactions!`,
              [
                { text: "Cancel", style: "cancel" },
                { text: "Upgrade to Premium", onPress: presentPaywall },
              ]
            );
          }
          return;
        }
      }
    }
    */

    try {
      setLoading(true);

      if (editMode && transaction) {
        // Check if user is trying to make a non-recurring transaction recurring
        if (
          formData.isRecurring &&
          !transaction.isRecurring &&
          !transaction.recurringTransactionId
        ) {
          // Use business service to convert to recurring
          const template = TransactionActionsService.createRecurringTemplate(
            {
              description: formData.description,
              amount: formData.amount,
              category: formData.category,
              type: formData.type,
              frequency: "monthly", // Default to monthly for simplicity
              date: formData.date,
              endDate: undefined, // No end date for simplicity
            },
            user.uid
          );

          const selectedMonthDate = selectedMonth
            ? new Date(selectedMonth)
            : undefined;
          const result = await TransactionBusinessService.convertToRecurring(
            transaction,
            template,
            user.uid,
            selectedMonthDate
          );

          if (result.success) {
            // Remove the original transaction from UI
            const updatedTransactions = transactions.filter(
              (t) => t.id !== transaction.id
            );
            updateDataOptimistically({ transactions: updatedTransactions });

            // Refresh DataContext to update other screens and ensure consistency
            await Promise.all([
              refreshTransactions(),
              refreshRecurringTransactions(),
            ]);

            successFeedback();
            navigation.goBack();
          } else {
            Alert.alert("Error", result.message);
          }
        } else if (
          !formData.isRecurring &&
          (transaction.isRecurring || transaction.recurringTransactionId)
        ) {
          // Use business service to convert to regular
          const result = await TransactionBusinessService.convertToRegular(
            transaction,
            {
              description: formData.description,
              amount: formData.amount,
              category: formData.category,
              type: formData.type,
              date: formData.date,
            },
            user.uid
          );

          if (result.success) {
            // Remove the recurring transaction from UI
            const updatedTransactions = transactions.filter(
              (t) => t.id !== transaction.id
            );
            updateDataOptimistically({ transactions: updatedTransactions });

            // Add the new transaction to UI
            const finalTransactions = [
              ...updatedTransactions,
              {
                id: result.data.newTransactionId,
                description: formData.description,
                amount: parseFloat(removeCommas(formData.amount)),
                category: formData.category,
                type: formData.type,
                date: formData.date,
                userId: user.uid,
                createdAt: Date.now(),
                updatedAt: Date.now(),
              },
            ];
            updateDataOptimistically({ transactions: finalTransactions });

            // Only refresh recurring transactions to update limits, preserve optimistic transaction updates
            await refreshRecurringTransactions();

            successFeedback();
            navigation.goBack();
          } else {
            Alert.alert("Error", result.message);
          }
        } else if (
          formData.isRecurring &&
          (transaction.isRecurring || transaction.recurringTransactionId)
        ) {
          // Use business service to update recurring transaction
          const finalFrequency = "monthly"; // Default to monthly for simplicity

          const result =
            await TransactionBusinessService.updateRecurringTransaction(
              transaction,
              {
                description: formData.description,
                amount: formData.amount,
                category: formData.category,
                type: formData.type,
                frequency: finalFrequency,
                date: formData.date,
                endDate: undefined, // No end date for simplicity
              },
              user.uid,
              isFutureMonth,
              monthKey || ""
            );

          if (result.success) {
            // Optimistic update - update the transaction to reflect the new recurring transaction ID
            const monthlyAmount = parseFloat(removeCommas(formData.amount)); // Use amount directly for monthly
            const updatedTransactions = transactions.map((t) => {
              if (t.id === transaction.id) {
                return {
                  ...t,
                  description: formData.description,
                  amount: monthlyAmount,
                  category: formData.category,
                  type: formData.type,
                  date: new Date(formData.date).getTime(),
                  recurringTransactionId:
                    transaction.recurringTransactionId || transaction.id,
                  updatedAt: Date.now(),
                };
              }
              return t;
            });
            updateDataOptimistically({ transactions: updatedTransactions });

            // Refresh DataContext to update both transactions and recurring transactions
            await Promise.all([
              refreshTransactions(),
              refreshRecurringTransactions(),
            ]);

            successFeedback();
            navigation.goBack();
          } else {
            Alert.alert("Error", result.message);
          }
        } else {
          // Regular update (no change in recurring status)
          const updatedTransaction = {
            ...transaction,
            description: formData.description,
            amount: parseFloat(removeCommas(formData.amount)),
            category: formData.category,
            type: formData.type as "income" | "expense",
            date: new Date(formData.date).getTime(),
            updatedAt: Date.now(),
            ...caloriesField,
          };

          // Optimistic update
          const updatedTransactions = transactions.map((t) =>
            t.id === transaction.id ? updatedTransaction : t
          );
          updateDataOptimistically({ transactions: updatedTransactions });

          // Update in database
          await updateTransaction(updatedTransaction);

          successFeedback();
          navigation.goBack();
        }
      } else if (formData.isRecurring) {
        // Use business service to create new recurring transaction
        const finalFrequency = "monthly"; // Default to monthly for simplicity

        const template = TransactionActionsService.createRecurringTemplate(
          {
            description: formData.description,
            amount: formData.amount,
            category: formData.category,
            type: formData.type,
            frequency: finalFrequency,
            date: formData.date,
            endDate: undefined, // No end date for simplicity
          },
          user.uid
        );

        const result =
          await TransactionBusinessService.createNewRecurringTransaction(
            template
          );

        if (result.success) {
          // Refresh both to ensure the newly created transaction appears
          await Promise.all([
            refreshTransactions(),
            refreshRecurringTransactions(),
          ]);

          successFeedback();
          navigation.goBack();
        } else {
          Alert.alert("Error", result.message);
        }
      } else {
        // Create transaction (regular or recurring)
        const newTransaction = {
          id: Date.now().toString(),
          description: formData.description,
          amount: parseFloat(removeCommas(formData.amount)),
          category: formData.category,
          type: formData.type as "income" | "expense",
          date: new Date(formData.date).getTime(), // Convert to timestamp
          userId: user.uid,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          isManual: true, // Mark as manual transaction for matching
          ...caloriesField,
          ...(formData.isRecurring && {
            isRecurring: true,
            frequency: "monthly", // Default to monthly for simplicity
          }),
        };

        // Optimistic update - add to UI immediately
        const tempTransaction = { ...newTransaction, id: `temp-${Date.now()}` };
        const updatedTransactions = [...transactions, tempTransaction];
        updateDataOptimistically({ transactions: updatedTransactions });

        // Save to database in background
        const savedTransaction = await saveTransaction(newTransaction);

        // Update with real ID from database
        const finalTransactions = updatedTransactions.map((t) =>
          t.id === tempTransaction.id ? { ...t, id: savedTransaction } : t
        );
        updateDataOptimistically({ transactions: finalTransactions });

        // Refresh bill reminders when a new transaction is added (only if enabled)
        if (user) {
          const billRemindersEnabled = await AsyncStorage.getItem(
            `notification_bill-reminders`
          );
          const isBillRemindersEnabled = billRemindersEnabled === "true";

          if (isBillRemindersEnabled) {
            await billReminderService.scheduleAllBillReminders(user.uid);
          }
        }

        successFeedback();
        navigation.goBack();
      }
    } catch (error) {
      console.error("Error saving transaction:", error);
      Alert.alert("Error", t("add_transaction.error_failed_to_save"));

      // Revert optimistic update on error
      if (!editMode && !formData.isRecurring) {
        const revertedTransactions = transactions.filter(
          (t) => !t.id.startsWith("temp-")
        );
        updateDataOptimistically({ transactions: revertedTransactions });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStopFutureRecurring = async () => {
    if (!user || !editMode || !transaction) {
      Alert.alert("Error", t("add_transaction.error_cannot_stop_future"));
      return;
    }

    // Check if this is a recurring transaction
    const isRecurringTransaction =
      transaction.isRecurring || transaction.recurringTransactionId;
    if (!isRecurringTransaction) {
      Alert.alert("Error", t("add_transaction.error_not_recurring"));
      return;
    }

    // Show confirmation
    Alert.alert(
      t("add_transaction.stop_future_confirmation"),
      t("add_transaction.stop_future_message"),
      [
        { text: t("add_transaction.cancel"), style: "cancel" },
        {
          text: t("add_transaction.stop_future_recurring"),
          style: "destructive",
          onPress: async () => {
            setStopFutureLoading(true);
            try {
              const result =
                await TransactionBusinessService.stopFutureRecurring(
                  transaction,
                  user.uid
                );

              if (result.success) {
                // Refresh data
                await Promise.all([
                  refreshTransactions(),
                  refreshRecurringTransactions(),
                ]);

                successFeedback();
                navigation.goBack();
              } else {
                Alert.alert("Error", result.message);
              }
            } catch (error) {
              console.error("Error stopping future recurring:", error);
              Alert.alert(
                "Error",
                t("add_transaction.error_failed_to_stop_future")
              );
            } finally {
              setStopFutureLoading(false);
            }
          },
        },
      ]
    );
  };

  const handleDelete = async () => {
    if (!user || !editMode || !transaction) {
      Alert.alert("Error", t("add_transaction.error_cannot_delete"));
      return;
    }

    setDeleteLoading(true);

    try {
      // Check if this is a recurring transaction
      const isRecurringTransaction =
        transaction.isRecurring || transaction.recurringTransactionId;

      if (isRecurringTransaction) {
        // Use hook values for future month and month key
        const futureMonth = isFutureMonth;
        const monthKeyValue = monthKey;

        // Show confirmation for deleting recurring transaction
        Alert.alert(
          t("add_transaction.delete_recurring_confirmation"),
          futureMonth
            ? t("add_transaction.delete_this_month_custom")
            : t("add_transaction.delete_recurring_message"),
          [
            {
              text: t("add_transaction.cancel"),
              style: "cancel",
              onPress: () => {
                setDeleteLoading(false);
              },
            },
            {
              text: deleteButtonText,
              style: "destructive" as const,
              onPress: async () => {
                try {
                  // Optimistic update - remove all related transactions
                  const recurringTransactionId =
                    transaction.recurringTransactionId || transaction.id;
                  const updatedTransactions = transactions.filter(
                    (t) =>
                      t.recurringTransactionId !== recurringTransactionId &&
                      t.id !== transaction.id
                  );
                  updateDataOptimistically({
                    transactions: updatedTransactions,
                  });

                  // Use business service to delete recurring transaction
                  const result =
                    await TransactionBusinessService.deleteRecurringTransaction(
                      transaction,
                      user.uid,
                      futureMonth,
                      monthKeyValue || ""
                    );

                  if (result.success) {
                    // Refresh DataContext to update transaction limits and ensure consistency
                    await Promise.all([
                      refreshTransactions(),
                      refreshRecurringTransactions(),
                    ]);

                    successFeedback();
                    navigation.goBack();
                  } else {
                    Alert.alert("Error", result.message);
                  }
                } catch (error) {
                  console.error("Error deleting recurring transaction:", error);
                  Alert.alert(
                    "Error",
                    t("add_transaction.error_failed_to_delete")
                  );
                } finally {
                  setDeleteLoading(false);
                }
              },
            },
          ]
        );
      } else {
        // Regular transaction deletion
        Alert.alert(
          t("add_transaction.delete_confirmation"),
          t("add_transaction.delete_confirmation_message"),
          [
            {
              text: t("add_transaction.cancel"),
              style: "cancel",
              onPress: () => {
                setDeleteLoading(false);
              },
            },
            {
              text: t("add_transaction.delete"),
              style: "destructive",
              onPress: async () => {
                try {
                  // Optimistic update
                  const updatedTransactions = transactions.filter(
                    (t) => t.id !== transaction.id
                  );
                  updateDataOptimistically({
                    transactions: updatedTransactions,
                  });

                  // Delete from database
                  await removeTransaction(user.uid, transaction.id);

                  // Refresh DataContext to update transaction limits and ensure consistency
                  await Promise.all([
                    refreshTransactions(),
                    refreshRecurringTransactions(),
                  ]);

                  successFeedback();
                  navigation.goBack();
                } catch (error) {
                  console.error("Error deleting transaction:", error);
                  Alert.alert(
                    "Error",
                    t("add_transaction.error_failed_to_delete")
                  );
                } finally {
                  setDeleteLoading(false);
                }
              },
            },
          ]
        );
      }
    } catch (error) {
      console.error("Error in delete confirmation:", error);
      setDeleteLoading(false);
    }
  };

  const styles = useMemo(() => makeStyles(colors), [colors]);
  const isIncome = formData.type === "income";
  const accent = isIncome ? colors.success : colors.primary;
  const canSave = parseFloat(removeCommas(formData.amount)) > 0 && !loading;

  const setDate = (date?: Date) => {
    if (date) setFormData((prev) => ({ ...prev, date: date.getTime() }));
  };

  const title = editMode
    ? isIncome
      ? t("add_transaction.edit_income")
      : t("add_transaction.edit_expense")
    : isIncome
    ? t("add_transaction.add_income")
    : t("add_transaction.add_expense");

  return (
    <KeyboardAwareScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
      showsVerticalScrollIndicator={false}
    >
      <StandardHeader title={title} />

      {/* Expense / Income */}
      <View style={styles.segment}>
        {(["expense", "income"] as const).map((type) => {
          const active = formData.type === type;
          return (
            <Pressable
              key={type}
              onPress={() => {
                if (active) return;
                tapFeedback();
                setFormData((prev) => ({ ...prev, type, category: "" }));
              }}
              style={[styles.segmentItem, active && styles.segmentItemActive]}
            >
              <Text
                style={[styles.segmentText, active && { color: colors.text }]}
              >
                {t(`add_transaction.${type}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* The one thing that matters: how much */}
      <View style={styles.amountRow}>
        <Text style={[styles.amountSymbol, { color: accent }]}>
          {getCurrencySymbol()}
        </Text>
        <TextInput
          value={formData.amount}
          onChangeText={(value) =>
            setFormData((prev) => ({
              ...prev,
              amount: value.replace(",", ".").replace(/[^0-9.]/g, ""),
            }))
          }
          placeholder="0"
          placeholderTextColor={colors.textTertiary}
          keyboardType="decimal-pad"
          autoFocus={!editMode}
          selectTextOnFocus={!!editMode}
          accessibilityLabel={t("add_transaction.amount")}
          style={[styles.amount, { color: accent }]}
        />
      </View>

      <View style={styles.card}>
        <TextInput
          value={formData.description}
          onChangeText={(value) =>
            setFormData((prev) => ({ ...prev, description: value }))
          }
          placeholder={t("add_transaction.description")}
          placeholderTextColor={colors.textTertiary}
          returnKeyType="done"
          style={[styles.row, styles.rowInput, styles.divider]}
        />

        <View style={[styles.row, styles.divider]}>
          <Text style={styles.rowLabel}>{t("add_transaction.date")}</Text>
          {Platform.OS === "ios" ? (
            <DateTimePicker
              value={new Date(formData.date)}
              mode="date"
              display="compact"
              accentColor={colors.primary}
              onChange={(_, date) => setDate(date)}
            />
          ) : (
            <Pressable
              hitSlop={8}
              onPress={() =>
                DateTimePickerAndroid.open({
                  value: new Date(formData.date),
                  mode: "date",
                  onChange: (_, date) => setDate(date),
                })
              }
            >
              <Text style={styles.rowValue}>
                {new Date(formData.date).toLocaleDateString()}
              </Text>
            </Pressable>
          )}
        </View>

        <View
          style={[
            styles.row,
            showCalories && !isIncome ? styles.divider : null,
          ]}
        >
          <Text style={styles.rowLabel}>{t("home.repeats_monthly")}</Text>
          <Switch
            value={!!formData.isRecurring}
            onValueChange={(value) => {
              tapFeedback();
              setFormData((prev) => ({ ...prev, isRecurring: value }));
            }}
            trackColor={{ false: colors.border, true: colors.primary }}
          />
        </View>

        {showCalories && !isIncome && (
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{t("home.calories_label")}</Text>
            <TextInput
              value={calories}
              onChangeText={(value) => setCalories(value.replace(/[^0-9]/g, ""))}
              placeholder="0"
              placeholderTextColor={colors.textTertiary}
              keyboardType="number-pad"
              style={styles.rowValueInput}
            />
          </View>
        )}
      </View>

      {/* Category */}
      <View style={styles.chips}>
        {categories.map((category) => {
          const active = formData.category === category;
          return (
            <Pressable
              key={category}
              onPress={() => {
                tapFeedback();
                setFormData((prev) => ({
                  ...prev,
                  category: active ? "" : category,
                }));
              }}
              style={[styles.chip, active && { backgroundColor: accent }]}
            >
              <Text
                style={[styles.chipText, active && { color: colors.buttonText }]}
              >
                {category}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <PressableScale
        haptic
        disabled={!canSave}
        onPress={handleSave}
        style={[
          styles.save,
          { backgroundColor: accent, opacity: canSave ? 1 : 0.4 },
        ]}
      >
        <Text style={styles.saveText}>{t("common.save")}</Text>
      </PressableScale>

      {canShowStopFutureButton && (
        <Pressable
          onPress={handleStopFutureRecurring}
          disabled={stopFutureLoading}
          style={({ pressed }) => [
            styles.textButton,
            (pressed || stopFutureLoading) && { opacity: 0.5 },
          ]}
        >
          <Text style={[styles.textButtonLabel, { color: colors.text }]}>
            {t("home.stop_repeating")}
          </Text>
        </Pressable>
      )}

      {canShowDeleteButton && (
        <Pressable
          onPress={handleDelete}
          disabled={deleteLoading}
          style={({ pressed }) => [
            styles.textButton,
            (pressed || deleteLoading) && { opacity: 0.5 },
          ]}
        >
          <Text style={[styles.textButtonLabel, { color: colors.error }]}>
            {t("common.delete")}
          </Text>
        </Pressable>
      )}
    </KeyboardAwareScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 20, paddingBottom: 48 },
    segment: {
      flexDirection: "row",
      alignSelf: "center",
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 14,
      padding: 3,
    },
    segmentItem: {
      paddingVertical: 8,
      paddingHorizontal: 22,
      borderRadius: 11,
    },
    segmentItemActive: { backgroundColor: colors.surface },
    segmentText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    amountRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      marginTop: 22,
      marginBottom: 22,
    },
    amountSymbol: { fontSize: 34, fontWeight: "700", marginRight: 4 },
    amount: {
      fontSize: 56,
      fontWeight: "800",
      minWidth: 60,
      paddingVertical: 0,
      fontVariant: ["tabular-nums"],
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingHorizontal: 18,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 56,
    },
    rowInput: { fontSize: 17, color: colors.text, paddingVertical: 0 },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rowLabel: { fontSize: 17, color: colors.text },
    rowValue: { fontSize: 17, fontWeight: "600", color: colors.primary },
    rowValueInput: {
      fontSize: 17,
      fontWeight: "600",
      color: colors.text,
      minWidth: 70,
      textAlign: "right",
      paddingVertical: 8,
    },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 18 },
    chip: {
      backgroundColor: colors.surface,
      borderRadius: 18,
      paddingHorizontal: 14,
      paddingVertical: 9,
    },
    chipText: { fontSize: 15, fontWeight: "600", color: colors.text },
    save: {
      marginTop: 26,
      borderRadius: 18,
      paddingVertical: 17,
      alignItems: "center",
    },
    saveText: { fontSize: 17, fontWeight: "700", color: colors.buttonText },
    textButton: { marginTop: 16, alignItems: "center", padding: 8 },
    textButtonLabel: { fontSize: 16, fontWeight: "600" },
  });
