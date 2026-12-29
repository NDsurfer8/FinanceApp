# Graph verification (round 3, part D4, 2026-12-22)

[← Money rules](README.md)

The user's requirement (2026-12-21): before the graph check (P7) changes, verify every graph warning against the approved month-plus-bill-deadlines rule; a future day may rise when redistribution justifies it, but **the preview must match recording the identical purchase under identical conditions**; do not weaken the check. This page is that verification.

## Method

- **Sample:** seed 20261216, 2,000 budgets in New York and 200 in Auckland, the same as every round-3 sample. Before D4, P7 failed in **52 budgets, 57 checks** (28 on the dragged day, 29 on later days).
- **Identical conditions** (`graphWorld` in tests/money/properties.ts): the budget as the app knows it at the moment the graph is read, nothing else entered afterwards, each pay occurrence that is not a direct deposit ticked on its own day (the graph counts pay due by a day as arrived on it), and the dragged purchase **recorded** as a manual spend made at the start of its day (D24: a drag is a purchase made on that day).
- **What is compared:** for the dragged day and later days, the preview against **Today's own number** on that day (`appTodayAmount`, what TodayScreen shows: short until payday, or what is left of the day). The graph without a drag is compared the same way (the forecast).
- **Rule bounds, worked from the README, not from code:** a later day never gains from a spend and never loses more than it (each amount the day is the lowest of is a sum of money that the spend lowers by at most x, and a day never shows below its shortfall): `u − x ≤ t ≤ u`. With pay and a spend within the day's amount, exactly `u − x` (E80, unchanged). On the dragged day, past its amount, `u − x ≤ t ≤ 0`, and 0 only when nothing is short once the purchase is recorded (README §4.2: spending eats into the saving held before anything is short).

## Results

| Class | Drags | Verdict |
|---|---|---|
| (a) later days, no repeating pay, spend within the day's amount | 23 | Justified redistribution under the approved P-5 spread (month plus bill deadlines). The preview equals Today with the purchase recorded on every day; every later day lies in `u − x .. u`. P7's old "exactly u − x" was the with-pay rule (E80) applied where the decision of 2026-12-21 changed the spread. |
| (a) dragged day, with pay, spend past the day's amount | 27 | The day shows "0, nothing left until payday" because the saving held and A take the spend; nothing is short. Reference calculator 1 confirms each: A ≥ 0 and Short 0 after the purchase, the spend = A's drop + SaveHeld's drop (e.g. #1105 USD: A 1,495.57 → 0, SaveHeld 128.64 → 111.08, together 1,513.13 = x). P7's old "must be below zero" ignored §4.2. |
| (b) the preview differs from Today with the purchase recorded | 7 | **App bug MR-93**, fixed (below). |
| (c) other | 0 | – |

The independent check that found more than P7 could: the graph **without** a drag against Today on each later day (the forecast), at P7's four moments of every sample budget, 6,902 moments in all:

| Code | Moments where the forecast differs from Today then | Budgets |
|---|---|---|
| before D4 | **312** (298 New York, 14 Auckland) | 138 of 2,200 |
| final D4 | **0** | 0 |

Measured with the final comparison tool, against Today's own number. In nearly every one of the 312, the chart showed a coming day as 0, not short, where Today will show a shortfall (e.g. #1118 USD: 0 on Aug 27, Today short 20,090.95). That is MR-93's class; the rest are MR-92's. Two earlier counts (45 and 17) were taken with a first version of the tool, which compared with the chart's own first day and did not renumber deleted events. They are not used.

## The two app bugs

- **MR-92: the graph never applied entries dated ahead on their own day.** Today leaves a refund or money taken out of savings dated a later day out of the month until its day (README §2.3), and the graph read every later day from today's month figures, so those entries never arrived on the chart. Example #731 (USD): a refund of 252.97 entered Aug 28 for Sep 2; the graph read on Sep 1 showed every later day 252.97 too low. **Fix:** `monthSummary.monthOnDays`: on the first later day an entry dated ahead has reached, the month is worked out again as of that day by the same sums Today uses (summarizeMonth, the saving kept back, rollover R); TodayScreen (through `useBudgetMonth.monthOnDay`), FirstNumber's after-payday forecast and the test adapter (`monthOnDaysFor`) pass it to the chart. Pay arrival and the dragged spend are applied on top, as before. A savings move dated a later day is not an entry the app knows before its day (the jar has no date, toApp.appMomentOf), so it needs nothing.
- **MR-93: with no repeating pay, a day short over the planning period showed the purchase, not the shortfall.** `dayShownOf` read "short until payday" only from `waiting` (pay to come); with no repeating pay the shortfall is in `held` (P-5), which Today's number already uses. Examples: #1903 (USD) dragged 11,036.70 onto a day worth 7,357.80: the chart showed −11,036.70, Today shows "short 1,943.02" (reference calculator 1 agrees: Short 1,943.02); #1065 (JPY): the chart showed 0 on Nov 30 where Today shows "short ¥15,364" (¥24,309 after the drag), so the chart hid a shortfall. **Fix:** `dayShownOf` reads `waiting ?? held`. Budgets with pay are unchanged (`waiting` is always there for them).

