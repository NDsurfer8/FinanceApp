import React, { useRef } from "react";
import { isPendingDuplicate } from "../services/duplicates";
import Animated, {
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import Swipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import { Text } from "./ui/Text";
import { useTheme } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { categoryVisual } from "../utils/categories";

interface TransactionRowProps {
  transaction: any;
  subtitle?: string;
  /** For a subtitle that needs attention, such as an overdue bill. */
  subtitleColor?: string;
  onPress?: () => void;
  /** When set, the row can be swiped left to reveal Delete. */
  onDelete?: () => void;
  isLast?: boolean;
  /** For bills: shows a tick that marks the month as paid. */
  paid?: boolean;
  onTogglePaid?: () => void;
  /** What the tick means, when it is not "Paid" (income: "Received"). */
  toggleLabel?: string;
}

export const TransactionRow: React.FC<TransactionRowProps> = ({
  transaction,
  subtitle,
  subtitleColor,
  onPress,
  onDelete,
  isLast,
  paid,
  onTogglePaid,
  toggleLabel,
}) => {
  const { t, i18n } = useTranslation();
  const swipeable = useRef<SwipeableMethods>(null);
  const { colors, glass } = useTheme();
  const { formatCurrency } = useCurrency();

  const isIncome = transaction.type === "income";
  const repeats =
    !!transaction.recurringTransactionId ||
    String(transaction.id || "").startsWith("projected-");
  // A correction ("I really have this much") is neither income nor
  // spending, so it has its own name, icon and a signed amount.
  const isCorrection = !!transaction.isAdjustment;
  const tint = isIncome && !isCorrection ? colors.success : colors.text;
  const visual = isCorrection
    ? { icon: "sync" as const, color: colors.textSecondary }
    : isIncome
    ? { icon: "cash" as const, color: colors.success }
    : categoryVisual(transaction.category, t);
  // What was asked and answered when it was made, when that was recorded.
  const correctionNote = !isCorrection
    ? undefined
    : typeof transaction.adjustmentTo !== "number"
    ? undefined
    : transaction.adjustmentBasis === "balance"
    ? t("home.correction_balance", {
        amount: formatCurrency(transaction.adjustmentTo),
      })
    : transaction.adjustmentBasis === "hand" && transaction.adjustmentUntil
    ? t("home.correction_until", {
        amount: formatCurrency(transaction.adjustmentTo),
        date: new Date(transaction.adjustmentUntil).toLocaleDateString(
          i18n.language,
          { month: "short", day: "numeric" }
        ),
      })
    : t("home.correction_month", {
        amount: formatCurrency(transaction.adjustmentTo),
      });

  // Credit is the exception worth seeing in a list; debit is the default
  // and stays unmarked.
  // A purchase added from Apple Pay says so; until it has been opened, a
  // small dot asks for a look (Apple does not say whether a tap went
  // through: see services/applePay).
  const applePay = transaction.source === "applePay";
  // Round 3 (Q-A, P-3, P-7): an entry that may be a duplicate says so and
  // gets the same dot; it is asked about when opened. One counted with an
  // Apple Pay purchase says so.
  const possibleDuplicate = isPendingDuplicate(transaction);
  const countedWith = transaction.dupKind === "applePay" && transaction.dupAnswer === "same";
  const unchecked = (applePay && transaction.unconfirmed === true) || possibleDuplicate;
  const note =
    [
      transaction.paymentType === "credit" && !isIncome
        ? [subtitle, t("home.credit")].filter(Boolean).join(" · ")
        : subtitle ?? correctionNote,
      applePay ? t("apple_pay.label") : null,
      possibleDuplicate ? t("dup.marker") : null,
      countedWith ? t("dup.counted_with") : null,
    ]
      .filter(Boolean)
      .join(" · ") || undefined;

  const row = (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        !isLast && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        // Rows sit straight on the page, no card. Solid in the page's own
        // colour, so the delete action lying underneath never shows
        // through. On glass the row is clear and Delete fades in as it slides.
        !glass && { backgroundColor: colors.backdrop },
        pressed && { opacity: 0.6 },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: `${visual.color}26` }]}>
        <Ionicons name={visual.icon} size={18} color={visual.color} />
        {/* Something that comes round every month wears a small loop badge
            on its icon, the way an app icon wears a notification badge, so
            repeating items stand out at a glance down the list. */}
        {repeats && (
          <View
            style={[
              styles.repeatBadge,
              {
                // Green is for money coming in; on a bill the loop is a
                // plain grey mark.
                backgroundColor:
                  transaction.type === "expense"
                    ? colors.textTertiary
                    : colors.primary,
                borderColor: colors.backdrop,
              },
            ]}
            accessible
            accessibilityLabel={t("home.repeats_monthly")}
          >
            <Ionicons name="repeat" size={10} color={colors.buttonText} />
          </View>
        )}
      </View>
      <View style={styles.text}>
        <Text
          numberOfLines={1}
          style={[styles.title, { color: colors.text }]}
        >
          {isCorrection
            ? t("home.correction")
            : transaction.description || transaction.category}
        </Text>
        {!!note && (
          <View style={styles.subtitleRow}>
            {unchecked && (
              <View
                style={[styles.uncheckedDot, { backgroundColor: colors.info }]}
                accessible
                accessibilityLabel={possibleDuplicate ? t("dup.marker") : t("apple_pay.unchecked")}
              />
            )}
            {!!note && (
              <Text
                numberOfLines={1}
                style={[
                  styles.subtitle,
                  { color: subtitleColor || colors.textSecondary },
                  !!subtitleColor && { fontWeight: "600" },
                ]}
              >
                {note}
              </Text>
            )}
          </View>
        )}
      </View>
      <Text style={[styles.amount, { color: tint }]}>
        {isIncome ? "+" : isCorrection ? "−" : ""}
        {formatCurrency(Number(transaction.amount) || 0)}
      </Text>
      {!!onTogglePaid && (
        <Pressable
          onPress={onTogglePaid}
          hitSlop={8}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: !!paid }}
          accessibilityLabel={toggleLabel || t("home.paid")}
          style={styles.check}
        >
          <Ionicons
            name={paid ? "checkmark-circle" : "ellipse-outline"}
            size={28}
            color={paid ? colors.success : colors.textTertiary}
          />
        </Pressable>
      )}
    </Pressable>
  );

  if (!onDelete) return row;

  return (
    <Swipeable
      ref={swipeable}
      friction={1.5}
      rightThreshold={36}
      overshootRight={false}
      renderRightActions={(progress) => (
        <Reveal progress={progress} on={glass}>
        <Pressable
          onPress={() => {
            swipeable.current?.close();
            onDelete();
          }}
          accessibilityRole="button"
          accessibilityLabel={t("common.delete")}
          style={[styles.delete, { backgroundColor: colors.error }]}
        >
          <Ionicons name="trash" size={20} color="#ffffff" />
          <Text style={styles.deleteText}>{t("common.delete")}</Text>
        </Pressable>
        </Reveal>
      )}
    >
      {row}
    </Swipeable>
  );
};

