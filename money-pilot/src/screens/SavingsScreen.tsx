import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { AnimatedAmount } from "../components/ui/AnimatedAmount";
import { SavingsJar } from "../components/ui/SavingsJar";
import { PressableScale } from "../components/ui/PressableScale";
import { GeekSays } from "../components/GeekSays";
import { Reveal } from "../components/TransactionRow";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useData } from "../contexts/DataContext";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useCarry, useCarryOverSetting } from "../hooks/useCarryOver";
import { useToday } from "../hooks/useToday";
import { monthFigures, toCents } from "../services/monthSummary";
import { JarEntry, canDeleteMove, jarAfterRemoving, previewSavingsSet, savingsJar } from "../services/savings";
import { monthIndexOf } from "../services/savingsPlan";
import { seeThrough } from "../utils/color";
import { tapFeedback } from "../utils/feedback";
import { readTyped, showTyped } from "../utils/amountTyping";
import { useSavingsJar } from "../hooks/useSavingsJar";

/**
 * The savings jar: one jar that keeps filling up. Money moved in from
 * Today, each finished month's kept saving (README D3: what a month leaves
 * beyond it stays to spend), and this month's saving held so far, newest
 * first. Only the total can be taken out (D9), and it can be set to what
 * the savings really are (D18). The sums are in services/savings.
 */
