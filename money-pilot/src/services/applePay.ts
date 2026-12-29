// Apple Pay tracking: an Apple Shortcuts "Wallet transaction" automation on
// the person's iPhone sends each Apple Pay tap to our server
// (functions/applePay.js), which either adds it to the budget (Automatically
// add, Premium) or answers with a link that opens Quick add filled in (Ask
// before adding). Nothing here reads Wallet: Apple gives the shortcut the
// amount, the merchant and the card's Wallet name, nothing more.
//
// The settings live in the person's own part of the database,
// users/{uid}/applePay, because the server reads them when a purchase comes
// in (it runs without the app). On a shared budget each person has their
// own: their own cards, their own shortcut.
import { Platform } from "react-native";
import { onValue, ref, remove, update } from "firebase/database";
import { getFunctions, httpsCallable } from "firebase/functions";
import { app, db } from "./firebase";

export type ApplePayMode = "off" | "ask" | "auto";
export type CardMethod = "debit" | "credit";

export interface ApplePayCard {
  id: string;
  /** The card's name in Wallet ("Chase Sapphire"), as Apple sends it. */
  name: string;
  /** Unset until the person says: never guessed. */
  method: CardMethod | null;
  seenAt: number;
}

export interface ApplePaySettings {
  mode: ApplePayMode;
  cards: ApplePayCard[];
  hideAmounts: boolean;
  /** When the server last heard the shortcut's test. */
  lastTestAt: number | null;
  /** When the server last added a purchase. */
  lastImportAt: number | null;
}

export const NO_SETTINGS: ApplePaySettings = {
  mode: "off",
  cards: [],
  hideAmounts: false,
  lastTestAt: null,
  lastImportAt: null,
};

/**
 * The shared shortcut (an iCloud link made from the steps in
 * APPLE_PAY_SHORTCUT.md). Empty until it is published: the setup screen
 * then says the shortcut is not available yet instead of opening nothing.
 */
export const SHORTCUT_URL = "https://www.icloud.com/shortcuts/22d55675b196479a9e14859b4af48198";
/** Its name, as the test step runs it by name. */
export const SHORTCUT_NAME = "Budget Geek Apple Pay";

/**
 * iOS 27 and later: the shared shortcut carries its own Wallet trigger and
 * reads the purchase from it, and only iOS 27 lets a shortcut hold one.
 * Android has no Apple Pay, and nothing here is shown there.
 */
export const applePaySupported = () =>
  Platform.OS === "ios" && Number.parseInt(String(Platform.Version), 10) >= 27;

const node = (uid: string) => ref(db, `users/${uid}/applePay`);

/** The settings as they change (the server writes test and import times). */
export const watchApplePay = (
  uid: string,
  onChange: (settings: ApplePaySettings) => void
) =>
  onValue(
    node(uid),
    (snapshot) => {
      const value = snapshot.val() || {};
      const cards = Object.entries(value.cards || {})
        .map(([id, card]: [string, any]) => ({
          id,
          name: String(card?.name || ""),
          method: card?.method === "debit" || card?.method === "credit" ? card.method : null,
          seenAt: Number(card?.seenAt) || 0,
        }))
        .sort((a, b) => b.seenAt - a.seenAt);
      onChange({
        mode: value.mode === "ask" || value.mode === "auto" ? value.mode : "off",
        cards,
        hideAmounts: value.hideAmounts === true,
        lastTestAt: Number(value.lastTestAt) || null,
        lastImportAt: Number(value.lastImportAt) || null,
      });
    },
    () => onChange(NO_SETTINGS)
  );

export const setApplePayMode = (uid: string, mode: ApplePayMode) =>
  update(node(uid), { mode });

/** Keeps the server's notification text in step with Hide amounts. */
export const setApplePayHideAmounts = (uid: string, hideAmounts: boolean) =>
  update(node(uid), { hideAmounts });

export const setCardMethod = (uid: string, cardId: string, method: CardMethod) =>
  update(ref(db, `users/${uid}/applePay/cards/${cardId}`), { method });

export const removeCard = (uid: string, cardId: string) =>
  remove(ref(db, `users/${uid}/applePay/cards/${cardId}`));

/**
 * What a corrected category teaches: the next purchase at that merchant
 * gets it without asking the AI. Only a key made from the merchant's name
 * is kept with it, never the name.
 */
export const learnMerchantCategory = (uid: string, merchantKey: string, category: string) =>
  /^[0-9a-f]{16}$/.test(merchantKey) && category
    ? update(ref(db, `users/${uid}/applePay/merchants/${merchantKey}`), { category })
    : Promise.resolve();

const keyCall = () =>
  httpsCallable<{ action: "pair" | "revoke" }, { code?: string; ok?: boolean }>(
    getFunctions(app, "us-central1"),
    "applePayKey",
    { timeout: 20000 }
  );

/**
 * Connects the shortcut, with nothing to copy: the app gets a code that
 * works once, for a few minutes, and opens the shortcut with it. The
 * shortcut trades it with the server for its own key and keeps it (the app
 * never sees the key). Connecting again replaces the key: the old one stops.
 */
export const connectShortcut = async () => {
  const result = await keyCall()({ action: "pair" });
  const code = result.data?.code;
  if (!code) throw new Error("No code");
  return `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}&input=text&text=${encodeURIComponent(`pair:${code}`)}`;
};

/** Turns tracking off for good on the server: the key stops working. */
export const revokeApplePayKey = async () => {
  await keyCall()({ action: "revoke" });
};
