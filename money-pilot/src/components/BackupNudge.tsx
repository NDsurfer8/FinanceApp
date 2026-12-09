import React, { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { useAuth } from "../hooks/useAuth";
import { useIsGuest } from "../hooks/useIsGuest";
import { useData } from "../contexts/DataContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { tapFeedback } from "../utils/feedback";

const DAY_MS = 86400000;
// Shown once there is something worth keeping, and not again for two
// weeks after "Not now": a reminder, never a nag.
const ENTRIES_NEEDED = 10;
const ENTRIES_AFTER_A_WEEK = 3;
const QUIET_DAYS = 14;

const storageKey = (uid: string) => `backup_nudge_dismissed_${uid}`;

/**
 * For someone using the app without an account: a card suggesting they
 * create one, so the budget they have built is not lost with the phone.
 */
export const BackupNudge: React.FC = () => {
  const { user } = useAuth();
  const isGuest = useIsGuest();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { transactions } = useData();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // null until the stored answer has been read, so the card never flashes.
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);

  useEffect(() => {
    if (!user?.uid || !isGuest) return;
    let cancelled = false;
    AsyncStorage.getItem(storageKey(user.uid))
      .then((stored) => {
        if (!cancelled) setDismissedAt(stored ? parseInt(stored, 10) || 0 : 0);
      })
      .catch(() => {
        if (!cancelled) setDismissedAt(0);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, isGuest]);

  if (!user?.uid || !isGuest || dismissedAt === null) return null;

  const entries = transactions.length;
  const started = Date.parse(user.metadata?.creationTime || "") || Date.now();
  const aWeekIn = Date.now() - started >= 7 * DAY_MS;
  const worthKeeping =
    entries >= ENTRIES_NEEDED || (aWeekIn && entries >= ENTRIES_AFTER_A_WEEK);
  const quiet = Date.now() - dismissedAt < QUIET_DAYS * DAY_MS;
  if (!worthKeeping || quiet) return null;

  const dismiss = () => {
    tapFeedback();
    const now = Date.now();
    setDismissedAt(now);
    AsyncStorage.setItem(storageKey(user.uid), String(now)).catch(() => {});
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.icon}>
          <Ionicons name="cloud-upload-outline" size={20} color={colors.primary} />
        </View>
        <Text style={styles.title}>{t("guest.nudge_title")}</Text>
      </View>
      <Text style={styles.text}>{t("guest.nudge_text")}</Text>
      <View style={styles.buttons}>
        <Pressable
          onPress={() => {
            tapFeedback();
            navigation.navigate("CreateAccount");
          }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.primary, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.primaryText}>{t("guest.create_account")}</Text>
        </Pressable>
        <Pressable
          onPress={dismiss}
          accessibilityRole="button"
          hitSlop={8}
          style={({ pressed }) => [styles.later, pressed && { opacity: 0.5 }]}
        >
          <Text style={styles.laterText}>{t("guest.not_now")}</Text>
        </Pressable>
      </View>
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
    buttons: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      marginTop: 14,
    },
    primary: {
      backgroundColor: colors.primary,
      borderRadius: 14,
      paddingVertical: 10,
      paddingHorizontal: 18,
    },
    primaryText: { fontSize: 15, fontWeight: "600", color: colors.buttonText },
    later: { paddingVertical: 10 },
    laterText: { fontSize: 15, fontWeight: "600", color: colors.textSecondary },
  });
