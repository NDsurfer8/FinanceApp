import { AddTransactionScreen } from "./AddTransactionScreen";
import { readTyped, showTyped } from "../utils/amountTyping";
import { CATEGORY_NAMES, isCreditCardCategory, isRefundCategory } from "../utils/categoryNames";
import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { getLocales } from "expo-localization";
import { Image } from "expo-image";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CloseButton } from "../components/ui/SheetHeader";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { useTranslation } from "react-i18next";
import { Text, TextInput } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { Skeleton } from "../components/ui/Skeleton";
import { useAuth } from "../hooks/useAuth";
import { usePaywall } from "../hooks/usePaywall";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useData } from "../contexts/DataContext";
import { useSubscription } from "../contexts/SubscriptionContext";
import {
  getUserBudgetCategories,
  removeTransaction,
  saveTransaction,
  updateTransaction,
} from "../services/userData";
import { behindOf, keptBack, spendableToday, toCents } from "../services/monthSummary";
import { useMonthData } from "../hooks/useMonthData";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useCarryInto } from "../hooks/useCarryOver";
import { TransactionActionsService } from "../services/TransactionActionsService";
import { TransactionBusinessService } from "../services/TransactionBusinessService";
import { billReminderService } from "../services/billReminders";
import {
  FREE_QUICK_ADDS_PER_MONTH,
  ParsedEntry,
  getQuickAddUsage,
  isFreeLimitError,
  markQuickAddsUsedUp,
  isoDateToTimestamp,
  parseEntry,
  warmParseEntry,
  recordQuickAddUse,
  toIsoDate,
} from "../services/aiEntry";
import { SAMPLE_BUDGET } from "../dev/sampleBudget";
import { quickParse, typedStart } from "../services/quickParse";
import { readPaidWith, savePaidWith } from "../utils/paidWith";
import { queuePending, sendPending, tempIdOf } from "../services/outbox";
import { categoryLabel } from "../utils/categories";
import {
  entriesOfMonth,
  findBillMatch,
  findEarlyBillMatch,
  findEntryForBill,
} from "../services/recurring";
import { showToast } from "../components/Toast";
import { successFeedback, tapFeedback, warningFeedback } from "../utils/feedback";
import { entryLoggedForReview } from "../services/reviewPrompt";
import { sortUnderstood } from "../services/quickAddRules";
import { cleanTypedAmount } from "../utils/typedAmount";
import { cardEntry, cardOwed } from "../services/creditCard";

interface QuickAddScreenProps {
  navigation: any;
  route: any;
}

const INCOME_CATEGORY_KEYS = [
  "salary",
  "va_disability",
  "social_security",
  "freelance",
  "business",
  "investment",
  "rental_income",
  "side_hustle",
  "bonus",
  "commission",
  "tips",
  "gift",
  "refund",
  "other_income",
];

/** A parsed entry plus the amount as the person may be editing it. */
type ReviewItem = ParsedEntry & { amountText: string };

type Phase = "compose" | "reading" | "review";
type Problem =
  | "nothing_found"
  | "failed"
  | "limit"
  | "camera_denied"
  | "voice_denied"
  | "voice_unavailable"
  | null;

// Speaking instead of typing (the phone's own speech recognition). Loaded
// only where the build has it: an older build simply shows no microphone,
// rather than failing to open Quick add.
const speech: typeof import("expo-speech-recognition") | null = (() => {
  try {
    const module = require("expo-speech-recognition");
    return module?.ExpoSpeechRecognitionModule ? module : null;
  } catch {
    return null;
  }
})();

/**
 * "Analyzing…" with a magnifying glass that moves in a small circle, the
 * way one is passed over a page: something is being looked at closely.
 */
const Analyzing: React.FC<{ label: string }> = ({ label }) => {
  const { colors } = useTheme();
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.value = withRepeat(
      withTiming(1, { duration: 1500, easing: Easing.linear }),
      -1
    );
  }, [turn]);
  const glass = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.cos(turn.value * 2 * Math.PI) * 5 },
      { translateY: Math.sin(turn.value * 2 * Math.PI) * 5 },
    ],
  }));
  return (
    <View style={analyzingStyles.row} accessibilityLiveRegion="polite">
      <View
        style={[analyzingStyles.badge, { backgroundColor: colors.primary + "1F" }]}
      >
        <Animated.View style={glass}>
          <Ionicons name="search" size={20} color={colors.primary} />
        </Animated.View>
      </View>
      <Text style={[analyzingStyles.label, { color: colors.text }]}>{label}</Text>
    </View>
  );
};

const analyzingStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 14 },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { fontSize: 17, fontWeight: "700" },
});

/**
 * Add expenses the way you'd say them: type "coffee 4.50, gas 40" or snap a
 * receipt, check what was understood, and confirm.
 */
export const QuickAddScreen: React.FC<QuickAddScreenProps> = ({
  navigation,
  route,
}) => {
  // "Enter manually" shows the full form in this same sheet: the content
  // changes, and no second sheet slides up over the first.
  const [manual, setManual] = useState(false);
  // What had been typed or read so far goes along, so it is not lost.
  const [start, setStart] = useState<ManualStart>({});
  const manualRoute = useMemo(
    () => ({
      ...route,
      params: {
        type: "expense",
        selectedMonth: route.params?.selectedMonth,
        ...start,
      },
    }),
    [route, start]
  );
  if (manual) {
    return <AddTransactionScreen navigation={navigation} route={manualRoute} />;
  }
  return (
    <QuickAddForm
      navigation={navigation}
      route={route}
      onManual={(filled) => {
        // The form has its own heading; the bar keeps only its buttons.
        navigation.setOptions({ title: "" });
        setStart(filled);
        setManual(true);
      }}
    />
  );
};

