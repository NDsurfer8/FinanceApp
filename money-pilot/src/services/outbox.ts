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

export type Pending = { outboxId: string; tx: any };

const TEMP = "temp-outbox-";
export const tempIdOf = (outboxId: string) => `${TEMP}${outboxId}`;
export const isPendingId = (id: unknown) => String(id || "").startsWith(TEMP);
export const outboxIdOf = (tempId: string) => String(tempId).slice(TEMP.length);

/** The same entry: made at the same instant, with the same content. */
const sameEntry = (a: any, b: any) =>
  Number(a.createdAt) > 0 &&
  Number(a.createdAt) === Number(b.createdAt) &&
  a.type === b.type &&
  Math.abs((Number(a.amount) || 0) - (Number(b.amount) || 0)) < 0.005 &&
  String(a.description || "") === String(b.description || "");

/**
 * The list to show: what the database returned, plus what is still
 * waiting. `arrived` are outbox entries the database already has (a write
 * that got through just before the app was closed): they are not sent a
 * second time.
 */
export const mergePending = (pending: Pending[], fromServer: any[]) => {
  const arrived = pending.filter((item) =>
    fromServer.some((tx) => sameEntry(tx, item.tx))
  );
  const waiting = pending.filter((item) => !arrived.includes(item));
  return {
    arrived,
    waiting,
    list: [
      ...fromServer.filter((tx) => !isPendingId(tx.id)),
      ...waiting.map((item) => ({ ...item.tx, id: tempIdOf(item.outboxId) })),
    ],
  };
};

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
/** Keeps an entry on the phone. The id is known at once; `stored` is the write. */
export const queuePending = (uid: string, tx: any) => {
  const outboxId = `${Date.now()}-${counter++}`;
  const stored = inTurn(async () => {
    await store(uid, [...(await load(uid)), { outboxId, tx }]);
  });
  return { outboxId, stored };
};

/** Takes an entry out. False when it was not there any more. */
export const removePending = (uid: string, outboxId: string) =>
  inTurn(async () => {
    const list = await load(uid);
    const rest = list.filter((item) => item.outboxId !== outboxId);
    if (rest.length === list.length) return false;
    await store(uid, rest);
    return true;
  });

/** Changes an entry that is still waiting (it was edited before it was sent). */
export const replacePending = (uid: string, outboxId: string, tx: any) =>
  inTurn(async () => {
    const list = await load(uid);
    await store(
      uid,
      list.map((item) => (item.outboxId === outboxId ? { outboxId, tx } : item))
    );
  });

const sending = new Map<string, Promise<string | null>>();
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
  const work = (async () => {
    // Kept on the phone before it is sent; if even that fails, still send.
    await stored.catch(() => {});
    // Send what is in the outbox now: it may have been edited while waiting.
    const current =
      (await pendingOf(uid)).find((entry) => entry.outboxId === item.outboxId) ||
      item;
    const id = await io.save(current.tx);
    const wasWaiting = await removePending(uid, item.outboxId);
    if (!wasWaiting) {
      await io.remove(uid, id).catch(() => {});
      return null;
    }
    return id;
  })();
  sending.set(item.outboxId, work);
  const done = () => sending.delete(item.outboxId);
  work.then(done, done);
  return work;
};
