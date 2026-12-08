import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text, TextInput } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { useAuth } from "../hooks/useAuth";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import {
  BudgetCategory,
  getUserBudgetCategories,
  saveBudgetCategories,
} from "../services/userData";
import { categoryLabel, isDefaultCategory } from "../utils/categories";
import { successFeedback, tapFeedback, warningFeedback } from "../utils/feedback";

interface CategoryLimitScreenProps {
  navigation: any;
  route: any;
}

const COLORS = [
  "#FF6B6B",
  "#4ECDC4",
  "#45B7D1",
  "#96CEB4",
  "#DDA0DD",
  "#FFA07A",
  "#87CEEB",
  "#FFD700",
];

/**
 * One small form: pick (or name) a category and say how much you want to
 * spend on it each month.
 */
export const CategoryLimitScreen: React.FC<CategoryLimitScreenProps> = ({
  navigation,
  route,
}) => {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { getCurrencySymbol } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const params = (route.params || {}) as { categoryId?: string; name?: string };

  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>(
    params.categoryId
  );
  const [name, setName] = useState(params.name || "");
  const [limit, setLimit] = useState("");

  const selected = categories.find((category) => category.id === selectedId);
  const isEditing = !!params.categoryId;

  useEffect(() => {
    if (!user?.uid) return;
    getUserBudgetCategories(user.uid)
      .then((result) => {
        setCategories(result);
        const current = result.find((c) => c.id === params.categoryId);
        if (current) {
          setName(categoryLabel(current.name, t));
          if (current.monthlyLimit > 0) setLimit(String(current.monthlyLimit));
        }
      })
      .catch((error) => console.error("Error loading categories:", error));
  }, [user?.uid]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: isEditing ? name || t("home.set_limit") : t("home.set_limit"),
    });
  }, [navigation, isEditing, name, t]);

  const persist = async (next: BudgetCategory[]) => {
    if (!user?.uid) return;
    try {
      await saveBudgetCategories(next, user.uid);
      successFeedback();
      navigation.goBack();
    } catch (error) {
      console.error("Error saving category:", error);
      Alert.alert(t("common.error"), t("errors.server_error"));
    }
  };

  const handleSave = () => {
    const amount = parseFloat(limit.replace(",", ".")) || 0;
    const trimmed = name.trim();

    if (selected) {
      const renamed =
        !isDefaultCategory(selected.name) && trimmed ? trimmed : selected.name;
      return persist(
        categories.map((category) =>
          category.id === selected.id
            ? { ...category, name: renamed, monthlyLimit: amount }
            : category
        )
      );
    }

    if (!trimmed) {
      warningFeedback();
      return;
    }

    // Typing the name of a category that already exists updates that one.
    const existing = categories.find(
      (category) =>
        category.name.toLowerCase() === trimmed.toLowerCase() ||
        categoryLabel(category.name, t).toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      return persist(
        categories.map((category) =>
          category.id === existing.id
            ? { ...category, monthlyLimit: amount }
            : category
        )
      );
    }

    return persist([
      ...categories,
      {
        id: Date.now().toString(),
        name: trimmed,
        monthlyLimit: amount,
        color: COLORS[categories.length % COLORS.length],
      },
    ]);
  };

  const handleRemove = () => {
    if (!selected) return;
    if (isDefaultCategory(selected.name)) {
      // Built-in categories stay; only the limit goes.
      return persist(
        categories.map((category) =>
          category.id === selected.id
            ? { ...category, monthlyLimit: 0 }
            : category
        )
      );
    }
    Alert.alert(t("budget.delete_category"), selected.name, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          persist(categories.filter((category) => category.id !== selected.id)),
      },
    ]);
  };

  const suggestions = categories.filter((category) => !category.monthlyLimit);
  const nameLocked = !!selected && isDefaultCategory(selected.name);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.label}>{t("transactions.category")}</Text>
      <TextInput
        value={name}
        editable={!nameLocked}
        onChangeText={(value) => {
          setName(value);
          if (!isEditing) setSelectedId(undefined);
        }}
        placeholder={t("budget.category_name")}
        placeholderTextColor={colors.textTertiary}
        style={[styles.input, nameLocked && { color: colors.textSecondary }]}
        returnKeyType="next"
      />

      {!isEditing && suggestions.length > 0 && (
        <View style={styles.chips}>
          {suggestions.map((category) => {
            const active = category.id === selectedId;
            return (
              <Pressable
                key={category.id}
                onPress={() => {
                  tapFeedback();
                  setSelectedId(category.id);
                  setName(categoryLabel(category.name, t));
                }}
                style={[
                  styles.chip,
                  active && { backgroundColor: colors.primary },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    active && { color: colors.buttonText },
                  ]}
                >
                  {categoryLabel(category.name, t)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <Text style={[styles.label, { marginTop: 24 }]}>
        {t("home.monthly_limit")}
      </Text>
      <View style={styles.amountRow}>
        <Text style={styles.symbol}>{getCurrencySymbol()}</Text>
        <TextInput
          value={limit}
          onChangeText={(value) => setLimit(value.replace(/[^0-9.,]/g, ""))}
          placeholder="0"
          placeholderTextColor={colors.textTertiary}
          keyboardType="decimal-pad"
          autoFocus={isEditing}
          style={styles.amount}
        />
      </View>

      <PressableScale haptic onPress={handleSave} style={styles.save}>
        <Text style={styles.saveText}>{t("common.save")}</Text>
      </PressableScale>

      {isEditing && selected && (
        <Pressable
          onPress={handleRemove}
          style={({ pressed }) => [styles.remove, pressed && { opacity: 0.5 }]}
        >
          <Text style={styles.removeText}>
            {isDefaultCategory(selected.name)
              ? t("home.remove_limit")
              : t("budget.delete_category")}
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 20, paddingBottom: 40 },
    label: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
      textTransform: "uppercase",
      letterSpacing: 0.4,
      marginBottom: 8,
      marginLeft: 4,
    },
    input: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      paddingHorizontal: 16,
      paddingVertical: 15,
      fontSize: 17,
      color: colors.text,
    },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
    chip: {
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 18,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    chipText: { fontSize: 14, fontWeight: "600", color: colors.text },
    amountRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.surface,
      borderRadius: 16,
      paddingHorizontal: 16,
    },
    symbol: {
      fontSize: 28,
      fontWeight: "700",
      color: colors.textSecondary,
      marginRight: 6,
    },
    amount: {
      flex: 1,
      fontSize: 28,
      fontWeight: "700",
      color: colors.text,
      paddingVertical: 14,
    },
    save: {
      marginTop: 28,
      backgroundColor: colors.primary,
      borderRadius: 18,
      paddingVertical: 16,
      alignItems: "center",
    },
    saveText: { fontSize: 17, fontWeight: "700", color: colors.buttonText },
    remove: { marginTop: 18, alignItems: "center", padding: 8 },
    removeText: { fontSize: 16, fontWeight: "600", color: colors.error },
  });
