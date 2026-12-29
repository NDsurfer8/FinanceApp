import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { AnimatedAmount } from "./ui/AnimatedAmount";
import { PressableScale } from "./ui/PressableScale";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useBudgetMonth } from "../hooks/useBudgetMonth";
import { explainToday } from "../services/explainToday";
import { daysAhead, shortfallOf } from "../services/monthSummary";
import { GeekSays } from "./GeekSays";
import { seeThrough } from "../utils/color";
import { successFeedback } from "../utils/feedback";

// How long each step of the reveal waits for the one before it.
const ROW_MS = 140;
const SLICE_MS = 28;
// The slices sit a week to a row.
const PER_ROW = 7;
const GAP = 6;
const SIDE = 20;

/**
 * The last slide of getting started (see SetupScreen): the first daily number, built
 * up in front of the person. What came in, what the bills and the saving
 * take, what is left, that money cut into one slice a day (each with its
 * amount), and the slice that is today. The lines are the How sheet's
 * (services/explainToday), so they always add up to the number on Today.
 */
export const FirstNumber: React.FC<{
  onDone: () => void;
  /** When the money does not stretch: finish, and look at the bills on Plan. */
  onPlan: () => void;
}> = ({ onDone, onPlan }) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const b = useBudgetMonth();

  // How setup ends: a number for the month or until payday, or one of the
  // times the money does not stretch, each said kindly, with the sum that
  // shows why. With nothing left for the month there is no daily number;
  // its lines are still worked out the month's way.
  const monthShort = !b.today ? shortfallOf(b.left, b.setAside) : null;
  const outcome: "ok" | "over" | "saving" | "none" | "short" = !b.today
    ? monthShort
      ? monthShort.intoSavings
        ? "saving"
        : "over"
      : "none"
    : b.tight && (b.today.held?.short ?? 0) > 0
    ? "short"
    : "ok";
  const how = explainToday(b.today ?? { basis: { kind: "month" }, perDay: 0, spentToday: 0, share: 0 }, {
    income: b.income,
    expenses: b.expenses,
    setAside: b.setAside,
    behind: b.behind,
    carried: b.carriedNow,
    owed: b.card.owed,
    held: b.held,
    overdue: b.overdue,
  });
  const perDay = b.today ? Math.max(b.today.perDay, 0) : 0;
  // The big figure: the daily number, or how far short.
  const figure =
    outcome === "ok" ? perDay : outcome === "short" ? b.today!.held!.short : monthShort?.amount ?? 0;
  const lines = how?.have.lines ?? [];
  // Slices only for a number to share out.
  const days = perDay > 0 ? Math.min(Math.max(how?.have.days ?? 0, 0), 31) : 0;
  // Held to the money until payday: what the days from payday on look like,
  // from the same forecast as the chart on Today, so it is clear the
  // number goes up once the pay is in.
  const afterPayday = useMemo(() => {
    if (how?.have.kind !== "hand" || !b.today) return null;
    const ahead = daysAhead(
      b.income,
      b.expenses,
      b.left,
      new Date(),
      b.month.usedBefore,
      b.setAside,
      b.carriedNow,
      31,
      undefined,
      // The months after this one: protection runs past month end (D2).
      b.later,
      // The card owed, held as Today holds it (MR-69).
      b.card.owed,
      // The month as Today will read it on each later day (the chart's own).
      b.monthOnDay
    );
    const payday = ahead.find((day) => (day.pay ?? 0) > 0 && !day.short);
    // Its own share: what each day from then gets, not counting what the
    // days before it might leave unspent.
    return payday ? { date: payday.date, amount: Math.max(payday.share, 0) } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [how?.have.kind, b.today, b.income, b.expenses, b.left, b.setAside, b.carriedNow, b.later, b.card.owed, b.monthOnDay]);
  const runsOut: { date: number; overdrawn: boolean; name: string | null } | null =
    b.today?.waiting?.runsOut ?? null;
  const shortDate = (time: number) =>
    new Date(time).toLocaleDateString(i18n.language, { month: "short", day: "numeric" });
  // The Geek says it in one go, with the real figures.
  const say = !how
    ? ""
    : outcome === "over"
    ? t("first.say_over", { amount: formatCurrency(figure), plan: t("navigation.plan") })
    : outcome === "saving"
    ? t("first.say_saving", { left: formatCurrency(Math.max(b.monthLeft, 0)), saving: formatCurrency(b.setAside), plan: t("navigation.plan") })
    : outcome === "none"
    ? t("first.say_none", { plan: t("navigation.plan") })
    : outcome === "short"
    ? t("first.say_short", { amount: formatCurrency(figure), date: b.payday })
    : [
        how.have.untilPay
          ? t("first.say_hand", { left: formatCurrency(how.have.total), date: b.payday, daily: formatCurrency(perDay) })
          : t("first.say_month", { left: formatCurrency(how.have.total), daily: formatCurrency(perDay) }),
        // How the days work, in the How sheet's words.
        t("how.rule_roll"),
        t("how.rule_over"),
      ].join(/^(zh|ja)/.test(i18n.language) ? "" : " ");
  const problem = outcome !== "ok";
  const caption =
    outcome === "over"
      ? t("home.over_by")
      : outcome === "saving"
      ? t("home.into_savings")
      : outcome === "none"
      ? t("home.none_left")
      : outcome === "short"
      ? t("home.short_until", { date: b.payday })
      : t("onboarding.title");
  const sliceWidth = Math.floor((width - SIDE * 2 - GAP * (PER_ROW - 1)) / PER_ROW);
  // The slices come in after the lines; the number counts up once they are in.
  const slicesFrom = 200 + lines.length * ROW_MS + ROW_MS;
  const numberAt = slicesFrom + days * SLICE_MS + 150;

  const [shown, setShown] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      setShown(figure);
      if (outcome === "ok") successFeedback();
    }, numberAt);
    return () => clearTimeout(timer);
  }, [figure, numberAt, outcome]);

  // Each kind of line with its own icon and color.
  const look = (key: string): { icon: keyof typeof Ionicons.glyphMap; color: string } => {
    switch (key) {
      case "how.received":
      case "add_transaction.income_categories.refund":
        return { icon: "cash", color: colors.success };
      case "how.to_come":
        return { icon: "time", color: colors.info };
      case "how.in_bank":
        return { icon: "wallet", color: colors.success };
      case "how.carried":
      case "how.balance":
        return { icon: "wallet", color: colors.info };
      case "how.bills":
      case "how.bills_before":
      case "how.bills_left":
        return { icon: "home", color: colors.warning };
      case "how.saving":
      case "home.savings_note":
      case "savings.title":
        return { icon: "leaf", color: colors.primary };
      case "home.card_owed":
      case "home.card_credit":
      case "home.card_excess_older":
        return { icon: "card", color: colors.warning };
      default:
        return { icon: "cart", color: colors.error };
    }
  };
  const money = (value: number) =>
    value < 0 ? `−${formatCurrency(-value)}` : formatCurrency(value);
  const now = new Date();

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.caption}>{caption}</Text>
        <AnimatedAmount
          value={shown}
          format={formatCurrency}
          style={[styles.amount, problem && figure > 0 ? { color: colors.warning } : {}]}
          numberOfLines={1}
          adjustsFontSizeToFit
        />
        {!!say && (
          <View style={styles.geek}>
            <GeekSays
              text={say}
              // Worried, never cross: this is someone's first minute here.
              mood={outcome === "ok" ? "rich" : "tight"}
            />
          </View>
        )}

        {how && (
          <>
            {/* What there is: each line comes in on its own. */}
            <View style={styles.lines}>
              {lines.map((line, index) => {
                const { icon, color } = look(line.key);
                return (
                  <Animated.View
                    key={line.key}
                    entering={FadeInDown.delay(200 + index * ROW_MS).duration(320)}
                    style={styles.row}
                  >
                    <View style={[styles.icon, { backgroundColor: seeThrough(color, 0.16) }]}>
                      <Ionicons name={icon} size={20} color={color} />
                    </View>
                    <Text style={styles.label} numberOfLines={1}>
                      {t(line.key)}
                    </Text>
                    <Text style={styles.value}>{money(line.amount)}</Text>
                  </Animated.View>
                );
              })}
            </View>

            <Animated.View
              entering={FadeIn.delay(200 + lines.length * ROW_MS).duration(320)}
              style={styles.totalRow}
            >
              <Text style={styles.totalLabel}>
                {how.have.untilPay ? t("how.have_until", { date: b.payday }) : t("how.have_month")}
              </Text>
              <Text style={[styles.totalValue, how.have.total < 0 && { color: colors.warning }]}>
                {money(how.have.total)}
              </Text>
            </Animated.View>
            {/* Short: the day the money runs out (README §4.2). */}
            {outcome === "short" && runsOut && (
              <Animated.View
                entering={FadeIn.delay(200 + lines.length * ROW_MS).duration(320)}
                style={styles.totalRow}
              >
                <Text style={styles.totalLabel}>{t("how.runs_out")}</Text>
                <Text style={[styles.totalValue, { color: colors.warning }]}>
                  {runsOut.overdrawn
                    ? t("home.overdrawn")
                    : [shortDate(runsOut.date), runsOut.name].filter(Boolean).join(" · ")}
                </Text>
              </Animated.View>
            )}

            {/* That money, one slice a day, each with its amount; today's
                is the first. */}
            {days > 0 && (
              <>
                <View style={styles.slices}>
                  {Array.from({ length: days }, (_, index) => {
                    const isToday = index === 0;
                    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + index);
                    return (
                      <Animated.View
                        key={index}
                        entering={FadeInDown.delay(slicesFrom + index * SLICE_MS).duration(260)}
                        style={[
                          styles.slice,
                          {
                            width: sliceWidth,
                            backgroundColor: isToday ? colors.primary : seeThrough(colors.primaryLight, 0.22),
                          },
                        ]}
                      >
                        <Text style={[styles.sliceDay, isToday && { color: colors.buttonText }]}>
                          {date.getDate()}
                        </Text>
                        <Text
                          style={[styles.sliceAmount, isToday && { color: colors.buttonText }]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.6}
                        >
                          {formatCurrency(perDay)}
                        </Text>
                      </Animated.View>
                    );
                  })}
                </View>
                <Animated.View entering={FadeIn.delay(slicesFrom + days * SLICE_MS).duration(300)}>
                  <Text style={styles.note}>
                    {t(how.have.untilPay ? "how.days_until" : "how.days_month", { count: days })}
                  </Text>
                  {/* After payday: the number goes up. */}
                  {afterPayday && (
                    <View style={styles.after}>
                      <Ionicons name="trending-up" size={16} color={colors.primary} />
                      <Text style={styles.afterText}>
                        {t("first.after_payday", {
                          date: shortDate(afterPayday.date),
                          amount: formatCurrency(afterPayday.amount),
                        })}
                      </Text>
                    </View>
                  )}
                </Animated.View>
              </>
            )}
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        {/* Not stretching: the bills are the place to look first. */}
        {problem && (
          <PressableScale haptic onPress={onPlan} style={styles.button}>
            <Text style={styles.buttonText}>{t("first.look_plan")}</Text>
          </PressableScale>
        )}
        <PressableScale haptic onPress={onDone} style={problem ? [styles.button, styles.plain] : styles.button}>
          <Text style={[styles.buttonText, problem ? { color: colors.primary } : {}]}>{t("first.start")}</Text>
        </PressableScale>
      </View>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, paddingTop: 8 },
    content: { paddingHorizontal: SIDE, paddingBottom: 24 },
    caption: { fontSize: 17, fontWeight: "600", color: colors.textSecondary, textAlign: "center" },
    amount: {
      fontSize: 56,
      fontWeight: "800",
      color: colors.text,
      textAlign: "center",
      fontVariant: ["tabular-nums"],
      marginTop: 4,
    },
    geek: { marginTop: 16 },
    after: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "center",
      gap: 6,
      marginTop: 12,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 16,
      backgroundColor: seeThrough(colors.primary, 0.12),
    },
    afterText: { fontSize: 15, fontWeight: "700", color: colors.text },
    lines: { marginTop: 28 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    icon: { width: 40, height: 40, borderRadius: 16, alignItems: "center", justifyContent: "center" },
    label: { flex: 1, fontSize: 17, fontWeight: "600", color: colors.text },
    value: { fontSize: 17, fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"] },
    totalRow: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      gap: 12,
      paddingTop: 16,
      paddingBottom: 14,
    },
    totalLabel: { flex: 1, fontSize: 17, fontWeight: "800", color: colors.text },
    totalValue: { fontSize: 20, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] },
    slices: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
    slice: {
      borderRadius: 10,
      paddingVertical: 8,
      paddingHorizontal: 3,
      alignItems: "center",
    },
    sliceDay: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
    sliceAmount: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.text,
      marginTop: 2,
      fontVariant: ["tabular-nums"],
    },
    note: { fontSize: 15, color: colors.textSecondary, marginTop: 10, textAlign: "center" },
    footer: { paddingHorizontal: SIDE, paddingTop: 12, gap: 6 },
    plain: { backgroundColor: "transparent" },
    button: {
      backgroundColor: colors.primary,
      borderRadius: 16,
      paddingVertical: 16,
      alignItems: "center",
    },
    buttonText: { fontSize: 17, fontWeight: "700", color: colors.buttonText },
  });
