import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import { useAuth } from "../hooks/useAuth";
import revenueCatService, {
  SubscriptionStatus,
} from "../services/revenueCat";
import {
  joinedBudget,
  onSharedBudgetChange,
  publishPremium,
  ownerPremiumNow,
} from "../services/sharedBudget";

interface SubscriptionContextType {
  subscriptionStatus: SubscriptionStatus | null;
  hasPremiumAccess: () => boolean;
  isEligibleForIntroOffer: () => boolean;
  refreshSubscriptionStatus: (
    forceRefresh?: boolean
  ) => Promise<SubscriptionStatus | null>;
}

const SubscriptionContext = createContext<SubscriptionContextType | undefined>(
  undefined
);

export const useSubscription = () => {
  const context = useContext(SubscriptionContext);
  if (context === undefined) {
    throw new Error(
      "useSubscription must be used within a SubscriptionProvider"
    );
  }
  return context;
};

interface SubscriptionProviderProps {
  children: React.ReactNode;
}

export const SubscriptionProvider: React.FC<SubscriptionProviderProps> = ({
  children,
}) => {
  const { user } = useAuth();
  const [subscriptionStatus, setSubscriptionStatus] =
    useState<SubscriptionStatus | null>(null);
  const [initialized, setInitialized] = useState(false);

  // One subscription covers a shared budget: a partner who joined has
  // Premium while the owner does, without subscribing themselves.
  const [coveredByOwner, setCoveredByOwner] = useState(
    () => ownerPremiumNow(joinedBudget())
  );
  useEffect(() => {
    const look = () => setCoveredByOwner(ownerPremiumNow(joinedBudget()));
    look();
    return onSharedBudgetChange(look);
  }, [user?.uid]);
  // And the owner's app says so to their partners. Only what the store
  // has confirmed is passed on: a failed check never takes it away.
  useEffect(() => {
    if (!user?.uid || !subscriptionStatus?.verified) return;
    publishPremium(
      subscriptionStatus.isPremium,
      subscriptionStatus.expirationDate ? new Date(subscriptionStatus.expirationDate).getTime() : undefined
    );
  }, [user?.uid, subscriptionStatus?.verified, subscriptionStatus?.isPremium, subscriptionStatus?.expirationDate]);

  const initializeSubscription = useCallback(async () => {
    try {
      // Initializing subscription

      // Initialize RevenueCat if not already done
      if (!initialized) {
        await revenueCatService.initialize();
        setInitialized(true);
        // RevenueCat initialized
      }

      // Set user if logged in
      if (user?.uid) {
        await revenueCatService.setUser(user.uid);
        // User set for RevenueCat
      }

      // Get subscription status
      const status = await revenueCatService.checkSubscriptionStatus();
      setSubscriptionStatus(status);
      // Initial subscription status loaded
    } catch (error) {
      console.error(
        "SubscriptionContext: Failed to initialize subscription:",
        error
      );
      // Set default status on error
      setSubscriptionStatus({
        isPremium: false,
        isActive: false,
        features: [],
      });
    }
  }, [user, initialized]);

  const refreshSubscriptionStatus = useCallback(
    async (forceRefresh: boolean = false) => {
      try {
        // Refreshing subscription status
        const status = await revenueCatService.checkSubscriptionStatus(
          forceRefresh
        );
        setSubscriptionStatus(status);
        // New subscription status loaded
        return status;
      } catch (error) {
        console.error(
          "SubscriptionContext: Failed to refresh subscription status:",
          error
        );
        return null;
      }
    },
    []
  );

  const hasPremiumAccess = useCallback((): boolean => {
    return subscriptionStatus?.isPremium || coveredByOwner;
  }, [subscriptionStatus, coveredByOwner]);

  const isEligibleForIntroOffer = useCallback((): boolean => {
    return subscriptionStatus?.isEligibleForIntroOffer ?? false;
  }, [subscriptionStatus]);

  // Initialize subscription when user changes
  useEffect(() => {
    initializeSubscription();
  }, [initializeSubscription]);

  // Check for subscription expiration on app start
  useEffect(() => {
    if (!user?.uid || !subscriptionStatus) return;

    const checkExpirationOnStart = async () => {
      try {
        const currentStatus = await revenueCatService.checkSubscriptionStatus(
          true
        );

        // If subscription expired while app was closed, update it
        if (!currentStatus.isPremium && subscriptionStatus.isPremium) {
          setSubscriptionStatus(currentStatus);
        }
      } catch (error) {
        console.error(
          "SubscriptionContext: Error checking expiration on app start:",
          error
        );
      }
    };

    // Check after a short delay to ensure everything is initialized
    const timeout = setTimeout(checkExpirationOnStart, 2000);

    return () => clearTimeout(timeout);
  }, [user?.uid, subscriptionStatus]);

  // Set up customer info update listener for real-time subscription changes
  useEffect(() => {
    if (!user?.uid) return;

    // Setting up customer info update listener

    // Add listener for customer info updates
    const removeListener = revenueCatService.addCustomerInfoUpdateListener(
      async (customerInfo) => {
        // Customer info update received, refreshing subscription status

        try {
          // Force refresh subscription status immediately when customer info changes
          const newStatus = await revenueCatService.checkSubscriptionStatus(
            true
          );

          setSubscriptionStatus(newStatus);
          // Subscription status updated from listener
        } catch (error) {
          console.error(
            "SubscriptionContext: Failed to refresh subscription status from listener:",
            error
          );
        }
      }
    );

    // Cleanup listener when user changes or component unmounts
    return () => {
      // Removing customer info update listener
      removeListener();
    };
  }, [user?.uid]);

  // Periodic check for subscription expiration (every 5 minutes)
  useEffect(() => {
    if (!user?.uid || !subscriptionStatus?.isPremium) return;

    const checkExpiration = async () => {
      try {
        const currentStatus = await revenueCatService.checkSubscriptionStatus(
          true
        );

        // If subscription expired, update it
        if (!currentStatus.isPremium && subscriptionStatus.isPremium) {
          setSubscriptionStatus(currentStatus);
        }
      } catch (error) {
        console.error(
          "SubscriptionContext: Error in periodic expiration check:",
          error
        );
      }
    };

    const interval = setInterval(checkExpiration, 5 * 60 * 1000); // 5 minutes

    return () => clearInterval(interval);
  }, [user?.uid, subscriptionStatus?.isPremium]);

  const value: SubscriptionContextType = {
    subscriptionStatus,
    hasPremiumAccess,
    isEligibleForIntroOffer,
    refreshSubscriptionStatus,
  };

  return (
    <SubscriptionContext.Provider value={value}>
      {children}
    </SubscriptionContext.Provider>
  );
};