type ManualStart = {
  type?: "income" | "expense";
  /** The day it was read as (a receipt from last week stays last week). */
  date?: number;
  description?: string;
  amount?: string;
  category?: string;
};

const QuickAddForm: React.FC<
  QuickAddScreenProps & { onManual: (start: ManualStart) => void }
> = ({ navigation, route, onManual }) => {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { getCurrencySymbol, selectedCurrency, formatCurrency } =
    useCurrency();
  const {
    recurringTransactions,
    getTransactions,
    updateTransactionsOptimistically,
    refreshTransactions,
    refreshRecurringTransactions,
  } = useData();
  const { hasPremiumAccess } = useSubscription();
  const { presentPaywall } = usePaywall();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const selectedMonth: number | undefined = route.params?.selectedMonth;

  const [phase, setPhase] = useState<Phase>("compose");
  // The photo being read, shown on the review screen to check against.
  const [photoShown, setPhotoShown] = useState<string | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const [text, setText] = useState("");

  // Speaking: tap the microphone, say it ("coffee 4.50 and gas 40"), tap
  // again, and it is sent, as if typed and sent. The words show in the box
  // as they are heard. If the phone stops listening by itself (a pause),
  // what was heard is sent the same way.
  const [listening, setListening] = useState(false);
  const voice = useRef({ before: "", finals: [] as string[], interim: "", send: false });
  const heard = () =>
    [voice.current.before, ...voice.current.finals, voice.current.interim]
      .map((part) => part.trim())
      .filter(Boolean)
      .join(" ");
  const readRef = useRef<(input: { text?: string }) => void>(() => {});
  useEffect(() => {
    if (!speech) return;
    const module = speech.ExpoSpeechRecognitionModule;
    const subscriptions = [
      module.addListener("result", (event: any) => {
        const said = String(event?.results?.[0]?.transcript ?? "");
        if (event?.isFinal) {
          voice.current.finals.push(said);
          voice.current.interim = "";
        } else {
          voice.current.interim = said;
        }
        setText(heard());
      }),
      module.addListener("error", (event: any) => {
        voice.current.send = false;
        setListening(false);
        if (event?.error === "not-allowed") setProblem("voice_denied");
        else if (event?.error === "language-not-supported" || event?.error === "service-not-allowed") {
          setProblem("voice_unavailable");
        }
      }),
      module.addListener("end", () => {
        setListening(false);
        const said = heard();
        const send = voice.current.send;
        voice.current.send = false;
        if (send && said) readRef.current({ text: said });
      }),
    ];
    return () => {
      subscriptions.forEach((subscription: any) => subscription?.remove?.());
      // Leaving Quick add while listening: stop, and send nothing.
      voice.current.send = false;
      module.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleVoice = async () => {
    if (!speech) return;
    const module = speech.ExpoSpeechRecognitionModule;
    if (listening) {
      // Done talking: what was heard is sent when the phone has finished.
      voice.current.send = true;
      module.stop();
      return;
    }
    const permission = await module.requestPermissionsAsync().catch(() => null);
    if (!permission?.granted) {
      setProblem("voice_denied");
      return;
    }
    if (!module.isRecognitionAvailable()) {
      setProblem("voice_unavailable");
      return;
    }
    Keyboard.dismiss();
    voice.current = { before: text.trim(), finals: [], interim: "", send: true };
    setProblem(null);
    setListening(true);
    module.start({
      lang: getLocales()[0]?.languageTag || "en-US",
      interimResults: true,
      continuous: true,
      // The budget's own categories help names like "Netflix" come out right.
      contextualStrings: expenseCategories.slice(0, 50),
    });
  };
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [problem, setProblem] = useState<Problem>(null);
  const [saving, setSaving] = useState(false);
  const [freeLeft, setFreeLeft] = useState<number | null>(null);
  const [expenseCategories, setExpenseCategories] = useState<string[]>([]);

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("quick.title") });
  }, [navigation, t]);

  // Ready before the first word is typed.
  useEffect(() => {
    if (user?.uid && !SAMPLE_BUDGET) warmParseEntry();
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) return;
    getUserBudgetCategories(user.uid)
      .then((categories) =>
        setExpenseCategories(categories.map((c) => categoryLabel(c.name, t)))
      )
      .catch((error) => console.error("Error loading categories:", error));
  }, [user?.uid, t]);

  const premium = hasPremiumAccess();
  useEffect(() => {
    if (!user?.uid || premium) {
      setFreeLeft(null);
      return;
    }
    getQuickAddUsage(user.uid)
      .then((used) =>
        setFreeLeft(Math.max(0, FREE_QUICK_ADDS_PER_MONTH - used))
      )
      .catch(() => {});
  }, [user?.uid, premium]);

  const incomeCategories = useMemo(
    () =>
      INCOME_CATEGORY_KEYS.map((key) =>
        t(`add_transaction.income_categories.${key}`)
      ),
    [t]
  );

  // One entry already understood goes into the form as it is; otherwise
  // whatever has been typed does.
  const enterManually = () => {
    if (phase === "review" && items.length === 1) {
      const [item] = items;
      onManual({
        type: item.type === "income" ? "income" : "expense",
        ...(item.date ? { date: isoDateToTimestamp(item.date) } : {}),
        description: item.description || "",
        amount: item.amountText || "",
        category: item.category || "",
      });
    } else if (phase === "compose" && text.trim()) {
      onManual(typedStart(text));
    } else {
      onManual({});
    }
  };

  // Entries default to today; when another month is open, to that month.
  const defaultDate = () => {
    const now = new Date();
    if (!selectedMonth) return toIsoDate(now);
    const month = new Date(selectedMonth);
    const sameMonth =
      month.getMonth() === now.getMonth() &&
      month.getFullYear() === now.getFullYear();
    if (sameMonth) return toIsoDate(now);
    // Same day of the open month; the 31st becomes a shorter month's last day.
    const lastDay = new Date(
      month.getFullYear(),
      month.getMonth() + 1,
      0
    ).getDate();
    return toIsoDate(
      new Date(
        month.getFullYear(),
        month.getMonth(),
        Math.min(now.getDate(), lastDay)
      )
    );
  };

  const read = async (input: { text?: string; imageBase64?: string }) => {
    if (!user?.uid) return;
    // Read from words alone: an earlier photo has nothing to do with it.
    if (!input.imageBase64) setPhotoShown(null);

    // Something simple that has been entered before ("coffee 4.50") is
    // read on the phone and saved at once: no waiting for the server, and
    // no use of the free monthly allowance.
    const instant =
      input.text && !input.imageBase64
        ? quickParse(input.text, {
            history: getTransactions(),
            today: defaultDate(),
            ignoreWords: ["credit", "debit", t("home.credit"), t("home.debit")],
          })
        : null;
    if (instant) {
      setProblem(null);
      const said = paymentFromWords(input.text);
      if (said) choosePaidWith(said);
      const list = instant.map((item) => ({
        ...item,
        amountText: String(item.amount),
      }));
      setItems(list);
      if (list.length === 1) {
        await save(list, said ?? paidWith);
        return;
      }
      tapFeedback();
      setPhase("review");
      return;
    }

    if (!hasPremiumAccess()) {
      const used = await getQuickAddUsage(user.uid);
      if (used >= FREE_QUICK_ADDS_PER_MONTH) {
        warningFeedback();
        setProblem("limit");
        return;
      }
    }

    setProblem(null);
    setPhase("reading");
    try {
      const found = await parseEntry({
        ...input,
        today: defaultDate(),
        currency: selectedCurrency,
        expenseCategories,
        incomeCategories,
      });
      if (found.length === 0) {
        warningFeedback();
        setProblem("nothing_found");
        setPhase("compose");
        return;
      }
      // Only free reads count toward the free monthly limit (as the server
      // counts them): someone whose Premium ends keeps their free ones.
      if (!hasPremiumAccess()) await recordQuickAddUse(user.uid);
      setFreeLeft((left) => (left === null ? left : Math.max(0, left - 1)));
      tapFeedback();
      // A standing item the budget already has is left out: describing a
      // bill again must not add it twice, and is not a payment of it
      // either (see services/quickAddRules). The person is told which.
      const { keep, alreadyThere } = sortUnderstood(found, recurringTransactions);
      if (alreadyThere.length > 0) {
        showToast({
          message: t("quick.already_have", {
            name: alreadyThere.map((item) => item.description).join(", "),
          }),
        });
      }
      if (keep.length === 0) {
        setPhase("compose");
        return;
      }
      const list = keep.map((item) => ({
        ...item,
        amountText: String(item.amount),
      }));
      // "credit" or "debit" in what was typed or said decides how it was
      // paid; otherwise it is whichever was used last.
      const said = paymentFromWords(input.text);
      if (said) choosePaidWith(said);
      setItems(list);
      // One clear entry needs no review: save it and say what it did to
      // today. Anything uncertain, repeating or plural is shown first, and
      // so is everything read from a photo: small print can be misread, so
      // it is always checked against the picture before it is saved.
      const only = list[0];
      if (
        !input.imageBase64 &&
        list.length === 1 &&
        only.repeats === "none" &&
        !only.estimated &&
        only.amount > 0
      ) {
        await save(list, said ?? paidWith);
        return;
      }
      setPhase("review");
    } catch (error) {
      warningFeedback();
      if (isFreeLimitError(error)) {
        // The server's count is the one that matters (it is the same on
        // every phone): show the limit, as when the phone's own says so.
        markQuickAddsUsedUp(user.uid).catch(() => {});
        setFreeLeft(0);
        setProblem("limit");
      } else {
        console.error("Quick add failed:", (error as any)?.code || "error");
        setProblem("failed");
      }
      setPhase("compose");
    }
  };

  // What was said is read the same way as what is typed.
  readRef.current = (input) => {
    read(input);
  };

  const scan = async (source: "camera" | "library") => {
    try {
      if (source === "camera") {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== "granted") {
          setProblem("camera_denied");
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        // Sharp enough for small print on a receipt to be read reliably.
        quality: 0.5,
        base64: true,
      };
      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);
      const base64 = result.canceled ? null : result.assets[0]?.base64;
      if (base64) {
        // Shown next to what was read, to check one against the other.
        setPhotoShown(result.assets?.[0]?.uri || null);
        await read({ imageBase64: base64, text: text.trim() || undefined });
      }
    } catch (error) {
      console.error("Error picking receipt photo:", error);
      setProblem("failed");
    }
  };

  // Opened from the widget's camera button: go straight to the camera.
  // Not before this sheet has finished arriving, though: iOS closes a
  // camera that is put up while the sheet under it is still being shown.
  const startedWith = useRef(false);
  useEffect(() => {
    if (route.params?.start !== "camera" || !user?.uid) return;
    const start = () => {
      if (startedWith.current) return;
      startedWith.current = true;
      scan("camera");
    };
    const arrived = navigation.addListener("transitionEnd", (event: any) => {
      // A moment more, so the sheet is fully settled.
      if (!event.data?.closing) setTimeout(start, 250);
    });
    // In case the sheet was shown with no transition to wait for.
    const fallback = setTimeout(start, 1200);
    return () => {
      arrived();
      clearTimeout(fallback);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  // One answer for the whole list: how these expenses were paid. It starts
  // as whichever was used last.
  const [paidWith, setPaidWith] = useState<"debit" | "credit">("debit");
  useEffect(() => {
    readPaidWith().then((saved) => {
      if (saved) setPaidWith(saved);
    });
  }, []);
  // Debit or credit said or picked this time (not just last time's): it
  // then wins over a bill's own way of paying.
  const payChosen = useRef(false);
  // Credit picked by a tap on the switch for these entries (not a habit
  // or a word): the only way a "Credit card" entry stays a purchase.
  const payTapped = useRef<"debit" | "credit" | null>(null);
  const [payPicked, setPayPicked] = useState(false);
  const choosePaidWith = (next: "debit" | "credit") => {
    payChosen.current = true;
    setPayPicked(true);
    setPaidWith(next);
    savePaidWith(next);
  };
  // What the switch shows until one is picked: when the entries all settle
  // bills with the same way of paying, that one (it is what they are saved
  // with), otherwise the usual one.
  const shownPaidWith = useMemo((): "debit" | "credit" => {
    if (payPicked) return paidWith;
    const oneOff = items.filter(
      (item) => item.type === "expense" && item.repeats === "none"
    );
    if (oneOff.length === 0) return paidWith;
    const methods = oneOff.map((item) => {
      const date = isoDateToTimestamp(item.date);
      const input = {
        description: item.description,
        amount: item.amount,
        type: item.type,
        date,
      };
      const bill =
        findBillMatch(recurringTransactions, entriesOfMonth(getTransactions(), date), input)
          ?.template ??
        findEarlyBillMatch(recurringTransactions, getTransactions(), input)?.template;
      return bill?.paymentType ?? null;
    });
    const first = methods[0];
    return first && methods.every((method) => method === first) ? first : paidWith;
  }, [payPicked, paidWith, items, recurringTransactions, getTransactions]);
  // The word itself, in English or in the app's language.
  const paymentFromWords = (words?: string): "debit" | "credit" | null => {
    // The credit card category's own name ("credit card", "Tarjeta de
    // Crédito"…) says what was paid, not how: it is left out, so "credit
    // card payment 500" is a payment to the card, not a credit purchase.
    let said = (words || "").toLowerCase();
    for (const name of CATEGORY_NAMES.CREDIT_CARD) {
      said = said.split(name.toLowerCase()).join(" ");
    }
    if (!said.trim()) return null;
    const has = (word: string) => !!word && said.includes(word.toLowerCase());
    if (has("credit") || has(t("home.credit"))) return "credit";
    if (has("debit") || has(t("home.debit"))) return "debit";
    return null;
  };

  // This month as it stands before saving, for "left today" afterwards.
  const thisMonth = useMemo(() => new Date(), []);
  const monthNow = useMonthData(thisMonth);
  const { goal } = useSavingsGoal();
  // Money from earlier months, as the Budget card counts it.
  const carriedNow = useCarryInto(thisMonth);

  // After one entry is saved: what it was, what it did to today, and Undo.
  const tellSaved = (
    entry: any,
    pay: "debit" | "credit"
  ) => {
    const uid = user?.uid;
    if (!uid) return;
    const now = new Date();
    const when = new Date(entry.date);
    const countsToday =
      entry.type === "expense" &&
      !entry.recurringTransactionId &&
      when.getFullYear() === now.getFullYear() &&
      when.getMonth() === now.getMonth() &&
      when.getDate() === now.getDate();
    const setAside = keptBack(goal, monthNow.savingBase);
    const left = toCents(
      monthNow.totalIncome -
        monthNow.totalExpenses -
        setAside +
        behindOf(monthNow.income, monthNow.expenses, carriedNow)
    );
    const before = countsToday
      ? spendableToday(
          monthNow.income,
          monthNow.expenses,
          left,
          now,
          monthNow.usedBefore,
          setAside,
          carriedNow
        )
      : null;
    const values = {
      name: entry.description || entry.category,
      amount: formatCurrency(entry.amount),
    };
    const after = before ? toCents(before.left - entry.amount) : 0;
    const said = !before
      ? t("quick.saved", values)
      : after >= 0
      ? t("quick.saved_left", { ...values, left: formatCurrency(after) })
      : t("quick.saved_over", { ...values, over: formatCurrency(-after) });
    showToast({
      message:
        entry.type === "expense" && pay === "credit"
          ? `${said} · ${t("home.credit")}`
          : said,
      kind: "done",
      actionLabel: t("common.undo"),
      onAction: async () => {
        try {
          // Deleting works whether it has been sent yet or not: one still
          // in the outbox is dropped there (and anything already on its way
          // is removed when it lands).
          const shown = getTransactions().find(
            (item) =>
              item.createdAt === entry.createdAt &&
              item.description === entry.description &&
              item.amount === entry.amount
          );
          const id = shown?.id ?? entry.id;
          updateTransactionsOptimistically((current) =>
            current.filter((item) => item.id !== id)
          );
          await removeTransaction(uid, id);
          await refreshTransactions();
        } catch (error) {
          console.error("Error undoing quick add:", error);
          warningFeedback();
          refreshTransactions().catch(() => {});
        }
      },
    });
  };

  const save = async (
    source: ReviewItem[] = items,
    pay: "debit" | "credit" = paidWith
  ) => {
    if (!user?.uid || saving || source.length === 0) return;

    // Amounts can be edited on the review list; use what is typed there.
    const entries = source.map((item) => ({
      ...item,
      amount: toCents(parseFloat(cleanTypedAmount(item.amountText))),
    }));
    if (entries.some((item) => !(item.amount > 0))) {
      warningFeedback();
      return;
    }

    setSaving(true);
    try {
      const added: any[] = [];
      const settled: string[] = [];
      const created: any[] = [];
      let hasRecurring = false;

      for (let index = 0; index < entries.length; index++) {
        const item = entries[index];
        const date = isoDateToTimestamp(item.date);
        if (item.repeats !== "none") {
          hasRecurring = true;
          const template = TransactionActionsService.createRecurringTemplate(
            {
              description: item.description,
              amount: String(item.amount),
              category: item.category,
              type: item.type,
              frequency: item.repeats,
              date,
              // A bill said or picked to be on credit (not just the usual way
              // of paying, which is about everyday spending) is charged to
              // the card when it is paid (see creditCard).
              ...(item.type === "expense" && payChosen.current ? { paymentType: pay } : {}),
            },
            user.uid
          );
          const result =
            await TransactionBusinessService.createNewRecurringTransaction(
              template
            );
          if (!result.success) throw new Error(result.message);
          created.push({
            id: result.data?.recurringTransactionId,
            name: template.name,
            amount: template.amount,
            type: template.type,
            startDate: template.startDate,
            everyDays: template.everyDays,
          });
        } else {
          // An entry that is one of this month's repeating items (a bill
          // being paid, a paycheck arriving) settles it instead of being
          // counted on top of it.
          const matchInput = {
            description: item.description,
            amount: item.amount,
            type: item.type,
          };
          let entryDate = date;
          const match = findBillMatch(
            recurringTransactions,
            entriesOfMonth(getTransactions(), date),
            { ...matchInput, date }
          );
          let bill = match?.template;
          const occurrenceKey = match?.occurrenceKey;
          // Paid a few days before the month it is for: filed under that
          // month, which then shows the bill as paid.
          if (!bill) {
            const early = findEarlyBillMatch(
              recurringTransactions,
              getTransactions(),
              { ...matchInput, date }
            );
            if (early) {
              bill = early.template;
              entryDate = early.date;
            }
          }
          if (bill) settled.push(bill.name);
          // A refund: money back, to the card or to the bank (see
          // monthSummary.isRefund), never money earned.
          const refund = item.type === "income" && isRefundCategory(item.category);
          // Paying a bill: its own way of paying, unless one was said or
          // picked.
          const method =
            bill && !payChosen.current && bill.paymentType ? bill.paymentType : pay;
          // A credit card paid from the bank is a payment to the card, not
          // spending: saved as one, so it is never counted twice.
          const cardPayment =
            !bill &&
            item.type === "expense" &&
            isCreditCardCategory(item.category) &&
            (method !== "credit" || payTapped.current !== "credit") &&
            cardOwed(getTransactions(), recurringTransactions, new Date()).inUse;
          const transaction: any = cardPayment
            ? cardEntry("paid", item.amount, new Date(), user.uid, new Date(entryDate))
            : {
            id: `${Date.now()}-${added.length}`,
            ...(bill ? { recurringTransactionId: bill.id } : {}),
            ...(occurrenceKey ? { occurrenceKey } : {}),
            description: item.description,
            amount: item.amount,
            category: item.category,
            type: item.type,
            date: entryDate,
            userId: user.uid,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            isManual: true,
            ...(item.type === "expense" || refund ? { paymentType: method } : {}),
            ...(refund ? { refund: true } : {}),
          };
          // One entry on its own is shown as saved straight away: the
          // screen closes and the number on the Budget card moves while
          // the write happens behind it. If the write fails it is taken
          // back out and said so.
          if (entries.length === 1) {
            const uid = user.uid;
            // Kept on the phone first, so closing the app or losing signal
            // now cannot lose it: see services/outbox.
            const { outboxId, stored } = queuePending(uid, transaction);
            const tempId = tempIdOf(outboxId);
            updateTransactionsOptimistically((current) => [
              ...current,
              { ...transaction, id: tempId },
            ]);
            const saved = sendPending(
              uid,
              { outboxId, tx: transaction },
              { save: saveTransaction, remove: removeTransaction },
              stored
            );
            saved
              .then((id) => {
                updateTransactionsOptimistically((current) =>
                  id
                    ? current.map((entry) =>
                        entry.id === tempId ? { ...entry, id } : entry
                      )
                    : current.filter((entry) => entry.id !== tempId)
                );
                if (!id) return;
                AsyncStorage.getItem("notification_bill-reminders")
                  .then((enabled) =>
                    enabled === "true"
                      ? billReminderService.scheduleAllBillReminders(uid)
                      : undefined
                  )
                  .catch(() => {});
              })
              .catch((error) => {
                // Not lost: it stays in the list and in the outbox, and is
                // sent again when the app is next opened or returned to.
                console.error("Quick add not sent yet:", error);
                showToast({ message: t("quick.kept_on_phone"), kind: "offline" });
              });
            successFeedback();
            navigation.goBack();
            // Having just logged something is the moment to ask for a rating.
            void entryLoggedForReview();
            if (cardPayment) {
              showToast({ message: t("home.card_saved_as_payment") });
            } else if (bill) {
              showToast({ message: t("home.marked_paid", { name: bill.name }) });
            } else {
              tellSaved({ ...transaction, id: tempId }, method);
            }
            return;
          }
          const id = await saveTransaction(transaction);
          added.push({ ...transaction, id });
          // Counted straight away, on top of whatever else has changed.
          updateTransactionsOptimistically((current) => [
            ...current,
            { ...transaction, id },
          ]);
        }
        // Saved: take it off the review list, so that if a later item fails
        // and Save is pressed again, this one is not saved a second time.
        const done = source[index];
        setItems((current) => current.filter((entry) => entry !== done));
      }

      if (hasRecurring) {
        await Promise.all([refreshTransactions(), refreshRecurringTransactions()]);
        // A repeating item whose payment for this month was already logged
        // takes that entry as its payment, so the month does not count both.
        for (const bill of created) {
          const existing = bill.id
            ? findEntryForBill(getTransactions(), bill)
            : undefined;
          if (!existing) continue;
          const linked = { ...existing, recurringTransactionId: bill.id };
          updateTransactionsOptimistically((current) =>
            current.map((entry) => (entry.id === existing.id ? linked : entry))
          );
          await updateTransaction({ ...linked, userId: user.uid });
        }
      }

      AsyncStorage.getItem("notification_bill-reminders")
        .then((enabled) =>
          enabled === "true"
            ? billReminderService.scheduleAllBillReminders(user.uid)
            : undefined
        )
        .catch(() => {});

      successFeedback();
      navigation.goBack();
      void entryLoggedForReview();
      if (added.length === 1 && entries.length === 1) {
        tellSaved(added[0], pay);
      } else if (settled.length > 0) {
        showToast({
          message: t("home.marked_paid", { name: settled.join(", ") }),
        });
      }
    } catch (error) {
      console.error("Error saving quick add:", error);
      warningFeedback();
      setProblem("failed");
      // Show what is left to save (an entry saved without review included).
      setPhase("review");
      // Whatever was saved before the failure is already in the database.
      refreshTransactions().catch(() => {});
      setSaving(false);
    }
  };

  // Off, then the three ways something can repeat (shortest first, as on
  // the Add screen), then off again.
  const nextRepeat = (repeats: ParsedEntry["repeats"]): ParsedEntry["repeats"] =>
    repeats === "none"
      ? "weekly"
      : repeats === "weekly"
      ? "biweekly"
      : repeats === "biweekly"
      ? "monthly"
      : "none";
  const repeatLabel = (repeats: ParsedEntry["repeats"]) =>
    repeats === "none" ? null : t(`quick.repeats_${repeats}`);

  const dateLabel = (iso: string) =>
    new Date(isoDateToTimestamp(iso)).toLocaleDateString(i18n.language, {
      month: "short",
      day: "numeric",
    });

  const problemText =
    problem === "limit"
      ? t("quick.limit_message", { count: FREE_QUICK_ADDS_PER_MONTH })
      : problem
      ? t(`quick.${problem}`)
      : null;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {phase === "compose" && (
        <>
          <Text style={styles.intro}>{t("quick.hint")}</Text>

          {/* One composer, laid out like a message box: type what was
              spent, or use the camera and photo buttons, then send. The
              keyboard only opens when the box is tapped. */}
          <View style={styles.composer}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t(listening ? "quick.listening" : "quick.placeholder")}
              placeholderTextColor={colors.textTertiary}
              multiline
              maxLength={500}
              // Ready to type the moment the sheet opens (unless it was
              // opened for the camera), and Return sends it.
              autoFocus={route.params?.start !== "camera"}
              returnKeyType="send"
              submitBehavior="submit"
              onSubmitEditing={() => {
                if (text.trim()) read({ text: text.trim() });
              }}
              style={styles.composerInput}
            />
            <View style={styles.composerBar}>
              {(
                [
                  ["camera", "camera", t("quick.scan_receipt")],
                  ["library", "images", t("quick.choose_photo")],
                ] as const
              ).map(([source, icon, label]) => (
                <PressableScale
                  key={source}
                  haptic
                  onPress={() => scan(source)}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  style={styles.composerButton}
                >
                  <Ionicons name={icon} size={22} color={colors.primary} />
                </PressableScale>
              ))}
              {/* Say it instead: tap, talk, tap again and it is sent. Red
                  while listening. */}
              {!!speech && (
                <PressableScale
                  haptic
                  onPress={toggleVoice}
                  accessibilityRole="button"
                  accessibilityLabel={t(listening ? "quick.voice_stop" : "quick.voice")}
                  accessibilityState={{ selected: listening }}
                  style={listening ? [styles.composerButton, { backgroundColor: colors.error }] : styles.composerButton}
                >
                  <Ionicons name={listening ? "mic" : "mic-outline"} size={22} color={listening ? "#ffffff" : colors.primary} />
                </PressableScale>
              )}
              <View style={{ flex: 1 }} />
              <PressableScale
                haptic
                disabled={!text.trim()}
                onPress={() => read({ text: text.trim() })}
                accessibilityRole="button"
                accessibilityLabel={t("common.add")}
                style={text.trim() ? styles.send : [styles.send, styles.sendDisabled]}
              >
                <Ionicons
                  name="arrow-up"
                  size={22}
                  color={text.trim() ? colors.buttonText : colors.textTertiary}
                />
              </PressableScale>
            </View>
          </View>

          {/* 3. Fill in the form yourself. */}
          <PressableScale haptic onPress={enterManually} style={styles.manual}>
            <Ionicons name="create-outline" size={22} color={colors.text} />
            <Text style={styles.manualText}>{t("quick.enter_manually")}</Text>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.textTertiary}
            />
          </PressableScale>
        </>
      )}

      {phase === "reading" && (
        <View style={styles.card}>
          <Analyzing label={t("quick.reading")} />
          {[0, 1, 2].map((index) => (
            <View key={index} style={styles.skeletonRow}>
              <View style={{ flex: 1 }}>
                <Skeleton width="55%" height={16} />
                <Skeleton width="35%" height={12} style={{ marginTop: 8 }} />
              </View>
              <Skeleton width={64} height={18} />
            </View>
          ))}
        </View>
      )}

      {phase === "review" && (
        <>
          {photoShown && (
            <>
              <Pressable
                onPress={() => {
                  tapFeedback();
                  setPhotoOpen(true);
                }}
                accessibilityRole="button"
                style={styles.checkPhoto}
              >
                <Image
                  source={{ uri: photoShown }}
                  style={styles.checkPhotoThumb}
                  contentFit="cover"
                />
                <Text style={styles.checkPhotoText}>
                  {t("quick.check_photo")}
                </Text>
                <Ionicons
                  name="expand-outline"
                  size={18}
                  color={colors.textTertiary}
                />
              </Pressable>
              <Modal
                visible={photoOpen}
                animationType="fade"
                presentationStyle="fullScreen"
                onRequestClose={() => setPhotoOpen(false)}
              >
                <View style={styles.photoViewer}>
                  <Image
                    source={{ uri: photoShown }}
                    style={StyleSheet.absoluteFill}
                    contentFit="contain"
                  />
                  <View style={[styles.photoClose, { top: insets.top + 8 }]}>
                    <CloseButton
                      onPress={() => setPhotoOpen(false)}
                      accessibilityLabel={t("common.close")}
                    />
                  </View>
                </View>
              </Modal>
            </>
          )}
          <View style={styles.card}>
            {items.map((item, index) => {
              const repeats = repeatLabel(item.repeats);
              return (
                <View
                  key={`${item.description}-${index}`}
                  style={[
                    styles.item,
                    index < items.length - 1 && styles.divider,
                  ]}
                >
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.itemTitle} numberOfLines={1}>
                      {item.description || item.category}
                    </Text>
                    <Text style={styles.itemMeta} numberOfLines={1}>
                      {[item.category, dateLabel(item.date)]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                    {item.estimated && (
                      <Text style={styles.estimate}>{t("quick.estimated")}</Text>
                    )}
                    {/* One tap makes it a bill (or repeating pay), and more
                        taps change how often, so "rent 1200" need not be
                        typed again with "every month". */}
                    <Pressable
                      onPress={() => {
                        tapFeedback();
                        setItems((current) =>
                          current.map((entry, i) =>
                            i === index
                              ? { ...entry, repeats: nextRepeat(entry.repeats) }
                              : entry
                          )
                        );
                      }}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityState={{ selected: !!repeats }}
                      accessibilityLabel={
                        `${t("home.repeats")}: ${
                          repeats || t("add_transaction.repeats_none")
                        }`
                      }
                      style={({ pressed }) => [
                        styles.repeatChip,
                        !!repeats && { backgroundColor: `${colors.primary}22` },
                        pressed && { opacity: 0.6 },
                      ]}
                    >
                      {!!repeats && (
                        <Ionicons name="repeat" size={14} color={colors.primary} />
                      )}
                      <Text
                        style={[
                          styles.repeatChipText,
                          !!repeats && { color: colors.primary },
                        ]}
                      >
                        {repeats || t("add_transaction.repeats_none")}
                      </Text>
                    </Pressable>
                  </View>
                  <View style={styles.amountBox}>
                    <Text
                      style={[
                        styles.itemAmount,
                        item.type === "income" && { color: colors.success },
                      ]}
                    >
                      {item.type === "income" ? "+" : ""}
                      {getCurrencySymbol()}
                    </Text>
                    <TextInput
                      value={showTyped(item.amountText)}
                      onChangeText={(value) =>
                        setItems((current) =>
                          current.map((entry, i) =>
                            i === index
                              ? {
                                  ...entry,
                                  amountText: readTyped(value, entry.amountText),
                                  estimated: false,
                                }
                              : entry
                          )
                        )
                      }
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      accessibilityLabel={t("add_transaction.amount")}
                      style={[
                        styles.itemAmount,
                        styles.amountInput,
                        item.type === "income" && { color: colors.success },
                      ]}
                    />
                  </View>
                  <Pressable
                    hitSlop={10}
                    onPress={() => {
                      tapFeedback();
                      const next = items.filter((_, i) => i !== index);
                      setItems(next);
                      if (next.length === 0) setPhase("compose");
                    }}
                    style={styles.remove}
                    accessibilityRole="button"
                    accessibilityLabel={t("common.delete")}
                  >
                    <Ionicons
                      name="close-circle"
                      size={22}
                      color={colors.textTertiary}
                    />
                  </Pressable>
                </View>
              );
            })}
          </View>

          {/* Debit or credit, for the expenses that are saved as entries
              (a repeating bill is set up without one). */}
          {items.some(
            (item) => item.type === "expense" && item.repeats === "none"
          ) && (
            <View style={[styles.card, styles.paidWith]}>
              <Text style={styles.paidWithLabel}>{t("home.paid_with")}</Text>
              <View style={styles.payment}>
                {(["debit", "credit"] as const).map((option) => {
                  const active = shownPaidWith === option;
                  return (
                    <Pressable
                      key={option}
                      onPress={() => {
                        // Tapped even when already shown: it is then this
                        // entry's choice, over a bill's own way of paying.
                        if (!(active && payPicked)) tapFeedback();
                        payTapped.current = option;
                        choosePaidWith(option);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={[
                        styles.paymentItem,
                        active && { backgroundColor: colors.surfaceSolid },
                      ]}
                    >
                      <Text
                        style={[
                          styles.paymentText,
                          active && { color: colors.text },
                        ]}
                        numberOfLines={1}
                      >
                        {t(`home.${option}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {items.some((item) => item.estimated) && (
            <Text style={styles.hint}>{t("quick.estimate_note")}</Text>
          )}

          <PressableScale
            haptic
            disabled={saving}
            onPress={() => save()}
            style={[styles.primary, { opacity: saving ? 0.6 : 1 }]}
          >
            <Ionicons name="checkmark" size={20} color={colors.buttonText} />
            <Text style={styles.primaryText}>{t("quick.add_to_budget")}</Text>
          </PressableScale>

          <Pressable
            onPress={() => {
              setItems([]);
              setPhase("compose");
            }}
            style={styles.link}
          >
            <Text style={styles.linkText}>{t("quick.start_over")}</Text>
          </Pressable>
        </>
      )}

      {!!problemText && (
        <View style={styles.problem}>
          <Text style={styles.problemText}>{problemText}</Text>
          {problem === "limit" && (
            <PressableScale
              haptic
              onPress={() => presentPaywall()}
              style={[styles.primary, { marginTop: 12 }]}
            >
              <Text style={styles.primaryText}>{t("quick.upgrade")}</Text>
            </PressableScale>
          )}
        </View>
      )}

      {phase === "review" && (
        <Pressable onPress={enterManually} style={styles.link}>
          <Text style={styles.linkText}>{t("quick.enter_manually")}</Text>
        </Pressable>
      )}

      {freeLeft !== null && phase === "compose" && problem !== "limit" && (
        <Text style={styles.freeLeft}>
          {t("quick.free_left", { count: freeLeft })}
        </Text>
      )}

      <Text style={styles.privacy}>{t("quick.privacy_note")}</Text>
    </ScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 20, paddingBottom: 40 },
    composer: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 10,
    },
    composerInput: {
      minHeight: 76,
      maxHeight: 160,
      paddingHorizontal: 10,
      paddingTop: 8,
      paddingBottom: 8,
      fontSize: 20,
      lineHeight: 26,
      color: colors.text,
      textAlignVertical: "top",
    },
    composerBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginTop: 4,
    },
    composerButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    send: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    sendDisabled: { backgroundColor: colors.surfaceSecondary },
    input: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingTop: 16,
      paddingBottom: 16,
      minHeight: 84,
      fontSize: 20,
      lineHeight: 26,
      color: colors.text,
      textAlignVertical: "top",
    },
    intro: {
      fontSize: 15,
      lineHeight: 21,
      color: colors.textSecondary,
      marginBottom: 14,
      marginHorizontal: 4,
    },
    hint: {
      fontSize: 15,
      lineHeight: 20,
      color: colors.textSecondary,
      marginTop: 10,
      marginHorizontal: 4,
    },
    primary: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      marginTop: 20,
      backgroundColor: colors.primary,
      borderRadius: 16,
      paddingVertical: 16,
    },
    primaryText: { fontSize: 17, fontWeight: "700", color: colors.buttonText },
    row: { flexDirection: "row", gap: 12, marginTop: 12 },
    secondary: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      backgroundColor: colors.surface,
      borderRadius: 16,
      paddingVertical: 14,
      paddingHorizontal: 8,
    },
    secondaryText: { fontSize: 15, fontWeight: "600", color: colors.text },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingVertical: 6,
    },
    paidWith: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 12,
      marginTop: 12,
    },
    paidWithLabel: {
      flex: 1,
      fontSize: 16,
      fontWeight: "600",
      color: colors.text,
    },
    payment: {
      flexDirection: "row",
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 999, borderCurve: "continuous",
      padding: 3,
    },
    paymentItem: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 999, borderCurve: "continuous" },
    paymentText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    reading: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.textSecondary,
      marginTop: 12,
      marginBottom: 4,
    },
    skeletonRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 14,
    },
    item: { flexDirection: "row", alignItems: "center", paddingVertical: 14 },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    itemTitle: { fontSize: 17, fontWeight: "600", color: colors.text },
    itemMeta: { fontSize: 13, color: colors.textSecondary, marginTop: 3 },
    itemAmount: {
      fontSize: 17,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    amountBox: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 999, borderCurve: "continuous",
      paddingHorizontal: 10,
    },
    amountInput: { minWidth: 52, paddingVertical: 8, textAlign: "right" },
    estimate: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.warning,
      marginTop: 3,
    },
    repeatChip: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 4,
      marginTop: 6,
      paddingVertical: 3,
      paddingHorizontal: 8,
      borderRadius: 999, borderCurve: "continuous",
      backgroundColor: colors.surfaceSecondary,
    },
    repeatChipText: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    remove: { marginLeft: 10 },
    problem: {
      marginTop: 18,
      backgroundColor: colors.warningLight,
      borderRadius: 16,
      padding: 14,
    },
    problemText: { fontSize: 15, lineHeight: 21, color: colors.text },
    link: { marginTop: 18, alignItems: "center", padding: 6 },
    linkText: { fontSize: 16, fontWeight: "600", color: colors.primary },
    examples: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
    or: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      marginTop: 22,
      marginBottom: 4,
    },
    orLine: {
      flex: 1,
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    orText: { fontSize: 15, fontWeight: "500", color: colors.textSecondary },
    tile: {
      flex: 1,
      alignItems: "center",
      gap: 10,
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingVertical: 20,
      paddingHorizontal: 12,
    },
    tileIcon: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    tileText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.text,
      textAlign: "center",
    },
    checkPhoto: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 10,
      marginBottom: 12,
    },
    checkPhotoThumb: { width: 52, height: 52, borderRadius: 16 },
    checkPhotoText: { flex: 1, fontSize: 15, fontWeight: "600", color: colors.text },
    photoViewer: { flex: 1, backgroundColor: "#000" },
    photoClose: { position: "absolute", left: 16 },
    manual: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingVertical: 18,
      paddingHorizontal: 18,
      marginTop: 20,
    },
    manualText: { flex: 1, fontSize: 16, fontWeight: "600", color: colors.text },
    example: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 16,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    exampleText: { fontSize: 15, fontWeight: "500", color: colors.text },
    freeLeft: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: "center",
      marginTop: 18,
    },
    privacy: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textTertiary,
      textAlign: "center",
      marginTop: 22,
    },
  });
