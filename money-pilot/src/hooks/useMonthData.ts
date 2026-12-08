import { useEffect, useMemo, useState } from "react";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import { getProjectedTransactionsForMonth } from "../services/transactionService";

const monthlyAmount = (rt: any): number => {
  if (rt.frequency === "weekly") return rt.amount * 4;
  if (rt.frequency === "biweekly") return rt.amount * 2;
  return rt.amount;
};

const byNewest = (a: any, b: any) => (b.date || 0) - (a.date || 0);

/**
 * Everything the Budget and Expenses tabs need for one month: what was
 * entered, plus recurring bills and income that apply to that month.
 */
export const useMonthData = (month: Date) => {
  const { user } = useAuth();
  const { transactions, recurringTransactions } = useData();

  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const monthKey = `${year}-${monthIndex}`;

  const now = new Date();
  const isPast =
    year < now.getFullYear() ||
    (year === now.getFullYear() && monthIndex < now.getMonth());

  // Recurring items that have not been entered yet for this or a later month.
  const [projected, setProjected] = useState<{ key: string; items: any[] }>({
    key: "",
    items: [],
  });

  useEffect(() => {
    if (isPast || !user?.uid) return;
    let cancelled = false;

    getProjectedTransactionsForMonth(user.uid, new Date(year, monthIndex, 1))
      .then((result) => {
        if (!cancelled) {
          setProjected({ key: monthKey, items: result.projected });
        }
      })
      .catch((error) =>
        console.error("Error loading recurring items for month:", error)
      );

    return () => {
      cancelled = true;
    };
  }, [isPast, user?.uid, year, monthIndex, monthKey, transactions, recurringTransactions]);

  return useMemo(() => {
    const actual = transactions.filter((tx) => {
      const date = new Date(tx.date);
      return date.getMonth() === monthIndex && date.getFullYear() === year;
    });

    const upcoming = !isPast && projected.key === monthKey ? projected.items : [];

    // Past months: recurring income that was never entered still counts.
    const pastRecurringIncome = isPast
      ? recurringTransactions
          .filter((rt) => {
            if (rt.type !== "income" || !rt.isActive) return false;

            const start = new Date(rt.startDate || rt.date);
            if (
              start.getFullYear() > year ||
              (start.getFullYear() === year && start.getMonth() > monthIndex)
            ) {
              return false;
            }

            if (rt.endDate) {
              const end = new Date(rt.endDate);
              if (
                year > end.getFullYear() ||
                (year === end.getFullYear() && monthIndex > end.getMonth())
              ) {
                return false;
              }
            }

            return !actual.some((tx) => tx.recurringTransactionId === rt.id);
          })
          .map((rt) => ({
            id: `virtual-recurring-income-${rt.id}-${monthKey}`,
            amount: monthlyAmount(rt),
            type: "income" as const,
            category: rt.category,
            description: rt.name,
            date: new Date(year, monthIndex, 1).getTime(),
            recurringTransactionId: rt.id,
            isProjected: true,
            isVirtual: true,
          }))
      : [];

    const all = [...actual, ...upcoming, ...pastRecurringIncome];
    const income = all.filter((tx) => tx.type === "income").sort(byNewest);
    const expenses = all.filter((tx) => tx.type === "expense").sort(byNewest);
    const sum = (items: any[]) =>
      items.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

    return {
      income,
      expenses,
      totalIncome: sum(income),
      totalExpenses: sum(expenses),
    };
  }, [transactions, recurringTransactions, projected, isPast, year, monthIndex, monthKey]);
};