## The P7 change (logged in test-changes.md, row D4-1)

Kept exactly: today and every earlier day never move (D24, "before"); dragging today equals entering the purchase today ("dragToday"); with pay and a spend within the day's amount, each later day is exactly `u − x` (E80); the dragged day within its amount is exactly `u − x`.

Added (stronger than before):
- **recorded:day+d**: the preview equals Today's number on that day with the purchase recorded, for the dragged day, the next day, the last day and every day the rule's own reading does not settle.
- **forecast:day+d**: on the same days, the graph before the drag equals Today's number then.
- **deadline:day+d**: bill deadline protection: a day never shows more than A with the purchase recorded (README §5.4).

Changed, each tied to a rule:
- With no repeating pay (P-5 planning period, decision of 2026-12-21), a later day lies in `u − x .. u` instead of exactly `u − x`, and must equal the recorded result.
- Past the day's amount, the dragged day may show 0 (short until payday) instead of below zero only when the app's A with the purchase recorded is 0 or more (README §4.2). A is itself checked against both reference calculators by P2.

On the final code P7 passes in all 2,200 sample budgets.

## Per-case table (the 57 checks that failed before D4)

`u`: the graph before the drag; `bound`: the rule's bound worked by hand; `preview (before D4)`: the old code; `Today, recorded`: Today's number on that day with the purchase recorded (the code with MR-92 only); `preview (final)`: "passes now" where P7 no longer fails there. Amounts in minor units; S = short until payday.

