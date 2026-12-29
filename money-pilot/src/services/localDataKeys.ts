// What is kept on the phone, and what is taken off it when.
//
// Plain functions over the list of stored keys, so they can be tested. The
// rule of thumb: remove what belongs to a budget the person no longer has
// (or has erased), keep what cannot be fetched again, and never touch
// another account's data or the phone's own preferences (appearance,
// language, notification switches).

/** How far getting started has gone (see SetupChecklist). */
export const setupKeyOf = (uid: string) => `setupChecklist:${uid}`;

/** Everything stored under one person's id. */
export const keysOfPerson = (uid: string, all: readonly string[]): string[] =>
  uid
    ? all.filter(
        (key) => key.endsWith(`_${uid}`) || key.includes(`_${uid}_`) || key === setupKeyOf(uid)
      )
    : [];

/** This phone's copies of a budget shared by someone else. */
export const keysOfSharedBudget = (owner: string): string[] => [
  `finance_app_keyring_${owner}`,
  `budget_plan_${owner}`,
  `savings_plan_${owner}`,
  // The shared budget's categories (see userData).
  `budgetCategories_${owner}`,
];

/**
 * Erasing one's own budget ("Reset all data"). Entries still waiting to be
 * sent belong to the erased budget; left behind, they would be sent
 * afterwards and reappear.
 */
export const keysForReset = (uid: string): string[] => [
  `outbox_${uid}`,
  // An empty budget starts again from the setup slides.
  setupKeyOf(uid),
  `budget_plan_${uid}`,
  `savings_plan_${uid}`,
  `savings_goal_${uid}`,
  `carry_over_from_${uid}`,
];

/**
 * Leaving someone's shared budget, or being removed from it: the owner's
 * keys and plan go, and so does anything still waiting to be sent, which
 * was meant for their budget and must not land in this person's own.
 */
export const keysForLeaving = (uid: string, owner: string): string[] =>
  owner && owner !== uid
    ? [...keysOfSharedBudget(owner), `outbox_${uid}`, `shared_budget_${uid}`]
    : [];

/**
 * Signing out. A partner's budget is fetched again at the next sign-in, so
 * its keys and plan do not stay on a signed-out phone. The person's own
 * keys and entries not yet sent are kept: without them, data written
 * offline could not be read or would be lost.
 */
export const keysForSignOut = (uid: string, owner: string | null): string[] =>
  owner && owner !== uid ? keysOfSharedBudget(owner) : [];

/**
 * Deleting the account: everything of this person's, and of the shared
 * budget they were on. Other accounts used on this phone are left alone.
 */
export const keysForDeletion = (
  uid: string,
  owner: string | null,
  all: readonly string[]
): string[] => [
  ...new Set([
    ...keysOfPerson(uid, all),
    ...(owner && owner !== uid ? keysOfSharedBudget(owner) : []),
  ]),
];
