// Apple Pay tracking: an Apple Shortcuts "When I tap Apple Pay" automation
// on the person's iPhone runs Budget Geek's own "Add Apple Pay purchase"
// action (native/ios/apple-pay). It needs no internet: Ask before adding
// shows a notification that opens Quick add filled in; Automatically add
// (Premium) keeps the purchase on the phone and the app adds it when it
// next opens (services/applePayInbox, hooks/useApplePayInbox). Nothing here
// reads Wallet: Apple gives the shortcut the amount, the merchant and the
// card's Wallet name, nothing more.
//
// The first version's shortcut sent each tap to our server
// (functions/applePay.js) with a key it fetched when connected. The server
// still takes those, so a shortcut set up before keeps working until its
// key is stopped (getting the new shortcut, Off, or deleting the account).
//
// The settings live in the person's own part of the database,
// users/{uid}/applePay. On a shared budget each person has their own:
// their own cards, their own shortcut.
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
  /**
   * When the server last heard the first version's shortcut: set while
   * that shortcut is still connected (its key works), cleared when it is
   * stopped.
   */
  lastTestAt: number | null;
  /** When a purchase was last added automatically. */
  lastImportAt: number | null;
  /** Merchant key → the category the person chose for that merchant. */
  merchants: Record<string, string>;
}

export const NO_SETTINGS: ApplePaySettings = {
  mode: "off",
  cards: [],
  hideAmounts: false,
  lastTestAt: null,
  lastImportAt: null,
  merchants: {},
};

/**
 * The shared shortcut for the "Add Apple Pay purchase" action (an iCloud
 * link made from the steps in APPLE_PAY_SHORTCUT.md). Empty until it is
 * published: the setup screen then says the shortcut is not available yet
 * instead of opening nothing. (The first version's link, which needs
 * internet and a key, is not offered any more.)
 */
export const SHORTCUT_URL = "";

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
      const merchants: Record<string, string> = {};
      for (const [key, learned] of Object.entries(value.merchants || {}) as [string, any][]) {
        if (/^[0-9a-f]{16}$/.test(key) && typeof learned?.category === "string" && learned.category) {
          merchants[key] = learned.category;
        }
      }
      onChange({
        mode: value.mode === "ask" || value.mode === "auto" ? value.mode : "off",
        cards,
        hideAmounts: value.hideAmounts === true,
        lastTestAt: Number(value.lastTestAt) || null,
        lastImportAt: Number(value.lastImportAt) || null,
        merchants,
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
 * A card the phone saw for the first time: listed, so the person can say
 * whether it is debit or credit (never guessed). Only Wallet's name for it
 * is kept, as the server keeps it.
 */
export const noteCardSeen = (uid: string, cardId: string, name: string, seenAt: number) =>
  /^[0-9a-f]{16}$/.test(cardId) && name.trim()
    ? update(ref(db, `users/${uid}/applePay/cards/${cardId}`), { name: name.slice(0, 60), seenAt })
    : Promise.resolve();

/** When purchases were last added automatically, shown in Apple Pay. */
export const noteImported = (uid: string, at: number) =>
  update(node(uid), { lastImportAt: at });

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
  httpsCallable<{ action: "revoke" }, { ok?: boolean }>(
    getFunctions(app, "us-central1"),
    "applePayKey",
    { timeout: 20000 }
  );

/**
 * Stops the first version's shortcut for good on the server: its key stops
 * working and it says tracking is off. Harmless when there is none.
 */
export const revokeApplePayKey = async () => {
  await keyCall()({ action: "revoke" });
};
