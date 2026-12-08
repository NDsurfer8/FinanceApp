import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "./ui/Text";
import { useTheme } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";

interface TransactionRowProps {
  transaction: any;
  subtitle?: string;
  onPress?: () => void;
  isLast?: boolean;
}

export const TransactionRow: React.FC<TransactionRowProps> = ({
  transaction,
  subtitle,
  onPress,
  isLast,
}) => {
  const { colors } = useTheme();
  const { formatCurrency } = useCurrency();

  const isIncome = transaction.type === "income";
  const repeats =
    !!transaction.recurringTransactionId ||
    String(transaction.id || "").startsWith("projected-");
  const tint = isIncome ? colors.success : colors.text;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        !isLast && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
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
});