export const SavingsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors, glass } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { transactions, recurringTransactions } = useData();
  const { plan, goal } = useSavingsGoal();
  const { carryStart } = useCarryOverSetting();
  const todayKey = useToday();
  const { remove, setTo } = useSavingsJar();
  const carry = useCarry(new Date());
  // "Set savings to an amount" (D18): the amount being typed (plain, as the
  // Add and Take out sheet keeps it), while open.
  const [setting, setSetting] = useState<string | null>(null);

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("savings.title") });
  }, [navigation, t]);

  // This month as Today has it: its saving held so far (SaveHeld: from pay
  // received, never once spent), and what is left today, which can be moved
  // into the jar.
  const month = useMemo(
    () => monthFigures(transactions, recurringTransactions, plan ?? 0, new Date(), carry),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, plan, carry, todayKey]
  );
  const leftToday =
    month.today && !(month.today.held && month.today.held.inHand <= 0) ? toCents(month.today.left) : 0;
  const jar = useMemo(
    () => savingsJar(transactions, recurringTransactions, carryStart, month.savingHeld, new Date(), plan ?? 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, carryStart, month, plan, todayKey]
  );

  // D18: what setting savings to the typed amount would do, shown before
  // anything changes ("Savings: X → Y. Left to spend this month: A → B").
  const confirmSet = () => {
    const amount = parseFloat(setting ?? "");
    if (setting === null || !Number.isFinite(amount) || amount < 0) return;
    const preview = previewSavingsSet({
      transactions,
      recurringTransactions,
      goal: plan ?? 0,
      carryStart,
      now: new Date(),
      amount,
    });
    if (!preview.entry) {
      setSetting(null);
      return;
    }
    Alert.alert(
      t("savings.set_title"),
      t("savings.set_confirm", {
        from: money(preview.savings.from),
        to: money(preview.savings.to),
        leftFrom: money(preview.left.from),
        leftTo: money(preview.left.to),
      }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.save"),
          onPress: () => {
            if (setTo(amount, preview.savings.from)) setSetting(null);
          },
        },
      ]
    );
  };

  const money = (value: number, signed = false) =>
    value < 0 ? `−${formatCurrency(-value)}` : `${signed ? "+" : ""}${formatCurrency(value)}`;
  const monthName = (value: number) => {
    const written = new Date(Math.floor(value / 12), value % 12, 1).toLocaleDateString(i18n.language, {
      month: "long",
    });
    return written.charAt(0).toUpperCase() + written.slice(1);
  };
  // The jar fills over a year of monthly saving (or looks half full when no
  // saving is set but something is in it).
  const level =
    jar.total <= 0 ? 0 : goal > 0 ? Math.min(jar.total / (goal * 12), 1) : 0.5;

  const line = (entry: JarEntry) => {
    switch (entry.kind) {
      // In: green, an arrow into the jar. Out: amber, an arrow out of it.
      case "move":
      case "take":
        return {
          icon: entry.kind === "move" ? ("arrow-down" as const) : ("arrow-up" as const),
          tint: entry.kind === "move" ? colors.success : colors.warning,
          title: entry.set ? t("savings.set_desc") : t(entry.kind === "move" ? "savings.moved" : "savings.taken"),
          note: new Date(entry.date).toLocaleDateString(i18n.language, { month: "short", day: "numeric" }),
        };
      case "month":
        return {
          icon: entry.amount < 0 ? ("alert" as const) : ("leaf" as const),
          tint: entry.amount < 0 ? colors.warning : colors.success,
          title: monthName(entry.month),
          note: t(entry.amount < 0 ? "savings.overspent" : "savings.left_over"),
        };
      case "now":
        return {
          icon: "leaf" as const,
          tint: colors.primary,
          title: monthName(entry.month),
          note: t("savings.this_month"),
        };
    }
  };

  // A move in or out: tap to change its amount (swipe to delete it).
  const edit = (entry: Extract<JarEntry, { kind: "move" | "take" }>) => {
    tapFeedback();
    navigation.navigate("MoveToSavings", {
      mode: entry.kind === "move" ? "in" : "out",
      editId: entry.id,
      amount: Math.abs(entry.amount),
      // Taking out more than before: up to what the jar holds besides it.
      max: entry.kind === "take" ? jar.total + Math.abs(entry.amount) : undefined,
      // Lowering a move in: not by more than the jar holds (what was taken
      // out of it is gone).
      min: entry.kind === "move" ? Math.max(0, Math.abs(entry.amount) - jar.total) : undefined,
    });
  };

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <View style={styles.top}>
        <View style={styles.bigJar}>
          <SavingsJar
            level={level}
            color={jar.total < 0 ? colors.warning : colors.primary}
            outline={colors.text}
            empty={jar.total <= 0}
          />
        </View>
        <Text style={styles.caption}>{t("savings.in_jar")}</Text>
        <AnimatedAmount
          value={jar.total}
          format={(value) => money(value)}
          style={[styles.total, jar.total < 0 ? { color: colors.warning } : {}]}
          numberOfLines={1}
          adjustsFontSizeToFit
        />
      </View>

      <GeekSays
        tip="savings"
        style={styles.geek}
        text={jar.total > 0 ? t("savings.say_jar", { amount: formatCurrency(jar.total) }) : t("savings.say_empty")}
        mood={jar.total > 0 ? "rich" : "fine"}
      />

      {/* Round 4 decision 5: the savings are more than the bank holds. A
          notice only: it opens "Set savings to an amount" (D18); nothing is
          lowered on its own. */}
      {month.reviewSavings && setting === null && (
        <Pressable
          onPress={() => setSetting(String(toCents(Math.max(jar.total, 0))))}
          accessibilityRole="button"
          style={({ pressed }) => [styles.review, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="alert-circle" size={16} color={colors.warning} />
          <Text style={styles.rowNote}>{t("savings.review")}</Text>
        </Pressable>
      )}

      {/* Add to the jar, or take money out: the same sheet either way. */}
      <View style={styles.actions}>
        <PressableScale
          haptic
          onPress={() => navigation.navigate("MoveToSavings", { mode: "in", suggest: leftToday })}
          style={styles.action}
        >
          <Ionicons name="add" size={20} color={colors.primary} />
          <Text style={styles.actionText}>{t("savings.add")}</Text>
        </PressableScale>
        <PressableScale
          haptic
          disabled={jar.total <= 0}
          onPress={() => navigation.navigate("MoveToSavings", { mode: "out", max: jar.total })}
          style={[styles.action, jar.total <= 0 ? { opacity: 0.4 } : {}]}
        >
          <Ionicons name="remove" size={20} color={colors.primary} />
          <Text style={styles.actionText}>{t("savings.take")}</Text>
        </PressableScale>
      </View>

      {/* The monthly saving: it goes in on its own when each month ends. */}
      <PressableScale
        onPress={() => navigation.navigate("SavingsGoal", { month: monthIndexOf(new Date()) })}
        style={styles.monthly}
      >
        <View style={[styles.icon, { backgroundColor: seeThrough(colors.primary, 0.14) }]}>
          <Ionicons name="repeat" size={18} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.monthlyText}>
            {goal > 0 ? t("savings.monthly", { amount: formatCurrency(goal) }) : t("savings.set_monthly")}
          </Text>
          {/* What of it is held so far (D9): from pay received only. */}
          {goal > 0 && (
            <Text style={styles.rowNote}>
              {t("savings.this_month_of", { amount: formatCurrency(month.savingHeld), goal: formatCurrency(goal) })}
            </Text>
          )}
          {/* Round 4 decision 3: saving still held but not covered by money
              in the bank (unfunded). It can't be taken out. */}
          {goal > 0 && month.savingBehind > 0 && (
            <Text style={styles.rowNote}>
              {t("savings.not_funded", { amount: formatCurrency(month.savingBehind) })}
            </Text>
          )}
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
      </PressableScale>

      {/* What went in (and came out), newest first, under its heading. */}
      {jar.entries.length > 0 && <Text style={styles.heading}>{t("savings.history")}</Text>}
      {jar.entries.map((entry, index) => {
        const { icon, tint, title, note } = line(entry);
        const movable = entry.kind === "move" || entry.kind === "take";
        const row = (
          <Pressable
            onPress={movable ? () => edit(entry) : undefined}
            disabled={!movable}
            accessibilityRole={movable ? "button" : undefined}
            style={({ pressed }) => [
              styles.row,
              index < jar.entries.length - 1 && styles.divider,
              // Solid in the page's own colour, so Delete lying underneath
              // never shows through; on glass clear, and Delete fades in
              // as the row slides (as on Spent).
              !glass && { backgroundColor: colors.background },
              pressed && movable && { opacity: 0.6 },
            ]}
          >
            <View style={[styles.icon, { backgroundColor: seeThrough(tint, 0.14) }]}>
              <Ionicons name={icon} size={18} color={tint} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{title}</Text>
              <Text style={styles.rowNote}>{note}</Text>
            </View>
            {/* Money in, in green; out, in the text colour; an overspent
                month, in amber. */}
            <Text
              style={[
                styles.amount,
                entry.amount > 0 && { color: colors.success },
                entry.kind === "month" && entry.amount < 0 && { color: colors.warning },
              ]}
            >
              {money(entry.amount, true)}
            </Text>
          </Pressable>
        );
        return movable ? (
          <SwipeToDelete
            key={entry.id}
            onDelete={() => {
              // A move in whose money was already taken out can't go: the
              // jar would fall below zero.
              if (
                entry.kind === "move" &&
                !canDeleteMove(jarAfterRemoving(transactions, recurringTransactions, plan ?? 0, carryStart, entry.id, new Date()))
              ) {
                Alert.alert(t("savings.cant_delete"), t("savings.too_much", { amount: formatCurrency(jar.total) }));
                return;
              }
              remove(entry.id);
            }}
            label={t("common.delete")}
            color={colors.error}
            glass={glass}
          >
            {row}
          </SwipeToDelete>
        ) : (
          <React.Fragment key={`${entry.kind}-${entry.month}`}>{row}</React.Fragment>
        );
      })}

      {/* Savings set to what they really are (D18), rarely needed, so kept
          quiet: the difference moves to or from what is left to spend, and
          a confirmation shows both before anything changes. */}
      {setting === null ? (
        <Pressable
          onPress={() => setSetting(String(toCents(Math.max(jar.total, 0))))}
          accessibilityRole="button"
          hitSlop={8}
          style={({ pressed }) => [styles.reset, pressed && { opacity: 0.6 }]}
        >
          <Text style={styles.resetText}>{t("savings.set_title")}</Text>
        </Pressable>
      ) : (
        <View style={styles.setRow}>
          <TextInput
            value={showTyped(setting)}
            onChangeText={(value) => setSetting(readTyped(value, setting))}
            keyboardType="decimal-pad"
            autoFocus
            selectTextOnFocus
            accessibilityLabel={t("savings.set_title")}
            placeholder={formatCurrency(Math.max(jar.total, 0))}
            placeholderTextColor={colors.textTertiary}
            onSubmitEditing={confirmSet}
            style={styles.setInput}
          />
          <PressableScale haptic onPress={confirmSet} style={styles.setButton}>
            <Text style={styles.actionText}>{t("common.save")}</Text>
          </PressableScale>
          <Pressable onPress={() => setSetting(null)} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.resetText}>{t("common.cancel")}</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
};

/** A row that swipes left to show Delete, as rows on Spent do. */
const SwipeToDelete: React.FC<{
  onDelete: () => void;
  label: string;
  color: string;
  glass: boolean;
  children: React.ReactNode;
}> = ({ onDelete, label, color, glass, children }) => {
  const ref = useRef<SwipeableMethods>(null);
  return (
    <Swipeable
      ref={ref}
      friction={1.5}
      rightThreshold={36}
      overshootRight={false}
      renderRightActions={(progress) => (
        <Reveal progress={progress} on={glass}>
        <Pressable
          onPress={() => {
            ref.current?.close();
            onDelete();
          }}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={[swipeStyles.delete, { backgroundColor: color }]}
        >
          <Ionicons name="trash" size={20} color="#ffffff" />
          <Text style={swipeStyles.deleteText}>{label}</Text>
        </Pressable>
        </Reveal>
      )}
    >
      {children}
    </Swipeable>
  );
};

const swipeStyles = StyleSheet.create({
  delete: { width: 88, alignItems: "center", justifyContent: "center", gap: 2 },
  deleteText: { fontSize: 12, fontWeight: "700", color: "#ffffff" },
});

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 48 },
    top: { alignItems: "center" },
    // The small jar, drawn larger.
    bigJar: { transform: [{ scale: 2.4 }], marginTop: 34, marginBottom: 44 },
    caption: { fontSize: 16, fontWeight: "600", color: colors.textSecondary },
    total: {
      fontSize: 56,
      fontWeight: "800",
      color: colors.text,
      fontVariant: ["tabular-nums"],
      letterSpacing: -1.5,
    },
    // The Geek's tip: room above it only. The buttons below keep their own
    // room, so closing the tip leaves the page spaced as it was.
    geek: { marginTop: 20 },
    review: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 16 },
    // Add and Take out: two matching buttons side by side.
    actions: { flexDirection: "row", gap: 10, marginTop: 20, marginBottom: 12 },
    action: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      borderRadius: 16,
      paddingVertical: 14,
      backgroundColor: seeThrough(colors.primary, 0.12),
    },
    actionText: { fontSize: 17, fontWeight: "700", color: colors.primary },
    monthly: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 12,
    },
    // "History", over the list, as Spent heads its days.
    heading: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
      textTransform: "uppercase",
      letterSpacing: 0.4,
      marginTop: 18,
      marginBottom: 2,
    },
    monthlyText: { flex: 1, fontSize: 16, fontWeight: "600", color: colors.text },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, minHeight: 64 },
    divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    // Round, as on Spent.
    icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
    rowTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
    rowNote: { fontSize: 13, color: colors.textSecondary, marginTop: 1 },
    reset: { alignSelf: "center", marginTop: 24, padding: 8 },
    setRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 24 },
    setInput: {
      flex: 1,
      fontSize: 20,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    setButton: {
      borderRadius: 14,
      paddingVertical: 10,
      paddingHorizontal: 16,
      backgroundColor: seeThrough(colors.primary, 0.12),
    },
    resetText: { fontSize: 15, fontWeight: "600", color: colors.textSecondary },
    amount: { fontSize: 16, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] },
  });
