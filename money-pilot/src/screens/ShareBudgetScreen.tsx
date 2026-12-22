import { useIsFocused } from "@react-navigation/native";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text, TextInput } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { useAuth } from "../hooks/useAuth";
import { useData } from "../contexts/DataContext";
import { partnersOnOldApp } from "../services/partnerVersion";
import { finishSetupFor } from "../components/SetupChecklist";
import { useIsGuest } from "../hooks/useIsGuest";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { Card } from "../components/ui/Card";
import { successFeedback } from "../utils/feedback";
import { usePaywall } from "../hooks/usePaywall";
import { useSubscription } from "../contexts/SubscriptionContext";
import {
  Partner,
  cleanCode,
  createInvite,
  joinBudget,
  joinedBudget,
  leaveBudget,
  listPartners,
  onSharedBudgetChange,
  prettyCode,
  removePartner,
} from "../services/sharedBudget";

/**
 * One budget for two. Either invite a partner to this budget with a code,
 * or type a partner's code to use theirs. While sharing, this screen shows
 * who with and how to stop.
 */
export const ShareBudgetScreen: React.FC<{ navigation: any }> = ({
  navigation,
}) => {
  const { user } = useAuth();
  const isGuest = useIsGuest();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Inviting is part of Premium; the partner who joins does not need it,
  // so one subscription covers both people.
  const { hasPremiumAccess } = useSubscription();
  const { presentPaywall } = usePaywall();
  const isPremium = hasPremiumAccess();

  // README §8.5 P-8: who on this budget still writes with an older app (the
  // permanent line here; Today shows it at most once a week).
  const { transactions, budgetPlan } = useData();
  const onOldApp = useMemo(
    () =>
      partnersOnOldApp(
        transactions,
        user?.uid,
        typeof budgetPlan?.rolloverFrom === "number" ? budgetPlan.rolloverFrom : null
      ),
    [transactions, user?.uid, budgetPlan?.rolloverFrom]
  );
  const [joined, setJoined] = useState(joinedBudget());
  const [partners, setPartners] = useState<Partner[]>([]);
  const [code, setCode] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  // A guest who typed a code is sent to create an account first; the join
  // carries on by itself once they have one.
  const [joinAfterAccount, setJoinAfterAccount] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("share.title") });
  }, [navigation, t]);

  const reloadPartners = useCallback(() => {
    listPartners()
      .then(setPartners)
      .catch(() => {});
  }, []);

  useEffect(() => {
    reloadPartners();
    return onSharedBudgetChange(() => setJoined(joinedBudget()));
  }, [reloadPartners]);

  const myName =
    user?.displayName?.trim() || user?.email?.split("@")[0] || "";

  const invite = async () => {
    if (busy) return;
    if (!isPremium) {
      presentPaywall();
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      setCode(await createInvite(myName));
      successFeedback();
    } catch {
      setProblem(t("share.failed"));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    Share.share({
      message: t("share.invite_message", { code: prettyCode(code) }),
    }).catch(() => {});

  const join = () => {
    if (busy || cleanCode(typed).length < 8) return;
    if (isGuest) {
      setJoinAfterAccount(true);
      navigation.navigate("CreateAccount", { reason: "join" });
      return;
    }
    // Joining swaps the budget on screen, so say so first.
    Alert.alert(t("share.join_title"), t("share.join_message"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("share.join"),
        onPress: async () => {
          setBusy(true);
          setProblem("");
          try {
            setJoined(await joinBudget(typed, myName));
            // Joined: their partner's budget is set up already, so their
            // own setup is over (it ends here, not when they came to join).
            if (user?.uid) finishSetupFor(user.uid);
            setTyped("");
            successFeedback();
          } catch (error: any) {
            const known = ["not-found", "own", "expired", "used"];
            setProblem(
              known.includes(error?.code)
                ? t(`share.problem_${String(error.code).replace("-", "_")}`)
                : t("share.failed")
            );
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  // The join carries on once the account exists AND this screen is back in
  // front. Not sooner: the account appears while the sign-up sheet is still
  // up, and a question put on top of a sheet that is about to close stops
  // iOS from closing it (the sheet stayed, the question vanished, and the
  // join never happened).
  const inFront = useIsFocused();
  useEffect(() => {
    if (isGuest || !joinAfterAccount || !inFront) return;
    // A moment more, so the sheet has finished going away.
    const timer = setTimeout(() => {
      setJoinAfterAccount(false);
      join();
    }, 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGuest, joinAfterAccount, inFront]);

  const leave = () =>
    Alert.alert(t("share.leave_title"), t("share.leave_message"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("share.leave"),
        style: "destructive",
        onPress: async () => {
          await leaveBudget();
          setJoined(null);
        },
      },
    ]);

  const remove = (partner: Partner) =>
    Alert.alert(
      t("share.remove_title"),
      t("share.remove_message", {
        name: partner.name || t("share.partner"),
      }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("share.remove"),
          style: "destructive",
          onPress: async () => {
            try {
              await removePartner(partner.uid);
              reloadPartners();
            } catch {
              setProblem(t("share.failed"));
            }
          },
        },
      ]
    );

  const hero = (icon: keyof typeof Ionicons.glyphMap, title: string, text: string) => (
    <View style={styles.hero}>
      <View style={styles.heroIcon}>
        <Ionicons name={icon} size={28} color={colors.primary} />
      </View>
      <Text style={styles.heroTitle}>{title}</Text>
      <Text style={styles.heroText}>{text}</Text>
    </View>
  );

  const joinCard = (
    <Card style={styles.card}>
      <Text style={styles.cardCaption}>{t("share.have_code")}</Text>
      <View style={styles.joinRow}>
        <TextInput
          value={typed}
          onChangeText={(value) => setTyped(prettyCode(cleanCode(value)))}
          placeholder="ABCD-EFGH"
          placeholderTextColor={colors.textTertiary}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={9}
          style={styles.input}
        />
        <PressableScale
          haptic
          onPress={join}
          disabled={busy || cleanCode(typed).length < 8}
          style={{
            ...styles.joinButton,
            opacity: cleanCode(typed).length < 8 ? 0.4 : 1,
          }}
        >
          <Text style={styles.primaryText}>{t("share.join")}</Text>
        </PressableScale>
      </View>
    </Card>
  );

  let body: React.ReactNode;
  if (isGuest) {
    // A shared budget has to outlive a lost phone, so it needs an account.
    body = (
      <>
        {hero("people", t("share.intro_title"), t("share.guest_text"))}
        <PressableScale
          haptic
          // Back here once the account exists, to invite or join.
          onPress={() => navigation.navigate("CreateAccount", { reason: "share" })}
          style={styles.primary}
        >
          <Text style={styles.primaryText}>{t("guest.create_account")}</Text>
        </PressableScale>
        {/* A code can be typed straight away; joining asks for the account. */}
        {joinCard}
      </>
    );
  } else if (joined) {
    body = (
      <>
        {hero(
          "heart",
          t("share.joined_title", {
            name: joined.ownerName || t("share.partner"),
          }),
          t("share.joined_text")
        )}
        {onOldApp.length > 0 && (
          <Text style={styles.cardNote}>
            {t("partner.old_version", { name: joined.ownerName || t("partner.your_partner") })}
          </Text>
        )}
        <Pressable
          onPress={leave}
          accessibilityRole="button"
          style={({ pressed }) => [styles.plain, pressed && { opacity: 0.5 }]}
        >
          <Text style={[styles.plainText, { color: colors.error }]}>
            {t("share.leave")}
          </Text>
        </Pressable>
      </>
    );
  } else {
    body = (
      <>
        {hero("people", t("share.intro_title"), t("share.intro_text"))}

        {partners.length > 0 && (
          <Card style={styles.card}>
            <Text style={styles.cardCaption}>{t("share.sharing_with")}</Text>
            {partners.map((partner) => (
              <View key={partner.uid} style={styles.partner}>
                <Ionicons name="person-circle" size={26} color={colors.primary} />
                <Text style={styles.partnerName} numberOfLines={1}>
                  {partner.name || t("share.partner")}
                </Text>
                <Pressable
                  onPress={() => remove(partner)}
                  hitSlop={10}
                  accessibilityRole="button"
                >
                  <Text style={[styles.link, { color: colors.error }]}>
                    {t("share.remove")}
                  </Text>
                </Pressable>
              </View>
            ))}
            {partners
              .filter((partner) => onOldApp.includes(partner.uid))
              .map((partner) => (
                <Text key={`old-${partner.uid}`} style={styles.cardNote}>
                  {t("partner.old_version", { name: partner.name || t("partner.your_partner") })}
                </Text>
              ))}
          </Card>
        )}

        {code ? (
          <Card style={styles.card}>
            <Text style={styles.cardCaption}>{t("share.code_caption")}</Text>
            <Text style={styles.code} selectable>
              {prettyCode(code)}
            </Text>
            <Text style={styles.cardNote}>{t("share.code_note")}</Text>
            <PressableScale haptic onPress={sendCode} style={styles.primary}>
              <Text style={styles.primaryText}>{t("share.send_code")}</Text>
            </PressableScale>
          </Card>
        ) : (
          <PressableScale
            haptic
            onPress={invite}
            disabled={busy}
            style={styles.primary}
          >
            <Text style={styles.primaryText}>{t("share.invite")}</Text>
          </PressableScale>
        )}
        {!isPremium && !code && (
          <Text style={styles.premiumNote}>{t("share.premium_note")}</Text>
        )}

        {/* The other direction: joining a partner's budget. Not offered to
            someone already sharing their own. */}
        {partners.length === 0 && joinCard}
      </>
    );
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {body}
      {!!problem && <Text style={styles.problem}>{problem}</Text>}
    </ScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 16, paddingBottom: 48 },
    hero: { alignItems: "center", paddingVertical: 20, paddingHorizontal: 12 },
    heroIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      marginBottom: 14,
    },
    heroTitle: {
      fontSize: 22,
      fontWeight: "800",
      color: colors.text,
      textAlign: "center",
    },
    heroText: {
      fontSize: 15,
      lineHeight: 21,
      color: colors.textSecondary,
      textAlign: "center",
      marginTop: 8,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 16,
      marginTop: 16,
    },
    cardCaption: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
      marginBottom: 10,
    },
    cardNote: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: "center",
      marginBottom: 4,
    },
    code: {
      fontSize: 34,
      fontWeight: "800",
      letterSpacing: 3,
      color: colors.text,
      textAlign: "center",
      marginVertical: 8,
      fontVariant: ["tabular-nums"],
    },
    primary: {
      height: 52,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
      marginTop: 16,
    },
    primaryText: { fontSize: 17, fontWeight: "700", color: colors.buttonText },
    plain: { alignItems: "center", padding: 14, marginTop: 8 },
    plainText: { fontSize: 16, fontWeight: "600" },
    partner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 44,
    },
    partnerName: { flex: 1, fontSize: 16, color: colors.text },
    link: { fontSize: 15, fontWeight: "600" },
    joinRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    input: {
      flex: 1,
      height: 48,
      borderRadius: 16,
      paddingHorizontal: 14,
      fontSize: 17,
      letterSpacing: 2,
      color: colors.text,
      backgroundColor: colors.surfaceSecondary,
    },
    joinButton: {
      height: 48,
      paddingHorizontal: 20,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    premiumNote: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: "center",
      marginTop: 10,
    },
    problem: {
      fontSize: 15,
      color: colors.error,
      textAlign: "center",
      marginTop: 16,
    },
  });
