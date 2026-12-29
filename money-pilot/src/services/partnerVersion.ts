// README §8.5 round 3 (P-8; round3-design §5): a partner's phone still on
// the released app (version 1). From this version on every entry the app
// saves carries `rv`, the rules version of the app that wrote it. A partner
// whose entry, created or changed after the budget moved to version 2
// (`rolloverFrom`), has no `rv` is on an older app: the updated phone shows
// one line, at most once a week, asking them to update. It goes once their
// newest entry carries `rv`. A partner who never writes cannot be seen; the
// App Store release notes carry the advice for them. No database rule is
// needed: entries already accept extra plain fields.

/** The rules version stamped on every entry this app writes. */
export const ENTRY_RULES_VERSION = 3;

/** How often the notice may show: once a week. */
export const OLD_APP_NOTICE_EVERY_MS = 7 * 24 * 60 * 60 * 1000;

const changedAt = (tx: any) => Number(tx?.updatedAt) || Number(tx?.createdAt) || 0;

/**
 * The partners (user ids other than `me`) whose newest entry written after
 * `since` (the budget's rolloverFrom) has no `rv`. Empty when `since` is not
 * a real moment yet.
 */
export const partnersOnOldApp = (transactions: any[], me: string | undefined, since: number | null | undefined): string[] => {
  if (!me || !(typeof since === "number" && since > 0)) return [];
  const newest = new Map<string, any>();
  for (const tx of transactions) {
    const who = tx?.userId;
    if (!who || who === me) continue;
    if (changedAt(tx) <= since) continue;
    const kept = newest.get(who);
    if (!kept || changedAt(tx) > changedAt(kept)) newest.set(who, tx);
  }
  return [...newest.entries()].filter(([, tx]) => tx?.rv === undefined || tx?.rv === null).map(([who]) => who);
};

/** Whether the weekly notice may show now, given when it was last dismissed. */
export const oldAppNoticeDue = (lastShownAt: number | null | undefined, now: number) =>
  !(Number(lastShownAt) > 0) || now - Number(lastShownAt) >= OLD_APP_NOTICE_EVERY_MS;
