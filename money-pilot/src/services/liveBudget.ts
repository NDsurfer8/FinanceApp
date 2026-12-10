// Live updates for a budget two people share.
//
// While the app is open on a shared budget, three small parts of it are
// listened to: the plan (saving and leftover settings), this month's
// entries, and the repeating items. A change made on the other phone then
// shows within a moment, and both work from the same figures. After the
// first read, the database sends only what changed.
//
// Kept deliberately narrow, to keep what is downloaded (and paid for)
// small: nothing is listened to for a budget that is not shared, nothing
// while the app is in the background, and earlier months are fetched the
// ordinary way when the app is opened.
import { onValue, ref } from "firebase/database";
import { db } from "./firebase";
import { budgetUid } from "./sharedBudget";
import { SAMPLE_BUDGET } from "../dev/sampleBudget";
import { watchBudgetPlan } from "./savingsPlanSync";
import type { BudgetPlan } from "./savingsPlan";
import { monthPathOf } from "./liveMerge";

export interface LiveHandlers {
  onPlan: (plan: BudgetPlan) => void;
  /** This month's entries, decrypted, with the ids it held last time. */
  onMonth: (entries: any[], seenBefore: ReadonlySet<string>) => void;
  onRecurring: (items: any[]) => void;
}

/** Starts listening; returns the function that stops it. */
export const watchSharedBudget = (
  uid: string,
  handlers: LiveHandlers
): (() => void) => {
  if (SAMPLE_BUDGET) return () => {};
  const owner = budgetUid(uid);
  if (!owner) return () => {};
  let stopped = false;
  // Not allowed any more (sharing ended) or cut off: opening the app again
  // sorts out which.
  const ignore = () => {};

  // Snapshots are decrypted one after another, so an older one can never
  // land on top of a newer one.
  let turn: Promise<void> = Promise.resolve();
  const inTurn = (work: () => Promise<void>) => {
    turn = turn.then(work).catch(() => {});
  };

  let seen: ReadonlySet<string> = new Set();
  const stopMonth = onValue(
    ref(db, `users/${owner}/transactions/${monthPathOf(Date.now())}`),
    (snapshot) => {
      const raw: any[] = [];
      snapshot.forEach((child) => {
        raw.push(child.val());
      });
      inTurn(async () => {
        const { decryptTransactions } = await import("./encryption");
        const entries = await decryptTransactions(raw);
        if (stopped) return;
        const before = seen;
        seen = new Set(entries.map((tx: any) => String(tx.id)));
        handlers.onMonth(entries, before);
      });
    },
    ignore
  );

  const stopRecurring = onValue(
    ref(db, `users/${owner}/recurringTransactions`),
    (snapshot) => {
      const raw = Object.values(snapshot.val() || {});
      inTurn(async () => {
        const { decryptRecurringTransactions } = await import("./encryption");
        const items = await decryptRecurringTransactions(raw as any[]);
        if (!stopped) handlers.onRecurring(items);
      });
    },
    ignore
  );

  const stopPlan = watchBudgetPlan(uid, (plan) => {
    if (!stopped) handlers.onPlan(plan);
  });

  return () => {
    stopped = true;
    stopMonth();
    stopRecurring();
    stopPlan();
  };
};
