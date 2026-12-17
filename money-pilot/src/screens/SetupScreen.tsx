import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIsGuest } from "../hooks/useIsGuest";
import { readTyped, showTyped } from "../utils/amountTyping";
import { BackHandler, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import Animated, {
  SlideInLeft,
  SlideInRight,
  SlideOutLeft,
  SlideOutRight,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { AnimatedAmount } from "../components/ui/AnimatedAmount";
import { GeekSays } from "../components/GeekSays";
import { SetupChecklist, SetupStep, useSetupChecklist } from "../components/SetupChecklist";
import { FirstNumber } from "../components/FirstNumber";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useData } from "../contexts/DataContext";
import { useBudgetMonth } from "../hooks/useBudgetMonth";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";
import { answersOf, historyTicksFor, overdueOf, startsTicked, useSaveBalance } from "../hooks/useSaveBalance";
import { isDueToday } from "../services/correction";
import { useAuth } from "../hooks/useAuth";
import { isCorrection, summarizeMonth, toCents } from "../services/monthSummary";
import { isOccurrence, periodDays, semiDaysOf } from "../services/recurring";
import { seeThrough } from "../utils/color";
import { successFeedback, tapFeedback } from "../utils/feedback";
import type { PaidWith } from "../utils/paidWith";

const ORDER: SetupStep[] = ["pay", "bills", "paidWith", "balance"];
// The slides: all the steps (0), one per step (1 to 4), then the number (5).
const NUMBER = ORDER.length + 1;
const SLIDE_MS = 300;

/**
 * Getting started, as slides. The first shows every step; each step has a
 * slide of its own, with the Budget Geek saying what it is for; the last
 * shows the first daily number being worked out. Adding pay and bills uses
 * the app's own Add screen. Finished, it closes onto Today, all set up.
 */
export const SetupScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter } = useCurrency();
  const { user } = useAuth();
  const { saveBalance } = useSaveBalance();
  const [typed, setTyped] = useState("");
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const isGuest = useIsGuest();
  const setup = useSetupChecklist(false);
  const b = useBudgetMonth();
  const { transactions, recurringTransactions } = useData();
  // Setup is about this month, whichever month was on screen before.
  const { setSelectedMonth } = useSelectedMonth();
  useEffect(() => {
    setSelectedMonth(new Date());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [slide, setSlide] = useState(0);
  const [forward, setForward] = useState(true);
  const go = useCallback((to: number, ahead = true) => {
    tapFeedback();
    setForward(ahead);
    setSlide(to);
  }, []);

  // How often a repeating one comes, in the words the Add screen uses.
  const howOften = (template: any) => {
    const days = periodDays(template);
    if (days === 7) return t("quick.repeats_weekly");
    if (days === 14) return t("quick.repeats_biweekly");
    if (semiDaysOf(template)) return t("quick.repeats_semimonthly");
    if (template.frequency === "quarterly") return t("export.quarterly");
    if (template.frequency === "yearly") return t("export.yearly");
    return t("quick.repeats_monthly");
  };
  // A repeating pay or bill is changed the way Plan does it: by opening one
  // of its coming dates (this month's, or the next month it falls in).
  const nextOf = (templateId: string) => {
    const now = new Date();
    for (let ahead = 0; ahead < 13; ahead++) {
      const month = new Date(now.getFullYear(), now.getMonth() + ahead, 1);
      const { income, expenses } = summarizeMonth(
        transactions,
        recurringTransactions,
        month.getFullYear(),
        month.getMonth()
      );
      const found = [...income, ...expenses]
        .filter((tx: any) => tx.recurringTransactionId === templateId && isOccurrence(tx))
        .sort((a: any, b: any) => a.date - b.date)[0];
      if (found) return found;
    }
    return null;
  };
  const edit = (transaction: any) => {
    if (!transaction) return;
    tapFeedback();
    navigation.navigate("AddTransaction", { type: transaction.type, editMode: true, transaction });
  };
  // What has been added so far: each pay and each bill once, with how often.
  // Tapping one opens it to change.
  // Only those with a date still to come: one ended ("this and later"
  // deleted) is gone from the list, as it is from Plan.
  const nextDates = useMemo(
    () => new Map(recurringTransactions.map((item: any) => [item.id, nextOf(item.id)])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions]
  );
  const repeating = (type: "income" | "expense") =>
    recurringTransactions
      .filter((item: any) => item?.type === type && item?.isActive !== false && nextDates.get(item.id))
      .map((item: any) => ({
        id: item.id,
        name: item.name || item.description,
        amount: item.amount,
        often: howOften(item),
        open: () => edit(nextDates.get(item.id)),
      }));
  const pays = [
    ...repeating("income"),
    ...transactions
      .filter((tx: any) => tx?.type === "income" && !tx.recurringTransactionId && !isCorrection(tx) && !tx.refund)
      .map((tx: any) => ({
        id: tx.id,
        name: tx.description,
        amount: tx.amount,
        often: t("quick.repeats_none"),
        open: () => edit(tx),
      })),
  ];
  const bills = repeating("expense");
  const balanceSet = [...b.income, ...b.expenses].some(isCorrection);

  const done: Record<SetupStep, boolean> = {
    // Done only while there is pay: deleting it all opens the step again.
    pay: setup.payDone && pays.length > 0,
    bills: setup.billsDone,
    paidWith: !!setup.paidWith,
    balance: balanceSet || setup.balanceSkipped,
  };
  const next = ORDER.find((step) => !done[step]) ?? null;
  const slideOf = (step: SetupStep | null) => (step ? ORDER.indexOf(step) + 1 : NUMBER);

  // A step just finished: on to the next one not done yet, or the number.
  const after = (finished: SetupStep) =>
    go(slideOf(ORDER.find((step) => step !== finished && !done[step]) ?? null));

  // The bank balance, typed right on its slide. Bills and pay dated before
  // today are taken as paid and received: someone starting out has almost
  // always paid them already, and the bank balance shows it (counting them
  // again would make the number too low). One can be unticked on Plan.
  // Those due today, autopay and direct deposit included, may or may not
  // be in the balance yet: they are asked about, as on Update balance (D6),
  // each starting at the cautious answer.
  const dueToday = useMemo(
    () => overdueOf(transactions, recurringTransactions).filter((item: any) => isDueToday(item, new Date())),
    [transactions, recurringTransactions]
  );
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const marked = (item: any) => answers[item.id] ?? startsTicked(item);
  const balanceAnswers = (uid: string) => {
    const now = new Date();
    const asked = answersOf(dueToday, marked, uid, now.getTime());
    return {
      // What was due before today is history, held by the balance given.
      paid: [...historyTicksFor(transactions, recurringTransactions, uid, now), ...asked.payments],
      notInBalance: asked.notInBalance,
    };
  };
  const balance = parseFloat(typed);
  const canSaveBalance = typed !== "" && Number.isFinite(balance) && !!user?.uid;
  const saveTyped = () => {
    if (!canSaveBalance || !user?.uid) return;
    const { paid, notInBalance } = balanceAnswers(user.uid);
    if (saveBalance(balance, paid, notInBalance)) {
      setup.rememberBalance(balance);
      after("balance");
    }
  };

  // The balance was given against the pay and bills as they were then.
  // Adding, changing or removing one afterwards would count it twice (or
  // not at all), so the same balance is given again: the bank still shows
  // what was typed.
  const enteredKey = JSON.stringify([
    recurringTransactions.map((item: any) => [item.id, item.amount, item.frequency, item.everyDays, item.startDate, item.endDate, item.isActive, item.autoPay]),
    transactions
      .filter((tx: any) => tx?.type === "income" && !tx.recurringTransactionId && !isCorrection(tx))
      .map((tx: any) => [tx.id, tx.amount, tx.date]),
  ]);
  const seenKey = useRef(enteredKey);
  const [giveAgain, setGiveAgain] = useState(false);
  useEffect(() => {
    if (enteredKey === seenKey.current) return;
    seenKey.current = enteredKey;
    if (setup.balanceGiven !== null) setGiveAgain(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enteredKey]);
  useEffect(() => {
    if (!giveAgain || setup.balanceGiven === null || !user?.uid) return;
    const { paid, notInBalance } = balanceAnswers(user.uid);
    // Busy with the last one: tried again when the list next changes.
    if (saveBalance(setup.balanceGiven, paid, notInBalance)) setGiveAgain(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [giveAgain, transactions, recurringTransactions]);

  // Back goes to the list of steps; from there, nowhere (setup is the way in).
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (slide > 0) go(0, false);
        return true;
      });
      return () => sub.remove();
    }, [slide, go])
  );

  const add = (type: "income" | "expense") => {
    tapFeedback();
    const now = new Date();
    navigation.navigate("AddTransaction", {
      type,
      repeats: true,
      selectedMonth: new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
    });
  };
  const finish = () => {
    successFeedback();
    setup.finish();
    navigation.goBack();
  };

  const progress = slide === NUMBER ? 1 : ORDER.filter((step) => done[step]).length / ORDER.length;
  const [trackWidth, setTrackWidth] = useState(0);
  const bar = useAnimatedStyle(
    () => ({ width: withTiming(progress * trackWidth, { duration: 350 }) }),
    [progress, trackWidth]
  );

  const list = (
    items: { id: string; name: string; amount: number; often: string; open: () => void }[],
    icon: keyof typeof Ionicons.glyphMap,
    tint: string
  ) =>
    items.length > 0 && (
      <View style={styles.list}>
        {items.map((item) => (
          <Pressable
            key={item.id}
            onPress={item.open}
            accessibilityRole="button"
            style={({ pressed }) => [styles.item, pressed && { opacity: 0.6 }]}
          >
            <View style={[styles.itemIcon, { backgroundColor: seeThrough(tint, 0.16) }]}>
              <Ionicons name={icon} size={18} color={tint} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemName} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={styles.itemOften}>{item.often}</Text>
            </View>
            <Text style={styles.itemAmount}>{formatCurrency(Number(item.amount) || 0)}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
          </Pressable>
        ))}
      </View>
    );

  // The month so far, as pay and bills are added: what comes in, what the
  // bills take, and what that leaves. Every payday in the month counts (pay
  // every two weeks comes two or three times).
  const payMonth = b.month.earned;
  const leftMonth = toCents(payMonth - b.billsTotal);
  const sumRow = (label: string, value: number, total = false) => (
    <View style={[styles.sumRow, total ? styles.sumTotal : {}]}>
      <Text style={[styles.sumLabel, total ? styles.sumBold : {}]}>{label}</Text>
      <AnimatedAmount
        value={value}
        format={(amount) => (amount < 0 ? `−${formatCurrency(-amount)}` : formatCurrency(amount))}
        style={[styles.sumValue, total ? styles.sumBold : {}, total && value < 0 ? { color: colors.warning } : {}]}
      />
    </View>
  );

  const button = (label: string, onPress: () => void, kind: "main" | "plain" | "outline" = "main", disabled = false, icon?: keyof typeof Ionicons.glyphMap) => (
    <PressableScale
      haptic
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      style={[
        styles.button,
        kind === "outline" ? styles.outline : kind === "plain" ? styles.plain : {},
        disabled ? { opacity: 0.4 } : {},
      ]}
    >
      {icon && <Ionicons name={icon} size={18} color={kind === "main" ? colors.buttonText : colors.primary} />}
      <Text style={[styles.buttonText, kind !== "main" && { color: colors.primary }]}>{label}</Text>
    </PressableScale>
  );

  const page = (say: string, mood: "rich" | "fine", body: React.ReactNode, footer: React.ReactNode) => (
    <>
      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <GeekSays text={say} mood={mood} />
        <View style={styles.content}>{body}</View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>{footer}</View>
    </>
  );

  // Debit or credit for everyday purchases: what Quick add and the Add
  // screen start on (switching there changes it from then on).
  const choice = (value: PaidWith, icon: keyof typeof Ionicons.glyphMap) => {
    const on = setup.paidWith === value;
    return (
      <PressableScale
        key={value}
        haptic
        onPress={() => {
          setup.choosePaidWith(value);
          setTimeout(() => after("paidWith"), 250);
        }}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        style={[styles.choice, on ? { borderColor: colors.primary, backgroundColor: seeThrough(colors.primary, 0.12) } : {}]}
      >
        <Ionicons name={icon} size={30} color={colors.primary} />
        <Text style={styles.choiceText}>{t(`home.${value}`)}</Text>
        <Text style={styles.choiceNote}>{t(`setup.${value}_note`)}</Text>
      </PressableScale>
    );
  };

  const slides: Record<number, () => React.ReactNode> = {
    0: () =>
      page(
        t("setup.say_intro"),
        "rich",
        <>
          <SetupChecklist done={done} next={next} onOpen={(step) => go(slideOf(step))} />
          {/* Joining a partner's budget: nothing of one's own to set up.
              Setup only ends once they have joined (see ShareBudget), so
              backing out of it without joining comes back here. */}
          {button(
            t("setup.joining"),
            () => {
              navigation.goBack();
              navigation.navigate("ShareBudget");
            },
            "plain"
          )}
          {/* A guest who already has an account (set up on another phone,
              or before): sign in to it instead. Setup stays waiting here
              in case they come back without signing in; an account that
              already has a budget never sees it. */}
          {isGuest &&
            button(
              t("guest.have_account"),
              () => {
                navigation.goBack();
                navigation.navigate("SignIn");
              },
              "plain"
            )}
        </>,
        button(t(next === "pay" && !pays.length ? "setup.go" : "setup.continue"), () => go(slideOf(next)))
      ),
    1: () =>
      page(
        t("setup.say_pay"),
        "rich",
        <>
          {list(pays, "cash", colors.success)}
          {pays.length > 0 && <View style={styles.sum}>{sumRow(t("setup.pay_month"), payMonth, true)}</View>}
          {button(t("setup.add_pay"), () => add("income"), "outline", false, "add")}
        </>,
        button(t("onboarding.pay_done"), () => {
          setup.markPayDone();
          after("pay");
        }, "main", pays.length === 0)
      ),
    2: () =>
      page(
        t("setup.say_bills"),
        "fine",
        <>
          {list(bills, "home", colors.warning)}
          <View style={styles.sum}>
            {sumRow(t("setup.pay_month"), payMonth)}
            {sumRow(t("how.bills"), -b.billsTotal)}
            {sumRow(t("how.total"), leftMonth, true)}
          </View>
          {button(t("setup.add_bill"), () => add("expense"), "outline", false, "add")}
        </>,
        button(t(bills.length ? "onboarding.bills_done" : "onboarding.no_bills"), () => {
          setup.markBillsDone();
          after("bills");
        })
      ),
    3: () =>
      page(
        t("setup.say_paid_with"),
        "fine",
        <View style={styles.choices}>
          {choice("debit", "card-outline")}
          {choice("credit", "card")}
        </View>,
        null
      ),
    4: () =>
      page(
        t("setup.say_balance"),
        "fine",
        <>
          <View style={styles.amountField}>
            {!isCurrencySymbolAfter() && <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>}
            <TextInput
              value={showTyped(typed)}
              onChangeText={(value) => setTyped(readTyped(value, typed))}
              placeholder="0"
              placeholderTextColor={colors.textTertiary}
              keyboardType="decimal-pad"
              autoFocus
              accessibilityLabel={t("onboarding.balance")}
              selectionColor={colors.primary}
              style={styles.amountInput}
            />
            {isCurrencySymbolAfter() && <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>}
          </View>
          {/* Right under the field, so the keyboard never hides them. */}
          <View style={styles.inline}>
            {button(t("common.save"), saveTyped, "main", !canSaveBalance)}
            {button(
              t(balanceSet ? "setup.continue" : "guest.not_now"),
              () => {
                if (!balanceSet) setup.skipBalance();
                after("balance");
              },
              "plain"
            )}
          </View>
          {/* Pay and bills due today: in the balance already, or not yet? */}
          {dueToday.length > 0 && (
            <View style={[styles.list, { marginTop: 20 }]}>
              <Text style={styles.itemOften}>{t("home.catch_up_overdue")}</Text>
              {dueToday.map((item: any) => {
                const on = marked(item);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      tapFeedback();
                      setAnswers((given) => ({ ...given, [item.id]: !on }));
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    style={({ pressed }) => [styles.item, pressed && { opacity: 0.6 }]}
                  >
                    <Ionicons
                      name={on ? "checkmark-circle" : "ellipse-outline"}
                      size={22}
                      color={on ? colors.success : colors.textTertiary}
                    />
                    <Text style={[styles.itemName, { flex: 1 }]} numberOfLines={1}>
                      {item.description}
                    </Text>
                    <Text style={[styles.itemAmount, item.type === "income" && { color: colors.success }]}>
                      {item.type === "income" ? "+" : ""}
                      {formatCurrency(Number(item.amount) || 0)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </>,
        null
      ),
    [NUMBER]: () => (
      <FirstNumber
        onDone={finish}
        onPlan={() => {
          finish();
          // Back to the tabs under setup (not a second copy of them).
          navigation.popTo("MainTabs", { screen: "Plan" });
        }}
      />
    ),
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      {/* Back to the list of steps, and how far along it is. */}
      <View style={styles.top}>
        <Pressable
          onPress={() => go(0, false)}
          disabled={slide === 0}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          style={[styles.back, slide === 0 && { opacity: 0 }]}
        >
          <Ionicons name="chevron-back" size={26} color={colors.primary} />
        </Pressable>
        <View style={styles.track} onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}>
          <Animated.View style={[styles.fill, bar]} />
        </View>
      </View>

      <View style={styles.stage}>
        <Animated.View
          key={slide}
          entering={(forward ? SlideInRight : SlideInLeft).duration(SLIDE_MS)}
          exiting={(forward ? SlideOutLeft : SlideOutRight).duration(SLIDE_MS)}
          style={StyleSheet.absoluteFill}
        >
          {slides[slide]()}
        </Animated.View>
      </View>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.backdrop },
    top: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, height: 44 },
    back: { width: 32, alignItems: "center" },
    track: {
      flex: 1,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.surfaceSecondary,
      overflow: "hidden",
      marginRight: 16,
    },
    fill: { height: 8, borderRadius: 4, backgroundColor: colors.primary },
    stage: { flex: 1, overflow: "hidden" },
    body: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 24 },
    content: { marginTop: 24 },
    list: { marginBottom: 16 },
    item: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    itemIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
    itemName: { fontSize: 16, fontWeight: "600", color: colors.text },
    itemOften: { fontSize: 13, color: colors.textSecondary, marginTop: 1 },
    itemAmount: { fontSize: 16, fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"] },
    footer: { paddingHorizontal: 20, paddingTop: 12, gap: 6 },
    button: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      backgroundColor: colors.primary,
      borderRadius: 16,
      paddingVertical: 16,
    },
    outline: { backgroundColor: "transparent", borderWidth: 2, borderColor: colors.primary },
    plain: { backgroundColor: "transparent" },
    buttonText: { fontSize: 17, fontWeight: "700", color: colors.buttonText },
    // The month's running total, under what has been added.
    sum: {
      marginBottom: 16,
      paddingVertical: 6,
      paddingHorizontal: 14,
      borderRadius: 16,
      backgroundColor: seeThrough(colors.primary, 0.08),
    },
    sumRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingVertical: 6 },
    sumTotal: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, marginTop: 2, paddingTop: 10 },
    sumLabel: { fontSize: 15, fontWeight: "600", color: colors.textSecondary },
    sumValue: { fontSize: 16, fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"] },
    sumBold: { fontSize: 17, fontWeight: "800", color: colors.text },
    // The bank balance, typed big on its slide.
    amountField: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      paddingVertical: 12,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: colors.primary,
      backgroundColor: colors.surfaceSolid,
    },
    amountSymbol: { fontSize: 34, fontWeight: "800", color: colors.textSecondary },
    amountInput: {
      minWidth: 80,
      fontSize: 40,
      fontWeight: "800",
      color: colors.text,
      textAlign: "center",
      fontVariant: ["tabular-nums"],
      paddingVertical: 0,
    },
    inline: { marginTop: 16, gap: 6 },
    choices: { flexDirection: "row", gap: 12 },
    choice: {
      flex: 1,
      alignItems: "center",
      gap: 8,
      paddingVertical: 24,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: colors.border,
    },
    choiceText: { fontSize: 17, fontWeight: "700", color: colors.text },
    choiceNote: { fontSize: 13, color: colors.textSecondary, textAlign: "center", paddingHorizontal: 8 },
  });
