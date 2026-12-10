// The plain parts of the outbox (see ./outbox): no device APIs here, so
// they can be tested.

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
    fromServer.some((tx) => !isPendingId(tx.id) && sameEntry(tx, item.tx))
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
