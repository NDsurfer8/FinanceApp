import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text, TextInput } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { HeaderButton } from "../components/ui/HeaderButton";
import { useAuth } from "../hooks/useAuth";
import { noteCategoryMove } from "../utils/categoryMoves";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useData } from "../contexts/DataContext";
import {
  BudgetCategory,
  getUserBudgetCategories,
  saveBudgetCategories,
  updateRecurringTransaction,
  updateTransaction,
} from "../services/userData";
import { categoryLabel } from "../utils/categories";

// Expenses with no other home land here, so this one cannot be deleted.
const FALLBACK_CATEGORY = "Other Expenses";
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

/** Add, rename or delete a spending category. */
export const CategoryLimitScreen: React.FC<CategoryLimitScreenProps> = ({
  navigation,
  route,
}) => {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const params = (route.params || {}) as { categoryId?: string; name?: string };

  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>(
    params.categoryId
  );
  const [name, setName] = useState(params.name || "");
  const [busy, setBusy] = useState(false);
  const {
    transactions,
    recurringTransactions,
    refreshTransactions,
    refreshRecurringTransactions,
  } = useData();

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
        }
      })
      .catch((error) => console.error("Error loading categories:", error));
  }, [user?.uid]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: t("transactions.category"),
    });
  }, [navigation, t]);

  // Entries remember their category by name, so renaming or deleting a
  // category has to carry its entries along.
  const moveEntries = async (category: BudgetCategory, to: string) => {
    if (!user?.uid) return;
    const uid = user.uid;
    const from = new Set([category.name, categoryLabel(category.name, t)]);
    if (from.has(to) && from.size === 1) return;
    // A form underneath with this category chosen follows it.
    noteCategoryMove([...from], to);
    const matches = (item: any) =>
      item?.id &&
      item.type === "expense" &&
      from.has(item.category) &&
      item.category !== to;

    const entries = transactions.filter(matches);
    // A repeating item can also carry the category on individual months.
    const inOverrides = (item: any) =>
      Object.values(item?.monthOverrides || {}).some(
        (values: any) => from.has(values?.category) && values.category !== to
      );
    const templates = recurringTransactions.filter(
      (item) => item?.id && (matches(item) || inOverrides(item))
    );
    const moved = (template: any) => ({
      ...template,
      category: matches(template) ? to : template.category,
      ...(template.monthOverrides
        ? {
            monthOverrides: Object.fromEntries(
              Object.entries(template.monthOverrides).map(
                ([key, values]: [string, any]) => [
                  key,
                  from.has(values?.category)
                    ? { ...values, category: to }
                    : values,
                ]
              )
            ),
          }
        : {}),
    });
    if (entries.length === 0 && templates.length === 0) return;

    await Promise.all([
      ...entries.map((entry) =>
        updateTransaction({ ...entry, category: to, userId: uid })
      ),
      ...templates.map((template) =>
        updateRecurringTransaction({ ...moved(template), userId: uid })
      ),
    ]);
    await Promise.all([refreshTransactions(), refreshRecurringTransactions()]);
  };

  const persist = async (
    next: BudgetCategory[],
    move?: { category: BudgetCategory; to: string }
  ) => {
    if (!user?.uid || busy) return;
    setBusy(true);
    try {
      if (move) await moveEntries(move.category, move.to);
      await saveBudgetCategories(next, user.uid);
      successFeedback();
      navigation.goBack();
    } catch (error) {
      console.error("Error saving category:", error);
      setBusy(false);
      Alert.alert(t("common.error"), t("errors.server_error"));
    }
  };

  const handleSave = () => {
    const trimmed = name.trim();

    if (selected) {
      const currentLabel = categoryLabel(selected.name, t);
      const renamed = trimmed && trimmed !== currentLabel;
      if (renamed) {
        const taken = categories.some(
          (category) =>
            category.id !== selected.id &&
            (category.name.toLowerCase() === trimmed.toLowerCase() ||
              categoryLabel(category.name, t).toLowerCase() ===
                trimmed.toLowerCase())
        );
        if (taken) {
          warningFeedback();
          return;
        }
      }
      return persist(
        categories.map((category) =>
          category.id === selected.id
            ? {
                ...category,
                name: renamed ? trimmed : selected.name,
              }
            : category
        ),
        renamed ? { category: selected, to: trimmed } : undefined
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
      navigation.goBack();
      return;
    }

    return persist([
      ...categories,
      {
        id: Date.now().toString(),
        name: trimmed,
        monthlyLimit: 0,
        color: COLORS[categories.length % COLORS.length],
      },
    ]);
  };

  const handleDelete = () => {
    if (!selected) return;
    Alert.alert(
      `${t("budget.delete_category")}: ${categoryLabel(selected.name, t)}`,
      t("home.delete_category_note"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: () =>
            persist(
              categories.filter((category) => category.id !== selected.id),
              { category: selected, to: t("categories.other_expenses") }
            ),
        },
      ]
    );
  };

  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <HeaderButton
          label={t("common.save")}
          disabled={busy}
          onPress={() => saveRef.current()}
        />
      ),
    });
  }, [navigation, busy, t]);

  const canDelete = !!selected && selected.name !== FALLBACK_CATEGORY;
  const nameLocked = !!selected && !canDelete;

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
        autoFocus={!isEditing}
        returnKeyType="done"
        onSubmitEditing={handleSave}
      />

      <PressableScale
        haptic
        disabled={busy}
        onPress={handleSave}
        style={[styles.save, { opacity: busy ? 0.6 : 1 }]}
      >
        <Text style={styles.saveText}>{t("common.save")}</Text>
      </PressableScale>

      {isEditing && canDelete && (
        <Pressable
          disabled={busy}
          onPress={handleDelete}
          style={({ pressed }) => [styles.remove, pressed && { opacity: 0.5 }]}
        >
          <Text style={styles.removeText}>{t("budget.delete_category")}</Text>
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
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    chipText: { fontSize: 15, fontWeight: "600", color: colors.text },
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
      borderRadius: 16,
      paddingVertical: 16,
      alignItems: "center",
    },
    saveText: { fontSize: 17, fontWeight: "700", color: colors.buttonText },
    remove: { marginTop: 18, alignItems: "center", padding: 8 },
    removeText: { fontSize: 16, fontWeight: "600", color: colors.error },
  });