| Budget | Currency | Repeating pay | Read on, day, spend | Check, day | u | Bound | Preview (before D4) | Today, recorded | Preview (final) | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| AKL #185 | USD | yes | 2028-01-10, +11, 192593 | dayD 2028-01-21 | 128395 | -64198 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| AKL #196 | KRW | yes | 2028-01-28, +3, 5 | dayD 2028-01-31 | 0 S | -5 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1065 | JPY | no | 2027-11-23, +2, 8945 | after 2027-11-30 | 0 | -8945 .. 0 | 0 | -24309 S | passes now | (b) app bug MR-93, fixed: preview now equals Today |
| NY #1065 | JPY | no | 2028-01-25, +3, 17221 | after 2028-01-29 | 10775 | -6446 .. 10775 | 1886 | 1886 | 1886 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1105 | USD | yes | 2027-12-19, +5, 151313 | dayD 2027-12-24 | 100875 | -50438 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1132 | USD | yes | 2027-06-29, +1, 500 | dayD 2027-06-30 | 0 S | -500 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1139 | USD | no | 2028-05-16, +4, 776677 | after 2028-05-26 | 1040259 | 263582 .. 1040259 | 264389 | 264389 | 264389 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1179 | EUR | yes | 2026-12-29, +1, 500 | dayD 2026-12-30 | 0 S | -500 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1221 | USD | yes | 2028-03-25, +2, 500 | dayD 2028-03-27 | 0 S | -500 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1240 | USD | no | 2027-06-11, +1, 75874 | after 2027-06-21 | 167186 | 91312 .. 167186 | 92936 | 92936 | 92936 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1333 | JPY | yes | 2029-01-14, +10, 5 | dayD 2029-01-24 | 0 S | -5 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1410 | USD | yes | 2027-03-12, +7, 500 | dayD 2027-03-19 | 0 S | -500 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1410 | USD | yes | 2027-04-18, +3, 500 | dayD 2027-04-21 | 0 S | -500 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1440 | KWD | yes | 2028-03-20, +9, 5000 | dayD 2028-03-29 | 0 S | -5000 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1540 | BHD | no | 2027-12-26, +2, 5096 | after 2027-12-30 | 724 | -4372 .. 724 | 565 | 565 | 565 | (a) redistribution (P-5 spread), preview = recorded (Today shows the same −10.69 "over today"; an earlier comparison misread its sign flag) |
| NY #1556 | USD | no | 2028-02-01, +6, 10083 | after 2028-02-25 | 0 | -10083 .. 0 | 0 | -110523 S | passes now | (b) app bug MR-93, fixed: preview now equals Today |
| NY #1568 | OMR | yes | 2026-12-18, +8, 5000 | dayD 2026-12-26 | 0 S | -5000 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1587 | JPY | no | 2026-09-01, +4, 123529 | after 2026-09-15 | 332670 | 209141 .. 332670 | 227788 | 227788 | 227788 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1653 | OMR | no | 2028-11-01, +7, 91647 | after 2028-11-29 | 0 | -91647 .. 0 | 0 | -218886 S | passes now | (b) app bug MR-93, fixed: preview now equals Today |
| NY #1653 | OMR | no | 2028-12-18, +3, 338153 | after 2028-12-29 | 476068 | 137915 .. 476068 | 233651 | 233651 | 233651 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1661 | BHD | no | 2027-01-01, +7, 687574 | after 2027-01-28 | 2081415 | 1393841 .. 2081415 | 1451809 | 1451809 | 1451809 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1674 | JPY | no | 2027-12-12, +2, 8491 | after 2027-12-31 | 53703 | 45212 .. 53703 | 45493 | 45493 | 45493 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1683 | OMR | no | 2027-11-01, +7, 96069 | after 2027-11-30 | 0 | -96069 .. 0 | 0 | -889979 S | passes now | (b) app bug MR-93, fixed: preview now equals Today |
| NY #1739 | EUR | no | 2027-12-05, +3, 34051 | after 2027-12-16 | 123243 | 89192 .. 123243 | 89541 | 89541 | 89541 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1741 | GBP | no | 2027-04-01, +4, 62371 | after 2027-04-12 | 99367 | 36996 .. 99367 | 53997 | 53997 | 53997 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1760 | KWD | yes | 2026-12-26, +5, 75641 | dayD 2026-12-31 | 50427 | -25214 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1764 | USD | no | 2029-01-11, +5, 58897 | after 2029-01-23 | 90434 | 31537 .. 90434 | 42397 | 42397 | 42397 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1790 | KWD | no | 2027-02-19, +3, 192862 | after 2027-02-26 | 172422 | -20440 .. 172422 | 50100 | 50100 | 50100 | (a) redistribution (P-5 spread), preview = recorded |
| NY #185 | USD | yes | 2028-01-10, +11, 192593 | dayD 2028-01-21 | 128395 | -64198 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1875 | KWD | no | 2027-07-01, +6, 29974 | after 2027-07-30 | 0 | -29974 .. 0 | 0 | -273044 S | passes now | (b) app bug MR-93, fixed: preview now equals Today |
| NY #1876 | KWD | yes | 2026-10-29, +2, 5000 | dayD 2026-10-31 | 0 S | -5000 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1882 | KWD | no | 2027-12-20, +6, 307877 | after 2027-12-29 | 328898 | 21021 .. 328898 | 47164 | 47164 | 47164 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1883 | GBP | no | 2027-08-01, +3, 17671 | after 2027-08-10 | 23609 | 5938 .. 23609 | 14150 | 14150 | 14150 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1903 | USD | no | 2026-12-27, +2, 1103670 | dayD 2026-12-29 | 735780 | -367890 .. 0 (0 only if nothing short) | -1103670 | -194302 S | passes now | (b) app bug MR-93, fixed: preview now equals Today |
| NY #1921 | BHD | yes | 2028-01-19, +11, 108551 | dayD 2028-01-30 | 72367 | -36184 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1935 | USD | no | 2027-02-01, +3, 69189 | after 2027-02-20 | 338448 | 269259 .. 338448 | 270213 | 270213 | 270213 | (a) redistribution (P-5 spread), preview = recorded |
| NY #1955 | JPY | yes | 2028-09-15, +10, 5 | dayD 2028-09-25 | 0 S | -5 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #196 | KRW | yes | 2028-01-28, +3, 5 | dayD 2028-01-31 | 0 S | -5 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #1963 | USD | no | 2028-01-27, +1, 2053 | after 2028-01-29 | 0 | -2053 .. 0 | 0 | -170404 S | passes now | (b) app bug MR-93, fixed: preview now equals Today |
| NY #1966 | USD | no | 2027-12-29, +1, 434914 | after 2027-12-31 | 237956 | -196958 .. 237956 | 11918 | 11918 | 11918 | (a) redistribution (P-5 spread), preview = recorded |
| NY #202 | JPY | yes | 2028-01-12, +10, 5 | dayD 2028-01-22 | 0 S | -5 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #259 | USD | no | 2028-02-07, +3, 263656 | after 2028-02-20 | 469168 | 205512 .. 469168 | 233122 | 233122 | 233122 | (a) redistribution (P-5 spread), preview = recorded |
| NY #336 | USD | no | 2028-03-01, +3, 53258 | after 2028-03-24 | 291544 | 238286 .. 291544 | 241123 | 241123 | 241123 | (a) redistribution (P-5 spread), preview = recorded |
| NY #351 | USD | yes | 2027-08-20, +10, 220863 | dayD 2027-08-30 | 147242 | -73621 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #485 | OMR | yes | 2027-01-14, +11, 5000 | dayD 2027-01-25 | 0 S | -5000 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #493 | USD | yes | 2027-10-14, +8, 500 | dayD 2027-10-22 | 0 S | -500 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #516 | JPY | yes | 2027-08-26, +4, 5 | dayD 2027-08-30 | 0 S | -5 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #519 | JPY | no | 2028-02-17, +8, 96139 | after 2028-02-29 | 35759 | -60380 .. 35759 | 1660 | 1660 | 1660 | (a) redistribution (P-5 spread), preview = recorded |
| NY #519 | JPY | no | 2028-04-26, +2, 205605 | after 2028-04-29 | 62401 | -143204 .. 62401 | 11716 | 11716 | 11716 | (a) redistribution (P-5 spread), preview = recorded |
| NY #526 | JPY | yes | 2027-12-28, +3, 5 | dayD 2027-12-31 | 0 S | -5 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #731 | USD | yes | 2026-09-18, +11, 500 | dayD 2026-09-29 | 0 S | -500 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #767 | EUR | no | 2027-01-06, +6, 274430 | after 2027-01-28 | 466345 | 191915 .. 466345 | 266410 | 266410 | 266410 | (a) redistribution (P-5 spread), preview = recorded |
| NY #812 | EUR | yes | 2028-03-25, +4, 500 | dayD 2028-03-29 | 0 S | -500 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #812 | EUR | yes | 2028-05-15, +6, 500 | dayD 2028-05-21 | 0 S | -500 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #893 | USD | no | 2027-03-17, +9, 4459 | after 2027-03-28 | 3909 | -550 .. 3909 | 491 | 491 | 491 | (a) redistribution (P-5 spread), preview = recorded |
| NY #903 | USD | yes | 2028-01-27, +3, 500 | dayD 2028-01-30 | 0 S | -500 .. 0 (0 only if nothing short) | 0 S | 0 S | 0 S | (a) held saving and A absorb the spend (§4.2), preview = recorded m1: A 0, short 0 |
| NY #942 | OMR | no | 2028-01-10, +7, 168202 | after 2028-01-29 | 331872 | 163670 .. 331872 | 165904 | 165904 | 165904 | (a) redistribution (P-5 spread), preview = recorded |

## Permanent tests

`tests/regressionsGraph.test.mts`, 10 active tests:
- **D24:** today and earlier days never move.
- **Preview = recorded purchase:**
  - with pay;
  - no repeating pay with bill deadlines (#1065 class);
  - past the day's amount with no repeating pay (#1903 class, MR-93);
  - a refund dated ahead (#731 class, MR-92);
  - JPY and KWD.
- **Bill deadline protection.**
- **Conservation:** everything unspent reaches the last day, and a drag takes exactly the spend.
- **Currency rounding:** JPY, USD, KWD.
- **A simulated spend never changes saved data.**

Fail before / pass after:
- On the code before D4, 3 fail: #731, #1903 and #1065 classes.
- Deliberately broken variants make the others fail:
  - applying a drag to earlier days fails D24;
  - taking a spend twice fails conservation and every preview test;
  - writing into the entry objects fails "never changes saved data".
- Bill deadline protection and currency rounding are pins: no broken variant was tried for them.
