// The native side of services/applePayInbox: the app group storage the
// "Add Apple Pay purchase" action shares with the app
// (modules/apple-pay-inbox). Only in iOS builds made with the action.
import { requireOptionalNativeModule } from "expo";
import { PHONE_OFF, parseInboxItem } from "./applePayInbox";
import type { InboxItem, PhoneSettings } from "./applePayInbox";

interface InboxModule {
  writeSettings(json: string): void;
  readInbox(): string[];
  removeFromInbox(ids: string[]): void;
}

const native = (): InboxModule | null => requireOptionalNativeModule<InboxModule>("ApplePayInbox");

/** False on Android and in builds from before the action. */
export const inboxAvailable = () => native() !== null;

export const writePhoneSettings = (settings: PhoneSettings) => {
  try {
    native()?.writeSettings(JSON.stringify(settings));
  } catch {
    // Nothing to do: the action keeps its last settings.
  }
};

/** Signed out: the action does nothing until someone signs in again. */
export const clearPhoneSettings = () => writePhoneSettings(PHONE_OFF);

export const readInbox = (): InboxItem[] => {
  try {
    return (native()?.readInbox() ?? []).map(parseInboxItem).filter((item): item is InboxItem => item !== null);
  } catch {
    return [];
  }
};

export const removeFromInbox = (ids: string[]) => {
  if (ids.length === 0) return;
  try {
    native()?.removeFromInbox(ids);
  } catch {
    // Tried again next time: adding is idempotent (inboxEntryKey).
  }
};
