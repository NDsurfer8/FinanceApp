# Fix log R2: independent rules review (2026-12-17)

Scope: every new or changed rule in README.md and examples.md against the user's verbatim decisions 1–5 and D24. Only README.md and examples.md were edited (plus this log). No code, tests, models or locales changed. After the review: `npx tsc --noEmit` clean; `npm test` 789 tests, 721 pass, 0 fail, 68 todo (unchanged).

## Arithmetic

Every example E70–E80 and the MR-28 table were recomputed by hand, and the D23 cash series (E70 Y/N, E72, E75–E79) again with a separate throwaway calculator built only from the examples' inputs (scratchpad). Every figure (A, d*, E, H, Ahead, DueBeforeP, run-out, Check M, Check H, L, SaveHeld, E80's graph values and 195.45) agrees. No arithmetic error was found. Weekdays checked: Dec 1/2/10/15/17/18 2026, Jan 1 2027 and Sep 1 2026.

## Corrections made

| # | Where | Problem | Fix |
|---|---|---|---|
| 1 | D19 table, §2.3 | "A direct deposit answered No arrives at the end of day(K)" assumes a scheduled paycheck arrived (decision 1: "never … assume that a scheduled paycheck has arrived") | Counts only when ticked, as any pay answered No |
| 2 | D19 point 4, E71, A.3.2 | An unanswered autopay was paid at the end of day(K). When it was already in the typed balance, B lost it twice (E71: B 44000, true 50000): "count the same transaction twice", and B no longer the entered balance | Still due (held in Due and cash(t)), not taken from B until answered or ticked. E71 now shows B 50000, Due 9000, L 141000, A 41000 |
| 3 | D19 points 1 and 3 | A newer balance the same day "asks again about items still open" was ambiguous, so an item answered Yes could be asked again and answered No (money un-received) | Items answered Yes are settled and not asked again; only No and unanswered items are |
| 4 | D19 point 4 vs §10.2 M3 | D19 said older-app balances get the D19 defaults; M3(b) wrote the released app's readings to them. These contradicted each other | M3 (a)/(b) only for balances saved before `rolloverFrom` (history, D20). A version-1 phone's balance after the migration is anchored at its typed `adjustmentTo` (entered balance authoritative) and the D7/D19 defaults and questions apply. P-8 updated |
| 5 | D19 "no skip" | Requiring an answer is beyond the decision ("Ask … persist") | Marked PROPOSED P-9; until approved an item may be left unanswered (defaults apply, asked again) |
| 6 | D20 point 6 | "so no figure changes at the update" contradicted §10.5's list of changes | "so B does not change at the update"; other changes listed in §10.5 |
| 7 | §10.3 | "For B as well, an unpaid legacy bill counts as paid" would lower B for November in E72, which E72 does not do | A legacy month with v1 = 0 moves nothing in B |
| 8 | §3 B, D22 point 1 | An entry counted after K but dated before τ_K applied at its own (earlier) money moment, so B(τ_K) ≠ X_K, against "authoritative at its effective timestamp" | It moves B just after τ_K; B(τ_K) = X_K always. E74 lunch note says so |
| 9 | D22 point 1 | An entry made ahead for day(K) is created before K and dated ≤ τ_K, so the general rule made it inside K automatically, contradicting D19's question about it | Items D19 asks about are inside K exactly when answered Yes |
| 10 | D22 point 2 | Adding an earlier entry changes B (D7 default); not tied to the decision | Stated: B at τ_K never moves; B after it does until answered (D7, approved); listed in A.7 |
| 11 | D23 point 4, §4.2 | "A dip later than the cap … the 13 months already show that as a shortfall" is false (a yearly deficit with a large balance shows no shortfall in 13 months); the cap itself is not in the decision | Limitation stated honestly; cap listed as a reviewers' bound in A.7 |
| 12 | §4.2, D23 point 5 | "the window runs to the last obligation before Cap": with no repeating pay d* = Cap | "runs to Cap" |
| 13 | E79 | Column "P-5 (a): E_min only" mislabelled: P-5 (a) keeps the strict rule | "A window of E_min only (not a rule and not proposed; for comparison)" |
| 14 | D24 quote | The quote was a cleaned-up paraphrase | The user's words verbatim, plus a plain-words line |
| 15 | §11 | `sameDayBy` was one flag per entry, so it could not say which keys the migration wrote once the user answered one; `inBalanceBy` had no removal rule; `inBalance` did not say which balance; `sameDayIn` with `balanceSteps` undefined | `sameDayBy` is a per-key map, removed per key on the user's answer; `inBalanceBy` removed on answer; `inBalance` = the first balance after the entry's money moment; one `sameDayIn` map per balance entry, newest same-day answer wins; `balanceAnchor` writer rules for M3 both cases; framework `migratedAt` note |
| 16 | §8.5 MR-28 | Said the MR-28 test's 3,000 is "the rule before D3" and must change to 3,800. But every existing customer is migrated on or after Dec 17, 2026, so November is a legacy month and D20 ("preserve existing protected savings") requires 3,000; the test's `carryInto` figure is exactly the legacy netted carry | 3,000 (legacy, D20) and 3,800 (rules from November, D3) both shown with hand calculations; the old test's expectation must **not** change; the rules stage's test-changes row is withdrawn |
| 17 | §3 result(m) | Missing full stop | Fixed |
| 18 | examples.md header | "README v3" (the README calls itself rules version 2) | "README.md (rules version 2, §8.4)" |
| 19 | Appendix A | The rules stage's own readings of D19–D24 were not listed | New A.7 (11 readings); A.6 lists P-9 |

## Checked and left as written

- D19: Yes and No meanings for pay and bills, the pay-in-question default (E70: L and A never above the true figures), later ticks, Apple Pay, partners.
- D20: versioning, M1–M4 and idempotency (E72 runs twice and writes nothing), LB = 0, legacy netting, jar moves kept as protected savings.
- D21: refunds reduce debt first, default credit, credit never in A or cash(t), confirmation as Older card balance paid, `min(C, 0)` keeps an earlier credit (E73 and MR-33).
- D22: correction worked out when read; E74 every row.
- D23: E_min = P ⊕ 1 month, extension to the latest lowest day, every day checked, the five schedules (E75–E79).
- D24: §5.5 and E80. Days before the dragged day never move, and E4's 195.45 is withdrawn for tried spends.

## Final PROPOSED list (not approved, must not be built)

P-1 day-level card order (class D); P-2 month of a late tick not inside a balance (class F); P-3 typed entry matching a settled occurrence (class G); P-4 ask about late pay and overdue bills at a balance; P-5 the horizon with no repeating pay (strict rule stands until decided); P-6 partial confirmation of older card debt; P-7 typed purchase matching an Apple Pay import; P-8 notice to partners still on version 1; P-9 no "skip" on the D19 question (new).

## Needs from other stages

- Models (model.ts, model2.ts), app and toApp: corrections 1, 2, 4, 8, 9 and 15 change target behaviour (direct deposit answered No; unanswered same-day autopay not taken from B; post-migration version-1 balances anchored at `adjustmentTo`; late-dated entries move B just after τ_K; D19 items inside K only by answer).
- Tests: do not change the MR-28 test's 300000. State its premise (legacy November) in its comment. Check whether the app's 380000 for that call comes from treating the legacy `carried` figure as rollover. If it does, that converts protected savings into spending (D20).
- validation-report.md and reconciliation.md: the MR-28 lines that call 3,000 "the rule before D3" need the D20 reading.
