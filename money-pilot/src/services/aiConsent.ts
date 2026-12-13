import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import i18n from "i18next";

// Quick add reads what is typed or photographed with an outside AI service
// (OpenAI). It is named, and asked about, before anything is first sent.
// Entries read on the phone itself ("coffee 5" for a name used before)
// never ask. What goes there: the words or the photo, the category names,
// the currency and the date. Never a name, an email or an account id.

const KEY = "ai_consent";

/** Whether sending to the AI service is allowed, asking the first time. */
export const allowAi = async (): Promise<boolean> => {
  try {
    if ((await AsyncStorage.getItem(KEY)) === "yes") return true;
  } catch {
    // Unreadable: ask.
  }
  return new Promise((resolve) => {
    Alert.alert(
      i18n.t("quick.ai_consent_title"),
      i18n.t("quick.ai_consent_message"),
      [
        { text: i18n.t("quick.ai_consent_no"), style: "cancel", onPress: () => resolve(false) },
        {
          text: i18n.t("quick.ai_consent_yes"),
          onPress: () => {
            AsyncStorage.setItem(KEY, "yes").catch(() => {});
            resolve(true);
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
};
