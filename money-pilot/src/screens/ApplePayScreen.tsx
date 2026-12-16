import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { Card } from "../components/ui/Card";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useAuth } from "../hooks/useAuth";
import { usePaywall } from "../hooks/usePaywall";
import { useSubscription } from "../contexts/SubscriptionContext";
import { tapFeedback } from "../utils/feedback";
import { showToast } from "../components/Toast";
import { amountsHidden } from "../services/checkInSchedule";
import {
  ApplePayMode,
  ApplePaySettings,
  CardMethod,
  NO_SETTINGS,
  SHORTCUT_URL,
  connectShortcut,
  removeCard,
  revokeApplePayKey,
  setApplePayHideAmounts,
  setApplePayMode,
  setCardMethod,
  watchApplePay,
} from "../services/applePay";

/**
 * Apple Pay: purchases tracked through an Apple Shortcuts automation (see
 * services/applePay). One screen: how it should add them, the four setup
 * steps, and which cards are debit or credit.
 *
 * Nothing here claims the automation is on: the app cannot see it. What it
 * can say is when the server last heard the shortcut's test, and when it
 * last added a purchase.
 */
export const ApplePayScreen: React.FC<{ navigation: any; route?: any }> = ({ navigation, route }) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { hasPremiumAccess } = useSubscription();
  const { presentPaywall } = usePaywall();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [settings, setSettings] = useState<ApplePaySettings>(NO_SETTINGS);
  const [connecting, setConnecting] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const uid = user?.uid;

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("apple_pay.title") });
  }, [navigation, t]);

  useEffect(() => {
    if (!uid) return;
    return watchApplePay(uid, (next) => {
      setSettings(next);
      setLoaded(true);
    });
  }, [uid]);

  // The server writes the notification the shortcut shows: it leaves the
  // amount out when the lock screen should not show amounts.
  useEffect(() => {
    if (!uid) return;
    amountsHidden()
      .then((hidden) => {
        if (hidden !== settings.hideAmounts) setApplePayHideAmounts(uid, hidden).catch(() => {});
      })
      .catch(() => {});
  }, [uid, settings.hideAmounts]);

  const when = (at: number | null) =>
    at
      ? new Date(at).toLocaleString(i18n.language, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : null;

  const chooseMode = async (mode: ApplePayMode) => {
    if (!uid || mode === settings.mode) return;
    tapFeedback();
    // Adding without asking is Premium (the server checks it too).
    if (mode === "auto" && !hasPremiumAccess()) {
      presentPaywall();
      return;
    }
    const wasConnected = !!settings.lastTestAt;
    try {
      // Off disconnects: the shortcut's key stops working at once, the
      // shortcut says tracking is off (never offering to reconnect), and
      // turning it on again starts with Connect.
      if (mode === "off") await revokeApplePayKey();
      await setApplePayMode(uid, mode);
      if (mode === "off" && wasConnected) showToast({ message: t("apple_pay.off_done"), long: true });
    } catch {
      showToast({ message: t("apple_pay.failed"), kind: "problem" });
    }
  };

  const openShortcut = () => {
    if (!SHORTCUT_URL) {
      Alert.alert(t("apple_pay.shortcut_soon"));
      return;
    }
    Linking.openURL(SHORTCUT_URL).catch(() => {});
  };

  // Opens the shortcut once with a one-time code; it fetches its own key
  // and the server notes the time, which shows here as "Connected".
  const connect = async () => {
    if (connecting) return;
    tapFeedback();
    setConnecting(true);
    try {
      const link = await connectShortcut();
      await Linking.openURL(link);
    } catch {
      showToast({ message: t("apple_pay.failed"), kind: "problem" });
    } finally {
      setConnecting(false);
    }
  };

  // The same as choosing Off, said where the connection is shown.
  const disconnect = () =>
    Alert.alert(t("apple_pay.disconnect_title"), t("apple_pay.disconnect_message"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("apple_pay.disconnect"),
        style: "destructive",
        onPress: async () => {
          if (!uid) return;
          try {
            await revokeApplePayKey();
            await setApplePayMode(uid, "off");
          } catch {
            showToast({ message: t("apple_pay.failed"), kind: "problem" });
          }
        },
      },
    ]);

  // Opened by the shortcut after it lost its key (a new phone, Shortcuts
  // reset): connect again straight away. Turned off on purpose: it stays
  // off, and says how to turn it back on.
  const reconnectAsked: number | undefined = route?.params?.reconnect;
  const reconnectHandled = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!reconnectAsked || !loaded || !uid || reconnectHandled.current === reconnectAsked) return;
    reconnectHandled.current = reconnectAsked;
    if (settings.mode === "off") {
      showToast({ message: t("apple_pay.off_now") });
      return;
    }
    connect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reconnectAsked, loaded, uid, settings.mode]);


  const modes: { mode: ApplePayMode; label: string; note: string }[] = [
    { mode: "off", label: t("apple_pay.off"), note: t("apple_pay.off_note") },
    { mode: "ask", label: t("apple_pay.ask"), note: t("apple_pay.ask_note") },
    { mode: "auto", label: t("apple_pay.auto"), note: t("apple_pay.auto_note") },
  ];

  const step = (
    number: number,
    title: string,
    note: string,
    // quiet: an outlined button (Disconnect) rather than a filled one.
    action: { label: string; onPress: () => void; busy?: boolean; quiet?: boolean } | null,
    done = false,
    last = false
  ) => (
    <View style={[styles.step, !last && styles.divider]}>
      <View style={[styles.stepNumber, done && { backgroundColor: colors.success }]}>
        {done ? (
          <Ionicons name="checkmark" size={16} color="#ffffff" />
        ) : (
          <Text style={styles.stepNumberText}>{number}</Text>
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.stepTitle}>{title}</Text>
        <Text style={styles.note}>{note}</Text>
        {action && (
          <Pressable
            onPress={action.onPress}
            disabled={action.busy}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.stepButton,
              action.quiet && styles.stepButtonQuiet,
              (pressed || action.busy) && { opacity: 0.6 },
            ]}
          >
            <Text style={action.quiet ? styles.stepButtonQuietText : styles.stepButtonText}>{action.label}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );

  const connected = when(settings.lastTestAt);
  const lastAdded = when(settings.lastImportAt);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    >
      <Text style={styles.intro}>{t("apple_pay.intro")}</Text>

      {/* How purchases are added. */}
      <Card style={styles.group}>
        {modes.map(({ mode, label, note }, index) => {
          const on = settings.mode === mode;
          return (
            <Pressable
              key={mode}
              onPress={() => chooseMode(mode)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={({ pressed }) => [
                styles.row,
                index < modes.length - 1 && styles.divider,
                pressed && { opacity: 0.6 },
              ]}
            >
              <View style={{ flex: 1 }}>
                <View style={styles.modeTitleRow}>
                  <Text style={styles.rowLabel}>{label}</Text>
                  {mode === "auto" && !hasPremiumAccess() && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{t("settings.premium")}</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.note}>{note}</Text>
              </View>
              {on && <Ionicons name="checkmark" size={22} color={colors.primary} />}
            </Pressable>
          );
        })}
      </Card>

      {settings.mode !== "off" && (
        <>
          <Text style={styles.heading}>{t("apple_pay.setup")}</Text>
          <Card style={styles.group}>
            {step(1, t("apple_pay.step_shortcut"), t("apple_pay.step_shortcut_note"), {
              label: t("apple_pay.get_shortcut"),
              onPress: openShortcut,
            })}
            {step(
              2,
              t("apple_pay.step_connect"),
              connected ? t("apple_pay.connected", { when: connected }) : t("apple_pay.step_connect_note"),
              // One button: Connect, or once connected, Disconnect.
              connected
                ? { label: t("apple_pay.disconnect"), onPress: disconnect, quiet: true }
                : { label: t("apple_pay.connect"), onPress: connect, busy: connecting },
              !!connected
            )}
            {step(3, t("apple_pay.step_automation"), t("apple_pay.step_automation_note"), null, false, true)}
          </Card>
          {!!lastAdded && <Text style={styles.footnote}>{t("apple_pay.last_added", { when: lastAdded })}</Text>}

          {/* Debit or credit, once per card: never guessed. */}
          <Text style={styles.heading}>{t("apple_pay.cards")}</Text>
          <Card style={styles.group}>
            {settings.cards.length === 0 ? (
              <Text style={[styles.note, styles.empty]}>{t("apple_pay.no_cards")}</Text>
            ) : (
              settings.cards.map((card, index) => (
                <View
                  key={card.id}
                  style={[styles.row, index < settings.cards.length - 1 && styles.divider]}
                >
                  <Ionicons name="card-outline" size={20} color={colors.textSecondary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowLabel} numberOfLines={1}>
                      {card.name || t("apple_pay.unnamed_card")}
                    </Text>
                    {!card.method && <Text style={[styles.note, { color: colors.warning }]}>{t("apple_pay.choose_method")}</Text>}
                  </View>
                  <View style={styles.segment}>
                    {(["debit", "credit"] as CardMethod[]).map((method) => {
                      const on = card.method === method;
                      return (
                        <Pressable
                          key={method}
                          onPress={() => {
                            if (!uid || on) return;
                            tapFeedback();
                            setCardMethod(uid, card.id, method).catch(() => {});
                          }}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: on }}
                          style={[styles.segmentItem, on && { backgroundColor: colors.surfaceSolid }]}
                        >
                          <Text style={[styles.segmentText, on && { color: colors.text }]}>{t(`home.${method}`)}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Pressable
                    hitSlop={10}
                    onPress={() => uid && removeCard(uid, card.id).catch(() => {})}
                    accessibilityRole="button"
                    accessibilityLabel={t("common.delete")}
                  >
                    <Ionicons name="close-circle" size={20} color={colors.textTertiary} />
                  </Pressable>
                </View>
              ))
            )}
          </Card>
          <Text style={styles.footnote}>{t("apple_pay.cards_note")}</Text>
        </>
      )}

      {/* What is sent, and what Apple does not tell us. */}
      <Text style={styles.privacy}>{t("apple_pay.privacy")}</Text>
    </ScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 16, paddingBottom: 48 },
    intro: { fontSize: 16, lineHeight: 22, color: colors.textSecondary, marginHorizontal: 4, marginBottom: 16 },
    heading: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
      textTransform: "uppercase",
      letterSpacing: 0.4,
      marginTop: 18,
      marginBottom: 8,
      marginHorizontal: 16,
    },
    group: { backgroundColor: colors.surface, borderRadius: 22, borderCurve: "continuous", paddingHorizontal: 16 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 54, paddingVertical: 10 },
    divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    rowLabel: { fontSize: 16, color: colors.text },
    modeTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    note: { fontSize: 13, lineHeight: 18, color: colors.textSecondary, marginTop: 2 },
    badge: { backgroundColor: colors.primary + "22", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
    badgeText: { fontSize: 11, fontWeight: "700", color: colors.primary },
    step: { flexDirection: "row", gap: 12, paddingVertical: 14 },
    stepNumber: {
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
      marginTop: 1,
    },
    stepNumberText: { fontSize: 14, fontWeight: "700", color: colors.text },
    stepTitle: { fontSize: 16, fontWeight: "600", color: colors.text },
    stepButton: {
      alignSelf: "flex-start",
      marginTop: 10,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 999,
      borderCurve: "continuous",
      backgroundColor: colors.primary,
    },
    stepButtonText: { fontSize: 15, fontWeight: "700", color: colors.buttonText },
    stepButtonQuiet: { backgroundColor: colors.surfaceSecondary },
    stepButtonQuietText: { fontSize: 15, fontWeight: "600", color: colors.text },
    segment: {
      flexDirection: "row",
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 999,
      borderCurve: "continuous",
      padding: 3,
    },
    segmentItem: { paddingVertical: 5, paddingHorizontal: 11, borderRadius: 999, borderCurve: "continuous" },
    segmentText: { fontSize: 14, fontWeight: "600", color: colors.textSecondary },
    empty: { paddingVertical: 16 },
    footnote: { fontSize: 13, lineHeight: 18, color: colors.textSecondary, marginTop: 8, marginHorizontal: 16 },
    privacy: { fontSize: 12, lineHeight: 17, color: colors.textTertiary, marginTop: 24, marginHorizontal: 16, textAlign: "center" },
  });
