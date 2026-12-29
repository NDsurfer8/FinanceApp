# Fix log, round 2: stage finish-fixes (2026-12-18)

Task: stage big-runs was stopped mid-work while Run A (seed 20261216: New York #0–99,999 and Auckland #0–9,999) was being triaged and Run B (seed 762764649) was running on a stale copy. This stage establishes the state, classifies every failing category of Run A, fixes what is new, turns each new failure into a permanent test, and re-runs the P9, P10 and P11 failures of Run A (the user's items: migrations repeated, historical entries vs a reconciled balance, same-day Yes/No) on the final code, index by index.

Rules kept: no reference model touched (`model.ts`, `model2.ts` unchanged; model-changes.md has no row from this stage); no expected value of an existing test changed (test-changes.md has no row from this stage); every new test was seen failing on the code before its fix; no new strings, screens or packages; `package.json` untouched; nothing committed, staged, stashed or deployed. Only processes started by this stage were stopped (by pid).

## 1. State at the start

- Git HEAD `1a8da51` ("u", the user's commit); working tree clean. The stopped agent's two code fixes (BR-1 in `balanceMoment.notHeldSince`, BR-2 in `monthSummary.balanceStepsOf` / `writeBalanceSteps`) were already in the committed tree, with their tests (tests/regressionsBigRuns.test.mts BR-1, BR-2, both passing) and found files (`P11_B_d19-billYesPaidMonthBefore.json`, `P9_rerun_v2-stepAnchorMissing.json`, locked). The `inv/balanceMoment.before.ts` backup differs from HEAD only by the BR-1 edit, which is complete: nothing was half-applied, nothing reverted.
- `npx tsc --noEmit`: clean. `npm test`: **1,081 tests, 1,023 pass, 0 fail, 58 todo**. `REGRESSION_STRICT=1` on regressionsBigRuns: 2 / 2 pass.
- Run B (pid 31872) was no longer running. Its partial results are void (stale code) and were not used.
- Code snapshots used below (`src/` + `tests/`): **Run A's code** = `…/runs-r2/code-A` (the code Run A started with: before BR-1 and BR-2); **start** = `…/ff/code-start` (HEAD 1a8da51); **final** = `…/ff/code-fix2` (the working tree now; `src/` and `tests/money/*.ts` identical; sha of the sorted file hashes `6c86058c…`).

## 2. Every Run A category, classified

**Method.** Run A saved 1,079 shrunk category examples (632 New York, 447 Auckland; 1,060 readable). Each was replayed with its property on three codes: triage-3's final code (`t3/wt-final2`), Run A's code and the start code (`ff/replay.mts`). **Every one of the 1,060 fails on triage-3's code**: no failure of Run A was introduced by the stages after triage-3 (customer-fix-1/2, big-runs). Two pass on the start code (BR-1 #99144 and BR-2 #72404, fixed by big-runs). Examples the classifiers left "unresolved" were then traced by hand with counterfactual variants (`ff/cf.mts`: drop events, change one field, re-run).

**Categories that were 0 in triage-3's 5,000-scenario run** (`zero.cjs`), all traced:

| Property / sub-check | Run A: failed checks / checks; failing / evaluated scenarios | Root cause | Classification |
|---|---|---|---|
| P11 B (same-day Yes/No, D19) | 19 / 53,720; 19 / 36,315 | 11 (billYes): BR-1, a bill answered Yes then paid with another amount dated the month before | (b) NEW app bug, fixed by big-runs (MR-73) |
| | | 8 (billNo #5391 NY and Auckland, billUnanswered #88620, payNo #41702 and the others of the rerun): two people enter one occurrence (a partner's tick and my typed entry); D10 links my typed entry to the **next** open occurrence, so that occurrence shows ticked and its own later tick saves nothing; the D19 answer cannot take effect | (a) README gap **P-3 with D11** (G-d11Settled, triage-3 R3 d; found `P11_B_d11-typedForSettledNextOccurrence.json`, open). Counterfactual: dropping either of the two entries makes each pass |
| P9 rerun (migration run twice writes nothing) | 1 / 25,604; 1 / 19,495 | BR-2, #72404: a second balance in a month wrote the first's step without its anchor | (b) NEW app bug, fixed by big-runs (MR-74) |
| P10 B (D22: B stays the typed balance) | 31 / 24,965; 31 / 22,568 | card entry (purchase, refund, payment) of an earlier month deleted or edited after a balance: B moved by the card change | (b) **NEW app bug BR-4, fixed here (MR-76)** |
| | | direct deposit ticked early, tick deleted on or after its day (also P10 modelB) | (a) README question, written as **PROPOSED P-10** (§8.5) |
| P10 modelB (the model's own D22 check) | 14 / 24,965; 14 / 22,568 | the same direct deposit case (#50770, #15742, #13023, #21789, #40893, #87032 …) and G-d11Shown with a delete (#12321) | (a) P-10 (README question) / G-d11Shown (triage-3); found files already open |
| P3 addThenDelete | 218 / 2,798,810; 20 / 92,039 | 17 (cardCreditD21, d22Delete #12926, v1PhoneBalance #13215, #6351): a D21 answer given after a card payment was added and deleted was given by the adapter to the deleted payment and lost | (b) **NEW harness bug BR-5, fixed here** (tests/money/toApp.ts) |
| | | 3 (#43680, #13558): a take-out dated a later day is saved at the start of its day (the jar has no date); the added-and-deleted take-out still existed at that instant, so the dated take-out was refused | (a) class D / P-1 (an entry for another day has no time) with APP_NO_FEATURE datedMove |
| P4 committed | 8 / 180,236; 8 / 71,564 | legacy budgets at the first month end after the update: the legacy savings cannot stay whole | (a) **Q5** (customer-outcomes.md, open decision; found `P4_committed_q5-legacyLeftoverThenShortMonth.json`) |
| P6 applePay / partner | 2 / 839,276 each; 1 / 106,357 | #24514: card payment answered "older debt", order within a day | (a) D-older (tests/regressionsCard.test.mts, todo, needs the user's ruling) |

**Run A's root-cause buckets** (runs-r2/roots-A.md, scenario-subchecks; every example also fails on triage-3's code):

| Root cause | Scenario-subchecks | Classification |
|---|---|---|
| preMigration | 37,568 | (a) harness: v2 code read on unmigrated data before the migration moment (triage-1 §3, triage-2 §5.3a) |
| D:hiddenMinute (incl. P10 delta d22Add 8,526) | 34,556 + 230 | (a) README gap P-1 (class D) |
| G-enteredAhead (cardPayment) | 14,289 | (a) class D / P-1 with D19 point 4 for card payments entered ahead (triage-3 §6: unanswered card payments keep the "not yet" reading; the models use the hidden minute). Smallest #68499 |
| F:tickOrCardDate (incl. P9 history 2,934) | 10,910 | (a) README gap P-2 (class F); P9 history = P2's differences at the migration moment (triage-1 §3) |
| tick with another amount (typed, D10 link) | 11,124 | (a) same-day share order, 1 minor unit (#79401), G-d11 cases (triage-2/3); 5 of its 41 examples were BR-3 (#72925: a same-day Apple Pay import answered Yes) and pass now |
| G-enteredAhead (tickBill / tickPay / payRest) | 7,819 / 2,841 / 724 | (a) G-aheadTick, G-payTickAhead, G-restAhead (triage-1/2) |
| v1BalanceEmulation | 5,379 | (a) G-legacyUnpaid (R6) |
| A.4.10 card payment before tracking | 13,451 | (a) Appendix A.4.10 |
| D11: G-d11Settled / G-d11Shown / G-d11Rest | 7,174 / 2,643 / 482 | (a) triage-3 README gaps (P-3 with D11, R3 b/c/d) |
| G-samePersonDuplicateTick | 3,135 | (a) P-3 / P-7 |
| **G-enteredAhead (spend)** | 3,107 | **(b) NEW app bug BR-6, fixed here (MR-77)**: spending entered ahead for a balance's day and answered **No** (all 11 of the bucket's examples pass on the final code) |
| D19 answer at a balance | 1,348 | (a) d19WrongAnswer readings (the answer does not match the bank: the generator's own wrong answers) and D19 Yes then skip (triage-2) |
| direct deposit reading | 765 | (a) P-10 (new proposal) and A.7.3 |
| G-heldLater | 468 | (a) triage-3 README gap |
| G7 graph dragged day / later days | 1,617 | (a) G7 (D24's `before` check: 0 failures) |
| legacy month (other), rounding 1 unit, Q5, D-older, adapter goal delete | 40 / 29 / 4 / 2 / 26 | (a) as named (triage-2/3, customer audit) |
| fixedNow | 11 | BR-1 (fixed) |
| **unresolved** | 5,697 | traced by hand, example by example (below) |

**The "unresolved" examples** (cls2 left 45 unattributed; each re-run with variants):

| Example(s) | What it is | Classification |
|---|---|---|
| #70915, #12303, #26722, #42109, #79572 (NY); #755, #7055, #9556, #6830 (Auckland) | an Apple Pay purchase bought on a balance's own day **before** the balance, arriving after it, answered "already in this balance": counted on top of the balance | **(b) NEW app bug BR-3, fixed here (MR-75)** |
| #2217 (Auckland), P10 B | card purchase of April deleted after a May balance: B moved | **(b) NEW app bug BR-4, fixed here (MR-76)** |
| #6351, #12926, #13215, P3 | D21 answer after an added-and-deleted card payment | **(b) NEW harness bug BR-5, fixed here** |
| #7688, #38003, #14107, #291, #4259, #3380, #934, #1344, #2977 (P2 R / Rcv / S / Ahead), #60327 (P5) | a late tick of an occurrence of the month before a balance, ticked after it (answered No or unanswered): the app counts it in the month it was entered, the models on its due day | (a) class F / **P-2** (dropping the answer, or dating the tick in the due month, makes each pass) |
| #11808, #755 part, #934 part, #37618 (P10 delta) | "set savings to" represented as a reset and a move: deleting the earlier move leaves the take-out | (a) **MR-34** (found `P5_noShortfall_setSavings.json`, open) |
| #64801 | two template edits of one pay for the same month (day 8, then day 30): the generator's later events still follow the first edit, so its skip names Jan 8, a day the edited template has no occurrence on; the app skips that month's occurrence, the models skip nothing | (a) harness: generator |
| #6231 | a partner's purchase saved in the same minute as the balance: neither before nor after it | (a) class D / P-1 (same-minute order) |
| P10 delta d22Delete (≈95 scenarios, e.g. #280, #20804) | the figure that moves legitimately after a delete moves by a different amount, because the month already differed before the delete (shrunk #280: a late Gym tick of Feb 29 entered Mar 6, class F, puts February's result over the saving goal) | (a) consequences of class F / MR-34 at the delete's moment; B never moves in them |

**Replay of every Run A example on the final code** (`ff/replay/fin-*.jsonl`): of the 1,060, **40 pass now that failed on the start code, 0 fail now that passed**: 24 of the 46 "unresolved" (BR-3, BR-4, BR-5), all 11 of "G-enteredAhead (spend)" (BR-6), 5 of "tick with another amount" (BR-3). With BR-1 and BR-2 (big-runs), 42 of the 1,060 are fixed; the other 1,018 are the (a) classes above.

## 3. Fixes (each with an active test in tests/regressionsBigRuns.test.mts, seen failing on the code before it, and a found file locked in fixed.json)

| # | Root cause | Fix (file: function) | README | Direction before | Smallest example |
|---|---|---|---|---|---|
| BR-3 (MR-75) | `isAfterBalance` asked D7 only for an entry made on a **later day** than its money day; a same-day delayed Apple Pay import bought before the balance was "after" it, never asked, and an answer saved on it was ignored | `balanceMoment.ts`: `boughtBefore` (new); `isAfterBalance` asks when the import's `purchasedAt` is on the balance's day and before it. Unanswered or No: unchanged (cautious, spending not in the balance) | D7 ("Delayed Apple Pay imports … carry their own purchase time. The same question applies"), D22 point 1 | under: B, L, A too low by the purchase after a Yes (counted twice) | #70915 (3 events, OMR): B 526,782 → 565,093 |
| BR-4 (MR-76) | the balance pinned what earlier months left (`carriedAt`) but the card (C) was read live, so deleting or editing an earlier month's card entry after the balance moved B by the card change | `creditCard.ts`: `cardPastOf`, `cardPastShiftOf` (new); `correction.ts` `planCorrection` saves `cardPastAt` with each balance; `savings.ts` `carryOf` and `monthSummary.ts` `carriedOf` take the shift off the pinned figure (`Carry.cardShift`). Entries that reached the budget after the balance are left out (notHeldSince already counts them, D7). A balance saved without the field keeps the old reading | D22 points 1–3 (card entries: no bank effect; R and C move, B does not); §11 new row `cardPastAt` | both: B −299.55 after a purchase's delete (#2217), +299.55 after a payment's delete | #2217 (3 events): B −445,720 → −415,765; L −445,720 → −415,765 |
| BR-5 (harness) | the adapter gave a `cardExcessIs` answer to "the card payment entered just before" even when that payment had been deleted: the answer was lost | `tests/money/toApp.ts` `lastCardPayment` skips payments no longer saved. The app asks D21 when a payment is saved, so a payment deleted before the answer was never the one asked about (Appendix A.2.1, as both models read it) | D21, A.2.1, P3 add-then-delete | over: C a credit instead of older debt, L too high by the payment | #6351 (4 events, KWD): C −483,903 → 0, L 2,585,598 → 2,101,695 |
| BR-6 (MR-77) | spending entered ahead for a balance's day and answered **No** was read as dated the next day's start: with a payday the next day it fell on P (Ahead, not DueBeforeP; A too high by the purchase), and on a month's last day it fell into the next month | `balanceMoment.ts`: `sameDayEntryReading` keeps it on its own day with `heldDue` and `heldUntil` (the next day's start, read time only, nothing stored); `isHeldDue(tx, at)`; `insideOf` (not inside its own day's balance, inside a later day's); `heldDueEntries` (never owed on). `monthSummary.ts` (`balanceByEntries`, `billsStillDue`, `cashInHand`, `cashWithoutPay`), `savings.ts` (`carryOf`, month end), `monthResult.ts` (`monthMoney`) read the hold at their moment. Card payments answered No keep the earlier reading | D19 point 2 ("spending lowers B at the end of day(K)") | over: A and Today too high by the whole purchase when payday is the next day | #50768 (2 events, KRW): A 11,312,179 → 11,004,180; DueBeforeP 0 → 307,999 |

BR-1 and BR-2 (fixed by stage big-runs before it was stopped) are logged as MR-73 and MR-74.

README: §8.5 **PROPOSED P-10** (a direct deposit whose early tick is deleted: in question, not received; not built) and its line in Appendix A.6; §11 the `cardPastAt` row. bugs.md: MR-73 to MR-77.

## 4. P9, P10 and P11 of Run A, index by index, on the final code

Every scenario of Run A (New York #0–99,999 and Auckland #0–9,999, seed 20261216) was run through P9, P10 and P11 twice, with **Run A's code** (`runs-r2/code-A`) and with the **final code** (`ff/code-fix2`), one line per scenario with each failing sub-check, its cause and every failed check (`ff/detail2.mts`; outputs `ff/p91011/codeA-{ny,akl}.jsonl`, `ff/final/p911-{ny,akl}.jsonl`; per-index lists `ff/final/per-index-key.txt`, `ff/final/report-{ny,akl}.json`).

The Run A code reproduces Run A's own figures: P9 23,707 evaluated / 2,935 failing / 217,692 checks; P10 75,807 / 8,631 / 3,803,649; P11 36,315 / 20 / 107,440 (Run A printed 8,630 and 19: its Auckland part ran after BR-1 had landed in the live tree, so Auckland #7771 already passed there; Run A mixed code versions, this rerun does not).

| Property, sub-check | Denominator (final: checks made / scenarios evaluated) | Failing scenarios: Run A code → final | Failed checks, final | Per index |
|---|---|---|---|---|
| P9 rerun (migration steps run again write nothing) | 25,604 / 19,495 | 1 → **0** | 0 | fixed: #72404 (BR-2) |
| P9 rerunNumbers (a second run changes no number) | 25,604 / 19,495 | 0 → **0** | 0 | – |
| P9 idempotent (M1–M4 twice) / entries (nothing overwritten) / version / model | 16,468 / 16,468; 16,468; 58,540; 25,604 | 0 → **0** each | 0 | – |
| P9 history (figures at the update vs the released app's) | 49,404 / 16,468 | 2,934 → 2,933 | 5,049 | 1 fixed (#72404, its history check too); 2,933 unchanged: class F (P-2) and P2's other classes at the migration moment (§2) |
| P10 B (D22: B stays the typed balance after an earlier entry changes) | 24,965 / 22,568 | 31 → **14** | 14 | fixed (17): NY #2217, 12029, 24481, 28561, 30446, 34148, 36047, 51123, 53059, 54515, 61832, 79236, 80827, 90344, 95585, 97904; Auckland #2217 (all BR-4). Still (14): #13023, 15742, 21789, 35836, 40893, 50770, 54336, 59127, 71735, 76401, 76607, 87032, 94196 (P-10: a direct deposit's early tick deleted; checked one by one) and #89152 (a card payment typed ahead for a balance's day, answered "older debt", read at the end of the next day: class D / P-1, G-enteredAhead (cardPayment)) |
| P10 modelB (model 1 under the same check) | 24,965 / 22,568 | 14 → 14 | 14 | unchanged (no model edited): the 13 P-10 scenarios above and #12321 (G-d11Shown with a delete) |
| P10 delta (other figures move only by the legitimate amount) | 3,753,719 / 75,807 | 8,618 → 8,569 | 19,282 | 49 fixed, 0 new; d22Add 8,494 (class D, P-1), d22Delete 75 (class F / MR-34 differences already there before the delete, §2) |
| P11 B (same-day Yes/No: B moves as the answer says when the item is ticked later) | 53,720 / 36,315 | 20 → **8** | 8 | fixed (12): NY #7771, 15066, 21592, 39654, 47783, 50865, 53441, 55148, 79698, 83095, 99144, Auckland #7771 (all BR-1). Still (8): NY #5391, 24824, 30139, 41702, 67071, 79346, 88620, Auckland #5391: each has two people's entries for one occurrence, and removing either one makes it pass: P-3 with D11 |
| P11 modelB | 53,720 / 36,315 | 0 → 0 | 0 | – |

**No scenario fails any of P9, P10, P11 on the final code that passed on Run A's code** (pass → fail: 0 in all 110,000).

Further zones, final code only (P9/P10/P11, seed 20261216 #0–4,999): **Honolulu** and **UTC** identical: P9 rerun 0 / 1,245, idempotent 0 / 767, history 136 failing scenarios (class F); P10 B 0 / 1,148, modelB 0 / 1,148, delta 399 failing scenarios (395 d22Add, 4 d22Delete); P11 B 0 / 2,484.

## 5. The user's six checks (final code)

| Check | Framework check | Checks made | Failed | Failing / evaluated scenarios | Notes |
|---|---|---|---|---|---|
| Reconciliation is idempotent | P3 balanceB ("Update balance to X gives B = X", every balance, retyped ones included), NY #0–9,999 | 56,032 | **0** | 0 / 10,000 | Run A (Run A's code): 617,211 checks, 0 failed. BR-2 test: a migration run after a second balance writes nothing |
| Repeated migrations never change financial results | P9 rerun + rerunNumbers + idempotent, 110,000 (NY + Auckland) | 25,604 + 25,604 + 16,468 | **0** | 0 / 19,495 | was 1 (BR-2, fixed by big-runs) |
| Multiple balance updates within the same month | P3 balanceB on the 8,800 scenarios of NY #0–9,999 with two or more balances in one month | 55,717 | **0** | 0 / 8,800 | and P10 B below (balances with steps) |
| Same-day Yes/No answers persist | P11 B + modelB, 110,000 | 53,720 + 53,720 | **8** + 0 | 8 / 36,315 | was 20 (Run A's code). The 8: P-3 with D11 (README gap: two people enter one occurrence), §4 |
| Historical entries cannot alter a reconciled balance | P10 B, 110,000 | 24,965 | **14** | 14 / 22,568 | was 31. The 14: 13 P-10 (README question: a direct deposit's early tick deleted; app and model 1 agree B rises by the pay) and #89152 (class D / P-1) |
| All newly discovered failures become permanent tests | – | – | – | – | §6 |

**Shape checks for the new fixes, all properties, Run A's code / start code → final:**
- BR-3 and BR-4 shapes (1,231 scenarios of NY #0–99,999 with a same-day Apple Pay import answered Yes, or a card entry of an earlier month deleted or edited after a balance; start → final): P2 failing 962 → **350**, P8 221 → **77**, P10 150 → **134**, P3, P5 unchanged; **0 newly failing**, 773 property results newly passing.
- BR-6 shape (4,256 scenarios with spending entered ahead and answered No; Run A's code → final; P2, P5, P8, P10, P11): P2 1,767 → **1,229**, P8 232 → 217, P10 532 → 531, P11 3 → 0; **0 newly failing**, 557 newly passing.
- Every property on NY #0–1,999 (Run A's code → final): 21,966 property results identical, 34 differ, **0 newly failing**, 23 newly passing. P2 457 → 435 failing scenarios (failed checks 11,178 → 10,946: over 6,204 → 6,182, under 4,972 → 4,762); P8 77 → 76; P1, P3, P4, P5, P6, P7, P9, P10, P11 unchanged.
- CPU cost of the final code: +1.5–2 % per scenario (P2, P5, P8, P10 on 100 scenarios, measured twice each).

## 6. Tests added (all active; each seen failing on the code before its fix)

- `tests/regressionsBigRuns.test.mts` (7 tests, every one in four zones: New York, Auckland, Honolulu, UTC): BR-1, BR-2 (from big-runs), **BR-3** (#70915: Yes → B 565,093; No and unanswered → 526,782), **BR-3b** (#12303 with a direct deposit answered Yes: B 340,820), **BR-4** (#2217: B −415,765 after the delete, the edit and a payment's delete; C, R and L move), **BR-5** (#6351: C 0, L 2,101,695 with and without the added-and-deleted payment), **BR-6** (#50768: Aug 31 23:59 B 11,312,179, Due = DueBeforeP 307,999, A = L 11,004,180; Sep 1 B 15,829,557, R 11,004,180). BR-3 to BR-5 were written as todo and failed with `REGRESSION_STRICT=1` (4 of 4) before the fixes; BR-6 was checked failing against the code before its fix (`ff/code-fix1`: 1 fail) and passing after. Hand figures are in each test's comment.
- `tests/money/found/` (new, failing on the start code, passing now, locked in fixed.json 294 → 298): `P2_B_d7-applePaySameDayYes.json` (#70915), `P10_B_d22-cardEntryEarlierMonthDeleted.json` (#2217), `P3_addThenDelete_d21-answerAfterDeletedPayment.json` (#6351), `P2_A_d19-spendNoHeldToDayEnd.json` (#50768). The README-gap failures of Run A were already saved by big-runs and stay open: `P11_B_d11-typedForSettledNextOccurrence.json` (P-3 with D11), `P10_{B,modelB}_d22-ddReexpectedAfterEarlyTickDeleted.json` (P-10), `P10_modelB_d11-shownDuplicateCountsAfterDelete.json` (G-d11Shown), `P4_committed_q5-legacyLeftoverThenShortMonth.json` (Q5).
- No existing test's expectation changed; no test weakened; no model changed.

## 7. Checks at the end (final code)

- `npx tsc --noEmit`: clean.
- `npm test`: **1,090 tests, 1,032 pass, 0 fail, 58 todo** (start: 1,081 / 1,023 / 0 / 58). +9: 5 regression tests (BR-3, BR-3b, BR-4, BR-5, BR-6) and 4 found files. The 330-scenario property sample: P2 64 → 59 failing scenarios, every other property unchanged.
- `REGRESSION_STRICT=1` tests/regressionsBigRuns.test.mts: 7 / 7 pass.
- `MONEY_STRICT=1` tests/moneyFound.test.mts: 345 saved failures, 298 pass (all locked), 47 fail (the open README gaps and harness cases, unchanged).
- `node scripts/verify-i18n-consistency.js`: clean (10 languages). No new strings.
- `cd functions && npm test`: 50 / 50 pass.
- Final code tested: working tree on HEAD `1a8da51` plus this stage's changes (snapshot `…/ff/code-fix2`, sha of the sorted `src/` + `tests/money/` file hashes `6c86058c1c861adb1407030bfbefee284a41c0bc`). Every run in §4–§5 used that snapshot; `src/` has not changed since.
- Not done here: Run B (fresh seed 762764649, 100,000 budgets, four zones) must be run again on this final code; its earlier partial results are void.

## 8. Files changed

- `src/services/balanceMoment.ts`: `boughtBefore` (new), `isAfterBalance` (BR-3); `isHeldDue(tx, at)`, `sameDayEntryReading`, `insideOf`, `heldDueEntries`, `rowEffectAt` (BR-6); `cameAfterBalance` (exported for BR-4).
- `src/services/creditCard.ts`: `cardPastOf`, `cardPastShiftOf` (new, BR-4).
- `src/services/correction.ts`: `planCorrection` saves `cardPastAt` (BR-4).
- `src/services/monthSummary.ts`: `Carry.cardShift`, `makeCarry`, `carriedOf` (BR-4); `balanceByEntries`, `billsStillDue`, `cashInHand`, `cashWithoutPay` read the hold at their moment (BR-6).
- `src/services/savings.ts`: `carryOf` (BR-4 shift; BR-6 month end).
- `src/services/monthResult.ts`: `monthMoney` (BR-6).
- `tests/money/toApp.ts`: `lastCardPayment` (BR-5, harness).
- `tests/regressionsBigRuns.test.mts`; `tests/money/found/` (4 files) and `fixed.json`.
- `docs/money-rules/README.md` (§8.5 P-10, Appendix A.6, §11 `cardPastAt`), `bugs.md` (MR-73 to MR-77), this file.
- Not touched: `model.ts`, `model2.ts`, `properties.ts`, `gen.ts`, `run.ts`, `package.json`, `package-lock.json`, `functions/`, locales.

## 9. Still failing, and why

- **P11 B, 8 scenarios**: P-3 with D11 (README gap; two people's entries for one occurrence, D10 links the typed one to the next occurrence). Needs the user's decision on P-3.
- **P10 B, 14 scenarios**: 13 are P-10 (README question, proposed as "in question", not built); 1 is class D / P-1 (#89152). P10 modelB 14: the same 13 and G-d11Shown (#12321).
- **P9 history, 2,933 scenarios** and the large P2 buckets: the README gaps and harness classes of §2, unchanged and attributed in triage-1 to triage-3 (P-1, P-2, G-aheadTick, G-d11*, G-heldLater, v1 emulation, preMigration, Q5, D-older, MR-34, A.4.10, G7).
- **Card payments typed ahead and answered No** keep the earlier reading (made at the next day's start); BR-6 changed plain spending only.
- **Balances saved before this stage** carry no `cardPastAt`: for them, editing or deleting an earlier month's card entry still moves B (the reading before BR-4) until a new balance is given. A migration step could pin it at the next opening; not built.
- **Risk**: BR-3 adds the existing D7 question ("Was this already in the balance you gave on …?") for an Apple Pay purchase that reaches the budget the same day it was bought before a balance. Not seen on a device.
- The index (git) shows this stage's files as staged: this stage ran no `git add`; they were staged by someone else during the stage. Nothing was committed (HEAD is still `1a8da51`).
