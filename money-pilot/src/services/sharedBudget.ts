// Sharing one budget between two people.
//
// The budget stays where it is, under the account of the person who
// invited (the owner). A partner who joins reads and writes that same
// budget instead of their own; their own is left untouched and comes back
// when they leave. Everything that touches income, expenses and repeating
// items asks `budgetUid()` whose budget to use.
//
//   invites/{code}                    made by the owner, good for a day
//   users/{owner}/sharedWith/{partner}  who may use the owner's budget
//   users/{partner}/joined              which budget the partner is on
//
// One subscription covers the budget: a partner on a shared budget has
// Premium while the owner does. The owner's app notes it on the partner's
// entry (`ownerPremium`), which the partner already reads.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import { get, onValue, ref, remove, serverTimestamp, set, update } from "firebase/database";
import { auth, db } from "./firebase";

export interface JoinedBudget {
  /** The partner (this person). */
  me: string;
  /** Whose budget it is. */
  owner: string;
  ownerName: string;
  /** Whether the owner's Premium covers this partner. Taken as yes until
   * the owner's app says otherwise: inviting is itself part of Premium. */
  ownerPremium: boolean;
  /** When the owner's Premium runs out (ms), when known: past it (and a
   * week's grace for a renewal not yet reported), it no longer covers. */
  ownerPremiumUntil?: number;
}

export interface Partner {
  uid: string;
  name: string;
}

const INVITE_LIFETIME_MS = 24 * 60 * 60 * 1000;
const REMOTE_TIMEOUT_MS = 6000;
// No 0/O or 1/I, so a code read aloud or typed by hand can't be mistaken.
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

const localKey = (uid: string) => `shared_budget_${uid}`;

let joined: JoinedBudget | null = null;
let loading: { uid: string; promise: Promise<void> } | null = null;
let loadedFor: string | null = null;
/** Set when the owner has ended the sharing since the last look. */
let endedByOwner = false;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

/** Called whenever this person joins or leaves a shared budget. */
export const onSharedBudgetChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The shared budget this person is on, if any. */
export const joinedBudget = (): JoinedBudget | null =>
  joined && joined.me === auth.currentUser?.uid ? joined : null;

/**
 * Whose budget to read and write: the owner's while on a shared budget,
 * otherwise this person's own. `fallback` is used only when nobody is
 * signed in.
 */
export const budgetUid = (fallback?: string | null): string => {
  const me = auth.currentUser?.uid;
  if (!me) return fallback || "";
  return joined && joined.me === me ? joined.owner : me;
};

/** True once, after the owner has stopped sharing with this person. */
export const takeEndedByOwner = (): boolean => {
  const ended = endedByOwner;
  endedByOwner = false;
  return ended;
};

const withTimeout = <T,>(promise: Promise<T>): Promise<T> =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), REMOTE_TIMEOUT_MS)
    ),
  ]);

const isDenied = (error: any) =>
  /permission[_ ]denied/i.test(String(error?.code || error?.message || ""));

const readLocal = async (uid: string): Promise<JoinedBudget | null> => {
  try {
    const stored = await AsyncStorage.getItem(localKey(uid));
    const value = stored ? JSON.parse(stored) : null;
    return value?.owner
      ? {
          me: uid,
          owner: value.owner,
          ownerName: value.ownerName || "",
          ownerPremium: value.ownerPremium === true,
          ...(Number.isFinite(value.ownerPremiumUntil) ? { ownerPremiumUntil: value.ownerPremiumUntil } : {}),
        }
      : null;
  } catch {
    return null;
  }
};

const forget = async (uid: string, owner?: string) => {
  await AsyncStorage.removeItem(localKey(uid)).catch(() => {});
  // No longer on that budget: its keys, its plan, entries still waiting to
  // be sent to it and reminders written from it do not stay on this phone.
  if (owner && owner !== uid) {
    const { clearAfterLeaving } = await import("./localData");
    await clearAfterLeaving(uid, owner).catch(() => {});
  }
  await remove(ref(db, `users/${uid}/joined`)).catch(() => {});
};

