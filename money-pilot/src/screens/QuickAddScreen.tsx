import { learnMerchantCategory } from "../services/applePay";
import { duplicateFieldsOf } from "../services/duplicates";
import { AddTransactionScreen } from "./AddTransactionScreen";
import { readTyped, showTyped } from "../utils/amountTyping";
import { CATEGORY_NAMES, isCreditCardCategory, isRefundCategory } from "../utils/categoryNames";
import { useIsFocused } from "@react-navigation/native";
import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ActionSheetIOS, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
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
import { behindOf, dayShownOf, keptBack, laterMonthsOf, spendableToday, toCents } from "../services/monthSummary";
import { monthDataOf } from "../services/widgetFigures";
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
import { categoryLabel, categoryVisual } from "../utils/categories";
import {
  findBillMatch,
  findEntryForBill,
  occurrenceDateOf,
} from "../services/recurring";
import {
  billLinkFor,
  linkFields,
  withBalanceAnswer,
  withCardExcessAnswer,
} from "../services/entryQuestions";
import { askCardExcess, askInBalance, askIsThisBill } from "../utils/entryAlerts";
import { showToast } from "../components/Toast";
import { successFeedback, tapFeedback, warningFeedback } from "../utils/feedback";
import { entryLoggedForReview } from "../services/reviewPrompt";
import { sortUnderstood } from "../services/quickAddRules";
import { cleanTypedAmount } from "../utils/typedAmount";
import { cardEntry, cardOwed, showsUnseenDebt } from "../services/creditCard";
import { askForBalance } from "../utils/cardNudge";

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

/** Not repeating, then how often (shortest first, as on the Add form). */
const REPEATS: ParsedEntry["repeats"][] = ["none", "weekly", "biweekly", "monthly"];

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

/**
 * A soft ring that keeps widening out from behind the microphone while it
 * listens, so it is plain that the phone is hearing you.
 */
