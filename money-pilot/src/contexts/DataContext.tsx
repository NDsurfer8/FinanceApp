import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useAuth } from "../hooks/useAuth";
import {
  getUserTransactions,
  getUserRecurringTransactions,
  removeTransaction,
  saveTransaction,
} from "../services/userData";
import {
  mergePending,
  pendingOf,
  settleArrived,
  sendPending,
  tempIdOf,
} from "../services/outbox";
import revenueCatService from "../services/revenueCat";
import { onTheirDays } from "../utils/dateUtils";
import { loadBudgetPlan } from "../services/savingsPlanSync";
import { EMPTY_PLAN, expectedIncomeOn, expectedIncomeOnOf, setExpectedIncomeOn } from "../services/savingsPlan";
import { withBalancesAnchored } from "../services/migrations";
import {
  incomeConfirmedFrom,
  setIncomeConfirmedFrom,
} from "../services/recurring";
import type { BudgetPlan, SavingsPlan } from "../services/savingsPlan";
import type { PlanResult } from "../services/savingsPlanStore";

// Said when a change made offline could not be applied because the plan
// had been changed on another phone in the meantime.
const tellIfPlanConflict = (result: PlanResult) => {
  if (result.conflict) {
    Alert.alert(i18next.t("home.savings"), i18next.t("home.plan_conflict"));
  }
};
import { AppState } from "react-native";
import { Alert } from "react-native";
import i18next from "i18next";
import {
  budgetUid,
  joinedBudget,
  loadSharedBudget,
  onSharedBudgetChange,
  watchOwnSharing,
  takeEndedByOwner,
} from "../services/sharedBudget";
import { watchSharedBudget } from "../services/liveBudget";
import {
  withMonthFromServer,
  withRecurringFromServer,
} from "../services/liveMerge";

// Said once when a partner has stopped sharing, so the change of budget on
// screen does not come as a surprise.
const tellIfSharingEnded = () => {
  if (takeEndedByOwner()) {
    Alert.alert(i18next.t("share.title"), i18next.t("share.ended"));
  }
};

interface DataContextType {
  // Data
  /**
   * The budget's entries as every figure reads them: balances the released
   * app saved are read as migrated (anchored) even before the migration's
   * writes are made or read back (MR-84, migrations.withBalancesAnchored).
   */
  transactions: any[];
  /** The entries as stored, for the migration (useBudgetMonth) only. */
  storedTransactions: any[];
  recurringTransactions: any[];
  /** The budget's financial settings (see services/savingsPlan). */
  budgetPlan: BudgetPlan;
  /** The monthly saving, by month: `budgetPlan.saving`. */
  savingsPlan: SavingsPlan;
  updateBudgetPlan: (update: (current: BudgetPlan) => BudgetPlan) => void;

  // Loading states
  isLoading: boolean;
  // True once the first load attempt has finished (successfully or not)
  hasLoadedOnce: boolean;
  /** A load has succeeded: what is shown is the budget, not an empty
   * placeholder left by a failed load (offline at start, say). */
  hasLoadedData: boolean;
  lastUpdated: Date | null;

  // Actions
  refreshData: () => Promise<void>;
  refreshTransactions: () => Promise<void>;
  refreshRecurringTransactions: () => Promise<void>;

  // Cache management
  isDataStale: () => boolean;

  // Optimistic update methods
  // Each takes either a whole list or a function of the newest list. Use
  // the function form after any `await`, so a change made in the meantime
  // (a tick, a delete, another save) is never overwritten by an old copy.
  updateTransactionsOptimistically: (update: ListUpdate) => void;
  updateRecurringTransactionsOptimistically: (update: ListUpdate) => void;
  /** The newest list, including updates React has not rendered yet. */
  getTransactions: () => any[];
}

export type ListUpdate = any[] | ((current: any[]) => any[]);

const DataContext = createContext<DataContextType | undefined>(undefined);

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error("useData must be used within a DataProvider");
  }
  return context;
};

interface DataProviderProps {
  children: React.ReactNode;
}

