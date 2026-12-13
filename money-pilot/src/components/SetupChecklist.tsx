import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { showToast } from "./Toast";
import { useAuth } from "../hooks/useAuth";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { successFeedback, tapFeedback } from "../utils/feedback";

type Stored = { state: "active" | "done"; billsDone?: boolean };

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

  const save = useCallback(
    (next: Stored) => {
      setStored(next);
      if (key) AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {});
    },
    [key]
  );

  // An empty budget starts the checklist; nothing else ever does.
  useEffect(() => {
    if (loaded && !stored && startedEmpty) save({ state: "active" });
  }, [loaded, stored, startedEmpty, save]);

  return {
    active: stored?.state === "active",
    billsDone: !!stored?.billsDone,
    markBillsDone: () => save({ state: "active", billsDone: true }),
    finish: () => save({ state: "done" }),
  };
};

export const SetupChecklist: React.FC<{
  navigation: any;
  selectedMonth: Date;
  hasPay: boolean;
  billCount: number;
  balanceSet: boolean;
  billsDone: boolean;
  onBillsDone: () => void;
  onFinish: () => void;
}> = ({
  navigation,
  selectedMonth,
  hasPay,
  billCount,
  balanceSet,
  billsDone,
  onBillsDone,
  onFinish,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = makeStyles(colors);
  const bills = billsDone;
  const all = hasPay && bills && balanceSet;

  // All three done: a moment of celebration, then the list is gone.
  useEffect(() => {
    if (!all) return;
    successFeedback();
    showToast({ message: t("onboarding.all_set") });
    onFinish();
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

  const steps = [
    {
      key: "pay",
      done: hasPay,
      title: t("onboarding.pay"),
      note: t("onboarding.pay_note"),
      onPress: () => add("income"),
    },
    {
      key: "bills",
      done: bills,
      title: t("onboarding.bills"),
      note:
        billCount > 0
          ? t("onboarding.bills_added", { count: billCount })
          : t("onboarding.bills_note"),
      onPress: () => add("expense"),
    },
    {
      key: "balance",
      done: balanceSet,
      title: t("onboarding.balance"),
      note: t("onboarding.balance_note"),
      onPress: () => {
        tapFeedback();
        navigation.navigate("CatchUp");
      },
    },
  ];
  // The next thing to do stands out; the rest wait their turn.
  const next = steps.find((step) => !step.done)?.key;

  return (
    <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.wrap}>
      {steps.map((step, index) => {
        const isNext = step.key === next;
        return (
          <View key={step.key}>
            <Pressable
              onPress={step.onPress}
              accessibilityRole="button"
              accessibilityState={{ checked: step.done }}
              style={({ pressed }) => [
                styles.step,
                index < steps.length - 1 && styles.divider,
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
                <Text style={styles.note} numberOfLines={2}>
                  {step.note}
                </Text>
              </View>
              {!step.done && (
                <Ionicons
                  name={step.key === "bills" && billCount > 0 ? "add" : "chevron-forward"}
                  size={18}
                  color={isNext ? colors.primary : colors.textTertiary}
                />
              )}
            </Pressable>
            {/* Bills can be several: added one by one, then "that's all". */}
            {step.key === "bills" && !bills && billCount > 0 && (
              <Pressable
                onPress={() => {
                  tapFeedback();
                  onBillsDone();
                }}
                hitSlop={6}
                accessibilityRole="button"
                style={styles.billsDone}
              >
                <Text style={styles.billsDoneText}>{t("onboarding.bills_done")}</Text>
              </Pressable>
            )}
          </View>
        );
      })}
      <Pressable onPress={onFinish} hitSlop={8} accessibilityRole="button" style={styles.skip}>
        <Text style={styles.skipText}>{t("onboarding.skip")}</Text>
      </Pressable>
    </Animated.View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: { marginHorizontal: 20, marginBottom: 16 },
    step: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 72, paddingVertical: 12 },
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
    billsDone: { alignSelf: "flex-start", marginLeft: 48, marginTop: -6, marginBottom: 10 },
    billsDoneText: { fontSize: 15, fontWeight: "700", color: colors.primary },
    skip: { alignItems: "center", paddingVertical: 14 },
    skipText: { fontSize: 14, color: colors.textSecondary },
  });