/** Keeps what lies under a clear row invisible until the row is swiped. */
export const Reveal: React.FC<{
  progress: SharedValue<number>;
  on: boolean;
  children: React.ReactNode;
}> = ({ progress, on, children }) => {
  const style = useAnimatedStyle(() => ({
    opacity: on ? Math.min(1, progress.value * 1.5) : 1,
  }));
  return <Animated.View style={[styles.reveal, style]}>{children}</Animated.View>;
};

const styles = StyleSheet.create({
  reveal: { flexDirection: "row" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    minHeight: 64,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  repeatBadge: {
    position: "absolute",
    right: -4,
    bottom: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, marginRight: 12 },
  title: { fontSize: 16, fontWeight: "600" },
  subtitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  subtitle: { fontSize: 13, flexShrink: 1 },
  uncheckedDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  amount: { fontSize: 16, fontWeight: "700", fontVariant: ["tabular-nums"] },
  // A full-size touch target, so a tap on the tick never lands on the row.
  check: {
    width: 44,
    height: 44,
    marginLeft: 4,
    marginRight: -8,
    alignItems: "center",
    justifyContent: "center",
  },
  delete: {
    width: 92,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    marginVertical: 6,
    marginLeft: 10,
  },
  deleteText: { fontSize: 13, fontWeight: "700", color: "#ffffff", marginTop: 2 },
});
