/**
 * Who has Premium, as the server sees it.
 *
 * The app's own idea of whether someone has Premium cannot be trusted for
 * anything that costs money: it runs on the person's phone. Before a paid
 * request, the subscription is looked up with RevenueCat (which holds the
 * purchases) using a secret key only the server has.
 *
 * A partner on a shared budget is covered by the owner's subscription. That
 * is worked out here too, from two things the partner cannot forge: the
 * owner's list of partners (only an invitation puts someone on it, and the
 * owner can take them off) and the owner's own subscription.
 *
 * Answers are remembered for a few minutes, so a subscription that ends, is
 * refunded or is revoked stops counting within that time, and a new one
 * counts within a minute.
 */
const ENTITLEMENTS = ["premium", "premium_monthly"];
const YES_FOR_MS = 5 * 60 * 1000;
const NO_FOR_MS = 60 * 1000;
// When RevenueCat cannot be reached, what was last known is used for up to
// a day, so an outage there does not lock paying people out.
const LAST_KNOWN_FOR_MS = 24 * 60 * 60 * 1000;
const LOOKUP_TIMEOUT_MS = 4000;
const MAX_REMEMBERED = 5000;

const isId = (value) =>
  typeof value === "string" && /^[A-Za-z0-9_:-]{1,128}$/.test(value);

/** Whether a RevenueCat subscriber record has Premium at `now`. */
const activeIn = (subscriber, now) =>
  ENTITLEMENTS.some((id) => {
    const entitlement = subscriber?.entitlements?.[id];
    if (!entitlement) return false;
    // No end date: bought once, for good.
    if (entitlement.expires_date == null) return true;
    const until = Date.parse(
      entitlement.grace_period_expires_date || entitlement.expires_date
    );
    return Number.isFinite(until) && until > now;
  });

const createEntitlements = ({
  secret,
  database,
  fetchImpl = (...args) => fetch(...args),
  now = () => Date.now(),
}) => {
  const remembered = new Map();

  const lookUp = async (id) => {
    const key = secret();
    if (!key) throw new Error("no key");
    const response = await fetchImpl(
      `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(id)}`,
      {
        headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
        signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
      }
    );
    if (!response.ok) throw new Error(`RevenueCat ${response.status}`);
    return activeIn((await response.json())?.subscriber, now());
  };

  /** true or false when known; null when it could not be found out. */
  const subscribed = async (id) => {
    if (!isId(id)) return false;
    const known = remembered.get(id);
    const age = known ? now() - known.at : Infinity;
    if (known && age < (known.premium ? YES_FOR_MS : NO_FOR_MS)) {
      return known.premium;
    }
    try {
      const premium = await lookUp(id);
      if (remembered.size >= MAX_REMEMBERED) remembered.clear();
      remembered.set(id, { premium, at: now() });
      return premium;
    } catch {
      return known && age < LAST_KNOWN_FOR_MS ? known.premium : null;
    }
  };

  /**
   * Whether `uid` has Premium: their own, or the owner's of the shared
   * budget they are on. `verified` is false when it could not be checked,
   * in which case they are treated as not having it.
   */
  const premiumFor = async (uid) => {
    const own = await subscribed(uid);
    if (own === true) return { premium: true, through: "own", verified: true };

    let verified = own !== null;
    try {
      // Which budget they say they are on: only a hint, checked next.
      const owner = (await database().ref(`users/${uid}/joined/owner`).get()).val();
      if (isId(owner) && owner !== uid) {
        const onIt = (
          await database().ref(`users/${owner}/sharedWith/${uid}`).get()
        ).exists();
        if (onIt) {
          const theirs = await subscribed(owner);
          if (theirs === true) {
            return { premium: true, through: "owner", verified: true };
          }
          if (theirs === null) verified = false;
        }
      }
    } catch {
      verified = false;
    }
    return { premium: false, through: null, verified };
  };

  return { premiumFor, forget: () => remembered.clear() };
};

module.exports = { createEntitlements, activeIn };
