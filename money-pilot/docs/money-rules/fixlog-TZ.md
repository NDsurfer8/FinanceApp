# Fix log: stage TZ (time zones)

Bug: MR-59. Entries moved day or month when the phone's time zone changed. README §2.2 says an entry belongs to the local calendar day it was made for. D11 says partners in other zones rely on that.

Approach: small and backward compatible. Each **new** entry stores its local calendar day as `localDate` ("YYYY-MM-DD"). The regression test expects this field name. Every reader takes the day and month from one helper. The helper prefers the stored day. An entry saved before this change has no stored day, so it is read from its moment on the phone, as before. No stored entry is rewritten and nothing is migrated. An existing user's history is unchanged in their own time zone.

| MR | Status | What changed | Proof (activated?) |
|---|---|---|---|
| MR-59 | fixed | See "Files and functions" below. | regressions7 "MR-59: an entry stays on the local day it was made for when the phone's time zone changes". Failed in strict mode before the change (December spent 0 instead of 40 in Auckland). Passes now. Todo removed. |

## Files and functions

- `src/utils/dateUtils.ts` (new exports):
  - `localDayKey(moment)`: the moment's day on this phone.
  - `dayOfEntry(tx)`: **the one reader**. Gives the stored `localDate`, or the old moment-based day when none is stored.
  - `onItsDay(tx)` / `onTheirDays(list)`: when the entry's moment falls on another local day here, `date` moves to noon of its own day. Otherwise they return the same object or array, unchanged.
  - `withLocalDate(tx)`: always reads the day from the moment.
  - `stampLocalDate(tx)`: keeps a believable stored day, otherwise stamps one.
  - A stored day is believed only if it is a real date within one day of the moment's UTC day. Every zone is within 14 hours of UTC, so a stored day further off was left behind by an edit and is not used.
- Writes (every place an entry is created goes through these):
  - `services/userData.ts`: `saveTransaction` stamps `localDate` when the entry has none. `updateTransaction` keeps the stored day; an older entry being edited gets the day it shows on this phone.
  - `services/outbox.ts`: `queuePending` stamps the day when the entry is queued. An entry queued offline in one zone and sent from another keeps its day. `replacePending` keeps the stored day.
  - Covered by the two items above: add screens, Quick add (single and batch), ticks (useBillPayment), corrections and setup ticks (useSaveBalance), card entries (CardScreen), savings moves (useSavingsJar), and undo-delete (re-saved with its own day). The sample budget is covered too.
  - Edits that move an entry to another day set the new day explicitly:
    - `AddTransactionScreen.tsx`: both edit paths that set `date: atNoon(formData.date)`.
    - `PlanScreen.tsx`: `confirmIncome`, which dates early-confirmed income today.
  - `functions/applePay.js` `addEntry`: `localDate` = the purchase's day in the phone's own offset (`when.day`, from `at`). When the shortcut sends no `at`, nothing is stored and the app reads the moment.
  - `Transaction` type: `localDate?: string`.
  - `firebase-database-rules.json`: `localDate` must match `YYYY-MM-DD`, the same rule as `occurrenceKey`. The current `$other` rule already accepts the field, so the app works before the rules are deployed.
- Reads:
  - `getUserTransactions` (this also covers reminders and notifications) and DataContext's `setTransactions` / `updateTransactionsOptimistically` put every entry on its own day. Every screen, hook and partner live merge therefore sees entries on the right day.
  - The pure entry points also do it, so the services are right on their own:
    - `monthSummary.summarizeMonth`, `monthSummary.monthFigures`
    - `savings.carryOf`, `savings.carryFromHistory`, `savings.savingsJar`
    - `exportData.entriesToExport`, `exportData.buildExport`
    - `monthDays.dayReader`
  - `recurring.slotKeyOf`, `paidMonthOf` and `entriesOfMonth` take an entry's day and month from `dayOfEntry`.

## UI changes
None. No new text, no locale changes. `scripts/verify-i18n-consistency.js` passes.

## Tests
- Activated: MR-59 (regressions7).
- New: `tests/entryDay.test.mts` (7 tests). It covers:
  - the stored day winning over the moment, with the older-entry fallback;
  - a stored day that cannot be right being ignored;
  - same-object identity when nothing moves, and no drift on repeated moves;
  - stamping;
  - slot and month keys, summarizeMonth and the calendar in Auckland;
  - export year and savings-jar line in Auckland;
  - an outbox entry queued in New York and sent from Auckland.
- Property adapter (`tests/money/toApp.ts`): entries added through `add()` are stamped as `saveTransaction` stamps them. The confirm-income edit sets the new day. Property results are identical before and after (P1 330/0, P6 329/0/1 skip; the todo properties P2–P5, P7, P8 have the same pass and fail counts).
- Runs: `npm test` passes both normally and with `TZ=Pacific/Auckland`. The property suite (300 scenarios, which includes its own Auckland shard) passes both ways. `functions` tests: 50/50.

## Existing-test changes
- `functions/test/applePay.test.js` "auto with Premium: added, …": the stored entry now also has `localDate: "2026-12-15"`. Logged in test-changes.md.

## Not covered (see NEEDS FROM OTHER TRACKS)
- Repeating items (templates) still store `startDate` as a moment. A monthly item set up at noon in New York reads one day later in Auckland, so its due day moves. This is the same class of bug for templates. It is not part of MR-59 as written, which is about entries.
- MR-52 (entries are filed under the UTC month in the database path, and the partner live sync listens to one month) is unchanged. `localDate` does not affect filing.
- README §2.2 still says "Today the code stores a moment in time instead … (MR-59)". bugs.md still lists MR-59 as open. Both are docs owned elsewhere.
