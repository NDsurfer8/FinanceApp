import React, { useCallback, useEffect, useReducer } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { useAuth } from "../hooks/useAuth";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { PaidWith, savePaidWith } from "../utils/paidWith";
import { setupKeyOf } from "../services/localDataKeys";

type Stored = {
  state: "active" | "done";
  payDone?: boolean;
  billsDone?: boolean;
  /** The bank balance was left for later ("Not now"). */
  balanceSkipped?: boolean;
  /** The bank balance given on its slide: given again if pay or bills change. */
  balanceGiven?: number;
  /** How everyday spending is usually paid, once answered. */
  paidWith?: PaidWith;
};

// One copy of each person's setup state for the whole app, so Today and the
// setup slides (SetupScreen) always agree: a step finished on a slide is
// finished on Today too.
const cache = new Map<string, Stored | null>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

/**
 * After "Reset all data": setup has not been done for the empty budget, so
 * it opens again on Today. (The saved copy is removed with the rest; this
 * is the one held in memory.)
 */
export const forgetSetup = (uid: string) => {
  cache.set(setupKeyOf(uid), null);
  changed();
};

/**
 * Setup is over for this person: they joined someone else's budget, which
 * has its own pay and bills. Done here, not when "Joining someone's
 * budget?" is tapped, so backing out of the sharing screen without joining
 * returns to setup.
 */
export const finishSetupFor = (uid: string) => {
  const key = setupKeyOf(uid);
  const done: Stored = { state: "done" };
  cache.set(key, done);
  AsyncStorage.setItem(key, JSON.stringify(done)).catch(() => {});
  changed();
};

/**
 * Getting started: the pay, the bills, debit or credit, and what is in the
 * bank, one slide each (see SetupScreen). Only for a budget that started
 * empty (someone who already had a number never sees it), until it is done.
 */
export const useSetupChecklist = (startedEmpty: boolean) => {
  const { user } = useAuth();
  const key = user?.uid ? setupKeyOf(user.uid) : null;
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    listeners.add(redraw);
    return () => {
      listeners.delete(redraw);
    };
  }, []);

  useEffect(() => {
    if (!key || cache.has(key)) return;
    AsyncStorage.getItem(key)
      .then((text) => {
        if (!cache.has(key)) cache.set(key, text ? JSON.parse(text) : null);
      })
      .catch(() => {
        if (!cache.has(key)) cache.set(key, null);
      })
      .finally(changed);
  }, [key]);

  const loaded = !!key && cache.has(key);
  const stored = key ? cache.get(key) ?? null : null;

  // Each change builds on the latest state, so two in a row both stay.
  const save = useCallback(
    (change: (current: Stored | null) => Stored) => {
      if (!key) return;
      const next = change(cache.get(key) ?? null);
      cache.set(key, next);
      AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {});
      changed();
    },
    [key]
  );

  // An empty budget starts the setup; nothing else ever does.
  useEffect(() => {
    if (loaded && !stored && startedEmpty) save(() => ({ state: "active" }));
  }, [loaded, stored, startedEmpty, save]);

  return {
    loaded,
    active: stored?.state === "active",
    payDone: !!stored?.payDone,
    billsDone: !!stored?.billsDone,
    markPayDone: () => save((current) => ({ ...(current ?? {}), state: "active", payDone: true })),
    markBillsDone: () => save((current) => ({ ...(current ?? {}), state: "active", billsDone: true })),
    balanceSkipped: !!stored?.balanceSkipped,
    skipBalance: () => save((current) => ({ ...(current ?? {}), state: "active", balanceSkipped: true })),
    balanceGiven: typeof stored?.balanceGiven === "number" ? stored.balanceGiven : null,
    rememberBalance: (value: number) =>
      save((current) => ({ ...(current ?? {}), state: "active", balanceGiven: value })),
    paidWith: stored?.paidWith ?? null,
    // Also the default for Quick add and the Add screen from now on.
    choosePaidWith: (value: PaidWith) => {
      savePaidWith(value);
      save((current) => ({ ...(current ?? {}), state: "active", paidWith: value }));
    },
    finish: () => save(() => ({ state: "done" })),
  };
};

export type SetupStep = "pay" | "bills" | "paidWith" | "balance";

/**
 * The first slide of getting started: every step at a glance, ticked as it
 * is done. Tapping one goes to its slide.
 */
export const SetupChecklist: React.FC<{
  done: Record<SetupStep, boolean>;
  /** The step to do next: it stands out. */
  next: SetupStep | null;
  onOpen: (step: SetupStep) => void;
}> = ({ done, next, onOpen }) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = makeStyles(colors);
  const steps: { key: SetupStep; title: string; note: string }[] = [
    { key: "pay", title: t("onboarding.pay"), note: t("onboarding.pay_note") },
    { key: "bills", title: t("onboarding.bills"), note: t("onboarding.bills_note") },
    { key: "paidWith", title: t("onboarding.paid_with"), note: t("setup.paid_with_note") },
    { key: "balance", title: t("onboarding.balance"), note: t("onboarding.balance_note") },
  ];

  return (
    <View>
      {steps.map((step, index) => {
        const isNext = step.key === next;
        const isDone = done[step.key];
        return (
          <Pressable
            key={step.key}
            onPress={() => onOpen(step.key)}
            accessibilityRole="button"
            accessibilityState={{ checked: isDone }}
            style={({ pressed }) => [
              styles.step,
              index < steps.length - 1 && styles.divider,
              pressed && { opacity: 0.6 },
            ]}
          >
            <View
              style={[
                styles.circle,
                isDone && { backgroundColor: colors.success, borderColor: colors.success },
                isNext && !isDone && { borderColor: colors.primary },
              ]}
            >
              {isDone ? (
                <Ionicons name="checkmark" size={18} color={colors.buttonText} />
              ) : (
                <Text style={[styles.number, isNext && { color: colors.primary }]}>{index + 1}</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.title,
                  isDone && { color: colors.textSecondary },
                  isNext && { color: colors.text },
                ]}
              >
                {step.title}
              </Text>
              <Text style={styles.note} numberOfLines={2}>
                {step.note}
              </Text>
            </View>
            {!isDone && (
              <Ionicons
                name="chevron-forward"
                size={18}
                color={isNext ? colors.primary : colors.textTertiary}
              />
            )}
          </Pressable>
        );
      })}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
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
    title: { fontSize: 17, fontWeight: "700", color: colors.textSecondary },
    note: { fontSize: 15, color: colors.textSecondary, marginTop: 2 },
  });