const load = async (uid: string): Promise<void> => {
  let candidate = await readLocal(uid);
  try {
    const snapshot = await withTimeout(get(ref(db, `users/${uid}/joined`)));
    const value = snapshot.val();
    // The account's record wins: joining on one phone applies on all.
    candidate = value?.owner
      ? {
          me: uid,
          owner: value.owner,
          ownerName: value.ownerName || "",
          // What this phone last knew, until the owner's entry is read.
          ownerPremium:
            candidate?.owner === value.owner ? candidate!.ownerPremium : false,
        }
      : null;
  } catch {
    // Offline or slow: go by what this phone remembers.
  }

  if (candidate) {
    const sharedOwner = candidate.owner;
    // Still welcome? The owner can stop sharing at any time.
    try {
      const access = await withTimeout(
        get(ref(db, `users/${candidate.owner}/sharedWith/${uid}`))
      );
      if (!access.exists()) {
        await forget(uid, sharedOwner);
        candidate = null;
        endedByOwner = true;
      } else {
        // Premium through the owner only when the owner's entry says so.
        candidate.ownerPremium = access.val()?.ownerPremium === true;
        const until = Number(access.val()?.ownerPremiumUntil);
        if (Number.isFinite(until) && until > 0) candidate.ownerPremiumUntil = until;
      }
    } catch (error) {
      if (isDenied(error)) {
        await forget(uid, sharedOwner);
        candidate = null;
        endedByOwner = true;
      }
      // Otherwise offline: keep going with what is remembered.
    }
  }

  if (candidate) {
    await AsyncStorage.setItem(
      localKey(uid),
      JSON.stringify({
        owner: candidate.owner,
        ownerName: candidate.ownerName,
        ownerPremium: candidate.ownerPremium,
      })
    ).catch(() => {});
  } else {
    await AsyncStorage.removeItem(localKey(uid)).catch(() => {});
  }
  if (auth.currentUser?.uid === uid) joined = candidate;
  loadedFor = uid;
};

/**
 * Finds out whether this person is on a shared budget. Must have finished
 * before any budget data is read. `force` looks again (on returning to the
 * app, say) instead of trusting the last answer.
 */
export const loadSharedBudget = (uid: string, force = false): Promise<void> => {
  if (!force && loadedFor === uid) return Promise.resolve();
  if (loading?.uid === uid) return loading.promise;
  const stateOf = () =>
    joined ? `${joined.owner}:${joined.ownerPremium}` : null;
  const before = stateOf();
  const promise = load(uid)
    .catch(() => {})
    .finally(() => {
      if (loading?.promise === promise) loading = null;
      if (stateOf() !== before) notify();
    });
  loading = { uid, promise };
  return promise;
};

const makeCode = (): string =>
  Array.from(Crypto.getRandomBytes(CODE_LENGTH))
    .map((byte: number) => CODE_LETTERS[byte % CODE_LETTERS.length])
    .join("");

/** What a person may have typed or pasted, as a code. */
export const cleanCode = (text: string): string =>
  text.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);

/** "ABCD-EFGH", easier to read out than eight letters in a row. */
export const prettyCode = (code: string): string =>
  code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;

/** Makes an invitation to this person's budget. Returns its code. */
export const createInvite = async (name: string): Promise<string> => {
  const me = auth.currentUser?.uid;
  if (!me) throw new Error("Not signed in");
  const code = makeCode();
  await set(ref(db, `invites/${code}`), {
    owner: me,
    name: name.slice(0, 60),
    createdAt: serverTimestamp(),
  });
  return code;
};

export type JoinProblem = "not-found" | "own" | "expired" | "used";

/**
 * Joins the budget an invitation code belongs to. Throws an Error whose
 * `code` is a JoinProblem when the invitation cannot be used.
 */
export const joinBudget = async (
  typedCode: string,
  myName: string
): Promise<JoinedBudget> => {
  const me = auth.currentUser?.uid;
  if (!me) throw new Error("Not signed in");
  const fail = (problem: JoinProblem) =>
    Object.assign(new Error(`invite/${problem}`), { code: problem });

  const code = cleanCode(typedCode);
  if (code.length !== CODE_LENGTH) throw fail("not-found");
  const invite = (await get(ref(db, `invites/${code}`))).val();
  if (!invite?.owner) throw fail("not-found");
  if (invite.owner === me) throw fail("own");
  if (invite.usedBy) throw fail("used");
  if (Date.now() - (Number(invite.createdAt) || 0) > INVITE_LIFETIME_MS) {
    throw fail("expired");
  }

  const next: JoinedBudget = {
    me,
    owner: invite.owner,
    ownerName: String(invite.name || ""),
    ownerPremium: true,
  };
  await update(ref(db), {
    [`users/${invite.owner}/sharedWith/${me}`]: {
      code,
      name: myName.slice(0, 60),
      joinedAt: serverTimestamp(),
    },
    [`invites/${code}/usedBy`]: me,
    [`users/${me}/joined`]: { owner: next.owner, ownerName: next.ownerName },
  });
  await AsyncStorage.setItem(
    localKey(me),
    JSON.stringify({ owner: next.owner, ownerName: next.ownerName })
  ).catch(() => {});
  joined = next;
  loadedFor = me;
  notify();
  return next;
};

