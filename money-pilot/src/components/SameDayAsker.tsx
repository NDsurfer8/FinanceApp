// README D19 point 4: pay and bills due on the day a balance was given (and
// entries made ahead for that day) that were left without an answer to
// "Already in this balance?" are asked about again each time the app
// opens, one at a time, until answered: "Was this already in the balance
// you gave on <date>?" with the item named below. The answer is kept on
// that balance (`sameDayIn`, point 3), as if it had been given on its
// screen. Until then the cautious reading holds (pay in question, bills
// still due). Dismissing leaves it open for the next time. Renders nothing.
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useTranslation } from "react-i18next";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { openSameDayQuestionsOf } from "../services/correction";
import { withSameDayAnswer } from "../services/balanceMoment";
import { updateTransaction } from "../services/userData";
import { askInBalance } from "../utils/entryAlerts";

/** How long after the app opens its data is looked at as it arrives. */
const LOOK_FOR_MS = 20_000;

export const SameDayAsker = () => {
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const { transactions, recurringTransactions, updateTransactionsOptimistically } = useData();
  // When the app (last) opened: a balance given since was asked about on
  // its own screen just now; its open items wait for the next opening.
  const openedAt = useRef(Date.now());
  // Asked once per item while the app is open; one question at a time.
  const asked = useRef(new Set<string>());
  const asking = useRef(false);
  // Look again (after an answer, or a question dismissed).
  const checking = useRef(true);
  // Moves on after each question, so the next open item is asked.
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    // Back from the background (not a glance at Control Center): an opening.
    let away = false;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "background") away = true;
      if (next === "active" && away) {
        away = false;
        openedAt.current = Date.now();
        asked.current.clear();
        checking.current = true;
        setTurn((value) => value + 1);
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (asking.current || !transactions?.length) return;
    // Looked for when the app opens (while its data arrives) and after
    // each answer, not on every later change: reading every month with a
    // balance is not free on a phone.
    if (!checking.current && Date.now() > openedAt.current + LOOK_FOR_MS) return;
    checking.current = false;
    const now = new Date();
    const [next] = openSameDayQuestionsOf(transactions, recurringTransactions || [], now, openedAt.current, 1, (question) =>
      asked.current.has(`${question.balance?.id}|${question.id}`)
    );
    if (!next) return;
    asked.current.add(`${next.balance?.id}|${next.id}`);
    asking.current = true;
    askInBalance(t, i18n.language, next.givenAt, `${next.name} · ${formatCurrency(next.amount)}`)
      .then((answer) => {
        if (typeof answer !== "boolean") return;
        const balance = withSameDayAnswer(next.balance, next.id, answer);
        (updateTransactionsOptimistically as (change: (current: any[]) => any[]) => void)((current) =>
          current.map((item) => (item.id === balance.id ? balance : item))
        );
        return updateTransaction(balance);
      })
      .catch((error) => console.error("Error saving the answer:", error))
      .finally(() => {
        asking.current = false;
        checking.current = true;
        setTurn((value) => value + 1);
      });
  }, [transactions, recurringTransactions, t, i18n.language, formatCurrency, updateTransactionsOptimistically, turn]);

  return null;
};
