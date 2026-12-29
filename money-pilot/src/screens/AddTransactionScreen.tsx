import { learnMerchantCategory } from "../services/applePay";
import { duplicateFieldsOf, duplicateQuestionOf, isPendingDuplicate, needsAmountChoice, payAsItCounts, withDuplicateAnswer, withDupKeep } from "../services/duplicates";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActionSheetIOS, Alert, Keyboard, Platform, Pressable, StyleSheet, Switch, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Text, TextInput } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { HeaderButton } from "../components/ui/HeaderButton";
import { showToast } from "../components/Toast";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "../hooks/useAuth";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { cleanSum, evaluateSum, isSum } from "../utils/sum";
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
import { removeCommas } from "../utils/formatNumber";
import { queuePending, sendPending, tempIdOf } from "../services/outbox";
import { cardEntry, cardOwed, showsUnseenDebt, withPaymentType } from "../services/creditCard";
import { askForBalance } from "../utils/cardNudge";
import { normalizeNumber } from "../utils/typedAmount";
import { readPaidWith } from "../utils/paidWith";
import { isCreditCardCategory, isRefundCategory } from "../utils/categoryNames";

import { toCents } from "../services/monthSummary";
import { useRecurring } from "../hooks/useRecurring";
import { useDeleteTransaction } from "../hooks/useDeleteTransaction";
import { showTyped, unshowTyped } from "../utils/amountTyping";
import { categoryVisual } from "../utils/categories";
import { categoryAfterMove } from "../utils/categoryMoves";
import { radius } from "../theme/tokens";
import {
  continuesPast,
  editedFrom,
  editedFromPayment,
  withDueDay,
  periodDays,
  semiDaysOf,
  semiKeyFrom,
  isByDays,
  slotKeyOf,
  stoppedAfter,
  findBillMatch,
  isOccurrence,
  stoppedBefore,
  withMonthValues,
  atNoon,
  withAutoPay,
  dayKeyOf,
  findEntryForBill,
  occurrenceDateOf,
  paidForOf,
} from "../services/recurring";
import {
  billLinkFor,
  isUnlinkedImport,
  linkFields,
  withBalanceAnswer,
  withCardExcessAnswer,
} from "../services/entryQuestions";
import { askCardExcess, askDuplicate, askInBalance, askIsThisBill, askWhichAmount } from "../utils/entryAlerts";
import { localDayKey } from "../utils/dateUtils";
import { TransactionBusinessService } from "../services/TransactionBusinessService";
import { TransactionActionsService } from "../services/TransactionActionsService";
import { successFeedback, tapFeedback, warningFeedback } from "../utils/feedback";

interface AddTransactionScreenProps {
  navigation: any;
  route: any;
}

interface RouteParams {
  type?: "income" | "expense";
  selectedMonth?: string;
  editMode?: boolean;
  transaction?: any;
  /** Start a new entry as a repeating one (used by "Bills"). */
  repeats?: boolean;
  description?: string;
  amount?: string;
  category?: string;
  /** The day to start on (a new entry), as a timestamp. */
  date?: number;
  isRecurring?: boolean;
  frequency?: "weekly" | "biweekly" | "monthly";
}

