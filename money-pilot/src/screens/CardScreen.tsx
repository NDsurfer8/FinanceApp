import { askForBalance } from "../utils/cardNudge";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { readTyped, showTyped } from "../utils/amountTyping";
import { Alert, Pressable, StyleSheet, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { showToast } from "../components/Toast";
import { useAuth } from "../hooks/useAuth";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import {
  cardDueDay,
  cardEntry,
  cardHistory,
  cardOwed,
  excessesBeforeUpdate,
  needsCardBalance,
  paymentExcess,
  showsUnseenDebt,
} from "../services/creditCard";
import { rolloverFrom } from "../services/savingsPlan";
import { withCardExcessAnswer } from "../services/entryQuestions";
import { askCardExcess } from "../utils/entryAlerts";
import { hasEnded, itemKey } from "../services/quickAddRules";
import {
  removeTransaction,
  saveTransaction,
  updateTransaction,
} from "../services/userData";
import { queuePending, sendPending, tempIdOf } from "../services/outbox";
import { isCreditCardCategory } from "../utils/categoryNames";
import { toCents } from "../services/monthSummary";
import { atNoon } from "../services/recurring";
import { successFeedback, tapFeedback, warningFeedback } from "../utils/feedback";

// Card payments from before the update already asked about on this phone
// (README §10.5 item 2: each is asked once; see excessesBeforeUpdate).
const ASKED_KEY = "card_excess_asked";
const readAsked = async (): Promise<string[]> => {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(ASKED_KEY)) || "[]");
    return Array.isArray(saved) ? saved.map(String) : [];
  } catch {
    return [];
  }
};

// What the screen is for at the moment: paying the card, putting right what
// is owed from the card's own app, adding interest or a fee, or correcting
// one of the entries in its history.
type Mode = "pay" | "set" | "fee";

/**
 * The credit card row among the bills. Paying the card is not spending (the
 * purchases were counted when they were made); it only lowers what is owed.
 * Interest and fees are spending charged to the card. Everything saved here
 * is listed below, and can be changed or deleted.
 */
