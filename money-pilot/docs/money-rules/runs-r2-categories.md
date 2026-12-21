# Final big runs: every failure category (Run A and Run B)

[← Big runs](runs-r2.md) · [Validation report](validation-report.md) · [Release readiness](release-readiness.md)

**Code version tested:** freeze hash `008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780` (sha256 of `/private/tmp/claude-501/s/765621734997/scratchpad/final/it2/FREEZE-manifest.txt`). git HEAD at the freeze `035155f472d0f27e872eac3cea5471c91e6d1a93` plus the uncommitted diff (sha256 `66efc300ae9f5c41bb5bd35626973d242728206f6c2cd2ba05cf088a6c894259`) and 11 untracked files; git HEAD now `e6de588257d1eda8af6ee3b93cef4b2e8ce17195`, which commits exactly the frozen tree. `finalChecks.ts codeVersion` `9994e27b87f4fb6d445472e1d71afc920cf17a04`; `run.ts codeFingerprint` `749d734e50818b07`.

This page is a verbatim copy of the classifier's tables for the last frozen run (`final/it2/clsA/tables-A.md` and `final/it2/clsB/tables-B.md`, produced on 2026-12-21 from `A.json` and `B.json`). Nothing was recomputed or rounded for this page.

How to read it:
- One row per property × sub-check × cause tag ("category"). The cause tag is the generator feature the shrunk example was tagged with; the README column is the rule or bug the tag points at. The **root cause** of each category (its README gap, harness item or open reading) is in [runs-r2.md](runs-r2.md) §5.
- **Checks made** is the exact denominator. **Over / under / neither** counts failed checks whose app figure overstates spendable money, understates it, or is not a money amount (a date, a count, a verdict).
- \|diff\| max / median / p95 are absolute differences in the currency's **minor units** across all currencies of the run (0-, 2- and 3-decimal currencies are mixed: 1 JPY, 0.01 USD and 0.001 KWD each count as 1). The run did not record a split by currency group; the currency of each smallest example is given in [runs-r2-examples.md](runs-r2-examples.md).
- **Severity** is the classifier's rule (`final/it2/bin/tables.cjs`), the task's scale applied per category: **critical** when any failed check of a money field overstates spendable money (also for known open readings), and always for P5 (a shortfall not shown) and P4 B; **high** for a wrong shortfall or deadline field (Short, runOut, Due, DueBeforeP, P, H, Ahead, noShortfall, committed) that does not overstate; **medium** for a money field that only understates, and for P8 verdicts and P9–P11 checks without an overstatement; **low** for the harness bucket preMigration. "critical (model)" would mark a P1 failure (there is none).

---

### Run A (freeze 008f20c6…) seed 20261216: 100,000 (#0–99999) in America/New_York + 10,000 (#0–9999) in Pacific/Auckland

| Zone | Scenarios | Wall s | ms/scenario/core | Threads | Chunks computed/resumed | Shrinks computed/resumed | Errors |
|---|---|---|---|---|---|---|---|
| America/New_York | 100,000 | 15,461 | 1,509 | 10 | 100/0 | 625/0 | 0 |
| Pacific/Auckland | 10,000 | 1,630 | 1,514 | 10 | 30/0 | 446/0 | 0 |

