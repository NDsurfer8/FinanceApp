// Running the migration steps (services/migrations, README D20, §10) on
// the budget in the database. Each write adds only what is still absent,
// checked by the database transaction itself, so two phones running at once
// (the owner and a partner) write each field once (§10.6), and a run cut
// off (offline, the app closed) is finished by the next one.
import { get, ref, runTransaction } from "firebase/database";
import { db } from "./firebase";
import { budgetUid } from "./sharedBudget";
import { filedMonthOf } from "./liveMerge";
import { isPendingId } from "./outboxMerge";
import { commitBudgetPlanChange } from "./savingsPlanSync";
import { SAMPLE_BUDGET } from "../dev/sampleBudget";
import type { BudgetData, EntryWrite } from "./migrations";
import { RULES_VERSION, appContext, rulesVersionOf, runMigrations, withEntryFields, withPlanFields } from "./migrations";
import { isCorrection } from "./monthSummary";
import type { BudgetPlan } from "./savingsPlan";

/** Whether the steps may have something to add: the budget is below RULES_VERSION, or a balance has no anchor (M3). */
export const migrationDue = (data: BudgetData) =>
  rulesVersionOf(data.plan) < RULES_VERSION ||
  data.transactions.some(
    (tx) =>
      isCorrection(tx) &&
      !isPendingId(tx?.id) &&
      (!Number.isFinite(tx?.balanceAnchor) ||
        // M3i: what was inside it (README D22, §11)
        !Number.isFinite(tx?.balanceInside) ||
        String(tx?.balanceSteps || "")
          .split(";")
          .some((part) => part.length > 0 && part.split(":").length < 3))
  );

/** Where each entry of the budget is stored (its month), read once per run when an entry is not where its date files it. */
const monthsOf = async (owner: string) => {
  const found = new Map<string, string>();
  const snapshot = await get(ref(db, `users/${owner}/transactions`));
  snapshot.forEach((month) => {
    month.forEach((entry) => {
      if (month.key && entry.key) found.set(entry.key, month.key);
    });
  });
  return found;
};

/** Adds an entry's fields where still absent, in one database transaction. True when the entry now has them. */
const writeEntry = async (owner: string, month: string, write: EntryWrite) => {
  let missing = false;
  const result = await runTransaction(ref(db, `users/${owner}/transactions/${month}/${write.id}`), (current) => {
    // Not read yet: given back as it is, so the database retries with the stored entry.
    if (current === null) {
      missing = true;
      return current;
    }
    missing = false;
    const next = withEntryFields(current, write);
    return next === current ? undefined : next;
  });
  return !missing && result.snapshot.exists();
};

let running: Promise<BudgetPlan | null> | null = null;
/** After a run that could not finish (offline, or refused), the next try waits this long. */
const RETRY_MS = 10 * 60 * 1000;
let retryAfter = 0;

/**
 * Runs the steps on the budget of `uid` (their own, or the one they share)
 * until nothing is left to add. Returns the plan afterwards when it changed,
 * else null. Only one run at a time on a phone; a run that cannot reach the
 * database stops and is tried again next time.
 */
export const runBudgetMigrations = (uid: string, data: BudgetData): Promise<BudgetPlan | null> => {
  if (SAMPLE_BUDGET || !uid || !migrationDue(data) || Date.now() < retryAfter) return Promise.resolve(null);
  if (running) return running;
  running = (async () => {
    const owner = budgetUid(uid);
    let current = data;
    let planChanged: BudgetPlan | null = null;
    let where: Map<string, string> | null = null;
    // Each round runs the steps on what is stored now; a step waiting for
    // the server's time (M1's rolloverFrom) goes on in the next round.
    for (let round = 0; round < 4; round++) {
      const { writes } = runMigrations(current, appContext());
      if (!writes.length) break;
      for (const { write } of writes) {
        if (write.plan) {
          const fields = write.plan;
          const plan = await commitBudgetPlanChange(uid, (stored) => withPlanFields(stored, fields));
          if (!plan) {
            retryAfter = Date.now() + RETRY_MS;
            return planChanged;
          }
          current = { ...current, plan };
          planChanged = plan;
        }
        for (const entry of write.entries ?? []) {
          if (isPendingId(entry.id)) continue;
          const tx = current.transactions.find((t) => String(t?.id) === entry.id);
          if (!tx) continue;
          let ok = await writeEntry(owner, filedMonthOf(Number(tx.date)), entry).catch(() => null);
          if (ok === false) {
            // Filed under another month (an older edit moved its date).
            where ??= await monthsOf(owner).catch(() => new Map());
            const month = where.get(entry.id);
            // Not in the budget any more (deleted meanwhile): nothing to add to.
            if (!month) continue;
            ok = await writeEntry(owner, month, entry).catch(() => null);
          }
          // Not reachable or refused: tried again next time.
          if (ok === null) {
            retryAfter = Date.now() + RETRY_MS;
            return planChanged;
          }
          if (ok) {
            current = {
              ...current,
              transactions: current.transactions.map((t) => (String(t?.id) === entry.id ? withEntryFields(t, entry) : t)),
            };
          }
        }
      }
    }
    return planChanged;
  })().finally(() => {
    running = null;
  });
  return running;
};