export const DataProvider: React.FC<DataProviderProps> = ({ children }) => {
  const { user } = useAuth();

  // State for user data
  const [transactions, setTransactionsAsGiven] = useState<any[]>([]);
  // Every entry is kept on the day it was made for (README §2.2, MR-59):
  // one made in another time zone, or by a partner abroad, is not moved to
  // another day or month on this phone (utils/dateUtils, onItsDay).
  const setTransactions = useCallback(
    (next: any[] | ((current: any[]) => any[])) =>
      setTransactionsAsGiven((current) =>
        onTheirDays(typeof next === "function" ? next(current) : next)
      ),
    []
  );
  const [recurringTransactions, setRecurringTransactions] = useState<any[]>([]);
  const [budgetPlan, setBudgetPlan] = useState<BudgetPlan>(EMPTY_PLAN);

  // Loading states
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(false);
  const [hasLoadedData, setHasLoadedData] = useState<boolean>(false);
  // The account the loaded budget belongs to. "Loaded" is only said for
  // the account signed in now, so nothing reads an earlier account's
  // budget (a guest's empty one) as this account's.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  // Refs for tracking staleness
  const lastDataRefresh = useRef<Date | null>(null);
  // Whose budget is on screen. Signing in from a guest goes straight from
  // one account to another, with no signed-out moment in between: the
  // guest's (empty) budget must not stand for the new account's while that
  // one loads, or it would look like a new, empty budget and start setup.
  const dataOwner = useRef<string | null>(null);

  // Entries kept on the phone because their save was not confirmed (the
  // app was closed, or there was no signal) are added to what the database
  // returned, and sent again. See services/outbox.
  const withOutbox = useCallback(async (uid: string, fromServer: any[]) => {
    const { arrived, waiting, list } = mergePending(
      await pendingOf(uid),
      fromServer
    );
    arrived.forEach((item) => settleArrived(uid, item.outboxId));
    waiting.forEach((item) => {
      const tempId = tempIdOf(item.outboxId);
      sendPending(uid, item, { save: saveTransaction, remove: removeTransaction })
        .then((id) =>
          setTransactions((current) =>
            id
              ? current.map((tx) => (tx.id === tempId ? { ...tx, id } : tx))
              : current.filter((tx) => tx.id !== tempId)
          )
        )
        // Still no luck: it stays in the outbox for the next try.
        .catch(() => {});
    });
    return list;
  }, []);
  // Load all user data
  const loadAllData = useCallback(async () => {
    if (!user?.uid) return;

    setIsLoading(true);
    try {
      // Whose budget this is (the person's own, or a partner's shared one)
      // has to be known before anything is read.
      await loadSharedBudget(user.uid);
      tellIfSharingEnded();
      const [
        userTransactions,
        userRecurringTransactions,
        plan,
      ] = await Promise.all([
        getUserTransactions(user.uid),
        getUserRecurringTransactions(user.uid),
        loadBudgetPlan(user.uid),
      ]);

      const merged = await withOutbox(user.uid, userTransactions);
      // Another account signed in meanwhile: this one is not on screen.
      if (dataOwner.current !== user.uid) return;
      setTransactions(merged);
      setRecurringTransactions(userRecurringTransactions);
      setBudgetPlan(plan.plan);
      tellIfPlanConflict(plan);
      setLastUpdated(new Date());
      lastDataRefresh.current = new Date();
      setHasLoadedData(true);
    } catch (error) {
      console.error("Error loading user data:", error);
    } finally {
      // Only for the account on screen (a load for an earlier one says
      // nothing about this one).
      if (dataOwner.current === user.uid) {
        setIsLoading(false);
        setHasLoadedOnce(true);
        setLoadedFor(user.uid);
      }
    }
  }, [user?.uid, withOutbox]);

  // A shared budget changes on someone else's phone too. Coming back to
  // the app, and joining or leaving a shared budget, fetch it again quietly
  // (no loading state, so nothing on screen flickers).
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const [nextTransactions, nextRecurring, nextPlan] = await Promise.all([
          getUserTransactions(uid),
          getUserRecurringTransactions(uid),
          loadBudgetPlan(uid),
        ]);
        if (cancelled) return;
        setTransactions(await withOutbox(uid, nextTransactions));
        setRecurringTransactions(nextRecurring);
        setBudgetPlan(nextPlan.plan);
        tellIfPlanConflict(nextPlan);
        lastDataRefresh.current = new Date();
      } catch (error) {
        console.error("Error refreshing budget:", error);
      }
    };
    const stopListening = onSharedBudgetChange(refresh);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      const last = lastDataRefresh.current?.getTime() || 0;
      if (Date.now() - last < 30 * 1000) return;
      // Looks again at whether sharing is still on; if that changed, the
      // listener above refreshes, otherwise do it here.
      const before = budgetUid();
      loadSharedBudget(uid, true).then(() => {
        tellIfSharingEnded();
        if (!cancelled && budgetUid() === before) refresh();
      });
    });
    return () => {
      cancelled = true;
      stopListening();
      subscription.remove();
    };
  }, [user?.uid]);

  // A shared budget, while the app is open: changes made on the other
  // phone arrive as they happen (see services/liveBudget). Not for a
  // budget nobody else is on, and not in the background. The owner's phone
  // also watches whether anyone has joined, so a partner who joins while
  // it is open is listened to straight away.
  useEffect(() => {
    const uid = user?.uid;
    if (!uid || !hasLoadedOnce) return;
    let stopBudget: (() => void) | null = null;
    let stopSharing: (() => void) | null = null;
    const listen = () => {
      if (!stopBudget) {
        stopBudget = watchSharedBudget(uid, {
          onPlan: (plan) => setBudgetPlan(plan),
          onMonth: (entries, seenBefore) =>
            setTransactions((current) =>
              withMonthFromServer(current, seenBefore, entries)
            ),
          onRecurring: (items) =>
            setRecurringTransactions((current) =>
              withRecurringFromServer(current, items)
            ),
        });
      }
    };
    const stopListening = () => {
      stopBudget?.();
      stopBudget = null;
    };
    const end = () => {
      stopListening();
      stopSharing?.();
      stopSharing = null;
    };
    const start = () => {
      if (stopBudget || stopSharing || AppState.currentState === "background") return;
      if (joinedBudget()) {
        // On someone else's budget: it is shared, by definition.
        listen();
        return;
      }
      stopSharing = watchOwnSharing(uid, (shared) => {
        if (shared) listen();
        else stopListening();
      });
    };
    start();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") start();
      else if (state === "background") end();
    });
    const stopOnChange = onSharedBudgetChange(() => {
      end();
      start();
    });
    return () => {
      end();
      subscription.remove();
      stopOnChange();
    };
  }, [user?.uid, hasLoadedOnce]);

  // Refresh functions
  const refreshData = useCallback(async () => {
    await loadAllData();
  }, [loadAllData]);

  const refreshTransactions = useCallback(async () => {
    if (!user?.uid) return;
    const userTransactions = await getUserTransactions(user.uid);
    setTransactions(await withOutbox(user.uid, userTransactions));
  }, [user?.uid, withOutbox]);

  const refreshRecurringTransactions = useCallback(async () => {
    if (!user?.uid) return;
    const userRecurringTransactions = await getUserRecurringTransactions(
      user.uid
    );
    setRecurringTransactions(userRecurringTransactions);
  }, [user?.uid]);

  const updateBudgetPlan = useCallback(
    (update: (current: BudgetPlan) => BudgetPlan) => setBudgetPlan(update),
    []
  );

  // Staleness checks
  const isDataStale = useCallback(() => {
    if (!lastDataRefresh.current) return true;
    const now = new Date();
    const timeDiff = now.getTime() - lastDataRefresh.current.getTime();
    return timeDiff > 5 * 60 * 1000; // 5 minutes
  }, []);

  // Optimistic update methods. The refs always hold the newest lists, so
  // several updates in a row (before React renders) build on each other.
  const transactionsRef = useRef(transactions);
  transactionsRef.current = transactions;
  const recurringRef = useRef(recurringTransactions);
  recurringRef.current = recurringTransactions;

  const updateTransactionsOptimistically = useCallback(
    (update: ListUpdate) => {
      const next = onTheirDays(
        typeof update === "function" ? update(transactionsRef.current) : update
      );
      transactionsRef.current = next;
      setTransactions(next);
    },
    []
  );

  const updateRecurringTransactionsOptimistically = useCallback(
    (update: ListUpdate) => {
      const next =
        typeof update === "function" ? update(recurringRef.current) : update;
      recurringRef.current = next;
      setRecurringTransactions(next);
    },
    []
  );

  const getTransactions = useCallback(() => transactionsRef.current, []);

  // Load data when user changes (optimized for app refresh)
  useEffect(() => {
    if (user) {
      if (dataOwner.current !== user.uid) {
        if (dataOwner.current !== null) {
          setTransactions([]);
          setRecurringTransactions([]);
          setBudgetPlan(EMPTY_PLAN);
          setHasLoadedData(false);
          setHasLoadedOnce(false);
        }
        dataOwner.current = user.uid;
      }
      // Load user data - this is fast from Firebase
      loadAllData();

      // Load subscription status
      const loadSubscriptionStatus = async () => {
        try {
          await revenueCatService.setUser(user.uid);
          await revenueCatService.checkSubscriptionStatus();
        } catch (error) {
          console.error(
            "Failed to load subscription status in DataContext:",
            error
          );
        }
      };
      loadSubscriptionStatus();
    } else {
      // Clear data when user logs out
      setTransactions([]);
      setRecurringTransactions([]);
      setBudgetPlan(EMPTY_PLAN);
      setLastUpdated(null);
      setHasLoadedOnce(false);
      setHasLoadedData(false);
      dataOwner.current = null;
    }
  }, [user, loadAllData]);

  // From when repeating income waits to be confirmed (see recurring.ts).
  // The figures are worked out from the repeating items, so when this
  // changes they are handed out afresh and every screen works them out
  // again. A date still waiting for the server (-1) does not count yet.
  const confirmFrom =
    typeof budgetPlan.incomeFrom === "number" && budgetPlan.incomeFrom > 0
      ? budgetPlan.incomeFrom
      : null;
  if (incomeConfirmedFrom() !== confirmFrom) setIncomeConfirmedFrom(confirmFrom);
  // P-5: the day the next income is expected (a budget with no repeating
  // pay plans until then, never less than a month): the same way, so the
  // figures are worked out again when it changes.
  const expectedOn = expectedIncomeOnOf(budgetPlan);
  if (expectedIncomeOn() !== expectedOn) setExpectedIncomeOn(expectedOn);
  const repeatingForFigures = useMemo(
    () => [...recurringTransactions],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recurringTransactions, confirmFrom, expectedOn]
  );

  // MR-84: one reading for every figure, from the first render. A budget
  // the released app kept is read with its balances anchored as the
  // migration anchors them, so nothing on screen (or on the widget) is the
  // unanchored reading of a budget whose migration has not landed yet:
  // offline, refused by the database's rules, or written this session.
  const transactionsForFigures = useMemo(
    () => withBalancesAnchored({ plan: budgetPlan, transactions, recurringTransactions }),
    [transactions, recurringTransactions, budgetPlan]
  );

  const value: DataContextType = {
    transactions: transactionsForFigures,
    storedTransactions: transactions,
    recurringTransactions: repeatingForFigures,
    budgetPlan,
    savingsPlan: budgetPlan.saving,
    updateBudgetPlan,
    isLoading,
    hasLoadedOnce: hasLoadedOnce && !!user?.uid && loadedFor === user.uid,
    hasLoadedData: hasLoadedData && !!user?.uid && loadedFor === user.uid,
    lastUpdated,
    refreshData,
    refreshTransactions,
    refreshRecurringTransactions,
    isDataStale,
    updateTransactionsOptimistically,
    updateRecurringTransactionsOptimistically,
    getTransactions,
  };

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};
