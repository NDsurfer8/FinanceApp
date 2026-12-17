// An outbox for entries on their way to the database.
//
// A quick add closes its sheet before the write is confirmed. So that
// nothing is lost if the app is closed or the signal drops in that moment,
// the entry is first kept on the phone. It is taken out of the outbox only
// once the database has it; until then every launch, and every return to
// the app, shows it in the list and tries to send it again.
//
// The matching and merging are plain functions, so they can be tested.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SAMPLE_BUDGET } from "../dev/sampleBudget";

import type { Pending } from "./outboxMerge";
import { stampLocalDate, withLocalDate } from "../utils/dateUtils";
import {
  isPendingId,
  mergePending,
  newEntryKey,
  outboxIdOf,
  tempIdOf,
} from "./outboxMerge";

export { isPendingId, mergePending, newEntryKey, outboxIdOf, tempIdOf };
export type { Pending };

const keyOf = (uid: string) => `outbox_${uid}`;
// The development sample budget keeps nothing on the phone under the real
// account: its outbox lives and dies in memory.
const memory = new Map<string, Pending[]>();
// One change at a time, so two quick adds in a row cannot overwrite each
// other's entry.
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const next = turn.then(work, work);
  turn = next.catch(() => {});
  return next;
};

const load = async (uid: string): Promise<Pending[]> => {
  if (SAMPLE_BUDGET) return memory.get(uid) || [];
  try {
    const stored = await AsyncStorage.getItem(keyOf(uid));
    const list = stored ? JSON.parse(stored) : [];
    return Array.isArray(list) ? list.filter((item) => item?.outboxId && item.tx) : [];
  } catch {
    return [];
  }
};
const store = async (uid: string, list: Pending[]) => {
  if (SAMPLE_BUDGET) {
    memory.set(uid, list);
    return;
  }
  if (list.length === 0) await AsyncStorage.removeItem(keyOf(uid));
  else await AsyncStorage.setItem(keyOf(uid), JSON.stringify(list));
};

export const pendingOf = (uid: string) => inTurn(() => load(uid));

let counter = 0;
/**
 * Keeps an entry on the phone. The id is known at once; `stored` is the
 * write. The entry gets its database key now (`key`, MR-49), so every send
 * of it, and of an edit made while it waits, is written to that one key.
 */
export const queuePending = (uid: string, tx: any) => {
  const outboxId = `${Date.now()}-${counter++}`;
  // A new entry, made here now: the day its moment falls on here is the
  // day it was made for, and is kept with it (MR-59), even if it is sent
  // later from another time zone.
  const dated = withLocalDate(tx);
  const keyed = dated?.key ? dated : { ...dated, key: newEntryKey() };
  const stored = inTurn(async () => {
    await store(uid, [...(await load(uid)), { outboxId, tx: keyed }]);
  });
  return { outboxId, stored, key: keyed.key as string };
};

/** Takes an entry out of the outbox. False when it was not there any more. */
const take = (uid: string, outboxId: string) =>
  inTurn(async () => {
    const list = await load(uid);
    const rest = list.filter((item) => item.outboxId !== outboxId);
    if (rest.length === list.length) return false;
    await store(uid, rest);
    return true;
  });

// Entries the person deleted (or undid) while they were waiting. Only these
// are removed again if their send lands anyway; an entry taken out of the
// outbox because the database turned out to have it already is kept.
const dropped = new Set<string>();

/** The person deleted a waiting entry. False when it was not there any more. */
export const removePending = (uid: string, outboxId: string) => {
  dropped.add(outboxId);
  return take(uid, outboxId);
};

/** The database already has this entry: it needs no sending. */
export const settleArrived = (uid: string, outboxId: string) =>
  take(uid, outboxId);

/**
 * Changes an entry that is still waiting (it was edited before it was
 * sent). False when it was not there any more (already sent).
 */
export const replacePending = (uid: string, outboxId: string, tx: any) =>
  inTurn(async () => {
    const list = await load(uid);
    if (!list.some((item) => item.outboxId === outboxId)) return false;
    // The entry keeps the key it was queued with, whatever the edit says.
    await store(
      uid,
      list.map((item) =>
        item.outboxId === outboxId
          ? { outboxId, tx: stampLocalDate(item.tx?.key ? { ...tx, key: item.tx.key } : tx) }
          : item
      )
    );
    return true;
  });

const sending = new Map<string, Promise<string | null>>();
// Where each entry sent from here was saved, by its outbox id: a screen
// opened before the send finished still holds the waiting id, and an edit
// or delete made there must reach the saved entry.
const sent = new Map<string, string>();

/** The send under way for an entry, if one is. */
export const sendingOf = (outboxId: string) => sending.get(outboxId);
/** The id an entry was saved under, once it has been sent from here. */
export const sentIdOf = (outboxId: string) => sent.get(outboxId);
/**
 * Sends one waiting entry. Gives the id it was saved under, or null when
 * it was taken out of the outbox in the meantime (deleted or undone), in
 * which case what was just saved is removed again. A failure leaves it in
 * the outbox for the next try.
 */
export const sendPending = (
  uid: string,
  item: Pending,
  io: {
    save: (tx: any) => Promise<string>;
    remove: (uid: string, id: string) => Promise<void>;
  },
  stored: Promise<unknown> = Promise.resolve()
): Promise<string | null> => {
  const running = sending.get(item.outboxId);
  if (running) return running;
  // Already saved from here: never saved a second time.
  const already = sent.get(item.outboxId);
  if (already) return Promise.resolve(already);
  const work = (async () => {
    // Kept on the phone before it is sent; if even that fails, still send.
    await stored.catch(() => {});
    // Send what is in the outbox now: it may have been edited while waiting.
    const current =
      (await pendingOf(uid)).find((entry) => entry.outboxId === item.outboxId) ||
      item;
    const id = await io.save(current.tx);
    const wasWaiting = await take(uid, item.outboxId);
    // Gone from the outbox in the meantime. Deleted by the person: the
    // copy just saved goes too. Taken out because a refresh found it in
    // the database (or the phone's copy could not be kept): it stays.
    if (!wasWaiting && dropped.has(item.outboxId)) {
      await io.remove(uid, id).catch(() => {});
      return null;
    }
    sent.set(item.outboxId, id);
    return id;
  })();
  sending.set(item.outboxId, work);
  const done = () => sending.delete(item.outboxId);
  work.then(done, done);
  return work;
};