/** Goes back to this person's own budget. The shared one is not changed. */
export const leaveBudget = async (): Promise<void> => {
  const current = joinedBudget();
  if (!current) return;
  await remove(ref(db, `users/${current.owner}/sharedWith/${current.me}`)).catch(
    () => {}
  );
  await forget(current.me, current.owner);
  joined = null;
  notify();
};

/**
 * Whether this person shares their own budget with anyone at the moment.
 * One small read; false when it cannot be found out.
 */
/**
 * Whether anyone is on this person's own budget, as it changes: called at
 * once, and again when a partner joins or leaves. A tiny part of the
 * database, so the owner's phone knows straight away to start listening
 * for the partner's changes. Returns the function that stops it.
 */
export const watchOwnSharing = (
  uid: string,
  onChange: (shared: boolean) => void
): (() => void) => {
  if (!uid || auth.currentUser?.uid !== uid || auth.currentUser?.isAnonymous) {
    return () => {};
  }
  return onValue(
    ref(db, `users/${uid}/sharedWith`),
    (snapshot) => onChange(snapshot.exists()),
    // Not allowed or cut off: opening the app again tries once more.
    () => {}
  );
};

/** What the store last confirmed about this person's Premium, if anything. */
let lastPublished: boolean | null = null;
let lastUntil: number | undefined;

/** The people this person shares their own budget with. */
export const listPartners = async (): Promise<Partner[]> => {
  const me = auth.currentUser?.uid;
  if (!me) return [];
  const value = (await get(ref(db, `users/${me}/sharedWith`))).val() || {};
  const partners = Object.keys(value).map((uid) => ({
    uid,
    name: String(value[uid]?.name || ""),
  }));
  // A used invitation has done its job.
  Object.values(value).forEach((entry: any) => {
    if (entry?.code) remove(ref(db, `invites/${entry.code}`)).catch(() => {});
  });
  // Someone who has just joined has not been told yet whether this
  // person's Premium covers them.
  if (
    lastPublished !== null &&
    Object.values(value).some((entry: any) => entry?.ownerPremium !== lastPublished)
  ) {
    publishPremium(lastPublished).catch(() => {});
  }
  return partners;
};

/** Stops sharing this person's budget with a partner. */
export const removePartner = async (partnerUid: string): Promise<void> => {
  const me = auth.currentUser?.uid;
  if (!me) return;
  await remove(ref(db, `users/${me}/sharedWith/${partnerUid}`));
};

/**
 * For the owner: notes on each partner's entry whether this person's
 * Premium is active, so the partner's app knows it is covered (or no longer
 * is). Quietly does nothing when there are no partners or it cannot be
 * written; the partner then keeps what they last knew.
 */
export const publishPremium = async (isPremium: boolean, until?: number): Promise<void> => {
  const me = auth.currentUser?.uid;
  if (!me || auth.currentUser?.isAnonymous) return;
  lastPublished = isPremium;
  if (until !== undefined) lastUntil = until;
  try {
    const value =
      (await withTimeout(get(ref(db, `users/${me}/sharedWith`)))).val() || {};
    const changes: Record<string, boolean> = {};
    Object.keys(value).forEach((partner) => {
      if (value[partner]?.ownerPremium !== isPremium) {
        changes[`users/${me}/sharedWith/${partner}/ownerPremium`] = isPremium;
      }
    });
    if (Object.keys(changes).length > 0) await update(ref(db), changes);
    // When it runs out, written on its own: a database whose rules do not
    // know this field yet refuses only this, never the Premium flag above.
    if (isPremium && lastUntil) {
      const untilChanges: Record<string, number> = {};
      Object.keys(value).forEach((partner) => {
        if (value[partner]?.ownerPremiumUntil !== lastUntil) {
          untilChanges[`users/${me}/sharedWith/${partner}/ownerPremiumUntil`] = lastUntil!;
        }
      });
      if (Object.keys(untilChanges).length > 0) await update(ref(db), untilChanges).catch(() => {});
    }
  } catch {
    // Offline or slow: said again next time.
  }
};

/**
 * Whether the owner's Premium still covers a partner: as the owner's app
 * last said, and not long past the date it was to run out (a week's grace,
 * for a renewal the owner's app has not reported yet).
 */
export const ownerPremiumNow = (joined: JoinedBudget | null, now: number = Date.now()) =>
  !!joined?.ownerPremium &&
  !(joined.ownerPremiumUntil && now > joined.ownerPremiumUntil + 7 * 86400000);
