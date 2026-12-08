import React, { useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import Swipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import { Text } from "./ui/Text";
import { useTheme } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";

interface TransactionRowProps {
  transaction: any;
  subtitle?: string;
  onPress?: () => void;
  /** When set, the row can be swiped left to reveal Delete. */
  onDelete?: () => void;
  isLast?: boolean;
}

export const TransactionRow: React.FC<TransactionRowProps> = ({
  transaction,
  subtitle,
  onPress,
  onDelete,
  isLast,
}) => {
  const { t } = useTranslation();
  const swipeable = useRef<SwipeableMethods>(null);
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();

  const isIncome = transaction.type === "income";
  const repeats =
    !!transaction.recurringTransactionId ||
    String(transaction.id || "").startsWith("projected-");
  const tint = isIncome ? colors.success : colors.text;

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
        // Opaque, so the Delete action stays hidden until the row slides.
        { backgroundColor: colors.surface },
        pressed && { opacity: 0.6 },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: colors.surfaceSecondary }]}>
        <Ionicons
          name={repeats ? "repeat" : isIncome ? "arrow-down" : "arrow-up"}
          size={16}
          color={isIncome ? colors.success : colors.textSecondary}
        />
      </View>
      <View style={styles.text}>
        <Text
          numberOfLines={1}
          style={[styles.title, { color: colors.text }]}
        >
          {transaction.description || transaction.category}
        </Text>
        {!!subtitle && (
          <Text
            numberOfLines={1}
            style={[styles.subtitle, { color: colors.textSecondary }]}
          >
            {subtitle}
          </Text>
        )}
      </View>
      <Text style={[styles.amount, { color: tint }]}>
        {isIncome ? "+" : ""}
        {formatCurrency(Number(transaction.amount) || 0)}
      </Text>
    </Pressable>
  );

  if (!onDelete) return row;

  return (
    <Swipeable
      ref={swipeable}
      friction={1.5}
      rightThreshold={36}
      overshootRight={false}
      renderRightActions={() => (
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
      )}
    >
      {row}
    </Swipeable>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    minHeight: 56,
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  text: { flex: 1, marginRight: 12 },
  title: { fontSize: 16, fontWeight: "600" },
  subtitle: { fontSize: 13, marginTop: 2 },
  amount: { fontSize: 16, fontWeight: "700", fontVariant: ["tabular-nums"] },
  delete: {
    width: 92,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    marginVertical: 6,
    marginLeft: 10,
  },
  deleteText: { fontSize: 13, fontWeight: "700", color: "#ffffff", marginTop: 2 },
});