export const AddTransactionScreen: React.FC<AddTransactionScreenProps> = ({
  navigation,
  route,
}) => {
  const { user } = useAuth();
  const { colors, isDark } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter } =
    useCurrency();
  const symbolAfter = isCurrencySymbolAfter();
  const { transactions, updateDataOptimistically } = useZeroLoading();
  const {
    recurringTransactions,
    getTransactions,
    refreshRecurringTransactions,
    refreshTransactions,
  } = useData();
  // Blocks a second save while one is running (a fast double tap would
  // otherwise save the entry twice).
  const savingRef = useRef(false);
  // The D7 answer given for the entry being edited, when asked on opening.
  const balanceAnswer = useRef<boolean | null>(null);
  const askedOnOpen = useRef(false);
  // The bill an Apple Pay purchase was linked to when it was opened (D10).
  const linkOnOpen = useRef<{ recurringTransactionId: string; paidFor: string; occurrenceKey?: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const { findTemplate, saveTemplate, removeTemplate } = useRecurring();
  const deleteTransaction = useDeleteTransaction();

  const [budgetCategories, setBudgetCategories] = useState<BudgetCategory[]>(
    []
  );
  const {
    type: initialType,
    selectedMonth,
    editMode,
    transaction,
    repeats,
    // "Add again" opens a new entry already filled in from an old one.
    description: startDescription,
    amount: startAmount,
    category: startCategory,
    date: startDate,
  } = (route.params as RouteParams) || {};
  const [showCategories, setShowCategories] = useState(false);
  const scrollRef = useRef<any>(null);
  // A payment or receipt of a repeating item (a tick, or one typed and
  // linked to its occurrence): its date is the day the money really moved,
  // "Paid on" / "Received on" (README §8.5 P-2).
  const isTick =
    !!editMode &&
    !!(transaction as any)?.recurringTransactionId &&
    ((transaction as any)?.paidByCheck === true ||
      typeof (transaction as any)?.paidFor === "string" ||
      Number((transaction as any)?.scheduledFor) > 0);

  // The repeating series this entry belongs to, if any, and the month of
  // the occurrence being edited.
  // A bill already paid this month is an entry of its own; editing it
  // changes that payment only, not the series.
  const isPayment =
    !!editMode && !!transaction?.recurringTransactionId &&
    !isOccurrence(transaction);
  const template =
    editMode && !isPayment ? findTemplate(transaction) : undefined;
  const occurrenceDate = new Date(transaction?.date || Date.now());
  const occurrenceYear = occurrenceDate.getFullYear();
  const occurrenceMonth = occurrenceDate.getMonth();
  const seriesContinues =
    !!template && !!transaction && continuesPast(template, transaction);
  // 7 or 14 when the series being edited comes every week or two.
  const seriesPeriod = template ? periodDays(template) : 0;
  // The two days of a series that comes twice a month.
  const seriesSemi = template ? semiDaysOf(template) : null;
  // How often the series comes now.
  const seriesFrequency: "weekly" | "biweekly" | "semimonthly" | "monthly" =
    seriesPeriod === 7
      ? "weekly"
      : seriesPeriod === 14
      ? "biweekly"
      : seriesSemi
      ? "semimonthly"
      : "monthly";
  // How often can be changed on a bill or pay that is still to come (one
  // already paid is an entry of its own). Yearly and quarterly items keep
  // their rhythm.
  const canChangeRhythm =
    !template ||
    (isOccurrence(transaction) &&
      template.frequency !== "yearly" &&
      template.frequency !== "quarterly");

  // A new entry starts on today's date. When another month is open it
  // starts on the same day of that month (the 31st becomes the last day of
  // a shorter month).
  const getInitialDate = () => {
    const now = new Date();
    // A day already known (read by Quick add): kept.
    if (Number.isFinite(startDate) && startDate! > 0) return startDate!;
    if (!selectedMonth) return now.getTime();
    const month = new Date(selectedMonth);
    if (
      month.getFullYear() === now.getFullYear() &&
      month.getMonth() === now.getMonth()
    ) {
      return now.getTime();
    }
    const lastDay = new Date(
      month.getFullYear(),
      month.getMonth() + 1,
      0
    ).getDate();
    return new Date(
      month.getFullYear(),
      month.getMonth(),
      Math.min(now.getDate(), lastDay),
      12
    ).getTime();
  };

  const [formState, setFormData] = useState({
    description: editMode ? transaction?.description || "" : startDescription || "",
    // An amount handed over (from Quick Add's review, or "Can I afford
    // it?") is read the same way as one typed here: "12,50" is 12.50.
    amount: editMode
      ? transaction?.amount?.toString() || ""
      : startAmount
      ? normalizeNumber(String(startAmount))
      : "",
    category: editMode ? transaction?.category || "" : startCategory || "",
    type: editMode
      ? transaction?.type || initialType || "expense"
      : initialType || "expense",
    date: editMode
      ? typeof transaction?.date === "number"
        ? transaction.date
        : new Date(transaction?.date || Date.now()).getTime()
      : new Date(getInitialDate()).getTime(),
    isRecurring: editMode ? seriesContinues : !!repeats,
    // Something new starts on what is usual for its kind: most people are
    // paid every two weeks, and most bills come monthly. One being edited
    // keeps its own.
    frequency: editMode
      ? seriesFrequency
      : (initialType || "expense") === "income"
      ? ("biweekly" as const)
      : seriesFrequency,
    // A bill the bank pays by itself: it counts as paid once its day comes.
    autoPay: !!(editMode && template?.autoPay),
    // A bill whose amount changes month to month (electricity): a payment
    // of another amount settles it in full, never leaving "the rest" due
    // (D10).
    amountVaries: !!(editMode && template?.amountVaries),
    // How an expense is paid. A label only: it does not change the sums.
    paymentType: ((editMode && transaction?.paymentType) || "debit") as
      | "debit"
      | "credit",
  });

  const formData = formState;
  // What is typed in the amount field. It may be a sum ("12.50+3.20"); the
  // form's amount is always the number it comes to.
  const [amountText, setAmountText] = useState(formState.amount);
  const changeAmount = (value: string) => {
    const text = cleanSum(value);
    setAmountText(text);
    const total = isSum(text) ? evaluateSum(text) : null;
    setFormData((prev) => ({
      ...prev,
      // Always whole cents (the typed text is already held to the
      // currency's decimals: see unshowTyped).
      amount: isSum(text)
        ? total !== null && total > 0
          ? String(total)
          : ""
        : Number.isFinite(parseFloat(text))
        ? String(toCents(parseFloat(text)))
        : "",
    }));
  };
  const [note, setNote] = useState<string>(transaction?.note || "");
  // Whether debit or credit was picked here; if not, paying a bill uses the
  // bill's own way of paying.
  const [paymentChosen, setPaymentChosen] = useState(!!editMode);
  // Twice a month: the two days, as typed. Days that are not 1 to 31, or
  // the same twice, fall back to the 15th and the last day.
  const [semiText, setSemiText] = useState<[string, string]>(() =>
    seriesSemi ? [String(seriesSemi[0]), String(seriesSemi[1])] : ["15", "31"]
  );
  const semiDays: [number, number] = (() => {
    const [a, b] = semiText.map((text) => Math.floor(Number(text)));
    const ok = a >= 1 && a <= 31 && b >= 1 && b <= 31 && a !== b;
    return ok ? (a < b ? [a, b] : [b, a]) : [15, 31];
  })();
  // A new entry starts as the person usually pays (asked when getting
  // started, then the last one used): see utils/paidWith.
  useEffect(() => {
    if (editMode) return;
    readPaidWith().then((usual) => {
      if (usual) setFormData((prev) => ({ ...prev, paymentType: usual }));
    });
    // Once, when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A refund: the category in any language, or an entry already marked as
  // one whose category was left as it was (see utils/categoryNames).
  const isRefundShown = (category: string) =>
    isRefundCategory(category) ||
    (!!editMode && transaction?.refund === true && category === transaction?.category);
  // The bill this new entry will settle, as it stands, so the screen shows
  // the bill's own way of paying until another is picked.
  const likelyBill = useMemo(() => {
    if (editMode || formState.type !== "expense" || formState.isRecurring) return null;
    const amount = parseFloat(removeCommas(formState.amount));
    if (!(amount > 0)) return null;
    const date = atNoon(formState.date);
    const input = {
      description: formState.description.trim(),
      amount,
      type: "expense" as const,
      date,
    };
    // Every entry: a payment may be for last month's bill or next month's.
    return findBillMatch(recurringTransactions, transactions, input)?.template ?? null;
  }, [editMode, formState.type, formState.isRecurring, formState.amount, formState.date, formState.description, recurringTransactions, transactions]);
  const shownPayment: "debit" | "credit" =
    !paymentChosen && likelyBill?.paymentType
      ? likelyBill.paymentType
      : formState.paymentType;
  // A note belongs to one saved entry, so it is not offered while setting
  // up something that repeats.
  const canNote = editMode ? !isOccurrence(transaction) : !formState.isRecurring;

  // Load budget categories for expense categories
  // Re-read on focus: categories can be added or renamed from this sheet.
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
    return navigation.addListener("focus", () => {
      loadBudgetCategories();
      // Back from the category screen, where the chosen category may have
      // been renamed or deleted: the form shows where its entries went.
      setFormData((prev) => {
        const moved = categoryAfterMove(prev.category);
        return moved === null ? prev : { ...prev, category: moved };
      });
    });
  }, [navigation, user?.uid]);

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
    // A refund is income marked as such: money back for something bought,
    // to the card it was bought on or to the bank (see monthSummary.isRefund).
    const isRefundEntry =
      formData.type === "income" && isRefundShown(formData.category);
    const paymentField =
      formData.type === "expense" || isRefundEntry
        ? { paymentType: formData.paymentType }
        : {};
    const refundField =
      formData.type === "income" ? { refund: isRefundEntry ? true : null } : {};
    // For a bill, autopay; for income, direct deposit: either way it
    // happens on its day without anyone ticking it.
    const autoPayField = { autoPay: !!formData.autoPay };
    // Only bills: pay always settles at the amount received.
    const variesOn = formData.type === "expense" && !!formData.amountVaries;
    const noteField = canNote ? { note: note.trim() || null } : {};

    if (!user) {
      Alert.alert("Error", t("add_transaction.error_must_be_logged_in"));
      return;
    }
    if (savingRef.current) return;
    savingRef.current = true;
    // Saved and closing: the guard stays on, so a second tap while the
    // sheet slides away cannot save the same entry again.
    let closing = false;
    const closeForm = () => {
      closing = true;
      navigation.goBack();
    };
    let tempId: string | null = null;

    try {
      setLoading(true);

      // After a bill's day or rhythm changes, its reminders follow (when
      // they are on). Not waited for: the save is already done.
      const remindAgain = () => {
        const uid = user.uid;
        AsyncStorage.getItem("notification_bill-reminders")
          .then((enabled) =>
            enabled === "true"
              ? billReminderService.scheduleAllBillReminders(uid)
              : undefined
          )
          .catch(() => {});
      };

      if (editMode && transaction) {
        const amount = parseFloat(removeCommas(formData.amount));

        if (
          template &&
          canChangeRhythm &&
          formData.isRecurring &&
          (formData.frequency !== seriesFrequency ||
            (formData.frequency === "semimonthly" &&
              (semiDays[0] !== seriesSemi?.[0] || semiDays[1] !== seriesSemi?.[1])))
        ) {
          // How often it comes was changed. What has already come round
          // stays as it was: the old series ends before this one, and a
          // new one starts here with the new rhythm. The new one is made
          // first, so a failure can never leave the bill gone altogether.
          //
          // Autopay / direct deposit keeps its history: the new series is
          // automatic over the same days the old one was, and a switch
          // made now applies from today, as it does on any edit.
          const oldStart = new Date(
            template.startDate || template.createdAt || Date.now()
          );
          const history = {
            autoPay: !!template.autoPay,
            ...(template.autoPay
              ? {
                  autoPayFrom:
                    Number(template.autoPayFrom) ||
                    new Date(
                      oldStart.getFullYear(),
                      oldStart.getMonth(),
                      oldStart.getDate()
                    ).getTime(),
                }
              : {}),
            // On a card: the new series is on it from when the old one
            // was, so charges already made stay owed.
            ...(template.paymentType === "credit" || Number(template.creditUntil) > 0
              ? {
                  creditFrom:
                    Number(template.creditFrom) ||
                    new Date(
                      oldStart.getFullYear(),
                      oldStart.getMonth(),
                      oldStart.getDate()
                    ).getTime(),
                  ...(template.creditUntil ? { creditUntil: template.creditUntil } : {}),
                }
              : {}),
            ...(Array.isArray(template.creditPeriods)
              ? { creditPeriods: template.creditPeriods }
              : {}),
            ...(template.autoPayPeriods
              ? { autoPayPeriods: template.autoPayPeriods }
              : {}),
            ...(variesOn ? { amountVaries: true } : {}),
          };
          const fresh = TransactionActionsService.createRecurringTemplate(
            {
              description: formData.description,
              amount: formData.amount,
              category: formData.category,
              type: formData.type,
              frequency: formData.frequency,
              ...(formData.frequency === "semimonthly" ? { semiDays } : {}),
              date: formData.date,
              ...paymentField,
              endDate: undefined,
            },
            user.uid
          );
          const result =
            await TransactionBusinessService.createNewRecurringTransaction(
              withAutoPay(
                { ...fresh, ...history },
                !!formData.autoPay,
                Date.now()
              )
            );
          if (!result.success) {
            Alert.alert(t("common.error"), t("errors.server_error"));
            return;
          }
          try {
            const ended = stoppedBefore(template, transaction);
            await (ended ? saveTemplate(ended) : removeTemplate(template));
          } catch (error) {
            // The old one could not be ended: take the new one back out
            // rather than count both.
            const newId = result.data?.recurringTransactionId;
            if (newId) await removeTemplate({ id: newId }).catch(() => {});
            await refreshRecurringTransactions().catch(() => {});
            Alert.alert(t("common.error"), t("errors.server_error"));
            return;
          }
          await Promise.all([
            refreshTransactions(),
            refreshRecurringTransactions(),
          ]);
          remindAgain();
          successFeedback();
          closeForm();
        } else if (template) {
          // Part of a repeating series.
          const values = {
            name: formData.description,
            amount,
            category: formData.category,
          };
          const next = formData.isRecurring
            ? // Still repeating: the change applies from this month on.
              editedFrom(
                template,
                occurrenceYear,
                occurrenceMonth,
                { ...values, type: formData.type as "income" | "expense" },
                !seriesContinues,
                transaction.occurrenceKey
              )
            : // Switched off: this one keeps the edit, later ones stop.
              withMonthValues(
                stoppedAfter(template, transaction),
                slotKeyOf(template, transaction),
                values
              );

          if (!isOccurrence(transaction)) {
            // This month was also saved as an entry of its own.
            const updatedTransaction = {
              ...transaction,
              description: formData.description,
              amount,
              category: formData.category,
              type: formData.type as "income" | "expense",
              updatedAt: Date.now(),
              ...noteField,
              ...paymentField,
            };
            updateDataOptimistically({
              transactions: (current) =>
                current.map((item) =>
                  item.id === transaction.id ? updatedTransaction : item
                ),
            });
            await updateTransaction(updatedTransaction);
          }
          // Autopay switched here applies from today on: what was
          // already counted, or missed, before today stays as it was.
          // Another day picked: the bill moves to that day every month.
          const moved =
            new Date(formData.date).getDate() !== occurrenceDate.getDate()
              ? withDueDay(
                  next,
                  new Date(formData.date).getDate(),
                  occurrenceYear,
                  occurrenceMonth
                )
              : next;
          // A change of debit/credit applies from today on: charges already
          // made keep the label they had.
          const labelled =
            formData.type === "expense"
              ? withPaymentType(moved, formData.paymentType, Date.now())
              : moved;
          await saveTemplate({
            ...withAutoPay(labelled, !!formData.autoPay, Date.now()),
            // Off is written as a removal.
            amountVaries: variesOn ? true : null,
          });
          remindAgain();

          successFeedback();
          closeForm();
        } else if (formData.isRecurring) {
          // A one-off entry that should now repeat.
          const template = TransactionActionsService.createRecurringTemplate(
            {
              description: formData.description,
              amount: formData.amount,
              category: formData.category,
              type: formData.type,
              frequency: formData.frequency,
              ...(formData.frequency === "semimonthly" ? { semiDays } : {}),
              date: formData.date,
              ...paymentField,
              ...autoPayField,
              endDate: undefined, // No end date for simplicity
            },
            user.uid
          );

          // The entry is kept, as the series' first payment: it was paid
          // (or received), and that stays so. Deleting it would put the
          // money back and show the bill as still to pay.
          const result =
            await TransactionBusinessService.createNewRecurringTransaction(
              variesOn ? ({ ...template, amountVaries: true } as typeof template) : template
            );

          if (result.success) {
            const newId = result.data?.recurringTransactionId;
            const linked = {
              ...transaction,
              description: formData.description,
              amount: parseFloat(removeCommas(formData.amount)),
              category: formData.category,
              type: formData.type as "income" | "expense",
              date: atNoon(formData.date),
              localDate: localDayKey(formData.date),
              updatedAt: Date.now(),
              ...noteField,
              ...paymentField,
              recurringTransactionId: newId,
              // A series by days knows its payments by day: its own day for
              // one every week or two; for twice a month, the first of its
              // two days from this one on (so it settles that payday rather
              // than being counted beside both).
              ...(isByDays(template)
                ? {
                    occurrenceKey:
                      semiKeyFrom(template, atNoon(formData.date)) ??
                      dayKeyOf(atNoon(formData.date)),
                  }
                : {}),
            };
            updateDataOptimistically({
              transactions: (current) =>
                current.map((item) =>
                  item.id === transaction.id ? linked : item
                ),
            });
            await updateTransaction({ ...linked, userId: user.uid });

            // Refresh DataContext to update other screens and ensure consistency
            await Promise.all([
              refreshTransactions(),
              refreshRecurringTransactions(),
            ]);
            remindAgain();
            successFeedback();
            closeForm();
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
            date: atNoon(formData.date),
            // The day picked is the day it belongs to (MR-59).
            localDate: localDayKey(formData.date),
            updatedAt: Date.now(),
            ...noteField,
            ...paymentField,
            ...refundField,
          };
          // Linked to a bill when it was opened (an Apple Pay purchase, D10).
          if (linkOnOpen.current && !updatedTransaction.recurringTransactionId) {
            Object.assign(updatedTransaction, linkOnOpen.current);
          }
          // A payment moved into another month no longer settles the bill
          // of the month it was made for. Left linked, it would mark the new
          // month paid while the old month went back to unpaid, counting the
          // bill twice. It becomes an ordinary entry instead. One that names
          // the occurrence it pays (D10) keeps paying it while it stays
          // within a month of it, as payments made late or early do.
          const before = new Date(transaction.date);
          const after = new Date(updatedTransaction.date);
          const named = paidForOf(transaction);
          const namedMonth = named
            ? Number(named.slice(0, 4)) * 12 + Number(named.slice(5, 7)) - 1
            : null;
          const keepsLink =
            namedMonth !== null &&
            Math.abs(after.getFullYear() * 12 + after.getMonth() - namedMonth) <= 1;
          if (
            updatedTransaction.recurringTransactionId &&
            (before.getFullYear() !== after.getFullYear() ||
              before.getMonth() !== after.getMonth()) &&
            !keepsLink
          ) {
            delete updatedTransaction.recurringTransactionId;
            delete updatedTransaction.occurrenceKey;
            delete (updatedTransaction as any).paidFor;
            delete (updatedTransaction as any).paidRest;
            delete updatedTransaction.paidByCheck;
          }
          // README §8.5 P-2: a tick whose day is changed here says when the
          // money really moved (`actualDay`), kept apart from the day it was
          // scheduled for and the moment it was confirmed. Unlinked, it is an
          // ordinary entry dated by its own day.
          if (!updatedTransaction.recurringTransactionId) {
            delete (updatedTransaction as any).actualDay;
          } else if (isTick && localDayKey(updatedTransaction.date) !== localDayKey(atNoon(Number(transaction.date)))) {
            (updatedTransaction as any).actualDay = localDayKey(updatedTransaction.date);
          }
          // The D7 answer given when it was opened (see below).
          if (balanceAnswer.current !== null) {
            (updatedTransaction as any).inBalance = balanceAnswer.current;
          }

          // An Apple Pay purchase has now been looked at. A category put
          // right for it is remembered for that merchant (by its own
          // importer), so the next one there gets it with no AI.
          delete (updatedTransaction as any).unconfirmed;
          if (
            (transaction as any).source === "applePay" &&
            (transaction as any).merchantKey &&
            transaction.userId === user.uid &&
            updatedTransaction.category !== transaction.category
          ) {
            learnMerchantCategory(user.uid, (transaction as any).merchantKey, updatedTransaction.category).catch(() => {});
          }

          // Optimistic update
          updateDataOptimistically({
            transactions: (current) =>
              current.map((item) =>
                item.id === transaction.id ? updatedTransaction : item
              ),
          });

          // Update in database
          await updateTransaction(updatedTransaction);

          // A payment of a repeating item (a ticked bill, a paycheck that
          // arrived) was changed. The change is saved on this one; ask
          // whether the ones after it should follow.
          const series = updatedTransaction.recurringTransactionId
            ? findTemplate(updatedTransaction)
            : undefined;
          const changes: {
            name?: string;
            amount?: number;
            category?: string;
          } = {};
          if (updatedTransaction.description !== transaction.description) {
            changes.name = updatedTransaction.description;
          }
          // Compared in the currency's own unit (3 decimals for KWD: MR-53).
          if (
            toCents(updatedTransaction.amount) !==
            toCents(Number(transaction.amount) || 0)
          ) {
            changes.amount = updatedTransaction.amount;
          }
          if (updatedTransaction.category !== transaction.category) {
            changes.category = updatedTransaction.category;
          }

          successFeedback();
          if (
            series &&
            Object.keys(changes).length > 0 &&
            continuesPast(series, transaction)
          ) {
            const byDays = isByDays(series);
            Alert.alert(
              updatedTransaction.description,
              t("home.change_later_question"),
              [
                {
                  text: byDays
                    ? t("home.delete_this_one")
                    : t("home.delete_this_month"),
                  onPress: () => closeForm(),
                },
                {
                  text: byDays
                    ? t("home.delete_later")
                    : t("home.delete_future"),
                  onPress: () => {
                    saveTemplate(
                      editedFromPayment(series, transaction, changes)
                    ).catch((error) => {
                      console.error("Error updating series:", error);
                      Alert.alert(t("common.error"), t("errors.server_error"));
                    });
                    closeForm();
                  },
                },
              ],
              { cancelable: false }
            );
          } else {
            closeForm();
          }
        }
      } else if (formData.isRecurring) {
        // Use business service to create new recurring transaction
        const finalFrequency = formData.frequency;

        const template = TransactionActionsService.createRecurringTemplate(
          {
            description: formData.description,
            amount: formData.amount,
            category: formData.category,
            type: formData.type,
            frequency: finalFrequency,
            ...(finalFrequency === "semimonthly" ? { semiDays } : {}),
            date: formData.date,
            ...paymentField,
            ...autoPayField,
            endDate: undefined, // No end date for simplicity
          },
          user.uid
        );

        const result =
          await TransactionBusinessService.createNewRecurringTransaction(
            variesOn ? ({ ...template, amountVaries: true } as typeof template) : template
          );

        if (result.success) {
          // Refresh both to ensure the newly created transaction appears
          await Promise.all([
            refreshTransactions(),
            refreshRecurringTransactions(),
          ]);

          // If this month's payment was already logged before the repeating
          // item existed, link it, so the month does not count both.
          const newId = result.data?.recurringTransactionId;
          const existing = newId
            ? findEntryForBill(getTransactions(), {
                name: template.name,
                amount: template.amount,
                type: template.type,
                startDate: template.startDate,
                everyDays: template.everyDays,
                semiDays: (template as any).semiDays,
              })
            : undefined;
          if (existing) {
            const linked = { ...existing, recurringTransactionId: newId };
            updateDataOptimistically({
              transactions: (current) =>
                current.map((item) => (item.id === existing.id ? linked : item)),
            });
            await updateTransaction({ ...linked, userId: user.uid });
          }

          successFeedback();
          closeForm();
        } else {
          Alert.alert("Error", result.message);
        }
      } else {
        // Create transaction (regular or recurring)
        // An entry that is one of the repeating items (a bill being paid, a
        // paycheck arriving) settles that occurrence instead of being
        // counted on top of it (D10): linked at once only when exactly one
        // fits on name, amount and date; otherwise asked, "Is this Rent for
        // December?". A description left blank is not used for matching.
        // The entry keeps its own date (a payment for last month's or next
        // month's occurrence counts on the day it was made) and names the
        // occurrence it pays.
        const entryDate = atNoon(formData.date);
        const shownAmount = formatCurrency(parseFloat(removeCommas(formData.amount)));
        // A refund is money back, never pay or a bill: not matched.
        const match = isRefundEntry ? null : await billLinkFor(
          recurringTransactions,
          getTransactions(),
          {
            description: formState.description.trim(),
            amount: parseFloat(removeCommas(formData.amount)),
            type: formData.type as "income" | "expense",
            date: entryDate,
            madeAt: Date.now(),
          },
          (candidate) =>
            askIsThisBill(
              t,
              i18n.language,
              candidate.template.name || formData.description,
              occurrenceDateOf(candidate),
              `${formData.description} · ${shownAmount}`
            )
        );
        const bill = match?.template;
        // Paid in another month than the one it is for (rent due on the 1st
        // paid on the 30th, or last month's paid late): said in the toast.
        const paidForOther =
          match && dayKeyOf(entryDate).slice(0, 7) !== match.paidFor.slice(0, 7)
            ? occurrenceDateOf(match)
            : null;
        const newTransaction = {
          id: Date.now().toString(),
          ...linkFields(match),
          description: formData.description,
          amount: parseFloat(removeCommas(formData.amount)),
          category: formData.category,
          type: formData.type as "income" | "expense",
          date: entryDate,
          userId: user.uid,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          isManual: true, // Mark as manual transaction for matching
          ...noteField,
          ...paymentField,
          // Paying a bill: its own way of paying, unless another was picked.
          ...(bill && !paymentChosen && bill.paymentType && formData.type === "expense"
            ? { paymentType: bill.paymentType }
            : {}),
          ...(isRefundEntry ? { refund: true } : {}),
          // Round 3 (P-3, Q-A, P-7): marked when it may be the same payment
          // typed again, or an Apple Pay purchase typed too; asked when opened.
          ...(match || isRefundEntry
            ? {}
            : duplicateFieldsOf(recurringTransactions, getTransactions(), {
                description: formData.description,
                amount: parseFloat(removeCommas(formData.amount)),
                type: formData.type,
                date: entryDate,
                createdAt: Date.now(),
              })),
        };

        // A credit card paid from the bank, entered as spending: it is a
        // payment to the card, not spending (the purchases were counted when
        // they were made), so it is saved as one and never counted twice.
        // The category may be in any language (see utils/categoryNames).
        // Ordered by when it is entered, so a correction of what is owed
        // made earlier the same day comes before it.
        const cardPayment =
          !bill &&
          newTransaction.type === "expense" &&
          isCreditCardCategory(newTransaction.category) &&
          // Credit as a habit (the usual way of paying) does not keep it a
          // purchase: only Credit picked here for this entry does.
          ((newTransaction as any).paymentType !== "credit" || !paymentChosen) &&
          cardOwed(getTransactions(), recurringTransactions, new Date()).inUse;
        const made: any = cardPayment
          ? cardEntry("paid", newTransaction.amount, new Date(), user.uid, new Date(newTransaction.date))
          : newTransaction;
        // D21: a card payment above what the app knew was owed is asked
        // about once (a credit on the card, or older debt); not answered,
        // the extra is a credit on the card.
        const answered = await withCardExcessAnswer(
          made,
          [...getTransactions(), made],
          recurringTransactions,
          new Date(),
          (extra) => askCardExcess(t, formatCurrency(extra), extra)
        );
        // D7: made after a balance was given but dated before it: was it
        // already in that balance?
        const toSave: any = await withBalanceAnswer(answered, getTransactions(), (givenAt) =>
          askInBalance(t, i18n.language, givenAt, `${formData.description} · ${shownAmount}`)
        );
        const unseen =
          cardPayment &&
          showsUnseenDebt(getTransactions(), [...getTransactions(), toSave], recurringTransactions, toSave, new Date());

        // Kept on the phone first and sent from there, as a quick add is:
        // the sheet closes at once, and closing the app or losing signal
        // now cannot lose the entry (see services/outbox).
        const uid = user.uid;
        const { outboxId, stored } = queuePending(uid, toSave);
        const waitingId = tempIdOf(outboxId);
        updateDataOptimistically({
          transactions: (current) => [
            ...current,
            { ...toSave, id: waitingId },
          ],
        });
        sendPending(
          uid,
          { outboxId, tx: toSave },
          { save: saveTransaction, remove: removeTransaction },
          stored
        )
          .then((savedId) =>
            updateDataOptimistically({
              // Swap only the id: the row may have been edited meanwhile.
              transactions: (current) =>
                savedId
                  ? current.map((item) =>
                      item.id === waitingId ? { ...item, id: savedId } : item
                    )
                  : current.filter((item) => item.id !== waitingId),
            })
          )
          .catch(() => {
            // Not lost: it stays in the list and in the outbox, and is sent
            // again when the app is next opened or returned to.
            showToast({ message: t("quick.kept_on_phone"), kind: "offline" });
          });
        if (unseen) {
          askForBalance(t);
        } else if (cardPayment) {
          showToast({ message: t("home.card_saved_as_payment") });
        } else if (bill) {
          showToast({
            message: paidForOther
              ? t("home.marked_paid_for", {
                  name: bill.name || formData.description,
                  month: new Date(paidForOther).toLocaleDateString(
                    i18n.language,
                    { month: "long" }
                  ),
                })
              : t("home.marked_paid", {
                  name: bill.name || formData.description,
                }),
          });
        }

        remindAgain();
        successFeedback();
        closeForm();
      }
    } catch (error) {
      console.error("Error saving transaction:", error);
      Alert.alert("Error", t("add_transaction.error_failed_to_save"));

      // Revert optimistic update on error
      if (tempId) {
        const failed = tempId;
        updateDataOptimistically({
          transactions: (current) =>
            current.filter((item) => item.id !== failed),
        });
      }
    } finally {
      if (!closing) savingRef.current = false;
      setLoading(false);
    }
  };

  const handleStopRepeating = () => {
    if (!template) return;
    Alert.alert(
      t("add_transaction.stop_future_confirmation"),
      seriesPeriod
        ? t("home.stop_repeating_message_one")
        : t("home.stop_repeating_message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("home.stop_repeating"),
          style: "destructive",
          onPress: async () => {
            try {
              if (!transaction) return;
              await saveTemplate(stoppedAfter(template, transaction));
              successFeedback();
              navigation.goBack();
            } catch (error) {
              console.error("Error stopping repeating item:", error);
              Alert.alert(
                t("common.error"),
                t("add_transaction.error_failed_to_stop_future")
              );
            }
          },
        },
      ]
    );
  };

  const handleDelete = () => {
    if (transaction) deleteTransaction(transaction, () => navigation.goBack());
  };

  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const isIncome = formData.type === "income";
  const accent = isIncome ? colors.success : colors.primary;
  // Switches follow the kind of entry, like the toggle at the top: red
  // for money going out, green for money coming in.
  const switchOn = isIncome ? colors.success : colors.error;
  const canSave = parseFloat(removeCommas(formData.amount)) > 0 && !loading;

  // One way to save at a time: the big button at the bottom, or, while the
  // keyboard is up and covers it, "Add" (or "Save", for a change) in the
  // navigation bar.
  const [keyboardUp, setKeyboardUp] = useState(Keyboard.isVisible());
  useEffect(() => {
    const showing = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hiding = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const shown = Keyboard.addListener(showing, () => setKeyboardUp(true));
    const hidden = Keyboard.addListener(hiding, () => setKeyboardUp(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: keyboardUp
        ? () => (
            <HeaderButton
              label={t(editMode ? "common.save" : "common.add")}
              disabled={!canSave}
              onPress={() => saveRef.current()}
            />
          )
        : () => null,
    });
  }, [navigation, canSave, editMode, keyboardUp, t]);

  // A repeating item's day is chosen within the month being looked at.
  const dayLimits = {
    minimumDate: new Date(occurrenceYear, occurrenceMonth, 1),
    maximumDate: new Date(occurrenceYear, occurrenceMonth + 1, 0, 23, 59),
  };
  const setDate = (date?: Date) => {
    if (date) setFormData((prev) => ({ ...prev, date: date.getTime() }));
  };
  // iPhone: the calendar opens inside the form, under the date, on a tap,
  // and closes as soon as a day is picked (nothing pops up over the sheet).
  const [pickingDate, setPickingDate] = useState(false);

  // An Apple Pay purchase opened here has been looked at: its "check this"
  // dot on Spent goes, whether or not anything is changed.
  //
  // D7: an entry that reached the budget after a balance was given but is
  // dated before it (an Apple Pay purchase added late, a partner's entry
  // that synced later, or one whose question was dismissed) is asked about
  // when it is opened, once: "Was this already in the balance you gave on
  // <date>?". Until then the cautious reading holds.
  useEffect(() => {
    const opened: any = editMode ? transaction : null;
    if (!opened || !user?.uid || isOccurrence(opened) || String(opened.id || "").startsWith("temp-")) return;
    // Once, even if the effect runs twice.
    if (askedOnOpen.current) return;
    askedOnOpen.current = true;
    const unseen = opened.source === "applePay" && opened.unconfirmed === true;
    const about = `${opened.description || opened.category} · ${formatCurrency(Number(opened.amount) || 0)}`;
    // D10: an Apple Pay purchase added automatically may be a bill being
    // paid. Exactly one fitting occurrence was linked when it came (see
    // ImportLinker); otherwise it is asked here, once: "Is this Rent for
    // December?". It keeps its own date.
    // Round 3 (Q-A, P-3, P-7): marked a possible duplicate when it was
    // saved: asked here, once ("Is this the same one?"). Same one: a payment
    // of that occurrence (D11 with the other), or counted with the Apple Pay
    // purchase. Different: an ordinary entry, linked as D10 says. Dismissed:
    // nothing stored, the marker stays.
    // A pay typed again more than once is asked against the pay as it
    // counts now (the amount kept so far), not the first amount ticked.
    const asked = isPendingDuplicate(opened) ? getTransactions().find((item: any) => String(item.id) === String(opened.dupOf)) : null;
    const other = asked ? payAsItCounts(getTransactions(), opened, asked) : null;
    const dupAsked: Promise<any> = other
      ? askDuplicate(t, duplicateQuestionOf(t, i18n.language, opened, other, user.uid, formatCurrency)).then(async (answer) => {
          if (!answer) return opened;
          const next = withDuplicateAnswer(opened, answer, other, Date.now());
          // The user's decision of 2026-12-23: the same pay, another amount:
          // "Which amount is right?" (D11's question). Dismissed: the cautious
          // (smaller) amount counts and the choice can be made later.
          if (!needsAmountChoice(next, other)) return next;
          const index = await askWhichAmount(t, opened.description || "", [formatCurrency(Number(other.amount) || 0), formatCurrency(Number(opened.amount) || 0)]);
          return index === null ? next : withDupKeep(next, index === 1 ? "this" : "other", Date.now());
        })
      : Promise.resolve(opened);
    const linked = dupAsked.then((start: any) => {
      if (start?.dupAnswer === "same") return start;
      // The user's decision of 2026-12-23: pay answered "No, a separate pay"
      // counts at its own moment, never linked ahead to a later occurrence.
      if (start !== opened && start?.dupAnswer === "different" && start?.dupKind === "tick" && start?.type === "income") return start;
      return isUnlinkedImport(start) || (start !== opened && start?.dupAnswer === "different" && !start.recurringTransactionId)
      ? billLinkFor(
          recurringTransactions,
          getTransactions().filter((item: any) => item.id !== opened.id),
          {
            description: start.description || "",
            amount: Number(start.amount) || 0,
            type: start.type === "income" ? "income" : "expense",
            date: Number(start.date) || 0,
            notDupOf: start.notDupOf,
            madeAt: Number(start.createdAt) || undefined,
          },
          (candidate) =>
            askIsThisBill(t, i18n.language, candidate.template.name || opened.description, occurrenceDateOf(candidate), about)
        ).then((match) => (match ? { ...start, ...linkFields(match) } : start))
      : start;
    });
    linked
      .then((withLink: any) => {
        if (withLink !== opened) {
          // Linked now: an edit then saved keeps the link.
          const { recurringTransactionId, paidFor, occurrenceKey } = withLink;
          linkOnOpen.current = { recurringTransactionId, paidFor, ...(occurrenceKey ? { occurrenceKey } : {}) };
        }
        return withBalanceAnswer(withLink, getTransactions(), (givenAt) => askInBalance(t, i18n.language, givenAt, about));
      })
      .then((answered: any) => {
        if (typeof answered.inBalance === "boolean" && answered.inBalance !== opened.inBalance) {
          balanceAnswer.current = answered.inBalance;
        }
        if (answered !== opened && answered.dupAnswer && answered.recurringTransactionId) {
          const { recurringTransactionId, paidFor, occurrenceKey } = answered;
          linkOnOpen.current = { recurringTransactionId, paidFor, ...(occurrenceKey ? { occurrenceKey } : {}) };
        }
        if (!unseen && answered === opened) return;
        const { unconfirmed: _seen, ...looked } = answered;
        updateDataOptimistically({
          transactions: (current) =>
            current.map((item) => (item.id === opened.id ? looked : item)),
        });
        updateTransaction(looked).catch(() => {});
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Round 4 decision 1 (the user's, 2026-12-24): a duplicate answer can be
  // reviewed and corrected ("Change", round3-design §1.5). It asks the same
  // question again, against the record as it counts now, and for the same
  // pay with another amount "Which amount is right?" again; dismissed, the
  // stored answer stays as it was.
  const storedDup = editMode && transaction ? getTransactions().find((item: any) => String(item.id) === String(transaction.id)) ?? transaction : null;
  const dupAnswered = !!storedDup?.dupOf && (storedDup.dupAnswer === "same" || storedDup.dupAnswer === "different");
  const changeDuplicate = async () => {
    const opened: any = getTransactions().find((item: any) => String(item.id) === String(transaction?.id));
    if (!opened || !user?.uid) return;
    const asked = getTransactions().find((item: any) => String(item.id) === String(opened.dupOf));
    if (!asked) return;
    const other = payAsItCounts(getTransactions(), opened, asked);
    const answer = await askDuplicate(t, duplicateQuestionOf(t, i18n.language, opened, other, user.uid, formatCurrency));
    if (!answer) return;
    const { dupKeep: _keep, dupKeptAt: _keptAt, ...unkept } = opened;
    let next: any = withDuplicateAnswer(unkept, answer, other, Date.now());
    if (needsAmountChoice(next, other)) {
      const index = await askWhichAmount(t, opened.description || "", [formatCurrency(Number(other.amount) || 0), formatCurrency(Number(opened.amount) || 0)]);
      next =
        index !== null
          ? withDupKeep(next, index === 1 ? "this" : "other", Date.now())
          : opened.dupKeep !== undefined
          ? { ...next, dupKeep: opened.dupKeep, dupKeptAt: opened.dupKeptAt }
          : next;
    }
    updateDataOptimistically({
      transactions: (current) => current.map((item) => (item.id === opened.id ? next : item)),
    });
    updateTransaction(next).catch(() => Alert.alert(t("common.error"), t("errors.server_error")));
  };
  // Android: the Repeats choices, open in the form (see the Repeats row).
  const [choosingRepeat, setChoosingRepeat] = useState(false);

  // Each row of the form starts with a small icon, as in Settings, so the
  // form can be read at a glance.
  const rowIcon = (name: keyof typeof Ionicons.glyphMap, color: string = colors.textSecondary) => (
    <Ionicons name={name} size={20} color={color} style={styles.rowIcon} />
  );
  // The day in words when it is close: "Today", "Yesterday", else "Mar 4"
  // (with the year when it is another year).
  const dayText = (() => {
    const day = new Date(formData.date);
    const now = new Date();
    const sameDay = (a: Date, b: Date) =>
      a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (sameDay(day, now)) return t("home.today");
    if (sameDay(day, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return t("home.yesterday");
    return day.toLocaleDateString(i18n.language, {
      month: "short",
      day: "numeric",
      ...(day.getFullYear() !== now.getFullYear() ? { year: "numeric" as const } : {}),
    });
  })();
  const shownCategory =
    formData.category ||
    (isIncome ? t("add_transaction.income_categories.other_income") : t("categories.other_expenses"));
  const lookOf = (name: string) =>
    isIncome ? { icon: "cash-outline" as const, color: colors.success } : categoryVisual(name, t);

  const title = editMode
    ? isIncome
      ? t("add_transaction.edit_income")
      : t("add_transaction.edit_expense")
    : isIncome
    ? t("add_transaction.add_income")
    : t("add_transaction.add_expense");

  return (
    <KeyboardAwareScrollView
      ref={scrollRef}
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
      showsVerticalScrollIndicator={false}
    >
      <StandardHeader title={title} />

      {/* Expense / Income */}
      {/* A repeating item, or a payment of one, keeps its kind: switching a
          bill to income would turn its earlier months into income too. */}
      <View
        style={[
          styles.segment,
          (!!template || isPayment) && { display: "none" },
        ]}
      >
        {(["expense", "income"] as const).map((type) => {
          const active = formData.type === type;
          return (
            <Pressable
              key={type}
              onPress={() => {
                if (active) return;
                tapFeedback();
                setFormData((prev) => ({
                  ...prev,
                  type,
                  category: "",
                  // A new entry takes the usual rhythm of its new kind.
                  ...(editMode ? {} : { frequency: type === "income" ? "biweekly" : "monthly" }),
                }));
              }}
              // Red for money going out, green for money coming in, so the
              // kind of entry is plain before a number is typed.
              style={[
                styles.segmentItem,
                active && {
                  backgroundColor:
                    type === "expense" ? colors.error : colors.success,
                },
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  // The dark theme's red and green are light shades, which
                  // need dark words on them to be readable.
                  active && { color: isDark ? "#15131f" : "#ffffff" },
                ]}
              >
                {t(`add_transaction.${type}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* How much: one clear field, laid out like the others. */}
      <View style={styles.amountCard}>
        <Text style={styles.amountLabel}>{t("add_transaction.amount")}</Text>
        <View style={styles.amountRow}>
          {!symbolAfter && (
            <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>
          )}
          <View style={styles.amountField}>
            {/* The empty-state "0" is drawn as ordinary text, centred in the
                same box as the typed number. The system placeholder sits too
                high at this size in the app typeface. */}
            {!amountText && (
              <View style={styles.amountPlaceholder} pointerEvents="none">
                <Text style={[styles.amount, { color: colors.textTertiary }]}>
                  0
                </Text>
              </View>
            )}
            <TextInput
              // Thousands grouped as they are typed ("1,234.50").
              value={showTyped(amountText)}
              onChangeText={(value) => changeAmount(unshowTyped(value, amountText))}
              keyboardType="decimal-pad"
              autoFocus={!editMode}
              accessibilityLabel={t("add_transaction.amount")}
              selectionColor={accent}
              style={[
                styles.amount,
                styles.amountInput,
                showTyped(amountText).length > 10 && { fontSize: 30 },
              ]}
            />
          </View>
          {symbolAfter && (
            <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>
          )}
        </View>
        {/* Adding up a receipt or splitting a bill, without leaving the
            field. Shown once there is a number to work with. */}
        {!!amountText && (
          <View style={styles.sumRow}>
            {(["+", "−", "×", "÷"] as const).map((sign) => (
              <Pressable
                key={sign}
                onPress={() => {
                  tapFeedback();
                  changeAmount(amountText + sign);
                }}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={sign}
                style={({ pressed }) => [
                  styles.sumKey,
                  pressed && { opacity: 0.5 },
                ]}
              >
                <Text style={styles.sumKeyText}>{sign}</Text>
              </Pressable>
            ))}
            {isSum(amountText) && !!formData.amount && (
              <Text style={styles.sumTotal} numberOfLines={1}>
                = {formatCurrency(Number(formData.amount))}
              </Text>
            )}
          </View>
        )}
      </View>

      <View style={styles.card}>
        <View style={[styles.row, styles.divider]}>
        {rowIcon("create-outline")}
        <TextInput
          value={formData.description}
          onChangeText={(value) =>
            setFormData((prev) => ({ ...prev, description: value }))
          }
          placeholder={t("add_transaction.description")}
          placeholderTextColor={colors.textTertiary}
          // A repeating item's name may be at most 100 long (see the
          // database rules); longer would never save.
          maxLength={100}
          returnKeyType="done"
          style={[styles.rowInput, styles.rowField]}
        />
        </View>

        {/* For an item that comes once a month, the day picked becomes its
            day every month, so the choice is kept inside this month. One
            that repeats every week or two keeps its days: they follow from
            when it started. */}
        {(!template || seriesPeriod === 0) && (
          <View style={[styles.row, styles.divider]}>
            {rowIcon("calendar-outline")}
            <Text style={[styles.rowLabel, { flex: 1 }]}>
              {isTick ? t(formData.type === "income" ? "tick.received_on" : "tick.paid_on") : t("add_transaction.date")}
            </Text>
            {Platform.OS === "ios" ? (
              <Pressable
                onPress={() => {
                  tapFeedback();
                  Keyboard.dismiss();
                  setPickingDate((now) => !now);
                }}
                accessibilityRole="button"
                accessibilityLabel={t("add_transaction.date")}
                style={({ pressed }) => [styles.datePill, pressed && { opacity: 0.6 }]}
              >
                <Text style={styles.datePillText}>{dayText}</Text>
              </Pressable>
            ) : (
              <Pressable
                hitSlop={8}
                onPress={() =>
                  DateTimePickerAndroid.open({
                    value: new Date(formData.date),
                    mode: "date",
                    ...(template ? dayLimits : {}),
                    onChange: (_, date) => setDate(date),
                  })
                }
              >
                <View style={styles.datePill}>
                  <Text style={styles.datePillText}>{dayText}</Text>
                </View>
              </Pressable>
            )}
          </View>
        )}
        {Platform.OS === "ios" && pickingDate && (!template || seriesPeriod === 0) && (
          <View style={styles.divider}>
            <DateTimePicker
              value={new Date(formData.date)}
              mode="date"
              display="inline"
              accentColor={accent}
              themeVariant={isDark ? "dark" : "light"}
              {...(template ? dayLimits : {})}
              onChange={(_, date) => {
                setDate(date);
                setPickingDate(false);
              }}
            />
          </View>
        )}

        {/* Repeats: one row and one menu, None first (not repeating), then
            how often. An existing series whose rhythm can't change here offers
            None or its own rhythm. Changing the rhythm of an existing bill
            starts the new one from this one on; what has passed stays as it
            was. */}
        {!isPayment && (() => {
          type Rhythm = "weekly" | "biweekly" | "semimonthly" | "monthly";
          const ownRhythm: Rhythm = seriesFrequency;
          const rhythms: Rhythm[] = canChangeRhythm
            ? ["weekly", "biweekly", "semimonthly", "monthly"]
            : [ownRhythm];
          const current: Rhythm = canChangeRhythm ? formData.frequency : ownRhythm;
          // A yearly or quarterly item keeps that rhythm (it can't be
          // changed here): it is named for what it is, not "Monthly".
          const longRhythm =
            template?.frequency === "yearly" || template?.frequency === "quarterly"
              ? t(`export.${template.frequency}`)
              : null;
          const nameOf = (rhythm: Rhythm) =>
            !canChangeRhythm && longRhythm ? longRhythm : t(`quick.repeats_${rhythm}`);
          const label = formData.isRecurring ? nameOf(current) : t("add_transaction.repeats_none");
          const labels = [t("add_transaction.repeats_none"), ...rhythms.map(nameOf)];
          const pick = (index: number) => {
            if (index === 0) {
              setFormData((prev) => ({ ...prev, isRecurring: false }));
              return;
            }
            const frequency = rhythms[index - 1];
            if (!frequency) return;
            setFormData((prev) => ({
              ...prev,
              isRecurring: true,
              ...(canChangeRhythm ? { frequency } : {}),
            }));
          };
          return (
            <>
            <Pressable
              onPress={() => {
                tapFeedback();
                Keyboard.dismiss();
                if (Platform.OS === "ios") {
                  ActionSheetIOS.showActionSheetWithOptions(
                    {
                      title: t("home.repeats"),
                      options: [...labels, t("common.cancel")],
                      cancelButtonIndex: labels.length,
                    },
                    (index) => {
                      if (index < labels.length) pick(index);
                    }
                  );
                } else {
                  // Android: an alert shows three buttons at most, so the
                  // choices open in the form instead.
                  setChoosingRepeat((open) => !open);
                }
              }}
              accessibilityRole="button"
              accessibilityLabel={`${t("home.repeats")}: ${label}`}
              style={({ pressed }) => [styles.row, styles.divider, pressed && { opacity: 0.6 }]}
            >
              {rowIcon("repeat")}
              <Text style={[styles.rowLabel, { flex: 1 }]}>{t("home.repeats")}</Text>
              <Text style={styles.frequencyValue}>{label}</Text>
              <Ionicons name="chevron-expand" size={16} color={colors.textTertiary} />
            </Pressable>
            {Platform.OS !== "ios" && choosingRepeat && (
              <View style={[styles.repeatChoices, styles.divider]}>
                {labels.map((text, index) => {
                  const on = index === 0 ? !formData.isRecurring : formData.isRecurring && rhythms[index - 1] === current;
                  return (
                    <Pressable
                      key={text}
                      onPress={() => {
                        tapFeedback();
                        pick(index);
                        setChoosingRepeat(false);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={[styles.repeatChoice, on && { backgroundColor: accent + "26", borderColor: accent }]}
                    >
                      <Text style={[styles.repeatChoiceText, { color: on ? accent : colors.textSecondary }]}>{text}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            </>
          );
        })()}

        {/* Twice a month: the two days it comes (the 15th and the last
            day to start with; 31 means the last day of a shorter month). */}
        {canChangeRhythm && !isPayment && formData.isRecurring && formData.frequency === "semimonthly" && (
          <View style={[styles.row, styles.divider]}>
            {rowIcon("calendar-number-outline")}
            <Text style={[styles.rowLabel, { flex: 1 }]}>{t("add_transaction.on_days")}</Text>
            {[0, 1].map((index) => (
              <TextInput
                key={index}
                value={semiText[index]}
                onChangeText={(text) => {
                  const clean = text.replace(/[^0-9]/g, "").slice(0, 2);
                  setSemiText((prev) => (index === 0 ? [clean, prev[1]] : [prev[0], clean]));
                }}
                keyboardType="number-pad"
                accessibilityLabel={t("add_transaction.on_days")}
                style={styles.dayInput}
              />
            ))}
          </View>
        )}

        {/* Autopay, for a repeating bill; direct deposit, for repeating
            income. Both mean it happens on its day by itself. */}
        {!isPayment && formData.isRecurring && (
          <View style={[styles.row, styles.divider]}>
            {rowIcon(isIncome ? "arrow-down-circle-outline" : "flash-outline")}
            <Text
              style={[styles.rowLabel, styles.switchLabel]}
              numberOfLines={2}
            >
              {t(isIncome ? "home.direct_deposit" : "home.autopay")}
            </Text>
            <Switch
              style={styles.switch}
              value={!!formData.autoPay}
              onValueChange={(value) => {
                tapFeedback();
                setFormData((prev) => ({ ...prev, autoPay: value }));
              }}
              trackColor={{ false: colors.border, true: switchOn }}
            />
          </View>
        )}

        {/* Amount varies, for a repeating bill (electricity): a payment of
            another amount settles it in full (D10). */}
        {!isPayment && formData.isRecurring && !isIncome && (
          <View style={[styles.row, styles.divider]}>
            {rowIcon("swap-vertical-outline")}
            <Text
              style={[styles.rowLabel, styles.switchLabel]}
              numberOfLines={2}
            >
              {t("add_transaction.amount_varies")}
            </Text>
            <Switch
              style={styles.switch}
              value={!!formData.amountVaries}
              onValueChange={(value) => {
                tapFeedback();
                setFormData((prev) => ({ ...prev, amountVaries: value }));
              }}
              trackColor={{ false: colors.border, true: switchOn }}
            />
          </View>
        )}

        {/* Paid with a debit or a credit card (or, for a refund, back to
            which). */}
        {(!isIncome || isRefundShown(formData.category)) && (
          <View style={[styles.row, styles.divider]}>
            {rowIcon("card-outline")}
            <Text style={[styles.rowLabel, { flex: 1 }]}>
              {t("home.paid_with")}
            </Text>
            <View style={styles.payment}>
              {(["debit", "credit"] as const).map((paymentType) => {
                const active = shownPayment === paymentType;
                return (
                  <Pressable
                    key={paymentType}
                    onPress={() => {
                      if (active) return;
                      tapFeedback();
                      setPaymentChosen(true);
                      setFormData((prev) => ({ ...prev, paymentType }));
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    // Picked: a soft tint of the entry's colour, readable on
                    // every theme.
                    style={[
                      styles.paymentItem,
                      active && { backgroundColor: accent + "26" },
                    ]}
                  >
                    <Text
                      style={[
                        styles.frequencyText,
                        active && { color: accent, fontWeight: "700" },
                      ]}
                      numberOfLines={1}
                    >
                      {t(`home.${paymentType}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {/* Category: filled in automatically, one tap to change. */}
        <Pressable
          onPress={() => {
            tapFeedback();
            // The choices open below, where the keyboard would cover them.
            if (!showCategories) Keyboard.dismiss();
            setShowCategories((value) => !value);
          }}
          accessibilityRole="button"
          accessibilityState={{ expanded: showCategories }}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
        >
          {rowIcon(lookOf(shownCategory).icon, lookOf(shownCategory).color)}
          <Text style={[styles.rowLabel, { flex: 1 }]}>{t("transactions.category")}</Text>
          <View style={styles.categoryValue}>
            <Text style={styles.rowValue} numberOfLines={1}>
              {shownCategory}
            </Text>
            <Ionicons
              name={showCategories ? "chevron-up" : "chevron-down"}
              size={16}
              color={colors.textTertiary}
            />
          </View>
        </Pressable>

        {canNote && (
          <View style={styles.noteRow}>
            {rowIcon("document-text-outline")}
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={t("add_transaction.note")}
              placeholderTextColor={colors.textTertiary}
              multiline
              maxLength={500}
              style={[styles.rowInput, styles.note]}
            />
          </View>
        )}
      </View>

      {showCategories && (
      <View
        style={styles.chips}
        // Brought into view as soon as they appear, with the category row
        // still showing above them: nobody should have to scroll to find
        // what they just asked for.
        onLayout={(event) => {
          const top = event.nativeEvent.layout.y;
          scrollRef.current?.scrollTo?.({
            y: Math.max(0, top - 150),
            animated: true,
          });
        }}
      >
        {categories.map((category, index) => {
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
                setShowCategories(false);
              }}
              onLongPress={
                isIncome || !budgetCategories[index]
                  ? undefined
                  : () => {
                      tapFeedback();
                      navigation.navigate("CategoryLimit", {
                        categoryId: budgetCategories[index].id,
                      });
                    }
              }
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [
                styles.chip,
                active && { backgroundColor: accent },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons
                name={lookOf(category).icon}
                size={16}
                color={active ? colors.buttonText : lookOf(category).color}
              />
              <Text
                style={[styles.chipText, active && { color: colors.buttonText }]}
              >
                {category}
              </Text>
            </Pressable>
          );
        })}
        {!isIncome && (
          <Pressable
            onPress={() => {
              tapFeedback();
              navigation.navigate("CategoryLimit");
            }}
            accessibilityLabel={t("budget.category_name")}
            style={[styles.chip, styles.newChip]}
          >
            <Ionicons name="add" size={18} color={colors.primary} />
          </Pressable>
        )}
      </View>
      )}
      {showCategories && !isIncome && (
        <Text style={styles.chipsHint}>{t("home.category_edit_hint")}</Text>
      )}

      <PressableScale
        haptic
        disabled={!canSave}
        onPress={handleSave}
        style={[
          styles.save,
          { backgroundColor: accent, opacity: canSave ? 1 : 0.4 },
        ]}
      >
        <Text style={styles.saveText} numberOfLines={1}>
          {/* What the button does, not an amount ("Save $12" would read
              as money being saved). */}
          {editMode
            ? t("add_transaction.save_changes")
            : t(isIncome ? "home.add_income" : "home.add_expense")}
        </Text>
      </PressableScale>

      {/* The less common actions, grouped like a settings list and kept
          clear of Save: stopping the series, and deleting. */}
      {editMode && !!transaction && (
        <View style={styles.actions}>
          {dupAnswered && (
            <Pressable
              onPress={changeDuplicate}
              accessibilityRole="button"
              style={({ pressed }) => [styles.action, styles.divider, pressed && { opacity: 0.5 }]}
            >
              <Ionicons name="copy-outline" size={22} color={colors.textSecondary} />
              <Text style={[styles.actionLabel, { color: colors.text }]}>
                {`${t("dup.marker")}: ${t(storedDup.dupAnswer === "same" ? "dup.same" : "dup.different")} · ${t("common.change")}`}
              </Text>
            </Pressable>
          )}
          {seriesContinues && (
            <Pressable
              onPress={handleStopRepeating}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.action,
                styles.divider,
                pressed && { opacity: 0.5 },
              ]}
            >
              <Ionicons
                name="pause-circle-outline"
                size={22}
                color={colors.textSecondary}
              />
              <Text style={[styles.actionLabel, { color: colors.text }]}>
                {t("home.stop_repeating")}
              </Text>
            </Pressable>
          )}
          {/* The same thing bought again: a new entry for today, filled in
              from this one and ready to save or adjust. */}
          {!transaction.recurringTransactionId &&
            !isOccurrence(transaction) && (
              <Pressable
                onPress={() =>
                  // Inside the sheet, replace keeps the parameters the
                  // sheet was opened with (the entry being edited): each is
                  // cleared, so this is a new entry, not the old one again.
                  navigation.replace("AddTransaction", {
                    editMode: undefined,
                    transaction: undefined,
                    repeats: undefined,
                    selectedMonth: undefined,
                    type: transaction.type,
                    description: transaction.description || "",
                    amount: String(transaction.amount ?? ""),
                    category: transaction.category || "",
                  })
                }
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.action,
                  styles.divider,
                  pressed && { opacity: 0.5 },
                ]}
              >
                <Ionicons
                  name="copy-outline"
                  size={21}
                  color={colors.textSecondary}
                />
                <Text style={[styles.actionLabel, { color: colors.text }]}>
                  {t("add_transaction.add_again")}
                </Text>
              </Pressable>
            )}
          <Pressable
            onPress={handleDelete}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.action,
              pressed && { opacity: 0.5 },
            ]}
          >
            <Ionicons name="trash-outline" size={21} color={colors.error} />
            <Text style={[styles.actionLabel, { color: colors.error }]}>
              {t("common.delete")}
            </Text>
          </Pressable>
        </View>
      )}
    </KeyboardAwareScrollView>
  );
};

const makeStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    repeatChoices: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingVertical: 12 },
    repeatChoice: {
      paddingVertical: 7,
      paddingHorizontal: 14,
      borderRadius: 999,
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    repeatChoiceText: { fontSize: 15, fontWeight: "700" },
    content: { padding: 20, paddingBottom: 48 },
    segment: {
      flexDirection: "row",
      alignSelf: "center",
      backgroundColor: colors.surfaceSecondary,
      borderRadius: radius.pill,
      borderCurve: "continuous",
      padding: 3,
    },
    segmentItem: {
      paddingVertical: 8,
      paddingHorizontal: 22,
      borderRadius: radius.pill,
      borderCurve: "continuous",
    },
    payment: {
      flexDirection: "row",
      backgroundColor: colors.surfaceSecondary,
      borderRadius: radius.pill,
      borderCurve: "continuous",
      padding: 3,
    },
    paymentItem: {
      paddingVertical: 6,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderCurve: "continuous",
    },
    datePill: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.pill,
      borderCurve: "continuous",
      backgroundColor: colors.surfaceSecondary,
    },
    datePillText: { fontSize: 16, fontWeight: "600", color: colors.text },
    frequencyValue: { fontSize: 16, fontWeight: "600", color: colors.text, marginRight: 6 },
    dayInput: {
      width: 52,
      height: 40,
      marginLeft: 8,
      borderRadius: radius.pill,
      borderCurve: "continuous",
      textAlign: "center",
      fontSize: 17,
      fontWeight: "700",
      color: colors.text,
      backgroundColor: colors.surfaceSecondary,
    },
    frequencyText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    segmentText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    amountCard: {
      backgroundColor: colors.surface,
      borderRadius: 26,
      borderCurve: "continuous",
      paddingHorizontal: 18,
      paddingTop: 14,
      paddingBottom: 10,
      marginTop: 18,
      marginBottom: 14,
    },
    amountLabel: {
      fontSize: 13,
      fontWeight: "500",
      color: colors.textSecondary,
    },
    amountRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    // Same size as the number, quieter colour, so the two read as one figure.
    amountSymbol: {
      fontSize: 40,
      fontWeight: "700",
      color: colors.textTertiary,
    },
    amountField: { flex: 1, height: 60, justifyContent: "center" },
    amountPlaceholder: {
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      justifyContent: "center",
    },
    amountInput: { height: 60, paddingVertical: 0 },
    amount: {
      fontSize: 40,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 26,
      borderCurve: "continuous",
      paddingHorizontal: 18,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 56,
    },
    rowInput: { fontSize: 17, color: colors.text, paddingVertical: 0 },
    // A text field filling the rest of its row, tall enough to tap anywhere.
    rowField: { flex: 1, alignSelf: "stretch", minHeight: 56 },
    rowIcon: { width: 30 },
    noteRow: { flexDirection: "row", alignItems: "flex-start" },
    note: {
      flex: 1,
      minHeight: 56,
      paddingTop: 17,
      paddingBottom: 16,
      textAlignVertical: "top",
    },
    sumRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginTop: 6,
      marginBottom: 4,
    },
    sumKey: {
      width: 40,
      height: 32,
      borderRadius: radius.pill,
      borderCurve: "continuous",
      backgroundColor: colors.surfaceSecondary,
      alignItems: "center",
      justifyContent: "center",
    },
    sumKeyText: { fontSize: 17, fontWeight: "600", color: colors.textSecondary },
    sumTotal: {
      flex: 1,
      textAlign: "right",
      fontSize: 17,
      fontWeight: "700",
      color: colors.text,
    },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rowLabel: { fontSize: 17, color: colors.text },
    // The label takes the free width so the switch always sits flush right,
    // centred in the row, however long the translated text is.
    switchLabel: { flex: 1, marginRight: 12, paddingVertical: 12 },
    switch: { flexShrink: 0, alignSelf: "center" },
    categoryValue: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flexShrink: 1,
      maxWidth: "60%",
      marginLeft: 12,
    },
    rowValue: { fontSize: 17, fontWeight: "600", color: colors.primary },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 18 },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: colors.surface,
      borderRadius: radius.pill,
      borderCurve: "continuous",
      paddingHorizontal: 14,
      paddingVertical: 9,
    },
    newChip: { paddingHorizontal: 12 },
    chipsHint: {
      fontSize: 13,
      color: colors.textTertiary,
      marginTop: 10,
      marginLeft: 4,
    },
    chipText: { fontSize: 15, fontWeight: "600", color: colors.text },
    save: {
      marginTop: 26,
      borderRadius: radius.pill,
      borderCurve: "continuous",
      minHeight: 54,
      alignItems: "center",
      justifyContent: "center",
    },
    saveText: {
      fontSize: 17,
      fontWeight: "600",
      letterSpacing: 0.2,
      color: colors.buttonText,
    },
    actions: {
      marginTop: 28,
      backgroundColor: colors.surface,
      borderRadius: 26,
      borderCurve: "continuous",
      paddingHorizontal: 18,
    },
    action: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 52,
    },
    actionLabel: { fontSize: 17 },
  });