export const CardScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter } =
    useCurrency();
  const { transactions, recurringTransactions, updateTransactionsOptimistically } =
    useData();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const symbolAfter = isCurrencySymbolAfter();

  const owed = useMemo(
    () => cardOwed(transactions, recurringTransactions, new Date()).owed,
    [transactions, recurringTransactions]
  );
  const history = useMemo(() => cardHistory(transactions), [transactions]);
  const dueDay = useMemo(() => cardDueDay(transactions), [transactions]);

  // D17: the first time, the card's balance is asked for (once given, it
  // is never asked again), so card debt from before is counted.
  const [mode, setMode] = useState<Mode>(() =>
    needsCardBalance(transactions, recurringTransactions, new Date()) ? "set" : "pay"
  );
  // An entry from the history being corrected, or null for a new one.
  const [editing, setEditing] = useState<any | null>(null);
  const [amount, setAmount] = useState(
    mode === "pay" && owed > 0 ? String(owed) : mode === "set" ? String(Math.abs(owed)) : ""
  );
  // Setting what is owed: true when the card app shows a credit instead.
  const [asCredit, setAsCredit] = useState(mode === "set" && owed < 0);
  const [dayText, setDayText] = useState(dueDay ? String(dueDay) : "");
  const [saving, setSaving] = useState(false);
  const parsed = parseFloat(amount);
  const value = toCents(parsed);
  // Something must be typed: an empty field is not "I owe nothing".
  const canSave =
    !saving &&
    !!user?.uid &&
    Number.isFinite(parsed) &&
    (mode === "set" ? value >= 0 : value > 0);
  // A second tap before the first save is under way does nothing.
  const busy = useRef(false);

  // A bill made by hand for the card would count the same money twice.
  const duplicate = useMemo(
    () =>
      recurringTransactions.find(
        (template: any) =>
          template?.isActive !== false &&
          !hasEnded(template, new Date()) &&
          template?.type === "expense" &&
          (isCreditCardCategory(template?.category) ||
            ["creditcard", "card"].includes(itemKey(template?.name)))
      ),
    [recurringTransactions]
  );

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("home.card_title") });
  }, [navigation, t]);

  // README §10.5 item 2 (D21): a payment saved before the update with a
  // part above what was owed that was never answered is now a credit on
  // the card. Each is asked about once, one per visit, oldest first; not
  // answered, it stays a credit.
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) return;
    let gone = false;
    (async () => {
      const asked = await readAsked();
      const next = excessesBeforeUpdate(transactions, recurringTransactions, new Date(), rolloverFrom()).find(
        (item) => !asked.includes(String(item.entry.id))
      );
      if (!next || gone) return;
      AsyncStorage.setItem(ASKED_KEY, JSON.stringify([...asked, String(next.entry.id)])).catch(() => {});
      const answer = await askCardExcess(t, formatCurrency(next.amount));
      if (!answer || gone) return;
      const was = next.entry;
      const changed = { ...was, cardExcess: answer, updatedAt: Date.now() };
      updateTransactionsOptimistically((current) => current.map((item) => (item.id === was.id ? changed : item)));
      updateTransaction({ ...changed, userId: uid }).catch(() => {
        updateTransactionsOptimistically((current) => current.map((item) => (item.id === was.id ? was : item)));
        fail();
      });
    })();
    return () => {
      gone = true;
    };
    // Once per visit, with the entries as they were when it opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const startMode = (next: Mode) => {
    tapFeedback();
    setMode(next);
    setEditing(null);
    setAmount(next === "pay" && owed > 0 ? String(owed) : next === "set" ? String(Math.abs(owed)) : "");
    setAsCredit(next === "set" && owed < 0);
  };

  // Kept on the phone first and sent from there, like any new entry, so
  // closing the app or losing signal cannot lose it (see services/outbox).
  // Returns the id it is listed under until it is saved.
  const send = (uid: string, entry: any) => {
    const { outboxId, stored } = queuePending(uid, entry);
    const waitingId = tempIdOf(outboxId);
    updateTransactionsOptimistically((current) => [...current, { ...entry, id: waitingId }]);
    sendPending(uid, { outboxId, tx: entry }, { save: saveTransaction, remove: removeTransaction }, stored)
      .then((savedId) =>
        updateTransactionsOptimistically((current) =>
          savedId
            ? current.map((item) => (item.id === waitingId ? { ...item, id: savedId } : item))
            : current.filter((item) => item.id !== waitingId)
        )
      )
      .catch(() => showToast({ message: t("quick.kept_on_phone"), kind: "offline" }));
    return waitingId;
  };

  /**
   * README §8.5 round 3 (P-6, explainability): what a payment's D21 answer
   * says, and the extra it was about (the payment read as never answered).
   */
  const answerLineOf = (entry: any): { older: boolean; amount: number; extra: number } | null => {
    if (entry?.cardAction !== "paid" || !entry?.cardExcess) return null;
    const { cardExcess: _answer, cardOlderPart: _part, ...unanswered } = entry;
    const extra = paymentExcess(
      transactions.map((item) => (item.id === entry.id ? unanswered : item)),
      recurringTransactions,
      unanswered,
      new Date()
    );
    if (!(extra > 0)) return null;
    if (entry.cardExcess === "split") return { older: true, amount: Math.min(Number(entry.cardOlderPart) || 0, extra), extra };
    return { older: entry.cardExcess === "older", amount: extra, extra };
  };
  /** "Change": asked again; dismissing it changes nothing (dismissing is not reversing). */
  const changeAnswer = async (entry: any, extra: number) => {
    const uid = user?.uid;
    if (!uid) return;
    const answer = await askCardExcess(t, formatCurrency(extra), extra);
    if (!answer) return;
    const { cardOlderPart: _part, ...rest } = entry;
    const changed =
      typeof answer === "object"
        ? { ...rest, cardExcess: "split", cardOlderPart: answer.older, updatedAt: Date.now() }
        : { ...rest, cardExcess: answer, updatedAt: Date.now() };
    updateTransactionsOptimistically((current) => current.map((item) => (item.id === entry.id ? changed : item)));
    updateTransaction({ ...changed, userId: uid }).catch(() => {
      updateTransactionsOptimistically((current) => current.map((item) => (item.id === entry.id ? entry : item)));
      fail();
    });
  };
  const fail = () => {
    warningFeedback();
    busy.current = false;
    setSaving(false);
    Alert.alert(t("common.error"), t("errors.server_error"));
  };

  // D21: a payment above what the app knew was owed (after refunds). Asked
  // once, before it is saved: a credit on the card, or older debt the app
  // did not know of (booked as "Older card balance paid", not spending).
  // Not answered (Android's back button): a credit on the card, never bank
  // cash.
  const withExcessAnswer = (entry: any, list: any[]) =>
    withCardExcessAnswer(entry, list, recurringTransactions, new Date(), (extra) =>
      askCardExcess(t, formatCurrency(extra), extra)
    );

  const save = async () => {
    if (!canSave || !user?.uid || busy.current) return;
    busy.current = true;
    setSaving(true);
    const uid = user.uid;

    // Correcting an entry in the history: the same entry, a new amount.
    if (editing) {
      const edited = {
        ...editing,
        amount: value,
        ...(editing.cardAction === "set" ? { cardCredit: asCredit && value > 0 ? true : null } : {}),
        updatedAt: Date.now(),
      };
      const changed = await withExcessAnswer(
        edited,
        transactions.map((item) => (item.id === editing.id ? edited : item))
      );
      updateTransactionsOptimistically((current) =>
        current.map((item) => (item.id === editing.id ? changed : item))
      );
      const unseen = showsUnseenDebt(
        transactions,
        transactions.map((item) => (item.id === editing.id ? changed : item)),
        recurringTransactions,
        changed,
        new Date()
      );
      try {
        await updateTransaction({ ...changed, userId: uid });
        successFeedback();
        navigation.goBack();
        if (unseen) askForBalance(t);
      } catch (error) {
        updateTransactionsOptimistically((current) =>
          current.map((item) => (item.id === editing.id ? editing : item))
        );
        fail();
      }
      return;
    }

    // Interest or a fee: spending, charged to the card.
    const made =
      mode === "fee"
        ? {
            id: `fee-${Date.now()}`,
            type: "expense" as const,
            amount: value,
            description: t("home.card_fee"),
            category: "Credit Card",
            paymentType: "credit" as const,
            date: atNoon(Date.now()),
            userId: uid,
            isManual: true,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          }
        : cardEntry(
            mode === "pay" ? "paid" : "set",
            mode === "set" && asCredit ? -value : value,
            new Date(),
            uid
          );
    const entry = await withExcessAnswer(made, [...transactions, made]);
    const unseen = showsUnseenDebt(
      transactions,
      [...transactions, entry],
      recurringTransactions,
      entry,
      new Date()
    );
    const waitingId = send(uid, entry);
    successFeedback();
    navigation.goBack();
    // More card debt than the app knew of (a higher amount owed): today's
    // number needs the bank balance again (the entry can still be undone
    // from the list). A payment never shows it (D21: its extra is a credit
    // unless the person said they owed more).
    if (unseen) {
      askForBalance(t);
      return;
    }
    showToast({
      message:
        mode === "pay"
          ? t("home.card_paid_toast", { amount: formatCurrency(value) })
          : t("home.catch_up_done"),
      kind: "done",
      actionLabel: t("common.undo"),
      onAction: () => {
        // Reaches the saved entry even if it was sent meanwhile.
        updateTransactionsOptimistically((current) =>
          current.filter((item) => item.id !== waitingId && item.createdAt !== entry.createdAt)
        );
        removeTransaction(uid, waitingId).catch(() => {});
      },
    });
  };

  // Deleting an entry from the history, with a way back.
  const remove = (entry: any) => {
    if (!user?.uid) return;
    const uid = user.uid;
    Alert.alert(t("home.card_delete_title"), undefined, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => {
          updateTransactionsOptimistically((current) =>
            current.filter((item) => item.id !== entry.id)
          );
          removeTransaction(uid, entry.id)
            .then(() =>
              showToast({
                message: t("home.card_deleted"),
                actionLabel: t("common.undo"),
                onAction: () => {
                  const { id, ...rest } = entry;
                  send(uid, rest);
                },
              })
            )
            .catch(() => {
              updateTransactionsOptimistically((current) => [...current, entry]);
              Alert.alert(t("common.error"), t("errors.server_error"));
            });
        },
      },
    ]);
  };

  // The day of the month the statement is due.
  const saveDueDay = (text: string) => {
    const day = Math.floor(Number(text));
    if (!user?.uid || !(day >= 1 && day <= 31) || day === dueDay) return;
    send(user.uid, cardEntry("due", day, new Date(), user.uid));
  };

  const question =
    editing || mode === "pay"
      ? t("home.card_pay_question")
      : mode === "set"
      ? t("home.card_set_question")
      : t("home.card_fee_question");
  const note =
    mode === "pay"
      ? t("home.card_pay_note")
      : mode === "set"
      ? t("home.card_set_note")
      : t("home.card_fee_note");
  const shortDay = (date: number) =>
    new Date(date).toLocaleDateString(i18n.language, {
      month: "short",
      day: "numeric",
    });

  return (
    <KeyboardAwareScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
    >
      <Text style={styles.owed}>
        {owed < 0
          ? `${t("home.card_credit")}: ${formatCurrency(-owed)}`
          : `${t("home.card_owed")}: ${formatCurrency(owed)}`}
      </Text>
      <Text style={styles.question}>{question}</Text>
      <View style={styles.amountCard}>
        <View style={styles.amountRow}>
          {!symbolAfter && <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>}
          <View style={styles.amountField}>
            {!amount && (
              <View style={styles.amountPlaceholder} pointerEvents="none">
                <Text style={[styles.amount, { color: colors.textTertiary }]}>0</Text>
              </View>
            )}
            <TextInput
              value={showTyped(amount)}
              onChangeText={(text) => setAmount(readTyped(text, amount))}
              keyboardType="decimal-pad"
              autoFocus
              selectTextOnFocus
              accessibilityLabel={question}
              selectionColor={colors.primary}
              style={[styles.amount, styles.amountInput]}
            />
          </View>
          {symbolAfter && <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>}
        </View>
      </View>
      {mode === "set" && (
        <View style={styles.choice}>
          {[false, true].map((credit) => {
            const active = asCredit === credit;
            return (
              <Pressable
                key={String(credit)}
                onPress={() => {
                  if (active) return;
                  tapFeedback();
                  setAsCredit(credit);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.choiceItem, active && { backgroundColor: colors.surface }]}
              >
                <Text style={[styles.choiceText, active && { color: colors.text }]} numberOfLines={1}>
                  {credit ? t("home.card_credit") : t("home.card_owed")}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {!editing && <Text style={styles.note}>{note}</Text>}
      {duplicate && (
        <Text style={[styles.note, { color: colors.warning }]}>
          {t("home.card_duplicate", { name: duplicate.name })}
        </Text>
      )}
      <Pressable
        onPress={save}
        disabled={!canSave}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: colors.buttonPrimary },
          (!canSave || pressed) && { opacity: canSave ? 0.8 : 0.4 },
        ]}
      >
        <Text style={styles.buttonText}>
          {editing || mode !== "pay" ? t("home.card_save") : t("home.card_paid_button")}
        </Text>
      </Pressable>

      {/* The other things to do here, as plain links. */}
      <View style={styles.links}>
        {(["pay", "set", "fee"] as Mode[])
          .filter((other) => other !== mode || editing)
          .map((other) => (
            <Pressable
              key={other}
              onPress={() => startMode(other)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.link, pressed && { opacity: 0.5 }]}
            >
              <Text style={styles.linkText}>
                {other === "pay"
                  ? t("home.card_pay_title")
                  : other === "set"
                  ? t("home.card_set_link")
                  : t("home.card_fee_link")}
              </Text>
            </Pressable>
          ))}
      </View>

      {/* The day the statement is due each month. */}
      <View style={styles.dueRow}>
        <Text style={styles.dueLabel}>{t("home.card_due_day")}</Text>
        <TextInput
          value={dayText}
          onChangeText={(text) => setDayText(text.replace(/[^0-9]/g, "").slice(0, 2))}
          onEndEditing={() => saveDueDay(dayText)}
          keyboardType="number-pad"
          placeholder={t("home.card_due_last")}
          placeholderTextColor={colors.textTertiary}
          accessibilityLabel={t("home.card_due_day")}
          style={styles.dueInput}
        />
      </View>

      {/* Everything saved here, newest first: tap to correct, or delete. */}
      {history.length > 0 && (
        <View style={styles.history}>
          <Text style={styles.historyTitle}>{t("home.card_history")}</Text>
          {history.map((entry) => (
            <View key={entry.id} style={styles.historyRow}>
              <Pressable
                style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.5 }]}
                onPress={() => {
                  tapFeedback();
                  setEditing(entry);
                  setMode(entry.cardAction === "set" ? "set" : "pay");
                  setAmount(String(entry.amount));
                  setAsCredit(entry.cardAction === "set" && entry.cardCredit === true);
                }}
                accessibilityRole="button"
              >
                <Text style={styles.historyLabel}>
                  {entry.cardAction === "set"
                    ? t("home.card_history_set")
                    : t("home.card_history_paid")}{" "}
                  · {shortDay(entry.date)}
                </Text>
                {((line) =>
                  line ? (
                    <Text style={styles.historyNote}>
                      {t(line.older ? "card.answer_older" : "card.answer_credit", { amount: formatCurrency(line.amount) })}
                      {" · "}
                      <Text style={styles.historyChange} onPress={() => changeAnswer(entry, line.extra)} accessibilityRole="button">
                        {t("common.change")}
                      </Text>
                    </Text>
                  ) : null)(answerLineOf(entry))}
              </Pressable>
              <Text style={styles.historyAmount}>
                {entry.cardAction === "set" && entry.cardCredit === true
                  ? `${t("home.card_credit")} ${formatCurrency(entry.amount)}`
                  : formatCurrency(entry.amount)}
              </Text>
              <Pressable
                onPress={() => remove(entry)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={t("common.delete")}
                style={({ pressed }) => [styles.trash, pressed && { opacity: 0.5 }]}
              >
                <Ionicons name="trash-outline" size={18} color={colors.textTertiary} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </KeyboardAwareScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 20, paddingBottom: 48 },
    historyNote: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
    historyChange: { fontSize: 13, color: colors.primary, fontWeight: "600" },
    owed: { fontSize: 15, fontWeight: "600", color: colors.textSecondary, marginTop: 4 },
    question: { fontSize: 22, fontWeight: "700", color: colors.text, marginTop: 8 },
    amountCard: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingVertical: 10,
      marginTop: 18,
      marginBottom: 14,
    },
    amountRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    amountSymbol: { fontSize: 40, fontWeight: "700", color: colors.textTertiary },
    amountField: { flex: 1, height: 60, justifyContent: "center" },
    amountPlaceholder: { position: "absolute", top: 0, bottom: 0, left: 0, justifyContent: "center" },
    amountInput: { height: 60, paddingVertical: 0 },
    amount: { fontSize: 40, fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"] },
    note: { fontSize: 15, lineHeight: 20, color: colors.textSecondary, marginBottom: 12, paddingHorizontal: 4 },
    button: { minHeight: 52, borderRadius: 16, alignItems: "center", justifyContent: "center", marginTop: 8 },
    buttonText: { fontSize: 17, fontWeight: "600", color: "#ffffff" },
    links: { alignItems: "center", marginTop: 8 },
    choice: {
      flexDirection: "row",
      backgroundColor: colors.border,
      borderRadius: 999, borderCurve: "continuous",
      padding: 2,
      marginBottom: 12,
    },
    choiceItem: { flex: 1, minHeight: 36, borderRadius: 999, borderCurve: "continuous", alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
    choiceText: { fontSize: 15, fontWeight: "600", color: colors.textSecondary },
    link: { paddingVertical: 12 },
    linkText: { fontSize: 15, fontWeight: "600", color: colors.primary },
    dueRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: colors.surface,
      borderRadius: 16,
      paddingHorizontal: 16,
      minHeight: 52,
      marginTop: 12,
    },
    dueLabel: { fontSize: 16, color: colors.text },
    dueInput: { fontSize: 16, color: colors.text, minWidth: 90, textAlign: "right" },
    history: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      paddingHorizontal: 16,
      paddingVertical: 6,
      marginTop: 16,
    },
    historyTitle: { fontSize: 13, fontWeight: "600", color: colors.textSecondary, paddingVertical: 8 },
    historyRow: { flexDirection: "row", alignItems: "center", minHeight: 48, gap: 10 },
    historyLabel: { fontSize: 15, color: colors.text },
    historyAmount: { fontSize: 15, fontWeight: "600", color: colors.text, fontVariant: ["tabular-nums"] },
    trash: { padding: 4 },
  });
