import React, { useLayoutEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useBudgetMonth } from "../hooks/useBudgetMonth";
import { explainToday } from "../services/explainToday";
import { useData } from "../contexts/DataContext";
import { isPendingDuplicate } from "../services/duplicates";
import { shortfallOf } from "../services/monthSummary";
import { tapFeedback } from "../utils/feedback";

/**
 * "How is this worked out?", from Today: the day's number taken apart into
 * a few lines that add up, from the same figures as the Today screen (see
 * services/explainToday), and the three rules behind it. Nothing to change
 * here; it only explains.
 */
export const HowTodayScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // The two numbers first; every line behind them only when asked for.
  const [open, setOpen] = useState(false);
  const b = useBudgetMonth();
  // Income held as a possible duplicate (this month's), explained below.
  const { transactions } = useData();
  const heldIncome = useMemo(() => {
    const now = new Date();
    return transactions.filter((tx: any) => {
      const day = new Date(Number(tx?.date) || 0);
      return (
        tx?.type === "income" &&
        isPendingDuplicate(tx) &&
        day.getFullYear() === now.getFullYear() &&
        day.getMonth() === now.getMonth()
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, b.todayKey]);

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("how.title") });
  }, [navigation, t]);

  const how = explainToday(b.today, {
    income: b.income,
    expenses: b.expenses,
    setAside: b.setAside,
    behind: b.behind,
    carried: b.carriedNow,
    owed: b.card.owed,
    held: b.held,
    overdue: b.overdue,
  });
  const monthShort = !b.today && b.isThisMonth ? shortfallOf(b.left, b.setAside) : null;
  const runsOut: { date: number; overdrawn: boolean; name: string | null } | null =
    b.today?.waiting?.runsOut ?? (b.today?.basis as { runsOut?: typeof runsOut } | undefined)?.runsOut ?? null;
  const money = (value: number, signed = false) =>
    value < 0
      ? `−${formatCurrency(-value)}`
      : signed && value > 0
      ? `+${formatCurrency(value)}`
      : formatCurrency(value);

  const Row = ({ label, value, bold, warn }: { label: string; value: string; bold?: boolean; warn?: boolean }) => (
    <View style={[styles.row, bold && styles.total]}>
      <Text style={[styles.label, bold && styles.bold]}>{label}</Text>
      <Text style={[styles.value, bold && styles.bold, warn && { color: colors.warning }]}>{value}</Text>
    </View>
  );

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{t("how.title")}</Text>
      {!how && monthShort ? (
        // The month is over: no daily number, and the shortfall is never
        // hidden (README §4.1, §4.2).
        <Row
          label={t(monthShort.intoSavings ? "home.into_savings" : "home.over_by")}
          value={money(monthShort.amount)}
          bold
          warn
        />
      ) : !how ? (
        <Text style={styles.note}>{t("how.none")}</Text>
      ) : (
        <>
          {/* What there is to spend: until payday, or for the month. */}
          <Text style={styles.heading}>
            {how.have.untilPay ? t("how.have_until", { date: b.payday }) : t("how.have_month")}
          </Text>
          {open &&
            how.have.lines.map((line) => (
              <Row key={line.key} label={t(line.key)} value={money(line.amount, true)} />
            ))}
          <Row label={t("how.total")} value={money(how.have.total)} bold warn={how.have.total < 0} />
          {/* Short: the day the money runs out, or already overdrawn (README §4.2). */}
          {how.have.total < 0 && runsOut && (
            <Row
              label={t("how.runs_out")}
              value={
                runsOut.overdrawn
                  ? t("home.overdrawn")
                  : [
                      new Date(runsOut.date).toLocaleDateString(i18n.language, { month: "short", day: "numeric" }),
                      runsOut.name,
                    ]
                      .filter(Boolean)
                      .join(" · ")
              }
              warn
            />
          )}
          {how.have.days > 0 && (
            <Text style={styles.note}>
              {t(how.have.untilPay ? "how.days_until" : "how.days_month", { count: how.have.days })}
            </Text>
          )}
          {/* P-5: no regular payday, so the plan runs to a stated day. */}
          {b.planning && (
            <Text style={styles.note}>
              {t("how.planning_period", {
                date: new Date(b.planning.until).toLocaleDateString(i18n.language, { month: "short", day: "numeric" }),
              })}
            </Text>
          )}

          {/* README §8.5 round 3 (requirement 4): income waiting for the
              duplicate answer counts nothing until answered; said here, one
              line each, so the number is explained. */}
          {heldIncome.map((tx: any) => (
            <Text key={`held-${tx.id}`} style={styles.note}>
              {t("dup.held", { amount: money(Number(tx.amount) || 0) })}
            </Text>
          ))}

          {/* The day itself. */}
          <Text style={styles.heading}>{t("how.today")}</Text>
          {open && (
            <>
              <Row label={t("calendar.share")} value={money(how.today.share)} />
              {how.today.fromEarlier !== 0 && (
                <Row label={t("calendar.from_before")} value={money(how.today.fromEarlier, true)} />
              )}
              {how.today.spent > 0 && <Row label={t("how.spent_today")} value={money(-how.today.spent)} />}
              {/* A move into savings comes out of the day too, never as "Spent" (README §5.2, MR-44). */}
              {how.today.moved > 0 && <Row label={t("how.moved_today")} value={money(-how.today.moved)} />}
            </>
          )}
          <Row label={t("how.left_today")} value={money(how.today.left)} bold warn={how.today.left < 0} />

          {/* Every line behind the two numbers, and the rules, on a tap. */}
          {!open ? (
            <Pressable
              onPress={() => {
                tapFeedback();
                setOpen(true);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.more, pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.moreText}>{t("how.link")}</Text>
              <Ionicons name="chevron-down" size={16} color={colors.primary} />
            </Pressable>
          ) : (
            <>
              <Text style={styles.heading}>{t("how.rules")}</Text>
              {(["how.rule_bills", "how.rule_roll", "how.rule_over", "how.rule_pay"] as const).map((key) => (
                <View key={key} style={styles.rule}>
                  <Ionicons name="checkmark-circle" size={18} color={colors.primary} style={styles.ruleIcon} />
                  <Text style={styles.ruleText}>{t(key)}</Text>
                </View>
              ))}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48 },
    title: { fontSize: 28, fontWeight: "800", color: colors.text, marginBottom: 8 },
    heading: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
      textTransform: "uppercase",
      letterSpacing: 0.4,
      marginTop: 24,
      marginBottom: 4,
    },
    row: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: 12,
    },
    total: { borderBottomWidth: 0 },
    label: { fontSize: 16, color: colors.text, flexShrink: 1 },
    value: { fontSize: 16, color: colors.text, fontVariant: ["tabular-nums"] },
    bold: { fontWeight: "800", fontSize: 17 },
    note: { fontSize: 15, color: colors.textSecondary, marginTop: 4 },
    more: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 28, paddingVertical: 8 },
    moreText: { fontSize: 16, fontWeight: "600", color: colors.primary },
    rule: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 6 },
    ruleIcon: { marginTop: 1 },
    ruleText: { fontSize: 15, lineHeight: 21, color: colors.text, flex: 1 },
  });
