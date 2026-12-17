// Links Apple Pay purchases added automatically to the bill they pay, when
// exactly one open occurrence fits on name, amount and date (README D10).
// The rest are asked about when opened ("Is this Rent for December?").
// Renders nothing.
import { useEffect, useRef } from "react";
import { useData } from "../contexts/DataContext";
import { importsToLink } from "../services/entryQuestions";
import { updateTransaction } from "../services/userData";

export const ImportLinker = () => {
  const { transactions, recurringTransactions, updateTransactionsOptimistically } = useData();
  // Each import is linked once, even while the save is on its way.
  const done = useRef(new Set<string>());

  useEffect(() => {
    const links = importsToLink(transactions, recurringTransactions).filter(
      ({ entry }) => entry?.id && !String(entry.id).startsWith("temp-") && !done.current.has(String(entry.id))
    );
    if (links.length === 0) return;
    const linked = new Map(links.map(({ entry, fields }) => [entry.id, { ...entry, ...fields }]));
    links.forEach(({ entry }) => done.current.add(String(entry.id)));
    (updateTransactionsOptimistically as (change: (current: any[]) => any[]) => void)((current) =>
      current.map((item) => linked.get(item.id) ?? item)
    );
    linked.forEach((entry) => {
      updateTransaction(entry).catch(() => done.current.delete(String(entry.id)));
    });
  }, [transactions, recurringTransactions, updateTransactionsOptimistically]);

  return null;
};
