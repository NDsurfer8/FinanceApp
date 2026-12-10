import { useCallback, useMemo } from "react";
import { useData, type ListUpdate } from "../contexts/DataContext";

export const useZeroLoading = () => {
  const dataContext = useData();

  // Check if we have any data loaded
  const hasData = useMemo(() => {
    return (
      dataContext.transactions.length > 0 ||
      dataContext.recurringTransactions.length > 0
    );
  }, [dataContext]);

  // Get data instantly without any loading
  const getDataInstantly = useCallback(() => {
    return {
      transactions: dataContext.transactions,
      recurringTransactions: dataContext.recurringTransactions,
      hasData,
      lastUpdated: dataContext.lastUpdated,
    };
  }, [dataContext, hasData]);

  // Update data optimistically (immediate UI update)
  const updateDataOptimistically = useCallback(
    (updates: {
      transactions?: ListUpdate;
      recurringTransactions?: ListUpdate;
    }) => {
      if (updates.transactions) {
        dataContext.updateTransactionsOptimistically(updates.transactions);
      }
      if (updates.recurringTransactions) {
        dataContext.updateRecurringTransactionsOptimistically(
          updates.recurringTransactions
        );
      }
    },
    [dataContext]
  );

  // Background refresh (doesn't block UI)
  const refreshInBackground = useCallback(async () => {
    if (dataContext.isDataStale()) {
      // Don't await - let it run in background
      dataContext.refreshData().catch((error) => {
        console.error("Background refresh failed:", error);
      });
    }
  }, [dataContext]);

  return {
    ...dataContext,
    hasData,
    getDataInstantly,
    updateDataOptimistically,
    refreshInBackground,
  };
};
