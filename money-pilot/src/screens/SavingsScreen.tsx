import React, { useLayoutEffect, useMemo, useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, View } from "react-native";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { AnimatedAmount } from "../components/ui/AnimatedAmount";
import { SavingsJar } from "../components/ui/SavingsJar";
import { PressableScale } from "../components/ui/PressableScale";
import { GeekSays } from "../components/GeekSays";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useData } from "../contexts/DataContext";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useCarryInto, useCarryOverSetting } from "../hooks/useCarryOver";
import { useToday } from "../hooks/useToday";
import { monthFigures, toCents } from "../services/monthSummary";
import { JarEntry, savingsJar } from "../services/savings";
import { monthIndexOf } from "../services/savingsPlan";
import { seeThrough } from "../utils/color";
import { tapFeedback } from "../utils/feedback";
import { useSavingsJar } from "../hooks/useSavingsJar";

/**
 * The savings jar: one jar that keeps filling up. Money moved in from
 * Today, what each month left over (the monthly saving goes in on its own
 * when a month ends), and this month's saving so far, newest first. The
 * sums are in services/savings (savingsJar).
 */
export const SavingsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { transactions, recurringTransactions } = useData();
  const { plan, goal } = useSavingsGoal();
  const { carryOver, carryStart, toggleCarryOver } = useCarryOverSetting();
  const todayKey = useToday();
  const { remove } = useSavingsJar();
  const carriedNow = useCarryInto(new Date());

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("savings.title") });
  }, [navigation, t]);

  // This month as Today has it: its saving (less any of it spending has had
  // to use), and what is left today, which can be moved into the jar.
  const month = useMemo(
    () => monthFigures(transactions, recurringTransactions, plan ?? 0, new Date(), carriedNow),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, plan, carriedNow, todayKey]
  );
  const leftToday =
    month.today && !(month.today.waiting && month.today.waiting.inHand <= 0) ? toCents(month.today.left) : 0;
  const jar = useMemo(() => {
    const used = Math.min(Math.max(-month.left, 0), month.saving);
    return savingsJar(transactions, recurringTransactions, carryStart, toCents(month.saving - used), new Date());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, recurringTransactions, carryStart, month, todayKey]);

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
      case "move":
      case "take":
        return {
          icon: entry.kind === "move" ? ("arrow-down-circle" as const) : ("arrow-up-circle" as const),
          tint: entry.kind === "move" ? colors.primary : colors.info,
          title: t(entry.kind === "move" ? "savings.moved" : "savings.taken"),
          note: new Date(entry.date).toLocaleDateString(i18n.language, { month: "short", day: "numeric" }),
        };
      case "month":
        return {
          icon: entry.amount < 0 ? ("alert-circle" as const) : ("calendar" as const),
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

      <View style={styles.geek}>
        <GeekSays
          text={jar.total > 0 ? t("savings.say_jar", { amount: formatCurrency(jar.total) }) : t("savings.say_empty")}
          mood={jar.total > 0 ? "rich" : "fine"}
        />
      </View>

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
        <Text style={styles.monthlyText}>
          {goal > 0 ? t("savings.monthly", { amount: formatCurrency(goal) }) : t("savings.set_monthly")}
        </Text>
        <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
      </PressableScale>

      {/* Leftover only counts with "Put leftover into savings" on. */}
      {!carryOver && (
        <View style={styles.offRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.offTitle}>{t("settings.carry_over_title")}</Text>
            <Text style={styles.offNote}>{t("savings.off_note")}</Text>
          </View>
          <Switch
            value={carryOver}
            onValueChange={() => {
              tapFeedback();
              toggleCarryOver();
            }}
            trackColor={{ false: colors.border, true: colors.primary }}
          />
        </View>
      )}

      {/* What went in (and came out), newest first. */}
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
              index > 0 && styles.divider,
              { backgroundColor: colors.backdrop },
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
            <Text style={[styles.amount, entry.kind === "month" && entry.amount < 0 ? { color: colors.warning } : {}]}>
              {money(entry.amount, true)}
            </Text>
          </Pressable>
        );
        return movable ? (
          <SwipeToDelete key={entry.id} onDelete={() => remove(entry.id)} label={t("common.delete")} color={colors.error}>
            {row}
          </SwipeToDelete>
        ) : (
          <React.Fragment key={`${entry.kind}-${entry.month}`}>{row}</React.Fragment>
        );
      })}
    </ScrollView>
  );
};

/** A row that swipes left to show Delete, as rows on Spent do. */
const SwipeToDelete: React.FC<{
  onDelete: () => void;
  label: string;
  color: string;
  children: React.ReactNode;
}> = ({ onDelete, label, color, children }) => {
  const ref = useRef<SwipeableMethods>(null);
  return (
    <Swipeable
      ref={ref}
      friction={1.5}
      rightThreshold={36}
      overshootRight={false}
      renderRightActions={() => (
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
    geek: { marginTop: 20, marginBottom: 18 },
    // Add and Take out: two matching buttons side by side.
    actions: { flexDirection: "row", gap: 10, marginBottom: 12 },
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
      marginBottom: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    monthlyText: { flex: 1, fontSize: 16, fontWeight: "600", color: colors.text },
    offRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 12,
      marginBottom: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    offTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
    offNote: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    icon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
    rowTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
    rowNote: { fontSize: 13, color: colors.textSecondary, marginTop: 1 },
    amount: { fontSize: 16, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] },
  });
