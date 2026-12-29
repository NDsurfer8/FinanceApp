import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { answeredRowsOf, withChangedSameDayAnswer } from "../services/balanceMoment";
import { updateAnswersOf, withUpdateAnswer } from "../services/updateQuestions";
import { updateTransaction } from "../services/userData";
import { readTyped, showTyped } from "../utils/amountTyping";
import { moneyDigits } from "../utils/money";
import { GeekSays } from "../components/GeekSays";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { HeaderButton } from "../components/ui/HeaderButton";
import { showToast } from "../components/Toast";
import { useAuth } from "../hooks/useAuth";
import { isDueToday, isLateItem, planCorrection, undoBalanceLine } from "../services/correction";
import { SameDayChoice } from "../components/SameDayChoice";
import { aheadTodayOf, answersOf, overdueOf, startsTicked, useSaveBalance } from "../hooks/useSaveBalance";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { tapFeedback } from "../utils/feedback";

/**
 * Putting the budget right without entering every small thing: the user
 * types the balance their bank shows, and one correction is saved for the
 * difference. The bills still to come out are taken off for them, and the
 * result is shown before saving: what is left until the next payday while
 * more pay is to come, otherwise what is left for the month.
 */
export const CatchUpScreen: React.FC<{ navigation: any; route?: any }> = ({
  navigation,
  route,
}) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter } =
    useCurrency();
  const { transactions, recurringTransactions, updateTransactionsOptimistically } = useData();
  // Saving the balance, as setup's bank step does too (see useSaveBalance).
  const { saveBalance, resetBalance, goal, carried } = useSaveBalance();
  const [amount, setAmount] = useState("");
  // An overdrawn account: the keypad has no minus key, so a button says it.
  // It starts the way the app has the balance now (on when that is below
  // zero, so the button and the grey number agree) until it is tapped.
  const [signChoice, setSignChoice] = useState<boolean | null>(null);
  // "How this works": folded away until asked for.
  const [showHow, setShowHow] = useState(false);
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const symbolAfter = isCurrencySymbolAfter();


  // Bills whose day has passed without being ticked, pay whose day has
  // passed without being marked received, and everything due today,
  // autopay and direct deposit included. Someone catching up has often
  // paid or been paid without saying so: the bank balance then already
  // shows it, and counting it again (a bill taken off twice, pay counted
  // once in the balance and once as still to come) would be wrong. So each
  // is asked about. Those due before today start at the cautious answer
  // (startsTicked); those due today ask "Already in this balance?" (README
  // D19) and start unanswered (or at a "No" given earlier today).
  // Spending and income entered ahead for today are asked about too (D19).
  const overdue = useMemo(
    () => [...overdueOf(transactions, recurringTransactions), ...aheadTodayOf(transactions)],
    [transactions, recurringTransactions]
  );
  const today = new Date();
  // README §8.5 P-4: late pay (past its day, not received) is asked like
  // today's items, "Already in this balance?", and starts unanswered: left
  // so, it is "in question" (never counted again on top of this balance).
  // Late bills keep their tick: not ticked, they stay due.
  const lateYesNo = (bill: any) => !isDueToday(bill, today) && isLateItem(bill) && bill.type === "income";
  const earlier = overdue.filter((bill: any) => !isDueToday(bill, today) && !lateYesNo(bill));
  const dueToday = overdue.filter((bill: any) => isDueToday(bill, today) || lateYesNo(bill));
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const marked = (bill: any): boolean | undefined =>
    answers[bill.id] ??
    (isDueToday(bill, new Date())
      ? bill.sameDayAnswer === false
        ? false
        : undefined
      : isLateItem(bill)
      ? // P-4: late pay and late bills start unanswered (a tick is Yes; untouched is no answer).
        undefined
      : startsTicked(bill));
  const { payments, sameDayIn, lateAsked } = useMemo(
    () => answersOf(overdue, marked, user?.uid || ""),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [overdue, answers, user?.uid]
  );
  const withPayments = useMemo(
    () => [
      ...transactions,
      ...payments.map((entry, index) => ({ ...entry, id: `temp-paid-catchup-${index}` })),
    ],
    [transactions, payments]
  );

  // Where the balance stands by the app's own record, before anything is
  // typed (it does not depend on what is typed).
  const belowZeroNow = useMemo(
    () =>
      planCorrection({
        transactions: withPayments,
        recurringTransactions,
        goal,
        now: new Date(),
        carried,
        sameDayIn,
        lateAsked,
      }).appBalance < 0,
    [withPayments, recurringTransactions, goal, carried, sameDayIn, lateAsked]
  );
  const overdrawn = signChoice ?? belowZeroNow;
  const target = (overdrawn ? -1 : 1) * parseFloat(amount);
  const typed = amount !== "" && !Number.isNaN(target);
  const canSave = typed && !!user?.uid;

  // What saving would do, worked out as the balance is typed: the bills
  // still to come out are taken off, and what that leaves is shown. Before
  // anything is typed it shows where things stand now.
  const plan = useMemo(
    () =>
      planCorrection({
        transactions: withPayments,
        recurringTransactions,
        goal,
        now: new Date(),
        balance: typed ? target : undefined,
        carried,
        sameDayIn,
        lateAsked,
      }),
    [withPayments, recurringTransactions, goal, typed, target, carried, sameDayIn, lateAsked]
  );
  const { replaced } = plan;
  const until = plan.until
    ? new Date(plan.until).toLocaleDateString(i18n.language, {
        month: "short",
        day: "numeric",
      })
    : "";

  const save = () => {
    if (!canSave) return;
    if (!saveBalance(target, payments, sameDayIn, lateAsked)) return;
    showToast({ message: t("home.catch_up_done") });
    navigation.goBack();
  };

  // Takes the correction back out, returning to what the app works out from
  // the entries alone.
  const reset = () => {
    if (!resetBalance()) return;
    showToast({ message: t("home.catch_up_done") });
    navigation.goBack();
  };

  const saveRef = useRef(save);
  saveRef.current = save;
  useLayoutEffect(() => {
    navigation.setOptions({
      title: t("home.catch_up_title"),
      headerRight: () => (
        <HeaderButton
          label={t("common.save")}
          disabled={!canSave}
          onPress={() => saveRef.current()}
        />
      ),
    });
  }, [navigation, canSave, t]);

  return (
    <KeyboardAwareScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
    >
      <Text style={styles.question}>{t("home.catch_up_balance_question")}</Text>
      {/* Money in the account, or below zero: said in words, since the
          keypad has no minus key. It starts the way the app has the
          balance now. */}
      <View style={styles.signSwitch} accessibilityRole="radiogroup">
        {([false, true] as const).map((below) => {
          const on = overdrawn === below;
          return (
            <Pressable
              key={String(below)}
              onPress={() => {
                if (!on) tapFeedback();
                setSignChoice(below);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on === true }}
              style={[
                styles.signOption,
                on && {
                  backgroundColor: below ? colors.warning : colors.surfaceSolid,
                },
              ]}
            >
              <Text
                style={[
                  styles.signOptionText,
                  on && { color: below ? "#ffffff" : colors.text },
                ]}
                numberOfLines={1}
              >
                {t(below ? "home.overdrawn" : "home.in_account")}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.amountCard}>
        <View style={styles.amountRow}>
          {!symbolAfter && (
            <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>
          )}
          <View style={styles.amountField}>
            {/* Before anything is typed: the balance as the app has it now,
                in grey, so it is plain whether it is off. Typing replaces
                it; if it is right, there is nothing to do. */}
            {!amount && (
              <View style={styles.amountPlaceholder} pointerEvents="none">
                <Text
                  style={[styles.amount, { color: colors.textTertiary }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {plan.appBalance < 0 && !overdrawn ? "−" : ""}
                  {showTyped(Math.abs(plan.appBalance).toFixed(moneyDigits()))}
                </Text>
              </View>
            )}
            <TextInput
              value={showTyped(amount)}
              onChangeText={(value) => setAmount(readTyped(value, amount))}
              keyboardType="decimal-pad"
              autoFocus
              accessibilityLabel={t("home.catch_up_balance_question")}
              selectionColor={colors.primary}
              // Amber while it is below zero, as the switch above says.
              style={[styles.amount, styles.amountInput, overdrawn && { color: colors.warning }]}
            />
          </View>
          {symbolAfter && (
            <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>
          )}
        </View>
      </View>
      {/* Bills past their day and not ticked: paid already, or not? */}
      {earlier.length > 0 && (
        <View style={styles.working}>
          <Text style={[styles.workingLabel, styles.workingStrong, { marginBottom: 4 }]}>
            {t("home.catch_up_overdue")}
          </Text>
          {earlier.map((bill: any) => {
            const on = marked(bill);
            return (
              <Pressable
                key={bill.id}
                onPress={() => {
                  tapFeedback();
                  setAnswers((given) => ({ ...given, [bill.id]: on !== true }));
                }}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={({ pressed }) => [styles.workingRow, pressed && { opacity: 0.6 }]}
              >
                <Ionicons
                  name={on === true ? "checkmark-circle" : "ellipse-outline"}
                  size={22}
                  color={on === true ? colors.success : colors.textTertiary}
                />
                <Text style={[styles.workingLabel, { marginLeft: 8 }]} numberOfLines={1}>
                  {bill.description} ·{" "}
                  {new Date(bill.date).toLocaleDateString(i18n.language, {
                    month: "short",
                    day: "numeric",
                  })}
                </Text>
                <Text
                  style={[
                    styles.workingValue,
                    bill.type === "income" && { color: colors.success },
                  ]}
                >
                  {bill.type === "income" ? "+" : ""}
                  {formatCurrency(bill.amount)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {/* Pay and bills due today: already in this balance, or not yet
          (README D19)? Left unanswered, nothing is counted twice. */}
      {dueToday.length > 0 && (
        <View style={styles.working}>
          <Text style={[styles.workingLabel, styles.workingStrong, { marginBottom: 4 }]}>
            {t("home.same_day_question")}
          </Text>
          {dueToday.map((bill: any) => (
            <View key={bill.id} style={styles.workingRow}>
              <Text style={styles.workingLabel} numberOfLines={1}>
                {bill.description || (bill.type === "card" ? t("home.card_title") : "")}
              </Text>
              <Text style={[styles.workingValue, bill.type === "income" && { color: colors.success }]}>
                {bill.type === "income" ? "+" : ""}
                {formatCurrency(bill.amount)}
              </Text>
              <SameDayChoice
                value={marked(bill)}
                label={bill.description || (bill.type === "card" ? t("home.card_title") : "")}
                onChange={(value) => setAnswers((given) => ({ ...given, [bill.id]: value }))}
              />
            </View>
          ))}
        </View>
      )}
      {/* The working, so the number on the Budget card is no surprise:
          the balance, less what still has to come out of it. */}
      {typed && (
        <View style={styles.working}>
          <View style={styles.workingRow}>
            <Text style={styles.workingLabel}>{t("home.balance")}</Text>
            <Text style={styles.workingValue}>{formatCurrency(target)}</Text>
          </View>
          {/* What earlier months left over is in the bank too, kept apart
              from the month's money (until payday it counts as money in
              hand, so it is not taken off then). */}
          {!until && plan.carried > 0 && (
            <View style={styles.workingRow}>
              <Text style={styles.workingLabel}>{t("home.savings_note")}</Text>
              <Text style={styles.workingValue}>−{formatCurrency(plan.carried)}</Text>
            </View>
          )}
          {/* Money moved into the savings jar: in the bank, not to spend.
              Taken back out (more than moved in): money to spend again. */}
          {plan.held !== 0 && (
            <View style={styles.workingRow}>
              <Text style={styles.workingLabel}>{t(plan.held > 0 ? "savings.title" : "savings.taken")}</Text>
              <Text style={styles.workingValue}>
                {plan.held > 0 ? "−" : "+"}
                {formatCurrency(Math.abs(plan.held))}
              </Text>
            </View>
          )}
          {plan.toCome > 0 && (
            <View style={styles.workingRow}>
              <Text style={styles.workingLabel}>{t("home.expected_total")}</Text>
              <Text style={styles.workingValue}>
                +{formatCurrency(plan.toCome)}
              </Text>
            </View>
          )}
          {plan.bills > 0 && (
            <View style={styles.workingRow}>
              <Text style={styles.workingLabel}>
                {until
                  ? t("home.bills_before", { date: until })
                  : t("home.bills_to_pay")}
              </Text>
              <Text style={styles.workingValue}>
                −{formatCurrency(plan.bills)}
              </Text>
            </View>
          )}
          {/* Kept for bills after payday that a later paycheck can't cover. */}
          {plan.ahead > 0 && (
            <View style={styles.workingRow}>
              <Text style={styles.workingLabel}>{t("how.bills_later")}</Text>
              <Text style={styles.workingValue}>
                −{formatCurrency(plan.ahead)}
              </Text>
            </View>
          )}
          {/* Still in the bank, but already counted as spent: it goes out
              when the card is paid. */}
          {plan.owed !== 0 && (
            <View style={styles.workingRow}>
              <Text style={styles.workingLabel}>
                {plan.owed > 0 ? t("home.card_owed") : t("home.card_credit")}
              </Text>
              <Text style={styles.workingValue}>
                {plan.owed > 0 ? "−" : "+"}
                {formatCurrency(Math.abs(plan.owed))}
              </Text>
            </View>
          )}
          {plan.saving > 0 && (
            <View style={styles.workingRow}>
              <Text style={styles.workingLabel}>{t("home.save_title")}</Text>
              <Text style={styles.workingValue}>
                −{formatCurrency(plan.saving)}
              </Text>
            </View>
          )}
          <View style={[styles.workingRow, styles.workingTotal]}>
            <Text style={[styles.workingLabel, styles.workingStrong]}>
              {plan.result < 0
                ? until
                  ? t("home.short_until", { date: until })
                  : t(plan.intoSavings ? "home.into_savings" : "home.over_by")
                : until
                ? t("home.until_date", { date: until })
                : t("home.this_month")}
            </Text>
            <Text
              style={[
                styles.workingValue,
                styles.workingStrong,
                plan.result < 0 && { color: colors.warning },
              ]}
            >
              {formatCurrency(Math.abs(plan.result))}
            </Text>
          </View>
        </View>
      )}
      {/* Below the working, once it shows: with money owed on a card
          taken off the balance, the Geek says why (only then). */}
      {typed && plan.owed > 0 && (
        <GeekSays
          tip="balance_card"
          style={styles.geekBelow}
          text={t("home.catch_up_geek_card", { amount: formatCurrency(plan.owed) })}
          mood="fine"
        />
      )}
      {/* A balance was given this month: the way to take it back. */}
      {replaced.length > 0 && (
        <Pressable
          onPress={reset}
          accessibilityRole="button"
          style={({ pressed }) => [styles.reset, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="arrow-undo" size={18} color={colors.primary} />
          <Text style={styles.resetText}>
            {/* Below zero: how far over (or short), never "back to 0 left". */}
            {(() => {
              const line = undoBalanceLine(plan);
              const amount = formatCurrency(line.amount);
              return t(line.key, { left: amount, amount });
            })()}
          </Text>
        </Pressable>
      )}
      {/* README §8.5 round 3 (P-13): the answers given with this month's
          newest balance, each changeable on purpose ("Change"): the only way
          a stored answer is reversed. */}
      {(() => {
        const newest = [...replaced].sort((a: any, b: any) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))[0];
        if (!newest) return null;
        return answeredRowsOf(newest, recurringTransactions, transactions).map((row) => (
          <Pressable
            key={row.id}
            onPress={() => {
              tapFeedback();
              const changed = withChangedSameDayAnswer(newest, row.id, !row.answer, Date.now());
              updateTransactionsOptimistically((current: any[]) => current.map((item) => (item.id === newest.id ? changed : item)));
              updateTransaction(changed).catch(() => {});
            }}
            accessibilityRole="button"
            hitSlop={8}
            style={({ pressed }) => [styles.howLink, pressed && { opacity: 0.6 }]}
          >
            <Text style={styles.howLinkText}>
              {`${row.name}: ${t("balance.answer_line", { answer: t(row.answer ? "common.yes" : "common.no") })} · ${t("common.change")}`}
            </Text>
          </Pressable>
        ));
      })()}
      {/* README §8.5 round 3 (D3): the update-day answers, each changeable
          the same way. */}
      {updateAnswersOf(transactions).map((entry: any) => (
        <Pressable
          key={`update-${entry.id}`}
          onPress={() => {
            tapFeedback();
            const changed = withUpdateAnswer(entry, !entry.inBalance);
            updateTransactionsOptimistically((current: any[]) => current.map((item) => (item.id === entry.id ? changed : item)));
            updateTransaction(changed).catch(() => {});
          }}
          accessibilityRole="button"
          hitSlop={8}
          style={({ pressed }) => [styles.howLink, pressed && { opacity: 0.6 }]}
        >
          <Text style={styles.howLinkText}>
            {`${entry.description || entry.category}: ${t("balance.answer_line", { answer: t(entry.inBalance ? "common.yes" : "common.no") })} · ${t("common.change")}`}
          </Text>
        </Pressable>
      ))}
      {/* How it works, for anyone who wants to know; folded away. */}
      <Pressable
        onPress={() => {
          tapFeedback();
          setShowHow((open) => !open);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: showHow }}
        hitSlop={8}
        style={({ pressed }) => [styles.howLink, pressed && { opacity: 0.6 }]}
      >
        <Ionicons name="information-circle-outline" size={18} color={colors.textSecondary} />
        <Text style={styles.howLinkText}>{t("home.catch_up_how")}</Text>
        <Ionicons name={showHow ? "chevron-up" : "chevron-down"} size={16} color={colors.textSecondary} />
      </Pressable>
      {showHow &&
        (["home.catch_up_how_1", "home.catch_up_how_2", "home.catch_up_how_3"] as const).map((key) => (
          <Text key={key} style={styles.howText}>
            {t(key)}
          </Text>
        ))}
    </KeyboardAwareScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 20, paddingBottom: 48 },
    question: {
      fontSize: 22,
      fontWeight: "700",
      color: colors.text,
      marginTop: 8,
    },
    amountCard: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingVertical: 10,
      marginTop: 12,
      marginBottom: 14,
    },
    amountRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    // In the account | Overdrawn: two halves, the one that applies filled.
    signSwitch: {
      flexDirection: "row",
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 999,
      borderCurve: "continuous",
      padding: 3,
      marginTop: 18,
    },
    signOption: {
      flex: 1,
      alignItems: "center",
      paddingVertical: 9,
      borderRadius: 999,
      borderCurve: "continuous",
    },
    signOptionText: { fontSize: 15, fontWeight: "600", color: colors.textSecondary },
    geekBelow: { marginTop: 4, marginBottom: 12 },
    amountSymbol: {
      fontSize: 40,
      fontWeight: "700",
      color: colors.textTertiary,
    },
    amountField: { flex: 1, height: 60, justifyContent: "center" },
    amountPlaceholder: {
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      justifyContent: "center",
    },
    amountInput: { height: 60, paddingVertical: 0 },
    amount: {
      fontSize: 40,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    reset: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 56,
      marginTop: 18,
      paddingHorizontal: 18,
      borderRadius: 16,
      backgroundColor: colors.surface,
    },
    resetText: {
      flex: 1,
      fontSize: 16,
      fontWeight: "600",
      color: colors.primary,
    },
    howLink: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "center", marginTop: 22, paddingVertical: 6 },
    howLinkText: { fontSize: 15, fontWeight: "600", color: colors.textSecondary },
    howText: { fontSize: 15, lineHeight: 20, color: colors.textSecondary, marginTop: 8, paddingHorizontal: 6 },
    working: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingVertical: 10,
      marginBottom: 14,
    },
    workingRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingVertical: 6,
    },
    workingTotal: {
      marginTop: 4,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    workingLabel: { flex: 1, fontSize: 15, color: colors.textSecondary },
    workingValue: {
      fontSize: 15,
      color: colors.textSecondary,
      fontVariant: ["tabular-nums"],
    },
    workingStrong: { fontSize: 17, fontWeight: "700", color: colors.text },
  });
