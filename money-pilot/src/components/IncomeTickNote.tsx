import React, { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { useAuth } from "../hooks/useAuth";
import { useData } from "../contexts/DataContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { tapFeedback } from "../utils/feedback";

// Ends in the person's id, so it goes with the rest of what is theirs
// when the account is deleted.
const storageKey = (uid: string) => `income_tick_note_seen_${uid}`;

/**
 * Said once to anyone with repeating income: pay is no longer counted on
 * its date by itself, only once it is ticked as received. Without this,
 * someone who updates the app would see less to spend and not know why.
 */
export const IncomeTickNote: React.FC = () => {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { recurringTransactions } = useData();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // null until the stored answer has been read, so the card never flashes.
  const [seen, setSeen] = useState<boolean | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    let cancelled = false;
    setSeen(null);
    AsyncStorage.getItem(storageKey(user.uid))
      .then((stored) => {
        if (!cancelled) setSeen(!!stored);
      })
      .catch(() => {
        if (!cancelled) setSeen(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  const hasPay = recurringTransactions.some(
    (item) => item?.type === "income" && item?.isActive !== false
  );
  if (!user?.uid || seen !== false || !hasPay) return null;

  const dismiss = () => {
    tapFeedback();
    setSeen(true);
    AsyncStorage.setItem(storageKey(user.uid), "1").catch(() => {});
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.icon}>
          <Ionicons
            name="checkmark-circle-outline"
            size={20}
            color={colors.primary}
          />
        </View>
        <Text style={styles.title}>{t("home.income_note_title")}</Text>
      </View>
      <Text style={styles.text}>{t("home.income_note_text")}</Text>
      <Pressable
        onPress={dismiss}
        accessibilityRole="button"
        style={({ pressed }) => [styles.primary, pressed && { opacity: 0.7 }]}
      >
        <Text style={styles.primaryText}>{t("common.ok")}</Text>
      </Pressable>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 16,
      marginTop: 16,
    },
    header: { flexDirection: "row", alignItems: "center", gap: 10 },
    icon: {
      width: 36,
      height: 36,
      borderRadius: 11,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: `${colors.primary}1f`,
    },
    title: { flex: 1, fontSize: 17, fontWeight: "700", color: colors.text },
    text: {
      fontSize: 15,
      lineHeight: 21,
      color: colors.textSecondary,
      marginTop: 10,
    },
    primary: {
      alignSelf: "flex-start",
      backgroundColor: colors.primary,
      borderRadius: 14,
      paddingVertical: 10,
      paddingHorizontal: 18,
      marginTop: 14,
    },
    primaryText: { fontSize: 15, fontWeight: "600", color: colors.buttonText },
  });
