// README D11: when two people tick (or pay) the same bill or pay with
// different amounts, asks once each time the app opens "Two amounts were
// entered for Rent. Which is right?". The answer is kept on the chosen
// entry (`tickChosenAt`); until then the cautious amount counts (for a
// bill the larger, for pay the smaller: recurring.oneTickPerOccurrence).
// Nothing is deleted. Renders nothing.
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { tickConflictsOf } from "../services/recurring";
import { updateTransaction } from "../services/userData";
import { askWhichAmount } from "../utils/entryAlerts";

export const TickConflictAsker = () => {
  const { t } = useTranslation();
  const { formatCurrency } = useCurrency();
  const { transactions, recurringTransactions, updateTransactionsOptimistically } = useData();
  // Asked once per occurrence while the app is open; one question at a time.
  const asked = useRef(new Set<string>());
  const asking = useRef(false);

  useEffect(() => {
    if (asking.current) return;
    const next = tickConflictsOf(transactions || [], recurringTransactions || []).find(
      (conflict) =>
        !asked.current.has(conflict.key) &&
        conflict.choices.every(({ entry }) => entry?.id && !String(entry.id).startsWith("temp-"))
    );
    if (!next) return;
    asked.current.add(next.key);
    asking.current = true;
    askWhichAmount(
      t,
      next.name,
      next.choices.map(({ amount }) => formatCurrency(amount))
    )
      .then((index) => {
        const chosen = index === null ? undefined : next.choices[index]?.entry;
        if (!chosen) return;
        const entry = { ...chosen, tickChosenAt: Date.now() };
        (updateTransactionsOptimistically as (change: (current: any[]) => any[]) => void)((current) =>
          current.map((item) => (item.id === entry.id ? entry : item))
        );
        return updateTransaction(entry);
      })
      .catch((error) => console.error("Error saving the chosen amount:", error))
      .finally(() => {
        asking.current = false;
      });
  }, [transactions, recurringTransactions, t, formatCurrency, updateTransactionsOptimistically]);

  return null;
};
