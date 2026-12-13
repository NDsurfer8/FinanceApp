import { useCallback } from "react";
import { Alert } from "react-native";
import { useNavigation } from "@react-navigation/native";
import PurchasesUI, { PAYWALL_RESULT } from "react-native-purchases-ui";
import i18n from "../config/i18n";
import { useSubscription } from "../contexts/SubscriptionContext";
import revenueCatService from "../services/revenueCat";
import { isGuest } from "../services/guest";

/**
 * Just subscribed without an account: the subscription is safe (the store
 * can always restore it), but the budget lives only on this phone. The
 * moment someone has paid is when it matters most, so they are asked, once,
 * to create an account. "Not now" is fine.
 */
const offerAccount = (navigation: any) =>
  Alert.alert(i18n.t("guest.nudge_title"), i18n.t("guest.nudge_text"), [
    { text: i18n.t("guest.not_now"), style: "cancel" },
    {
      text: i18n.t("guest.create_account"),
      // Back to what they were doing once the account is made.
      onPress: () => navigation.navigate("CreateAccount", { reason: "subscribed" }),
    },
  ]);

export const usePaywall = () => {
  const { refreshSubscriptionStatus } = useSubscription();
  const navigation = useNavigation<any>();

  const presentPaywall = useCallback(async () => {
    try {
      // Prepare paywall with preloaded data for better performance
      const paywallPrep = await revenueCatService.preparePaywall();

      if (!paywallPrep.isReady) {
        console.error("Paywall not ready, offerings not available");
        return false;
      }

      // Only a purchase or a restore made on the paywall counts (not
      // closing it, whatever the status was before).
      const result = await PurchasesUI.presentPaywall();
      const bought = result === PAYWALL_RESULT.PURCHASED || result === PAYWALL_RESULT.RESTORED;

      // Handle purchase completion with multiple attempts
      let attempts = 0;
      const maxAttempts = 3;
      let subscriptionStatus = null;

      while (attempts < maxAttempts) {
        attempts++;

        // Add a delay between attempts to allow RevenueCat to process
        if (attempts > 1) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }

        try {
          // Use the new handlePurchaseCompletion method
          subscriptionStatus =
            await revenueCatService.handlePurchaseCompletion();

          // If we get a premium status, we can stop trying
          if (subscriptionStatus?.isPremium) {
            break;
          }
        } catch (error) {
          console.error(`Attempt ${attempts} failed:`, error);
        }
      }

      // Also refresh the global subscription context
      if (subscriptionStatus?.isPremium) {
        await refreshSubscriptionStatus(true);
        // A guest who has just subscribed: offer an account (see above).
        if (bought && isGuest()) offerAccount(navigation);
      }

      return true;
    } catch (error) {
      console.error("Failed to present paywall:", error);
      return false;
    }
  }, [refreshSubscriptionStatus, navigation]);

  return { presentPaywall };
};
