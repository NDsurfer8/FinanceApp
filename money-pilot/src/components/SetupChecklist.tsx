import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { useCurrency } from "../contexts/CurrencyContext";
import { useAuth } from "../hooks/useAuth";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { successFeedback, tapFeedback } from "../utils/feedback";
import { PaidWith, savePaidWith } from "../utils/paidWith";

type Stored = {
  state: "active" | "done";
  payDone?: boolean;
  billsDone?: boolean;
  /** The bank balance was left for later ("Not now"). */
  balanceSkipped?: boolean;
  /** How everyday spending is usually paid, once answered. */
  paidWith?: PaidWith;
};

/**
 * Getting started, as three steps on Today: the pay, the bills, and what is
 * in the bank. Each opens a screen the app already has and ticks itself
 * once it is done. Shown only to a budget that started empty (someone who
 * already had a number never sees it) until all three are done or skipped.
 */
export const useSetupChecklist = (startedEmpty: boolean) => {
  const { user } = useAuth();
  const key = user?.uid ? `setupChecklist:${user.uid}` : null;
  const [stored, setStored] = useState<Stored | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!key) return;
    AsyncStorage.getItem(key)
      .then((text) => setStored(text ? JSON.parse(text) : null))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [key]);

  // Each change builds on the latest state, so two in a row (pay and bills
  // both finished by one tap) both stay.
  const save = useCallback(
    (change: (current: Stored | null) => Stored) => {
      setStored((current) => {
        const next = change(current);
        if (key) AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    [key]
  );

  // An empty budget starts the checklist; nothing else ever does.
  useEffect(() => {
    if (loaded && !stored && startedEmpty) save(() => ({ state: "active" }));
  }, [loaded, stored, startedEmpty, save]);

  return {
    active: stored?.state === "active",
    payDone: !!stored?.payDone,
    billsDone: !!stored?.billsDone,
    markPayDone: () => save((current) => ({ ...(current ?? {}), state: "active", payDone: true })),
    markBillsDone: () => save((current) => ({ ...(current ?? {}), state: "active", billsDone: true })),
    balanceSkipped: !!stored?.balanceSkipped,
    skipBalance: () => save((current) => ({ ...(current ?? {}), state: "active", balanceSkipped: true })),
    paidWith: stored?.paidWith ?? null,
    // Also the default for Quick add and the Add screen from now on.
    choosePaidWith: (value: PaidWith) => {
      savePaidWith(value);
      save((current) => ({ ...(current ?? {}), state: "active", paidWith: value }));
    },
    finish: () => save(() => ({ state: "done" })),
  };
};

export const SetupChecklist: React.FC<{
  navigation: any;
  selectedMonth: Date;
  /** Sources of pay added so far, each counted once. */
  payCount: number;
  /** Bills added so far, each counted once. */
  billCount: number;
  /** This month's pay and bills, as the month's own figures have them. */
  payTotal: number;
  billTotal: number;
  balanceSet: boolean;
  payDone: boolean;
  billsDone: boolean;
  paidWith: PaidWith | null;
  onPaidWith: (value: PaidWith) => void;
  onPayDone: () => void;
  onBillsDone: () => void;
  /** The bank balance is optional: "Not now" finishes that step. */
  balanceSkipped: boolean;
  onSkipBalance: () => void;
  onFinish: () => void;
  /** All the steps were done (not skipped): show the first number. */
  onComplete: () => void;
}> = ({
  navigation,
  selectedMonth,
  payCount,
  billCount,
  payTotal,
  billTotal,
  balanceSet,
  payDone,
  billsDone,
  paidWith,
  onPaidWith,
  onPayDone,
  onBillsDone,
  balanceSkipped,
  onSkipBalance,
  onFinish,
  onComplete,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { formatCurrency } = useCurrency();
  const styles = makeStyles(colors);
  // Debit or credit is a nicety, not a step to finish: it never holds the
  // list open (Debit stays the default when it is not answered).
  // The bank balance can be left for later: Update balance is always on
  // Today, and Today asks for it if the money looks short without it.
  const all = payDone && billsDone && (balanceSet || balanceSkipped);

  // All three done: the list is gone, and the first number is shown
  // being worked out (see FirstNumberScreen).
  useEffect(() => {
    if (!all) return;
    successFeedback();
    onFinish();
    onComplete();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all]);

  const add = (type: "income" | "expense") => {
    tapFeedback();
    navigation.navigate("AddTransaction", {
      type,
      repeats: true,
      selectedMonth: selectedMonth.getTime(),
    });
  };

  // Moving on to a later step finishes the ones before it that have
  // something in them: going to bills means the pay is all in.
  const finishEarlier = (step: "bills" | "balance") => {
    if (!payDone && payCount > 0) onPayDone();
    if (step === "balance" && !billsDone && billCount > 0) onBillsDone();
  };

  // Pay and bills work the same way: added one by one (a second job, a
  // partner's pay; rent, phone…), then "that's all".
  const steps: {
    key: string;
    done: boolean;
    title: string;
    note: string;
    onPress: () => void;
    count?: number;
    finishLabel?: string;
    onFinishStep?: () => void;
    /** Finishes the step with nothing added (no bills at all). */
    noneLabel?: string;
    /** Answered right here, with one tap, instead of on another screen. */
    choice?: boolean;
  }[] = [
    {
      key: "pay",
      done: payDone,
      title: t("onboarding.pay"),
      note: payCount > 0 ? t("onboarding.added", { count: payCount }) : t("onboarding.pay_note"),
      onPress: () => add("income"),
      count: payCount,
      finishLabel: t("onboarding.pay_done"),
      onFinishStep: onPayDone,
    },
    {
      key: "bills",
      done: billsDone,
      title: t("onboarding.bills"),
      note: billCount > 0 ? t("onboarding.added", { count: billCount }) : t("onboarding.bills_note"),
      onPress: () => {
        finishEarlier("bills");
        add("expense");
      },
      count: billCount,
      finishLabel: t("onboarding.bills_done"),
      onFinishStep: onBillsDone,
      noneLabel: t("onboarding.no_bills"),
    },
    {
      key: "paidWith",
      done: !!paidWith,
      title: t("onboarding.paid_with"),
      note: "",
      onPress: () => {},
      choice: true,
    },
    {
      key: "balance",
      done: balanceSet || balanceSkipped,
      title: t("onboarding.balance"),
      note: t("onboarding.balance_note"),
      onFinishStep: onSkipBalance,
      noneLabel: t("guest.not_now"),
      onPress: () => {
        tapFeedback();
        finishEarlier("balance");
        navigation.navigate("CatchUp");
      },
    },
  ];
  // The next thing to do stands out; the rest wait their turn.
  const next = steps.find((step) => !step.done)?.key;

  return (
    <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.wrap}>
      {/* What the month looks like so far: not just what was entered, but
          what it adds up to. */}
      {(payCount > 0 || billCount > 0) && (
        <View style={styles.summary}>
          <Text style={styles.summaryText}>
            {t("onboarding.summary", {
              income: formatCurrency(payTotal),
              bills: formatCurrency(billTotal),
            })}
          </Text>
        </View>
      )}
      {steps.map((step, index) => {
        const isNext = step.key === next;
        return (
          // The line under a step goes below everything that belongs to it,
          // its "that's all" link included.
          <View key={step.key} style={index < steps.length - 1 && styles.divider}>
            <Pressable
              onPress={step.onPress}
              disabled={step.choice}
              accessibilityRole={step.choice ? undefined : "button"}
              accessibilityState={{ checked: step.done }}
              style={({ pressed }) => [
                styles.step,
                // With a link under it, the row gives up its bottom room to it.
                !step.done && step.onFinishStep && ((step.count ?? 0) > 0 || !!step.noneLabel) && styles.stepWithLink,
                pressed && { opacity: 0.6 },
              ]}
            >
              <View
                style={[
                  styles.circle,
                  step.done && { backgroundColor: colors.success, borderColor: colors.success },
                  isNext && !step.done && { borderColor: colors.primary },
                ]}
              >
                {step.done ? (
                  <Ionicons name="checkmark" size={18} color={colors.buttonText} />
                ) : (
                  <Text style={[styles.number, isNext && { color: colors.primary }]}>
                    {index + 1}
                  </Text>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.title,
                    step.done && { color: colors.textSecondary },
                    isNext && { color: colors.text },
                  ]}
                >
                  {step.title}
                </Text>
                {!!step.note && (
                  <Text style={styles.note} numberOfLines={2}>
                    {step.note}
                  </Text>
                )}
              </View>
              {step.choice ? (
                <View style={styles.choices}>
                  {(["debit", "credit"] as PaidWith[]).map((option) => {
                    const on = paidWith === option;
                    return (
                      <Pressable
                        key={option}
                        onPress={() => {
                          tapFeedback();
                          onPaidWith(option);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        style={[styles.choice, on && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                      >
                        <Text style={[styles.choiceText, on && { color: colors.buttonText }]}>
                          {t(`home.${option}`)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : !step.done && (
                <Ionicons
                  name={(step.count ?? 0) > 0 ? "add" : "chevron-forward"}
                  size={18}
                  color={isNext ? colors.primary : colors.textTertiary}
                />
              )}
            </Pressable>
            {/* Once one is added: "that's all" finishes the step. Bills can
                also be finished with none at all. */}
            {!step.done && step.onFinishStep && ((step.count ?? 0) > 0 || !!step.noneLabel) && (
              <Pressable
                onPress={() => {
                  tapFeedback();
                  step.onFinishStep!();
                }}
                hitSlop={6}
                accessibilityRole="button"
                style={styles.finishStep}
              >
                <Text style={styles.finishStepText}>
                  {(step.count ?? 0) > 0 ? step.finishLabel : step.noneLabel}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </Animated.View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: { marginHorizontal: 20, marginBottom: 16 },
    summary: {
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: 14,
      backgroundColor: colors.surfaceSecondary,
      marginBottom: 4,
    },
    summaryText: { fontSize: 15, fontWeight: "700", color: colors.text, textAlign: "center" },
    step: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 72, paddingVertical: 12 },
    stepWithLink: { paddingBottom: 4 },
    divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    circle: {
      width: 34,
      height: 34,
      borderRadius: 17,
      borderWidth: 2,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    number: { fontSize: 15, fontWeight: "800", color: colors.textTertiary },
    title: { fontSize: 18, fontWeight: "700", color: colors.textSecondary },
    note: { fontSize: 14, color: colors.textSecondary, marginTop: 2 },
    // Lined up under the step's title (the circle is 34 wide, then 14 of gap).
    finishStep: { alignSelf: "flex-start", marginLeft: 48, paddingTop: 2, paddingBottom: 14 },
    finishStepText: { fontSize: 15, fontWeight: "700", color: colors.primary },
    choices: { flexDirection: "row", gap: 6 },
    choice: {
      minHeight: 36,
      paddingHorizontal: 12,
      borderRadius: 18,
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.border,
    },
    choiceText: { fontSize: 14, fontWeight: "700", color: colors.text },
  });
