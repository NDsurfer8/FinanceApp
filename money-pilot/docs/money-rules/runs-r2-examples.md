# Final big runs: the smallest reproducible example of every root cause

[← Big runs](runs-r2.md) · [Every category](runs-r2-categories.md)

**Code version tested:** freeze hash `008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780`; git HEAD now `e6de588257d1eda8af6ee3b93cef4b2e8ce17195` (commits exactly the frozen tree; at the freeze `035155f472d0f27e872eac3cea5471c91e6d1a93` plus diff sha256 `66efc300ae9f5c41bb5bd35626973d242728206f6c2cd2ba05cf088a6c894259`).

Verbatim copy of `final/it2/clsA/examples-A.md` and `final/it2/clsB/examples-B.md`. Each example is the smallest shrunk scenario of its root cause: the seed and index rebuild the whole budget (`generate(seed, index)` in `tests/money/gen.ts`), and the events listed are all that remain after shrinking. Amounts are in the currency's minor units. Each root cause is also saved as a found file, a customers-found file or a named test (see [reconciliation.md](reconciliation.md) §4).

**One label to read with care.** Run B's section "G-enteredAhead (spend)" (#99844 UTC) carries the classifier's automatic label. The hand trace (`final/it2/bin/remapB.cjs`) attributes it to **F:tickOrCardDate (class F / P-2)**: a pay of Jan 31 ticked after the Feb 1 balance and answered No, and dating the tick in its due month makes it pass. It is not the fixed bug BR-6 (MR-77). Every other section's label agrees with the hand traces.

---

# Smallest shrunk example per root cause (Run A, seed 20261216, freeze 008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780)

## A.4.10 card payment before card tracking
- seed 20261216 index 8953 tz Pacific/Auckland; category P3_cardPayL_cardCreditD21; 0 events, check days [{"day":"2026-07-29","minute":854}]
- failure: a card payment of 10, 10 above what was owed and not answered, is a card credit: L unchanged (D21) at {"day":"2026-07-29","minute":854} (expected 404572, actual 404562)
- start {"day":"2026-07-29","minute":824}, opening 404572, goal 0, currency {"code":"JPY","digits":0}
- pay []
- bills []
- events:

## D-older (card payment answered older debt; order within a day)
- seed 20261216 index 24514 tz America/New_York; category P6_applePay_entryMethod; 3 events, check days [{"day":"2027-11-26","minute":1439}]
- failure: event 2 entered via applePay instead of manual changes C at {"day":"2027-11-26","minute":1439} (expected 3586, actual 0)
- start {"day":"2027-11-22","minute":1020}, opening 240723, goal 0, currency {"code":"KRW","digits":0}
- pay []
- bills []
- events:
  0. {"at":{"day":"2027-11-26","minute":889},"enteredAt":{"day":"2027-11-26","minute":895},"body":{"type":"cardPayment","amount":1260152}}
  1. {"at":{"day":"2027-11-26","minute":896},"enteredAt":{"day":"2027-11-26","minute":896},"body":{"type":"cardExcessIs","answer":"olderBalance"}}
  2. {"at":{"day":"2027-11-26","minute":436},"enteredAt":{"day":"2027-11-26","minute":1241},"body":{"type":"cardSpend","amount":3586,"name":"Pet food","category":"Shopping","method":"partner"}}

## D11:G-d11Rest
- seed 20261216 index 32469 tz America/New_York; category P2_DueBeforeP_d19Yes; 3 events, check days [{"day":"2027-01-29","minute":1439}]
- failure: DueBeforeP: model 126654 vs app 50165 at {"day":"2027-01-29","minute":1439} (expected 126654, actual 50165)
- start {"day":"2027-01-18","minute":1079}, opening 217417, goal 0, currency {"code":"USD","digits":2}
- pay [{"id":"pay2","name":"Side job","amount":35462,"rhythm":{"kind":"weekly","start":"2027-01-03"},"directDeposit":true,"from":"2027-01-01"}]
- bills [{"id":"bill1","name":"Rent","amount":203143,"rhythm":{"kind":"monthly","day":29},"autoPay":false,"amountVaries":false,"from":"2027-01-18"}]
- events:
  0. {"at":{"day":"2027-01-24","minute":468},"enteredAt":{"day":"2027-01-24","minute":468},"body":{"type":"updateBalance","typed":233955,"sameDay":[{"templateId":"pay2","occurrence":"2027-01-24","inBalance":true}]}}
  1. {"at":{"day":"2027-01-29","minute":675},"enteredAt":{"day":"2027-01-29","minute":675},"body":{"type":"tickBill","templateId":"bill1","occurrence":"2027-01-29","amount":76489,"method":"manual"}}
  2. {"at":{"day":"2027-01-29","minute":675},"enteredAt":{"day":"2027-01-29","minute":972},"body":{"type":"tickBill","templateId":"bill1","occurrence":"2027-01-29","amount":76489,"method":"partner"}}

## D11:G-d11Settled(P-3)
- seed 20261216 index 6082 tz Pacific/Auckland; category P2_Ahead_horizonD23; 2 events, check days [{"day":"2027-01-04","minute":810}]
- failure: Ahead: model 413101 vs app 390775 at {"day":"2027-01-04","minute":810} (expected 413101, actual 390775)
- start {"day":"2026-12-29","minute":1123}, opening 17638, goal 0, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Paycheck","amount":310532,"rhythm":{"kind":"monthly","day":26},"directDeposit":true,"from":"2026-12-29"}]
- bills [{"id":"bill1","name":"Rent","amount":319983,"rhythm":{"kind":"monthly","day":1},"autoPay":true,"amountVaries":false,"from":"2026-12-29"},{"id":"bill6","name":"Electric","amount":22326,"rhythm":{"kind":"monthly","day":31},"autoPay":false,"amountVaries":false,"from":"2026-12-29"}]
- events:
  0. {"at":{"day":"2027-01-01","minute":1081},"enteredAt":{"day":"2027-01-01","minute":863},"body":{"type":"tickBill","templateId":"bill6","occurrence":"2026-12-31","amount":23326,"method":"partner"}}
  1. {"at":{"day":"2027-01-01","minute":1081},"enteredAt":{"day":"2027-01-01","minute":1101},"body":{"type":"tickBill","templateId":"bill6","occurrence":"2026-12-31","amount":22326,"method":"quickAdd"}}