| Property | Scenarios | Evaluated | Pass | Fail | Skip (reason: n) | Checks made | Failed checks | Over / under / neither (checks) |
|---|---|---|---|---|---|---|---|---|
| P1 | 110,000 | 110,000 | 110,000 | **0** | 0 | 13,713,075 | 0 | 0 / 0 / 0 |
| P2 | 110,000 | 110,000 | 86,694 | **23,306** | 0 | 33,520,850 | 603,981 | 333,145 / 270,652 / 184 |
| P3 | 110,000 | 110,000 | 96,548 | **13,452** | 0 | 13,354,701 | 34,175 | 26 / 34,149 / 0 |
| P4 | 110,000 | 71,564 | 71,556 | **8** | 38,436 (infeasible budget: 38,310; model's A < 0 at setup: not fundable before any spending: 126) | 4,599,850 | 8 | 8 / 0 / 0 |
| P5 | 110,000 | 110,000 | 109,342 | **658** | 0 | 1,396,528 | 2,669 | 2,669 / 0 / 0 |
| P6 | 110,000 | 108,371 | 108,370 | **1** | 1,629 (no purchase to vary: 1,629) | 3,357,104 | 4 | 4 / 0 / 0 |
| P7 | 110,000 | 110,000 | 108,398 | **1,602** | 0 | 6,587,841 | 1,666 | 1,654 / 10 / 2 |
| P8 | 110,000 | 110,000 | 105,459 | **4,541** | 0 | 560,521 | 5,617 | 3,044 / 2,573 / 0 |
| P9 | 110,000 | 23,708 | 20,776 | **2,932** | 86,292 (no migration and no migration run in this scenario (a new budget never rerun): 86,292) | 250,624 | 5,047 | 2,328 / 2,719 / 0 |
| P10 | 110,000 | 75,810 | 67,246 | **8,564** | 34,190 (every change dated before a balance shares its minute with another entry: 48; no entry added, edited or deleted after a version-2 balance for a moment before it: 34,142) | 3,803,579 | 19,280 | 12,742 / 6,524 / 14 |
| P11 | 110,000 | 36,319 | 36,311 | **8** | 73,681 (every later tick of a same-day item shares its minute with another entry: 39; no pay or bill due on a version-2 balance's day is ticked later: 73,642) | 107,452 | 8 | 6 / 2 / 0 |
| **All** | | | | | | 81,252,125 | 672,455 | 355,626 / 316,629 / 200 |

#### P1 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| A | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkH | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkL | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkM | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| integers | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| most | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| SaveHeld | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| Short | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| sixIdentity | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P2 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| cash | 1,523,675 | 110,000 | 88,064 | 17,953 | 45,849 / 42,215 / 0 | 9,653 / 10,579 | 10,797,586 | 16,443 | 400,069 |
| A | 1,523,675 | 110,000 | 86,199 | 17,056 | 44,173 / 42,026 / 0 | 8,598 / 10,549 | 10,797,586 | 16,699 | 400,454 |
| L | 1,523,675 | 110,000 | 85,384 | 15,985 | 47,534 / 37,850 / 0 | 8,834 / 8,968 | 11,686,831 | 18,802 | 476,759 |
| B | 1,523,675 | 110,000 | 36,478 | 12,118 | 11,317 / 25,161 / 0 | 4,241 / 8,730 | 9,320,744 | 18,712 | 538,576 |
| R | 1,523,675 | 110,000 | 84,050 | 12,016 | 49,334 / 34,716 / 0 | 7,571 / 5,281 | 9,896,241 | 27,303 | 682,739 |
| Short | 1,523,675 | 110,000 | 46,832 | 10,184 | 22,666 / 24,166 / 0 | 4,925 / 6,365 | 8,646,271 | 18,369 | 457,268 |
| most | 1,523,675 | 110,000 | 41,623 | 9,849 | 22,799 / 18,824 / 0 | 5,072 / 5,714 | 10,797,586 | 16,082 | 312,973 |
| Rcv | 1,523,675 | 110,000 | 21,464 | 5,775 | 14,543 / 6,921 / 0 | 3,330 / 2,575 | 10,466,017 | 170,815 | 1,281,552 |
| S | 1,523,675 | 110,000 | 39,958 | 4,532 | 19,988 / 19,970 / 0 | 2,537 / 2,422 | 8,646,271 | 25,872 | 459,448 |
| Due | 1,523,675 | 110,000 | 16,594 | 3,336 | 14,817 / 1,777 / 0 | 2,224 / 1,161 | 4,818,208 | 6,640 | 122,508 |
| DueBeforeP | 1,523,675 | 110,000 | 16,630 | 3,328 | 14,877 / 1,753 / 0 | 2,294 / 1,079 | 4,336,504 | 6,660 | 123,604 |
| runOut | 1,523,675 | 110,000 | 7,422 | 3,253 | 3,223 / 4,199 / 0 | 1,398 / 2,052 | – | – | – |
| SaveHeld | 1,523,675 | 110,000 | 9,184 | 3,181 | 4,239 / 4,945 / 0 | 1,714 / 1,710 | 1,482,593 | 10,367 | 134,874 |
| SaveNow | 1,523,675 | 110,000 | 8,860 | 3,107 | 4,048 / 4,812 / 0 | 1,643 / 1,653 | 1,482,593 | 10,502 | 135,853 |
| Exp | 1,523,675 | 110,000 | 6,652 | 2,551 | 6,575 / 77 / 0 | 2,521 / 44 | 7,365,849 | 87,799 | 1,081,428 |
| C | 1,523,675 | 110,000 | 7,109 | 1,324 | 6,194 / 915 / 0 | 947 / 389 | 4,296,448 | 11,429 | 298,080 |
| Ahead | 1,523,675 | 110,000 | 1,131 | 548 | 888 / 243 / 0 | 377 / 180 | 1,666,319 | 4,066 | 182,268 |
| H | 1,523,675 | 110,000 | 99 | 63 | 0 / 0 / 99 | 0 / 0 | – | – | – |
| P | 1,523,675 | 110,000 | 85 | 59 | 0 / 0 / 85 | 0 / 0 | – | – | – |
| SaveM | 1,523,675 | 110,000 | 163 | 30 | 81 / 82 / 0 | 15 / 20 | 1,585,143 | 42,124 | 338,057 |
| LB | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| U | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P2 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| cash \| horizonD23 | D23 (class H) | critical | 8,962 | 45,597 | 22,323 / 23,274 / 0 | 10,797,586 / 19,858 / 485,709 | #18876 America/New_York | 1 events, 1 check days (shrunk) |
| A \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 2,939 | 14,381 | 8,012 / 6,369 / 0 | 7,463,989 / 17,154 / 375,550 | #68499 America/New_York | 3 events, 1 check days (shrunk) |
| A \| d22Delete | D22 (MR-25) | critical | 2,926 | 13,610 | 7,138 / 6,472 / 0 | 4,154,615 / 15,744 / 397,476 | #95283 America/New_York | 4 events, 1 check days (shrunk) |
| L \| d22Delete | D22 (MR-25) | critical | 2,791 | 13,740 | 7,501 / 6,239 / 0 | 3,909,865 / 16,540 / 425,411 | #11915 America/New_York | 5 events, 1 check days (shrunk) |
| L \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 2,753 | 14,782 | 8,834 / 5,948 / 0 | 7,463,989 / 18,020 / 393,829 | #68499 America/New_York | 2 events, 1 check days (shrunk) |
| R \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 2,263 | 16,482 | 10,036 / 6,446 / 0 | 7,729,527 / 25,209 / 577,613 | #71228 America/New_York | 2 events, 1 check days (shrunk) |
| B \| d22Delete | D22 (MR-25) | critical | 2,008 | 6,048 | 1,679 / 4,369 / 0 | 4,132,406 / 17,107 / 532,825 | #11915 America/New_York | 4 events, 1 check days (shrunk) |
| R \| d22Delete | D22 (MR-25) | critical | 2,008 | 13,208 | 7,501 / 5,707 / 0 | 4,780,791 / 28,836 / 749,003 | #47296 America/New_York | 3 events, 1 check days (shrunk) |
| runOut \| horizonD23 | D23 (class H) | critical | 1,922 | 4,676 | 1,987 / 2,689 / 0 | – / – / – | #24197 America/New_York | 2 events, 1 check days (shrunk) |
| A \| partnerDuplicateTick | MR-18 | critical | 1,916 | 10,198 | 5,379 / 4,819 / 0 | 6,556,806 / 17,775 / 428,228 | #24505 America/New_York | 2 events, 1 check days (shrunk) |
| B \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 1,896 | 5,383 | 1,637 / 3,746 / 0 | 7,463,989 / 32,268 / 633,860 | #95797 America/New_York | 3 events, 1 check days (shrunk) |
| Short \| d22Delete | D22 (MR-25) | critical | 1,866 | 8,043 | 4,042 / 4,001 / 0 | 4,154,615 / 16,260 / 412,073 | #47296 America/New_York | 5 events, 1 check days (shrunk) |
| Short \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 1,841 | 7,746 | 4,025 / 3,721 / 0 | 7,463,989 / 17,716 / 424,488 | #56140 America/New_York | 3 events, 1 check days (shrunk) |
| cash \| d22Delete | D22 (MR-25) | critical | 1,778 | 7,665 | 4,395 / 3,270 / 0 | 4,154,615 / 12,325 / 323,093 | #95283 America/New_York | 4 events, 1 check days (shrunk) |
| L \| partnerDuplicateTick | MR-18 | critical | 1,749 | 9,617 | 5,327 / 4,290 / 0 | 6,556,806 / 19,042 / 466,696 | #24505 America/New_York | 2 events, 1 check days (shrunk) |
| cash \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 1,723 | 7,885 | 4,572 / 3,313 / 0 | 7,463,989 / 13,325 / 375,550 | #68499 America/New_York | 3 events, 1 check days (shrunk) |
| most \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 1,676 | 7,349 | 4,323 / 3,026 / 0 | 2,692,065 / 16,425 / 283,227 | #68499 America/New_York | 3 events, 1 check days (shrunk) |
| most \| d22Delete | D22 (MR-25) | critical | 1,651 | 6,716 | 3,665 / 3,051 / 0 | 3,017,324 / 16,759 / 323,093 | #11915 America/New_York | 4 events, 1 check days (shrunk) |
| B \| partnerDuplicateTick | MR-18 | critical | 1,521 | 5,106 | 2,363 / 2,743 / 0 | 6,556,806 / 18,088 / 534,554 | #24505 America/New_York | 2 events, 1 check days (shrunk) |
| cash \| d19Setup | D19 | critical | 1,315 | 5,985 | 3,217 / 2,768 / 0 | 4,584,381 / 10,857 / 276,015 | #62891 America/New_York | 2 events, 1 check days (shrunk) |
| R \| partnerDuplicateTick | MR-18 | critical | 1,241 | 9,260 | 5,216 / 4,044 / 0 | 9,896,241 / 30,229 / 735,737 | #47116 America/New_York | 2 events, 1 check days (shrunk) |
| A \| d19Setup | D19 | critical | 1,207 | 5,771 | 3,030 / 2,741 / 0 | 4,584,381 / 10,857 / 269,345 | #62891 America/New_York | 2 events, 1 check days (shrunk) |
| most \| partnerDuplicateTick | MR-18 | critical | 1,169 | 4,993 | 2,930 / 2,063 / 0 | 4,750,907 / 17,765 / 376,728 | #24505 America/New_York | 2 events, 1 check days (shrunk) |
| Short \| partnerDuplicateTick | MR-18 | critical | 1,119 | 5,412 | 2,621 / 2,791 / 0 | 6,556,806 / 18,740 / 469,318 | #25399 America/New_York | 2 events, 1 check days (shrunk) |
| L \| d19Setup | D19 | critical | 1,117 | 5,454 | 2,897 / 2,557 / 0 | 4,642,807 / 12,414 / 295,649 | #62891 America/New_York | 2 events, 1 check days (shrunk) |
| R \| d19Setup | D19 | critical | 1,100 | 7,615 | 5,058 / 2,557 / 0 | 7,337,645 / 21,619 / 598,087 | #28688 America/New_York | 1 events, 1 check days (shrunk) |
| A \| d7 | MR-25 | critical | 1,047 | 5,576 | 2,223 / 3,353 / 0 | 10,797,586 / 17,787 / 506,486 | #18876 America/New_York | 3 events, 1 check days (shrunk) |
| A \| incomeAhead | MR-67 | critical | 1,011 | 4,913 | 1,674 / 3,239 / 0 | 8,646,271 / 23,703 / 474,234 | #27026 America/New_York | 1 events, 1 check days (shrunk) |
| L \| d7 | MR-25 | critical | 1,002 | 5,399 | 2,194 / 3,205 / 0 | 11,686,831 / 18,802 / 550,814 | #18876 America/New_York | 3 events, 1 check days (shrunk) |
| cash \| d19No | D19 | critical | 939 | 4,102 | 2,272 / 1,830 / 0 | 3,986,583 / 11,729 / 214,575 | #38369 America/New_York | 2 events, 1 check days (shrunk) |
| B \| incomeAhead | MR-67 | critical | 917 | 2,781 | 641 / 2,140 / 0 | 8,646,271 / 29,096 / 593,528 | #27026 America/New_York | 1 events, 1 check days (shrunk) |
| Rcv \| partnerDuplicateTick | MR-18 | medium | 889 | 3,212 | 2,639 / 573 / 0 | 6,125,682 / 133,575 / 1,202,076 | #60193 America/New_York | 2 events, 1 check days (shrunk) |
| B \| d19Setup | D19 | critical | 888 | 2,506 | 861 / 1,645 / 0 | 4,642,807 / 12,285 / 476,751 | #62891 America/New_York | 2 events, 1 check days (shrunk) |
| A \| d19No | D19 | critical | 880 | 3,993 | 2,164 / 1,829 / 0 | 3,986,583 / 11,542 / 210,690 | #38369 America/New_York | 2 events, 1 check days (shrunk) |
| L \| legacy | D3/§10 | critical | 868 | 4,664 | 3,369 / 1,295 / 0 | 7,365,849 / 94,031 / 1,161,198 | #20235 America/New_York | 1 events, 1 check days (shrunk) |
| B \| d7 | MR-25 | critical | 861 | 2,913 | 667 / 2,246 / 0 | 8,444,522 / 14,140 / 420,398 | #18876 America/New_York | 3 events, 1 check days (shrunk) |
| L \| d19No | D19 | critical | 833 | 3,899 | 2,160 / 1,739 / 0 | 3,986,583 / 12,136 / 260,129 | #38369 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| incomeAhead | MR-67 | medium | 800 | 1,992 | 325 / 1,667 / 0 | 8,984,551 / 34,320 / 690,680 | #63326 America/New_York | 1 events, 1 check days (shrunk) |
| C \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 792 | 4,503 | 3,961 / 542 / 0 | 4,296,448 / 10,531 / 304,627 | #68499 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 791 | 2,783 | 2,249 / 534 / 0 | 8,896,234 / 188,860 / 1,448,757 | #44207 America/New_York | 2 events, 1 check days (shrunk) |
| R \| d19No | D19 | critical | 787 | 5,220 | 3,179 / 2,041 / 0 | 4,999,765 / 26,537 / 570,653 | #89170 America/New_York | 2 events, 1 check days (shrunk) |
| Due \| d22Delete | D22 (MR-25) | critical | 780 | 3,622 | 3,192 / 430 / 0 | 4,132,406 / 6,732 / 82,756 | #44694 America/New_York | 4 events, 1 check days (shrunk) |
| A \| applePayReimport | unfiled | critical | 774 | 4,220 | 2,013 / 2,207 / 0 | 9,320,744 / 19,186 / 468,536 | #17394 America/New_York | 4 events, 1 check days (shrunk) |
| cash \| d19Yes | D19 | critical | 770 | 3,665 | 2,209 / 1,456 / 0 | 2,453,030 / 11,657 / 236,272 | #87600 America/New_York | 4 events, 1 check days (shrunk) |
| DueBeforeP \| d22Delete | D22 (MR-25) | critical | 766 | 3,617 | 3,201 / 416 / 0 | 4,132,406 / 6,732 / 73,210 | #44694 America/New_York | 4 events, 1 check days (shrunk) |
| Exp \| incomeAhead | MR-67 | medium | 748 | 1,677 | 1,677 / 0 / 0 | 6,586,724 / 27,467 / 391,176 | #63326 America/New_York | 1 events, 1 check days (shrunk) |
| most \| d19Setup | D19 | critical | 743 | 3,323 | 1,761 / 1,562 / 0 | 4,584,381 / 12,248 / 288,138 | #62891 America/New_York | 2 events, 1 check days (shrunk) |
| S \| migratedMidMonth | D20 | medium | 735 | 6,550 | 3,524 / 3,026 / 0 | 4,520,969 / 23,186 / 619,656 | #63326 America/New_York | 1 events, 1 check days (shrunk) |
| cash \| d19Unanswered | D19 | critical | 730 | 3,288 | 1,822 / 1,466 / 0 | 4,801,628 / 16,476 / 290,849 | #18432 America/New_York | 2 events, 1 check days (shrunk) |
| A \| d19Yes | D19 | critical | 726 | 3,574 | 2,116 / 1,458 / 0 | 2,453,030 / 11,652 / 229,442 | #87600 America/New_York | 4 events, 1 check days (shrunk) |
| Rcv \| d22Delete | D22 (MR-25) | medium | 726 | 2,774 | 2,335 / 439 / 0 | 4,736,633 / 178,844 / 1,311,971 | #1286 America/New_York | 4 events, 1 check days (shrunk) |
| S \| d22Delete | D22 (MR-25) | medium | 723 | 5,984 | 3,009 / 2,975 / 0 | 3,507,045 / 28,200 / 428,251 | #47296 America/New_York | 3 events, 1 check days (shrunk) |
| L \| d19Yes | D19 | critical | 705 | 3,516 | 2,186 / 1,330 / 0 | 2,453,030 / 11,652 / 228,266 | #87600 America/New_York | 4 events, 1 check days (shrunk) |
| S \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 699 | 6,130 | 3,007 / 3,123 / 0 | 3,564,920 / 27,501 / 392,000 | #64978 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| legacy | D3/§10 | medium | 690 | 2,760 | 291 / 2,469 / 0 | 7,365,849 / 207,822 / 1,604,400 | #20235 America/New_York | 1 events, 1 check days (shrunk) |
| Short \| migratedMidMonth | D20 | critical | 687 | 4,005 | 2,105 / 1,900 / 0 | 4,520,969 / 22,205 / 623,258 | #36132 America/New_York | 2 events, 1 check days (shrunk) |
| Exp \| legacy | D3/§10 | medium | 682 | 2,470 | 2,465 / 5 / 0 | 7,365,849 / 214,059 / 1,604,400 | #20235 America/New_York | 1 events, 1 check days (shrunk) |
| A \| d19Unanswered | D19 | critical | 679 | 3,178 | 1,717 / 1,461 / 0 | 4,801,628 / 16,633 / 290,849 | #53972 America/New_York | 2 events, 1 check days (shrunk) |
| L \| migratedMidMonth | D20 | critical | 663 | 4,339 | 2,629 / 1,710 / 0 | 4,520,969 / 22,814 / 685,472 | #31757 America/New_York | 2 events, 1 check days (shrunk) |
| A \| migratedMidMonth | D20 | critical | 652 | 4,272 | 2,421 / 1,851 / 0 | 4,520,969 / 22,313 / 685,548 | #36132 America/New_York | 2 events, 1 check days (shrunk) |
| L \| applePayReimport | unfiled | critical | 649 | 3,866 | 2,034 / 1,832 / 0 | 9,320,744 / 21,335 / 521,108 | #17394 America/New_York | 4 events, 1 check days (shrunk) |
| most \| d7 | MR-25 | critical | 641 | 2,542 | 1,063 / 1,479 / 0 | 2,474,733 / 13,909 / 367,457 | #18876 America/New_York | 3 events, 1 check days (shrunk) |
| R \| d19Unanswered | D19 | critical | 638 | 4,213 | 2,664 / 1,549 / 0 | 4,986,843 / 23,270 / 643,448 | #38003 America/New_York | 3 events, 1 check days (shrunk) |
| L \| d19Unanswered | D19 | critical | 629 | 3,068 | 1,722 / 1,346 / 0 | 4,801,628 / 19,009 / 263,000 | #53972 America/New_York | 2 events, 1 check days (shrunk) |
| R \| d19Yes | D19 | critical | 612 | 3,929 | 2,396 / 1,533 / 0 | 6,588,532 / 21,872 / 616,423 | #58493 America/New_York | 2 events, 1 check days (shrunk) |
| R \| d7 | MR-25 | critical | 609 | 4,364 | 2,518 / 1,846 / 0 | 8,767,144 / 26,600 / 647,338 | #31578 America/New_York | 2 events, 1 check days (shrunk) |
| Short \| incomeAhead | MR-67 | critical | 607 | 2,738 | 855 / 1,883 / 0 | 8,646,271 / 31,815 / 605,679 | #27026 America/New_York | 1 events, 1 check days (shrunk) |
| Short \| d19Setup | D19 | critical | 594 | 2,426 | 1,258 / 1,168 / 0 | 4,141,085 / 10,539 / 228,376 | #51424 America/New_York | 2 events, 1 check days (shrunk) |
| B \| d19No | D19 | critical | 581 | 1,500 | 444 / 1,056 / 0 | 3,986,583 / 16,226 / 457,868 | #38369 America/New_York | 2 events, 1 check days (shrunk) |
| A \| cardRefundD21 | D21 | critical | 575 | 2,887 | 1,449 / 1,438 / 0 | 2,160,490 / 24,946 / 442,071 | #5865 America/New_York | 11 events, 1 check days (shrunk) |
| B \| applePayReimport | unfiled | critical | 567 | 1,776 | 415 / 1,361 / 0 | 9,320,744 / 18,505 / 650,914 | #17394 America/New_York | 4 events, 1 check days (shrunk) |
| SaveHeld \| d22Delete | D22 (MR-25) | medium | 546 | 1,424 | 560 / 864 / 0 | 460,595 / 10,239 / 119,681 | #95283 America/New_York | 4 events, 1 check days (shrunk) |
| Short \| d7 | MR-25 | critical | 542 | 2,747 | 957 / 1,790 / 0 | 7,974,298 / 24,227 / 658,709 | #46623 America/New_York | 2 events, 1 check days (shrunk) |
| R \| applePayReimport | unfiled | critical | 540 | 3,843 | 2,176 / 1,667 / 0 | 6,292,149 / 34,729 / 788,230 | #28817 America/New_York | 4 events, 1 check days (shrunk) |
| SaveNow \| d22Delete | D22 (MR-25) | medium | 538 | 1,391 | 536 / 855 / 0 | 460,595 / 10,545 / 122,905 | #95283 America/New_York | 4 events, 1 check days (shrunk) |
| L \| incomeAhead | MR-67 | critical | 533 | 3,269 | 1,597 / 1,672 / 0 | 8,646,271 / 26,570 / 581,462 | #63326 America/New_York | 2 events, 1 check days (shrunk) |
| cash \| d19WrongAnswer | D19 | critical | 528 | 2,941 | 1,395 / 1,546 / 0 | 4,844,864 / 13,899 / 449,835 | #54657 America/New_York | 1 events, 1 check days (shrunk) |
| most \| incomeAhead | MR-67 | critical | 527 | 1,747 | 649 / 1,098 / 0 | 10,797,586 / 19,211 / 308,097 | #27026 America/New_York | 1 events, 1 check days (shrunk) |
| SaveHeld \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 521 | 1,383 | 567 / 816 / 0 | 1,105,432 / 10,940 / 158,998 | #44207 America/New_York | 2 events, 1 check days (shrunk) |
| S \| partnerDuplicateTick | MR-18 | medium | 519 | 4,693 | 2,416 / 2,277 / 0 | 4,750,907 / 30,628 / 425,163 | #69013 America/New_York | 3 events, 1 check days (shrunk) |
| B \| migratedMidMonth | D20 | critical | 513 | 1,523 | 532 / 991 / 0 | 4,520,969 / 13,990 / 426,496 | #63326 America/New_York | 2 events, 1 check days (shrunk) |
| Short \| d19No | D19 | critical | 507 | 2,013 | 1,025 / 988 / 0 | 3,986,583 / 12,535 / 279,672 | #38369 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 506 | 1,329 | 540 / 789 / 0 | 1,105,432 / 11,527 / 158,998 | #44207 America/New_York | 2 events, 1 check days (shrunk) |
| L \| cardRefundD21 | D21 | critical | 500 | 2,807 | 1,504 / 1,303 / 0 | 2,160,490 / 30,312 / 443,453 | #64869 America/New_York | 3 events, 1 check days (shrunk) |
| R \| cardRefundD21 | D21 | critical | 500 | 3,513 | 2,054 / 1,459 / 0 | 3,643,683 / 44,234 / 695,357 | #31205 America/New_York | 3 events, 1 check days (shrunk) |
| most \| d19No | D19 | critical | 496 | 2,126 | 1,192 / 934 / 0 | 2,194,978 / 11,243 / 186,636 | #64705 America/New_York | 3 events, 1 check days (shrunk) |
| A \| d19WrongAnswer | D19 | critical | 483 | 2,848 | 1,321 / 1,527 / 0 | 4,844,864 / 13,932 / 449,835 | #54657 America/New_York | 1 events, 1 check days (shrunk) |
| Due \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 480 | 2,290 | 2,010 / 280 / 0 | 4,818,208 / 6,120 / 294,420 | #54094 America/New_York | 3 events, 1 check days (shrunk) |
| Short \| applePayReimport | unfiled | critical | 479 | 2,308 | 1,063 / 1,245 / 0 | 3,736,167 / 20,974 / 566,059 | #83223 America/New_York | 3 events, 1 check days (shrunk) |
| B \| d19Yes | D19 | critical | 471 | 1,317 | 404 / 913 / 0 | 2,453,030 / 16,364 / 446,005 | #87600 America/New_York | 4 events, 1 check days (shrunk) |
| DueBeforeP \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 466 | 2,261 | 2,019 / 242 / 0 | 2,623,075 / 6,106 / 278,257 | #54094 America/New_York | 3 events, 1 check days (shrunk) |
| most \| d19Yes | D19 | critical | 457 | 2,058 | 1,314 / 744 / 0 | 1,341,916 / 11,327 / 228,266 | #87600 America/New_York | 4 events, 1 check days (shrunk) |
| L \| d19WrongAnswer | D19 | critical | 437 | 2,680 | 1,308 / 1,372 / 0 | 4,844,864 / 14,711 / 513,054 | #27046 America/New_York | 1 events, 1 check days (shrunk) |
| B \| d19Unanswered | D19 | critical | 432 | 1,136 | 402 / 734 / 0 | 4,801,628 / 19,469 / 759,475 | #18432 America/New_York | 2 events, 1 check days (shrunk) |
| B \| cardRefundD21 | D21 | critical | 423 | 1,224 | 362 / 862 / 0 | 3,997,351 / 28,417 / 577,560 | #5865 America/New_York | 9 events, 1 check days (shrunk) |
| most \| applePayReimport | unfiled | critical | 420 | 1,783 | 874 / 909 / 0 | 9,320,744 / 19,654 / 330,397 | #17394 America/New_York | 4 events, 1 check days (shrunk) |
| SaveHeld \| partnerDuplicateTick | MR-18 | medium | 406 | 1,225 | 488 / 737 / 0 | 618,275 / 7,750 / 106,528 | #60193 America/New_York | 2 events, 1 check days (shrunk) |
| A \| legacy | D3/§10 | critical | 402 | 2,281 | 1,293 / 988 / 0 | 2,712,221 / 18,712 / 290,333 | #37706 America/New_York | 1 events, 1 check days (shrunk) |
| SaveNow \| partnerDuplicateTick | MR-18 | medium | 402 | 1,209 | 467 / 742 / 0 | 618,275 / 8,099 / 108,893 | #60193 America/New_York | 2 events, 1 check days (shrunk) |
| R \| d19WrongAnswer | D19 | critical | 389 | 2,953 | 1,720 / 1,233 / 0 | 6,314,090 / 23,323 / 572,634 | #27046 America/New_York | 1 events, 1 check days (shrunk) |
| most \| d19Unanswered | D19 | critical | 381 | 1,594 | 872 / 722 / 0 | 4,801,628 / 16,476 / 318,084 | #53972 America/New_York | 2 events, 1 check days (shrunk) |
| Short \| d19Unanswered | D19 | critical | 379 | 1,677 | 902 / 775 / 0 | 1,449,590 / 17,089 / 290,849 | #53028 America/New_York | 2 events, 1 check days (shrunk) |
| B \| d19WrongAnswer | D19 | critical | 364 | 1,087 | 398 / 689 / 0 | 4,844,864 / 11,860 / 378,712 | #73921 America/New_York | 1 events, 1 check days (shrunk) |
| Short \| d19Yes | D19 | critical | 362 | 1,569 | 833 / 736 / 0 | 2,453,030 / 13,119 / 252,744 | #41710 America/New_York | 3 events, 1 check days (shrunk) |
| R \| migratedMidMonth | D20 | critical | 360 | 2,479 | 1,133 / 1,346 / 0 | 3,555,647 / 41,734 / 886,339 | #79640 America/New_York | 2 events, 1 check days (shrunk) |
| Short \| cardRefundD21 | D21 | critical | 338 | 1,629 | 747 / 882 / 0 | 1,647,506 / 28,018 / 479,066 | #59499 America/New_York | 8 events, 1 check days (shrunk) |
| cash \| cardRefundD21 | D21 | critical | 329 | 1,549 | 842 / 707 / 0 | 3,997,351 / 20,551 / 310,123 | #83792 America/New_York | 3 events, 1 check days (shrunk) |
| most \| cardRefundD21 | D21 | critical | 328 | 1,307 | 751 / 556 / 0 | 2,771,608 / 24,089 / 336,814 | #5865 America/New_York | 11 events, 1 check days (shrunk) |
| most \| legacy | D3/§10 | critical | 324 | 1,237 | 939 / 298 / 0 | 1,122,261 / 21,879 / 293,284 | #37706 America/New_York | 1 events, 1 check days (shrunk) |
| DueBeforeP \| partnerDuplicateTick | MR-18 | critical | 318 | 1,612 | 1,377 / 235 / 0 | 3,603,312 / 5,922 / 173,372 | #15557 America/New_York | 4 events, 1 check days (shrunk) |
| R \| incomeAhead | MR-67 | critical | 313 | 2,186 | 1,138 / 1,048 / 0 | 8,984,551 / 46,216 / 780,840 | #17260 America/New_York | 2 events, 1 check days (shrunk) |
| most \| d19WrongAnswer | D19 | critical | 312 | 1,460 | 647 / 813 / 0 | 4,844,864 / 16,311 / 444,191 | #27046 America/New_York | 3 events, 1 check days (shrunk) |
| Due \| partnerDuplicateTick | MR-18 | critical | 305 | 1,587 | 1,386 / 201 / 0 | 3,603,312 / 5,857 / 104,088 | #15557 America/New_York | 4 events, 1 check days (shrunk) |
| runOut \| d22Delete | D22 (MR-25) | critical | 297 | 559 | 266 / 293 / 0 | – / – / – | #57997 America/New_York | 5 events, 1 check days (shrunk) |
| DueBeforeP \| d19Setup | D19 | critical | 296 | 1,543 | 1,275 / 268 / 0 | 3,880,270 / 6,995 / 158,866 | #75924 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| applePayReimport | unfiled | medium | 295 | 993 | 550 / 443 / 0 | 5,905,142 / 133,310 / 1,606,934 | #85023 America/New_York | 3 events, 1 check days (shrunk) |
| Due \| d19Setup | D19 | critical | 290 | 1,526 | 1,268 / 258 / 0 | 3,880,270 / 6,995 / 132,414 | #75924 America/New_York | 2 events, 1 check days (shrunk) |
| runOut \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 289 | 592 | 244 / 348 / 0 | – / – / – | #46365 America/New_York | 5 events, 1 check days (shrunk) |
| Due \| d19No | D19 | critical | 283 | 1,400 | 1,294 / 106 / 0 | 1,414,643 / 5,641 / 63,833 | #70925 America/New_York | 2 events, 1 check days (shrunk) |
| DueBeforeP \| d19No | D19 | critical | 279 | 1,406 | 1,304 / 102 / 0 | 2,641,484 / 5,641 / 63,833 | #70925 America/New_York | 4 events, 1 check days (shrunk) |
| most \| migratedMidMonth | D20 | critical | 275 | 1,301 | 839 / 462 / 0 | 2,172,172 / 37,235 / 571,706 | #1670 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| d19Setup | D19 | medium | 263 | 1,136 | 1,058 / 78 / 0 | 7,337,645 / 163,309 / 1,201,230 | #77248 America/New_York | 2 events, 1 check days (shrunk) |
| S \| applePayReimport | unfiled | medium | 254 | 2,243 | 1,148 / 1,095 / 0 | 6,586,724 / 28,021 / 605,298 | #60206 America/New_York | 3 events, 1 check days (shrunk) |
| S \| d7 | MR-25 | medium | 250 | 2,456 | 1,196 / 1,260 / 0 | 3,514,503 / 39,746 / 1,008,429 | #67300 America/New_York | 2 events, 1 check days (shrunk) |
| C \| d22Delete | D22 (MR-25) | critical | 248 | 950 | 765 / 185 / 0 | 2,129,902 / 9,303 / 231,798 | #23329 America/New_York | 5 events, 1 check days (shrunk) |
| Short \| d19WrongAnswer | D19 | critical | 248 | 1,402 | 682 / 720 / 0 | 3,763,506 / 12,821 / 437,982 | #84956 America/New_York | 1 events, 1 check days (shrunk) |
| Exp \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 246 | 479 | 466 / 13 / 0 | 3,186,097 / 47,311 / 926,894 | #44207 America/New_York | 2 events, 1 check days (shrunk) |
| Exp \| partnerDuplicateTick | MR-18 | medium | 244 | 574 | 555 / 19 / 0 | 3,009,268 / 31,468 / 460,750 | #60193 America/New_York | 2 events, 1 check days (shrunk) |
| Due \| d19Yes | D19 | critical | 243 | 1,456 | 1,361 / 95 / 0 | 1,898,768 / 5,861 / 75,166 | #32469 America/New_York | 3 events, 1 check days (shrunk) |
| DueBeforeP \| d19Yes | D19 | critical | 237 | 1,452 | 1,363 / 89 / 0 | 1,898,768 / 5,861 / 57,434 | #32469 America/New_York | 3 events, 1 check days (shrunk) |
| Rcv \| d19No | D19 | medium | 234 | 1,056 | 904 / 152 / 0 | 5,961,514 / 197,330 / 1,763,658 | #4922 America/New_York | 3 events, 1 check days (shrunk) |
| cash \| partnerDuplicateTick | MR-18 | critical | 228 | 1,401 | 712 / 689 / 0 | 3,204,784 / 15,070 / 534,554 | #82322 America/New_York | 3 events, 1 check days (shrunk) |
| Due \| d19Unanswered | D19 | critical | 224 | 1,093 | 978 / 115 / 0 | 4,336,504 / 6,589 / 153,979 | #18432 America/New_York | 2 events, 1 check days (shrunk) |
| DueBeforeP \| d19Unanswered | D19 | critical | 224 | 1,101 | 989 / 112 / 0 | 4,336,504 / 6,589 / 153,979 | #18432 America/New_York | 2 events, 1 check days (shrunk) |
| Ahead \| horizonD23 | D23 (class H) | high | 220 | 460 | 356 / 104 / 0 | 1,666,319 / 3,895 / 182,910 | #72068 America/New_York | 1 events, 1 check days (shrunk) |
| SaveHeld \| legacy | D3/§10 | medium | 218 | 758 | 668 / 90 / 0 | 445,258 / 23,500 / 196,283 | #37706 America/New_York | 1 events, 1 check days (shrunk) |
| SaveNow \| legacy | D3/§10 | medium | 217 | 754 | 666 / 88 / 0 | 445,258 / 23,610 / 196,283 | #37706 America/New_York | 1 events, 1 check days (shrunk) |
| Rcv \| d19Yes | D19 | medium | 209 | 843 | 763 / 80 / 0 | 6,588,532 / 210,409 / 1,241,694 | #87600 America/New_York | 3 events, 1 check days (shrunk) |
| SaveHeld \| incomeAhead | MR-67 | medium | 207 | 511 | 375 / 136 / 0 | 1,482,593 / 5,616 / 56,926 | #27026 America/New_York | 1 events, 1 check days (shrunk) |
| SaveNow \| incomeAhead | MR-67 | medium | 207 | 509 | 377 / 132 / 0 | 1,482,593 / 5,728 / 52,209 | #27026 America/New_York | 1 events, 1 check days (shrunk) |
| Exp \| d22Delete | D22 (MR-25) | medium | 202 | 393 | 384 / 9 / 0 | 3,983,214 / 49,340 / 910,782 | #1286 America/New_York | 4 events, 1 check days (shrunk) |
| Short \| v1PhoneBalance | D20 (P-8) | critical | 202 | 932 | 527 / 405 / 0 | 2,407,354 / 10,488 / 300,550 | #7400 America/New_York | 4 events, 1 check days (shrunk) |
| SaveHeld \| d19Setup | D19 | medium | 200 | 692 | 295 / 397 / 0 | 506,144 / 6,117 / 155,729 | #22906 America/New_York | 2 events, 1 check days (shrunk) |
| Exp \| applePayReimport | unfiled | medium | 198 | 436 | 436 / 0 / 0 | 4,971,864 / 27,350 / 782,476 | #85023 America/New_York | 3 events, 1 check days (shrunk) |
| SaveNow \| d19Setup | D19 | medium | 197 | 666 | 288 / 378 / 0 | 506,144 / 6,501 / 159,896 | #22906 America/New_York | 2 events, 1 check days (shrunk) |
| R \| v1PhoneBalance | D20 (P-8) | critical | 195 | 1,282 | 663 / 619 / 0 | 3,737,200 / 17,965 / 665,936 | #25904 America/New_York | 3 events, 1 check days (shrunk) |
| L \| v1PhoneBalance | D20 (P-8) | critical | 192 | 928 | 586 / 342 / 0 | 2,600,124 / 6,776 / 362,282 | #7400 America/New_York | 4 events, 1 check days (shrunk) |
| A \| v1PhoneBalance | D20 (P-8) | critical | 184 | 856 | 525 / 331 / 0 | 2,407,354 / 6,688 / 383,025 | #7400 America/New_York | 4 events, 1 check days (shrunk) |
| Rcv \| cardRefundD21 | D21 | medium | 183 | 729 | 573 / 156 / 0 | 1,829,542 / 215,284 / 1,221,822 | #99429 America/New_York | 2 events, 1 check days (shrunk) |
| S \| d19Setup | D19 | medium | 183 | 1,620 | 875 / 745 / 0 | 1,893,743 / 24,016 / 213,394 | #85150 America/New_York | 3 events, 1 check days (shrunk) |
| Rcv \| d19Unanswered | D19 | medium | 181 | 777 | 712 / 65 / 0 | 3,868,055 / 179,367 / 1,139,750 | #13387 America/New_York | 3 events, 1 check days (shrunk) |
| Rcv \| d19WrongAnswer | D19 | medium | 176 | 705 | 545 / 160 / 0 | 6,314,090 / 185,919 / 1,598,781 | #98151 America/New_York | 1 events, 1 check days (shrunk) |
| S \| incomeAhead | MR-67 | medium | 174 | 1,589 | 746 / 843 / 0 | 8,646,271 / 26,540 / 524,523 | #7332 America/New_York | 2 events, 1 check days (shrunk) |
| B \| legacy | D3/§10 | critical | 163 | 632 | 286 / 346 / 0 | 2,563,258 / 9,510 / 282,513 | #24197 America/New_York | 1 events, 1 check days (shrunk) |
| S \| d19No | D19 | medium | 162 | 1,289 | 538 / 751 / 0 | 679,691 / 21,453 / 137,000 | #7515 America/New_York | 3 events, 1 check days (shrunk) |
| S \| d19Unanswered | D19 | medium | 150 | 1,215 | 524 / 691 / 0 | 1,225,427 / 26,900 / 182,217 | #38003 America/New_York | 2 events, 1 check days (shrunk) |
| S \| cardRefundD21 | D21 | medium | 148 | 1,437 | 823 / 614 / 0 | 792,588 / 27,744 / 304,379 | #15564 America/New_York | 2 events, 1 check days (shrunk) |
| SaveHeld \| d19No | D19 | medium | 146 | 401 | 168 / 233 / 0 | 181,920 / 8,861 / 47,028 | #85103 America/New_York | 3 events, 1 check days (shrunk) |
| runOut \| d19No | D19 | critical | 143 | 279 | 99 / 180 / 0 | – / – / – | #44161 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| d19No | D19 | medium | 143 | 395 | 164 / 231 / 0 | 181,920 / 9,130 / 47,320 | #85103 America/New_York | 3 events, 1 check days (shrunk) |
| runOut \| d19Setup | D19 | critical | 142 | 275 | 113 / 162 / 0 | – / – / – | #29495 America/New_York | 10 events, 1 check days (shrunk) |
| SaveHeld \| d19Unanswered | D19 | medium | 134 | 356 | 106 / 250 / 0 | 599,222 / 12,167 / 130,028 | #50977 America/New_York | 2 events, 1 check days (shrunk) |
| S \| d19Yes | D19 | medium | 131 | 944 | 456 / 488 / 0 | 1,341,916 / 20,041 / 183,000 | #51910 America/New_York | 3 events, 1 check days (shrunk) |
| SaveNow \| d19Unanswered | D19 | medium | 131 | 347 | 97 / 250 / 0 | 599,222 / 12,351 / 130,028 | #50977 America/New_York | 2 events, 1 check days (shrunk) |
| A \| payRest | MR-08 | critical | 129 | 651 | 336 / 315 / 0 | 2,950,565 / 29,346 / 651,830 | #86295 America/New_York | 1 events, 1 check days (shrunk) |
| S \| d19WrongAnswer | D19 | medium | 129 | 1,372 | 546 / 826 / 0 | 1,853,956 / 20,974 / 572,634 | #98151 America/New_York | 1 events, 1 check days (shrunk) |
| SaveHeld \| applePayReimport | unfiled | medium | 125 | 395 | 208 / 187 / 0 | 1,317,772 / 10,971 / 149,420 | #97567 America/New_York | 3 events, 1 check days (shrunk) |
| SaveHeld \| migratedMidMonth | D20 | medium | 122 | 420 | 166 / 254 / 0 | 290,766 / 20,791 / 120,811 | #66639 America/New_York | 4 events, 1 check days (shrunk) |
| SaveNow \| applePayReimport | unfiled | medium | 118 | 365 | 188 / 177 / 0 | 1,317,772 / 8,500 / 136,789 | #97567 America/New_York | 3 events, 1 check days (shrunk) |
| A \| unlinkedPayment | MR-08 | critical | 116 | 646 | 315 / 331 / 0 | 2,748,242 / 17,746 / 120,555 | #42992 America/New_York | 2 events, 1 check days (shrunk) |
| cash \| migratedMidMonth | D20 | critical | 115 | 883 | 540 / 343 / 0 | 1,162,885 / 18,686 / 411,075 | #1541 America/New_York | 2 events, 1 check days (shrunk) |
| SaveHeld \| d19Yes | D19 | medium | 115 | 306 | 102 / 204 / 0 | 1,210,041 / 8,930 / 57,463 | #76542 America/New_York | 3 events, 1 check days (shrunk) |
| SaveNow \| migratedMidMonth | D20 | medium | 113 | 379 | 127 / 252 / 0 | 290,766 / 19,811 / 127,921 | #66639 America/New_York | 4 events, 1 check days (shrunk) |
| cash \| d7 | MR-25 | critical | 112 | 758 | 334 / 424 / 0 | 2,105,504 / 15,704 / 618,361 | #46863 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| d19Yes | D19 | medium | 112 | 287 | 88 / 199 / 0 | 1,210,041 / 8,930 / 65,644 | #76542 America/New_York | 3 events, 1 check days (shrunk) |
| Due \| v1PhoneBalance | D20 (P-8) | critical | 111 | 431 | 397 / 34 / 0 | 746,617 / 4,697 / 43,747 | #62915 America/New_York | 3 events, 1 check days (shrunk) |
| Short \| legacy | D3/§10 | critical | 109 | 641 | 267 / 374 / 0 | 2,712,221 / 16,007 / 290,333 | #24197 America/New_York | 2 events, 1 check days (shrunk) |
| DueBeforeP \| v1PhoneBalance | D20 (P-8) | critical | 108 | 426 | 397 / 29 / 0 | 746,617 / 4,697 / 36,006 | #62915 America/New_York | 2 events, 1 check days (shrunk) |
| cash \| applePayReimport | unfiled | critical | 106 | 616 | 300 / 316 / 0 | 3,736,167 / 13,141 / 219,908 | #98243 America/New_York | 3 events, 1 check days (shrunk) |
| L \| payRest | MR-08 | critical | 106 | 599 | 359 / 240 / 0 | 2,950,565 / 30,935 / 651,830 | #72047 America/New_York | 2 events, 1 check days (shrunk) |
| B \| v1PhoneBalance | D20 (P-8) | critical | 104 | 229 | 40 / 189 / 0 | 929,132 / 9,936 / 362,282 | #7400 America/New_York | 4 events, 1 check days (shrunk) |
| Due \| applePayReimport | unfiled | critical | 104 | 622 | 589 / 33 / 0 | 2,386,718 / 6,411 / 214,211 | #23167 America/New_York | 4 events, 1 check days (shrunk) |
| DueBeforeP \| applePayReimport | unfiled | critical | 104 | 610 | 580 / 30 / 0 | 2,386,718 / 6,759 / 214,211 | #23167 America/New_York | 4 events, 1 check days (shrunk) |
| DueBeforeP \| d19WrongAnswer | D19 | critical | 103 | 499 | 452 / 47 / 0 | 2,363,836 / 7,211 / 128,032 | #73921 America/New_York | 3 events, 1 check days (shrunk) |
| SaveHeld \| cardRefundD21 | D21 | medium | 103 | 278 | 123 / 155 / 0 | 317,325 / 7,721 / 113,370 | #5865 America/New_York | 11 events, 1 check days (shrunk) |
| Due \| d19WrongAnswer | D19 | critical | 100 | 490 | 450 / 40 / 0 | 2,363,836 / 7,153 / 128,032 | #73921 America/New_York | 3 events, 1 check days (shrunk) |
| DueBeforeP \| cardRefundD21 | D21 | critical | 99 | 405 | 321 / 84 / 0 | 3,997,351 / 7,432 / 223,841 | #83792 America/New_York | 3 events, 1 check days (shrunk) |
| cash \| incomeAhead | MR-67 | critical | 98 | 559 | 216 / 343 / 0 | 1,089,599 / 23,354 / 482,771 | #8412 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| cardRefundD21 | D21 | medium | 98 | 247 | 110 / 137 / 0 | 317,325 / 7,885 / 134,874 | #5865 America/New_York | 11 events, 1 check days (shrunk) |
| Due \| cardRefundD21 | D21 | critical | 95 | 392 | 319 / 73 / 0 | 3,997,351 / 7,211 / 223,841 | #83792 America/New_York | 3 events, 1 check days (shrunk) |
| Rcv \| migratedMidMonth | D20 | medium | 93 | 489 | 484 / 5 / 0 | 1,836,347 / 305,941 / 1,243,420 | #39887 America/New_York | 2 events, 1 check days (shrunk) |
| runOut \| d19Yes | D19 | critical | 91 | 162 | 84 / 78 / 0 | – / – / – | #41710 America/New_York | 3 events, 1 check days (shrunk) |
| SaveHeld \| d19WrongAnswer | D19 | medium | 91 | 298 | 130 / 168 / 0 | 649,506 / 8,627 / 236,225 | #54657 America/New_York | 2 events, 1 check days (shrunk) |
| S \| legacy | D3/§10 | medium | 90 | 755 | 290 / 465 / 0 | 2,483,496 / 12,448 / 521,908 | #35786 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| d19WrongAnswer | D19 | medium | 90 | 291 | 136 / 155 / 0 | 649,506 / 8,627 / 236,225 | #54657 America/New_York | 2 events, 1 check days (shrunk) |
| B \| payRest | MR-08 | critical | 89 | 267 | 83 / 184 / 0 | 3,123,025 / 26,219 / 651,830 | #72047 America/New_York | 2 events, 1 check days (shrunk) |
| R \| unlinkedPayment | MR-08 | critical | 87 | 696 | 342 / 354 / 0 | 1,801,268 / 37,285 / 546,839 | #22889 America/New_York | 2 events, 1 check days (shrunk) |
| runOut \| d19Unanswered | D19 | critical | 87 | 182 | 104 / 78 / 0 | – / – / – | #61100 America/New_York | 4 events, 1 check days (shrunk) |
| Short \| payRest | MR-08 | critical | 87 | 380 | 174 / 206 / 0 | 2,505,964 / 37,887 / 651,830 | #72047 America/New_York | 2 events, 1 check days (shrunk) |
| cash \| v1PhoneBalance | D20 (P-8) | critical | 86 | 324 | 190 / 134 / 0 | 2,407,354 / 7,583 / 411,033 | #62915 America/New_York | 3 events, 1 check days (shrunk) |
| Rcv \| d7 | MR-25 | medium | 85 | 451 | 431 / 20 / 0 | 10,466,017 / 261,575 / 1,147,870 | #21955 America/New_York | 3 events, 1 check days (shrunk) |
| L \| laterDated | MR-61 | critical | 82 | 458 | 266 / 192 / 0 | 4,947,895 / 14,892 / 524,245 | #42843 America/New_York | 2 events, 1 check days (shrunk) |
| runOut \| d19WrongAnswer | D19 | critical | 82 | 192 | 92 / 100 / 0 | – / – / – | #40744 America/New_York | 4 events, 1 check days (shrunk) |
| SaveHeld \| d7 | MR-25 | medium | 79 | 255 | 90 / 165 / 0 | 650,084 / 12,300 / 192,206 | #43116 America/New_York | 3 events, 1 check days (shrunk) |
| Due \| d7 | MR-25 | critical | 78 | 534 | 513 / 21 / 0 | 1,350,630 / 7,711 / 66,331 | #65283 America/New_York | 3 events, 1 check days (shrunk) |
| SaveNow \| d7 | MR-25 | medium | 78 | 251 | 90 / 161 / 0 | 650,084 / 12,300 / 192,206 | #43116 America/New_York | 3 events, 1 check days (shrunk) |
| A \| takeout | MR-12 | critical | 76 | 507 | 165 / 342 / 0 | 6,292,310 / 14,594 / 194,127 | #59565 America/New_York | 2 events, 1 check days (shrunk) |
| DueBeforeP \| d7 | MR-25 | critical | 75 | 531 | 513 / 18 / 0 | 1,350,630 / 7,711 / 66,331 | #65283 America/New_York | 3 events, 1 check days (shrunk) |
| R \| payRest | MR-08 | critical | 74 | 526 | 349 / 177 / 0 | 2,637,854 / 35,608 / 697,311 | #14107 America/New_York | 3 events, 1 check days (shrunk) |
| L \| unlinkedPayment | MR-08 | critical | 73 | 477 | 230 / 247 / 0 | 1,270,720 / 17,746 / 136,431 | #83456 America/New_York | 2 events, 1 check days (shrunk) |
| most \| afford | MR-40 | critical | 66 | 249 | 54 / 195 / 0 | 1,168,906 / 11,944 / 154,487 | #93376 America/New_York | 1 events, 1 check days (shrunk) |
| L \| setSavings | MR-34 | critical | 65 | 371 | 231 / 140 / 0 | 1,635,797 / 19,929 / 1,046,850 | #11808 America/New_York | 2 events, 1 check days (shrunk) |
| most \| unlinkedPayment | MR-08 | critical | 65 | 279 | 124 / 155 / 0 | 2,748,242 / 15,464 / 114,460 | #42992 America/New_York | 2 events, 1 check days (shrunk) |
| Ahead \| cardCreditD21 | D21 (MR-29, MR-33) | high | 64 | 117 | 94 / 23 / 0 | 366,835 / 3,306 / 84,299 | #79014 America/New_York | 3 events, 1 check days (shrunk) |
| Ahead \| d22Delete | D22 (MR-25) | high | 64 | 138 | 94 / 44 / 0 | 168,767 / 5,586 / 132,625 | #60433 America/New_York | 5 events, 1 check days (shrunk) |
| most \| v1PhoneBalance | D20 (P-8) | critical | 64 | 217 | 155 / 62 / 0 | 2,279,799 / 11,803 / 583,876 | #62915 America/New_York | 3 events, 1 check days (shrunk) |
| A \| setSavings | MR-34 | critical | 63 | 310 | 175 / 135 / 0 | 1,635,797 / 19,421 / 1,046,850 | #67395 America/New_York | 2 events, 1 check days (shrunk) |
| Exp \| cardRefundD21 | D21 | medium | 63 | 147 | 145 / 2 / 0 | 906,821 / 36,570 / 266,549 | #99429 America/New_York | 2 events, 1 check days (shrunk) |
| H \| horizonD23 | D23 (class H) | high | 63 | 99 | 0 / 0 / 99 | – / – / – | #24486 America/New_York | 2 events, 1 check days (shrunk) |
| most \| payRest | MR-08 | critical | 63 | 281 | 158 / 123 / 0 | 3,007,299 / 27,829 / 266,357 | #86295 America/New_York | 1 events, 1 check days (shrunk) |
| R \| takeout | MR-12 | critical | 61 | 440 | 210 / 230 / 0 | 6,292,310 / 26,304 / 806,712 | #93246 America/New_York | 2 events, 1 check days (shrunk) |
| L \| takeout | MR-12 | critical | 58 | 456 | 151 / 305 / 0 | 6,292,310 / 16,185 / 194,127 | #59565 America/New_York | 2 events, 1 check days (shrunk) |
| A \| delete | unfiled | critical | 57 | 349 | 199 / 150 / 0 | 1,143,946 / 17,838 / 325,624 | #58462 America/New_York | 3 events, 1 check days (shrunk) |
| C \| cardRefundD21 | D21 | critical | 56 | 328 | 278 / 50 / 0 | 2,138,022 / 34,325 / 1,647,506 | #5865 America/New_York | 9 events, 1 check days (shrunk) |
| Due \| incomeAhead | MR-67 | critical | 56 | 355 | 341 / 14 / 0 | 1,132,924 / 14,357 / 308,097 | #13373 America/New_York | 4 events, 1 check days (shrunk) |
| Exp \| d19WrongAnswer | D19 | medium | 54 | 147 | 147 / 0 / 0 | 1,572,007 / 98,497 / 661,225 | #87752 America/New_York | 1 events, 1 check days (shrunk) |
| B \| unlinkedPayment | MR-08 | critical | 53 | 181 | 11 / 170 / 0 | 1,409,199 / 10,284 / 391,548 | #69013 America/New_York | 1 events, 1 check days (shrunk) |
| R \| rollover | D3 | critical | 53 | 390 | 180 / 210 / 0 | 2,672,233 / 41,659 / 560,678 | #10437 America/New_York | 1 events, 1 check days (shrunk) |
| Ahead \| d19Setup | D19 | high | 52 | 89 | 70 / 19 / 0 | 836,935 / 2,823 / 307,274 | #21036 America/New_York | 1 events, 1 check days (shrunk) |
| DueBeforeP \| incomeAhead | MR-67 | critical | 52 | 351 | 341 / 10 / 0 | 487,287 / 11,175 / 308,097 | #13373 America/New_York | 4 events, 1 check days (shrunk) |
| R \| setSavings | MR-34 | critical | 49 | 391 | 277 / 114 / 0 | 1,895,018 / 29,809 / 1,895,018 | #11808 America/New_York | 2 events, 1 check days (shrunk) |
| DueBeforeP \| migratedMidMonth | D20 | critical | 48 | 136 | 119 / 17 / 0 | 384,103 / 9,041 / 61,294 | #1670 America/New_York | 2 events, 1 check days (shrunk) |
| B \| delete | unfiled | critical | 47 | 141 | 8 / 133 / 0 | 1,143,946 / 17,405 / 1,143,946 | #58462 America/New_York | 3 events, 1 check days (shrunk) |
| Due \| migratedMidMonth | D20 | critical | 47 | 132 | 114 / 18 / 0 | 384,103 / 9,041 / 174,498 | #1670 America/New_York | 2 events, 1 check days (shrunk) |
| SaveHeld \| v1PhoneBalance | D20 (P-8) | medium | 46 | 112 | 47 / 65 / 0 | 626,626 / 12,501 / 320,325 | #17256 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| v1PhoneBalance | D20 (P-8) | medium | 46 | 112 | 47 / 65 / 0 | 626,626 / 12,501 / 320,325 | #17256 America/New_York | 2 events, 1 check days (shrunk) |
| A \| monthEndProtection | MR-04 | critical | 44 | 185 | 31 / 154 / 0 | 4,947,895 / 21,477 / 524,245 | #93376 America/New_York | 1 events, 1 check days (shrunk) |
| most \| setSavings | MR-34 | critical | 44 | 200 | 113 / 87 / 0 | 1,635,797 / 15,318 / 302,550 | #11104 America/New_York | 3 events, 1 check days (shrunk) |
| most \| takeout | MR-12 | critical | 44 | 281 | 65 / 216 / 0 | 334,968 / 14,567 / 169,733 | #59565 America/New_York | 2 events, 1 check days (shrunk) |
| Short \| unlinkedPayment | MR-08 | critical | 44 | 248 | 143 / 105 / 0 | 1,270,720 / 17,746 / 147,518 | #83456 America/New_York | 3 events, 1 check days (shrunk) |
| A \| payDueTodayOrLate | MR-03 | critical | 43 | 204 | 64 / 140 / 0 | 1,168,906 / 13,462 / 101,978 | #16342 America/New_York | 2 events, 1 check days (shrunk) |
| S \| payRest | MR-08 | medium | 43 | 380 | 207 / 173 / 0 | 1,169,791 / 29,346 / 651,830 | #18273 America/New_York | 3 events, 1 check days (shrunk) |
| SaveHeld \| unlinkedPayment | MR-08 | medium | 43 | 118 | 48 / 70 / 0 | 162,268 / 15,600 / 81,134 | #42992 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| unlinkedPayment | MR-08 | medium | 43 | 119 | 46 / 73 / 0 | 162,268 / 15,600 / 81,134 | #42992 America/New_York | 2 events, 1 check days (shrunk) |
| B \| unclassified | unclassified | critical | 40 | 122 | 2 / 120 / 0 | 393,281 / 27,304 / 251,320 | #93376 America/New_York | 1 events, 1 check days (shrunk) |
| Rcv \| payRest | MR-08 | medium | 40 | 145 | 78 / 67 / 0 | 2,226,491 / 195,788 / 859,982 | #61727 America/New_York | 2 events, 1 check days (shrunk) |
| S \| v1PhoneBalance | D20 (P-8) | medium | 40 | 312 | 132 / 180 / 0 | 2,600,124 / 13,721 / 411,033 | #74138 America/New_York | 2 events, 1 check days (shrunk) |
| A \| cardSet | MR-28 | critical | 39 | 274 | 182 / 92 / 0 | 2,219,370 / 9,240 / 462,531 | #68320 America/New_York | 2 events, 1 check days (shrunk) |
| runOut \| migratedMidMonth | D20 | critical | 39 | 113 | 75 / 38 / 0 | – / – / – | #59456 America/New_York | 1 events, 1 check days (shrunk) |
| Ahead \| d19No | D19 | high | 38 | 77 | 58 / 19 / 0 | 1,414,643 / 6,066 / 1,082,602 | #44161 America/New_York | 2 events, 1 check days (shrunk) |
| B \| setSavings | MR-34 | critical | 37 | 125 | 9 / 116 / 0 | 1,635,797 / 39,098 / 1,046,850 | #11104 America/New_York | 3 events, 1 check days (shrunk) |
| Due \| laterDated | MR-61 | critical | 37 | 255 | 233 / 22 / 0 | 717,239 / 11,524 / 93,906 | #42843 America/New_York | 2 events, 1 check days (shrunk) |
| L \| cardSet | MR-28 | critical | 37 | 272 | 174 / 98 / 0 | 2,219,370 / 13,490 / 462,531 | #68320 America/New_York | 2 events, 1 check days (shrunk) |
| runOut \| partnerDuplicateTick | MR-18 | critical | 37 | 99 | 47 / 52 / 0 | – / – / – | #23894 America/New_York | 2 events, 1 check days (shrunk) |
| DueBeforeP \| laterDated | MR-61 | critical | 36 | 254 | 233 / 21 / 0 | 717,239 / 11,524 / 93,906 | #42843 America/New_York | 2 events, 1 check days (shrunk) |
| DueBeforeP \| payRest | MR-08 | critical | 36 | 110 | 102 / 8 / 0 | 184,333 / 845 / 58,791 | #86295 America/New_York | 1 events, 1 check days (shrunk) |
| Short \| takeout | MR-12 | critical | 35 | 207 | 96 / 111 / 0 | 6,292,310 / 16,421 / 346,079 | #59565 America/New_York | 2 events, 1 check days (shrunk) |
| R \| delete | unfiled | critical | 34 | 229 | 73 / 156 / 0 | 4,526,983 / 37,774 / 1,080,387 | #37901 America/New_York | 3 events, 1 check days (shrunk) |
| R \| legacy | D3/§10 | critical | 34 | 307 | 154 / 153 / 0 | 663,477 / 14,165 / 395,531 | #27912 America/New_York | 1 events, 1 check days (shrunk) |
| Short \| monthEndProtection | MR-04 | critical | 34 | 145 | 32 / 113 / 0 | 4,947,895 / 28,736 / 524,245 | #93376 America/New_York | 1 events, 1 check days (shrunk) |
| runOut \| cardRefundD21 | D21 | critical | 33 | 59 | 26 / 33 / 0 | – / – / – | #51758 America/New_York | 4 events, 1 check days (shrunk) |
| most \| delete | unfiled | critical | 31 | 205 | 119 / 86 / 0 | 489,665 / 4,864 / 135,122 | #58462 America/New_York | 3 events, 1 check days (shrunk) |
| Short \| delete | unfiled | critical | 30 | 122 | 60 / 62 / 0 | 1,143,946 / 52,400 / 1,143,946 | #17870 America/New_York | 3 events, 1 check days (shrunk) |
| Ahead \| d19Unanswered | D19 | high | 29 | 70 | 61 / 9 / 0 | 107,502 / 3,195 / 18,569 | #98524 America/New_York | 2 events, 1 check days (shrunk) |
| Ahead \| d19Yes | D19 | high | 29 | 63 | 56 / 7 / 0 | 586,044 / 8,675 / 273,806 | #79001 America/New_York | 5 events, 1 check days (shrunk) |
| cash \| legacy | D3/§10 | critical | 29 | 218 | 105 / 113 / 0 | 357,985 / 15,396 / 283,395 | #84689 America/New_York | 1 events, 1 check days (shrunk) |
| Rcv \| v1PhoneBalance | D20 (P-8) | medium | 29 | 114 | 103 / 11 / 0 | 2,600,124 / 266,012 / 2,600,124 | #17256 America/New_York | 2 events, 1 check days (shrunk) |
| cash \| payRest | MR-08 | critical | 28 | 156 | 120 / 36 / 0 | 266,357 / 26,219 / 225,384 | #34487 America/New_York | 1 events, 1 check days (shrunk) |
| S \| takeout | MR-12 | medium | 28 | 300 | 60 / 240 / 0 | 355,000 / 18,936 / 334,968 | #59565 America/New_York | 2 events, 1 check days (shrunk) |
| Due \| unlinkedPayment | MR-08 | critical | 27 | 110 | 93 / 17 / 0 | 1,409,199 / 17,746 / 65,145 | #16178 America/New_York | 2 events, 1 check days (shrunk) |
| Exp \| d19Yes | D19 | medium | 27 | 80 | 75 / 5 / 0 | 1,627,509 / 205,692 / 1,241,694 | #41710 America/New_York | 3 events, 1 check days (shrunk) |
| Exp \| payRest | MR-08 | medium | 27 | 63 | 63 / 0 / 0 | 1,070,047 / 28,272 / 345,122 | #61727 America/New_York | 2 events, 1 check days (shrunk) |
| L \| delete | unfiled | critical | 27 | 116 | 37 / 79 / 0 | 325,624 / 20,998 / 251,080 | #82022 America/New_York | 3 events, 1 check days (shrunk) |
| C \| migratedMidMonth | D20 | critical | 26 | 91 | 80 / 11 / 0 | 477,373 / 8,101 / 99,390 | #31757 America/New_York | 3 events, 1 check days (shrunk) |
| DueBeforeP \| unlinkedPayment | MR-08 | critical | 26 | 109 | 93 / 16 / 0 | 1,409,199 / 17,746 / 65,145 | #16178 America/New_York | 2 events, 1 check days (shrunk) |
| L \| preTrackingCard | ruling C1 | critical | 26 | 107 | 55 / 52 / 0 | 1,177,904 / 14,525 / 557,178 | #10509 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| unlinkedPayment | MR-08 | medium | 26 | 144 | 142 / 2 / 0 | 2,125,804 / 244,991 / 949,774 | #69013 America/New_York | 1 events, 1 check days (shrunk) |
| S \| setSavings | MR-34 | medium | 26 | 237 | 177 / 60 / 0 | 302,550 / 15,396 / 170,768 | #11808 America/New_York | 2 events, 1 check days (shrunk) |
| Short \| setSavings | MR-34 | critical | 26 | 104 | 66 / 38 / 0 | 1,046,850 / 28,620 / 1,046,850 | #1378 America/New_York | 3 events, 1 check days (shrunk) |
| A \| laterMoneyAsPayday | MR-56 | critical | 25 | 109 | 22 / 87 / 0 | 561,404 / 8,164 / 23,944 | #54551 America/New_York | 2 events, 1 check days (shrunk) |
| B \| takeout | MR-12 | critical | 25 | 90 | 13 / 77 / 0 | 6,292,310 / 9,398 / 106,497 | #93619 America/New_York | 4 events, 1 check days (shrunk) |
| most \| cardSet | MR-28 | critical | 25 | 160 | 100 / 60 / 0 | 2,219,370 / 13,490 / 87,455 | #95797 America/New_York | 2 events, 1 check days (shrunk) |
| B \| preSetupHistory | unfiled (ruling) | critical | 24 | 78 | 2 / 76 / 0 | 4,947,895 / 14,167 / 142,837 | #29511 America/New_York | 1 events, 1 check days (shrunk) |
| C \| partnerDuplicateTick | MR-18 | critical | 24 | 101 | 95 / 6 / 0 | 475,445 / 36,360 / 475,445 | #68054 America/New_York | 4 events, 1 check days (shrunk) |
| C \| d19Setup | D19 | critical | 23 | 168 | 144 / 24 / 0 | 771,364 / 14,067 / 202,871 | #90436 America/New_York | 10 events, 1 check days (shrunk) |
| L \| unclassified | unclassified | medium | 23 | 80 | 0 / 80 / 0 | 393,281 / 29,273 / 324,701 | #93376 America/New_York | 1 events, 1 check days (shrunk) |
| SaveHeld \| takeout | MR-12 | medium | 23 | 69 | 27 / 42 / 0 | 203,677 / 5,748 / 62,199 | #59565 America/New_York | 5 events, 1 check days (shrunk) |
| B \| preTrackingCard | ruling C1 | critical | 21 | 67 | 23 / 44 / 0 | 1,177,904 / 8,528 / 1,177,904 | #10509 America/New_York | 2 events, 1 check days (shrunk) |
| Exp \| d19No | D19 | medium | 21 | 64 | 60 / 4 / 0 | 3,464,363 / 153,196 / 3,464,363 | #69464 America/New_York | 4 events, 1 check days (shrunk) |
| P \| partnerDuplicateTick | MR-18 | high | 21 | 27 | 0 / 0 / 27 | – / – / – | #24486 America/New_York | 2 events, 1 check days (shrunk) |
| runOut \| v1PhoneBalance | D20 (P-8) | critical | 21 | 49 | 23 / 26 / 0 | – / – / – | #17256 America/New_York | 2 events, 1 check days (shrunk) |
| C \| v1PhoneBalance | D20 (P-8) | critical | 20 | 52 | 43 / 9 / 0 | 362,282 / 9,001 / 135,142 | #86433 America/New_York | 4 events, 1 check days (shrunk) |
| cash \| unlinkedPayment | MR-08 | critical | 20 | 127 | 91 / 36 / 0 | 503,742 / 27,400 / 147,518 | #79401 America/New_York | 1 events, 1 check days (shrunk) |
| Due \| payRest | MR-08 | critical | 20 | 91 | 82 / 9 / 0 | 937,241 / 845 / 30,736 | #7332 America/New_York | 3 events, 1 check days (shrunk) |
| runOut \| applePayReimport | unfiled | critical | 20 | 58 | 23 / 35 / 0 | – / – / – | #8511 America/New_York | 3 events, 1 check days (shrunk) |
| A \| balanceDayAutoItem | MR-01 | critical | 19 | 125 | 74 / 51 / 0 | 592,034 / 4,039 / 288,656 | #57309 America/New_York | 2 events, 1 check days (shrunk) |
| DueBeforeP \| legacy | D3/§10 | critical | 19 | 20 | 20 / 0 / 0 | 133,624 / 5,680 / 42,401 | #60442 America/New_York | 2 events, 1 check days (shrunk) |
| L \| balanceDayAutoItem | MR-01 | critical | 19 | 126 | 74 / 52 / 0 | 592,034 / 3,464 / 288,656 | #57309 America/New_York | 2 events, 1 check days (shrunk) |
| SaveHeld \| payRest | MR-08 | medium | 19 | 52 | 31 / 21 / 0 | 75,200 / 9,892 / 44,697 | #7332 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| takeout | MR-12 | medium | 19 | 54 | 24 / 30 / 0 | 203,677 / 7,975 / 62,199 | #59565 America/New_York | 12 events, 1 check days (shrunk) |
| C \| applePayReimport | unfiled | critical | 18 | 71 | 67 / 4 / 0 | 389,163 / 7,047 / 294,665 | #12846 America/New_York | 4 events, 1 check days (shrunk) |
| C \| d19Yes | D19 | critical | 18 | 124 | 116 / 8 / 0 | 470,440 / 14,029 / 180,206 | #91125 America/New_York | 4 events, 1 check days (shrunk) |
| C \| incomeAhead | MR-67 | critical | 18 | 146 | 126 / 20 / 0 | 877,311 / 26,918 / 877,311 | #91808 America/New_York | 3 events, 1 check days (shrunk) |
| Due \| legacy | D3/§10 | critical | 18 | 19 | 19 / 0 / 0 | 133,624 / 6,640 / 133,624 | #60442 America/New_York | 2 events, 1 check days (shrunk) |
| most \| laterMoneyAsPayday | MR-56 | critical | 18 | 73 | 19 / 54 / 0 | 561,404 / 8,164 / 62,241 | #91800 America/New_York | 2 events, 1 check days (shrunk) |
| runOut \| incomeAhead | MR-67 | critical | 18 | 47 | 13 / 34 / 0 | – / – / – | #32918 America/New_York | 11 events, 1 check days (shrunk) |
| A \| semiMonthlyMerge | MR-47 | critical | 17 | 87 | 39 / 48 / 0 | 198,964 / 14,892 / 154,487 | #42843 America/New_York | 1 events, 1 check days (shrunk) |
| cash \| unclassified | unclassified | critical | 17 | 87 | 35 / 52 / 0 | 569,015 / 14,892 / 154,487 | #97325 America/New_York | 1 events, 1 check days (shrunk) |
| L \| preSetupHistory | unfiled (ruling) | medium | 17 | 61 | 0 / 61 / 0 | 142,837 / 36,738 / 123,365 | #29511 America/New_York | 1 events, 1 check days (shrunk) |
| B \| balanceDayAutoItem | MR-01 | critical | 16 | 50 | 27 / 23 / 0 | 577,991 / 5,612 / 577,991 | #2775 America/New_York | 2 events, 1 check days (shrunk) |
| B \| unpaidOldBill | MR-24 | critical | 16 | 50 | 4 / 46 / 0 | 560,678 / 23,295 / 560,678 | #76703 America/New_York | 2 events, 1 check days (shrunk) |
| runOut \| d7 | MR-25 | critical | 16 | 35 | 10 / 25 / 0 | – / – / – | #6496 America/New_York | 5 events, 1 check days (shrunk) |
| S \| unlinkedPayment | MR-08 | medium | 16 | 164 | 94 / 70 / 0 | 324,536 / 37,000 / 147,518 | #12152 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| payRest | MR-08 | medium | 16 | 44 | 27 / 17 / 0 | 75,200 / 5,170 / 37,600 | #61727 America/New_York | 2 events, 1 check days (shrunk) |
| Ahead \| d19WrongAnswer | D19 | high | 15 | 27 | 21 / 6 / 0 | 87,778 / 4,438 / 63,749 | #74071 America/New_York | 4 events, 1 check days (shrunk) |
| C \| cardSet | MR-28 | critical | 15 | 138 | 138 / 0 / 0 | 2,219,370 / 7,986 / 462,531 | #95797 America/New_York | 2 events, 1 check days (shrunk) |
| Exp \| d19Unanswered | D19 | medium | 15 | 53 | 36 / 17 / 0 | 1,089,130 / 183,220 / 1,089,130 | #47776 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| editTemplate | unfiled | medium | 15 | 80 | 80 / 0 / 0 | 1,223,730 / 253,225 / 1,223,730 | #57545 America/New_York | 2 events, 1 check days (shrunk) |
| B \| cardSet | MR-28 | critical | 14 | 60 | 2 / 58 / 0 | 787,981 / 24,081 / 787,981 | #54412 America/New_York | 4 events, 1 check days (shrunk) |
| cash \| takeout | MR-12 | critical | 14 | 84 | 22 / 62 / 0 | 53,403 / 16,013 / 53,403 | #18279 America/New_York | 2 events, 1 check days (shrunk) |
| R \| cardSet | MR-28 | critical | 14 | 98 | 68 / 30 / 0 | 371,353 / 17,636 / 253,005 | #16712 America/New_York | 2 events, 1 check days (shrunk) |
| R \| lateTickLastMonth | MR-07 | critical | 14 | 98 | 68 / 30 / 0 | 1,028,172 / 20,533 / 1,028,172 | #17910 America/New_York | 2 events, 1 check days (shrunk) |
| Short \| cardSet | MR-28 | critical | 14 | 107 | 75 / 32 / 0 | 787,981 / 8,817 / 787,981 | #68320 America/New_York | 5 events, 1 check days (shrunk) |
| C \| d19No | D19 | critical | 13 | 45 | 39 / 6 / 0 | 267,425 / 8,525 / 147,618 | #95620 America/New_York | 3 events, 1 check days (shrunk) |
| Exp \| d19Setup | D19 | medium | 13 | 37 | 36 / 1 / 0 | 2,112,245 / 63,552 / 2,112,245 | #93145 America/New_York | 3 events, 1 check days (shrunk) |
| most \| balanceDayAutoItem | MR-01 | critical | 12 | 59 | 30 / 29 / 0 | 592,034 / 2,635 / 360,484 | #57309 America/New_York | 2 events, 1 check days (shrunk) |
| R \| preTrackingCard | ruling C1 | critical | 12 | 85 | 52 / 33 / 0 | 304,688 / 18,974 / 304,688 | #4265 America/New_York | 4 events, 1 check days (shrunk) |
| Rcv \| takeout | MR-12 | medium | 12 | 61 | 61 / 0 / 0 | 1,954,911 / 359,464 / 1,954,911 | #66858 America/New_York | 2 events, 1 check days (shrunk) |
| SaveM \| d22Delete | D22 (MR-25) | medium | 12 | 50 | 8 / 42 / 0 | 1,585,143 / 32,830 / 323,093 | #28374 America/New_York | 4 events, 1 check days (shrunk) |
| Ahead \| partnerDuplicateTick | MR-18 | high | 11 | 19 | 17 / 2 / 0 | 40,249 / 7,581 / 40,249 | #28980 America/New_York | 2 events, 1 check days (shrunk) |
| C \| d7 | MR-25 | critical | 11 | 85 | 85 / 0 / 0 | 149,661 / 9,817 / 149,661 | #43618 America/New_York | 4 events, 1 check days (shrunk) |
| R \| earlyTickNextMonth | MR-30 | critical | 11 | 93 | 63 / 30 / 0 | 399,371 / 43,790 / 399,371 | #86195 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| delete | unfiled | medium | 11 | 69 | 69 / 0 / 0 | 1,080,387 / 124,145 / 1,080,387 | #76802 America/New_York | 3 events, 1 check days (shrunk) |
| SaveHeld \| setSavings | MR-34 | medium | 11 | 36 | 13 / 23 / 0 | 153,914 / 6,968 / 138,073 | #67395 America/New_York | 3 events, 1 check days (shrunk) |
| B \| balanceDeleted | unfiled | critical | 10 | 26 | 1 / 25 / 0 | 504,280 / 18,838 / 504,280 | #26773 America/New_York | 4 events, 1 check days (shrunk) |
| C \| cardExcess | MR-29 | critical | 10 | 46 | 41 / 5 / 0 | 402,013 / 7,833 / 80,700 | #68320 America/New_York | 3 events, 1 check days (shrunk) |
| C \| d19Unanswered | D19 | critical | 10 | 40 | 36 / 4 / 0 | 423,681 / 73,183 / 423,681 | #98378 America/New_York | 3 events, 1 check days (shrunk) |
| P \| cardCreditD21 | D21 (MR-29, MR-33) | high | 10 | 12 | 0 / 0 / 12 | – / – / – | #11437 America/New_York | 3 events, 1 check days (shrunk) |
| cash \| delete | unfiled | critical | 9 | 61 | 43 / 18 / 0 | 122,236 / 6,482 / 11,361 | #70278 America/New_York | 4 events, 1 check days (shrunk) |
| Due \| editTemplate | unfiled | critical | 9 | 44 | 42 / 2 / 0 | 241,252 / 6,061 / 61,296 | #18279 America/New_York | 4 events, 1 check days (shrunk) |
| DueBeforeP \| editTemplate | unfiled | critical | 9 | 44 | 42 / 2 / 0 | 241,252 / 6,061 / 61,296 | #18279 America/New_York | 4 events, 1 check days (shrunk) |
| P \| d22Delete | D22 (MR-25) | high | 9 | 17 | 0 / 0 / 17 | – / – / – | #36735 America/New_York | 5 events, 1 check days (shrunk) |
| Ahead \| cardRefundD21 | D21 | high | 8 | 31 | 29 / 2 / 0 | 127,941 / 21,047 / 127,941 | #99027 America/New_York | 3 events, 1 check days (shrunk) |
| C \| legacy | D3/§10 | critical | 8 | 95 | 80 / 15 / 0 | 264,606 / 121,333 / 264,606 | #85749 America/New_York | 3 events, 1 check days (shrunk) |
| Due \| setSavings | MR-34 | critical | 8 | 48 | 48 / 0 / 0 | 36,815 / 19,421 / 36,815 | #22207 America/New_York | 4 events, 1 check days (shrunk) |
| Due \| takeout | MR-12 | critical | 8 | 57 | 53 / 4 / 0 | 67,147 / 3,355 / 31,291 | #70372 America/New_York | 7 events, 1 check days (shrunk) |
| DueBeforeP \| setSavings | MR-34 | critical | 8 | 48 | 48 / 0 / 0 | 36,815 / 19,421 / 36,815 | #22207 America/New_York | 4 events, 1 check days (shrunk) |
| L \| semiMonthlyMerge | MR-47 | critical | 8 | 26 | 6 / 20 / 0 | 154,487 / 14,940 / 154,487 | #11119 America/New_York | 1 events, 1 check days (shrunk) |
| R \| autoOnlyMonth | MR-14 | critical | 8 | 78 | 5 / 73 / 0 | 1,143,946 / 31,405 / 1,143,946 | #59565 America/New_York | 2 events, 1 check days (shrunk) |
| S \| balanceDayAutoItem | MR-01 | medium | 8 | 65 | 59 / 6 / 0 | 577,991 / 13,601 / 577,991 | #60513 America/New_York | 1 events, 1 check days (shrunk) |
| A \| lateTickLastMonth | MR-07 | critical | 7 | 65 | 39 / 26 / 0 | 973,250 / 27,015 / 973,249 | #49551 America/New_York | 1 events, 1 check days (shrunk) |
| B \| semiMonthlyMerge | MR-47 | medium | 7 | 23 | 0 / 23 / 0 | 154,487 / 14,940 / 154,487 | #11119 America/New_York | 1 events, 1 check days (shrunk) |
| cash \| cardSet | MR-28 | critical | 7 | 56 | 46 / 10 / 0 | 409,629 / 8,817 / 409,629 | #75624 America/New_York | 2 events, 1 check days (shrunk) |
| DueBeforeP \| takeout | MR-12 | critical | 7 | 56 | 53 / 3 / 0 | 67,147 / 3,355 / 31,291 | #70372 America/New_York | 7 events, 1 check days (shrunk) |
| runOut \| payRest | MR-08 | critical | 7 | 30 | 9 / 21 / 0 | – / – / – | #69048 America/New_York | 1 events, 1 check days (shrunk) |
| SaveNow \| setSavings | MR-34 | medium | 7 | 22 | 5 / 17 / 0 | 17,571 / 5,422 / 15,396 | #67395 America/New_York | 3 events, 1 check days (shrunk) |
| Short \| balanceDayAutoItem | MR-01 | critical | 7 | 43 | 34 / 9 / 0 | 288,656 / 10,486 / 288,656 | #2775 America/New_York | 2 events, 1 check days (shrunk) |
| Short \| semiMonthlyMerge | MR-47 | critical | 7 | 49 | 31 / 18 / 0 | 46,004 / 14,892 / 17,056 | #11119 America/New_York | 1 events, 1 check days (shrunk) |
| A \| balanceDeleted | unfiled | medium | 6 | 16 | 0 / 16 / 0 | 504,280 / 18,838 / 504,280 | #55758 America/New_York | 4 events, 1 check days (shrunk) |
| A \| refundToCard | MR-69 | critical | 6 | 68 | 39 / 29 / 0 | 199,566 / 18,146 / 199,566 | #17913 America/New_York | 3 events, 1 check days (shrunk) |
| Exp \| v1PhoneBalance | D20 (P-8) | medium | 6 | 11 | 11 / 0 / 0 | 700,097 / 561,391 / 700,097 | #89047 America/New_York | 2 events, 1 check days (shrunk) |
| L \| lateTickLastMonth | MR-07 | critical | 6 | 64 | 39 / 25 / 0 | 973,249 / 27,015 / 973,249 | #14490 America/New_York | 4 events, 1 check days (shrunk) |
| R \| refundToCard | MR-69 | critical | 6 | 50 | 37 / 13 / 0 | 51,682 / 19,498 / 51,682 | #76541 America/New_York | 3 events, 1 check days (shrunk) |
| Rcv \| setSavings | MR-34 | medium | 6 | 29 | 29 / 0 / 0 | 1,139,292 / 130,199 / 1,139,292 | #37597 America/New_York | 2 events, 1 check days (shrunk) |
| S \| rollover | D3 | medium | 6 | 53 | 22 / 31 / 0 | 87,200 / 5,349 / 87,200 | #72994 America/New_York | 1 events, 1 check days (shrunk) |
| SaveHeld \| delete | unfiled | medium | 6 | 21 | 4 / 17 / 0 | 37,667 / 7,485 / 35,209 | #79000 America/New_York | 2 events, 1 check days (shrunk) |
| SaveHeld \| saving | MR-57 | medium | 6 | 32 | 13 / 19 / 0 | 29,067 / 1 / 29,067 | #14389 America/New_York | 1 events, 1 check days (shrunk) |
| SaveNow \| delete | unfiled | medium | 6 | 21 | 4 / 17 / 0 | 37,667 / 7,485 / 35,209 | #79000 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| saving | MR-57 | medium | 6 | 27 | 12 / 15 / 0 | 29,067 / 1 / 29,067 | #14389 America/New_York | 1 events, 1 check days (shrunk) |
| Short \| laterMoneyAsPayday | MR-56 | high | 6 | 33 | 0 / 33 / 0 | 23,944 / 13,689 / 23,944 | #54551 America/New_York | 2 events, 1 check days (shrunk) |
| A \| earlyTickNextMonth | MR-30 | critical | 5 | 40 | 16 / 24 / 0 | 237,261 / 72,976 / 237,261 | #56498 America/New_York | 3 events, 1 check days (shrunk) |
| Ahead \| v1PhoneBalance | D20 (P-8) | high | 5 | 7 | 3 / 4 / 0 | 6,572 / 2,243 / 6,572 | #2473 America/New_York | 3 events, 1 check days (shrunk) |
| C \| payRest | MR-08 | critical | 5 | 72 | 71 / 1 / 0 | 124,246 / 41,536 / 124,246 | #98770 America/New_York | 7 events, 1 check days (shrunk) |
| cash \| afterMonthEnd | D3 | critical | 5 | 12 | 6 / 6 / 0 | 560,678 / 1,355 / 560,678 | #95951 America/New_York | 1 events, 1 check days (shrunk) |
| Due \| balanceDayAutoItem | MR-01 | critical | 5 | 5 | 5 / 0 / 0 | 63,023 / 4,990 / 63,023 | #57309 America/New_York | 2 events, 1 check days (shrunk) |
| Due \| cardSet | MR-28 | critical | 5 | 13 | 9 / 4 / 0 | 28,238 / 19,641 / 28,238 | #19670 America/New_York | 3 events, 1 check days (shrunk) |
| DueBeforeP \| balanceDayAutoItem | MR-01 | critical | 5 | 5 | 5 / 0 / 0 | 63,023 / 4,990 / 63,023 | #57309 America/New_York | 2 events, 1 check days (shrunk) |
| L \| afterMonthEnd | D3 | critical | 5 | 37 | 6 / 31 / 0 | 560,678 / 3,054 / 560,678 | #75601 America/New_York | 14 events, 1 check days (shrunk) |
| L \| refundToCard | MR-69 | critical | 5 | 69 | 41 / 28 / 0 | 199,566 / 18,146 / 199,566 | #96412 America/New_York | 10 events, 1 check days (shrunk) |
| Rcv \| income | MR-67 | medium | 5 | 21 | 21 / 0 / 0 | 1,145,295 / 288,755 / 1,145,295 | #67260 America/New_York | 1 events, 1 check days (shrunk) |
| runOut \| unlinkedPayment | MR-08 | critical | 5 | 10 | 8 / 2 / 0 | – / – / – | #4265 America/New_York | 4 events, 1 check days (shrunk) |
| Ahead \| unlinkedPayment | MR-08 | high | 4 | 7 | 6 / 1 / 0 | 4,267 / 2,345 / 4,267 | #4265 America/New_York | 4 events, 1 check days (shrunk) |
| B \| autoOnlyMonth | MR-14 | medium | 4 | 19 | 0 / 19 / 0 | 207,320 / 22,492 / 207,320 | #54606 America/New_York | 1 events, 1 check days (shrunk) |
| C \| takeout | MR-12 | critical | 4 | 25 | 25 / 0 / 0 | 169,733 / 14,909 / 169,733 | #42401 America/New_York | 5 events, 1 check days (shrunk) |
| DueBeforeP \| cardSet | MR-28 | critical | 4 | 12 | 9 / 3 / 0 | 28,238 / 19,641 / 28,238 | #19670 America/New_York | 3 events, 1 check days (shrunk) |
| L \| earlyTickNextMonth | MR-30 | critical | 4 | 30 | 15 / 15 / 0 | 237,261 / 72,976 / 237,261 | #56498 America/New_York | 3 events, 1 check days (shrunk) |
| most \| earlyTickNextMonth | MR-30 | critical | 4 | 25 | 10 / 15 / 0 | 98,982 / 48,651 / 98,982 | #56498 America/New_York | 4 events, 1 check days (shrunk) |
| most \| lateTickLastMonth | MR-07 | critical | 4 | 36 | 23 / 13 / 0 | 973,250 / 27,015 / 973,250 | #49551 America/New_York | 1 events, 1 check days (shrunk) |
| P \| d19No | D19 | high | 4 | 8 | 0 / 0 / 8 | – / – / – | #69464 America/New_York | 5 events, 1 check days (shrunk) |
| P \| d19Setup | D19 | high | 4 | 4 | 0 / 0 / 4 | – / – / – | #81340 America/New_York | 3 events, 1 check days (shrunk) |
| P \| d19Unanswered | D19 | high | 4 | 7 | 0 / 0 / 7 | – / – / – | #47776 America/New_York | 11 events, 1 check days (shrunk) |
| Rcv \| earlyTickNextMonth | MR-30 | medium | 4 | 24 | 24 / 0 / 0 | 399,371 / 375,868 / 399,371 | #28705 America/New_York | 1 events, 1 check days (shrunk) |
| Rcv \| semiMonthlyMerge | MR-47 | medium | 4 | 26 | 26 / 0 / 0 | 502,217 / 401,963 / 502,217 | #32356 America/New_York | 1 events, 1 check days (shrunk) |
| S \| delete | unfiled | medium | 4 | 28 | 28 / 0 / 0 | 52,400 / 17,300 / 52,400 | #2746 America/New_York | 4 events, 1 check days (shrunk) |
| S \| lateTickLastMonth | MR-07 | medium | 4 | 49 | 24 / 25 / 0 | 973,249 / 30,773 / 973,249 | #31340 America/New_York | 2 events, 1 check days (shrunk) |
| SaveM \| d19Setup | D19 | low | 4 | 31 | 0 / 31 / 0 | 338,057 / 338,057 / 338,057 | #90605 America/New_York | 3 events, 1 check days (shrunk) |
| Short \| refundToCard | MR-69 | critical | 4 | 52 | 24 / 28 / 0 | 199,566 / 18,146 / 199,566 | #96412 America/New_York | 10 events, 1 check days (shrunk) |
| B \| earlyTickNextMonth | MR-30 | medium | 3 | 15 | 0 / 15 / 0 | 237,261 / 237,261 / 237,261 | #56498 America/New_York | 3 events, 1 check days (shrunk) |
| cash \| setSavings | MR-34 | critical | 3 | 21 | 18 / 3 / 0 | 111,878 / 43,100 / 111,878 | #91510 America/New_York | 2 events, 1 check days (shrunk) |
| most \| autoOnlyMonth | MR-14 | critical | 3 | 5 | 2 / 3 / 0 | 207,320 / 11,595 / 207,320 | #17870 America/New_York | 2 events, 1 check days (shrunk) |
| most \| balanceDeleted | unfiled | medium | 3 | 8 | 0 / 8 / 0 | 34,118 / 3,167 / 34,118 | #55758 America/New_York | 4 events, 1 check days (shrunk) |
| most \| refundToCard | MR-69 | critical | 3 | 9 | 8 / 1 / 0 | 39,689 / 39,689 / 39,689 | #17913 America/New_York | 3 events, 1 check days (shrunk) |
| R \| balanceDeleted | unfiled | medium | 3 | 18 | 0 / 18 / 0 | 62,241 / 62,241 / 62,241 | #44285 America/New_York | 4 events, 1 check days (shrunk) |
| Rcv \| directDeposit | MR-06 | medium | 3 | 22 | 22 / 0 / 0 | 2,672,233 / 41,659 / 2,672,233 | #76685 America/New_York | 1 events, 1 check days (shrunk) |
| Rcv \| lateTickLastMonth | MR-07 | medium | 3 | 16 | 16 / 0 / 0 | 1,462,932 / 354,810 / 1,462,932 | #31340 America/New_York | 2 events, 1 check days (shrunk) |
| S \| autoOnlyMonth | MR-14 | medium | 3 | 27 | 27 / 0 / 0 | 194,189 / 23,732 / 194,189 | #54606 America/New_York | 1 events, 1 check days (shrunk) |
| SaveHeld \| cardSet | MR-28 | medium | 3 | 8 | 3 / 5 / 0 | 43,727 / 6,457 / 43,727 | #30911 America/New_York | 3 events, 1 check days (shrunk) |
| SaveHeld \| lateTickLastMonth | MR-07 | medium | 3 | 15 | 2 / 13 / 0 | 203,801 / 7,693 / 203,801 | #49551 America/New_York | 1 events, 1 check days (shrunk) |
| SaveHeld \| preSetupHistory | unfiled (ruling) | medium | 3 | 6 | 3 / 3 / 0 | 86,653 / 1 / 86,653 | #58457 America/New_York | 3 events, 1 check days (shrunk) |
| SaveHeld \| refundToCard | MR-69 | medium | 3 | 6 | 2 / 4 / 0 | 53,712 / 18,146 / 53,712 | #17913 America/New_York | 3 events, 1 check days (shrunk) |
| SaveM \| partnerDuplicateTick | MR-18 | medium | 3 | 22 | 18 / 4 / 0 | 108,893 / 9,916 / 108,893 | #72834 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| cardSet | MR-28 | medium | 3 | 7 | 2 / 5 / 0 | 43,727 / 6,457 / 43,727 | #30911 America/New_York | 3 events, 1 check days (shrunk) |
| SaveNow \| lateTickLastMonth | MR-07 | medium | 3 | 15 | 2 / 13 / 0 | 203,801 / 7,693 / 203,801 | #49551 America/New_York | 1 events, 1 check days (shrunk) |
| SaveNow \| preSetupHistory | unfiled (ruling) | medium | 3 | 6 | 3 / 3 / 0 | 86,653 / 1 / 86,653 | #58457 America/New_York | 3 events, 1 check days (shrunk) |
| SaveNow \| refundToCard | MR-69 | medium | 3 | 6 | 2 / 4 / 0 | 53,712 / 18,146 / 53,712 | #17913 America/New_York | 3 events, 1 check days (shrunk) |
| Short \| balanceDeleted | unfiled | high | 3 | 8 | 0 / 8 / 0 | 504,280 / 18,838 / 504,280 | #44285 America/New_York | 4 events, 1 check days (shrunk) |
| Short \| lateTickLastMonth | MR-07 | critical | 3 | 28 | 15 / 13 / 0 | 44,389 / 6,061 / 44,389 | #14490 America/New_York | 4 events, 1 check days (shrunk) |
| A \| autoOnlyMonth | MR-14 | critical | 2 | 3 | 2 / 1 / 0 | 207,320 / 2,784 / 207,320 | #48584 America/New_York | 3 events, 1 check days (shrunk) |
| Ahead \| applePayReimport | unfiled | high | 2 | 6 | 6 / 0 / 0 | 9,646 / 4,514 / 9,646 | #46260 America/New_York | 3 events, 1 check days (shrunk) |
| Ahead \| migratedMidMonth | D20 | high | 2 | 4 | 4 / 0 / 0 | 4,276 / 4,276 / 4,276 | #41 America/New_York | 2 events, 1 check days (shrunk) |
| Ahead \| payRest | MR-08 | high | 2 | 3 | 0 / 3 / 0 | 45,656 / 45,656 / 45,656 | #69048 America/New_York | 1 events, 1 check days (shrunk) |
| B \| afterMonthEnd | D3 | medium | 2 | 2 | 0 / 2 / 0 | 99,818 / 63,780 / 99,818 | #12556 America/New_York | 2 events, 1 check days (shrunk) |
| C \| d19WrongAnswer | D19 | medium | 2 | 2 | 0 / 2 / 0 | 16,557 / 8,145 / 16,557 | #90478 America/New_York | 2 events, 1 check days (shrunk) |
| Due \| refundToCard | MR-69 | critical | 2 | 15 | 14 / 1 / 0 | 387,618 / 39,689 / 387,618 | #59084 America/New_York | 5 events, 1 check days (shrunk) |
| DueBeforeP \| refundToCard | MR-69 | critical | 2 | 15 | 14 / 1 / 0 | 387,618 / 39,689 / 387,618 | #59084 America/New_York | 5 events, 1 check days (shrunk) |
| Exp \| migratedMidMonth | D20 | medium | 2 | 5 | 4 / 1 / 0 | 176,314 / 176,314 / 176,314 | #48599 America/New_York | 8 events, 1 check days (shrunk) |
| Exp \| unlinkedPayment | MR-08 | medium | 2 | 9 | 8 / 1 / 0 | 224,104 / 139,620 / 224,104 | #69013 America/New_York | 1 events, 1 check days (shrunk) |
| L \| autoOnlyMonth | MR-14 | critical | 2 | 3 | 2 / 1 / 0 | 207,320 / 2,784 / 207,320 | #48584 America/New_York | 3 events, 1 check days (shrunk) |
| P \| cardRefundD21 | D21 | high | 2 | 3 | 0 / 0 / 3 | – / – / – | #75449 America/New_York | 3 events, 1 check days (shrunk) |
| P \| d19Yes | D19 | high | 2 | 4 | 0 / 0 / 4 | – / – / – | #25437 America/New_York | 4 events, 1 check days (shrunk) |
| P \| migratedMidMonth | D20 | high | 2 | 2 | 0 / 0 / 2 | – / – / – | #2762 America/New_York | 4 events, 1 check days (shrunk) |
| runOut \| afterMonthEnd | D3 | high | 2 | 3 | 0 / 3 / 0 | – / – / – | #63824 America/New_York | 1 events, 1 check days (shrunk) |
| runOut \| legacy | D3/§10 | high | 2 | 2 | 0 / 2 / 0 | – / – / – | #25971 America/New_York | 2 events, 1 check days (shrunk) |
| S \| earlyTickNextMonth | MR-30 | medium | 2 | 21 | 21 / 0 / 0 | 72,976 / 72,976 / 72,976 | #15135 America/New_York | 34 events, 1 check days (budget) |
| S \| preTrackingCard | ruling C1 | medium | 2 | 14 | 14 / 0 / 0 | 27,400 / 27,400 / 27,400 | #4265 America/New_York | 4 events, 1 check days (shrunk) |
| S \| refundToCard | MR-69 | medium | 2 | 27 | 21 / 6 / 0 | 199,566 / 18,146 / 199,566 | #76685 America/New_York | 3 events, 1 check days (shrunk) |
| SaveHeld \| earlyTickNextMonth | MR-30 | low | 2 | 7 | 0 / 7 / 0 | 35,125 / 24,325 / 35,125 | #90739 America/New_York | 3 events, 1 check days (shrunk) |
| SaveM \| applePayReimport | unfiled | medium | 2 | 6 | 6 / 0 / 0 | 78,297 / 78,297 / 78,297 | #6439 America/New_York | 5 events, 1 check days (shrunk) |
| SaveM \| d19No | D19 | low | 2 | 2 | 0 / 2 / 0 | 20,516 / 20,516 / 20,516 | #9697 America/New_York | 6 events, 1 check days (shrunk) |
| SaveNow \| earlyTickNextMonth | MR-30 | low | 2 | 7 | 0 / 7 / 0 | 35,125 / 24,325 / 35,125 | #90739 America/New_York | 3 events, 1 check days (shrunk) |
| Short \| earlyTickNextMonth | MR-30 | critical | 2 | 15 | 6 / 9 / 0 | 237,261 / 237,261 / 237,261 | #59842 America/New_York | 2 events, 1 check days (shrunk) |
| A \| savingWithoutIncome | MR-22 | medium | 1 | 2 | 0 / 2 / 0 | 116,423 / 116,423 / 116,423 | #71561 America/New_York | 1 events, 1 check days (shrunk) |
| Ahead \| cardSet | MR-28 | high | 1 | 4 | 4 / 0 / 0 | 4,612 / 2,490 / 4,612 | #37765 America/New_York | 2 events, 1 check days (shrunk) |
| Ahead \| incomeAhead | MR-67 | high | 1 | 3 | 3 / 0 / 0 | 3,772 / 1,886 / 3,772 | #19967 America/New_York | 2 events, 1 check days (shrunk) |
| Ahead \| semiMonthlyMerge | MR-47 | high | 1 | 6 | 6 / 0 / 0 | 1,695 / 1,355 / 1,695 | #95951 America/New_York | 1 events, 1 check days (shrunk) |
| B \| refundToCard | MR-69 | critical | 1 | 1 | 1 / 0 / 0 | 387,618 / 387,618 / 387,618 | #59084 America/New_York | 5 events, 1 check days (shrunk) |
| C \| preTrackingCard | ruling C1 | critical | 1 | 4 | 4 / 0 / 0 | 15,800 / 15,800 / 15,800 | #75624 America/New_York | 3 events, 1 check days (shrunk) |
| C \| refundToCard | MR-69 | medium | 1 | 22 | 0 / 22 / 0 | 3,888 / 2,650 / 3,888 | #13039 America/New_York | 2 events, 1 check days (shrunk) |
| C \| setSavings | MR-34 | medium | 1 | 1 | 0 / 1 / 0 | 14,103 / 14,103 / 14,103 | #30897 America/New_York | 4 events, 1 check days (shrunk) |
| cash \| balanceDayAutoItem | MR-01 | critical | 1 | 17 | 17 / 0 / 0 | 3,177 / 3,177 / 3,177 | #82872 America/New_York | 2 events, 1 check days (shrunk) |
| cash \| lateTickLastMonth | MR-07 | critical | 1 | 7 | 7 / 0 / 0 | 1,211 / 1,211 / 1,211 | #14490 America/New_York | 4 events, 1 check days (shrunk) |
| Due \| lateTickLastMonth | MR-07 | critical | 1 | 7 | 7 / 0 / 0 | 1,211 / 1,211 / 1,211 | #14490 America/New_York | 4 events, 1 check days (shrunk) |
| DueBeforeP \| lateTickLastMonth | MR-07 | critical | 1 | 7 | 7 / 0 / 0 | 1,211 / 1,211 / 1,211 | #14490 America/New_York | 4 events, 1 check days (shrunk) |
| Exp \| d7 | MR-25 | medium | 1 | 7 | 7 / 0 / 0 | 394,250 / 394,250 / 394,250 | #30945 America/New_York | 3 events, 1 check days (shrunk) |
| L \| balanceDeleted | unfiled | medium | 1 | 4 | 0 / 4 / 0 | 3,167 / 3,167 / 3,167 | #94802 America/New_York | 3 events, 1 check days (shrunk) |
| P \| d19WrongAnswer | D19 | high | 1 | 1 | 0 / 0 / 1 | – / – / – | #74071 America/New_York | 3 events, 1 check days (shrunk) |
| R \| cardExcess | MR-29 | critical | 1 | 4 | 4 / 0 / 0 | 39,039 / 39,039 / 39,039 | #65435 America/New_York | 12 events, 1 check days (shrunk) |
| Rcv \| cardSet | MR-28 | medium | 1 | 6 | 6 / 0 / 0 | 51,476 / 51,476 / 51,476 | #37765 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| refundToCard | MR-69 | medium | 1 | 7 | 7 / 0 / 0 | 37,644 / 37,644 / 37,644 | #53709 America/New_York | 3 events, 1 check days (shrunk) |
| S \| cardSet | MR-28 | medium | 1 | 4 | 4 / 0 / 0 | 131,182 / 131,182 / 131,182 | #31233 America/New_York | 3 events, 1 check days (shrunk) |
| SaveM \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 1 | 1 | 1 / 0 / 0 | 144,346 / 144,346 / 144,346 | #42847 America/New_York | 4 events, 1 check days (shrunk) |
| SaveM \| d19Unanswered | D19 | medium | 1 | 3 | 1 / 2 / 0 | 42,244 / 29,350 / 42,244 | #93400 America/New_York | 4 events, 1 check days (shrunk) |
| SaveM \| d19Yes | D19 | medium | 1 | 15 | 15 / 0 / 0 | 42,124 / 42,124 / 42,124 | #36805 America/New_York | 4 events, 1 check days (shrunk) |
| SaveM \| d7 | MR-25 | medium | 1 | 11 | 11 / 0 / 0 | 278,498 / 278,498 / 278,498 | #92857 America/New_York | 5 events, 1 check days (shrunk) |
| SaveM \| delete | unfiled | medium | 1 | 10 | 10 / 0 / 0 | 22,722 / 22,722 / 22,722 | #81854 America/New_York | 3 events, 1 check days (shrunk) |
| SaveM \| editTemplate | unfiled | low | 1 | 1 | 0 / 1 / 0 | 53,894 / 53,894 / 53,894 | #30619 America/New_York | 4 events, 1 check days (shrunk) |
| SaveM \| unlinkedPayment | MR-08 | medium | 1 | 11 | 11 / 0 / 0 | 38,068 / 38,068 / 38,068 | #87543 America/New_York | 4 events, 1 check days (shrunk) |
| Short \| autoOnlyMonth | MR-14 | critical | 1 | 1 | 1 / 0 / 0 | 9,859 / 9,859 / 9,859 | #31340 America/New_York | 2 events, 1 check days (shrunk) |
| Short \| savingWithoutIncome | MR-22 | high | 1 | 2 | 0 / 2 / 0 | 116,423 / 116,423 / 116,423 | #71561 America/New_York | 1 events, 1 check days (shrunk) |

#### P3 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| cardPayL | 318,559 | 110,000 | 34,147 | 13,451 | 0 / 34,147 / 0 | 0 / 13,451 | 7,003 | 703 | 7,003 |
| addThenDelete | 2,798,798 | 92,039 | 28 | 2 | 26 / 2 / 0 | 2 / 1 | 119,888 | 28,324 | 119,888 |
| balanceB | 617,211 | 99,235 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| cardPayToday | 90,810 | 40,623 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkH | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkM | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| entryOrder | 2,921,068 | 102,274 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| most | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| purchaseL | 318,559 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| tickL | 235,240 | 94,999 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| todayLeft | 1,483,431 | 109,563 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P3 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| cardPayL \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 13,451 | 34,147 | 0 / 34,147 / 0 | 7,003 / 703 / 7,003 | #68379 America/New_York | 0 events, 1 check days (shrunk) |
| addThenDelete \| d7 | MR-25 | critical | 1 | 18 | 18 / 0 / 0 | 28,324 / 11,263 / 28,324 | #43680 America/New_York | 6 events, 1 check days (shrunk) |
| addThenDelete \| migratedMidMonth | D20 | critical | 1 | 10 | 8 / 2 / 0 | 119,888 / 119,888 / 119,888 | #13558 America/New_York | 8 events, 1 check days (shrunk) |

#### P4 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| committed | 180,236 | 71,564 | 8 | 8 | 8 / 0 / 0 | 8 / 0 | 24,226 | 2,621 | 24,226 |
| B | 4,419,614 | 71,564 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P4 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| committed \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 3 | 3 | 3 / 0 / 0 | 2,621 / 2,621 / 2,621 | #76553 America/New_York | 1 events, 1 check days (shrunk) |
| committed \| d19WrongAnswer | D19 | critical | 1 | 1 | 1 / 0 / 0 | 981 / 981 / 981 | #90791 America/New_York | 2 events, 1 check days (shrunk) |
| committed \| d19Yes | D19 | critical | 1 | 1 | 1 / 0 / 0 | 5,802 / 5,802 / 5,802 | #14495 America/New_York | 1 events, 1 check days (shrunk) |
| committed \| d22Delete | D22 (MR-25) | critical | 1 | 1 | 1 / 0 / 0 | 4,219 / 4,219 / 4,219 | #10204 America/New_York | 3 events, 1 check days (shrunk) |
| committed \| incomeAhead | MR-67 | critical | 1 | 1 | 1 / 0 / 0 | 11,773 / 11,773 / 11,773 | #75378 America/New_York | 2 events, 1 check days (shrunk) |
| committed \| migratedMidMonth | D20 | critical | 1 | 1 | 1 / 0 / 0 | 24,226 / 24,226 / 24,226 | #44988 America/New_York | 0 events, 1 check days (shrunk) |

#### P5 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| noShortfall | 698,264 | 66,732 | 1,442 | 658 | 1,442 / 0 / 0 | 658 / 0 | 3,254,236 | 75,868 | 581,678 |
| todayPositive | 698,264 | 66,732 | 1,227 | 541 | 1,227 / 0 / 0 | 541 / 0 | 1,102,748 | 9,416 | 118,686 |

#### P5 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| noShortfall \| d22Delete | D22 (MR-25) | critical | 147 | 293 | 293 / 0 / 0 | 2,975,724 / 59,398 / 552,895 | #57414 America/New_York | 6 events, 1 check days (shrunk) |
| todayPositive \| d22Delete | D22 (MR-25) | critical | 111 | 238 | 238 / 0 / 0 | 401,965 / 8,252 / 95,138 | #50994 America/New_York | 7 events, 1 check days (shrunk) |
| noShortfall \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 103 | 207 | 207 / 0 / 0 | 2,529,131 / 57,366 / 458,809 | #52290 America/New_York | 3 events, 1 check days (shrunk) |
| noShortfall \| partnerDuplicateTick | MR-18 | critical | 98 | 216 | 216 / 0 / 0 | 3,137,492 / 75,707 / 401,531 | #82149 America/New_York | 5 events, 1 check days (shrunk) |
| noShortfall \| migratedMidMonth | D20 | critical | 90 | 290 | 290 / 0 / 0 | 3,254,236 / 142,447 / 641,837 | #8991 America/New_York | 4 events, 1 check days (shrunk) |
| todayPositive \| partnerDuplicateTick | MR-18 | critical | 84 | 191 | 191 / 0 / 0 | 446,286 / 9,060 / 99,397 | #82149 America/New_York | 5 events, 1 check days (shrunk) |
| todayPositive \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 83 | 167 | 167 / 0 / 0 | 213,295 / 7,649 / 81,429 | #52290 America/New_York | 3 events, 1 check days (shrunk) |
| todayPositive \| migratedMidMonth | D20 | critical | 80 | 261 | 261 / 0 / 0 | 483,847 / 13,642 / 121,165 | #60513 America/New_York | 2 events, 1 check days (shrunk) |
| noShortfall \| d19Setup | D19 | critical | 32 | 47 | 47 / 0 / 0 | 789,265 / 39,001 / 321,493 | #74780 America/New_York | 8 events, 1 check days (shrunk) |
| noShortfall \| d7 | MR-25 | critical | 27 | 54 | 54 / 0 / 0 | 746,842 / 123,939 / 456,617 | #94587 America/New_York | 4 events, 1 check days (shrunk) |
| todayPositive \| d7 | MR-25 | critical | 26 | 51 | 51 / 0 / 0 | 93,926 / 10,506 / 93,169 | #94587 America/New_York | 4 events, 1 check days (shrunk) |
| noShortfall \| d19No | D19 | critical | 24 | 39 | 39 / 0 / 0 | 342,150 / 33,010 / 178,003 | #80434 America/New_York | 13 events, 1 check days (shrunk) |
| todayPositive \| d19No | D19 | critical | 22 | 34 | 34 / 0 / 0 | 52,318 / 6,064 / 44,226 | #80434 America/New_York | 13 events, 1 check days (shrunk) |
| todayPositive \| d19Setup | D19 | critical | 22 | 33 | 33 / 0 / 0 | 261,146 / 9,159 / 220,067 | #74780 America/New_York | 8 events, 1 check days (shrunk) |
| noShortfall \| applePayReimport | unfiled | critical | 21 | 45 | 45 / 0 / 0 | 419,340 / 134,317 / 389,314 | #60327 America/New_York | 9 events, 1 check days (shrunk) |
| noShortfall \| d19Unanswered | D19 | critical | 20 | 45 | 45 / 0 / 0 | 830,341 / 152,371 / 830,341 | #21663 America/New_York | 2 events, 1 check days (shrunk) |
| noShortfall \| d19WrongAnswer | D19 | critical | 20 | 40 | 40 / 0 / 0 | 1,345,364 / 38,511 / 1,261,506 | #76728 America/New_York | 2 events, 1 check days (shrunk) |
| noShortfall \| d19Yes | D19 | critical | 19 | 24 | 24 / 0 / 0 | 219,202 / 28,778 / 200,177 | #72591 America/New_York | 6 events, 1 check days (shrunk) |
| noShortfall \| v1PhoneBalance | D20 (P-8) | critical | 18 | 58 | 58 / 0 / 0 | 2,407,354 / 130,050 / 1,740,881 | #17256 America/New_York | 2 events, 1 check days (shrunk) |
| todayPositive \| d19Unanswered | D19 | critical | 18 | 39 | 39 / 0 / 0 | 1,102,748 / 8,799 / 1,102,748 | #21663 America/New_York | 2 events, 1 check days (shrunk) |
| noShortfall \| cardRefundD21 | D21 | critical | 17 | 33 | 33 / 0 / 0 | 2,665,157 / 43,820 / 1,019,208 | #18032 America/New_York | 15 events, 1 check days (shrunk) |
| todayPositive \| d19WrongAnswer | D19 | critical | 17 | 37 | 37 / 0 / 0 | 170,430 / 10,344 / 129,396 | #76728 America/New_York | 2 events, 1 check days (shrunk) |
| todayPositive \| applePayReimport | unfiled | critical | 15 | 34 | 34 / 0 / 0 | 139,502 / 11,084 / 139,502 | #60327 America/New_York | 3 events, 1 check days (shrunk) |
| todayPositive \| cardRefundD21 | D21 | critical | 15 | 25 | 25 / 0 / 0 | 395,883 / 18,621 / 317,047 | #18032 America/New_York | 15 events, 1 check days (shrunk) |
| todayPositive \| v1PhoneBalance | D20 (P-8) | critical | 15 | 52 | 52 / 0 / 0 | 380,202 / 12,975 / 75,284 | #17256 America/New_York | 2 events, 1 check days (shrunk) |
| todayPositive \| d19Yes | D19 | critical | 14 | 19 | 19 / 0 / 0 | 90,277 / 5,907 / 90,277 | #72591 America/New_York | 6 events, 1 check days (shrunk) |
| noShortfall \| incomeAhead | MR-67 | critical | 8 | 16 | 16 / 0 / 0 | 372,444 / 7,129 / 372,444 | #17526 America/New_York | 3 events, 1 check days (shrunk) |
| noShortfall \| legacy | D3/§10 | critical | 8 | 21 | 21 / 0 / 0 | 501,002 / 79,292 / 474,529 | #46151 America/New_York | 2 events, 1 check days (shrunk) |
| todayPositive \| legacy | D3/§10 | critical | 8 | 21 | 21 / 0 / 0 | 141,735 / 4,753 / 86,167 | #46151 America/New_York | 2 events, 1 check days (shrunk) |
| todayPositive \| incomeAhead | MR-67 | critical | 6 | 13 | 13 / 0 / 0 | 21,515 / 7,247 / 21,515 | #5302 America/New_York | 3 events, 1 check days (shrunk) |
| noShortfall \| payRest | MR-08 | critical | 4 | 11 | 11 / 0 / 0 | 519,216 / 190,342 / 519,216 | #16107 America/New_York | 8 events, 1 check days (shrunk) |
| todayPositive \| payRest | MR-08 | critical | 4 | 11 | 11 / 0 / 0 | 28,697 / 8,145 / 28,697 | #16107 America/New_York | 8 events, 1 check days (shrunk) |
| noShortfall \| cardSet | MR-28 | critical | 1 | 1 | 1 / 0 / 0 | 14,170 / 14,170 / 14,170 | #93371 America/New_York | 19 events, 1 check days (shrunk) |
| noShortfall \| earlyTickNextMonth | MR-30 | critical | 1 | 2 | 2 / 0 / 0 | 62,146 / 37,851 / 62,146 | #90739 America/New_York | 8 events, 1 check days (shrunk) |
| todayPositive \| cardSet | MR-28 | critical | 1 | 1 | 1 / 0 / 0 | 602 / 602 / 602 | #93371 America/New_York | 19 events, 1 check days (shrunk) |

#### P6 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| applePay | 839,276 | 106,357 | 2 | 1 | 2 / 0 / 0 | 1 / 0 | 3,586 | 3,586 | 3,586 |
| partner | 839,276 | 106,357 | 2 | 1 | 2 / 0 / 0 | 1 / 0 | 3,586 | 3,586 | 3,586 |
| quickAdd | 839,276 | 106,357 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| receipt | 839,276 | 106,357 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P6 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| applePay \| entryMethod | unfiled | critical | 1 | 2 | 2 / 0 / 0 | 3,586 / 3,586 / 3,586 | #24514 America/New_York | 3 events, 1 check days (shrunk) |
| partner \| partnerOrder | MR-15 | critical | 1 | 2 | 2 / 0 / 0 | 3,586 / 3,586 / 3,586 | #24514 America/New_York | 3 events, 1 check days (shrunk) |

#### P7 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| dayD | 218,139 | 102,000 | 1,556 | 1,507 | 1,544 / 10 / 2 | 1,495 / 10 | 24,878,247 | 1 | 1 |
| after | 1,829,073 | 94,116 | 110 | 110 | 110 / 0 / 0 | 110 / 0 | 451,051 | 5,191 | 111,172 |
| before | 1,065,812 | 102,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| dragToday | 2,990,367 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| frozen | 484,450 | 79,605 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P7 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| dayD \| graphDraggedDay | D24 | critical | 1,507 | 1,556 | 1,544 / 10 / 2 | 24,878,247 / 1 / 1 | #38624 America/New_York | 0 events, 6 check days (shrunk) |
| after \| graphDraggedDay | D24 | critical | 110 | 110 | 110 / 0 / 0 | 451,051 / 5,191 / 111,172 | #57770 America/New_York | 1 events, 2 check days (shrunk) |

#### P8 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| verdict@most+1 | 116,848 | 67,567 | 2,598 | 2,360 | 2,598 / 0 / 0 | 2,360 / 0 | – | – | – |
| verdict@most | 116,677 | 67,469 | 2,385 | 2,243 | 0 / 2,385 / 0 | 0 / 2,243 | – | – | – |
| verdict@todayLeft+1 | 216,178 | 110,000 | 420 | 409 | 232 / 188 / 0 | 228 / 187 | – | – | – |
| verdict@todayLeft | 110,818 | 65,182 | 214 | 211 | 214 / 0 / 0 | 211 / 0 | – | – | – |

#### P8 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| verdict@most+1 \| d22Delete | D22 (MR-25) | critical | 468 | 492 | 492 / 0 / 0 | – / – / – | #76809 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@most+1 \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 439 | 483 | 483 / 0 / 0 | – / – / – | #2368 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most \| d22Delete | D22 (MR-25) | medium | 419 | 437 | 0 / 437 / 0 | – / – / – | #11915 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@most \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 389 | 404 | 0 / 404 / 0 | – / – / – | #68499 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most+1 \| partnerDuplicateTick | MR-18 | critical | 309 | 339 | 339 / 0 / 0 | – / – / – | #64049 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most \| partnerDuplicateTick | MR-18 | medium | 211 | 227 | 0 / 227 / 0 | – / – / – | #60193 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most \| d7 | MR-25 | medium | 175 | 193 | 0 / 193 / 0 | – / – / – | #18876 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most \| d19Setup | D19 | medium | 165 | 184 | 0 / 184 / 0 | – / – / – | #28688 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| d19Setup | D19 | critical | 164 | 181 | 181 / 0 / 0 | – / – / – | #62891 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most \| incomeAhead | MR-67 | medium | 144 | 157 | 0 / 157 / 0 | – / – / – | #66666 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@most+1 \| d19No | D19 | critical | 127 | 135 | 135 / 0 / 0 | – / – / – | #28529 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most \| applePayReimport | unfiled | medium | 121 | 125 | 0 / 125 / 0 | – / – / – | #17394 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@most+1 \| d19Yes | D19 | critical | 119 | 134 | 134 / 0 / 0 | – / – / – | #87600 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@most+1 \| d19Unanswered | D19 | critical | 117 | 124 | 124 / 0 / 0 | – / – / – | #13387 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most \| d19No | D19 | medium | 115 | 120 | 0 / 120 / 0 | – / – / – | #81552 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@most+1 \| legacy | D3/§10 | critical | 97 | 135 | 135 / 0 / 0 | – / – / – | #37706 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@most+1 \| applePayReimport | unfiled | critical | 86 | 93 | 93 / 0 / 0 | – / – / – | #84903 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@most \| d19Unanswered | D19 | medium | 83 | 87 | 0 / 87 / 0 | – / – / – | #19382 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@most+1 \| cardRefundD21 | D21 | critical | 83 | 91 | 91 / 0 / 0 | – / – / – | #5177 America/New_York | 11 events, 1 check days (shrunk) |
| verdict@most \| d19Yes | D19 | medium | 80 | 83 | 0 / 83 / 0 | – / – / – | #48709 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most+1 \| d7 | MR-25 | critical | 80 | 87 | 87 / 0 / 0 | – / – / – | #2215 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d22Delete | D22 (MR-25) | critical | 76 | 76 | 42 / 34 / 0 | – / – / – | #75503 America/New_York | 6 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 74 | 74 | 34 / 40 / 0 | – / – / – | #71199 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most \| cardRefundD21 | D21 | medium | 71 | 73 | 0 / 73 / 0 | – / – / – | #64869 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most+1 \| migratedMidMonth | D20 | critical | 69 | 71 | 71 / 0 / 0 | – / – / – | #46151 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most \| d19WrongAnswer | D19 | medium | 62 | 72 | 0 / 72 / 0 | – / – / – | #27046 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| incomeAhead | MR-67 | critical | 59 | 65 | 65 / 0 / 0 | – / – / – | #76137 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| d19WrongAnswer | D19 | critical | 55 | 59 | 59 / 0 / 0 | – / – / – | #98151 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| partnerDuplicateTick | MR-18 | critical | 53 | 56 | 38 / 18 / 0 | – / – / – | #11758 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most \| migratedMidMonth | D20 | medium | 51 | 52 | 0 / 52 / 0 | – / – / – | #76621 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| migratedMidMonth | D20 | critical | 43 | 44 | 27 / 17 / 0 | – / – / – | #76621 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@todayLeft \| d22Delete | D22 (MR-25) | critical | 41 | 41 | 41 / 0 / 0 | – / – / – | #75503 America/New_York | 6 events, 1 check days (shrunk) |
| verdict@todayLeft \| partnerDuplicateTick | MR-18 | critical | 37 | 37 | 37 / 0 / 0 | – / – / – | #11758 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@todayLeft \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 33 | 33 | 33 / 0 / 0 | – / – / – | #81381 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| v1PhoneBalance | D20 (P-8) | critical | 32 | 32 | 32 / 0 / 0 | – / – / – | #62915 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most \| v1PhoneBalance | D20 (P-8) | medium | 28 | 29 | 0 / 29 / 0 | – / – / – | #25904 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@todayLeft \| migratedMidMonth | D20 | critical | 27 | 28 | 28 / 0 / 0 | – / – / – | #98448 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d7 | MR-25 | critical | 25 | 26 | 12 / 14 / 0 | – / – / – | #8907 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most \| legacy | D3/§10 | medium | 21 | 23 | 0 / 23 / 0 | – / – / – | #15511 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| applePayReimport | unfiled | critical | 20 | 22 | 14 / 8 / 0 | – / – / – | #36709 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| incomeAhead | MR-67 | critical | 19 | 19 | 4 / 15 / 0 | – / – / – | #53717 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@most \| delete | unfiled | medium | 18 | 18 | 0 / 18 / 0 | – / – / – | #16342 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most \| afford | MR-40 | medium | 17 | 18 | 0 / 18 / 0 | – / – / – | #93376 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@most \| unlinkedPayment | MR-08 | medium | 17 | 18 | 0 / 18 / 0 | – / – / – | #76481 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| v1PhoneBalance | D20 (P-8) | critical | 17 | 18 | 11 / 7 / 0 | – / – / – | #17256 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most \| payRest | MR-08 | medium | 16 | 17 | 0 / 17 / 0 | – / – / – | #7332 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most \| setSavings | MR-34 | medium | 16 | 18 | 0 / 18 / 0 | – / – / – | #13414 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d19Setup | D19 | critical | 16 | 16 | 8 / 8 / 0 | – / – / – | #79551 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most \| takeout | MR-12 | medium | 13 | 19 | 0 / 19 / 0 | – / – / – | #46474 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| payRest | MR-08 | critical | 12 | 15 | 15 / 0 / 0 | – / – / – | #74262 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most+1 \| unlinkedPayment | MR-08 | critical | 12 | 16 | 16 / 0 / 0 | – / – / – | #3455 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d19No | D19 | critical | 12 | 12 | 5 / 7 / 0 | – / – / – | #99594 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d19Unanswered | D19 | critical | 12 | 12 | 9 / 3 / 0 | – / – / – | #19382 America/New_York | 6 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d19WrongAnswer | D19 | critical | 11 | 11 | 6 / 5 / 0 | – / – / – | #40744 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@todayLeft \| applePayReimport | unfiled | critical | 10 | 10 | 10 / 0 / 0 | – / – / – | #53210 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| legacy | D3/§10 | critical | 10 | 12 | 12 / 0 / 0 | – / – / – | #76281 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@todayLeft \| d7 | MR-25 | critical | 9 | 10 | 10 / 0 / 0 | – / – / – | #94587 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@todayLeft \| v1PhoneBalance | D20 (P-8) | critical | 9 | 9 | 9 / 0 / 0 | – / – / – | #17256 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@todayLeft \| d19Setup | D19 | critical | 8 | 8 | 8 / 0 / 0 | – / – / – | #83118 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@todayLeft \| legacy | D3/§10 | critical | 8 | 9 | 9 / 0 / 0 | – / – / – | #76281 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@most+1 \| balanceDayAutoItem | MR-01 | critical | 7 | 8 | 8 / 0 / 0 | – / – / – | #57309 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| setSavings | MR-34 | critical | 7 | 10 | 10 / 0 / 0 | – / – / – | #22480 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@todayLeft \| d19Unanswered | D19 | critical | 7 | 7 | 7 / 0 / 0 | – / – / – | #94250 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| cardRefundD21 | D21 | critical | 6 | 6 | 5 / 1 / 0 | – / – / – | #18032 America/New_York | 15 events, 1 check days (shrunk) |
| verdict@most+1 \| takeout | MR-12 | critical | 5 | 6 | 6 / 0 / 0 | – / – / – | #93619 America/New_York | 6 events, 1 check days (shrunk) |
| verdict@todayLeft \| cardRefundD21 | D21 | critical | 5 | 5 | 5 / 0 / 0 | – / – / – | #18032 America/New_York | 15 events, 1 check days (shrunk) |
| verdict@todayLeft \| d19WrongAnswer | D19 | critical | 5 | 5 | 5 / 0 / 0 | – / – / – | #41122 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@todayLeft \| incomeAhead | MR-67 | critical | 5 | 5 | 5 / 0 / 0 | – / – / – | #91808 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| payRest | MR-08 | critical | 5 | 6 | 3 / 3 / 0 | – / – / – | #16107 America/New_York | 6 events, 1 check days (shrunk) |
| verdict@most \| cardSet | MR-28 | medium | 4 | 4 | 0 / 4 / 0 | – / – / – | #16712 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| delete | unfiled | critical | 4 | 8 | 8 / 0 / 0 | – / – / – | #67754 America/New_York | 5 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d19Yes | D19 | critical | 4 | 4 | 1 / 3 / 0 | – / – / – | #41710 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most \| autoOnlyMonth | MR-14 | medium | 3 | 3 | 0 / 3 / 0 | – / – / – | #59565 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| cardSet | MR-28 | critical | 3 | 5 | 5 / 0 / 0 | – / – / – | #63825 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@todayLeft \| d19No | D19 | critical | 3 | 3 | 3 / 0 / 0 | – / – / – | #56364 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most \| balanceDeleted | unfiled | medium | 2 | 2 | 0 / 2 / 0 | – / – / – | #15739 America/New_York | 5 events, 1 check days (shrunk) |
| verdict@most+1 \| afford | MR-40 | critical | 2 | 3 | 3 / 0 / 0 | – / – / – | #40342 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@todayLeft \| payRest | MR-08 | critical | 2 | 2 | 2 / 0 / 0 | – / – / – | #16107 America/New_York | 6 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| afford | MR-40 | medium | 2 | 2 | 0 / 2 / 0 | – / – / – | #93376 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| unlinkedPayment | MR-08 | medium | 2 | 2 | 0 / 2 / 0 | – / – / – | #76481 America/New_York | 23 events, 1 check days (shrunk) |
| verdict@most \| balanceDayAutoItem | MR-01 | medium | 1 | 1 | 0 / 1 / 0 | – / – / – | #16039 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most \| earlyTickNextMonth | MR-30 | medium | 1 | 1 | 0 / 1 / 0 | – / – / – | #42120 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@most+1 \| autoOnlyMonth | MR-14 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #31340 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| earlyTickNextMonth | MR-30 | critical | 1 | 2 | 2 / 0 / 0 | – / – / – | #90739 America/New_York | 10 events, 1 check days (shrunk) |
| verdict@most+1 \| lateTickLastMonth | MR-07 | critical | 1 | 2 | 2 / 0 / 0 | – / – / – | #23447 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| refundToCard | MR-69 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #31201 America/New_York | 5 events, 1 check days (shrunk) |
| verdict@todayLeft \| cardSet | MR-28 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #93371 America/New_York | 17 events, 1 check days (budget) |
| verdict@todayLeft \| d19Yes | D19 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #43813 America/New_York | 18 events, 1 check days (budget) |
| verdict@todayLeft+1 \| autoOnlyMonth | MR-14 | medium | 1 | 1 | 0 / 1 / 0 | – / – / – | #59565 America/New_York | 6 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| cardSet | MR-28 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #93371 America/New_York | 17 events, 1 check days (budget) |

#### P9 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| history | 49,404 | 16,468 | 5,047 | 2,932 | 2,328 / 2,719 / 0 | 1,992 / 2,190 | 5,923,139 | 21,322 | 624,555 |
| entries | 16,468 | 16,468 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| idempotent | 16,468 | 16,468 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| interrupted | 32,936 | 16,468 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| model | 25,603 | 19,496 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| rerun | 25,603 | 19,496 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| rerunNumbers | 25,603 | 19,496 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| version | 58,539 | 23,708 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P9 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| history \| migration | D20 | critical | 2,932 | 5,047 | 2,328 / 2,719 / 0 | 5,923,139 / 21,322 / 624,555 | #50372 America/New_York | 1 events, 1 check days (shrunk) |

#### P10 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| delta | 3,753,651 | 75,810 | 19,252 | 8,551 | 12,728 / 6,524 / 0 | 7,689 / 1,868 | 9,896,241 | 20,434 | 537,091 |
| B | 24,964 | 22,568 | 14 | 14 | 14 / 0 / 0 | 14 / 0 | 1,293,786 | 436,061 | 1,293,786 |
| modelB | 24,964 | 22,568 | 14 | 14 | 0 / 0 / 14 | 0 / 0 | 1,293,786 | 436,061 | 1,293,786 |

#### P10 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| delta \| d22Add | D22 (MR-25) | critical | 8,478 | 18,905 | 12,600 / 6,305 / 0 | 9,896,241 / 20,844 / 548,232 | #87193 America/New_York | 2 events, 1 check days (shrunk) |
| delta \| d22Delete | D22 (MR-25) | critical | 73 | 347 | 128 / 219 / 0 | 518,864 / 6,440 / 230,187 | #37618 America/New_York | 4 events, 1 check days (shrunk) |
| B \| d22Delete | D22 (MR-25) | critical | 14 | 14 | 14 / 0 / 0 | 1,293,786 / 436,061 / 1,293,786 | #50770 America/New_York | 3 events, 1 check days (shrunk) |
| modelB \| d22DeleteModel | D22 (MR-25) | medium | 14 | 14 | 0 / 0 / 14 | 1,293,786 / 436,061 / 1,293,786 | #50770 America/New_York | 3 events, 1 check days (shrunk) |

#### P11 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| B | 53,726 | 36,319 | 8 | 8 | 6 / 2 / 0 | 6 / 2 | 402,291 | 45,520 | 402,291 |
| modelB | 53,726 | 36,319 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P11 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| B \| d19:billNo | D19 | critical | 5 | 5 | 5 / 0 / 0 | 402,291 / 284,337 / 402,291 | #5391 America/New_York | 4 events, 1 check days (shrunk) |
| B \| d19:payNo | D19 | medium | 2 | 2 | 0 / 2 / 0 | 52,791 / 39,864 / 52,791 | #41702 America/New_York | 10 events, 1 check days (shrunk) |
| B \| d19:billUnanswered | D19 | critical | 1 | 1 | 1 / 0 / 0 | 45,520 / 45,520 / 45,520 | #88620 America/New_York | 6 events, 1 check days (shrunk) |


---

### Run B (freeze 008f20c6…) seed 762764649: 25,000 (#0–24999) in America/New_York + 25,000 (#25000–49999) in Pacific/Auckland + 25,000 (#50000–74999) in Pacific/Honolulu + 25,000 (#75000–99999) in UTC

| Zone | Scenarios | Wall s | ms/scenario/core | Threads | Chunks computed/resumed | Shrinks computed/resumed | Errors |
|---|---|---|---|---|---|---|---|
| America/New_York | 25,000 | 4,008 | 1,530 | 10 | 30/0 | 542/0 | 0 |
| Pacific/Auckland | 25,000 | 4,108 | 1,567 | 10 | 30/0 | 546/0 | 0 |
| Pacific/Honolulu | 25,000 | 3,724 | 1,447 | 10 | 30/0 | 548/0 | 0 |
| UTC | 25,000 | 3,794 | 1,459 | 10 | 30/0 | 532/0 | 0 |

| Property | Scenarios | Evaluated | Pass | Fail | Skip (reason: n) | Checks made | Failed checks | Over / under / neither (checks) |
|---|---|---|---|---|---|---|---|---|
| P1 | 100,000 | 100,000 | 100,000 | **0** | 0 | 12,440,475 | 0 | 0 / 0 / 0 |
| P2 | 100,000 | 100,000 | 78,901 | **21,099** | 0 | 30,410,050 | 553,316 | 300,737 / 252,376 / 203 |
| P3 | 100,000 | 100,000 | 87,573 | **12,427** | 0 | 12,122,918 | 31,561 | 12 / 31,549 / 0 |
| P4 | 100,000 | 64,986 | 64,983 | **3** | 35,014 (infeasible budget: 34,894; model's A < 0 at setup: not fundable before any spending: 120) | 4,172,656 | 3 | 3 / 0 / 0 |
| P5 | 100,000 | 100,000 | 99,433 | **567** | 0 | 1,267,582 | 2,373 | 2,373 / 0 / 0 |
| P6 | 100,000 | 98,556 | 98,552 | **4** | 1,444 (no purchase to vary: 1,444) | 3,052,656 | 30 | 30 / 0 / 0 |
| P7 | 100,000 | 100,000 | 98,483 | **1,517** | 0 | 5,996,585 | 1,566 | 1,559 / 7 / 0 |
| P8 | 100,000 | 100,000 | 95,905 | **4,095** | 0 | 509,823 | 4,985 | 2,633 / 2,352 / 0 |
| P9 | 100,000 | 21,530 | 18,918 | **2,612** | 78,470 (no migration and no migration run in this scenario (a new budget never rerun): 78,470) | 228,174 | 4,485 | 2,069 / 2,416 / 0 |
| P10 | 100,000 | 68,838 | 61,318 | **7,520** | 31,162 (every change dated before a balance shares its minute with another entry: 38; no entry added, edited or deleted after a version-2 balance for a moment before it: 31,124) | 3,430,329 | 17,056 | 11,220 / 5,823 / 13 |
| P11 | 100,000 | 33,090 | 33,084 | **6** | 66,910 (every later tick of a same-day item shares its minute with another entry: 55; no pay or bill due on a version-2 balance's day is ticked later: 66,855) | 97,460 | 6 | 2 / 4 / 0 |
| **All** | | | | | | 73,728,708 | 615,381 | 320,638 / 294,527 / 216 |

#### P1 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| A | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkH | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkL | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkM | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| integers | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| most | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| SaveHeld | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| Short | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| sixIdentity | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P2 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| cash | 1,382,275 | 100,000 | 80,596 | 16,342 | 41,283 / 39,313 / 0 | 8,750 / 9,653 | 10,392,788 | 16,088 | 403,725 |
| A | 1,382,275 | 100,000 | 78,946 | 15,546 | 39,794 / 39,152 / 0 | 7,805 / 9,625 | 10,392,788 | 16,249 | 406,703 |
| L | 1,382,275 | 100,000 | 78,254 | 14,562 | 42,987 / 35,267 / 0 | 8,098 / 8,182 | 10,392,788 | 18,299 | 467,202 |
| B | 1,382,275 | 100,000 | 33,452 | 11,104 | 10,294 / 23,158 / 0 | 3,955 / 7,891 | 10,392,788 | 18,556 | 564,860 |
| R | 1,382,275 | 100,000 | 75,005 | 10,725 | 42,943 / 32,062 / 0 | 6,579 / 4,821 | 15,388,749 | 26,454 | 702,532 |
| Short | 1,382,275 | 100,000 | 42,651 | 9,270 | 20,313 / 22,338 / 0 | 4,414 / 5,862 | 7,389,395 | 18,286 | 435,228 |
| most | 1,382,275 | 100,000 | 38,312 | 8,992 | 20,612 / 17,700 / 0 | 4,713 / 5,166 | 10,392,788 | 15,243 | 340,727 |
| Rcv | 1,382,275 | 100,000 | 19,563 | 5,284 | 13,118 / 6,445 / 0 | 3,004 / 2,384 | 10,496,921 | 173,442 | 1,366,014 |
| S | 1,382,275 | 100,000 | 37,098 | 4,145 | 18,261 / 18,837 / 0 | 2,285 / 2,277 | 8,344,636 | 25,555 | 440,967 |
| DueBeforeP | 1,382,275 | 100,000 | 16,005 | 3,129 | 14,199 / 1,806 / 0 | 2,147 / 1,011 | 9,723,494 | 6,492 | 100,568 |
| Due | 1,382,275 | 100,000 | 15,917 | 3,101 | 14,143 / 1,774 / 0 | 2,084 / 1,045 | 6,911,767 | 6,492 | 100,568 |
| runOut | 1,382,275 | 100,000 | 7,031 | 3,006 | 2,886 / 4,145 / 0 | 1,247 / 1,965 | – | – | – |
| SaveHeld | 1,382,275 | 100,000 | 8,555 | 2,969 | 3,993 / 4,562 / 0 | 1,587 / 1,618 | 1,280,984 | 10,493 | 116,443 |
| SaveNow | 1,382,275 | 100,000 | 8,283 | 2,913 | 3,797 / 4,486 / 0 | 1,523 / 1,566 | 1,280,984 | 10,431 | 117,200 |
| Exp | 1,382,275 | 100,000 | 6,162 | 2,362 | 6,101 / 61 / 0 | 2,334 / 40 | 8,177,829 | 78,790 | 1,026,905 |
| C | 1,382,275 | 100,000 | 6,106 | 1,202 | 5,172 / 934 / 0 | 822 / 398 | 3,485,639 | 11,110 | 251,046 |
| Ahead | 1,382,275 | 100,000 | 970 | 480 | 730 / 240 / 0 | 330 / 157 | 7,686,734 | 4,587 | 233,975 |
| P | 1,382,275 | 100,000 | 105 | 66 | 0 / 0 / 105 | 0 / 0 | – | – | – |
| H | 1,382,275 | 100,000 | 98 | 58 | 0 / 0 / 98 | 0 / 0 | – | – | – |
| SaveM | 1,382,275 | 100,000 | 207 | 27 | 111 / 96 / 0 | 18 / 13 | 1,157,679 | 72,551 | 275,825 |
| LB | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| U | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P2 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| cash \| horizonD23 | D23 (class H) | critical | 8,193 | 41,995 | 19,913 / 22,082 / 0 | 10,392,788 / 19,229 / 476,338 | #71830 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| A \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 2,668 | 12,767 | 6,780 / 5,987 / 0 | 4,073,519 / 15,771 / 341,541 | #71925 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| A \| d22Delete | D22 (MR-25) | critical | 2,656 | 12,118 | 6,394 / 5,724 / 0 | 10,392,788 / 14,402 / 398,518 | #56095 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| L \| d22Delete | D22 (MR-25) | critical | 2,562 | 12,324 | 6,743 / 5,581 / 0 | 10,392,788 / 15,813 / 445,279 | #56095 Pacific/Honolulu | 5 events, 1 check days (shrunk) |
| L \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 2,452 | 12,824 | 7,343 / 5,481 / 0 | 4,073,519 / 16,986 / 387,020 | #71925 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| R \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 1,965 | 14,180 | 8,232 / 5,948 / 0 | 8,523,207 / 24,191 / 650,444 | #55524 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| A \| partnerDuplicateTick | MR-18 | critical | 1,891 | 9,938 | 5,267 / 4,671 / 0 | 7,389,395 / 18,465 / 520,182 | #38932 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| B \| d22Delete | D22 (MR-25) | critical | 1,864 | 5,400 | 1,566 / 3,834 / 0 | 10,392,788 / 16,316 / 563,193 | #36477 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| R \| d22Delete | D22 (MR-25) | critical | 1,844 | 11,942 | 6,751 / 5,191 / 0 | 8,091,764 / 26,454 / 714,117 | #87867 UTC | 3 events, 1 check days (shrunk) |
| B \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 1,765 | 4,897 | 1,380 / 3,517 / 0 | 4,174,281 / 28,010 / 546,757 | #25560 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| runOut \| horizonD23 | D23 (class H) | critical | 1,747 | 4,473 | 1,847 / 2,626 / 0 | – / – / – | #62813 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| Short \| d22Delete | D22 (MR-25) | critical | 1,728 | 7,186 | 3,632 / 3,554 / 0 | 6,229,192 / 15,267 / 426,808 | #56095 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| L \| partnerDuplicateTick | MR-18 | critical | 1,689 | 9,261 | 5,273 / 3,988 / 0 | 7,389,395 / 20,065 / 528,317 | #38932 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| cash \| d22Delete | D22 (MR-25) | critical | 1,660 | 6,962 | 4,059 / 2,903 / 0 | 5,748,175 / 12,352 / 373,640 | #56095 Pacific/Honolulu | 5 events, 1 check days (shrunk) |
| Short \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 1,626 | 6,749 | 3,401 / 3,348 / 0 | 4,073,519 / 18,478 / 409,501 | #71925 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| most \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 1,546 | 6,551 | 3,643 / 2,908 / 0 | 3,581,415 / 14,487 / 259,645 | #14967 America/New_York | 2 events, 1 check days (shrunk) |
| B \| partnerDuplicateTick | MR-18 | critical | 1,541 | 5,123 | 2,419 / 2,704 / 0 | 7,389,395 / 15,701 / 639,969 | #38932 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| cash \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 1,506 | 6,743 | 3,619 / 3,124 / 0 | 4,073,519 / 14,078 / 295,407 | #25560 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| most \| d22Delete | D22 (MR-25) | critical | 1,495 | 5,829 | 3,181 / 2,648 / 0 | 10,392,788 / 14,580 / 342,863 | #36477 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| cash \| d19Setup | D19 | critical | 1,220 | 5,790 | 3,020 / 2,770 / 0 | 4,717,619 / 10,677 / 262,328 | #7870 America/New_York | 1 events, 1 check days (shrunk) |
| most \| partnerDuplicateTick | MR-18 | critical | 1,151 | 4,932 | 2,920 / 2,012 / 0 | 6,199,926 / 16,837 / 482,235 | #38932 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| R \| partnerDuplicateTick | MR-18 | critical | 1,143 | 8,480 | 4,852 / 3,628 / 0 | 4,735,116 / 24,825 / 850,682 | #26395 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| A \| d19Setup | D19 | critical | 1,116 | 5,578 | 2,841 / 2,737 / 0 | 4,717,619 / 10,677 / 265,444 | #7870 America/New_York | 1 events, 1 check days (shrunk) |
| Short \| partnerDuplicateTick | MR-18 | critical | 1,082 | 5,209 | 2,479 / 2,730 / 0 | 7,389,395 / 22,040 / 479,725 | #85322 UTC | 2 events, 1 check days (shrunk) |
| L \| d19Setup | D19 | critical | 1,039 | 5,336 | 2,756 / 2,580 / 0 | 4,717,619 / 11,374 / 270,408 | #92929 UTC | 2 events, 1 check days (shrunk) |
| R \| d19Setup | D19 | critical | 995 | 6,850 | 4,466 / 2,384 / 0 | 8,918,413 / 21,789 / 542,276 | #2836 America/New_York | 1 events, 1 check days (shrunk) |
| A \| incomeAhead | MR-67 | critical | 943 | 4,444 | 1,482 / 2,962 / 0 | 2,698,634 / 21,142 / 449,349 | #97255 UTC | 1 events, 1 check days (shrunk) |
| A \| d7 | MR-25 | critical | 880 | 4,982 | 1,818 / 3,164 / 0 | 2,715,837 / 22,885 / 526,010 | #97944 UTC | 2 events, 1 check days (shrunk) |
| Rcv \| partnerDuplicateTick | MR-18 | medium | 875 | 3,044 | 2,466 / 578 / 0 | 6,199,926 / 163,044 / 1,237,938 | #38932 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| cash \| d19No | D19 | critical | 867 | 4,211 | 2,422 / 1,789 / 0 | 9,405,469 / 12,315 / 349,601 | #82504 UTC | 2 events, 1 check days (shrunk) |
| L \| d7 | MR-25 | critical | 844 | 4,870 | 1,810 / 3,060 / 0 | 2,715,837 / 22,328 / 570,927 | #97944 UTC | 2 events, 1 check days (shrunk) |
| B \| incomeAhead | MR-67 | critical | 835 | 2,540 | 505 / 2,035 / 0 | 2,698,634 / 25,204 / 511,879 | #97255 UTC | 1 events, 1 check days (shrunk) |
| L \| legacy | D3/§10 | critical | 806 | 4,303 | 3,229 / 1,074 / 0 | 8,344,636 / 92,697 / 1,164,177 | #71463 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| A \| d19No | D19 | critical | 797 | 4,109 | 2,332 / 1,777 / 0 | 9,405,469 / 12,315 / 336,244 | #82504 UTC | 3 events, 1 check days (shrunk) |
| R \| d19No | D19 | critical | 763 | 5,164 | 3,159 / 2,005 / 0 | 8,949,431 / 24,583 / 732,166 | #61026 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| B \| d19Setup | D19 | critical | 761 | 2,135 | 743 / 1,392 / 0 | 4,717,619 / 12,434 / 460,836 | #92929 UTC | 2 events, 1 check days (shrunk) |
| L \| d19No | D19 | critical | 760 | 4,035 | 2,318 / 1,717 / 0 | 9,405,469 / 13,312 / 378,104 | #82504 UTC | 3 events, 1 check days (shrunk) |
| A \| applePayReimport | unfiled | critical | 739 | 4,135 | 1,855 / 2,280 / 0 | 3,356,371 / 18,382 / 530,700 | #40980 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| C \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 726 | 3,899 | 3,295 / 604 / 0 | 3,485,639 / 10,792 / 251,046 | #71925 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| B \| d7 | MR-25 | critical | 724 | 2,595 | 475 / 2,120 / 0 | 2,715,837 / 18,800 / 660,673 | #97944 UTC | 2 events, 1 check days (shrunk) |
| Rcv \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 721 | 2,685 | 2,190 / 495 / 0 | 4,728,233 / 167,285 / 1,263,128 | #14967 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| incomeAhead | MR-67 | medium | 712 | 1,863 | 327 / 1,536 / 0 | 9,925,321 / 34,492 / 703,466 | #97255 UTC | 1 events, 1 check days (shrunk) |
| DueBeforeP \| d22Delete | D22 (MR-25) | critical | 699 | 3,296 | 2,878 / 418 / 0 | 6,229,192 / 6,465 / 119,836 | #56095 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| S \| d22Delete | D22 (MR-25) | medium | 697 | 5,646 | 2,939 / 2,707 / 0 | 5,748,175 / 24,482 / 445,279 | #36477 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Due \| d22Delete | D22 (MR-25) | critical | 693 | 3,286 | 2,868 / 418 / 0 | 6,229,192 / 6,629 / 119,836 | #56095 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| Rcv \| d22Delete | D22 (MR-25) | medium | 674 | 2,504 | 2,020 / 484 / 0 | 10,496,921 / 191,665 / 2,064,285 | #62319 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| cash \| d19Unanswered | D19 | critical | 670 | 2,861 | 1,621 / 1,240 / 0 | 5,806,766 / 11,869 / 325,754 | #49679 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| most \| d19Setup | D19 | critical | 667 | 2,957 | 1,480 / 1,477 / 0 | 4,717,619 / 10,958 / 261,265 | #7870 America/New_York | 1 events, 1 check days (shrunk) |
| Exp \| incomeAhead | MR-67 | medium | 666 | 1,543 | 1,543 / 0 / 0 | 2,698,634 / 26,069 / 414,251 | #97255 UTC | 1 events, 1 check days (shrunk) |
| cash \| d19Yes | D19 | critical | 665 | 3,177 | 1,833 / 1,344 / 0 | 1,945,813 / 10,473 / 208,874 | #58879 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| Rcv \| legacy | D3/§10 | medium | 651 | 2,408 | 191 / 2,217 / 0 | 8,177,829 / 199,019 / 1,472,472 | #71463 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| Exp \| legacy | D3/§10 | medium | 644 | 2,222 | 2,222 / 0 / 0 | 8,177,829 / 205,349 / 1,445,826 | #71463 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| S \| migratedMidMonth | D20 | medium | 635 | 5,870 | 3,141 / 2,729 / 0 | 8,344,636 / 25,143 / 567,453 | #48425 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| A \| d19Yes | D19 | critical | 617 | 3,066 | 1,735 / 1,331 / 0 | 1,762,157 / 10,428 / 207,119 | #58879 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| L \| applePayReimport | unfiled | critical | 613 | 3,735 | 1,905 / 1,830 / 0 | 3,081,533 / 18,428 / 507,171 | #40980 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| A \| d19Unanswered | D19 | critical | 611 | 2,783 | 1,533 / 1,250 / 0 | 4,471,611 / 12,299 / 325,754 | #49679 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Short \| migratedMidMonth | D20 | critical | 609 | 3,561 | 1,778 / 1,783 / 0 | 5,326,656 / 24,570 / 474,612 | #97687 UTC | 2 events, 1 check days (shrunk) |
| L \| d19Yes | D19 | critical | 596 | 3,028 | 1,766 / 1,262 / 0 | 1,762,157 / 11,484 / 263,264 | #19248 America/New_York | 3 events, 1 check days (shrunk) |
| S \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 586 | 4,962 | 2,412 / 2,550 / 0 | 3,842,084 / 23,986 / 348,745 | #42972 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| A \| migratedMidMonth | D20 | critical | 584 | 3,869 | 2,079 / 1,790 / 0 | 10,364,664 / 24,470 / 495,154 | #65501 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| L \| migratedMidMonth | D20 | critical | 583 | 3,786 | 2,088 / 1,698 / 0 | 10,364,664 / 24,191 / 575,657 | #65501 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| L \| d19Unanswered | D19 | critical | 574 | 2,702 | 1,518 / 1,184 / 0 | 4,471,611 / 13,356 / 401,206 | #49679 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Short \| incomeAhead | MR-67 | critical | 571 | 2,572 | 779 / 1,793 / 0 | 2,698,634 / 28,595 / 542,197 | #29461 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| Short \| d19Setup | D19 | critical | 570 | 2,610 | 1,342 / 1,268 / 0 | 2,476,171 / 11,125 / 270,408 | #92929 UTC | 2 events, 1 check days (shrunk) |
| most \| d7 | MR-25 | critical | 557 | 2,499 | 969 / 1,530 / 0 | 2,133,701 / 19,040 / 347,062 | #97944 UTC | 2 events, 1 check days (shrunk) |
| B \| d19No | D19 | critical | 554 | 1,489 | 481 / 1,008 / 0 | 9,405,469 / 14,083 / 674,081 | #82504 UTC | 2 events, 1 check days (shrunk) |
| B \| applePayReimport | unfiled | critical | 549 | 1,891 | 509 / 1,382 / 0 | 3,356,371 / 19,439 / 808,669 | #40980 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| R \| d19Unanswered | D19 | critical | 539 | 3,426 | 2,088 / 1,338 / 0 | 5,342,273 / 22,075 / 641,053 | #95611 UTC | 3 events, 1 check days (shrunk) |
| R \| d7 | MR-25 | critical | 537 | 3,900 | 2,156 / 1,744 / 0 | 5,309,032 / 25,044 / 701,178 | #15528 America/New_York | 2 events, 1 check days (shrunk) |
| A \| cardRefundD21 | D21 | critical | 524 | 2,694 | 1,206 / 1,488 / 0 | 8,878,097 / 19,065 / 562,283 | #134 America/New_York | 4 events, 1 check days (shrunk) |
| S \| partnerDuplicateTick | MR-18 | medium | 518 | 4,993 | 2,407 / 2,586 / 0 | 7,320,617 / 24,460 / 390,479 | #65995 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| R \| d19Yes | D19 | critical | 517 | 3,493 | 1,993 / 1,500 / 0 | 3,024,938 / 30,100 / 522,389 | #44941 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| most \| d19No | D19 | critical | 502 | 2,326 | 1,332 / 994 / 0 | 9,405,469 / 11,335 / 369,280 | #82504 UTC | 3 events, 1 check days (shrunk) |
| L \| incomeAhead | MR-67 | critical | 495 | 3,138 | 1,562 / 1,576 / 0 | 2,771,541 / 21,977 / 455,160 | #84019 UTC | 2 events, 1 check days (shrunk) |
| L \| cardRefundD21 | D21 | critical | 486 | 2,696 | 1,257 / 1,439 / 0 | 8,878,097 / 21,237 / 581,665 | #38145 Pacific/Auckland | 5 events, 1 check days (shrunk) |
| SaveHeld \| d22Delete | D22 (MR-25) | medium | 486 | 1,260 | 514 / 746 / 0 | 1,157,679 / 10,702 / 125,662 | #87867 UTC | 4 events, 1 check days (shrunk) |
| SaveNow \| d22Delete | D22 (MR-25) | medium | 474 | 1,225 | 485 / 740 / 0 | 1,157,679 / 10,865 / 134,121 | #87867 UTC | 4 events, 1 check days (shrunk) |
| Short \| applePayReimport | unfiled | critical | 471 | 2,297 | 895 / 1,402 / 0 | 3,356,371 / 20,691 / 486,971 | #40980 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| most \| incomeAhead | MR-67 | critical | 468 | 1,600 | 614 / 986 / 0 | 1,427,929 / 15,323 / 278,677 | #97255 UTC | 1 events, 1 check days (shrunk) |
| SaveHeld \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 467 | 1,248 | 533 / 715 / 0 | 1,018,709 / 9,458 / 92,500 | #14967 America/New_York | 2 events, 1 check days (shrunk) |
| B \| migratedMidMonth | D20 | critical | 466 | 1,597 | 531 / 1,066 / 0 | 10,364,664 / 15,296 / 393,066 | #48425 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| cash \| d19WrongAnswer | D19 | critical | 460 | 2,492 | 1,376 / 1,116 / 0 | 2,377,319 / 15,797 / 262,409 | #78292 UTC | 2 events, 1 check days (shrunk) |
| Short \| d7 | MR-25 | critical | 460 | 2,384 | 806 / 1,578 / 0 | 2,715,837 / 25,044 / 701,830 | #14312 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 457 | 1,206 | 502 / 704 / 0 | 1,018,709 / 9,188 / 102,548 | #14967 America/New_York | 2 events, 1 check days (shrunk) |
| R \| applePayReimport | unfiled | critical | 453 | 3,309 | 1,779 / 1,530 / 0 | 3,775,106 / 38,127 / 921,125 | #44685 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| SaveNow \| partnerDuplicateTick | MR-18 | medium | 435 | 1,267 | 433 / 834 / 0 | 593,440 / 11,332 / 88,250 | #47369 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| A \| d19WrongAnswer | D19 | critical | 433 | 2,401 | 1,313 / 1,088 / 0 | 2,377,319 / 15,420 / 262,409 | #78292 UTC | 2 events, 1 check days (shrunk) |
| SaveHeld \| partnerDuplicateTick | MR-18 | medium | 433 | 1,273 | 430 / 843 / 0 | 593,440 / 11,323 / 88,250 | #47369 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| B \| d19Unanswered | D19 | critical | 428 | 1,054 | 343 / 711 / 0 | 5,806,766 / 12,299 / 470,096 | #95704 UTC | 3 events, 1 check days (shrunk) |
| Short \| d19No | D19 | critical | 428 | 1,893 | 1,044 / 849 / 0 | 3,259,718 / 14,671 / 398,604 | #82504 UTC | 3 events, 1 check days (shrunk) |
| DueBeforeP \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 427 | 1,948 | 1,687 / 261 / 0 | 9,723,494 / 6,988 / 85,878 | #49663 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Due \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 426 | 1,938 | 1,676 / 262 / 0 | 4,174,281 / 7,068 / 85,878 | #49663 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| most \| applePayReimport | unfiled | critical | 413 | 1,913 | 1,034 / 879 / 0 | 2,916,726 / 18,428 / 477,521 | #24504 America/New_York | 3 events, 1 check days (shrunk) |
| L \| d19WrongAnswer | D19 | critical | 407 | 2,323 | 1,389 / 934 / 0 | 2,978,213 / 18,984 / 317,807 | #78292 UTC | 1 events, 1 check days (shrunk) |
| R \| cardRefundD21 | D21 | critical | 384 | 2,753 | 1,391 / 1,362 / 0 | 15,388,749 / 34,216 / 787,181 | #85962 UTC | 2 events, 1 check days (shrunk) |
| B \| d19Yes | D19 | critical | 380 | 1,018 | 286 / 732 / 0 | 1,762,157 / 13,598 / 414,524 | #19248 America/New_York | 3 events, 1 check days (shrunk) |
| most \| d19Yes | D19 | critical | 374 | 1,725 | 1,002 / 723 / 0 | 1,762,157 / 10,880 / 201,057 | #6035 America/New_York | 1 events, 1 check days (shrunk) |
| B \| cardRefundD21 | D21 | critical | 367 | 1,114 | 301 / 813 / 0 | 8,878,097 / 28,452 / 617,304 | #134 America/New_York | 4 events, 1 check days (shrunk) |
| most \| d19Unanswered | D19 | critical | 355 | 1,467 | 800 / 667 / 0 | 4,471,611 / 10,715 / 359,000 | #49679 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| A \| legacy | D3/§10 | critical | 346 | 2,036 | 1,205 / 831 / 0 | 8,344,636 / 16,359 / 429,601 | #71830 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| R \| d19WrongAnswer | D19 | critical | 341 | 2,354 | 1,496 / 858 / 0 | 4,092,883 / 26,603 / 591,846 | #93786 UTC | 1 events, 1 check days (shrunk) |
| R \| migratedMidMonth | D20 | critical | 330 | 2,480 | 1,095 / 1,385 / 0 | 6,059,627 / 33,000 / 784,933 | #34909 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| DueBeforeP \| d19Setup | D19 | critical | 327 | 1,798 | 1,515 / 283 / 0 | 1,000,466 / 6,902 / 143,217 | #81621 UTC | 2 events, 1 check days (shrunk) |
| Short \| d19Unanswered | D19 | critical | 327 | 1,364 | 782 / 582 / 0 | 4,124,306 / 13,868 / 256,966 | #59308 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| Short \| d19Yes | D19 | critical | 322 | 1,422 | 756 / 666 / 0 | 1,266,508 / 10,428 / 218,223 | #75563 UTC | 2 events, 1 check days (shrunk) |
| Due \| d19Setup | D19 | critical | 317 | 1,774 | 1,512 / 262 / 0 | 1,000,466 / 6,861 / 143,217 | #81621 UTC | 2 events, 1 check days (shrunk) |
| Short \| cardRefundD21 | D21 | critical | 308 | 1,560 | 627 / 933 / 0 | 2,573,151 / 19,597 / 546,204 | #134 America/New_York | 5 events, 1 check days (shrunk) |
| B \| d19WrongAnswer | D19 | critical | 305 | 868 | 316 / 552 / 0 | 2,377,319 / 13,799 / 358,559 | #29368 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| runOut \| d22Delete | D22 (MR-25) | critical | 294 | 553 | 245 / 308 / 0 | – / – / – | #54743 Pacific/Honolulu | 5 events, 1 check days (shrunk) |
| cash \| cardRefundD21 | D21 | critical | 291 | 1,497 | 804 / 693 / 0 | 2,573,151 / 16,801 / 435,321 | #49095 Pacific/Auckland | 5 events, 1 check days (shrunk) |
| most \| cardRefundD21 | D21 | critical | 288 | 1,169 | 619 / 550 / 0 | 8,878,097 / 19,002 / 411,351 | #38145 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| R \| incomeAhead | MR-67 | critical | 286 | 1,916 | 1,037 / 879 / 0 | 9,925,321 / 30,173 / 656,318 | #11716 America/New_York | 2 events, 1 check days (shrunk) |
| Due \| d19No | D19 | critical | 274 | 1,483 | 1,351 / 132 / 0 | 6,911,767 / 6,880 / 60,356 | #63068 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| DueBeforeP \| d19No | D19 | critical | 269 | 1,481 | 1,359 / 122 / 0 | 6,911,767 / 6,880 / 48,831 | #63068 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| most \| legacy | D3/§10 | critical | 268 | 1,080 | 787 / 293 / 0 | 8,344,636 / 21,319 / 396,971 | #71830 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| DueBeforeP \| partnerDuplicateTick | MR-18 | critical | 266 | 1,493 | 1,313 / 180 / 0 | 1,160,143 / 5,109 / 283,628 | #1293 America/New_York | 2 events, 1 check days (shrunk) |
| most \| d19WrongAnswer | D19 | critical | 264 | 1,321 | 770 / 551 / 0 | 2,377,319 / 15,144 / 236,201 | #78292 UTC | 2 events, 1 check days (shrunk) |
| runOut \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 263 | 507 | 184 / 323 / 0 | – / – / – | #26181 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| Exp \| partnerDuplicateTick | MR-18 | medium | 252 | 579 | 548 / 31 / 0 | 2,060,768 / 26,920 / 363,635 | #75968 UTC | 2 events, 1 check days (shrunk) |
| Due \| partnerDuplicateTick | MR-18 | critical | 250 | 1,433 | 1,325 / 108 / 0 | 1,160,143 / 4,898 / 220,688 | #1293 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| applePayReimport | unfiled | medium | 247 | 816 | 431 / 385 / 0 | 3,402,845 / 134,348 / 1,548,081 | #24504 America/New_York | 3 events, 1 check days (shrunk) |
| cash \| partnerDuplicateTick | MR-18 | critical | 240 | 1,503 | 810 / 693 / 0 | 7,389,395 / 21,028 / 528,317 | #88146 UTC | 2 events, 1 check days (shrunk) |
| Short \| d19WrongAnswer | D19 | critical | 238 | 1,062 | 548 / 514 / 0 | 1,563,020 / 15,797 / 250,454 | #89057 UTC | 1 events, 1 check days (shrunk) |
| S \| applePayReimport | unfiled | medium | 234 | 2,185 | 1,236 / 949 / 0 | 2,687,352 / 24,828 / 478,051 | #84615 UTC | 3 events, 1 check days (shrunk) |
| Rcv \| d19No | D19 | medium | 233 | 1,075 | 905 / 170 / 0 | 9,405,469 / 255,348 / 1,481,888 | #86974 UTC | 3 events, 1 check days (shrunk) |
| C \| d22Delete | D22 (MR-25) | critical | 232 | 882 | 713 / 169 / 0 | 685,973 / 12,656 / 302,448 | #70271 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| Exp \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 232 | 468 | 462 / 6 / 0 | 3,842,084 / 36,207 / 674,498 | #14967 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| d19Setup | D19 | medium | 229 | 961 | 929 / 32 / 0 | 4,717,619 / 159,859 / 1,040,949 | #16250 America/New_York | 2 events, 1 check days (shrunk) |
| most \| migratedMidMonth | D20 | critical | 221 | 1,056 | 628 / 428 / 0 | 5,038,008 / 32,344 / 403,725 | #65501 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| Due \| d19Unanswered | D19 | critical | 215 | 1,046 | 885 / 161 / 0 | 5,806,766 / 6,541 / 92,697 | #59308 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| S \| d7 | MR-25 | medium | 214 | 2,240 | 1,027 / 1,213 / 0 | 1,729,577 / 30,247 / 612,683 | #45829 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| Due \| d19Yes | D19 | critical | 209 | 1,267 | 1,156 / 111 / 0 | 748,232 / 5,567 / 121,490 | #75563 UTC | 2 events, 1 check days (shrunk) |
| DueBeforeP \| d19Unanswered | D19 | critical | 208 | 1,023 | 891 / 132 / 0 | 5,806,766 / 6,523 / 47,155 | #31189 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| DueBeforeP \| d19Yes | D19 | critical | 206 | 1,250 | 1,158 / 92 / 0 | 748,232 / 5,553 / 121,490 | #75563 UTC | 2 events, 1 check days (shrunk) |
| Exp \| d22Delete | D22 (MR-25) | medium | 199 | 443 | 436 / 7 / 0 | 3,139,901 / 29,445 / 789,125 | #62319 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| Ahead \| horizonD23 | D23 (class H) | high | 197 | 400 | 288 / 112 / 0 | 427,233 / 5,107 / 156,320 | #93569 UTC | 1 events, 1 check days (shrunk) |
| S \| d19Setup | D19 | medium | 195 | 1,754 | 690 / 1,064 / 0 | 544,708 / 22,162 / 199,809 | #17078 America/New_York | 2 events, 1 check days (shrunk) |
| SaveHeld \| legacy | D3/§10 | medium | 193 | 683 | 600 / 83 / 0 | 792,504 / 21,319 / 207,620 | #71830 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| SaveNow \| legacy | D3/§10 | medium | 191 | 680 | 607 / 73 / 0 | 792,504 / 21,319 / 207,620 | #71830 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| SaveHeld \| incomeAhead | MR-67 | medium | 188 | 564 | 401 / 163 / 0 | 981,325 / 4,596 / 86,730 | #11817 America/New_York | 1 events, 1 check days (shrunk) |
| SaveNow \| incomeAhead | MR-67 | medium | 185 | 537 | 377 / 160 / 0 | 981,325 / 4,064 / 78,460 | #54690 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| L \| v1PhoneBalance | D20 (P-8) | critical | 180 | 930 | 604 / 326 / 0 | 1,552,575 / 8,203 / 246,729 | #8178 America/New_York | 2 events, 1 check days (shrunk) |
| A \| v1PhoneBalance | D20 (P-8) | critical | 178 | 879 | 570 / 309 / 0 | 1,552,575 / 8,771 / 314,885 | #8178 America/New_York | 2 events, 1 check days (shrunk) |
| S \| incomeAhead | MR-67 | medium | 177 | 1,562 | 695 / 867 / 0 | 2,698,634 / 21,748 / 680,550 | #11817 America/New_York | 2 events, 1 check days (shrunk) |
| R \| v1PhoneBalance | D20 (P-8) | critical | 176 | 1,213 | 605 / 608 / 0 | 2,654,702 / 21,988 / 964,596 | #54220 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| Exp \| applePayReimport | unfiled | medium | 173 | 389 | 389 / 0 / 0 | 3,356,371 / 28,006 / 459,541 | #24504 America/New_York | 3 events, 1 check days (shrunk) |
| SaveHeld \| d19Setup | D19 | medium | 173 | 539 | 243 / 296 / 0 | 192,419 / 6,807 / 84,199 | #7870 America/New_York | 1 events, 1 check days (shrunk) |
| SaveNow \| d19Setup | D19 | medium | 172 | 540 | 250 / 290 / 0 | 192,419 / 7,117 / 104,752 | #7870 America/New_York | 1 events, 1 check days (shrunk) |
| Short \| v1PhoneBalance | D20 (P-8) | critical | 169 | 765 | 454 / 311 / 0 | 1,552,575 / 8,203 / 246,729 | #98936 UTC | 2 events, 1 check days (shrunk) |
| SaveHeld \| d19No | D19 | medium | 167 | 466 | 160 / 306 / 0 | 552,325 / 9,875 / 112,610 | #82504 UTC | 2 events, 1 check days (shrunk) |
| SaveNow \| d19No | D19 | medium | 165 | 451 | 154 / 297 / 0 | 552,325 / 10,471 / 127,718 | #82504 UTC | 2 events, 1 check days (shrunk) |
| S \| d19No | D19 | medium | 162 | 1,452 | 693 / 759 / 0 | 1,656,975 / 27,375 / 321,331 | #82729 UTC | 3 events, 1 check days (shrunk) |
| Rcv \| cardRefundD21 | D21 | medium | 161 | 592 | 489 / 103 / 0 | 3,070,912 / 213,482 / 967,646 | #134 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| d19Yes | D19 | medium | 157 | 669 | 592 / 77 / 0 | 6,313,656 / 193,741 / 1,529,303 | #77359 UTC | 3 events, 1 check days (shrunk) |
| Rcv \| d19WrongAnswer | D19 | medium | 155 | 667 | 461 / 206 / 0 | 4,432,038 / 154,656 / 1,395,720 | #21354 America/New_York | 1 events, 1 check days (shrunk) |
| Rcv \| d19Unanswered | D19 | medium | 152 | 655 | 605 / 50 / 0 | 5,342,273 / 187,656 / 2,038,781 | #3052 America/New_York | 3 events, 1 check days (shrunk) |
| B \| legacy | D3/§10 | critical | 142 | 550 | 253 / 297 / 0 | 8,344,636 / 10,597 / 668,954 | #18898 America/New_York | 2 events, 1 check days (shrunk) |
| runOut \| d19Setup | D19 | critical | 141 | 304 | 90 / 214 / 0 | – / – / – | #92929 UTC | 2 events, 1 check days (shrunk) |
| S \| cardRefundD21 | D21 | medium | 136 | 1,190 | 516 / 674 / 0 | 2,573,151 / 30,737 / 562,283 | #85962 UTC | 2 events, 1 check days (shrunk) |
| SaveHeld \| applePayReimport | unfiled | medium | 127 | 375 | 202 / 173 / 0 | 301,873 / 9,489 / 115,204 | #30267 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| runOut \| d19No | D19 | critical | 124 | 245 | 99 / 146 / 0 | – / – / – | #82504 UTC | 3 events, 1 check days (shrunk) |
| SaveNow \| applePayReimport | unfiled | medium | 122 | 337 | 167 / 170 / 0 | 301,873 / 8,761 / 115,204 | #30267 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| S \| d19Unanswered | D19 | medium | 115 | 837 | 419 / 418 / 0 | 1,141,570 / 30,464 / 359,000 | #95611 UTC | 3 events, 1 check days (shrunk) |
| DueBeforeP \| applePayReimport | unfiled | critical | 113 | 602 | 575 / 27 / 0 | 564,015 / 6,915 / 79,017 | #82937 UTC | 4 events, 1 check days (shrunk) |
| A \| payRest | MR-08 | critical | 111 | 537 | 315 / 222 / 0 | 708,254 / 19,463 / 360,425 | #53968 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| Due \| applePayReimport | unfiled | critical | 111 | 597 | 567 / 30 / 0 | 925,052 / 6,915 / 79,017 | #82937 UTC | 4 events, 1 check days (shrunk) |
| S \| d19Yes | D19 | medium | 110 | 923 | 406 / 517 / 0 | 1,071,046 / 34,632 / 251,000 | #44941 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Short \| legacy | D3/§10 | critical | 110 | 680 | 355 / 325 / 0 | 1,724,375 / 15,992 / 462,548 | #18898 America/New_York | 1 events, 1 check days (shrunk) |
| cash \| d7 | MR-25 | critical | 108 | 689 | 303 / 386 / 0 | 1,180,165 / 13,887 / 362,766 | #45288 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| SaveHeld \| d19Unanswered | D19 | medium | 104 | 326 | 123 / 203 / 0 | 352,173 / 8,404 / 125,917 | #98484 UTC | 2 events, 1 check days (shrunk) |
| SaveHeld \| d19Yes | D19 | medium | 104 | 302 | 111 / 191 / 0 | 263,276 / 8,758 / 80,896 | #58879 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| SaveHeld \| migratedMidMonth | D20 | medium | 103 | 304 | 153 / 151 / 0 | 1,280,984 / 15,933 / 177,540 | #41676 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| SaveNow \| d19Yes | D19 | medium | 103 | 299 | 111 / 188 / 0 | 263,276 / 8,758 / 85,639 | #58879 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| DueBeforeP \| v1PhoneBalance | D20 (P-8) | critical | 102 | 442 | 418 / 24 / 0 | 398,920 / 4,296 / 50,940 | #98936 UTC | 3 events, 1 check days (shrunk) |
| SaveNow \| d19Unanswered | D19 | medium | 102 | 321 | 109 / 212 / 0 | 352,173 / 8,569 / 125,917 | #98484 UTC | 2 events, 1 check days (shrunk) |
| Due \| v1PhoneBalance | D20 (P-8) | critical | 101 | 440 | 416 / 24 / 0 | 398,920 / 4,296 / 50,940 | #98936 UTC | 3 events, 1 check days (shrunk) |
| cash \| incomeAhead | MR-67 | critical | 98 | 531 | 189 / 342 / 0 | 2,568,667 / 18,219 / 323,138 | #87230 UTC | 4 events, 1 check days (shrunk) |
| Due \| d19WrongAnswer | D19 | critical | 98 | 613 | 521 / 92 / 0 | 984,167 / 12,146 / 111,133 | #78292 UTC | 2 events, 1 check days (shrunk) |
| S \| d19WrongAnswer | D19 | medium | 98 | 913 | 462 / 451 / 0 | 1,137,139 / 27,059 / 391,789 | #9910 America/New_York | 3 events, 1 check days (shrunk) |
| DueBeforeP \| d19WrongAnswer | D19 | critical | 97 | 618 | 523 / 95 / 0 | 984,167 / 12,146 / 111,133 | #78292 UTC | 2 events, 1 check days (shrunk) |
| SaveNow \| migratedMidMonth | D20 | medium | 96 | 257 | 119 / 138 / 0 | 1,280,984 / 18,855 / 251,527 | #41676 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| A \| unlinkedPayment | MR-08 | critical | 95 | 507 | 211 / 296 / 0 | 711,605 / 16,887 / 493,767 | #89264 UTC | 1 events, 1 check days (shrunk) |
| SaveHeld \| cardRefundD21 | D21 | medium | 95 | 235 | 103 / 132 / 0 | 311,882 / 9,843 / 96,953 | #89626 UTC | 5 events, 1 check days (shrunk) |
| SaveNow \| cardRefundD21 | D21 | medium | 93 | 229 | 97 / 132 / 0 | 311,882 / 9,144 / 96,953 | #89626 UTC | 5 events, 1 check days (shrunk) |
| S \| legacy | D3/§10 | medium | 91 | 891 | 502 / 389 / 0 | 2,485,797 / 19,525 / 524,856 | #70802 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| cash \| migratedMidMonth | D20 | critical | 90 | 561 | 340 / 221 / 0 | 2,790,255 / 14,414 / 281,182 | #27245 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| most \| v1PhoneBalance | D20 (P-8) | critical | 87 | 304 | 187 / 117 / 0 | 1,455,677 / 12,793 / 247,412 | #8178 America/New_York | 2 events, 1 check days (shrunk) |
| L \| payRest | MR-08 | critical | 86 | 466 | 303 / 163 / 0 | 778,119 / 25,952 / 302,698 | #53968 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| runOut \| d19Unanswered | D19 | critical | 85 | 167 | 70 / 97 / 0 | – / – / – | #78754 UTC | 4 events, 1 check days (shrunk) |
| Rcv \| migratedMidMonth | D20 | medium | 84 | 449 | 428 / 21 / 0 | 2,790,255 / 207,956 / 2,424,362 | #65501 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| B \| payRest | MR-08 | critical | 82 | 224 | 54 / 170 / 0 | 738,729 / 19,463 / 386,143 | #53968 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| SaveHeld \| d19WrongAnswer | D19 | medium | 82 | 281 | 132 / 149 / 0 | 335,037 / 7,750 / 52,261 | #89057 UTC | 1 events, 1 check days (shrunk) |
| SaveHeld \| d7 | MR-25 | medium | 82 | 239 | 115 / 124 / 0 | 319,132 / 14,166 / 158,564 | #82174 UTC | 2 events, 1 check days (shrunk) |
| B \| v1PhoneBalance | D20 (P-8) | critical | 80 | 188 | 51 / 137 / 0 | 1,025,716 / 19,813 / 314,885 | #8178 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| d19WrongAnswer | D19 | medium | 80 | 273 | 128 / 145 / 0 | 335,037 / 8,540 / 52,691 | #89057 UTC | 1 events, 1 check days (shrunk) |
| runOut \| d19Yes | D19 | critical | 79 | 154 | 68 / 86 / 0 | – / – / – | #59180 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| SaveNow \| d7 | MR-25 | medium | 79 | 229 | 112 / 117 / 0 | 319,132 / 18,045 / 146,000 | #82174 UTC | 2 events, 1 check days (shrunk) |
| Due \| d7 | MR-25 | critical | 77 | 458 | 432 / 26 / 0 | 678,147 / 7,392 / 152,014 | #1648 America/New_York | 3 events, 1 check days (shrunk) |
| DueBeforeP \| d7 | MR-25 | critical | 77 | 458 | 432 / 26 / 0 | 678,147 / 7,392 / 152,014 | #1648 America/New_York | 3 events, 1 check days (shrunk) |
| cash \| applePayReimport | unfiled | critical | 76 | 464 | 291 / 173 / 0 | 1,012,810 / 9,718 / 386,366 | #5404 America/New_York | 4 events, 1 check days (shrunk) |
| Due \| cardRefundD21 | D21 | critical | 76 | 473 | 423 / 50 / 0 | 892,473 / 5,896 / 44,587 | #31594 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| DueBeforeP \| cardRefundD21 | D21 | critical | 76 | 475 | 424 / 51 / 0 | 892,473 / 5,876 / 53,256 | #31594 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Rcv \| d7 | MR-25 | medium | 76 | 435 | 400 / 35 / 0 | 5,371,791 / 361,929 / 1,745,261 | #77662 UTC | 2 events, 1 check days (shrunk) |
| runOut \| d19WrongAnswer | D19 | critical | 73 | 143 | 70 / 73 / 0 | – / – / – | #89057 UTC | 1 events, 1 check days (shrunk) |
| Short \| payRest | MR-08 | critical | 73 | 302 | 184 / 118 / 0 | 708,254 / 25,952 / 344,584 | #16576 America/New_York | 2 events, 1 check days (shrunk) |
| R \| unlinkedPayment | MR-08 | critical | 70 | 609 | 319 / 290 / 0 | 3,660,414 / 40,162 / 780,156 | #58276 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| cash \| v1PhoneBalance | D20 (P-8) | critical | 68 | 311 | 218 / 93 / 0 | 314,885 / 5,646 / 195,188 | #55213 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| DueBeforeP \| incomeAhead | MR-67 | critical | 67 | 391 | 373 / 18 / 0 | 369,701 / 6,040 / 57,175 | #36967 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Due \| incomeAhead | MR-67 | critical | 66 | 389 | 373 / 16 / 0 | 369,701 / 6,040 / 57,175 | #36967 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| L \| unlinkedPayment | MR-08 | critical | 66 | 453 | 210 / 243 / 0 | 711,605 / 17,287 / 536,255 | #12616 America/New_York | 2 events, 1 check days (shrunk) |
| R \| payRest | MR-08 | critical | 66 | 482 | 295 / 187 / 0 | 2,502,120 / 44,930 / 811,666 | #93242 UTC | 2 events, 1 check days (shrunk) |
| DueBeforeP \| migratedMidMonth | D20 | critical | 64 | 168 | 145 / 23 / 0 | 611,562 / 5,967 / 261,976 | #59317 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| L \| laterDated | MR-61 | critical | 64 | 348 | 179 / 169 / 0 | 545,065 / 13,560 / 157,776 | #93190 UTC | 2 events, 1 check days (shrunk) |
| A \| takeout | MR-12 | critical | 63 | 506 | 135 / 371 / 0 | 739,790 / 19,724 / 337,297 | #77371 UTC | 2 events, 1 check days (shrunk) |
| Due \| migratedMidMonth | D20 | critical | 62 | 164 | 142 / 22 / 0 | 611,562 / 5,967 / 201,960 | #59317 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| Ahead \| d22Delete | D22 (MR-25) | high | 61 | 126 | 108 / 18 / 0 | 377,670 / 4,375 / 49,298 | #47686 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| most \| afford | MR-40 | critical | 61 | 266 | 61 / 205 / 0 | 526,364 / 16,679 / 175,773 | #16108 America/New_York | 1 events, 1 check days (shrunk) |
| Exp \| d19WrongAnswer | D19 | medium | 58 | 193 | 193 / 0 / 0 | 2,978,113 / 80,918 / 1,071,551 | #21354 America/New_York | 1 events, 1 check days (shrunk) |
| H \| horizonD23 | D23 (class H) | high | 58 | 98 | 0 / 0 / 98 | – / – / – | #87867 UTC | 1 events, 1 check days (shrunk) |
| most \| unlinkedPayment | MR-08 | critical | 57 | 241 | 47 / 194 / 0 | 711,605 / 29,312 / 536,255 | #12616 America/New_York | 1 events, 1 check days (shrunk) |
| R \| takeout | MR-12 | critical | 57 | 451 | 182 / 269 / 0 | 1,824,904 / 33,929 / 879,509 | #14270 America/New_York | 2 events, 1 check days (shrunk) |
| A \| setSavings | MR-34 | critical | 56 | 283 | 113 / 170 / 0 | 425,414 / 26,241 / 301,246 | #95064 UTC | 2 events, 1 check days (shrunk) |
| R \| setSavings | MR-34 | critical | 54 | 439 | 292 / 147 / 0 | 3,690,886 / 37,999 / 726,418 | #95064 UTC | 2 events, 1 check days (shrunk) |
| Ahead \| cardCreditD21 | D21 (MR-29, MR-33) | high | 53 | 97 | 77 / 20 / 0 | 7,686,734 / 3,209 / 138,061 | #29402 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| most \| payRest | MR-08 | critical | 53 | 206 | 111 / 95 / 0 | 540,531 / 12,870 / 360,425 | #53968 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| R \| rollover | D3 | critical | 52 | 388 | 184 / 204 / 0 | 2,514,410 / 23,812 / 758,037 | #80141 UTC | 1 events, 1 check days (shrunk) |
| Exp \| cardRefundD21 | D21 | medium | 50 | 101 | 98 / 3 / 0 | 1,122,227 / 27,299 / 967,646 | #134 America/New_York | 2 events, 1 check days (shrunk) |
| L \| setSavings | MR-34 | critical | 50 | 284 | 137 / 147 / 0 | 425,414 / 30,376 / 307,768 | #95064 UTC | 3 events, 1 check days (shrunk) |
| L \| takeout | MR-12 | critical | 49 | 448 | 125 / 323 / 0 | 383,788 / 19,724 / 140,227 | #77371 UTC | 2 events, 1 check days (shrunk) |
| B \| unlinkedPayment | MR-08 | critical | 47 | 137 | 9 / 128 / 0 | 763,644 / 17,287 / 363,743 | #67700 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| runOut \| cardRefundD21 | D21 | critical | 47 | 98 | 22 / 76 / 0 | – / – / – | #61571 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| C \| cardRefundD21 | D21 | critical | 46 | 269 | 224 / 45 / 0 | 735,043 / 11,304 / 392,800 | #49095 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| most \| takeout | MR-12 | critical | 45 | 301 | 113 / 188 / 0 | 450,324 / 11,823 / 200,833 | #2187 America/New_York | 2 events, 1 check days (shrunk) |
| S \| payRest | MR-08 | medium | 45 | 380 | 248 / 132 / 0 | 778,119 / 24,576 / 450,310 | #67030 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| SaveHeld \| v1PhoneBalance | D20 (P-8) | medium | 44 | 92 | 56 / 36 / 0 | 342,828 / 15,739 / 103,500 | #95180 UTC | 2 events, 1 check days (shrunk) |
| A \| payDueTodayOrLate | MR-03 | critical | 43 | 198 | 57 / 141 / 0 | 526,364 / 17,026 / 70,021 | #39557 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| runOut \| partnerDuplicateTick | MR-18 | critical | 43 | 132 | 62 / 70 / 0 | – / – / – | #24681 America/New_York | 3 events, 1 check days (shrunk) |
| SaveNow \| v1PhoneBalance | D20 (P-8) | medium | 43 | 88 | 50 / 38 / 0 | 342,828 / 15,047 / 103,500 | #95180 UTC | 2 events, 1 check days (shrunk) |
| A \| monthEndProtection | MR-04 | critical | 42 | 188 | 44 / 144 / 0 | 715,807 / 26,345 / 313,681 | #16108 America/New_York | 1 events, 1 check days (shrunk) |
| A \| delete | unfiled | critical | 38 | 152 | 67 / 85 / 0 | 397,553 / 16,400 / 109,680 | #89121 UTC | 3 events, 1 check days (shrunk) |
| Rcv \| payRest | MR-08 | medium | 38 | 134 | 91 / 43 / 0 | 2,739,708 / 141,518 / 995,004 | #9787 America/New_York | 2 events, 1 check days (shrunk) |
| R \| delete | unfiled | critical | 37 | 246 | 142 / 104 / 0 | 1,829,250 / 48,245 / 945,299 | #83897 UTC | 3 events, 1 check days (shrunk) |
| Ahead \| d19Setup | D19 | high | 35 | 67 | 54 / 13 / 0 | 54,510 / 1,032 / 21,703 | #80720 UTC | 1 events, 1 check days (shrunk) |
| S \| v1PhoneBalance | D20 (P-8) | medium | 35 | 307 | 85 / 222 / 0 | 1,552,575 / 14,623 / 1,004,577 | #72856 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| SaveHeld \| unlinkedPayment | MR-08 | medium | 35 | 93 | 25 / 68 / 0 | 134,276 / 8,178 / 124,333 | #89264 UTC | 1 events, 1 check days (shrunk) |
| SaveNow \| unlinkedPayment | MR-08 | medium | 35 | 91 | 23 / 68 / 0 | 134,276 / 7,892 / 124,333 | #89264 UTC | 1 events, 1 check days (shrunk) |
| Short \| monthEndProtection | MR-04 | critical | 35 | 150 | 53 / 97 / 0 | 715,807 / 18,855 / 346,701 | #62813 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| A \| cardSet | MR-28 | critical | 34 | 269 | 198 / 71 / 0 | 676,413 / 14,942 / 191,217 | #21919 America/New_York | 2 events, 1 check days (shrunk) |
| cash \| legacy | D3/§10 | critical | 34 | 243 | 171 / 72 / 0 | 1,537,041 / 14,421 / 779,052 | #22787 America/New_York | 1 events, 1 check days (shrunk) |
| B \| unclassified | unclassified | critical | 33 | 83 | 3 / 80 / 0 | 715,807 / 19,738 / 715,807 | #16108 America/New_York | 1 events, 1 check days (shrunk) |
| R \| legacy | D3/§10 | critical | 33 | 258 | 95 / 163 / 0 | 828,509 / 32,777 / 600,641 | #76442 UTC | 1 events, 1 check days (shrunk) |
| Ahead \| d19No | D19 | high | 32 | 58 | 35 / 23 / 0 | 975,747 / 4,742 / 296,411 | #93462 UTC | 2 events, 1 check days (shrunk) |
| Short \| unlinkedPayment | MR-08 | critical | 31 | 207 | 121 / 86 / 0 | 363,743 / 15,470 / 243,294 | #87400 UTC | 2 events, 1 check days (shrunk) |
| most \| setSavings | MR-34 | critical | 30 | 126 | 48 / 78 / 0 | 425,414 / 27,460 / 376,770 | #95064 UTC | 2 events, 1 check days (shrunk) |
| Short \| setSavings | MR-34 | critical | 30 | 142 | 60 / 82 / 0 | 329,382 / 30,376 / 172,618 | #34402 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| Due \| laterDated | MR-61 | critical | 29 | 164 | 149 / 15 / 0 | 327,674 / 9,253 / 38,620 | #43219 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| L \| cardSet | MR-28 | critical | 29 | 270 | 217 / 53 / 0 | 676,413 / 17,378 / 196,290 | #21919 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| v1PhoneBalance | D20 (P-8) | medium | 29 | 97 | 89 / 8 / 0 | 1,528,085 / 174,455 / 944,082 | #95180 UTC | 3 events, 1 check days (shrunk) |
| runOut \| migratedMidMonth | D20 | critical | 29 | 86 | 63 / 23 / 0 | – / – / – | #27771 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| S \| setSavings | MR-34 | medium | 29 | 244 | 107 / 137 / 0 | 412,000 / 30,376 / 298,494 | #95064 UTC | 2 events, 1 check days (shrunk) |
| B \| delete | unfiled | critical | 28 | 82 | 2 / 80 / 0 | 397,553 / 24,089 / 307,246 | #93190 UTC | 3 events, 1 check days (shrunk) |
| B \| setSavings | MR-34 | critical | 28 | 67 | 13 / 54 / 0 | 425,414 / 25,228 / 327,364 | #16787 America/New_York | 3 events, 1 check days (shrunk) |
| C \| d19Setup | D19 | critical | 27 | 139 | 128 / 11 / 0 | 596,176 / 6,225 / 49,506 | #2613 America/New_York | 3 events, 1 check days (shrunk) |
| R \| cardSet | MR-28 | critical | 27 | 226 | 144 / 82 / 0 | 894,130 / 112,312 / 858,832 | #21251 America/New_York | 2 events, 1 check days (shrunk) |
| S \| takeout | MR-12 | medium | 27 | 299 | 29 / 270 / 0 | 190,301 / 20,538 / 140,227 | #77371 UTC | 2 events, 1 check days (shrunk) |
| Ahead \| d19Unanswered | D19 | high | 26 | 54 | 47 / 7 / 0 | 270,036 / 3,055 / 129,203 | #59308 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| Ahead \| d19Yes | D19 | high | 26 | 38 | 33 / 5 / 0 | 306,347 / 3,277 / 117,685 | #39293 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| B \| preSetupHistory | unfiled (ruling) | medium | 26 | 110 | 0 / 110 / 0 | 289,720 / 25,472 / 102,499 | #96760 UTC | 1 events, 1 check days (shrunk) |
| C \| v1PhoneBalance | D20 (P-8) | critical | 26 | 81 | 60 / 21 / 0 | 1,025,716 / 21,167 / 141,950 | #84362 UTC | 3 events, 1 check days (shrunk) |
| Due \| unlinkedPayment | MR-08 | critical | 26 | 138 | 122 / 16 / 0 | 344,426 / 3,871 / 86,233 | #67700 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| DueBeforeP \| laterDated | MR-61 | critical | 26 | 147 | 134 / 13 / 0 | 327,674 / 16,400 / 38,620 | #43219 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| DueBeforeP \| payRest | MR-08 | critical | 26 | 63 | 56 / 7 / 0 | 240,689 / 11,734 / 123,201 | #67913 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| Exp \| d19Yes | D19 | medium | 24 | 78 | 76 / 2 / 0 | 942,844 / 276,919 / 942,844 | #50464 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| L \| unclassified | unclassified | medium | 24 | 65 | 0 / 65 / 0 | 715,807 / 26,633 / 715,807 | #16108 America/New_York | 1 events, 1 check days (shrunk) |
| P \| partnerDuplicateTick | MR-18 | high | 24 | 37 | 0 / 0 / 37 | – / – / – | #93569 UTC | 2 events, 1 check days (shrunk) |
| SaveHeld \| takeout | MR-12 | medium | 24 | 77 | 21 / 56 / 0 | 261,056 / 9,175 / 137,913 | #2187 America/New_York | 2 events, 1 check days (shrunk) |
| SaveNow \| takeout | MR-12 | medium | 24 | 77 | 20 / 57 / 0 | 261,056 / 9,175 / 137,913 | #2187 America/New_York | 2 events, 1 check days (shrunk) |
| cash \| payRest | MR-08 | critical | 23 | 107 | 88 / 19 / 0 | 243,077 / 16,170 / 218,132 | #67030 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| cash \| unlinkedPayment | MR-08 | critical | 23 | 129 | 60 / 69 / 0 | 3,452,118 / 29,312 / 108,757 | #53327 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| DueBeforeP \| unlinkedPayment | MR-08 | critical | 23 | 106 | 91 / 15 / 0 | 321,883 / 3,871 / 86,233 | #67700 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| Exp \| payRest | MR-08 | medium | 23 | 43 | 43 / 0 / 0 | 397,723 / 37,254 / 397,723 | #9787 America/New_York | 2 events, 1 check days (shrunk) |
| A \| laterMoneyAsPayday | MR-56 | critical | 22 | 127 | 60 / 67 / 0 | 306,159 / 13,295 / 168,281 | #93190 UTC | 2 events, 1 check days (shrunk) |
| most \| cardSet | MR-28 | critical | 22 | 145 | 115 / 30 / 0 | 196,290 / 21,379 / 196,290 | #21919 America/New_York | 2 events, 1 check days (shrunk) |
| Rcv \| unlinkedPayment | MR-08 | medium | 22 | 124 | 123 / 1 / 0 | 1,172,620 / 252,880 / 1,001,269 | #25810 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| SaveHeld \| payRest | MR-08 | medium | 22 | 68 | 31 / 37 / 0 | 237,588 / 10,018 / 136,542 | #58013 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| SaveNow \| payRest | MR-08 | medium | 22 | 66 | 30 / 36 / 0 | 237,588 / 10,090 / 136,542 | #58013 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| L \| delete | unfiled | critical | 21 | 111 | 44 / 67 / 0 | 397,553 / 31,141 / 275,825 | #89121 UTC | 3 events, 1 check days (shrunk) |
| most \| delete | unfiled | critical | 21 | 72 | 28 / 44 / 0 | 327,674 / 21,107 / 103,965 | #89121 UTC | 3 events, 1 check days (shrunk) |
| runOut \| v1PhoneBalance | D20 (P-8) | critical | 21 | 35 | 20 / 15 / 0 | – / – / – | #72416 Pacific/Honolulu | 5 events, 1 check days (shrunk) |
| Short \| takeout | MR-12 | critical | 21 | 166 | 5 / 161 / 0 | 739,790 / 19,523 / 679,800 | #77371 UTC | 2 events, 1 check days (shrunk) |
| C \| partnerDuplicateTick | MR-18 | critical | 20 | 95 | 88 / 7 / 0 | 374,027 / 18,027 / 261,863 | #45879 Pacific/Auckland | 5 events, 1 check days (shrunk) |
| C \| migratedMidMonth | D20 | critical | 19 | 93 | 79 / 14 / 0 | 693,813 / 5,881 / 92,635 | #97687 UTC | 2 events, 1 check days (shrunk) |
| L \| preSetupHistory | unfiled (ruling) | critical | 19 | 103 | 10 / 93 / 0 | 102,499 / 23,779 / 83,602 | #39557 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| Ahead \| d19WrongAnswer | D19 | high | 17 | 32 | 28 / 4 / 0 | 146,272 / 5,628 / 53,484 | #50454 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| B \| takeout | MR-12 | critical | 17 | 37 | 7 / 30 / 0 | 383,788 / 24,789 / 383,788 | #17308 America/New_York | 3 events, 1 check days (shrunk) |
| Short \| delete | unfiled | critical | 17 | 77 | 37 / 40 / 0 | 397,553 / 16,400 / 273,438 | #16965 America/New_York | 3 events, 1 check days (shrunk) |
| B \| unpaidOldBill | MR-24 | critical | 16 | 28 | 2 / 26 / 0 | 172,732 / 13,876 / 129,391 | #80141 UTC | 1 events, 1 check days (shrunk) |
| C \| d19Unanswered | D19 | critical | 16 | 85 | 80 / 5 / 0 | 418,221 / 4,107 / 143,255 | #49679 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| cash \| unclassified | unclassified | critical | 16 | 81 | 27 / 54 / 0 | 294,315 / 18,855 / 89,034 | #74590 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| Due \| payRest | MR-08 | critical | 16 | 52 | 44 / 8 / 0 | 368,499 / 11,734 / 218,132 | #20512 America/New_York | 1 events, 1 check days (shrunk) |
| Rcv \| takeout | MR-12 | medium | 16 | 92 | 92 / 0 / 0 | 1,092,134 / 264,057 / 1,092,134 | #14270 America/New_York | 2 events, 1 check days (shrunk) |
| runOut \| applePayReimport | unfiled | critical | 16 | 28 | 11 / 17 / 0 | – / – / – | #48261 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| B \| balanceDayAutoItem | MR-01 | critical | 15 | 37 | 16 / 21 / 0 | 342,358 / 5,226 / 342,358 | #54486 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| Due \| legacy | D3/§10 | critical | 15 | 23 | 21 / 2 / 0 | 402,217 / 27,416 / 35,538 | #86358 UTC | 2 events, 1 check days (shrunk) |
| R \| preTrackingCard | ruling C1 | critical | 15 | 101 | 58 / 43 / 0 | 4,446,481 / 112,812 / 4,446,481 | #1516 America/New_York | 2 events, 1 check days (shrunk) |
| Short \| cardSet | MR-28 | critical | 15 | 108 | 75 / 33 / 0 | 162,336 / 8,693 / 43,722 | #80504 UTC | 2 events, 1 check days (shrunk) |
| C \| d19No | D19 | critical | 14 | 97 | 92 / 5 / 0 | 108,726 / 8,211 / 26,962 | #70403 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| DueBeforeP \| legacy | D3/§10 | critical | 14 | 22 | 20 / 2 / 0 | 402,217 / 27,416 / 35,538 | #86358 UTC | 2 events, 1 check days (shrunk) |
| Exp \| d19No | D19 | medium | 14 | 31 | 26 / 5 / 0 | 2,490,719 / 174,311 / 2,490,719 | #86974 UTC | 3 events, 1 check days (shrunk) |
| Exp \| d19Setup | D19 | medium | 14 | 24 | 18 / 6 / 0 | 407,107 / 158,884 / 407,107 | #1247 America/New_York | 1 events, 1 check days (shrunk) |
| most \| laterMoneyAsPayday | MR-56 | critical | 14 | 61 | 29 / 32 / 0 | 306,159 / 11,313 / 168,281 | #93190 UTC | 2 events, 1 check days (shrunk) |
| runOut \| d7 | MR-25 | critical | 14 | 26 | 7 / 19 / 0 | – / – / – | #70750 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| runOut \| incomeAhead | MR-67 | critical | 14 | 45 | 15 / 30 / 0 | – / – / – | #45249 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| SaveHeld \| setSavings | MR-34 | medium | 14 | 49 | 23 / 26 / 0 | 109,680 / 14,125 / 97,667 | #95064 UTC | 2 events, 1 check days (shrunk) |
| A \| balanceDayAutoItem | MR-01 | critical | 13 | 86 | 16 / 70 / 0 | 2,687,352 / 33,095 / 2,687,352 | #47550 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| A \| semiMonthlyMerge | MR-47 | critical | 13 | 88 | 46 / 42 / 0 | 763,992 / 16,679 / 492,614 | #52828 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| Ahead \| partnerDuplicateTick | MR-18 | high | 13 | 32 | 28 / 4 / 0 | 359,905 / 4,660 / 213,527 | #64733 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| B \| cardSet | MR-28 | critical | 13 | 58 | 3 / 55 / 0 | 250,251 / 9,000 / 162,336 | #24886 America/New_York | 2 events, 1 check days (shrunk) |
| L \| balanceDayAutoItem | MR-01 | critical | 13 | 88 | 17 / 71 / 0 | 2,687,352 / 33,095 / 2,687,352 | #47550 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| R \| earlyTickNextMonth | MR-30 | critical | 13 | 90 | 48 / 42 / 0 | 802,650 / 170,829 / 802,650 | #73935 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| P \| d22Delete | D22 (MR-25) | high | 12 | 19 | 0 / 0 / 19 | – / – / – | #70164 Pacific/Honolulu | 8 events, 1 check days (shrunk) |
| R \| autoOnlyMonth | MR-14 | critical | 12 | 107 | 28 / 79 / 0 | 168,281 / 26,345 / 168,281 | #17293 America/New_York | 1 events, 1 check days (shrunk) |
| S \| unlinkedPayment | MR-08 | medium | 12 | 174 | 79 / 95 / 0 | 711,605 / 55,080 / 706,858 | #49037 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| C \| applePayReimport | unfiled | critical | 11 | 44 | 40 / 4 / 0 | 67,564 / 2,144 / 13,874 | #58271 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| C \| d19Yes | D19 | critical | 11 | 25 | 18 / 7 / 0 | 152,697 / 26,151 / 152,697 | #26674 Pacific/Auckland | 8 events, 1 check days (shrunk) |
| Due \| takeout | MR-12 | critical | 11 | 67 | 62 / 5 / 0 | 202,948 / 8,966 / 53,248 | #17308 America/New_York | 4 events, 1 check days (shrunk) |
| L \| preTrackingCard | ruling C1 | critical | 11 | 58 | 49 / 9 / 0 | 264,049 / 13,554 / 264,049 | #70724 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| most \| balanceDayAutoItem | MR-01 | critical | 11 | 23 | 12 / 11 / 0 | 202,194 / 5,225 / 174,407 | #47550 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| Rcv \| delete | unfiled | medium | 11 | 61 | 61 / 0 / 0 | 1,386,300 / 306,869 / 1,386,300 | #83897 UTC | 3 events, 1 check days (shrunk) |
| SaveNow \| setSavings | MR-34 | medium | 11 | 33 | 7 / 26 / 0 | 109,680 / 25,849 / 97,667 | #34402 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| Ahead \| cardRefundD21 | D21 | high | 10 | 20 | 17 / 3 / 0 | 274,134 / 4,952 / 207,244 | #7310 America/New_York | 3 events, 1 check days (shrunk) |
| B \| preTrackingCard | ruling C1 | critical | 10 | 25 | 18 / 7 / 0 | 3,452,118 / 4,966 / 264,049 | #70724 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| C \| cardExcess | MR-29 | critical | 10 | 103 | 101 / 2 / 0 | 250,251 / 81,845 / 168,281 | #19797 America/New_York | 3 events, 1 check days (shrunk) |
| C \| d7 | MR-25 | critical | 10 | 66 | 63 / 3 / 0 | 115,795 / 15,537 / 84,693 | #60398 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| L \| afterMonthEnd | D3 | critical | 10 | 51 | 20 / 31 / 0 | 172,732 / 23,812 / 53,926 | #80141 UTC | 1 events, 1 check days (shrunk) |
| A \| autoOnlyMonth | MR-14 | critical | 9 | 45 | 37 / 8 / 0 | 65,831 / 4,618 / 65,831 | #95104 UTC | 1 events, 1 check days (shrunk) |
| A \| earlyTickNextMonth | MR-30 | critical | 9 | 43 | 2 / 41 / 0 | 802,650 / 237,591 / 802,650 | #763 America/New_York | 3 events, 1 check days (shrunk) |
| cash \| takeout | MR-12 | critical | 9 | 115 | 40 / 75 / 0 | 337,297 / 17,574 / 337,297 | #865 America/New_York | 2 events, 1 check days (shrunk) |
| DueBeforeP \| takeout | MR-12 | critical | 9 | 65 | 62 / 3 / 0 | 202,948 / 8,966 / 45,465 | #17308 America/New_York | 4 events, 1 check days (shrunk) |
| Rcv \| editTemplate | unfiled | medium | 9 | 51 | 51 / 0 / 0 | 3,690,886 / 341,652 / 3,690,886 | #12650 America/New_York | 2 events, 1 check days (shrunk) |
| Short \| laterMoneyAsPayday | MR-56 | critical | 9 | 65 | 27 / 38 / 0 | 100,430 / 13,295 / 87,575 | #55198 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| C \| cardSet | MR-28 | critical | 8 | 61 | 61 / 0 / 0 | 29,415 / 12,032 / 21,379 | #21919 America/New_York | 2 events, 1 check days (shrunk) |
| C \| incomeAhead | MR-67 | critical | 8 | 43 | 43 / 0 / 0 | 135,986 / 93,204 / 135,986 | #65486 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| Due \| editTemplate | unfiled | critical | 8 | 49 | 46 / 3 / 0 | 549,563 / 50,314 / 86,309 | #2262 America/New_York | 3 events, 1 check days (shrunk) |
| DueBeforeP \| editTemplate | unfiled | critical | 8 | 49 | 46 / 3 / 0 | 549,563 / 50,314 / 86,309 | #2262 America/New_York | 3 events, 1 check days (shrunk) |
| L \| autoOnlyMonth | MR-14 | critical | 8 | 44 | 36 / 8 / 0 | 65,831 / 4,618 / 65,831 | #95104 UTC | 3 events, 1 check days (shrunk) |
| L \| earlyTickNextMonth | MR-30 | critical | 8 | 41 | 1 / 40 / 0 | 802,650 / 67,479 / 802,650 | #763 America/New_York | 3 events, 1 check days (shrunk) |
| P \| cardCreditD21 | D21 (MR-29, MR-33) | high | 8 | 14 | 0 / 0 / 14 | – / – / – | #9754 America/New_York | 5 events, 1 check days (shrunk) |
| A \| balanceDeleted | unfiled | critical | 7 | 71 | 57 / 14 / 0 | 265,428 / 15,153 / 265,428 | #35781 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| B \| semiMonthlyMerge | MR-47 | medium | 7 | 25 | 0 / 25 / 0 | 297,007 / 16,679 / 297,007 | #52828 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| cash \| delete | unfiled | critical | 7 | 24 | 8 / 16 / 0 | 71,729 / 5,811 / 31,141 | #44577 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| L \| semiMonthlyMerge | MR-47 | critical | 7 | 34 | 17 / 17 / 0 | 763,992 / 294,315 / 763,992 | #52828 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| most \| earlyTickNextMonth | MR-30 | critical | 7 | 35 | 2 / 33 / 0 | 802,650 / 237,591 / 802,650 | #763 America/New_York | 3 events, 1 check days (shrunk) |
| S \| balanceDayAutoItem | MR-01 | medium | 7 | 51 | 29 / 22 / 0 | 239,282 / 4,623 / 239,282 | #67961 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| SaveHeld \| cardSet | MR-28 | medium | 7 | 33 | 9 / 24 / 0 | 98,145 / 1,433 / 58,341 | #67541 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| SaveHeld \| delete | unfiled | medium | 7 | 23 | 4 / 19 / 0 | 49,649 / 7,459 / 44,753 | #90200 UTC | 3 events, 1 check days (shrunk) |
| SaveNow \| cardSet | MR-28 | medium | 7 | 33 | 9 / 24 / 0 | 98,145 / 1,433 / 98,145 | #67541 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| SaveNow \| delete | unfiled | medium | 7 | 22 | 3 / 19 / 0 | 49,649 / 22,675 / 44,753 | #90200 UTC | 3 events, 1 check days (shrunk) |
| B \| balanceDeleted | unfiled | critical | 6 | 22 | 1 / 21 / 0 | 265,428 / 15,153 / 265,428 | #55198 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| B \| earlyTickNextMonth | MR-30 | critical | 6 | 23 | 2 / 21 / 0 | 802,650 / 802,650 / 802,650 | #32586 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Due \| cardSet | MR-28 | critical | 6 | 35 | 31 / 4 / 0 | 191,842 / 7,089 / 21,168 | #43400 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| DueBeforeP \| cardSet | MR-28 | critical | 6 | 35 | 31 / 4 / 0 | 191,842 / 7,089 / 21,168 | #43400 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| L \| refundToCard | MR-69 | critical | 6 | 44 | 13 / 31 / 0 | 168,281 / 78,036 / 168,281 | #33981 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| P \| d19Setup | D19 | high | 6 | 15 | 0 / 0 / 15 | – / – / – | #57284 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| Rcv \| cardSet | MR-28 | medium | 6 | 39 | 39 / 0 / 0 | 1,090,420 / 403,088 / 1,090,420 | #55491 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| Rcv \| setSavings | MR-34 | medium | 6 | 30 | 30 / 0 / 0 | 1,163,676 / 400,117 / 1,163,676 | #59770 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| runOut \| legacy | D3/§10 | critical | 6 | 19 | 9 / 10 / 0 | – / – / – | #16445 America/New_York | 2 events, 1 check days (shrunk) |
| S \| rollover | D3 | medium | 6 | 77 | 42 / 35 / 0 | 763,992 / 14,915 / 548,234 | #38473 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| SaveM \| d22Delete | D22 (MR-25) | medium | 6 | 40 | 24 / 16 / 0 | 1,157,679 / 90,916 / 1,157,679 | #73431 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| C \| d19WrongAnswer | D19 | critical | 5 | 19 | 17 / 2 / 0 | 278,455 / 6,802 / 278,455 | #73025 Pacific/Honolulu | 6 events, 1 check days (shrunk) |
| DueBeforeP \| earlyTickNextMonth | MR-30 | critical | 5 | 5 | 1 / 4 / 0 | 802,650 / 15,872 / 802,650 | #32586 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Exp \| d19Unanswered | D19 | medium | 5 | 12 | 11 / 1 / 0 | 477,990 / 104,651 / 477,990 | #61281 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| most \| autoOnlyMonth | MR-14 | critical | 5 | 23 | 17 / 6 / 0 | 65,831 / 7,294 / 65,831 | #17862 America/New_York | 2 events, 1 check days (shrunk) |
| most \| balanceDeleted | unfiled | critical | 5 | 62 | 53 / 9 / 0 | 265,428 / 13,942 / 265,428 | #35781 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| P \| d19No | D19 | high | 5 | 7 | 0 / 0 / 7 | – / – / – | #82073 UTC | 6 events, 1 check days (shrunk) |
| R \| balanceDeleted | unfiled | critical | 5 | 57 | 31 / 26 / 0 | 556,441 / 17,447 / 556,441 | #91017 UTC | 3 events, 1 check days (shrunk) |
| R \| lateTickLastMonth | MR-07 | critical | 5 | 38 | 16 / 22 / 0 | 594,185 / 132,012 / 594,185 | #4553 America/New_York | 2 events, 1 check days (shrunk) |
| R \| refundToCard | MR-69 | critical | 5 | 34 | 4 / 30 / 0 | 170,127 / 78,036 / 170,127 | #49994 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| S \| delete | unfiled | medium | 5 | 35 | 20 / 15 / 0 | 99,297 / 38,514 / 99,297 | #44577 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| A \| refundToCard | MR-69 | medium | 4 | 18 | 0 / 18 / 0 | 176,780 / 535 / 176,780 | #33981 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| B \| autoOnlyMonth | MR-14 | critical | 4 | 24 | 3 / 21 / 0 | 65,831 / 913 / 65,831 | #74223 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| B \| refundToCard | MR-69 | critical | 4 | 9 | 2 / 7 / 0 | 207,031 / 9,185 / 207,031 | #54182 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| C \| takeout | MR-12 | critical | 4 | 41 | 32 / 9 / 0 | 97,644 / 8,174 / 97,644 | #865 America/New_York | 3 events, 1 check days (shrunk) |
| cash \| cardSet | MR-28 | critical | 4 | 18 | 18 / 0 / 0 | 34,421 / 2,271 / 34,421 | #19797 America/New_York | 2 events, 1 check days (shrunk) |
| Due \| autoOnlyMonth | MR-14 | critical | 4 | 15 | 14 / 1 / 0 | 63,876 / 7,294 / 63,876 | #63539 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| Due \| earlyTickNextMonth | MR-30 | high | 4 | 4 | 0 / 4 / 0 | 802,650 / 15,872 / 802,650 | #32586 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Due \| setSavings | MR-34 | critical | 4 | 6 | 5 / 1 / 0 | 301,246 / 8,964 / 301,246 | #24190 America/New_York | 3 events, 1 check days (shrunk) |
| DueBeforeP \| autoOnlyMonth | MR-14 | critical | 4 | 15 | 14 / 1 / 0 | 63,876 / 7,294 / 63,876 | #63539 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| DueBeforeP \| setSavings | MR-34 | critical | 4 | 6 | 5 / 1 / 0 | 301,246 / 8,964 / 301,246 | #24190 America/New_York | 3 events, 1 check days (shrunk) |
| P \| d19Yes | D19 | high | 4 | 5 | 0 / 0 / 5 | – / – / – | #39293 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Rcv \| income | MR-67 | medium | 4 | 25 | 25 / 0 / 0 | 4,446,481 / 1,994,537 / 4,446,481 | #92596 UTC | 1 events, 1 check days (shrunk) |
| Rcv \| semiMonthlyMerge | MR-47 | medium | 4 | 26 | 26 / 0 / 0 | 3,278,402 / 321,183 / 3,278,402 | #12609 America/New_York | 1 events, 1 check days (shrunk) |
| SaveHeld \| saving | MR-57 | medium | 4 | 13 | 1 / 12 / 0 | 18,923 / 7,095 / 18,923 | #38473 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| SaveNow \| saving | MR-57 | medium | 4 | 13 | 1 / 12 / 0 | 18,923 / 7,095 / 18,923 | #38473 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| Short \| autoOnlyMonth | MR-14 | critical | 4 | 24 | 22 / 2 / 0 | 168,281 / 4,618 / 168,281 | #95104 UTC | 3 events, 1 check days (shrunk) |
| Short \| balanceDayAutoItem | MR-01 | critical | 4 | 22 | 4 / 18 / 0 | 342,358 / 29,554 / 342,358 | #25822 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| Short \| semiMonthlyMerge | MR-47 | critical | 4 | 35 | 25 / 10 / 0 | 763,992 / 25,472 / 763,992 | #27871 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| C \| refundToCard | MR-69 | medium | 3 | 25 | 0 / 25 / 0 | 78,036 / 78,036 / 78,036 | #33981 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| C \| setSavings | MR-34 | critical | 3 | 21 | 20 / 1 / 0 | 176,505 / 176,505 / 176,505 | #16787 America/New_York | 4 events, 1 check days (shrunk) |
| cash \| balanceDeleted | unfiled | critical | 3 | 30 | 18 / 12 / 0 | 265,428 / 13,942 / 265,428 | #30737 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| cash \| earlyTickNextMonth | MR-30 | critical | 3 | 3 | 2 / 1 / 0 | 52,682 / 23,622 / 52,682 | #763 America/New_York | 6 events, 1 check days (shrunk) |
| cash \| setSavings | MR-34 | medium | 3 | 14 | 0 / 14 / 0 | 425,414 / 504 / 425,414 | #52911 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| DueBeforeP \| laterMoneyAsPayday | MR-56 | critical | 3 | 46 | 46 / 0 / 0 | 4,524 / 2,422 / 4,524 | #29931 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| Exp \| d7 | MR-25 | medium | 3 | 20 | 20 / 0 / 0 | 391,451 / 288,147 / 391,451 | #78628 UTC | 3 events, 1 check days (shrunk) |
| most \| refundToCard | MR-69 | medium | 3 | 10 | 0 / 10 / 0 | 176,780 / 535 / 176,780 | #33981 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| P \| cardRefundD21 | D21 | high | 3 | 3 | 0 / 0 / 3 | – / – / – | #69626 Pacific/Honolulu | 15 events, 1 check days (budget) |
| Rcv \| directDeposit | MR-06 | medium | 3 | 18 | 18 / 0 / 0 | 302,974 / 49,561 / 302,974 | #38473 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| Rcv \| lateTickLastMonth | MR-07 | medium | 3 | 16 | 16 / 0 / 0 | 594,185 / 447,253 / 594,185 | #48284 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| runOut \| unclassified | unclassified | high | 3 | 4 | 0 / 4 / 0 | – / – / – | #35985 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| S \| earlyTickNextMonth | MR-30 | medium | 3 | 18 | 1 / 17 / 0 | 67,479 / 67,479 / 67,479 | #763 America/New_York | 2 events, 1 check days (shrunk) |
| SaveM \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 3 | 16 | 1 / 15 / 0 | 44,711 / 44,711 / 44,711 | #44014 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| SaveM \| d19Setup | D19 | medium | 3 | 9 | 1 / 8 / 0 | 175,877 / 85,197 / 175,877 | #60940 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| Short \| earlyTickNextMonth | MR-30 | critical | 3 | 10 | 2 / 8 / 0 | 264,049 / 46,679 / 264,049 | #30484 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| A \| lateTickLastMonth | MR-07 | critical | 2 | 26 | 26 / 0 / 0 | 132,654 / 132,012 / 132,654 | #1169 America/New_York | 2 events, 1 check days (shrunk) |
| Ahead \| applePayReimport | unfiled | high | 2 | 2 | 1 / 1 / 0 | 410,365 / 1,384 / 410,365 | #23842 America/New_York | 4 events, 1 check days (shrunk) |
| Ahead \| incomeAhead | MR-67 | high | 2 | 4 | 0 / 4 / 0 | 982 / 193 / 982 | #95474 UTC | 1 events, 1 check days (shrunk) |
| Ahead \| payRest | MR-08 | high | 2 | 11 | 10 / 1 / 0 | 131,603 / 5,482 / 131,603 | #59175 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| cash \| afterMonthEnd | D3 | critical | 2 | 21 | 20 / 1 / 0 | 172,732 / 23,812 / 23,812 | #93430 UTC | 1 events, 1 check days (shrunk) |
| Due \| balanceDayAutoItem | MR-01 | critical | 2 | 2 | 2 / 0 / 0 | 14,090 / 5,507 / 14,090 | #47550 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| DueBeforeP \| balanceDayAutoItem | MR-01 | critical | 2 | 2 | 2 / 0 / 0 | 14,090 / 5,507 / 14,090 | #47550 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| Exp \| migratedMidMonth | D20 | medium | 2 | 10 | 10 / 0 / 0 | 329,744 / 329,744 / 329,744 | #64817 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| L \| balanceDeleted | unfiled | critical | 2 | 27 | 22 / 5 / 0 | 265,428 / 13,942 / 265,428 | #39641 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| L \| lateTickLastMonth | MR-07 | critical | 2 | 26 | 26 / 0 / 0 | 132,012 / 132,012 / 132,012 | #1169 America/New_York | 2 events, 1 check days (shrunk) |
| P \| d19WrongAnswer | D19 | high | 2 | 2 | 0 / 0 / 2 | – / – / – | #79891 UTC | 3 events, 1 check days (shrunk) |
| Rcv \| balanceDeleted | unfiled | medium | 2 | 10 | 10 / 0 / 0 | 579,041 / 399,730 / 579,041 | #39641 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Rcv \| earlyTickNextMonth | MR-30 | medium | 2 | 10 | 7 / 3 / 0 | 305,820 / 53,070 / 305,820 | #37631 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| Rcv \| refundToCard | MR-69 | medium | 2 | 7 | 6 / 1 / 0 | 207,031 / 101,020 / 207,031 | #49994 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| runOut \| payRest | MR-08 | high | 2 | 2 | 0 / 2 / 0 | – / – / – | #59175 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| S \| autoOnlyMonth | MR-14 | medium | 2 | 31 | 14 / 17 / 0 | 1,630 / 1,630 / 1,630 | #74223 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| S \| cardSet | MR-28 | medium | 2 | 23 | 23 / 0 / 0 | 196,290 / 196,290 / 196,290 | #74071 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| SaveHeld \| balanceDayAutoItem | MR-01 | low | 2 | 2 | 0 / 2 / 0 | 78,512 / 44,922 / 78,512 | #67961 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| SaveHeld \| preSetupHistory | unfiled (ruling) | medium | 2 | 2 | 1 / 1 / 0 | 1 / 1 / 1 | #20079 America/New_York | 1 events, 1 check days (shrunk) |
| SaveHeld \| refundToCard | MR-69 | medium | 2 | 5 | 1 / 4 / 0 | 30,251 / 279 / 30,251 | #60191 Pacific/Honolulu | 7 events, 1 check days (shrunk) |
| SaveM \| d19No | D19 | medium | 2 | 7 | 6 / 1 / 0 | 114,950 / 31,584 / 114,950 | #68182 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| SaveM \| delete | unfiled | medium | 2 | 27 | 27 / 0 / 0 | 275,825 / 66,073 / 275,825 | #34921 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| SaveM \| partnerDuplicateTick | MR-18 | medium | 2 | 20 | 19 / 1 / 0 | 104,031 / 104,031 / 104,031 | #80874 UTC | 2 events, 1 check days (shrunk) |
| SaveM \| unlinkedPayment | MR-08 | medium | 2 | 8 | 1 / 7 / 0 | 154,633 / 88,440 / 154,633 | #15294 America/New_York | 5 events, 1 check days (shrunk) |
| SaveNow \| preSetupHistory | unfiled (ruling) | medium | 2 | 2 | 1 / 1 / 0 | 1 / 1 / 1 | #20079 America/New_York | 1 events, 1 check days (shrunk) |
| SaveNow \| refundToCard | MR-69 | medium | 2 | 5 | 1 / 4 / 0 | 30,251 / 279 / 30,251 | #60191 Pacific/Honolulu | 7 events, 1 check days (shrunk) |
| Short \| balanceDeleted | unfiled | critical | 2 | 9 | 4 / 5 / 0 | 157,776 / 157,776 / 157,776 | #39641 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| A \| savingWithoutIncome | MR-22 | medium | 1 | 1 | 0 / 1 / 0 | 15,793 / 15,793 / 15,793 | #37314 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| A \| takeoutBeyondSavings | MR-39 | medium | 1 | 2 | 0 / 2 / 0 | 5,838 / 5,838 / 5,838 | #30310 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| Ahead \| monthEndProtection | MR-04 | high | 1 | 2 | 2 / 0 / 0 | 2,416 / 2,232 / 2,416 | #58135 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| Ahead \| takeout | MR-12 | high | 1 | 23 | 0 / 23 / 0 | 736,450 / 679,800 / 736,450 | #48765 Pacific/Auckland | 5 events, 1 check days (shrunk) |
| Ahead \| unlinkedPayment | MR-08 | high | 1 | 2 | 0 / 2 / 0 | 344,426 / 2,025 / 344,426 | #58537 Pacific/Honolulu | 6 events, 1 check days (shrunk) |
| Ahead \| v1PhoneBalance | D20 (P-8) | high | 1 | 2 | 2 / 0 / 0 | 21 / 21 / 21 | #44258 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| B \| afterMonthEnd | D3 | medium | 1 | 2 | 0 / 2 / 0 | 28,192 / 28,192 / 28,192 | #8958 America/New_York | 1 events, 1 check days (shrunk) |
| C \| autoOnlyMonth | MR-14 | critical | 1 | 5 | 5 / 0 / 0 | 5,487 / 5,487 / 5,487 | #95104 UTC | 4 events, 1 check days (shrunk) |
| C \| legacy | D3/§10 | critical | 1 | 10 | 10 / 0 / 0 | 244,391 / 244,391 / 244,391 | #78563 UTC | 9 events, 1 check days (shrunk) |
| C \| payRest | MR-08 | critical | 1 | 3 | 3 / 0 / 0 | 775 / 775 / 775 | #16576 America/New_York | 3 events, 1 check days (shrunk) |
| cash \| balanceDayAutoItem | MR-01 | critical | 1 | 7 | 3 / 4 / 0 | 5,225 / 5,225 / 5,225 | #9274 America/New_York | 2 events, 1 check days (shrunk) |
| cash \| lateTickLastMonth | MR-07 | critical | 1 | 10 | 10 / 0 / 0 | 33,415 / 33,415 / 33,415 | #1169 America/New_York | 6 events, 1 check days (shrunk) |
| cash \| refundToCard | MR-69 | medium | 1 | 7 | 0 / 7 / 0 | 15,541 / 9,185 / 15,541 | #92663 UTC | 4 events, 1 check days (shrunk) |
| Due \| refundToCard | MR-69 | high | 1 | 1 | 0 / 1 / 0 | 156,834 / 156,834 / 156,834 | #41113 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| DueBeforeP \| refundToCard | MR-69 | high | 1 | 1 | 0 / 1 / 0 | 156,834 / 156,834 / 156,834 | #41113 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| Exp \| refundToCard | MR-69 | medium | 1 | 1 | 1 / 0 / 0 | 207,031 / 207,031 / 207,031 | #54182 Pacific/Honolulu | 5 events, 1 check days (shrunk) |
| Exp \| unlinkedPayment | MR-08 | medium | 1 | 1 | 1 / 0 / 0 | 763,644 / 763,644 / 763,644 | #25810 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| Exp \| v1PhoneBalance | D20 (P-8) | medium | 1 | 4 | 4 / 0 / 0 | 1,528,085 / 1,528,085 / 1,528,085 | #79670 UTC | 6 events, 1 check days (shrunk) |
| L \| takeoutBeyondSavings | MR-39 | medium | 1 | 2 | 0 / 2 / 0 | 5,838 / 5,838 / 5,838 | #30310 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| most \| lateTickLastMonth | MR-07 | critical | 1 | 10 | 10 / 0 / 0 | 33,415 / 33,415 / 33,415 | #1169 America/New_York | 6 events, 1 check days (shrunk) |
| most \| takeoutBeyondSavings | MR-39 | medium | 1 | 2 | 0 / 2 / 0 | 5,838 / 5,838 / 5,838 | #30310 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| P \| d19Unanswered | D19 | high | 1 | 1 | 0 / 0 / 1 | – / – / – | #11625 America/New_York | 7 events, 1 check days (shrunk) |
| P \| earlyTickNextMonth | MR-30 | high | 1 | 2 | 0 / 0 / 2 | – / – / – | #568 America/New_York | 1 events, 1 check days (shrunk) |
| R \| balanceDayAutoItem | MR-01 | critical | 1 | 19 | 5 / 14 / 0 | 104,438 / 29,554 / 104,438 | #99486 UTC | 2 events, 1 check days (shrunk) |
| runOut \| afterMonthEnd | D3 | high | 1 | 1 | 0 / 1 / 0 | – / – / – | #93430 UTC | 2 events, 1 check days (shrunk) |
| runOut \| autoOnlyMonth | MR-14 | high | 1 | 1 | 0 / 1 / 0 | – / – / – | #73558 Pacific/Honolulu | 8 events, 1 check days (shrunk) |
| runOut \| earlyTickNextMonth | MR-30 | high | 1 | 2 | 0 / 2 / 0 | – / – / – | #15141 America/New_York | 5 events, 1 check days (shrunk) |
| runOut \| takeout | MR-12 | high | 1 | 2 | 0 / 2 / 0 | – / – / – | #73846 Pacific/Honolulu | 5 events, 1 check days (shrunk) |
| runOut \| unlinkedPayment | MR-08 | critical | 1 | 4 | 4 / 0 / 0 | – / – / – | #56577 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| S \| balanceDeleted | unfiled | medium | 1 | 4 | 4 / 0 / 0 | 22,600 / 22,600 / 22,600 | #39641 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| S \| lateTickLastMonth | MR-07 | medium | 1 | 16 | 16 / 0 / 0 | 132,012 / 132,012 / 132,012 | #73922 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| S \| preTrackingCard | ruling C1 | medium | 1 | 19 | 19 / 0 / 0 | 13,554 / 8,118 / 13,554 | #78781 UTC | 2 events, 1 check days (shrunk) |
| S \| takeoutBeyondSavings | MR-39 | low | 1 | 2 | 0 / 2 / 0 | 5,838 / 5,838 / 5,838 | #30310 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| SaveHeld \| autoOnlyMonth | MR-14 | medium | 1 | 1 | 1 / 0 / 0 | 1,319 / 1,319 / 1,319 | #26946 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| SaveHeld \| takeoutBeyondSavings | MR-39 | low | 1 | 2 | 0 / 2 / 0 | 5,838 / 5,838 / 5,838 | #30310 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| SaveM \| applePayReimport | unfiled | medium | 1 | 8 | 8 / 0 / 0 | 2,325 / 2,325 / 2,325 | #59015 Pacific/Honolulu | 5 events, 1 check days (shrunk) |
| SaveM \| d19Unanswered | D19 | low | 1 | 1 | 0 / 1 / 0 | 503,732 / 503,732 / 503,732 | #98617 UTC | 5 events, 1 check days (shrunk) |
| SaveM \| d19Yes | D19 | medium | 1 | 7 | 7 / 0 / 0 | 79,900 / 79,900 / 79,900 | #44941 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| SaveM \| d7 | MR-25 | medium | 1 | 7 | 7 / 0 / 0 | 48,879 / 48,879 / 48,879 | #18129 America/New_York | 5 events, 1 check days (shrunk) |
| SaveM \| incomeAhead | MR-67 | medium | 1 | 10 | 10 / 0 / 0 | 30,459 / 30,459 / 30,459 | #10487 America/New_York | 4 events, 1 check days (shrunk) |
| SaveM \| legacy | D3/§10 | low | 1 | 24 | 0 / 24 / 0 | 72,551 / 72,551 / 72,551 | #66468 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| SaveM \| takeout | MR-12 | low | 1 | 23 | 0 / 23 / 0 | 113,300 / 113,300 / 113,300 | #48765 Pacific/Auckland | 5 events, 1 check days (shrunk) |
| SaveNow \| autoOnlyMonth | MR-14 | medium | 1 | 1 | 1 / 0 / 0 | 1,319 / 1,319 / 1,319 | #26946 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| SaveNow \| balanceDayAutoItem | MR-01 | low | 1 | 1 | 0 / 1 / 0 | 44,922 / 44,922 / 44,922 | #67961 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| Short \| lateTickLastMonth | MR-07 | critical | 1 | 16 | 16 / 0 / 0 | 132,654 / 132,012 / 132,654 | #73922 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| Short \| refundToCard | MR-69 | high | 1 | 3 | 0 / 3 / 0 | 9,185 / 9,185 / 9,185 | #92663 UTC | 4 events, 1 check days (shrunk) |
| Short \| savingWithoutIncome | MR-22 | high | 1 | 1 | 0 / 1 / 0 | 15,793 / 15,793 / 15,793 | #37314 Pacific/Auckland | 2 events, 1 check days (shrunk) |

#### P3 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| cardPayL | 289,576 | 100,000 | 31,549 | 12,426 | 0 / 31,549 / 0 | 0 / 12,426 | 7,003 | 703 | 7,003 |
| addThenDelete | 2,543,994 | 83,925 | 12 | 1 | 12 / 0 / 0 | 1 / 0 | 38,979 | 38,979 | 38,979 |
| balanceB | 560,229 | 90,251 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| cardPayToday | 82,272 | 36,914 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkH | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkM | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| entryOrder | 2,652,926 | 93,145 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| most | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| purchaseL | 289,576 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| tickL | 213,494 | 86,173 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| todayLeft | 1,344,026 | 99,546 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P3 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| cardPayL \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 12,426 | 31,549 | 0 / 31,549 / 0 | 7,003 / 703 / 7,003 | #42722 Pacific/Auckland | 0 events, 1 check days (shrunk) |
| addThenDelete \| d22Delete | D22 (MR-25) | critical | 1 | 12 | 12 / 0 / 0 | 38,979 / 38,979 / 38,979 | #46575 Pacific/Auckland | 9 events, 1 check days (shrunk) |

#### P4 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| committed | 163,411 | 64,986 | 2 | 2 | 2 / 0 / 0 | 2 / 0 | 8,232 | 1,574 | 8,232 |
| B | 4,009,245 | 64,986 | 1 | 1 | 1 / 0 / 0 | 1 / 0 | 15,414 | 15,414 | 15,414 |

#### P4 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| B \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 1 | 1 | 1 / 0 / 0 | 15,414 / 15,414 / 15,414 | #59655 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| committed \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 1 | 1 | 1 / 0 / 0 | 1,574 / 1,574 / 1,574 | #74205 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| committed \| migratedMidMonth | D20 | critical | 1 | 1 | 1 / 0 / 0 | 8,232 / 8,232 / 8,232 | #20885 America/New_York | 1 events, 1 check days (shrunk) |

#### P5 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| noShortfall | 633,791 | 60,598 | 1,274 | 567 | 1,274 / 0 / 0 | 567 / 0 | 2,476,171 | 90,706 | 580,258 |
| todayPositive | 633,791 | 60,598 | 1,099 | 478 | 1,099 / 0 / 0 | 478 / 0 | 897,277 | 9,836 | 158,603 |

#### P5 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| noShortfall \| d22Delete | D22 (MR-25) | critical | 123 | 248 | 248 / 0 / 0 | 1,951,324 / 71,989 / 575,431 | #54743 Pacific/Honolulu | 5 events, 1 check days (shrunk) |
| noShortfall \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 100 | 204 | 204 / 0 / 0 | 1,300,935 / 83,751 / 689,017 | #34158 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| todayPositive \| d22Delete | D22 (MR-25) | critical | 96 | 195 | 195 / 0 / 0 | 300,547 / 7,307 / 108,530 | #54743 Pacific/Honolulu | 5 events, 1 check days (shrunk) |
| noShortfall \| partnerDuplicateTick | MR-18 | critical | 95 | 219 | 219 / 0 / 0 | 1,589,035 / 104,442 / 486,824 | #21910 America/New_York | 2 events, 1 check days (shrunk) |
| todayPositive \| partnerDuplicateTick | MR-18 | critical | 85 | 199 | 199 / 0 / 0 | 371,149 / 12,279 / 147,120 | #21910 America/New_York | 2 events, 1 check days (shrunk) |
| todayPositive \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 76 | 159 | 159 / 0 / 0 | 895,897 / 8,184 / 128,472 | #34158 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| noShortfall \| migratedMidMonth | D20 | critical | 72 | 229 | 229 / 0 / 0 | 1,872,138 / 136,828 / 647,532 | #88863 UTC | 1 events, 1 check days (shrunk) |
| todayPositive \| migratedMidMonth | D20 | critical | 64 | 207 | 207 / 0 / 0 | 897,277 / 11,642 / 274,845 | #88863 UTC | 1 events, 1 check days (shrunk) |
| noShortfall \| applePayReimport | unfiled | critical | 27 | 74 | 74 / 0 / 0 | 1,026,155 / 108,777 / 510,329 | #48261 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| todayPositive \| applePayReimport | unfiled | critical | 26 | 67 | 67 / 0 / 0 | 135,067 / 7,639 / 58,894 | #48261 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| noShortfall \| d19Setup | D19 | critical | 22 | 32 | 32 / 0 / 0 | 2,476,171 / 44,072 / 191,789 | #54269 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| noShortfall \| v1PhoneBalance | D20 (P-8) | critical | 22 | 40 | 40 / 0 / 0 | 306,494 / 46,175 / 241,730 | #61344 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| noShortfall \| d7 | MR-25 | critical | 21 | 63 | 63 / 0 / 0 | 1,412,497 / 104,708 / 887,861 | #62832 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| todayPositive \| d19Setup | D19 | critical | 21 | 30 | 30 / 0 / 0 | 222,229 / 6,202 / 196,194 | #54269 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| todayPositive \| d7 | MR-25 | critical | 21 | 63 | 63 / 0 / 0 | 743,789 / 12,602 / 216,247 | #62832 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| noShortfall \| d19No | D19 | critical | 19 | 35 | 35 / 0 / 0 | 894,769 / 54,609 / 803,757 | #38444 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| noShortfall \| d19WrongAnswer | D19 | critical | 17 | 26 | 26 / 0 / 0 | 860,884 / 52,190 / 851,380 | #20232 America/New_York | 2 events, 1 check days (shrunk) |
| todayPositive \| v1PhoneBalance | D20 (P-8) | critical | 16 | 35 | 35 / 0 / 0 | 98,913 / 7,208 / 80,616 | #61344 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| noShortfall \| d19Yes | D19 | critical | 15 | 29 | 29 / 0 / 0 | 367,050 / 62,178 / 366,633 | #91793 UTC | 2 events, 1 check days (shrunk) |
| todayPositive \| d19WrongAnswer | D19 | critical | 15 | 24 | 24 / 0 / 0 | 168,332 / 10,297 / 149,809 | #20232 America/New_York | 2 events, 1 check days (shrunk) |
| todayPositive \| d19No | D19 | critical | 14 | 27 | 27 / 0 / 0 | 159,079 / 12,586 / 142,620 | #38444 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| noShortfall \| cardRefundD21 | D21 | critical | 12 | 27 | 27 / 0 / 0 | 470,293 / 87,820 / 397,763 | #75536 UTC | 5 events, 1 check days (shrunk) |
| todayPositive \| d19Yes | D19 | critical | 12 | 25 | 25 / 0 / 0 | 155,000 / 7,020 / 114,611 | #91793 UTC | 2 events, 1 check days (shrunk) |
| todayPositive \| cardRefundD21 | D21 | critical | 11 | 24 | 24 / 0 / 0 | 65,135 / 13,467 / 50,674 | #75536 UTC | 5 events, 1 check days (shrunk) |
| noShortfall \| d19Unanswered | D19 | critical | 9 | 15 | 15 / 0 / 0 | 877,880 / 36,338 / 877,880 | #97127 UTC | 3 events, 1 check days (shrunk) |
| todayPositive \| d19Unanswered | D19 | critical | 9 | 14 | 14 / 0 / 0 | 353,375 / 8,077 / 353,375 | #97127 UTC | 3 events, 1 check days (shrunk) |
| noShortfall \| incomeAhead | MR-67 | critical | 6 | 11 | 11 / 0 / 0 | 440,710 / 133,421 / 440,710 | #45249 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| todayPositive \| incomeAhead | MR-67 | critical | 5 | 8 | 8 / 0 / 0 | 35,610 / 9,373 / 35,610 | #40497 Pacific/Auckland | 6 events, 1 check days (budget) |
| noShortfall \| legacy | D3/§10 | critical | 3 | 17 | 17 / 0 / 0 | 690,425 / 147,355 / 690,425 | #68614 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| todayPositive \| legacy | D3/§10 | critical | 3 | 17 | 17 / 0 / 0 | 237,187 / 4,731 / 237,187 | #68614 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| noShortfall \| payRest | MR-08 | critical | 2 | 3 | 3 / 0 / 0 | 9,287 / 9,287 / 9,287 | #80027 UTC | 7 events, 1 check days (shrunk) |
| todayPositive \| payRest | MR-08 | critical | 2 | 3 | 3 / 0 / 0 | 3,410 / 169 / 3,410 | #80027 UTC | 7 events, 1 check days (shrunk) |
| noShortfall \| setSavings | MR-34 | critical | 1 | 1 | 1 / 0 / 0 | 467 / 467 / 467 | #40554 Pacific/Auckland | 14 events, 1 check days (shrunk) |
| noShortfall \| takeout | MR-12 | critical | 1 | 1 | 1 / 0 / 0 | 139,680 / 139,680 / 139,680 | #86459 UTC | 22 events, 1 check days (shrunk) |
| todayPositive \| setSavings | MR-34 | critical | 1 | 1 | 1 / 0 / 0 | 187 / 187 / 187 | #40554 Pacific/Auckland | 14 events, 1 check days (shrunk) |
| todayPositive \| takeout | MR-12 | critical | 1 | 1 | 1 / 0 / 0 | 6,691 / 6,691 / 6,691 | #86459 UTC | 22 events, 1 check days (shrunk) |

#### P6 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| applePay | 763,164 | 96,707 | 15 | 4 | 15 / 0 / 0 | 4 / 0 | 24,976 | 643 | 24,976 |
| partner | 763,164 | 96,707 | 15 | 4 | 15 / 0 / 0 | 4 / 0 | 24,976 | 643 | 24,976 |
| quickAdd | 763,164 | 96,707 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| receipt | 763,164 | 96,707 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P6 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| applePay \| entryMethod | unfiled | critical | 4 | 15 | 15 / 0 / 0 | 24,976 / 643 / 24,976 | #24783 America/New_York | 3 events, 1 check days (shrunk) |
| partner \| partnerOrder | MR-15 | critical | 4 | 15 | 15 / 0 / 0 | 24,976 / 643 / 24,976 | #24783 America/New_York | 3 events, 1 check days (shrunk) |

#### P7 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| dayD | 198,151 | 92,690 | 1,471 | 1,433 | 1,464 / 7 / 0 | 1,426 / 7 | 33,156,882 | 1 | 1 |
| after | 1,659,321 | 85,363 | 95 | 95 | 95 / 0 / 0 | 95 / 0 | 1,719,040 | 3,672 | 106,777 |
| before | 964,713 | 92,690 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| dragToday | 2,734,270 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| frozen | 440,130 | 72,337 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P7 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| dayD \| graphDraggedDay | D24 | critical | 1,433 | 1,471 | 1,464 / 7 / 0 | 33,156,882 / 1 / 1 | #84245 UTC | 0 events, 6 check days (shrunk) |
| after \| graphDraggedDay | D24 | critical | 95 | 95 | 95 / 0 / 0 | 1,719,040 / 3,672 / 106,777 | #70724 Pacific/Honolulu | 1 events, 2 check days (shrunk) |

#### P8 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| verdict@most+1 | 106,268 | 61,450 | 2,269 | 2,115 | 2,269 / 0 / 0 | 2,115 / 0 | – | – | – |
| verdict@most | 106,135 | 61,379 | 2,168 | 2,028 | 0 / 2,168 / 0 | 0 / 2,028 | – | – | – |
| verdict@todayLeft+1 | 196,515 | 100,000 | 383 | 375 | 199 / 184 / 0 | 195 / 183 | – | – | – |
| verdict@todayLeft | 100,905 | 59,338 | 165 | 161 | 165 / 0 / 0 | 161 / 0 | – | – | – |

#### P8 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| verdict@most+1 \| d22Delete | D22 (MR-25) | critical | 414 | 430 | 430 / 0 / 0 | – / – / – | #36477 Pacific/Auckland | 5 events, 1 check days (shrunk) |
| verdict@most+1 \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 400 | 424 | 424 / 0 / 0 | – / – / – | #14967 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most \| d22Delete | D22 (MR-25) | medium | 336 | 349 | 0 / 349 / 0 | – / – / – | #21100 America/New_York | 4 events, 1 check days (shrunk) |
| verdict@most \| cardCreditD21 | D21 (MR-29, MR-33) | medium | 334 | 347 | 0 / 347 / 0 | – / – / – | #39380 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| verdict@most+1 \| partnerDuplicateTick | MR-18 | critical | 327 | 358 | 358 / 0 / 0 | – / – / – | #38932 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| verdict@most \| partnerDuplicateTick | MR-18 | medium | 207 | 226 | 0 / 226 / 0 | – / – / – | #23572 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most \| d7 | MR-25 | medium | 173 | 188 | 0 / 188 / 0 | – / – / – | #97944 UTC | 3 events, 1 check days (shrunk) |
| verdict@most \| d19Setup | D19 | medium | 162 | 180 | 0 / 180 / 0 | – / – / – | #79769 UTC | 1 events, 1 check days (shrunk) |
| verdict@most+1 \| d19Setup | D19 | critical | 144 | 152 | 152 / 0 / 0 | – / – / – | #2836 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most \| incomeAhead | MR-67 | medium | 129 | 138 | 0 / 138 / 0 | – / – / – | #97255 UTC | 1 events, 1 check days (shrunk) |
| verdict@most+1 \| d19No | D19 | critical | 129 | 138 | 138 / 0 / 0 | – / – / – | #77662 UTC | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| d19Yes | D19 | critical | 110 | 115 | 115 / 0 / 0 | – / – / – | #6035 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@most \| applePayReimport | unfiled | medium | 106 | 118 | 0 / 118 / 0 | – / – / – | #32366 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| verdict@most \| d19No | D19 | medium | 106 | 110 | 0 / 110 / 0 | – / – / – | #82504 UTC | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| d19Unanswered | D19 | critical | 95 | 99 | 99 / 0 / 0 | – / – / – | #38621 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| verdict@most \| d19Unanswered | D19 | medium | 93 | 96 | 0 / 96 / 0 | – / – / – | #49679 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| verdict@most \| d19Yes | D19 | medium | 86 | 90 | 0 / 90 / 0 | – / – / – | #19248 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most+1 \| applePayReimport | unfiled | critical | 83 | 89 | 89 / 0 / 0 | – / – / – | #30267 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| verdict@most+1 \| migratedMidMonth | D20 | critical | 64 | 67 | 67 / 0 / 0 | – / – / – | #65501 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| verdict@most \| cardRefundD21 | D21 | medium | 63 | 69 | 0 / 69 / 0 | – / – / – | #38145 Pacific/Auckland | 5 events, 1 check days (shrunk) |
| verdict@most \| d19WrongAnswer | D19 | medium | 62 | 66 | 0 / 66 / 0 | – / – / – | #78292 UTC | 1 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 62 | 63 | 30 / 33 / 0 | – / – / – | #26181 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d22Delete | D22 (MR-25) | critical | 62 | 62 | 34 / 28 / 0 | – / – / – | #15930 America/New_York | 5 events, 1 check days (shrunk) |
| verdict@most+1 \| d19WrongAnswer | D19 | critical | 61 | 69 | 69 / 0 / 0 | – / – / – | #73025 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| verdict@most+1 \| cardRefundD21 | D21 | critical | 60 | 65 | 65 / 0 / 0 | – / – / – | #9408 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| partnerDuplicateTick | MR-18 | critical | 56 | 58 | 37 / 21 / 0 | – / – / – | #21910 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| d7 | MR-25 | critical | 53 | 64 | 64 / 0 / 0 | – / – / – | #66402 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| incomeAhead | MR-67 | critical | 49 | 51 | 51 / 0 / 0 | – / – / – | #37333 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| legacy | D3/§10 | critical | 49 | 62 | 62 / 0 / 0 | – / – / – | #71830 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| verdict@most \| migratedMidMonth | D20 | medium | 38 | 40 | 0 / 40 / 0 | – / – / – | #41676 Pacific/Auckland | 1 events, 1 check days (shrunk) |
| verdict@todayLeft \| partnerDuplicateTick | MR-18 | critical | 36 | 36 | 36 / 0 / 0 | – / – / – | #21910 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| v1PhoneBalance | D20 (P-8) | critical | 32 | 32 | 32 / 0 / 0 | – / – / – | #61344 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| migratedMidMonth | D20 | critical | 31 | 32 | 24 / 8 / 0 | – / – / – | #88417 UTC | 1 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d7 | MR-25 | critical | 27 | 30 | 12 / 18 / 0 | – / – / – | #72115 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| verdict@todayLeft \| cardCreditD21 | D21 (MR-29, MR-33) | critical | 25 | 26 | 26 / 0 / 0 | – / – / – | #39353 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| verdict@todayLeft \| d22Delete | D22 (MR-25) | critical | 25 | 25 | 25 / 0 / 0 | – / – / – | #54884 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| verdict@most \| unlinkedPayment | MR-08 | medium | 24 | 28 | 0 / 28 / 0 | – / – / – | #52828 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| verdict@most \| v1PhoneBalance | D20 (P-8) | medium | 23 | 23 | 0 / 23 / 0 | – / – / – | #55213 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d19Setup | D19 | critical | 21 | 21 | 6 / 15 / 0 | – / – / – | #34760 Pacific/Auckland | 6 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| applePayReimport | unfiled | critical | 20 | 20 | 11 / 9 / 0 | – / – / – | #32366 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| v1PhoneBalance | D20 (P-8) | critical | 20 | 20 | 12 / 8 / 0 | – / – / – | #61344 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| verdict@most \| afford | MR-40 | medium | 19 | 25 | 0 / 25 / 0 | – / – / – | #16108 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@todayLeft \| migratedMidMonth | D20 | critical | 18 | 19 | 19 / 0 / 0 | – / – / – | #88417 UTC | 2 events, 1 check days (shrunk) |
| verdict@most \| takeout | MR-12 | medium | 13 | 16 | 0 / 16 / 0 | – / – / – | #90236 UTC | 2 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| incomeAhead | MR-67 | critical | 13 | 13 | 3 / 10 / 0 | – / – / – | #11716 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most \| setSavings | MR-34 | medium | 12 | 12 | 0 / 12 / 0 | – / – / – | #9625 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most \| delete | unfiled | medium | 11 | 13 | 0 / 13 / 0 | – / – / – | #93190 UTC | 3 events, 1 check days (shrunk) |
| verdict@most \| legacy | D3/§10 | medium | 11 | 11 | 0 / 11 / 0 | – / – / – | #70802 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| verdict@todayLeft \| v1PhoneBalance | D20 (P-8) | critical | 11 | 11 | 11 / 0 / 0 | – / – / – | #61344 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d19No | D19 | critical | 11 | 11 | 3 / 8 / 0 | – / – / – | #82504 UTC | 2 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d19Yes | D19 | critical | 11 | 11 | 6 / 5 / 0 | – / – / – | #86910 UTC | 2 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d19WrongAnswer | D19 | critical | 10 | 10 | 5 / 5 / 0 | – / – / – | #89057 UTC | 1 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| legacy | D3/§10 | critical | 10 | 11 | 9 / 2 / 0 | – / – / – | #78665 UTC | 1 events, 1 check days (shrunk) |
| verdict@most+1 \| takeout | MR-12 | critical | 9 | 11 | 11 / 0 / 0 | – / – / – | #1108 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@todayLeft \| d7 | MR-25 | critical | 9 | 10 | 10 / 0 / 0 | – / – / – | #62832 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| verdict@most \| payRest | MR-08 | medium | 8 | 8 | 0 / 8 / 0 | – / – / – | #20512 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@most+1 \| cardSet | MR-28 | critical | 8 | 12 | 12 / 0 / 0 | – / – / – | #21919 America/New_York | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| payRest | MR-08 | critical | 8 | 8 | 8 / 0 / 0 | – / – / – | #53968 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| cardRefundD21 | D21 | critical | 8 | 8 | 2 / 6 / 0 | – / – / – | #65069 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| verdict@todayLeft \| applePayReimport | unfiled | critical | 7 | 7 | 7 / 0 / 0 | – / – / – | #8387 America/New_York | 3 events, 1 check days (shrunk) |
| verdict@todayLeft \| d19Yes | D19 | critical | 7 | 7 | 7 / 0 / 0 | – / – / – | #86910 UTC | 3 events, 1 check days (shrunk) |
| verdict@most+1 \| delete | unfiled | critical | 6 | 7 | 7 / 0 / 0 | – / – / – | #25620 Pacific/Auckland | 3 events, 1 check days (shrunk) |
| verdict@todayLeft \| legacy | D3/§10 | critical | 6 | 7 | 7 / 0 / 0 | – / – / – | #78665 UTC | 1 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| d19Unanswered | D19 | critical | 6 | 6 | 2 / 4 / 0 | – / – / – | #84616 UTC | 3 events, 1 check days (shrunk) |
| verdict@most+1 \| setSavings | MR-34 | critical | 4 | 4 | 4 / 0 / 0 | – / – / – | #95064 UTC | 3 events, 1 check days (shrunk) |
| verdict@todayLeft \| d19Setup | D19 | critical | 4 | 4 | 4 / 0 / 0 | – / – / – | #54269 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| verdict@todayLeft \| d19WrongAnswer | D19 | critical | 4 | 4 | 4 / 0 / 0 | – / – / – | #84147 UTC | 2 events, 1 check days (shrunk) |
| verdict@most \| cardSet | MR-28 | medium | 3 | 5 | 0 / 5 / 0 | – / – / – | #67541 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| verdict@most \| refundToCard | MR-69 | medium | 3 | 4 | 0 / 4 / 0 | – / – / – | #33981 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| verdict@todayLeft \| cardRefundD21 | D21 | critical | 3 | 3 | 3 / 0 / 0 | – / – / – | #58779 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| verdict@most \| autoOnlyMonth | MR-14 | medium | 2 | 2 | 0 / 2 / 0 | – / – / – | #5475 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@most \| balanceDayAutoItem | MR-01 | medium | 2 | 2 | 0 / 2 / 0 | – / – / – | #54486 Pacific/Honolulu | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| afford | MR-40 | critical | 2 | 3 | 3 / 0 / 0 | – / – / – | #70724 Pacific/Honolulu | 1 events, 1 check days (shrunk) |
| verdict@most+1 \| autoOnlyMonth | MR-14 | critical | 2 | 2 | 2 / 0 / 0 | – / – / – | #51871 Pacific/Honolulu | 3 events, 1 check days (shrunk) |
| verdict@most+1 \| unlinkedPayment | MR-08 | critical | 2 | 2 | 2 / 0 / 0 | – / – / – | #57094 Pacific/Honolulu | 4 events, 1 check days (shrunk) |
| verdict@todayLeft \| d19No | D19 | critical | 2 | 2 | 2 / 0 / 0 | – / – / – | #56178 Pacific/Honolulu | 13 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| setSavings | MR-34 | critical | 2 | 2 | 1 / 1 / 0 | – / – / – | #20208 America/New_York | 9 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| takeout | MR-12 | critical | 2 | 2 | 1 / 1 / 0 | – / – / – | #86459 UTC | 12 events, 1 check days (shrunk) |
| verdict@most \| balanceDeleted | unfiled | medium | 1 | 1 | 0 / 1 / 0 | – / – / – | #35781 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| verdict@most \| takeoutBeyondSavings | MR-39 | medium | 1 | 1 | 0 / 1 / 0 | – / – / – | #30310 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| balanceDayAutoItem | MR-01 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #47550 Pacific/Auckland | 2 events, 1 check days (shrunk) |
| verdict@most+1 \| balanceDeleted | unfiled | critical | 1 | 2 | 2 / 0 / 0 | – / – / – | #64562 Pacific/Honolulu | 5 events, 1 check days (shrunk) |
| verdict@most+1 \| earlyTickNextMonth | MR-30 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #763 America/New_York | 6 events, 1 check days (shrunk) |
| verdict@most+1 \| refundToCard | MR-69 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #94427 UTC | 11 events, 1 check days (shrunk) |
| verdict@todayLeft \| incomeAhead | MR-67 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #18890 America/New_York | 20 events, 20 check days (budget) |
| verdict@todayLeft \| payRest | MR-08 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #17956 America/New_York | 7 events, 1 check days (shrunk) |
| verdict@todayLeft \| setSavings | MR-34 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #40554 Pacific/Auckland | 9 events, 1 check days (shrunk) |
| verdict@todayLeft \| takeout | MR-12 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #86459 UTC | 12 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| afford | MR-40 | medium | 1 | 1 | 0 / 1 / 0 | – / – / – | #8958 America/New_York | 1 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| delete | unfiled | medium | 1 | 1 | 0 / 1 / 0 | – / – / – | #93190 UTC | 4 events, 1 check days (shrunk) |
| verdict@todayLeft+1 \| payRest | MR-08 | critical | 1 | 1 | 1 / 0 / 0 | – / – / – | #17956 America/New_York | 7 events, 1 check days (shrunk) |

#### P9 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| history | 44,790 | 14,930 | 4,485 | 2,612 | 2,069 / 2,416 / 0 | 1,824 / 1,990 | 6,059,627 | 17,756 | 562,283 |
| entries | 14,930 | 14,930 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| idempotent | 14,930 | 14,930 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| interrupted | 29,860 | 14,930 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| model | 23,451 | 17,825 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| rerun | 23,451 | 17,825 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| rerunNumbers | 23,451 | 17,825 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| version | 53,311 | 21,530 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P9 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| history \| migration | D20 | critical | 2,612 | 4,485 | 2,069 / 2,416 / 0 | 6,059,627 / 17,756 / 562,283 | #18884 America/New_York | 1 events, 1 check days (shrunk) |

#### P10 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| delta | 3,385,329 | 68,838 | 17,031 | 7,509 | 11,208 / 5,823 / 0 | 6,721 / 1,642 | 11,269,456 | 20,419 | 586,486 |
| modelB | 22,500 | 20,343 | 13 | 13 | 0 / 0 / 13 | 0 / 0 | 710,188 | 164,846 | 710,188 |
| B | 22,500 | 20,343 | 12 | 12 | 12 / 0 / 0 | 12 / 0 | 710,188 | 159,062 | 710,188 |

#### P10 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| delta \| d22Add | D22 (MR-25) | critical | 7,450 | 16,786 | 11,101 / 5,685 / 0 | 11,269,456 / 20,662 / 598,431 | #19341 America/New_York | 2 events, 1 check days (shrunk) |
| delta \| d22Delete | D22 (MR-25) | critical | 59 | 245 | 107 / 138 / 0 | 2,361,632 / 7,974 / 352,291 | #82780 UTC | 4 events, 1 check days (shrunk) |
| modelB \| d22DeleteModel | D22 (MR-25) | medium | 13 | 13 | 0 / 0 / 13 | 710,188 / 164,846 / 710,188 | #13923 America/New_York | 3 events, 1 check days (shrunk) |
| B \| d22Delete | D22 (MR-25) | critical | 12 | 12 | 12 / 0 / 0 | 710,188 / 159,062 / 710,188 | #13923 America/New_York | 3 events, 1 check days (shrunk) |

#### P11 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| B | 48,730 | 33,090 | 6 | 6 | 2 / 4 / 0 | 2 / 4 | 8,091,764 | 13,059 | 8,091,764 |
| modelB | 48,730 | 33,090 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### P11 per sub-check and cause tag

| Sub-check \| cause | MR / decision | Severity | Failing scenarios | Failed checks | Over / under / neither | \|diff\| max / median / p95 | Smallest (#index tz) | Shrunk example |
|---|---|---|---|---|---|---|---|---|
| B \| d19:payNo | D19 | medium | 3 | 3 | 0 / 3 / 0 | 8,091,764 / 174,455 / 8,091,764 | #5646 America/New_York | 2 events, 1 check days (shrunk) |
| B \| d19:billNo | D19 | critical | 1 | 1 | 1 / 0 / 0 | 6,969 / 6,969 / 6,969 | #30415 Pacific/Auckland | 4 events, 1 check days (shrunk) |
| B \| d19:billUnanswered | D19 | critical | 1 | 1 | 1 / 0 / 0 | 9,993 / 9,993 / 9,993 | #76619 UTC | 4 events, 1 check days (shrunk) |
| B \| d19:billYes | D19 | medium | 1 | 1 | 0 / 1 / 0 | 13,059 / 13,059 / 13,059 | #10750 America/New_York | 2 events, 1 check days (shrunk) |