const Pulse: React.FC<{ color: string }> = ({ color }) => {
  const grow = useSharedValue(0);
  useEffect(() => {
    grow.value = withRepeat(
      withTiming(1, { duration: 1200, easing: Easing.out(Easing.quad) }),
      -1
    );
  }, [grow]);
  const ring = useAnimatedStyle(() => ({
    opacity: 0.45 * (1 - grow.value),
    transform: [{ scale: 1 + grow.value * 0.6 }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderRadius: 999, backgroundColor: color }, ring]}
    />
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
  const { colors, isDark } = useTheme();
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
  // Opened by the Apple Pay shortcut ("Ask before adding"): the purchase
  // as Apple described it, the card's way of paying when the person has
  // set it, and a key for the merchant (see services/applePay). It is
  // always shown to check before anything is saved.
  const fromApplePay = route.params?.src === "applepay";
  const prefill: string = typeof route.params?.text === "string" ? route.params.text.slice(0, 200) : "";
  const prefillPay: "debit" | "credit" | null =
    route.params?.pay === "debit" || route.params?.pay === "credit" ? route.params.pay : null;
  const merchantKey: string = typeof route.params?.mk === "string" ? route.params.mk : "";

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
  // An Apple Pay purchase opened from its notification keeps the day it
  // was bought on (README §2.2), when that day is not in the future.
  const purchaseDay: string | null =
    fromApplePay && typeof route.params?.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(route.params.day)
      ? route.params.day
      : null;
  const defaultDate = () => {
    const now = new Date();
    if (purchaseDay && purchaseDay <= toIsoDate(now)) return purchaseDay;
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
      setChoosing(null);
      // From Apple Pay, always checked first: the tap is not proof of a
      // purchase (it may have been declined).
      if (list.length === 1 && !fromApplePay) {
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
      setChoosing(null);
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

  // An Apple Pay purchase: the card's own way of paying (set once for the
  // card, never guessed), not the usual habit, and read straight away once
  // the categories are known.
  const prefillStarted = useRef(false);
  useEffect(() => {
    if (!fromApplePay || !prefill || prefillStarted.current) return;
    const start = () => {
      if (prefillStarted.current) return;
      prefillStarted.current = true;
      if (prefillPay) {
        payChosen.current = true;
        payTapped.current = prefillPay;
        setPayPicked(true);
        setPaidWith(prefillPay);
      }
      setText(prefill);
      read({ text: prefill });
    };
    if (expenseCategories.length > 0) {
      start();
      return;
    }
    // Categories not there yet (slow connection): read anyway, soon.
    const wait = setTimeout(start, 1500);
    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenseCategories.length]);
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
      // Every entry: a payment may be for last month's bill or next month's.
      const bill = findBillMatch(recurringTransactions, getTransactions(), input)?.template;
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

  // The month for money from earlier months, read again each time the
  // screen comes into view (so a sheet left open across the end of a month
  // still has the earlier month's carry until it is opened again). This
  // month's own figures, for "left today", are read fresh when an entry is
  // saved (tellSaved).
  const focused = useIsFocused();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const thisMonth = useMemo(() => new Date(), [focused]);
  const { goalIn } = useSavingsGoal();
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
    // This month as it stands before saving, read now, as Today reads it
    // (round 4: overdue income in no total).
    const monthNow = monthDataOf(getTransactions().filter((tx) => tx.id !== entry.id), recurringTransactions, now, now);
    const setAside = keptBack(goalIn(now), monthNow.savingBase);
    const left = toCents(
      monthNow.totalIncome -
        monthNow.totalExpenses -
        setAside +
        behindOf(monthNow.income, monthNow.expenses, carriedNow)
    );
    // Today as it is with the entry in, worked out as Today works it out:
    // short before payday, it says "short X until <payday>", as Today does,
    // never "over by" (README §4.2, MR-60).
    const all = [...getTransactions().filter((tx) => tx.id !== entry.id), entry];
    const afterLeft = toCents(left - (Number(entry.amount) || 0));
    const reading = countsToday
      ? spendableToday(
          monthNow.income,
          [...monthNow.expenses, entry],
          afterLeft,
          now,
          monthNow.usedBefore,
          setAside,
          carriedNow,
          // The months after this one, as Today has them (D2).
          laterMonthsOf(all, recurringTransactions, goalIn, now),
          // What is owed on the card: a credit is not cash (MR-69).
          cardOwed(all, recurringTransactions, now).owed
        )
      : null;
    const shown = reading ? dayShownOf(reading, afterLeft, setAside) : null;
    const values = {
      name: entry.description || entry.category,
      amount: formatCurrency(entry.amount),
    };
    const said = !shown
      ? t("quick.saved", values)
      : shown.short
      ? t("quick.saved_short", {
          ...values,
          short: formatCurrency(Math.max(-shown.amount, 0)),
          date: new Date(shown.until ?? now).toLocaleDateString(i18n.language, {
            month: "short",
            day: "numeric",
          }),
        })
      : shown.amount >= 0
      ? t("quick.saved_left", { ...values, left: formatCurrency(shown.amount) })
      : t("quick.saved_over", { ...values, over: formatCurrency(-shown.amount) });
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
      // A card payment of more than the app knew was owed (see cardNudge).
      let unseenDebt = false;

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
          // An entry that is one of the repeating items (a bill being
          // paid, a paycheck arriving) settles that occurrence instead of
          // being counted on top of it (D10): linked at once only when
          // exactly one fits on name, amount and date, otherwise asked, "Is
          // this Rent for December?". It keeps its own date and names the
          // occurrence it pays (last month's or next month's included).
          const entryDate = date;
          const about = `${item.description} · ${formatCurrency(item.amount)}`;
          // A refund: money back, to the card or to the bank (see
          // monthSummary.isRefund), never money earned: not matched to pay.
          const refund = item.type === "income" && isRefundCategory(item.category);
          const match = refund ? null : await billLinkFor(
            recurringTransactions,
            getTransactions(),
            {
              description: item.description,
              amount: item.amount,
              type: item.type,
              date,
              madeAt: Date.now(),
            },
            (candidate) =>
              askIsThisBill(
                t,
                i18n.language,
                candidate.template.name || item.description,
                occurrenceDateOf(candidate),
                about
              )
          );
          const bill = match?.template;
          if (bill) settled.push(bill.name);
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
          const made: any = cardPayment
            ? cardEntry("paid", item.amount, new Date(), user.uid, new Date(entryDate))
            : {
            id: `${Date.now()}-${added.length}`,
            ...linkFields(match),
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
            ...(fromApplePay ? { source: "applePay" } : {}),
          };
          // Round 3 (P-3, Q-A, P-7): saved at once; one that may be the same
          // payment typed again, or an Apple Pay purchase typed too, is
          // marked and asked about when it is opened (never now).
          if (!cardPayment && !match && !refund) Object.assign(made, duplicateFieldsOf(recurringTransactions, getTransactions(), made));
          // D21: a card payment above what the app knew was owed is asked
          // about once (a credit on the card, or older debt); not answered,
          // the extra is a credit on the card.
          const answered = await withCardExcessAnswer(
            made,
            [...getTransactions(), made],
            recurringTransactions,
            new Date(),
            (extra) => askCardExcess(t, formatCurrency(extra), extra)
          );
          // D7: dated before a balance given earlier (a receipt or an Apple
          // Pay purchase added late): was it already in that balance?
          const transaction: any = await withBalanceAnswer(answered, getTransactions(), (givenAt) =>
            askInBalance(t, i18n.language, givenAt, about)
          );
          if (
            cardPayment &&
            showsUnseenDebt(getTransactions(), [...getTransactions(), transaction], recurringTransactions, transaction, new Date())
          ) {
            unseenDebt = true;
          }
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
            // The category picked for an Apple Pay merchant is remembered for
            // it, so the next automatic one there needs no AI.
            if (fromApplePay && merchantKey && entries.length === 1 && user?.uid) {
              learnMerchantCategory(user.uid, merchantKey, entries[0].category).catch(() => {});
            }
            successFeedback();
            navigation.goBack();
            // Having just logged something is the moment to ask for a rating.
            void entryLoggedForReview();
            if (unseenDebt) {
              askForBalance(t);
            } else if (cardPayment) {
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
        setChoosing(null);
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

      // The category picked for an Apple Pay merchant is remembered for
      // it, so the next automatic one there needs no AI.
      if (fromApplePay && merchantKey && entries.length === 1 && user?.uid) {
        learnMerchantCategory(user.uid, merchantKey, entries[0].category).catch(() => {});
      }
      successFeedback();
      navigation.goBack();
      void entryLoggedForReview();
      if (unseenDebt) {
        askForBalance(t);
      } else if (added.length === 1 && entries.length === 1) {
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

  // On the check step, which item has a choice open below it, and which.
  const [choosing, setChoosing] = useState<{
    index: number;
    what: "category" | "date" | "repeats";
  } | null>(null);
  const toggleChoosing = (index: number, what: "category" | "date" | "repeats") => {
    tapFeedback();
    Keyboard.dismiss();
    setChoosing((now) =>
      now?.index === index && now.what === what ? null : { index, what }
    );
  };
  const change = (
    index: number,
    patch: (entry: ReviewItem) => Partial<ReviewItem>
  ) =>
    setItems((current) =>
      current.map((entry, i) => (i === index ? { ...entry, ...patch(entry) } : entry))
    );

  // "Today", "Yesterday", else "Mar 4" (with the year when it is another).
  const dayLabel = (iso: string) => {
    const day = new Date(isoDateToTimestamp(iso));
    const now = new Date();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    if (iso === toIsoDate(now)) return t("home.today");
    if (iso === toIsoDate(yesterday)) return t("home.yesterday");
    return day.toLocaleDateString(i18n.language, {
      month: "short",
      day: "numeric",
      ...(day.getFullYear() !== now.getFullYear() ? { year: "numeric" as const } : {}),
    });
  };

  // One part of an item on the check step, as a small button.
  const pill = (part: {
    icon: keyof typeof Ionicons.glyphMap;
    iconColor?: string;
    label: string;
    a11y: string;
    open: boolean;
    onPress: () => void;
  }) => (
    <Pressable
      key={part.a11y}
      onPress={part.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${part.a11y}: ${part.label}`}
      accessibilityState={{ expanded: part.open }}
      style={({ pressed }) => [
        styles.pill,
        part.open && { borderColor: colors.primary },
        pressed && { opacity: 0.6 },
      ]}
    >
      <Ionicons name={part.icon} size={15} color={part.iconColor ?? colors.textSecondary} />
      <Text style={styles.pillText} numberOfLines={1}>
        {part.label}
      </Text>
      <Ionicons
        name={part.open ? "chevron-up" : "chevron-down"}
        size={12}
        color={colors.textTertiary}
      />
    </Pressable>
  );
  // One of the choices that open under an item.
  const choice = (label: string, on: boolean, onPress: () => void) => (
    <Pressable
      key={label}
      onPress={() => {
        tapFeedback();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={({ pressed }) => [
        styles.choice,
        on && { backgroundColor: colors.primary + "26", borderColor: colors.primary },
        pressed && { opacity: 0.6 },
      ]}
    >
      <Text style={[styles.choiceText, { color: on ? colors.primary : colors.text }]}>
        {label}
      </Text>
    </Pressable>
  );

  const showPaidWith = items.some(
    (item) => item.type === "expense" && item.repeats === "none"
  );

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
              // Fainter than other grey text: only an example, it should not
              // read as something already typed. "Listening…" stays clear.
              placeholderTextColor={listening ? colors.textTertiary : colors.textTertiary + "8C"}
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
              <View style={{ flex: 1 }} />
              {/* The main button, where a message box has Send. With nothing
                  typed it is the microphone: tap, talk, tap again (now a
                  red stop) and it is sent. Once something is typed it is
                  Send. A build without speech always shows Send. */}
              {speech && (listening || !text.trim()) ? (
                <View>
                  {listening && <Pulse color={colors.error} />}
                  <PressableScale
                    haptic
                    onPress={toggleVoice}
                    accessibilityRole="button"
                    accessibilityLabel={t(listening ? "quick.voice_stop" : "quick.voice")}
                    accessibilityState={{ selected: listening }}
                    style={listening ? [styles.send, { backgroundColor: colors.error }] : styles.send}
                  >
                    <Ionicons name={listening ? "stop" : "mic"} size={listening ? 20 : 24} color={listening ? "#ffffff" : colors.buttonText} />
                  </PressableScale>
                </View>
              ) : (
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
                    size={24}
                    color={text.trim() ? colors.buttonText : colors.textTertiary}
                  />
                </PressableScale>
              )}
            </View>
          </View>

          {/* Or fill in the form yourself. */}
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
              const income = item.type === "income";
              const look = income
                ? { icon: "cash-outline" as const, color: colors.success }
                : categoryVisual(item.category, t);
              const open = choosing?.index === index ? choosing.what : null;
              const repeatText =
                item.repeats === "none"
                  ? t("add_transaction.repeats_none")
                  : t(`quick.repeats_${item.repeats}`);
              // The budget's own categories, with this one first if it is
              // not among them (so it can be picked back).
              const categories = income ? incomeCategories : expenseCategories;
              const categoryChoices =
                item.category && !categories.includes(item.category)
                  ? [item.category, ...categories]
                  : categories;
              return (
                <View
                  key={`${item.description}-${index}`}
                  style={[styles.item, (index < items.length - 1 || showPaidWith) && styles.divider]}
                >
                  <View style={styles.itemTop}>
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {item.description || item.category}
                      </Text>
                      {item.estimated && (
                        <Text style={styles.estimate}>{t("quick.estimated")}</Text>
                      )}
                    </View>
                    <View style={styles.amountBox}>
                      <Text
                        style={[
                          styles.itemAmount,
                          income && { color: colors.success },
                        ]}
                      >
                        {income ? "+" : ""}
                        {getCurrencySymbol()}
                      </Text>
                      <TextInput
                        value={showTyped(item.amountText)}
                        onChangeText={(value) =>
                          change(index, (entry) => ({
                            amountText: readTyped(value, entry.amountText),
                            estimated: false,
                          }))
                        }
                        keyboardType="decimal-pad"
                        selectTextOnFocus
                        accessibilityLabel={t("add_transaction.amount")}
                        style={[
                          styles.itemAmount,
                          styles.amountInput,
                          income && { color: colors.success },
                        ]}
                      />
                    </View>
                    <Pressable
                      hitSlop={10}
                      onPress={() => {
                        tapFeedback();
                        const next = items.filter((_, i) => i !== index);
                        setChoosing(null);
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

                  {/* What was understood, each part one tap to change:
                      category, day, and whether it repeats. */}
                  <View style={styles.pills}>
                    {pill({
                      icon: look.icon,
                      iconColor: look.color,
                      label: item.category || t("add_transaction.category"),
                      a11y: t("add_transaction.category"),
                      open: open === "category",
                      onPress: () => toggleChoosing(index, "category"),
                    })}
                    {pill({
                      icon: "calendar-outline",
                      label: dayLabel(item.date),
                      a11y: t("add_transaction.date"),
                      open: open === "date",
                      onPress: () => {
                        if (Platform.OS === "ios") {
                          toggleChoosing(index, "date");
                          return;
                        }
                        tapFeedback();
                        DateTimePickerAndroid.open({
                          value: new Date(isoDateToTimestamp(item.date)),
                          mode: "date",
                          onChange: (event, date) => {
                            if (event.type === "set" && date) {
                              change(index, () => ({ date: toIsoDate(date) }));
                            }
                          },
                        });
                      },
                    })}
                    {pill({
                      icon: "repeat",
                      iconColor: item.repeats === "none" ? undefined : colors.primary,
                      label: repeatText,
                      a11y: t("home.repeats"),
                      open: open === "repeats",
                      onPress: () => {
                        if (Platform.OS !== "ios") {
                          toggleChoosing(index, "repeats");
                          return;
                        }
                        tapFeedback();
                        Keyboard.dismiss();
                        const labels = REPEATS.map((repeats) =>
                          repeats === "none"
                            ? t("add_transaction.repeats_none")
                            : t(`quick.repeats_${repeats}`)
                        );
                        ActionSheetIOS.showActionSheetWithOptions(
                          {
                            title: t("home.repeats"),
                            options: [...labels, t("common.cancel")],
                            cancelButtonIndex: labels.length,
                          },
                          (picked) => {
                            const repeats = REPEATS[picked];
                            if (repeats) change(index, () => ({ repeats }));
                          }
                        );
                      },
                    })}
                  </View>

                  {open === "category" && (
                    <View style={styles.choices}>
                      {categoryChoices.map((name) => {
                        const on = name === item.category;
                        return choice(name, on, () => {
                          change(index, () => ({ category: name }));
                          setChoosing(null);
                        });
                      })}
                    </View>
                  )}
                  {open === "date" && Platform.OS === "ios" && (
                    <DateTimePicker
                      value={new Date(isoDateToTimestamp(item.date))}
                      mode="date"
                      display="inline"
                      accentColor={colors.primary}
                      themeVariant={isDark ? "dark" : "light"}
                      onChange={(_, date) => {
                        if (date) change(index, () => ({ date: toIsoDate(date) }));
                        setChoosing(null);
                      }}
                    />
                  )}
                  {open === "repeats" && (
                    <View style={styles.choices}>
                      {REPEATS.map((repeats) =>
                        choice(
                          repeats === "none"
                            ? t("add_transaction.repeats_none")
                            : t(`quick.repeats_${repeats}`),
                          repeats === item.repeats,
                          () => {
                            change(index, () => ({ repeats }));
                            setChoosing(null);
                          }
                        )
                      )}
                    </View>
                  )}
                </View>
              );
            })}

            {/* Debit or credit, for the expenses that are saved as entries
                (a repeating bill is set up without one). */}
            {showPaidWith && (
              <View style={styles.paidWith}>
                <Ionicons name="card-outline" size={20} color={colors.textSecondary} />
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
          </View>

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

          {/* The two ways out, on one line. */}
          <View style={styles.links}>
            <Pressable
              hitSlop={8}
              onPress={() => {
                setChoosing(null);
                setItems([]);
                setPhase("compose");
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.linkText}>{t("quick.start_over")}</Text>
            </Pressable>
            <Text style={styles.linkDot}>·</Text>
            <Pressable
              hitSlop={8}
              onPress={enterManually}
              accessibilityRole="button"
              style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.linkText}>{t("quick.enter_manually")}</Text>
            </Pressable>
          </View>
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

      {/* The small print, together at the bottom, only before anything
          is sent (after that it has been said). */}
      {phase === "compose" && (
        <View style={styles.footer}>
          {freeLeft !== null && problem !== "limit" && (
            <Text style={styles.freeLeft}>
              {t("quick.free_left", { count: freeLeft })}
            </Text>
          )}
          <Text style={styles.privacy}>{t("quick.privacy_note")}</Text>
        </View>
      )}
    </ScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 20, paddingBottom: 40 },
    intro: {
      fontSize: 15,
      lineHeight: 21,
      color: colors.textSecondary,
      marginBottom: 12,
      marginHorizontal: 4,
    },

    // Step 1: the message-box composer.
    composer: {
      backgroundColor: colors.surface,
      borderRadius: 24,
      borderCurve: "continuous",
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
    // The main button: microphone, stop, or send.
    send: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    sendDisabled: { backgroundColor: colors.surfaceSecondary },
    manual: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: colors.surface,
      borderRadius: 22,
      borderCurve: "continuous",
      paddingVertical: 18,
      paddingHorizontal: 18,
      marginTop: 14,
    },
    manualText: { flex: 1, fontSize: 16, fontWeight: "600", color: colors.text },
    footer: { marginTop: 22, gap: 6 },
    freeLeft: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
      textAlign: "center",
    },
    privacy: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textTertiary,
      textAlign: "center",
    },

    // While it is read.
    card: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      borderCurve: "continuous",
      paddingHorizontal: 16,
      paddingVertical: 4,
    },
    skeletonRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 14,
    },

    // Step 2: checking what was understood.
    checkPhoto: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: colors.surface,
      borderRadius: 22,
      borderCurve: "continuous",
      padding: 10,
      marginBottom: 12,
    },
    checkPhotoThumb: { width: 52, height: 52, borderRadius: 16 },
    checkPhotoText: { flex: 1, fontSize: 15, fontWeight: "600", color: colors.text },
    photoViewer: { flex: 1, backgroundColor: "#000" },
    photoClose: { position: "absolute", left: 16 },
    item: { paddingVertical: 14 },
    itemTop: { flexDirection: "row", alignItems: "center" },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    itemTitle: { fontSize: 17, fontWeight: "600", color: colors.text },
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
      borderRadius: 999,
      borderCurve: "continuous",
      paddingHorizontal: 12,
    },
    amountInput: { minWidth: 52, paddingVertical: 8, textAlign: "right" },
    estimate: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.warning,
      marginTop: 3,
    },
    remove: { marginLeft: 10 },
    pills: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      maxWidth: "100%",
      paddingVertical: 6,
      paddingLeft: 10,
      paddingRight: 9,
      borderRadius: 999,
      borderCurve: "continuous",
      borderWidth: 1.5,
      borderColor: "transparent",
      backgroundColor: colors.surfaceSecondary,
    },
    pillText: {
      flexShrink: 1,
      maxWidth: 170,
      fontSize: 14,
      fontWeight: "600",
      color: colors.text,
    },
    choices: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 12 },
    choice: {
      paddingVertical: 7,
      paddingHorizontal: 14,
      borderRadius: 999,
      borderCurve: "continuous",
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    choiceText: { fontSize: 15, fontWeight: "600" },
    paidWith: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 12,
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
      borderRadius: 999,
      borderCurve: "continuous",
      padding: 3,
    },
    paymentItem: {
      paddingVertical: 6,
      paddingHorizontal: 14,
      borderRadius: 999,
      borderCurve: "continuous",
    },
    paymentText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.textSecondary,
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
      borderRadius: 999,
      borderCurve: "continuous",
      paddingVertical: 16,
    },
    primaryText: { fontSize: 17, fontWeight: "700", color: colors.buttonText },
    links: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      flexWrap: "wrap",
      marginTop: 16,
      gap: 4,
    },
    link: { padding: 6 },
    linkText: { fontSize: 16, fontWeight: "600", color: colors.primary },
    linkDot: { fontSize: 16, color: colors.textTertiary },

    problem: {
      marginTop: 18,
      backgroundColor: colors.warningLight,
      borderRadius: 16,
      borderCurve: "continuous",
      padding: 14,
    },
    problemText: { fontSize: 15, lineHeight: 21, color: colors.text },
  });