## D11:G-d11Shown
- seed 20261216 index 2428 tz Pacific/Auckland; category P2_Rcv_d19WrongAnswer; 2 events, check days [{"day":"2028-01-29","minute":810}]
- failure: Rcv: model 444222 vs app 444223 at {"day":"2028-01-29","minute":810} (expected 444222, actual 444223)
- start {"day":"2028-01-01","minute":560}, opening 3499990, goal 0, currency {"code":"JPY","digits":0}
- pay [{"id":"pay1","name":"Paycheck","amount":444223,"rhythm":{"kind":"twiceMonthly","days":[29,31]},"directDeposit":false,"from":"2028-01-01"}]
- bills []
- events:
  0. {"at":{"day":"2028-01-29","minute":317},"enteredAt":{"day":"2028-01-29","minute":544},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-01-29","amount":444223,"method":"manual"}}
  1. {"at":{"day":"2028-01-29","minute":317},"enteredAt":{"day":"2028-01-29","minute":569},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-01-29","amount":444222,"method":"partner"}}

## D19 answer at a balance (reading with the answer)
- seed 20261216 index 4495 tz Pacific/Auckland; category P2_SaveHeld_d19WrongAnswer; 2 events, check days [{"day":"2026-09-30","minute":810}]
- failure: SaveHeld: model 0 vs app 24600 at {"day":"2026-09-30","minute":810} (expected 0, actual 24600)
- start {"day":"2026-08-12","minute":723}, opening 351400, goal 49200, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Salary","amount":236699,"rhythm":{"kind":"twiceMonthly","days":[5,16]},"directDeposit":false,"from":"2026-08-12"}]
- bills []
- events:
  0. {"at":{"day":"2026-09-16","minute":967},"enteredAt":{"day":"2026-09-16","minute":967},"body":{"type":"updateBalance","typed":464849,"sameDay":[{"templateId":"pay1","occurrence":"2026-09-16","inBalance":true}]}}
  1. {"at":{"day":"2026-09-18","minute":928},"enteredAt":{"day":"2026-09-18","minute":928},"body":{"type":"skip","templateId":"pay1","occurrence":"2026-09-16"}}

## D:hiddenMinute (a tick made later the same day; P-1)
- seed 20261216 index 21663 tz America/New_York; category P5_noShortfall_d19Unanswered; 2 events, check days [{"day":"2027-12-26","minute":1080}]
- failure: no shortfall shown while the model is short 353937 at {"day":"2027-12-26","minute":1080} (expected "shortfall 353937", actual "today 9319")
- start {"day":"2027-12-11","minute":1188}, opening 36349, goal 0, currency {"code":"JPY","digits":0}
- pay [{"id":"pay1","name":"Salary","amount":661470,"rhythm":{"kind":"monthly","day":28},"directDeposit":false,"from":"2027-12-01"}]
- bills [{"id":"bill1","name":"Rent","amount":337109,"rhythm":{"kind":"monthly","day":26},"autoPay":false,"amountVaries":false,"from":"2027-12-11"}]
- events:
  0. {"at":{"day":"2027-12-26","minute":808},"enteredAt":{"day":"2027-12-26","minute":808},"body":{"type":"updateBalance","typed":320281}}
  1. {"at":{"day":"2027-12-26","minute":604},"enteredAt":{"day":"2027-12-26","minute":838},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2027-12-28","amount":661470,"method":"manual"}}

## D:hiddenMinute
- seed 20261216 index 4684 tz Pacific/Auckland; category P2_R_rollover; 1 events, check days [{"day":"2027-01-05","minute":540}]
- failure: R: model 2146032 vs app 1357829 at {"day":"2027-01-05","minute":540} (expected 2146032, actual 1357829)
- start {"day":"2026-12-31","minute":976}, opening 1357829, goal 0, currency {"code":"KWD","digits":3}
- pay []
- bills []
- events:
  0. {"at":{"day":"2026-12-31","minute":1318},"enteredAt":{"day":"2027-01-02","minute":603},"body":{"type":"income","amount":788203,"name":"Gift","method":"manual"}}

## F:tickOrCardDate
- seed 20261216 index 2684 tz Pacific/Auckland; category P2_runOut_migratedMidMonth; 1 events, check days [{"day":"2028-03-17","minute":5}]
- failure: runOut: model 2028-03-17 vs app null at {"day":"2028-03-17","minute":5} (expected "2028-03-17", actual null)
- start {"day":"2028-02-01","minute":593}, opening 173184, goal 0, currency {"code":"KWD","digits":3}, migratedAt {"day":"2028-03-06","minute":537}, rolloverFrom 2028-03
- pay [{"id":"pay1","name":"Wages","amount":1243420,"rhythm":{"kind":"monthly","day":29},"directDeposit":false,"from":"2028-02-01"}]
- bills [{"id":"bill6","name":"Streaming","amount":48708,"rhythm":{"kind":"monthly","day":1},"autoPay":false,"amountVaries":false,"from":"2028-02-01"}]
- events:
  0. {"at":{"day":"2028-02-29","minute":337},"enteredAt":{"day":"2028-03-06","minute":1355},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-02-29","amount":1243420,"method":"manual"}}

## G-enteredAhead (cardPayment)
- seed 20261216 index 64978 tz America/New_York; category P2_S_cardCreditD21; 2 events, check days [{"day":"2027-05-01","minute":1439}]
- failure: S: model 51304 vs app 71398 at {"day":"2027-05-01","minute":1439} (expected 51304, actual 71398)
- start {"day":"2027-04-23","minute":478}, opening 89964, goal 0, currency {"code":"EUR","digits":2}, migratedAt {"day":"2027-05-01","minute":0}, rolloverFrom 2027-05
- pay []
- bills []
- events:
  0. {"at":{"day":"2027-04-26","minute":507},"enteredAt":{"day":"2027-04-25","minute":772},"body":{"type":"cardPayment","amount":20094}}
  1. {"at":{"day":"2027-04-26","minute":770},"enteredAt":{"day":"2027-04-26","minute":770},"body":{"type":"cardSet","owed":18566}}

## G-enteredAhead (income)
- seed 20261216 index 557 tz Pacific/Auckland; category P2_L_d19No; 4 events, check days [{"day":"2028-06-30","minute":810}]
- failure: L: model 129898 vs app 117277 at {"day":"2028-06-30","minute":810} (expected 129898, actual 117277)
- start {"day":"2028-06-12","minute":459}, opening -6964, goal 0, currency {"code":"GBP","digits":2}
- pay [{"id":"pay3","name":"Freelance","amount":11434,"rhythm":{"kind":"twiceMonthly","days":[29,31]},"directDeposit":true,"from":"2028-06-12"}]
- bills []
- events:
  0. {"at":{"day":"2028-06-24","minute":648},"enteredAt":{"day":"2028-06-21","minute":1225},"body":{"type":"income","amount":12621,"name":"Tax return","method":"manual"}}
  1. {"at":{"day":"2028-06-29","minute":900},"enteredAt":{"day":"2028-06-29","minute":900},"body":{"type":"updateBalance","typed":94409,"sameDay":[{"templateId":"pay3","occurrence":"2028-06-29","inBalance":false}]}}
  2. {"at":{"day":"2028-06-28","minute":1069},"enteredAt":{"day":"2028-06-30","minute":45},"body":{"type":"confirmIncome","eventIndex":0,"amount":12621}}
  3. {"at":{"day":"2028-06-30","minute":46},"enteredAt":{"day":"2028-06-30","minute":46},"body":{"type":"wasInBalance","eventIndex":2,"answer":false}}

## G-enteredAhead (income+tickPay)
- seed 20261216 index 53717 tz America/New_York; category P8_verdict@todayLeft+1_incomeAhead; 3 events, check days [{"day":"2028-04-25","minute":540}]
- failure: price 1 (todayLeft+1; today's left 0 shown as short, model most 98607): app says no, README §6 says spread at {"day":"2028-04-25","minute":540} (expected "spread", actual "no")
- start {"day":"2028-04-06","minute":1048}, opening 25133, goal 0, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Salary","amount":129911,"rhythm":{"kind":"twiceMonthly","days":[10,25]},"directDeposit":false,"from":"2028-04-01"}]
- bills [{"id":"bill1","name":"Rent","amount":180011,"rhythm":{"kind":"monthly","day":31},"autoPay":false,"amountVaries":false,"from":"2028-04-06"}]
- events:
  0. {"at":{"day":"2028-04-13","minute":655},"enteredAt":{"day":"2028-04-09","minute":1077},"body":{"type":"income","amount":19322,"name":"Sold bike","method":"quickAdd"}}
  1. {"at":{"day":"2028-04-10","minute":444},"enteredAt":{"day":"2028-04-10","minute":766},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-04-10","amount":122574,"method":"manual"}}
  2. {"at":{"day":"2028-04-25","minute":534},"enteredAt":{"day":"2028-04-24","minute":1414},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-04-25","amount":130911,"method":"partner"}}

## G-enteredAhead (payRest)
- seed 20261216 index 797 tz Pacific/Auckland; category P2_cash_payRest; 1 events, check days [{"day":"2026-06-19","minute":1439}]
- failure: cash(t): model 395 days vs app 395 days, first difference at day #0 at {"day":"2026-06-19","minute":1439} (expected {"day":"2026-06-19","amount":20880}, actual {"day":"2026-06-19","amount":128390})
- start {"day":"2026-06-01","minute":1121}, opening 206749, goal 0, currency {"code":"EUR","digits":2}
- pay []
- bills [{"id":"bill1","name":"Rent","amount":185869,"rhythm":{"kind":"monthly","day":16},"autoPay":false,"amountVaries":false,"from":"2026-06-01"}]
- events:
  0. {"at":{"day":"2026-06-20","minute":589},"enteredAt":{"day":"2026-06-19","minute":694},"body":{"type":"payRest","templateId":"bill1","occurrence":"2026-06-16","amount":107510,"method":"manual"}}

## G-enteredAhead (tickBill)
- seed 20261216 index 934 tz Pacific/Auckland; category P2_B_unclassified; 2 events, check days [{"day":"2028-12-18","minute":5}]
- failure: B: model 389919 vs app 367302 at {"day":"2028-12-18","minute":5} (expected 389919, actual 367302)
- start {"day":"2028-12-01","minute":895}, opening 296915, goal 0, currency {"code":"USD","digits":2}
- pay []
- bills [{"id":"bill2","name":"Gym","amount":22617,"rhythm":{"kind":"monthly","day":17},"autoPay":false,"amountVaries":true,"from":"2028-12-01"}]
- events:
  0. {"at":{"day":"2028-12-17","minute":489},"enteredAt":{"day":"2028-12-16","minute":475},"body":{"type":"tickBill","templateId":"bill2","occurrence":"2028-12-17","amount":22617,"method":"manual"}}
  1. {"at":{"day":"2028-12-17","minute":1062},"enteredAt":{"day":"2028-12-17","minute":1062},"body":{"type":"updateBalance","typed":389919}}

## G-enteredAhead (tickPay)
- seed 20261216 index 69013 tz America/New_York; category P2_B_unlinkedPayment; 1 events, check days [{"day":"2027-10-25","minute":5}]
- failure: B: model 583888 vs app 359784 at {"day":"2027-10-25","minute":5} (expected 583888, actual 359784)
- start {"day":"2027-10-21","minute":952}, opening 359784, goal 0, currency {"code":"JPY","digits":0}
- pay [{"id":"pay1","name":"Paycheck","amount":223104,"rhythm":{"kind":"twiceMonthly","days":[10,25]},"directDeposit":false,"from":"2027-10-21"}]
- bills []
- events:
  0. {"at":{"day":"2027-10-25","minute":339},"enteredAt":{"day":"2027-10-24","minute":1333},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2027-10-25","amount":224104,"method":"partner"}}

## G-heldLater
- seed 20261216 index 864 tz Pacific/Auckland; category P8_verdict@most+1_v1PhoneBalance; 3 events, check days [{"day":"2027-06-16","minute":1162}]
- failure: price 3382789 (most+1; today's left 1659580 shown as today, model most 3382788): app says spread, README §6 says no at {"day":"2027-06-16","minute":1162} (expected "no", actual "spread")
- start {"day":"2027-05-25","minute":846}, opening 3028047, goal 0, currency {"code":"EUR","digits":2}
- pay []
- bills []
- events:
  0. {"at":{"day":"2027-06-07","minute":609},"enteredAt":{"day":"2027-06-02","minute":1228},"body":{"type":"spend","amount":3127,"name":"Haircut","category":"Personal Care","method":"quickAdd"}}
  1. {"at":{"day":"2027-06-07","minute":1333},"enteredAt":{"day":"2027-06-07","minute":1333},"body":{"type":"updateBalance","typed":3565041}}
  2. {"at":{"day":"2027-06-13","minute":1064},"enteredAt":{"day":"2027-06-13","minute":1064},"body":{"type":"updateBalance","typed":3385915,"v1Phone":true}}

## G-samePersonDuplicateTick (a second tick of one occurrence by the same person; P-3/P-7)
- seed 20261216 index 3803 tz Pacific/Auckland; category P8_verdict@most+1_partnerDuplicateTick; 2 events, check days [{"day":"2028-02-25","minute":1080}]
- failure: price 1418570 (most+1; today's left 717540 shown as today, model most 1418569): app says spread, README §6 says no at {"day":"2028-02-25","minute":1080} (expected "no", actual "spread")
- start {"day":"2028-02-04","minute":620}, opening 1127897, goal 0, currency {"code":"JPY","digits":0}
- pay [{"id":"pay1","name":"Salary","amount":290672,"rhythm":{"kind":"twiceMonthly","days":[10,25]},"directDeposit":false,"from":"2028-02-04"}]
- bills []
- events:
  0. {"at":{"day":"2028-02-25","minute":570},"enteredAt":{"day":"2028-02-25","minute":571},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-02-25","amount":290672,"method":"partner"}}
  1. {"at":{"day":"2028-02-25","minute":570},"enteredAt":{"day":"2028-02-25","minute":783},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-02-25","amount":290672,"method":"partner"}}

## G7 graph dragged day / later days
- seed 20261216 index 38624 tz America/New_York; category P7_dayD_graphDraggedDay; 0 events, check days [{"day":"2026-12-31","minute":1439},{"day":"2027-01-01","minute":540},{"day":"2027-01-03","minute":1080},{"day":"2027-01-05","minute":1439},{"day":"2027-01-10","minute":540},{"day":"2027-01-25","minute":5}]
- failure: tried 141816 on day +3 (read 2027-01-03): past the day's amount 94544, the dragged day must show below zero and no deeper than -47272, shows 0 short at {"day":"2027-01-06","minute":0} (expected "-47272 .. -1", actual 0)
- start {"day":"2026-12-31","minute":515}, opening 1084656, goal 0, currency {"code":"KWD","digits":3}
- pay [{"id":"pay1","name":"Salary","amount":944985,"rhythm":{"kind":"twiceMonthly","days":[10,25]},"directDeposit":true,"from":"2026-12-31"}]
- bills [{"id":"bill1","name":"Rent","amount":942840,"rhythm":{"kind":"monthly","day":1},"autoPay":false,"amountVaries":false,"from":"2026-12-31"}]
- events:

## MR-34 set savings represented as reset + move (open; found P5_noShortfall_setSavings.json)
- seed 20261216 index 11808 tz America/New_York; category P2_L_setSavings; 3 events, check days [{"day":"2026-12-31","minute":1080}]
- failure: L: model 219230 vs app 235772 at {"day":"2026-12-31","minute":1080} (expected 219230, actual 235772)
- traced: MR-34 set savings represented as reset + move (open; found P5_noShortfall_setSavings.json)
- start {"day":"2026-12-22","minute":818}, opening 219230, goal 0, currency {"code":"EUR","digits":2}
- pay []
- bills []
- events:
  0. {"at":{"day":"2026-12-29","minute":573},"enteredAt":{"day":"2026-12-29","minute":573},"body":{"type":"moveToSavings","amount":16542}}
  1. {"at":{"day":"2026-12-29","minute":852},"enteredAt":{"day":"2026-12-29","minute":852},"body":{"type":"setSavings","amount":0}}
  2. {"at":{"day":"2026-12-30","minute":562},"enteredAt":{"day":"2026-12-30","minute":562},"body":{"type":"delete","eventIndex":0}}

## Q5 legacy leftover kept as savings, next month short
- seed 20261216 index 44988 tz America/New_York; category P4_committed_migratedMidMonth; 0 events, check days [{"day":"2028-02-15","minute":1080}]
- failure: the committed saving and the card are not fundable at month end at {"day":"2028-04-30","minute":1439} (expected ">= 0", actual -2257)
- start {"day":"2028-02-15","minute":516}, opening 216494, goal 0, currency {"code":"OMR","digits":3}, migratedAt {"day":"2028-04-15","minute":451}, rolloverFrom 2028-04
- pay [{"id":"pay1","name":"Salary","amount":926215,"rhythm":{"kind":"biweekly","start":"2028-02-17"},"directDeposit":false,"from":"2028-02-15"}]
- bills [{"id":"bill1","name":"Rent","amount":1689275,"rhythm":{"kind":"monthly","day":7},"autoPay":false,"amountVaries":false,"from":"2028-02-15"},{"id":"bill3","name":"Phone","amount":32012,"rhythm":{"kind":"monthly","day":1},"autoPay":true,"amountVaries":false,"from":"2028-02-01"},{"id":"bill4","name":"Gym","amount":37259,"rhythm":{"kind":"monthly","day":18},"autoPay":false,"amountVaries":true,"from":"2028-02-01"},{"id":"bill5","name":"Car loan","amount":96141,"rhythm":{"kind":"monthly","day":27},"autoPay":false,"amountVaries":true,"from":"2028-02-15"}]
- events:

## adapter: delete of an earlier goal change (toApp.ts)
- seed 20261216 index 2798 tz Pacific/Auckland; category P2_SaveM_d19Setup; 3 events, check days [{"day":"2027-03-31","minute":540}]
- failure: SaveM: model 124499 vs app 0 at {"day":"2027-03-31","minute":540} (expected 124499, actual 0)
- start {"day":"2027-02-28","minute":749}, opening 1607859, goal 0, currency {"code":"OMR","digits":3}, openingSameDay [{"templateId":"pay1","occurrence":"2027-02-28","inBalance":true}]
- pay [{"id":"pay1","name":"Paycheck","amount":481266,"rhythm":{"kind":"twiceMonthly","days":[30,31]},"directDeposit":true,"from":"2027-02-01"}]
- bills []
- events:
  0. {"at":{"day":"2027-03-30","minute":916},"enteredAt":{"day":"2027-03-30","minute":916},"body":{"type":"setGoal","amount":338057}}
  1. {"at":{"day":"2027-03-31","minute":430},"enteredAt":{"day":"2027-03-31","minute":430},"body":{"type":"setGoal","amount":124499}}
  2. {"at":{"day":"2027-03-31","minute":454},"enteredAt":{"day":"2027-03-31","minute":454},"body":{"type":"delete","eventIndex":0}}

## direct deposit reading (D19/D22 with a direct deposit)
- seed 20261216 index 72994 tz America/New_York; category P2_S_rollover; 1 events, check days [{"day":"2028-02-01","minute":1439}]
- failure: S: model 14952 vs app 9603 at {"day":"2028-02-01","minute":1439} (expected 14952, actual 9603)
- start {"day":"2028-01-29","minute":588}, opening 2708968, goal 65900, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Paycheck","amount":172694,"rhythm":{"kind":"twiceMonthly","days":[28,31]},"directDeposit":true,"from":"2028-01-01"},{"id":"pay2","name":"Side job","amount":33291,"rhythm":{"kind":"weekly","start":"2028-01-31"},"directDeposit":true,"from":"2028-01-29"},{"id":"pay3","name":"Freelance","amount":19939,"rhythm":{"kind":"weekly","start":"2028-01-30"},"directDeposit":true,"from":"2028-01-29"}]
- bills [{"id":"bill1","name":"Rent","amount":216321,"rhythm":{"kind":"monthly","day":29},"autoPay":true,"amountVaries":true,"from":"2028-01-29"}]
- events:
  0. {"at":{"day":"2028-01-29","minute":0},"enteredAt":{"day":"2028-01-29","minute":588},"body":{"type":"tickBill","templateId":"bill1","occurrence":"2028-01-29","amount":210972,"method":"manual"}}

## legacy month (other)
- seed 20261216 index 74138 tz America/New_York; category P2_S_v1PhoneBalance; 2 events, check days [{"day":"2028-02-09","minute":5}]
- failure: S: model 465479 vs app 485246 at {"day":"2028-02-09","minute":5} (expected 465479, actual 485246)
- start {"day":"2028-01-29","minute":1176}, opening 485246, goal 0, currency {"code":"JPY","digits":0}, migratedAt {"day":"2028-02-01","minute":0}, rolloverFrom 2028-02
- pay []
- bills [{"id":"bill3","name":"Insurance","amount":19767,"rhythm":{"kind":"monthly","day":31},"autoPay":false,"amountVaries":false,"from":"2028-01-29"}]
- events:
  0. {"at":{"day":"2028-02-01","minute":834},"enteredAt":{"day":"2028-02-01","minute":834},"body":{"type":"updateBalance","typed":728216,"v1Phone":true}}
  1. {"at":{"day":"2028-02-05","minute":1178},"enteredAt":{"day":"2028-02-05","minute":1180},"body":{"type":"tickBill","templateId":"bill3","occurrence":"2028-01-31","amount":19767,"method":"manual"}}

## preMigration
- seed 20261216 index 532 tz Pacific/Auckland; category P2_Exp_legacy; 1 events, check days [{"day":"2028-08-31","minute":1062}]
- failure: Exp: model 0 vs app 317889 at {"day":"2028-08-31","minute":1062} (expected 0, actual 317889)
- start {"day":"2028-08-31","minute":1039}, opening 287932, goal 0, currency {"code":"JPY","digits":0}, migratedAt {"day":"2028-09-01","minute":0}, rolloverFrom 2028-09
- pay [{"id":"pay1","name":"Paycheck","amount":317889,"rhythm":{"kind":"twiceMonthly","days":[15,31]},"directDeposit":false,"from":"2028-08-31"}]
- bills []
- events:
  0. {"at":{"day":"2028-08-31","minute":1009},"enteredAt":{"day":"2028-08-31","minute":1039},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-08-31","amount":317889,"method":"manual"}}

## rounding 1 unit (saving-share order)
- seed 20261216 index 49551 tz America/New_York; category P2_A_lateTickLastMonth; 1 events, check days [{"day":"2026-07-15","minute":5}]
- failure: A: model 178166 vs app 178165 at {"day":"2026-07-15","minute":5} (expected 178166, actual 178165)
- start {"day":"2026-06-16","minute":1090}, opening 127480, goal 30200, currency {"code":"GBP","digits":2}
- pay [{"id":"pay1","name":"Paycheck","amount":104316,"rhythm":{"kind":"biweekly","start":"2026-06-22"},"directDeposit":false,"from":"2026-06-16"},{"id":"pay2","name":"Side job","amount":21773,"rhythm":{"kind":"weekly","start":"2026-06-17"},"directDeposit":false,"from":"2026-06-16"},{"id":"pay3","name":"Freelance","amount":28241,"rhythm":{"kind":"twiceMonthly","days":[1,15]},"directDeposit":true,"from":"2026-06-16"}]
- bills [{"id":"bill3","name":"Daycare","amount":1235,"rhythm":{"kind":"monthly","day":25},"autoPay":false,"amountVaries":false,"from":"2026-06-01"}]
- events:
  0. {"at":{"day":"2026-07-01","minute":551},"enteredAt":{"day":"2026-07-01","minute":565},"body":{"type":"tickBill","templateId":"bill3","occurrence":"2026-06-25","amount":1235,"method":"quickAdd"}}

## tick with another amount (typed, D10 link)
- seed 20261216 index 79401 tz America/New_York; category P2_cash_unlinkedPayment; 1 events, check days [{"day":"2028-05-20","minute":5}]
- failure: cash(t): model 35 days vs app 35 days, first difference at day #0 at {"day":"2028-05-20","minute":5} (expected {"day":"2028-05-20","amount":868783}, actual {"day":"2028-05-20","amount":868784})
- start {"day":"2028-05-15","minute":852}, opening 814240, goal 139021, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Wages","amount":217033,"rhythm":{"kind":"biweekly","start":"2028-05-16"},"directDeposit":false,"from":"2028-05-15"},{"id":"pay2","name":"Side job","amount":45227,"rhythm":{"kind":"weekly","start":"2028-05-16"},"directDeposit":true,"from":"2028-05-15"},{"id":"pay3","name":"Freelance","amount":27203,"rhythm":{"kind":"weekly","start":"2028-05-20"},"directDeposit":true,"from":"2028-05-15"}]
- bills []
- events:
  0. {"at":{"day":"2028-05-16","minute":0},"enteredAt":{"day":"2028-05-16","minute":1029},"body":{"type":"tickPay","templateId":"pay2","occurrence":"2028-05-16","amount":43042,"method":"manual"}}

## v1BalanceEmulation
- seed 20261216 index 54606 tz America/New_York; category P2_B_autoOnlyMonth; 1 events, check days [{"day":"2027-07-01","minute":540}]
- failure: B: model 704192 vs app 670255 at {"day":"2027-07-01","minute":540} (expected 704192, actual 670255)
- start {"day":"2027-06-01","minute":540}, opening 466763, goal 0, currency {"code":"JPY","digits":0}, migratedAt {"day":"2027-07-01","minute":0}, rolloverFrom 2027-07
- pay [{"id":"pay1","name":"Paycheck","amount":241731,"rhythm":{"kind":"twiceMonthly","days":[29,31]},"directDeposit":true,"from":"2027-06-01"}]
- bills [{"id":"bill3","name":"Streaming","amount":33937,"rhythm":{"kind":"monthly","day":10},"autoPay":false,"amountVaries":false,"from":"2027-06-01"}]
- events:
  0. {"at":{"day":"2027-06-26","minute":835},"enteredAt":{"day":"2027-06-26","minute":835},"body":{"type":"updateBalance","typed":220730}}


---

# Smallest shrunk example per root cause (Run B, seed 762764649, freeze 008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780)

## A.4.10 card payment before card tracking
- seed 762764649 index 16375 tz America/New_York; category P3_cardPayL_cardCreditD21; 0 events, check days [{"day":"2026-11-30","minute":1164}]
- failure: a card payment of 703, 703 above what was owed and not answered, is a card credit: L unchanged (D21) at {"day":"2026-11-30","minute":1164} (expected 336000, actual 335297)
- start {"day":"2026-11-30","minute":1147}, opening 336000, goal 0, currency {"code":"USD","digits":2}
- pay []
- bills []
- events:

## D-older (card payment answered older debt; order within a day)
- seed 762764649 index 24783 tz America/New_York; category P6_applePay_entryMethod; 3 events, check days [{"day":"2028-09-29","minute":540}]
- failure: event 2 entered via applePay instead of manual changes C at {"day":"2028-09-29","minute":540} (expected 179, actual 0)
- traced: card payment answered 'older debt', a purchase dated 7 minutes later the same day entered after the answer (P6: the entry method changes C)
- start {"day":"2028-09-26","minute":987}, opening 672025, goal 0, currency {"code":"USD","digits":2}
- pay []
- bills []
- events:
  0. {"at":{"day":"2028-09-27","minute":1347},"enteredAt":{"day":"2028-09-27","minute":1361},"body":{"type":"cardPayment","amount":43669}}
  1. {"at":{"day":"2028-09-27","minute":1362},"enteredAt":{"day":"2028-09-27","minute":1362},"body":{"type":"cardExcessIs","answer":"olderBalance"}}
  2. {"at":{"day":"2028-09-27","minute":1354},"enteredAt":{"day":"2028-09-27","minute":1368},"body":{"type":"cardSpend","amount":179,"name":"Fuel","category":"Transportation","method":"manual"}}

## D11:G-d11Rest
- seed 762764649 index 26395 tz Pacific/Auckland; category P2_DueBeforeP_partnerDuplicateTick; 2 events, check days [{"day":"2028-03-01","minute":5}]
- failure: DueBeforeP: model 21831 vs app 16336 at {"day":"2028-03-01","minute":5} (expected 21831, actual 16336)
- start {"day":"2028-02-27","minute":1155}, opening 3170101, goal 0, currency {"code":"USD","digits":2}
- pay []
- bills [{"id":"bill2","name":"Gym","amount":13663,"rhythm":{"kind":"monthly","day":29},"autoPay":false,"amountVaries":false,"from":"2028-02-01"}]
- events:
  0. {"at":{"day":"2028-02-29","minute":855},"enteredAt":{"day":"2028-02-29","minute":856},"body":{"type":"tickBill","templateId":"bill2","occurrence":"2028-02-29","amount":5495,"method":"manual"}}
  1. {"at":{"day":"2028-02-29","minute":855},"enteredAt":{"day":"2028-02-29","minute":888},"body":{"type":"tickBill","templateId":"bill2","occurrence":"2028-02-29","amount":5495,"method":"partner"}}

## D11:G-d11Settled(P-3)
- seed 762764649 index 1293 tz America/New_York; category P2_DueBeforeP_partnerDuplicateTick; 2 events, check days [{"day":"2027-12-31","minute":1080}]
- failure: DueBeforeP: model 6823 vs app 0 at {"day":"2027-12-31","minute":1080} (expected 6823, actual 0)
- start {"day":"2027-12-26","minute":1235}, opening 1105078, goal 0, currency {"code":"EUR","digits":2}
- pay []
- bills [{"id":"bill3","name":"Gym","amount":6823,"rhythm":{"kind":"twiceMonthly","days":[29,31]},"autoPay":false,"amountVaries":false,"from":"2027-12-26"}]
- events:
  0. {"at":{"day":"2027-12-29","minute":530},"enteredAt":{"day":"2027-12-29","minute":1074},"body":{"type":"tickBill","templateId":"bill3","occurrence":"2027-12-29","amount":6923,"method":"partner"}}
  1. {"at":{"day":"2027-12-29","minute":530},"enteredAt":{"day":"2027-12-29","minute":1086},"body":{"type":"tickBill","templateId":"bill3","occurrence":"2027-12-29","amount":6823,"method":"quickAdd"}}

## D11:G-d11Shown
- seed 762764649 index 4806 tz America/New_York; category P2_Rcv_partnerDuplicateTick; 2 events, check days [{"day":"2027-12-31","minute":1439}]
- failure: Rcv: model 755828 vs app 756828 at {"day":"2027-12-31","minute":1439} (expected 755828, actual 756828)
- start {"day":"2027-12-24","minute":1114}, opening 1645018, goal 0, currency {"code":"BHD","digits":3}
- pay [{"id":"pay1","name":"Wages","amount":755828,"rhythm":{"kind":"twiceMonthly","days":[29,31]},"directDeposit":false,"from":"2027-12-24"}]
- bills []
- events:
  0. {"at":{"day":"2027-12-31","minute":496},"enteredAt":{"day":"2027-12-31","minute":622},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2027-12-31","amount":756828,"method":"partner"}}
  1. {"at":{"day":"2027-12-31","minute":496},"enteredAt":{"day":"2027-12-31","minute":974},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2027-12-31","amount":755828,"method":"manual"}}

## D19 Yes then skip (README gap, triage-2 #4495), variant: a bill answered Yes at setup, skipped, then ticked: the app takes the tick out of B again (models: B unchanged)
- seed 762764649 index 10750 tz America/New_York; category P11_B_d19-billYes; 2 events, check days [{"day":"2026-08-09","minute":1252}]
- failure: event 1 (billYes) after the balance at 2026-08-09@1228: B moved by -13059, D19 says 0 at {"day":"2026-08-09","minute":1394} (expected 0, actual -13059)
- traced: both models keep B; the app lowers B by the bill (understates; cautious); dropping the skip makes it pass
- start {"day":"2026-08-09","minute":1228}, opening 1946214, goal 0, currency {"code":"KWD","digits":3}, openingSameDay [{"templateId":"bill3","occurrence":"2026-08-09","inBalance":true}]
- pay []
- bills [{"id":"bill3","name":"Water","amount":13059,"rhythm":{"kind":"weekly","start":"2026-08-09"},"autoPay":false,"amountVaries":false,"from":"2026-08-09"}]
- events:
  0. {"at":{"day":"2026-08-09","minute":1287},"enteredAt":{"day":"2026-08-09","minute":1287},"body":{"type":"skip","templateId":"bill3","occurrence":"2026-08-09"}}
  1. {"at":{"day":"2026-08-09","minute":1394},"enteredAt":{"day":"2026-08-09","minute":1394},"body":{"type":"tickBill","templateId":"bill3","occurrence":"2026-08-09","amount":13059,"method":"manual"}}

## D19 answer at a balance (reading with the answer)
- seed 762764649 index 26644 tz Pacific/Auckland; category P2_Short_d19WrongAnswer; 2 events, check days [{"day":"2026-12-25","minute":540}]
- failure: Short: model 56444 vs app 54907 at {"day":"2026-12-25","minute":540} (expected 56444, actual 54907)
- start {"day":"2026-12-03","minute":797}, opening 3546060, goal 0, currency {"code":"USD","digits":2}
- pay []
- bills [{"id":"bill1","name":"Rent","amount":276089,"rhythm":{"kind":"monthly","day":22},"autoPay":false,"amountVaries":false,"from":"2026-12-03"},{"id":"bill3","name":"Car loan","amount":2682,"rhythm":{"kind":"weekly","start":"2026-12-08"},"autoPay":false,"amountVaries":false,"from":"2026-12-03"},{"id":"bill5","name":"Phone","amount":7013,"rhythm":{"kind":"monthly","day":1},"autoPay":true,"amountVaries":false,"from":"2026-12-01"}]
- events:
  0. {"at":{"day":"2026-12-15","minute":444},"enteredAt":{"day":"2026-12-15","minute":444},"body":{"type":"updateBalance","typed":4057064,"sameDay":[{"templateId":"bill3","occurrence":"2026-12-15","inBalance":true}]}}
  1. {"at":{"day":"2026-12-23","minute":568},"enteredAt":{"day":"2026-12-23","minute":579},"body":{"type":"payRest","templateId":"bill3","occurrence":"2026-12-15","amount":1537,"method":"quickAdd"}}

## D:hiddenMinute (a tick made later the same day; P-1)
- seed 762764649 index 62832 tz Pacific/Honolulu; category P5_noShortfall_d7; 2 events, check days [{"day":"2028-03-10","minute":1080}]
- failure: no shortfall shown while the model is short 917830 at {"day":"2028-03-10","minute":1080} (expected "shortfall 917830", actual "today 41048")
- start {"day":"2028-02-29","minute":585}, opening 907391, goal 0, currency {"code":"KRW","digits":0}
- pay [{"id":"pay1","name":"Salary","amount":1368600,"rhythm":{"kind":"biweekly","start":"2028-03-10"},"directDeposit":false,"from":"2028-02-29"}]
- bills [{"id":"bill1","name":"Rent","amount":1224170,"rhythm":{"kind":"monthly","day":2},"autoPay":false,"amountVaries":true,"from":"2028-02-29"}]
- events:
  0. {"at":{"day":"2028-03-09","minute":432},"enteredAt":{"day":"2028-03-09","minute":432},"body":{"type":"updateBalance","typed":306340}}
  1. {"at":{"day":"2028-03-09","minute":325},"enteredAt":{"day":"2028-03-09","minute":910},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-03-10","amount":1368600,"method":"manual"}}

## D:hiddenMinute
- seed 762764649 index 2598 tz America/New_York; category P2_L_preSetupHistory; 1 events, check days [{"day":"2027-07-30","minute":540}]
- failure: L: model 3071057 vs app 3056591 at {"day":"2027-07-30","minute":540} (expected 3071057, actual 3056591)
- start {"day":"2027-07-27","minute":1128}, opening 3056591, goal 0, currency {"code":"KWD","digits":3}
- pay []
- bills [{"id":"bill4","name":"Insurance","amount":72187,"rhythm":{"kind":"monthly","day":20},"autoPay":true,"amountVaries":false,"from":"2027-07-01"}]
- events:
  0. {"at":{"day":"2027-07-27","minute":1291},"enteredAt":{"day":"2027-07-29","minute":773},"body":{"type":"income","amount":14466,"name":"Tax return","method":"manual"}}

## F:tickOrCardDate
- seed 762764649 index 731 tz America/New_York; category P2_Rcv_directDeposit; 1 events, check days [{"day":"2028-05-01","minute":810}]
- failure: Rcv: model 0 vs app 15940 at {"day":"2028-05-01","minute":810} (expected 0, actual 15940)
- start {"day":"2028-04-26","minute":829}, opening 108262, goal 0, currency {"code":"USD","digits":2}
- pay [{"id":"pay2","name":"Side job","amount":15940,"rhythm":{"kind":"weekly","start":"2028-04-29"},"directDeposit":false,"from":"2028-04-26"},{"id":"pay3","name":"Freelance","amount":41416,"rhythm":{"kind":"monthly","day":18},"directDeposit":true,"from":"2028-04-01"}]
- bills []
- events:
  0. {"at":{"day":"2028-04-29","minute":434},"enteredAt":{"day":"2028-05-01","minute":657},"body":{"type":"tickPay","templateId":"pay2","occurrence":"2028-04-29","amount":15940,"method":"manual"}}

## G-D19NoThenD7 (README gap, triage-2 #4956)
- seed 762764649 index 54269 tz Pacific/Honolulu; category P2_B_d19Setup; 4 events, check days [{"day":"2027-12-31","minute":1080}]
- failure: B: model 357327 vs app 781350 at {"day":"2027-12-31","minute":1080} (expected 357327, actual 781350)
- traced: Rent answered No at setup, ticked after a later balance and answered 'already in' it: the app follows the later answer (B = typed), the models D19 point 2 (B - rent)
- start {"day":"2027-12-24","minute":559}, opening 248995, goal 0, currency {"code":"KWD","digits":3}, openingSameDay [{"templateId":"bill1","occurrence":"2027-12-24","inBalance":false}]
- pay []
- bills [{"id":"bill1","name":"Rent","amount":424023,"rhythm":{"kind":"twiceMonthly","days":[9,24]},"autoPay":false,"amountVaries":false,"from":"2027-12-01"}]
- events:
  0. {"at":{"day":"2027-12-09","minute":720},"enteredAt":{"day":"2027-12-24","minute":559},"body":{"type":"tickBill","templateId":"bill1","occurrence":"2027-12-09","amount":424023,"method":"manual"}}
  1. {"at":{"day":"2027-12-30","minute":443},"enteredAt":{"day":"2027-12-30","minute":443},"body":{"type":"updateBalance","typed":781350}}
  2. {"at":{"day":"2027-12-30","minute":508},"enteredAt":{"day":"2027-12-30","minute":510},"body":{"type":"tickBill","templateId":"bill1","occurrence":"2027-12-24","amount":424023,"method":"quickAdd"}}
  3. {"at":{"day":"2027-12-30","minute":511},"enteredAt":{"day":"2027-12-30","minute":511},"body":{"type":"wasInBalance","eventIndex":2,"answer":true}}

## G-enteredAhead (cardPayment)
- seed 762764649 index 15151 tz America/New_York; category P2_C_migratedMidMonth; 2 events, check days [{"day":"2027-08-31","minute":810}]
- failure: C: model -693813 vs app 0 at {"day":"2027-08-31","minute":810} (expected -693813, actual 0)
- start {"day":"2027-07-09","minute":524}, opening 871309, goal 0, currency {"code":"KWD","digits":3}, migratedAt {"day":"2027-08-17","minute":374}, rolloverFrom 2027-08
- pay []
- bills []
- events:
  0. {"at":{"day":"2027-08-31","minute":840},"enteredAt":{"day":"2027-08-26","minute":1068},"body":{"type":"cardPayment","amount":693813}}
  1. {"at":{"day":"2027-08-31","minute":525},"enteredAt":{"day":"2027-08-31","minute":525},"body":{"type":"updateBalance","typed":2480645}}

## G-enteredAhead (cardPayment+income)
- seed 762764649 index 5663 tz America/New_York; category P2_C_incomeAhead; 21 events, check days [{"day":"2026-12-28","minute":810}]
- failure: C: model 1887 vs app 0 at {"day":"2026-12-28","minute":810} (expected 1887, actual 0)
- start {"day":"2026-11-29","minute":985}, opening 23114, goal 0, currency {"code":"JPY","digits":0}
- pay []
- bills []
- events:
  0. {"at":{"day":"2026-11-29","minute":1009},"enteredAt":{"day":"2026-11-29","minute":1026},"body":{"type":"cardSpend","amount":2085,"name":"Taxi","category":"Transportation","method":"manual"}}
  1. {"at":{"day":"2026-11-29","minute":1410},"enteredAt":{"day":"2026-11-29","minute":1429},"body":{"type":"cardSpend","amount":1507,"name":"Books","category":"Entertainment","method":"partner"}}
  2. {"at":{"day":"2026-11-30","minute":476},"enteredAt":{"day":"2026-11-30","minute":478},"body":{"type":"cardSpend","amount":2839,"name":"Lunch","category":"Food","method":"applePay"}}
  3. {"at":{"day":"2026-11-30","minute":862},"enteredAt":{"day":"2026-11-30","minute":881},"body":{"type":"cardSpend","amount":2151,"name":"Hardware","category":"Shopping","method":"receipt"}}
  4. {"at":{"day":"2026-11-30","minute":1034},"enteredAt":{"day":"2026-11-30","minute":1048},"body":{"type":"cardSpend","amount":1949,"name":"Taxi","category":"Transportation","method":"manual"}}
  5. {"at":{"day":"2026-12-03","minute":663},"enteredAt":{"day":"2026-12-03","minute":667},"body":{"type":"cardSpend","amount":2902,"name":"Fuel","category":"Transportation","method":"manual"}}
  6. {"at":{"day":"2026-12-03","minute":667},"enteredAt":{"day":"2026-12-03","minute":669},"body":{"type":"cardSpend","amount":2342,"name":"Cinema","category":"Entertainment","method":"applePay"}}
  7. {"at":{"day":"2026-12-05","minute":1154},"enteredAt":{"day":"2026-12-05","minute":1167},"body":{"type":"cardSpend","amount":2520,"name":"Coffee","category":"Food","method":"manual"}}
  8. {"at":{"day":"2026-12-06","minute":1092},"enteredAt":{"day":"2026-12-06","minute":1092},"body":{"type":"cardSpend","amount":2114,"name":"Haircut","category":"Personal Care","method":"manual"}}
  9. {"at":{"day":"2026-12-07","minute":513},"enteredAt":{"day":"2026-12-07","minute":522},"body":{"type":"cardSpend","amount":1778,"name":"Dinner out","category":"Food","method":"manual"}}
  10. {"at":{"day":"2026-12-07","minute":1357},"enteredAt":{"day":"2026-12-07","minute":1357},"body":{"type":"cardSpend","amount":2431,"name":"Lunch","category":"Food","method":"applePay"}}
  11. {"at":{"day":"2026-12-08","minute":1216},"enteredAt":{"day":"2026-12-08","minute":1223},"body":{"type":"cardSpend","amount":1021,"name":"Lunch","category":"Food","method":"partner"}}
  12. {"at":{"day":"2026-12-10","minute":1319},"enteredAt":{"day":"2026-12-10","minute":1327},"body":{"type":"cardSpend","amount":1242,"name":"Haircut","category":"Personal Care","method":"manual"}}
  13. {"at":{"day":"2026-12-11","minute":794},"enteredAt":{"day":"2026-12-11","minute":800},"body":{"type":"cardSpend","amount":1515,"name":"Cinema","category":"Entertainment","method":"manual"}}
  14. {"at":{"day":"2026-12-12","minute":745},"enteredAt":{"day":"2026-12-12","minute":746},"body":{"type":"cardSpend","amount":2730,"name":"Fuel","category":"Transportation","method":"manual"}}
  15. {"at":{"day":"2026-12-12","minute":1100},"enteredAt":{"day":"2026-12-12","minute":1100},"body":{"type":"cardSpend","amount":2011,"name":"Haircut","category":"Personal Care","method":"receipt"}}
  16. {"at":{"day":"2026-12-16","minute":472},"enteredAt":{"day":"2026-12-14","minute":445},"body":{"type":"cardPayment","amount":34479}}
  17. {"at":{"day":"2026-12-15","minute":1345},"enteredAt":{"day":"2026-12-15","minute":1359},"body":{"type":"cardSpend","amount":1357,"name":"Pet food","category":"Shopping","method":"manual"}}
  18. {"at":{"day":"2026-12-16","minute":473},"enteredAt":{"day":"2026-12-16","minute":473},"body":{"type":"cardExcessIs","answer":"olderBalance"}}
  19. {"at":{"day":"2026-12-16","minute":1250},"enteredAt":{"day":"2026-12-16","minute":1250},"body":{"type":"cardSpend","amount":1887,"name":"Books","category":"Entertainment","method":"applePay"}}
  20. {"at":{"day":"2026-12-25","minute":1215},"enteredAt":{"day":"2026-12-23","minute":1052},"body":{"type":"income","amount":12872,"name":"Bonus","method":"manual"}}

## G-enteredAhead (cardSpend+cardPayment)
- seed 762764649 index 62805 tz Pacific/Honolulu; category P2_C_d19Unanswered; 9 events, check days [{"day":"2027-05-31","minute":1080}]
- failure: C: model 6789 vs app 85497 at {"day":"2027-05-31","minute":1080} (expected 6789, actual 85497)
- start {"day":"2027-03-28","minute":551}, opening 2851507, goal 0, currency {"code":"KWD","digits":3}
- pay []
- bills [{"id":"bill4","name":"Gym","amount":55894,"rhythm":{"kind":"monthly","day":30},"autoPay":false,"amountVaries":false,"from":"2027-03-28"}]
- events:
  0. {"at":{"day":"2027-04-19","minute":659},"enteredAt":{"day":"2027-04-19","minute":659},"body":{"type":"cardSpend","amount":25664,"name":"Pet food","category":"Shopping","method":"applePay"}}
  1. {"at":{"day":"2027-04-20","minute":1009},"enteredAt":{"day":"2027-04-20","minute":1019},"body":{"type":"cardSpend","amount":25533,"name":"Pharmacy","category":"Health","method":"manual"}}
  2. {"at":{"day":"2027-04-29","minute":848},"enteredAt":{"day":"2027-04-26","minute":1281},"body":{"type":"cardSpend","amount":6870,"name":"Dinner out","category":"Food","method":"quickAdd"}}
  3. {"at":{"day":"2027-04-26","minute":1277},"enteredAt":{"day":"2027-04-26","minute":1293},"body":{"type":"cardSpend","amount":11285,"name":"Pet food","category":"Shopping","method":"manual"}}
  4. {"at":{"day":"2027-04-30","minute":1180},"enteredAt":{"day":"2027-04-30","minute":1180},"body":{"type":"updateBalance","typed":2105927}}
  5. {"at":{"day":"2027-05-28","minute":446},"enteredAt":{"day":"2027-05-28","minute":453},"body":{"type":"cardSpend","amount":7033,"name":"Taxi","category":"Transportation","method":"receipt"}}
  6. {"at":{"day":"2027-05-28","minute":447},"enteredAt":{"day":"2027-05-28","minute":458},"body":{"type":"cardSpend","amount":9112,"name":"Hardware","category":"Shopping","method":"quickAdd"}}
  7. {"at":{"day":"2027-05-31","minute":1176},"enteredAt":{"day":"2027-05-28","minute":615},"body":{"type":"cardPayment","amount":78708}}
  8. {"at":{"day":"2027-05-31","minute":787},"enteredAt":{"day":"2027-05-31","minute":787},"body":{"type":"updateBalance","typed":3800582}}

## G-enteredAhead (income)
- seed 762764649 index 55213 tz Pacific/Honolulu; category P2_A_v1PhoneBalance; 3 events, check days [{"day":"2028-02-17","minute":1080}]
- failure: A: model 735447 vs app 723445 at {"day":"2028-02-17","minute":1080} (expected 735447, actual 723445)
- start {"day":"2028-01-31","minute":999}, opening 520089, goal 0, currency {"code":"USD","digits":2}
- pay []
- bills []
- events:
  0. {"at":{"day":"2028-02-13","minute":665},"enteredAt":{"day":"2028-02-07","minute":480},"body":{"type":"income","amount":12002,"name":"Bonus","method":"manual"}}
  1. {"at":{"day":"2028-02-15","minute":752},"enteredAt":{"day":"2028-02-15","minute":752},"body":{"type":"updateBalance","typed":723445,"v1Phone":true}}
  2. {"at":{"day":"2028-02-15","minute":1029},"enteredAt":{"day":"2028-02-15","minute":1089},"body":{"type":"confirmIncome","eventIndex":0,"amount":12002}}

## G-enteredAhead (income+cardPayment)
- seed 762764649 index 22941 tz America/New_York; category P2_cash_cardRefundD21; 5 events, check days [{"day":"2028-01-31","minute":1080}]
- failure: cash(t): model 394 days vs app 394 days, first difference at day #0 at {"day":"2028-01-31","minute":1080} (expected {"day":"2028-01-31","amount":3268756}, actual {"day":"2028-01-31","amount":3252578})
- start {"day":"2027-12-31","minute":588}, opening 2725171, goal 0, currency {"code":"USD","digits":2}
- pay []
- bills []
- events:
  0. {"at":{"day":"2028-01-25","minute":624},"enteredAt":{"day":"2028-01-17","minute":701},"body":{"type":"income","amount":135060,"name":"Sold bike","method":"partner"}}
  1. {"at":{"day":"2028-01-19","minute":1181},"enteredAt":{"day":"2028-01-19","minute":1181},"body":{"type":"cardSet","owed":36306}}
  2. {"at":{"day":"2028-01-25","minute":448},"enteredAt":{"day":"2028-01-21","minute":1086},"body":{"type":"cardPayment","amount":16178}}
  3. {"at":{"day":"2028-01-25","minute":1137},"enteredAt":{"day":"2028-01-25","minute":1137},"body":{"type":"updateBalance","typed":3286792,"sameDay":[{"eventIndex":0,"inBalance":true}]}}
  4. {"at":{"day":"2028-01-27","minute":841},"enteredAt":{"day":"2028-01-27","minute":899},"body":{"type":"refund","amount":2092,"to":"card","name":"Refund","method":"partner"}}

## G-enteredAhead (income+payRest)
- seed 762764649 index 47686 tz Pacific/Auckland; category P2_Ahead_d22Delete; 5 events, check days [{"day":"2028-01-31","minute":1080}]
- failure: Ahead: model 3370032 vs app 3376438 at {"day":"2028-01-31","minute":1080} (expected 3370032, actual 3376438)
- start {"day":"2027-12-31","minute":791}, opening 89336, goal 0, currency {"code":"USD","digits":2}, openingSameDay [{"templateId":"bill1","occurrence":"2027-12-31","inBalance":false}]
- pay []
- bills [{"id":"bill1","name":"Rent","amount":256175,"rhythm":{"kind":"monthly","day":31},"autoPay":false,"amountVaries":true,"from":"2027-12-01"},{"id":"bill2","name":"Internet","amount":22764,"rhythm":{"kind":"monthly","day":24},"autoPay":false,"amountVaries":false,"from":"2027-12-01"}]
- events:
  0. {"at":{"day":"2027-12-24","minute":720},"enteredAt":{"day":"2027-12-31","minute":791},"body":{"type":"tickBill","templateId":"bill2","occurrence":"2027-12-24","amount":22764,"method":"manual"}}
  1. {"at":{"day":"2028-01-25","minute":497},"enteredAt":{"day":"2028-01-21","minute":1208},"body":{"type":"income","amount":200352,"name":"Tax return","method":"manual"}}
  2. {"at":{"day":"2028-01-31","minute":581},"enteredAt":{"day":"2028-01-31","minute":581},"body":{"type":"updateBalance","typed":175049,"sameDay":[{"templateId":"bill1","occurrence":"2028-01-31","inBalance":false}]}}
  3. {"at":{"day":"2028-02-03","minute":1241},"enteredAt":{"day":"2028-01-31","minute":800},"body":{"type":"payRest","templateId":"bill2","occurrence":"2028-01-24","amount":6406,"method":"manual"}}
  4. {"at":{"day":"2028-01-31","minute":868},"enteredAt":{"day":"2028-01-31","minute":868},"body":{"type":"delete","eventIndex":1}}

## G-enteredAhead (income+tickBill)
- seed 762764649 index 50374 tz Pacific/Honolulu; category P2_runOut_incomeAhead; 34 events, check days [{"day":"2028-01-20","minute":5}]
- failure: runOut: model 2028-01-26 vs app 2028-01-24 at {"day":"2028-01-20","minute":5} (expected "2028-01-26", actual "2028-01-24")
- start {"day":"2027-12-11","minute":522}, opening 40831, goal 29036, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Wages","amount":343961,"rhythm":{"kind":"twiceMonthly","days":[5,20]},"directDeposit":true,"from":"2027-12-11"}]
- bills [{"id":"bill1","name":"Rent","amount":327615,"rhythm":{"kind":"monthly","day":10},"autoPay":false,"amountVaries":false,"from":"2027-12-01"},{"id":"bill2","name":"Internet","amount":3597,"rhythm":{"kind":"weekly","start":"2027-12-13"},"autoPay":false,"amountVaries":false,"from":"2027-12-11"},{"id":"bill4","name":"Streaming","amount":5033,"rhythm":{"kind":"weekly","start":"2027-12-15"},"autoPay":true,"amountVaries":false,"from":"2027-12-11"}]
- events:
  0. {"at":{"day":"2027-12-10","minute":720},"enteredAt":{"day":"2027-12-11","minute":522},"body":{"type":"tickBill","templateId":"bill1","occurrence":"2027-12-10","amount":327615,"method":"manual"}}
  1. {"at":{"day":"2027-12-11","minute":557},"enteredAt":{"day":"2027-12-11","minute":565},"body":{"type":"spend","amount":11776,"name":"Dinner out","category":"Food","method":"manual"}}
  2. {"at":{"day":"2027-12-12","minute":471},"enteredAt":{"day":"2027-12-12","minute":471},"body":{"type":"moveToSavings","amount":29404}}
  3. {"at":{"day":"2027-12-12","minute":669},"enteredAt":{"day":"2027-12-12","minute":676},"body":{"type":"spend","amount":48796,"name":"Lunch","category":"Food","method":"receipt"}}
  4. {"at":{"day":"2027-12-13","minute":628},"enteredAt":{"day":"2027-12-13","minute":642},"body":{"type":"spend","amount":12690,"name":"Taxi","category":"Transportation","method":"manual"}}
  5. {"at":{"day":"2027-12-13","minute":1039},"enteredAt":{"day":"2027-12-13","minute":1052},"body":{"type":"tickBill","templateId":"bill2","occurrence":"2027-12-13","amount":3597,"method":"manual"}}
  6. {"at":{"day":"2027-12-13","minute":1380},"enteredAt":{"day":"2027-12-13","minute":1384},"body":{"type":"spend","amount":12320,"name":"Hardware","category":"Shopping","method":"manual"}}
  7. {"at":{"day":"2027-12-15","minute":439},"enteredAt":{"day":"2027-12-15","minute":439},"body":{"type":"spend","amount":9365,"name":"Coffee","category":"Food","method":"applePay"}}
  8. {"at":{"day":"2027-12-15","minute":931},"enteredAt":{"day":"2027-12-15","minute":939},"body":{"type":"spend","amount":5843,"name":"Books","category":"Entertainment","method":"receipt"}}
  9. {"at":{"day":"2027-12-16","minute":880},"enteredAt":{"day":"2027-12-16","minute":880},"body":{"type":"moveToSavings","amount":54096}}
  10. {"at":{"day":"2027-12-18","minute":1256},"enteredAt":{"day":"2027-12-18","minute":1267},"body":{"type":"spend","amount":13893,"name":"Groceries","category":"Food","method":"manual"}}
  11. {"at":{"day":"2027-12-18","minute":1341},"enteredAt":{"day":"2027-12-18","minute":1358},"body":{"type":"spend","amount":76969,"name":"Groceries","category":"Food","method":"manual"}}
  12. {"at":{"day":"2027-12-19","minute":960},"enteredAt":{"day":"2027-12-19","minute":961},"body":{"type":"spend","amount":14636,"name":"Groceries","category":"Food","method":"applePay"}}
  13. {"at":{"day":"2027-12-20","minute":531},"enteredAt":{"day":"2027-12-20","minute":533},"body":{"type":"spend","amount":12541,"name":"Hardware","category":"Shopping","method":"applePay"}}
  14. {"at":{"day":"2027-12-20","minute":792},"enteredAt":{"day":"2027-12-20","minute":804},"body":{"type":"spend","amount":9238,"name":"Haircut","category":"Personal Care","method":"quickAdd"}}
  15. {"at":{"day":"2027-12-20","minute":940},"enteredAt":{"day":"2027-12-20","minute":955},"body":{"type":"tickBill","templateId":"bill2","occurrence":"2027-12-20","amount":3597,"method":"quickAdd"}}
  16. {"at":{"day":"2027-12-17","minute":466},"enteredAt":{"day":"2027-12-22","minute":799},"body":{"type":"spend","amount":13395,"name":"Pharmacy","category":"Health","method":"manual"}}
  17. {"at":{"day":"2027-12-23","minute":851},"enteredAt":{"day":"2027-12-23","minute":851},"body":{"type":"spend","amount":4746,"name":"Dinner out","category":"Food","method":"applePay"}}
  18. {"at":{"day":"2027-12-23","minute":911},"enteredAt":{"day":"2027-12-23","minute":912},"body":{"type":"spend","amount":8582,"name":"Groceries","category":"Food","method":"applePay"}}
  19. {"at":{"day":"2027-12-24","minute":1251},"enteredAt":{"day":"2027-12-24","minute":1251},"body":{"type":"spend","amount":14260,"name":"Cinema","category":"Entertainment","method":"quickAdd"}}
  20. {"at":{"day":"2027-12-25","minute":571},"enteredAt":{"day":"2027-12-25","minute":571},"body":{"type":"takeFromSavings","amount":66956}}
  21. {"at":{"day":"2027-12-28","minute":514},"enteredAt":{"day":"2027-12-25","minute":791},"body":{"type":"income","amount":9770,"name":"Gift","method":"manual"}}
  22. {"at":{"day":"2027-12-26","minute":1176},"enteredAt":{"day":"2027-12-26","minute":1177},"body":{"type":"spend","amount":12228,"name":"Haircut","category":"Personal Care","method":"applePay"}}
  23. {"at":{"day":"2027-12-27","minute":1152},"enteredAt":{"day":"2027-12-27","minute":1153},"body":{"type":"spend","amount":7162,"name":"Groceries","category":"Food","method":"manual"}}
  24. {"at":{"day":"2027-12-29","minute":608},"enteredAt":{"day":"2027-12-29","minute":615},"body":{"type":"tickBill","templateId":"bill2","occurrence":"2027-12-27","amount":3597,"method":"manual"}}
  25. {"at":{"day":"2027-12-29","minute":907},"enteredAt":{"day":"2027-12-29","minute":923},"body":{"type":"spend","amount":14387,"name":"Lunch","category":"Food","method":"manual"}}
  26. {"at":{"day":"2027-12-30","minute":865},"enteredAt":{"day":"2027-12-30","minute":865},"body":{"type":"spend","amount":13987,"name":"Hardware","category":"Shopping","method":"applePay"}}
  27. {"at":{"day":"2028-01-03","minute":672},"enteredAt":{"day":"2028-01-03","minute":677},"body":{"type":"tickBill","templateId":"bill2","occurrence":"2028-01-03","amount":3597,"method":"manual"}}
  28. {"at":{"day":"2028-01-08","minute":1091},"enteredAt":{"day":"2028-01-08","minute":1091},"body":{"type":"takeFromSavings","amount":16458}}
  29. {"at":{"day":"2028-01-10","minute":536},"enteredAt":{"day":"2028-01-10","minute":540},"body":{"type":"tickBill","templateId":"bill1","occurrence":"2028-01-10","amount":300818,"method":"quickAdd"}}
  30. {"at":{"day":"2028-01-10","minute":670},"enteredAt":{"day":"2028-01-10","minute":690},"body":{"type":"tickBill","templateId":"bill2","occurrence":"2028-01-10","amount":3597,"method":"receipt"}}
  31. {"at":{"day":"2028-01-15","minute":1260},"enteredAt":{"day":"2028-01-15","minute":1260},"body":{"type":"moveToSavings","amount":47058}}
  32. {"at":{"day":"2028-01-17","minute":1071},"enteredAt":{"day":"2028-01-16","minute":438},"body":{"type":"tickBill","templateId":"bill2","occurrence":"2028-01-17","amount":3597,"method":"quickAdd"}}
  33. {"at":{"day":"2028-01-17","minute":1353},"enteredAt":{"day":"2028-01-17","minute":1353},"body":{"type":"updateBalance","typed":-257162}}

## G-enteredAhead (payRest)
- seed 762764649 index 28306 tz Pacific/Auckland; category P2_DueBeforeP_payRest; 1 events, check days [{"day":"2027-02-01","minute":1439}]
- failure: DueBeforeP: model 33776 vs app 23915 at {"day":"2027-02-01","minute":1439} (expected 33776, actual 23915)
- start {"day":"2026-12-23","minute":1122}, opening 1304, goal 0, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Salary","amount":48390,"rhythm":{"kind":"weekly","start":"2026-12-02"},"directDeposit":true,"from":"2026-12-01"}]
- bills [{"id":"bill2","name":"Water","amount":16888,"rhythm":{"kind":"monthly","day":31},"autoPay":false,"amountVaries":false,"from":"2026-12-23"}]
- events:
  0. {"at":{"day":"2027-02-04","minute":1034},"enteredAt":{"day":"2027-02-01","minute":985},"body":{"type":"payRest","templateId":"bill2","occurrence":"2027-01-31","amount":9861,"method":"manual"}}

## G-enteredAhead (spend)
- seed 762764649 index 99844 tz UTC; category P2_Ahead_d19Unanswered; 5 events, check days [{"day":"2028-02-28","minute":5}]
- failure: Ahead: model 14114 vs app 4049 at {"day":"2028-02-28","minute":5} (expected 14114, actual 4049)
- start {"day":"2028-01-01","minute":840}, opening 566190, goal 99322, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Wages","amount":311801,"rhythm":{"kind":"twiceMonthly","days":[29,31]},"directDeposit":false,"from":"2028-01-01"}]
- bills [{"id":"bill1","name":"Rent","amount":268629,"rhythm":{"kind":"monthly","day":6},"autoPay":true,"amountVaries":false,"from":"2028-01-01"}]
- events:
  0. {"at":{"day":"2028-01-29","minute":1262},"enteredAt":{"day":"2028-01-29","minute":1262},"body":{"type":"updateBalance","typed":138727}}
  1. {"at":{"day":"2028-02-01","minute":1179},"enteredAt":{"day":"2028-02-01","minute":1179},"body":{"type":"updateBalance","typed":413619}}
  2. {"at":{"day":"2028-02-03","minute":461},"enteredAt":{"day":"2028-02-04","minute":413},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-01-31","amount":311801,"method":"partner"}}
  3. {"at":{"day":"2028-02-04","minute":414},"enteredAt":{"day":"2028-02-04","minute":414},"body":{"type":"wasInBalance","eventIndex":2,"answer":false}}
  4. {"at":{"day":"2028-02-29","minute":625},"enteredAt":{"day":"2028-02-21","minute":922},"body":{"type":"spend","amount":14114,"name":"Pet food","category":"Shopping","method":"manual"}}

## G-enteredAhead (spend+tickPay)
- seed 762764649 index 1928 tz America/New_York; category P2_Exp_d19No; 3 events, check days [{"day":"2027-11-27","minute":540}]
- failure: Exp: model 470928 vs app 628904 at {"day":"2027-11-27","minute":540} (expected 470928, actual 628904)
- start {"day":"2027-09-30","minute":1146}, opening 388293, goal 0, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Paycheck","amount":156976,"rhythm":{"kind":"weekly","start":"2027-10-02"},"directDeposit":false,"from":"2027-09-30"}]
- bills []
- events:
  0. {"at":{"day":"2027-10-17","minute":649},"enteredAt":{"day":"2027-10-12","minute":683},"body":{"type":"spend","amount":5990,"name":"Groceries","category":"Food","method":"manual"}}
  1. {"at":{"day":"2027-10-17","minute":521},"enteredAt":{"day":"2027-10-17","minute":521},"body":{"type":"updateBalance","typed":319737,"sameDay":[{"eventIndex":0,"inBalance":false}]}}
  2. {"at":{"day":"2027-11-20","minute":302},"enteredAt":{"day":"2027-11-19","minute":1346},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2027-11-20","amount":157976,"method":"partner"}}

## G-enteredAhead (takeFromSavings+moveToSavings)
- seed 762764649 index 77371 tz UTC; category P2_A_takeout; 2 events, check days [{"day":"2027-11-27","minute":1080}]
- failure: A: model -31810 vs app -44201 at {"day":"2027-11-27","minute":1080} (expected -31810, actual -44201)
- start {"day":"2027-11-19","minute":1100}, opening -14071, goal 0, currency {"code":"USD","digits":2}
- pay []
- bills []
- events:
  0. {"at":{"day":"2027-11-27","minute":1194},"enteredAt":{"day":"2027-11-24","minute":535},"body":{"type":"takeFromSavings","amount":12391}}
  1. {"at":{"day":"2027-11-27","minute":922},"enteredAt":{"day":"2027-11-26","minute":1090},"body":{"type":"moveToSavings","amount":30130}}

## G-enteredAhead (takeFromSavings+tickBill)
- seed 762764649 index 45662 tz Pacific/Auckland; category P2_DueBeforeP_takeout; 4 events, check days [{"day":"2026-12-30","minute":1080}]
- failure: DueBeforeP: model 161991 vs app 323982 at {"day":"2026-12-30","minute":1080} (expected 161991, actual 323982)
- start {"day":"2026-12-01","minute":708}, opening 1116153, goal 93863, currency {"code":"JPY","digits":0}
- pay [{"id":"pay1","name":"Salary","amount":442392,"rhythm":{"kind":"biweekly","start":"2026-12-10"},"directDeposit":false,"from":"2026-12-01"}]
- bills [{"id":"bill1","name":"Rent","amount":161991,"rhythm":{"kind":"twiceMonthly","days":[15,30]},"autoPay":false,"amountVaries":false,"from":"2026-12-01"}]
- events:
  0. {"at":{"day":"2026-12-10","minute":457},"enteredAt":{"day":"2026-12-10","minute":822},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2026-12-10","amount":442392,"method":"manual"}}
  1. {"at":{"day":"2026-12-22","minute":1078},"enteredAt":{"day":"2026-12-15","minute":1142},"body":{"type":"takeFromSavings","amount":14555}}
  2. {"at":{"day":"2026-12-30","minute":939},"enteredAt":{"day":"2026-12-26","minute":1124},"body":{"type":"tickBill","templateId":"bill1","occurrence":"2026-12-30","amount":161991,"method":"manual"}}
  3. {"at":{"day":"2026-12-30","minute":894},"enteredAt":{"day":"2026-12-30","minute":894},"body":{"type":"updateBalance","typed":806251}}

## G-enteredAhead (tickBill)
- seed 762764649 index 2546 tz America/New_York; category P2_cash_unclassified; 2 events, check days [{"day":"2028-02-13","minute":540}]
- failure: cash(t): model 394 days vs app 394 days, first difference at day #0 at {"day":"2028-02-13","minute":540} (expected {"day":"2028-02-13","amount":1051017}, actual {"day":"2028-02-13","amount":1027959})
- start {"day":"2028-02-03","minute":1166}, opening 1066310, goal 0, currency {"code":"USD","digits":2}
- pay []
- bills [{"id":"bill3","name":"Car loan","amount":23058,"rhythm":{"kind":"monthly","day":11},"autoPay":false,"amountVaries":false,"from":"2028-02-03"}]
- events:
  0. {"at":{"day":"2028-02-11","minute":847},"enteredAt":{"day":"2028-02-04","minute":779},"body":{"type":"tickBill","templateId":"bill3","occurrence":"2028-02-11","amount":23058,"method":"manual"}}
  1. {"at":{"day":"2028-02-11","minute":873},"enteredAt":{"day":"2028-02-11","minute":873},"body":{"type":"updateBalance","typed":1051017}}

## G-enteredAhead (tickBill+spend)
- seed 762764649 index 45884 tz Pacific/Auckland; category P2_DueBeforeP_d19No; 3 events, check days [{"day":"2027-09-14","minute":1439}]
- failure: DueBeforeP: model 27007 vs app 1812290 at {"day":"2027-09-14","minute":1439} (expected 27007, actual 1812290)
- start {"day":"2027-09-06","minute":998}, opening -486106, goal 0, currency {"code":"KRW","digits":0}
- pay []
- bills [{"id":"bill1","name":"Rent","amount":1785283,"rhythm":{"kind":"monthly","day":14},"autoPay":false,"amountVaries":true,"from":"2027-09-06"}]
- events:
  0. {"at":{"day":"2027-09-14","minute":740},"enteredAt":{"day":"2027-09-07","minute":441},"body":{"type":"tickBill","templateId":"bill1","occurrence":"2027-09-14","amount":1785283,"method":"manual"}}
  1. {"at":{"day":"2027-09-14","minute":916},"enteredAt":{"day":"2027-09-10","minute":1303},"body":{"type":"spend","amount":27007,"name":"Books","category":"Entertainment","method":"manual"}}
  2. {"at":{"day":"2027-09-14","minute":598},"enteredAt":{"day":"2027-09-14","minute":598},"body":{"type":"updateBalance","typed":572477,"sameDay":[{"eventIndex":1,"inBalance":false}]}}

## G-enteredAhead (tickBill+takeFromSavings)
- seed 762764649 index 74554 tz Pacific/Honolulu; category P2_B_takeout; 4 events, check days [{"day":"2028-03-01","minute":810}]
- failure: B: model 1307397 vs app 1360645 at {"day":"2028-03-01","minute":810} (expected 1307397, actual 1360645)
- start {"day":"2028-01-31","minute":1069}, opening 1047841, goal 210130, currency {"code":"BHD","digits":3}
- pay [{"id":"pay1","name":"Paycheck","amount":262713,"rhythm":{"kind":"weekly","start":"2028-02-03"},"directDeposit":true,"from":"2028-01-31"}]
- bills [{"id":"bill5","name":"Water","amount":53248,"rhythm":{"kind":"monthly","day":1},"autoPay":false,"amountVaries":false,"from":"2028-01-01"}]
- events:
  0. {"at":{"day":"2028-01-01","minute":720},"enteredAt":{"day":"2028-01-31","minute":1069},"body":{"type":"tickBill","templateId":"bill5","occurrence":"2028-01-01","amount":53248,"method":"manual"}}
  1. {"at":{"day":"2028-03-01","minute":727},"enteredAt":{"day":"2028-02-23","minute":808},"body":{"type":"tickBill","templateId":"bill5","occurrence":"2028-03-01","amount":53248,"method":"manual"}}
  2. {"at":{"day":"2028-03-05","minute":1346},"enteredAt":{"day":"2028-02-27","minute":1129},"body":{"type":"takeFromSavings","amount":4068}}
  3. {"at":{"day":"2028-03-01","minute":515},"enteredAt":{"day":"2028-03-01","minute":515},"body":{"type":"updateBalance","typed":1360645}}

## G-enteredAhead (tickPay)
- seed 762764649 index 1247 tz America/New_York; category P2_Exp_d19Setup; 1 events, check days [{"day":"2027-06-28","minute":1439}]
- failure: Exp: model 248228 vs app 248238 at {"day":"2027-06-28","minute":1439} (expected 248228, actual 248238)
- start {"day":"2027-06-01","minute":706}, opening 175253, goal 0, currency {"code":"USD","digits":2}, openingSameDay [{"templateId":"bill3","occurrence":"2027-06-01","inBalance":false}]
- pay [{"id":"pay1","name":"Paycheck","amount":124114,"rhythm":{"kind":"twiceMonthly","days":[29,31]},"directDeposit":false,"from":"2027-06-01"}]
- bills [{"id":"bill3","name":"Internet","amount":6516,"rhythm":{"kind":"monthly","day":1},"autoPay":false,"amountVaries":false,"from":"2027-06-01"}]
- events:
  0. {"at":{"day":"2027-06-29","minute":508},"enteredAt":{"day":"2027-06-28","minute":1422},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2027-06-29","amount":124124,"method":"partner"}}

## G-heldLater
- seed 762764649 index 6323 tz America/New_York; category P2_DueBeforeP_v1PhoneBalance; 3 events, check days [{"day":"2027-08-26","minute":540}]
- failure: DueBeforeP: model 2038 vs app 0 at {"day":"2027-08-26","minute":540} (expected 2038, actual 0)
- start {"day":"2027-07-27","minute":1097}, opening 389370, goal 0, currency {"code":"GBP","digits":2}
- pay []
- bills []
- events:
  0. {"at":{"day":"2027-08-13","minute":918},"enteredAt":{"day":"2027-08-04","minute":645},"body":{"type":"spend","amount":2038,"name":"Groceries","category":"Food","method":"receipt"}}
  1. {"at":{"day":"2027-08-13","minute":782},"enteredAt":{"day":"2027-08-13","minute":782},"body":{"type":"updateBalance","typed":694182,"v1Phone":true}}
  2. {"at":{"day":"2027-08-19","minute":945},"enteredAt":{"day":"2027-08-19","minute":945},"body":{"type":"updateBalance","typed":724505}}

## G-payTickAhead (README gap, triage-1; as six-checks #75024)
- seed 762764649 index 70319 tz Pacific/Honolulu; category P11_B_d19-payNo; 2 events, check days [{"day":"2028-05-01","minute":1080}]
- failure: event 1 (payNo) after the balance at 2028-07-02@0450: B moved by 0, D19 says 8091764 at {"day":"2028-07-03","minute":1158} (expected 8091764, actual 0)
- traced: a partner's pay tick dated two days before its day, synced after a balance that answered the pay No: dating it on its day, or making it mine, passes
- start {"day":"2028-05-01","minute":645}, opening 30151525, goal 0, currency {"code":"KRW","digits":0}
- pay [{"id":"pay1","name":"Wages","amount":8091764,"rhythm":{"kind":"monthly","day":2},"directDeposit":false,"from":"2028-05-01"}]
- bills []
- events:
  0. {"at":{"day":"2028-07-02","minute":450},"enteredAt":{"day":"2028-07-02","minute":450},"body":{"type":"updateBalance","typed":47206105,"sameDay":[{"templateId":"pay1","occurrence":"2028-07-02","inBalance":false}]}}
  1. {"at":{"day":"2028-06-30","minute":600},"enteredAt":{"day":"2028-07-03","minute":1158},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-07-02","amount":8091764,"method":"partner"}}

## G-samePersonDuplicateTick (a second tick of one occurrence by the same person; P-3/P-7)
- seed 762764649 index 1271 tz America/New_York; category P2_S_partnerDuplicateTick; 2 events, check days [{"day":"2028-02-01","minute":810}]
- failure: S: model 293682 vs app 619961 at {"day":"2028-02-01","minute":810} (expected 293682, actual 619961)
- start {"day":"2028-01-24","minute":993}, opening -32497, goal 0, currency {"code":"JPY","digits":0}, migratedAt {"day":"2028-02-01","minute":0}, rolloverFrom 2028-02
- pay [{"id":"pay1","name":"Paycheck","amount":326279,"rhythm":{"kind":"twiceMonthly","days":[30,31]},"directDeposit":false,"from":"2028-01-24"}]
- bills []
- events:
  0. {"at":{"day":"2028-01-31","minute":390},"enteredAt":{"day":"2028-01-31","minute":432},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-01-31","amount":326179,"method":"manual"}}
  1. {"at":{"day":"2028-01-31","minute":390},"enteredAt":{"day":"2028-01-31","minute":851},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-01-31","amount":326279,"method":"manual"}}

## G7 graph dragged day / later days
- seed 762764649 index 8991 tz America/New_York; category P7_dayD_graphDraggedDay; 0 events, check days [{"day":"2027-08-31","minute":810},{"day":"2027-09-01","minute":1080},{"day":"2027-09-06","minute":540},{"day":"2027-09-10","minute":5},{"day":"2027-09-12","minute":540},{"day":"2027-09-20","minute":1080}]
- failure: tried 32463 on day +3 (read 2027-09-06): past the day's amount 21642, the dragged day must show below zero and no deeper than -10821, shows 0 short at {"day":"2027-09-09","minute":0} (expected "-10821 .. -1", actual 0)
- start {"day":"2027-08-31","minute":531}, opening 161821, goal 0, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Wages","amount":210095,"rhythm":{"kind":"monthly","day":12},"directDeposit":true,"from":"2027-08-31"},{"id":"pay2","name":"Side job","amount":20780,"rhythm":{"kind":"weekly","start":"2027-09-06"},"directDeposit":false,"from":"2027-08-31"}]
- bills [{"id":"bill1","name":"Rent","amount":129358,"rhythm":{"kind":"monthly","day":1},"autoPay":true,"amountVaries":true,"from":"2027-08-01"}]
- events:

## MR-34 set savings represented as reset + move (open; found P5_noShortfall_setSavings.json)
- seed 762764649 index 31286 tz Pacific/Auckland; category P2_R_setSavings; 3 events, check days [{"day":"2026-12-20","minute":1080}]
- failure: R: model -62828 vs app -40293 at {"day":"2026-12-20","minute":1080} (expected -62828, actual -40293)
- traced: move, set savings, delete of the move
- start {"day":"2026-12-09","minute":763}, opening -124491, goal 0, currency {"code":"USD","digits":2}
- pay []
- bills []
- events:
  0. {"at":{"day":"2026-12-14","minute":859},"enteredAt":{"day":"2026-12-14","minute":859},"body":{"type":"moveToSavings","amount":22535}}
  1. {"at":{"day":"2026-12-14","minute":860},"enteredAt":{"day":"2026-12-14","minute":860},"body":{"type":"setSavings","amount":62828}}
  2. {"at":{"day":"2026-12-14","minute":865},"enteredAt":{"day":"2026-12-14","minute":865},"body":{"type":"delete","eventIndex":0}}

## Q5 legacy leftover kept as savings, next month short
- seed 762764649 index 20885 tz America/New_York; category P4_committed_migratedMidMonth; 1 events, check days [{"day":"2026-12-30","minute":1060}]
- failure: the committed saving and the card are not fundable at month end at {"day":"2027-01-31","minute":1439} (expected ">= 0", actual -8232)
- start {"day":"2026-12-30","minute":1054}, opening 61697, goal 0, currency {"code":"USD","digits":2}, migratedAt {"day":"2027-01-17","minute":1049}, rolloverFrom 2027-01
- pay [{"id":"pay1","name":"Wages","amount":191038,"rhythm":{"kind":"biweekly","start":"2027-01-09"},"directDeposit":true,"from":"2026-12-30"}]
- bills [{"id":"bill1","name":"Rent","amount":390308,"rhythm":{"kind":"monthly","day":27},"autoPay":false,"amountVaries":false,"from":"2026-12-01"}]
- events:
  0. {"at":{"day":"2026-12-27","minute":720},"enteredAt":{"day":"2026-12-30","minute":1054},"body":{"type":"tickBill","templateId":"bill1","occurrence":"2026-12-27","amount":390308,"method":"manual"}}

## R-4 tick then 'didn't come' skip of one pay occurrence (model-changes.md R-4, README gap)
- seed 762764649 index 44014 tz Pacific/Auckland; category P2_SaveM_cardCreditD21; 3 events, check days [{"day":"2027-08-30","minute":810}]
- failure: SaveM: model 0 vs app 68500 at {"day":"2027-08-30","minute":810} (expected 0, actual 68500)
- traced: pay of Aug 30 ticked Aug 29, then skipped Aug 30; dropping either passes
- start {"day":"2027-06-23","minute":1186}, opening 1924981, goal 68500, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Wages","amount":410176,"rhythm":{"kind":"monthly","day":30},"directDeposit":false,"from":"2027-06-23"}]
- bills []
- events:
  0. {"at":{"day":"2027-08-27","minute":486},"enteredAt":{"day":"2027-08-27","minute":486},"body":{"type":"cardPayment","amount":3013}}
  1. {"at":{"day":"2027-08-29","minute":1227},"enteredAt":{"day":"2027-08-29","minute":1227},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2027-08-30","amount":410176,"method":"manual"}}
  2. {"at":{"day":"2027-08-30","minute":758},"enteredAt":{"day":"2027-08-30","minute":758},"body":{"type":"skip","templateId":"pay1","occurrence":"2027-08-30"}}

## adapter: delete of an earlier goal change (toApp.ts)
- seed 762764649 index 8916 tz America/New_York; category P2_SaveM_d19Setup; 3 events, check days [{"day":"2028-03-31","minute":1439}]
- failure: SaveM: model 92460 vs app 0 at {"day":"2028-03-31","minute":1439} (expected 92460, actual 0)
- start {"day":"2028-02-29","minute":1139}, opening 364435, goal 0, currency {"code":"USD","digits":2}, openingSameDay [{"templateId":"bill4","occurrence":"2028-02-29","inBalance":false}]
- pay [{"id":"pay1","name":"Salary","amount":193994,"rhythm":{"kind":"biweekly","start":"2028-03-08"},"directDeposit":true,"from":"2028-02-29"}]
- bills [{"id":"bill4","name":"Daycare","amount":6924,"rhythm":{"kind":"monthly","day":29},"autoPay":false,"amountVaries":false,"from":"2028-02-01"}]
- events:
  0. {"at":{"day":"2028-03-25","minute":1047},"enteredAt":{"day":"2028-03-25","minute":1047},"body":{"type":"setGoal","amount":102358}}
  1. {"at":{"day":"2028-03-25","minute":1074},"enteredAt":{"day":"2028-03-25","minute":1074},"body":{"type":"setGoal","amount":92460}}
  2. {"at":{"day":"2028-03-25","minute":1097},"enteredAt":{"day":"2028-03-25","minute":1097},"body":{"type":"delete","eventIndex":0}}

## direct deposit reading (D19/D22 with a direct deposit)
- seed 762764649 index 6035 tz America/New_York; category P2_cash_d19Yes; 1 events, check days [{"day":"2028-02-29","minute":540}]
- failure: cash(t): model 62 days vs app 62 days, first difference at day #0 at {"day":"2028-02-29","minute":540} (expected {"day":"2028-02-29","amount":273789}, actual {"day":"2028-02-29","amount":273790})
- start {"day":"2028-02-26","minute":1149}, opening 257577, goal 32500, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Paycheck","amount":189729,"rhythm":{"kind":"monthly","day":31},"directDeposit":false,"from":"2028-02-26"},{"id":"pay3","name":"Freelance","amount":23746,"rhythm":{"kind":"twiceMonthly","days":[30,31]},"directDeposit":true,"from":"2028-02-26"}]
- bills []
- events:
  0. {"at":{"day":"2028-02-28","minute":1206},"enteredAt":{"day":"2028-02-28","minute":1206},"body":{"type":"updateBalance","typed":256550,"sameDay":[{"templateId":"pay3","occurrence":"2028-02-28","inBalance":true}]}}

## legacy month (other)
- seed 762764649 index 51017 tz Pacific/Honolulu; category P5_noShortfall_cardCreditD21; 1 events, check days [{"day":"2027-02-08","minute":5}]
- failure: no shortfall shown while the model is short 36718 at {"day":"2027-02-08","minute":5} (expected "shortfall 36718", actual "none NaN")
- start {"day":"2027-01-15","minute":699}, opening 336212, goal 0, currency {"code":"JPY","digits":0}, migratedAt {"day":"2027-02-01","minute":0}, rolloverFrom 2027-02
- pay []
- bills []
- events:
  0. {"at":{"day":"2027-01-23","minute":896},"enteredAt":{"day":"2027-01-23","minute":896},"body":{"type":"cardPayment","amount":36718}}

## preMigration
- seed 762764649 index 4633 tz America/New_York; category P2_Exp_legacy; 1 events, check days [{"day":"2027-05-31","minute":796}]
- failure: Exp: model 0 vs app 322972 at {"day":"2027-05-31","minute":796} (expected 0, actual 322972)
- start {"day":"2027-05-31","minute":782}, opening 675611, goal 0, currency {"code":"JPY","digits":0}, migratedAt {"day":"2027-06-01","minute":0}, rolloverFrom 2027-06
- pay [{"id":"pay1","name":"Wages","amount":322972,"rhythm":{"kind":"twiceMonthly","days":[29,31]},"directDeposit":false,"from":"2027-05-31"}]
- bills []
- events:
  0. {"at":{"day":"2027-05-31","minute":752},"enteredAt":{"day":"2027-05-31","minute":782},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2027-05-31","amount":322972,"method":"manual"}}

## rounding 1 unit (saving-share order)
- seed 762764649 index 6035 tz America/New_York; category P2_A_d19Yes; 1 events, check days [{"day":"2028-02-29","minute":540}]
- failure: A: model 273789 vs app 273790 at {"day":"2028-02-29","minute":540} (expected 273789, actual 273790)
- start {"day":"2028-02-26","minute":1149}, opening 257577, goal 32500, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Paycheck","amount":189729,"rhythm":{"kind":"monthly","day":31},"directDeposit":false,"from":"2028-02-26"},{"id":"pay3","name":"Freelance","amount":23746,"rhythm":{"kind":"twiceMonthly","days":[30,31]},"directDeposit":true,"from":"2028-02-26"}]
- bills []
- events:
  0. {"at":{"day":"2028-02-28","minute":1206},"enteredAt":{"day":"2028-02-28","minute":1206},"body":{"type":"updateBalance","typed":256550,"sameDay":[{"templateId":"pay3","occurrence":"2028-02-28","inBalance":true}]}}

## tick with another amount (typed, D10 link)
- seed 762764649 index 568 tz America/New_York; category P2_H_horizonD23; 1 events, check days [{"day":"2028-06-28","minute":1080}]
- failure: H: model 2028-08-21 vs app 2028-08-07 at {"day":"2028-06-28","minute":1080} (expected "2028-08-21", actual "2028-08-07")
- start {"day":"2028-06-28","minute":946}, opening 182241, goal 0, currency {"code":"USD","digits":2}
- pay [{"id":"pay1","name":"Paycheck","amount":191357,"rhythm":{"kind":"biweekly","start":"2028-07-06"},"directDeposit":true,"from":"2028-06-28"}]
- bills []
- events:
  0. {"at":{"day":"2028-06-28","minute":1033},"enteredAt":{"day":"2028-06-28","minute":1033},"body":{"type":"tickPay","templateId":"pay1","occurrence":"2028-07-06","amount":203753,"method":"manual"}}

## v1BalanceEmulation
- seed 762764649 index 6569 tz America/New_York; category P8_verdict@most_migratedMidMonth; 1 events, check days [{"day":"2028-04-05","minute":620}]
- failure: price 486263 (most; today's left 0 shown as short, model most 486263): app says no, README §6 says spread at {"day":"2028-04-05","minute":620} (expected "spread", actual "no")
- start {"day":"2028-02-04","minute":743}, opening 211857, goal 0, currency {"code":"BHD","digits":3}, migratedAt {"day":"2028-04-05","minute":592}, rolloverFrom 2028-04
- pay [{"id":"pay1","name":"Paycheck","amount":486263,"rhythm":{"kind":"weekly","start":"2028-02-07"},"directDeposit":true,"from":"2028-02-04"}]
- bills [{"id":"bill1","name":"Rent","amount":953560,"rhythm":{"kind":"monthly","day":26},"autoPay":false,"amountVaries":false,"from":"2028-02-04"}]
- events:
  0. {"at":{"day":"2028-03-29","minute":1195},"enteredAt":{"day":"2028-03-29","minute":1195},"body":{"type":"updateBalance","typed":397803}}

