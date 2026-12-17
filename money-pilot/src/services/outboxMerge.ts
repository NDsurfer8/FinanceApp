// The plain parts of the outbox (see ./outbox): no device APIs here, so
// they can be tested.

import { roundMoney } from "../utils/money";

export type Pending = { outboxId: string; tx: any };

// Firebase's push-key alphabet, in sort order.
const KEY_CHARS = "-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz";
/**
 * A database key for an entry, made when it is queued (MR-49): 8 characters
 * of time, so keys sort as push() keys do, and 12 random ones. The entry is
 * written at this key with set(), so a send that landed before the app
 * closed is overwritten by the next send, never saved a second time.
 */
export const newEntryKey = (now: number = Date.now()) => {
  let time = "";
  for (let i = 0, rest = now; i < 8; i++, rest = Math.floor(rest / 64)) {
    time = KEY_CHARS.charAt(rest % 64) + time;
  }
  let random = "";
  for (let i = 0; i < 12; i++) random += KEY_CHARS.charAt(Math.floor(Math.random() * 64));
  return time + random;
};

const TEMP = "temp-outbox-";
export const tempIdOf = (outboxId: string) => `${TEMP}${outboxId}`;
export const isPendingId = (id: unknown) => String(id || "").startsWith(TEMP);
export const outboxIdOf = (tempId: string) => String(tempId).slice(TEMP.length);

/** The same entry: made at the same instant, with the same content (to the minor unit). */
const sameEntry = (a: any, b: any) =>
  Number(a.createdAt) > 0 &&
  Number(a.createdAt) === Number(b.createdAt) &&
  a.type === b.type &&
  roundMoney(Number(a.amount) || 0) === roundMoney(Number(b.amount) || 0) &&
  String(a.description || "") === String(b.description || "");

/**
 * The list to show: what the database returned, plus what is still
 * waiting. `arrived` are outbox entries the database already has (a write
 * that got through just before the app was closed): they are not sent a
 * second time.
 *
 * An entry queued with its key (`key`, MR-49) is known by it: when the
 * database holds that key with the same content, it arrived; with other
 * content (edited while its first send was landing), the edit is still
 * waiting, and its send overwrites the copy at that key. Either way it is
 * listed once. Entries queued without a key are matched by content.
 */
export const mergePending = (pending: Pending[], fromServer: any[]) => {
  const atKey = (item: Pending) =>
    item.tx?.key ? fromServer.find((tx) => !isPendingId(tx.id) && String(tx.id) === String(item.tx.key)) : undefined;
  const arrived = pending.filter((item) => {
    const saved = atKey(item);
    if (saved) return sameEntry(saved, item.tx);
    return fromServer.some((tx) => !isPendingId(tx.id) && sameEntry(tx, item.tx));
  });
  const waiting = pending.filter((item) => !arrived.includes(item));
  // A copy saved at the key of an entry still waiting (its edit) is the
  // same entry: shown as the waiting one.
  const replaced = new Set(waiting.map((item) => String(item.tx?.key || "")).filter(Boolean));
  return {
    arrived,
    waiting,
    list: [
      ...fromServer.filter((tx) => !isPendingId(tx.id) && !replaced.has(String(tx.id))),
      ...waiting.map((item) => ({ ...item.tx, id: tempIdOf(item.outboxId) })),
    ],
  };
};
