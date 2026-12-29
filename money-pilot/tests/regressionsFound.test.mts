// Regression tests for the bugs the money validation framework found
// (docs/money-rules/reconciliation.md, "Found by the framework"). Each is a
// shrunk scenario from tests/money/gen.ts that made one property fail on one
// field; the app now gives the model's figure (README v3), so the
// property passes on it. Named after the scenario: seed, index, property,
// field and what it is about. Run:
//   node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressionsFound.test.mts
process.env.TZ = "America/New_York";

import { test } from "node:test";
import assert from "node:assert/strict";
import { PROPERTIES, loadModel } from "./money/properties.ts";
import type { PropertyName } from "./money/properties.ts";

const model = await loadModel();

const CASES: { name: string; prop: PropertyName; field: string; tz: string; scenario: any }[] = [
{"name": "seed 20261216 #634 P2 Exp: pay-two-weeks-early-is-not-the-next-paycheck", "prop": "P2", "field": "Exp", "tz": "America/New_York", "scenario": {"seed": 20261216, "index": 634, "currency": {"code": "USD", "digits": 2}, "start": {"day": "2026-12-05", "minute": 1223}, "openingBalance": 2717000, "goal": 0, "pay": [{"id": "pay1", "name": "Salary", "amount": 294323, "rhythm": {"kind": "biweekly", "start": "2026-12-14"}, "directDeposit": false, "from": "2026-12-05"}], "bills": [], "events": [{"at": {"day": "2027-03-08", "minute": 516}, "enteredAt": {"day": "2027-03-08", "minute": 451}, "body": {"type": "tickPay", "templateId": "pay1", "occurrence": "2027-03-08", "amount": 293323, "method": "partner"}}, {"at": {"day": "2027-03-08", "minute": 516}, "enteredAt": {"day": "2027-03-08", "minute": 1017}, "body": {"type": "tickPay", "templateId": "pay1", "occurrence": "2027-03-08", "amount": 294323, "method": "quickAdd"}}], "checkDays": [{"day": "2027-03-10", "minute": 540}], "note": "budget=feasible; style=rich; end=2027-03-31; card=no; olderDebt=0; setupAutoItems=in-opening-balance"}},
 {
  "name": "seed 20261216 #1 P2 Due: apple-pay-rent-linked",
  "prop": "P2",
  "field": "Due",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 1,
   "currency": {
    "code": "JPY",
    "digits": 0
   },
   "start": {
    "day": "2028-03-14",
    "minute": 791
   },
   "openingBalance": 471977,
   "goal": 0,
   "pay": [],
   "bills": [
    {
     "id": "bill1",
     "name": "Rent",
     "amount": 90787,
     "rhythm": {
      "kind": "twiceMonthly",
      "days": [
       29,
       31
      ]
     },
     "autoPay": false,
     "amountVaries": false,
     "from": "2028-03-14"
    }
   ],
   "events": [
    {
     "at": {
      "day": "2028-03-31",
      "minute": 985
     },
     "enteredAt": {
      "day": "2028-03-31",
      "minute": 986
     },
     "body": {
      "type": "tickBill",
      "templateId": "bill1",
      "occurrence": "2028-03-31",
      "amount": 90787,
      "method": "applePay"
     }
    }
   ],
   "checkDays": [
    {
     "day": "2028-03-31",
     "minute": 1080
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #2 P2 Rcv: pay-before-setup-is-history",
  "prop": "P2",
  "field": "Rcv",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 2,
   "currency": {
    "code": "USD",
    "digits": 2
   },
   "start": {
    "day": "2028-04-29",
    "minute": 833
   },
   "openingBalance": -23733,
   "goal": 0,
   "pay": [
    {
     "id": "pay1",
     "name": "Salary",
     "amount": 183072,
     "rhythm": {
      "kind": "weekly",
      "start": "2028-04-06"
     },
     "directDeposit": false,
     "from": "2028-04-01"
    }
   ],
   "bills": [],
   "events": [
    {
     "at": {
      "day": "2028-04-06",
      "minute": 540
     },
     "enteredAt": {
      "day": "2028-04-29",
      "minute": 833
     },
     "body": {
      "type": "tickPay",
      "templateId": "pay1",
      "occurrence": "2028-04-06",
      "amount": 183072,
      "method": "manual"
     }
    },
    {
     "at": {
      "day": "2028-04-13",
      "minute": 540
     },
     "enteredAt": {
      "day": "2028-04-29",
      "minute": 833
     },
     "body": {
      "type": "tickPay",
      "templateId": "pay1",
      "occurrence": "2028-04-13",
      "amount": 183072,
      "method": "manual"
     }
    },
    {
     "at": {
      "day": "2028-04-20",
      "minute": 540
     },
     "enteredAt": {
      "day": "2028-04-29",
      "minute": 833
     },
     "body": {
      "type": "tickPay",
      "templateId": "pay1",
      "occurrence": "2028-04-20",
      "amount": 183072,
      "method": "manual"
     }
    },
    {
     "at": {
      "day": "2028-04-27",
      "minute": 540
     },
     "enteredAt": {
      "day": "2028-04-29",
      "minute": 833
     },
     "body": {
      "type": "tickPay",
      "templateId": "pay1",
      "occurrence": "2028-04-27",
      "amount": 183072,
      "method": "manual"
     }
    }
   ],
   "checkDays": [
    {
     "day": "2028-04-29",
     "minute": 839
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #150 P2 SaveNow: direct-deposit-before-setup-funds-no-saving",
  "prop": "P2",
  "field": "SaveNow",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 150,
   "currency": {
    "code": "USD",
    "digits": 2
   },
   "start": {
    "day": "2026-10-29",
    "minute": 434
   },
   "openingBalance": 385754,
   "goal": 49579,
   "pay": [
    {
     "id": "pay2",
     "name": "Side job",
     "amount": 45875,
     "rhythm": {
      "kind": "weekly",
      "start": "2026-10-06"
     },
     "directDeposit": true,
     "from": "2026-10-01"
    }
   ],
   "bills": [],
   "events": [],
   "checkDays": [
    {
     "day": "2026-10-29",
     "minute": 1080
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #60 P2 B: autopay-before-setup-in-opening-balance",
  "prop": "P2",
  "field": "B",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 60,
   "currency": {
    "code": "KWD",
    "digits": 3
   },
   "start": {
    "day": "2028-11-19",
    "minute": 605
   },
   "openingBalance": 324045,
   "goal": 0,
   "pay": [],
   "bills": [
    {
     "id": "bill4",
     "name": "Car loan",
     "amount": 34010,
     "rhythm": {
      "kind": "monthly",
      "day": 18
     },
     "autoPay": true,
     "amountVaries": false,
     "from": "2028-11-01"
    }
   ],
   "events": [],
   "checkDays": [
    {
     "day": "2028-11-19",
     "minute": 1439
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #90 P2 Due: spending-entered-for-next-month-is-due",
  "prop": "P2",
  "field": "Due",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 90,
   "currency": {
    "code": "KWD",
    "digits": 3
   },
   "start": {
    "day": "2026-12-06",
    "minute": 1180
   },
   "openingBalance": 72873,
   "goal": 0,
   "pay": [],
   "bills": [],
   "events": [
    {
     "at": {
      "day": "2027-02-02",
      "minute": 648
     },
     "enteredAt": {
      "day": "2027-01-23",
      "minute": 614
     },
     "body": {
      "type": "spend",
      "amount": 3282,
      "name": "Hardware",
      "category": "Shopping",
      "method": "manual"
     }
    }
   ],
   "checkDays": [
    {
     "day": "2027-01-23",
     "minute": 1439
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #151 P2 Exp: refund-dated-later-counts-from-its-day",
  "prop": "P2",
  "field": "Exp",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 151,
   "currency": {
    "code": "KWD",
    "digits": 3
   },
   "start": {
    "day": "2026-12-19",
    "minute": 1028
   },
   "openingBalance": -54719,
   "goal": 0,
   "pay": [],
   "bills": [],
   "events": [
    {
     "at": {
      "day": "2027-02-16",
      "minute": 1287
     },
     "enteredAt": {
      "day": "2027-02-13",
      "minute": 614
     },
     "body": {
      "type": "refund",
      "amount": 8600,
      "to": "bank",
      "name": "Refund",
      "method": "manual"
     }
    }
   ],
   "checkDays": [
    {
     "day": "2027-02-15",
     "minute": 540
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #117 P2 A: unpaid-bill-of-a-quiet-month-stays-owed",
  "prop": "P2",
  "field": "A",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 117,
   "currency": {
    "code": "KRW",
    "digits": 0
   },
   "start": {
    "day": "2027-05-20",
    "minute": 696
   },
   "openingBalance": 6372859,
   "goal": 0,
   "pay": [],
   "bills": [
    {
     "id": "bill3",
     "name": "Water",
     "amount": 143463,
     "rhythm": {
      "kind": "monthly",
      "day": 1
     },
     "autoPay": false,
     "amountVaries": true,
     "from": "2027-05-20"
    }
   ],
   "events": [],
   "checkDays": [
    {
     "day": "2027-07-01",
     "minute": 5
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #12 P2 B: partner-refund-arriving-after-a-balance",
  "prop": "P2",
  "field": "B",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 12,
   "currency": {
    "code": "USD",
    "digits": 2
   },
   "start": {
    "day": "2026-08-31",
    "minute": 917
   },
   "openingBalance": 337526,
   "goal": 0,
   "pay": [],
   "bills": [],
   "events": [
    {
     "at": {
      "day": "2026-10-13",
      "minute": 1268
     },
     "enteredAt": {
      "day": "2026-10-13",
      "minute": 1268
     },
     "body": {
      "type": "updateBalance",
      "typed": 396140
     }
    },
    {
     "at": {
      "day": "2026-10-13",
      "minute": 535
     },
     "enteredAt": {
      "day": "2026-10-15",
      "minute": 626
     },
     "body": {
      "type": "refund",
      "amount": 66120,
      "to": "bank",
      "name": "Refund",
      "method": "partner"
     }
    }
   ],
   "checkDays": [
    {
     "day": "2026-10-16",
     "minute": 1080
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #10 P2 R: partner-tick-for-last-month-arriving-after-a-balance",
  "prop": "P2",
  "field": "R",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 10,
   "currency": {
    "code": "USD",
    "digits": 2
   },
   "start": {
    "day": "2028-02-20",
    "minute": 885
   },
   "openingBalance": 241769,
   "goal": 0,
   "pay": [],
   "bills": [
    {
     "id": "bill3",
     "name": "Car loan",
     "amount": 1277,
     "rhythm": {
      "kind": "monthly",
      "day": 24
     },
     "autoPay": false,
     "amountVaries": false,
     "from": "2028-02-01"
    }
   ],
   "events": [
    {
     "at": {
      "day": "2028-03-01",
      "minute": 666
     },
     "enteredAt": {
      "day": "2028-03-01",
      "minute": 666
     },
     "body": {
      "type": "updateBalance",
      "typed": 26234
     }
    },
    {
     "at": {
      "day": "2028-02-28",
      "minute": 1205
     },
     "enteredAt": {
      "day": "2028-03-01",
      "minute": 965
     },
     "body": {
      "type": "tickBill",
      "templateId": "bill3",
      "occurrence": "2028-02-24",
      "amount": 1277,
      "method": "partner"
     }
    }
   ],
   "checkDays": [
    {
     "day": "2028-03-01",
     "minute": 1080
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #270 P2 Rcv: partners-typed-ticks-of-one-pay-count-once",
  "prop": "P2",
  "field": "Rcv",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 270,
   "currency": {
    "code": "USD",
    "digits": 2
   },
   "start": {
    "day": "2026-07-16",
    "minute": 541
   },
   "openingBalance": 2107216,
   "goal": 0,
   "pay": [
    {
     "id": "pay1",
     "name": "Paycheck",
     "amount": 475442,
     "rhythm": {
      "kind": "monthly",
      "day": 28
     },
     "directDeposit": false,
     "from": "2026-07-16"
    }
   ],
   "bills": [],
   "events": [
    {
     "at": {
      "day": "2026-08-28",
      "minute": 314
     },
     "enteredAt": {
      "day": "2026-08-28",
      "minute": 369
     },
     "body": {
      "type": "tickPay",
      "templateId": "pay1",
      "occurrence": "2026-08-28",
      "amount": 473421,
      "method": "manual"
     }
    },
    {
     "at": {
      "day": "2026-08-28",
      "minute": 314
     },
     "enteredAt": {
      "day": "2026-08-28",
      "minute": 440
     },
     "body": {
      "type": "tickPay",
      "templateId": "pay1",
      "occurrence": "2026-08-28",
      "amount": 473421,
      "method": "partner"
     }
    }
   ],
   "checkDays": [
    {
     "day": "2026-08-31",
     "minute": 5
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #195 P2 Due: partners-partial-ticks-of-one-bill-count-once",
  "prop": "P2",
  "field": "Due",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 195,
   "currency": {
    "code": "USD",
    "digits": 2
   },
   "start": {
    "day": "2027-06-01",
    "minute": 524
   },
   "openingBalance": -80094,
   "goal": 0,
   "pay": [],
   "bills": [
    {
     "id": "bill2",
     "name": "Streaming",
     "amount": 9408,
     "rhythm": {
      "kind": "monthly",
      "day": 9
     },
     "autoPay": false,
     "amountVaries": false,
     "from": "2027-06-01"
    }
   ],
   "events": [
    {
     "at": {
      "day": "2027-07-09",
      "minute": 855
     },
     "enteredAt": {
      "day": "2027-07-09",
      "minute": 863
     },
     "body": {
      "type": "tickBill",
      "templateId": "bill2",
      "occurrence": "2027-07-09",
      "amount": 7132,
      "method": "manual"
     }
    },
    {
     "at": {
      "day": "2027-07-09",
      "minute": 855
     },
     "enteredAt": {
      "day": "2027-07-09",
      "minute": 1097
     },
     "body": {
      "type": "tickBill",
      "templateId": "bill2",
      "occurrence": "2027-07-09",
      "amount": 7132,
      "method": "partner"
     }
    }
   ],
   "checkDays": [
    {
     "day": "2027-07-10",
     "minute": 1080
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #60 P2 DueBeforeP: pay-of-next-month-ticked-early-is-dated-today",
  "prop": "P2",
  "field": "DueBeforeP",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 60,
   "currency": {
    "code": "KWD",
    "digits": 3
   },
   "start": {
    "day": "2028-11-19",
    "minute": 605
   },
   "openingBalance": 324045,
   "goal": 0,
   "pay": [
    {
     "id": "pay1",
     "name": "Wages",
     "amount": 1017864,
     "rhythm": {
      "kind": "monthly",
      "day": 3
     },
     "directDeposit": true,
     "from": "2028-11-19"
    }
   ],
   "bills": [
    {
     "id": "bill5",
     "name": "Streaming",
     "amount": 11498,
     "rhythm": {
      "kind": "monthly",
      "day": 6
     },
     "autoPay": false,
     "amountVaries": false,
     "from": "2028-11-19"
    }
   ],
   "events": [
    {
     "at": {
      "day": "2028-11-29",
      "minute": 1115
     },
     "enteredAt": {
      "day": "2028-11-29",
      "minute": 1115
     },
     "body": {
      "type": "tickPay",
      "templateId": "pay1",
      "occurrence": "2028-12-03",
      "amount": 1017864,
      "method": "manual"
     }
    }
   ],
   "checkDays": [
    {
     "day": "2028-11-29",
     "minute": 1439
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #90 P2 R: set-savings-difference-moves-to-rollover",
  "prop": "P2",
  "field": "R",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 90,
   "currency": {
    "code": "KWD",
    "digits": 3
   },
   "start": {
    "day": "2026-12-06",
    "minute": 1180
   },
   "openingBalance": 72873,
   "goal": 0,
   "pay": [],
   "bills": [],
   "events": [
    {
     "at": {
      "day": "2026-12-27",
      "minute": 941
     },
     "enteredAt": {
      "day": "2026-12-27",
      "minute": 941
     },
     "body": {
      "type": "setSavings",
      "amount": 534444
     }
    }
   ],
   "checkDays": [
    {
     "day": "2026-12-31",
     "minute": 1080
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #50 P2 LB: legacy-savings-are-cash-before-the-update-month",
  "prop": "P2",
  "field": "LB",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 50,
   "currency": {
    "code": "USD",
    "digits": 2
   },
   "start": {
    "day": "2026-10-26",
    "minute": 1065
   },
   "openingBalance": 35182,
   "goal": 0,
   "pay": [],
   "bills": [],
   "events": [],
   "checkDays": [
    {
     "day": "2026-11-01",
     "minute": 810
    }
   ],
   "note": "shrunk",
   "rolloverFrom": "2026-12"
  }
 },
 {
  "name": "seed 20261216 #111 P2 SaveNow: saving-from-pay-before-a-take-out",
  "prop": "P2",
  "field": "SaveNow",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 111,
   "currency": {
    "code": "JPY",
    "digits": 0
   },
   "start": {
    "day": "2028-07-23",
    "minute": 1077
   },
   "openingBalance": 3011242,
   "goal": 50991,
   "pay": [
    {
     "id": "pay1",
     "name": "Salary",
     "amount": 448223,
     "rhythm": {
      "kind": "monthly",
      "day": 8
     },
     "directDeposit": true,
     "from": "2028-07-23"
    }
   ],
   "bills": [],
   "events": [
    {
     "at": {
      "day": "2028-08-18",
      "minute": 631
     },
     "enteredAt": {
      "day": "2028-08-18",
      "minute": 631
     },
     "body": {
      "type": "takeFromSavings",
      "amount": 9618
     }
    }
   ],
   "checkDays": [
    {
     "day": "2028-08-24",
     "minute": 1439
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #105 P2 A: card-payment-for-a-later-day-moves-nothing-yet",
  "prop": "P2",
  "field": "A",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 105,
   "currency": {
    "code": "USD",
    "digits": 2
   },
   "start": {
    "day": "2027-04-29",
    "minute": 1144
   },
   "openingBalance": 284147,
   "goal": 0,
   "pay": [],
   "bills": [],
   "events": [
    {
     "at": {
      "day": "2027-05-23",
      "minute": 1328
     },
     "enteredAt": {
      "day": "2027-05-20",
      "minute": 933
     },
     "body": {
      "type": "cardPayment",
      "amount": 33148
     }
    }
   ],
   "checkDays": [
    {
     "day": "2027-05-20",
     "minute": 1080
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #50 P2 runOut: overdrawn-only-when-the-bank-is-below-zero",
  "prop": "P2",
  "field": "runOut",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 50,
   "currency": {
    "code": "USD",
    "digits": 2
   },
   "start": {
    "day": "2026-10-26",
    "minute": 1065
   },
   "openingBalance": 35182,
   "goal": 0,
   "pay": [
    {
     "id": "pay1",
     "name": "Salary",
     "amount": 109189,
     "rhythm": {
      "kind": "twiceMonthly",
      "days": [
       10,
       25
      ]
     },
     "directDeposit": false,
     "from": "2026-10-26"
    }
   ],
   "bills": [
    {
     "id": "bill3",
     "name": "Electric",
     "amount": 16425,
     "rhythm": {
      "kind": "monthly",
      "day": 30
     },
     "autoPay": false,
     "amountVaries": true,
     "from": "2026-10-26"
    }
   ],
   "events": [
    {
     "at": {
      "day": "2026-10-28",
      "minute": 768
     },
     "enteredAt": {
      "day": "2026-10-28",
      "minute": 778
     },
     "body": {
      "type": "spend",
      "amount": 1447,
      "name": "Groceries",
      "category": "Food",
      "method": "receipt"
     }
    },
    {
     "at": {
      "day": "2026-10-28",
      "minute": 949
     },
     "enteredAt": {
      "day": "2026-10-28",
      "minute": 966
     },
     "body": {
      "type": "cardSpend",
      "amount": 1338,
      "name": "Coffee",
      "category": "Food",
      "method": "manual"
     }
    },
    {
     "at": {
      "day": "2026-10-28",
      "minute": 1374
     },
     "enteredAt": {
      "day": "2026-10-28",
      "minute": 1384
     },
     "body": {
      "type": "spend",
      "amount": 523,
      "name": "Groceries",
      "category": "Food",
      "method": "manual"
     }
    },
    {
     "at": {
      "day": "2026-10-29",
      "minute": 842
     },
     "enteredAt": {
      "day": "2026-10-29",
      "minute": 861
     },
     "body": {
      "type": "cardSpend",
      "amount": 885,
      "name": "Groceries",
      "category": "Food",
      "method": "manual"
     }
    },
    {
     "at": {
      "day": "2026-10-30",
      "minute": 521
     },
     "enteredAt": {
      "day": "2026-10-29",
      "minute": 970
     },
     "body": {
      "type": "moveToSavings",
      "amount": 14357
     }
    },
    {
     "at": {
      "day": "2026-10-30",
      "minute": 505
     },
     "enteredAt": {
      "day": "2026-10-30",
      "minute": 525
     },
     "body": {
      "type": "tickBill",
      "templateId": "bill3",
      "occurrence": "2026-10-30",
      "amount": 16425,
      "method": "receipt"
     }
    },
    {
     "at": {
      "day": "2026-10-30",
      "minute": 829
     },
     "enteredAt": {
      "day": "2026-10-30",
      "minute": 831
     },
     "body": {
      "type": "spend",
      "amount": 219,
      "name": "Coffee",
      "category": "Food",
      "method": "receipt"
     }
    }
   ],
   "checkDays": [
    {
     "day": "2026-10-31",
     "minute": 810
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #37 P2 A: direct-deposit-on-a-balance-month-counted-once",
  "prop": "P2",
  "field": "A",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 37,
   "currency": {
    "code": "BHD",
    "digits": 3
   },
   "start": {
    "day": "2026-12-16",
    "minute": 734
   },
   "openingBalance": -184921,
   "goal": 0,
   "pay": [
    {
     "id": "pay2",
     "name": "Side job",
     "amount": 197580,
     "rhythm": {
      "kind": "biweekly",
      "start": "2026-12-02"
     },
     "directDeposit": true,
     "from": "2026-12-01"
    }
   ],
   "bills": [],
   "events": [
    {
     "at": {
      "day": "2026-12-28",
      "minute": 1107
     },
     "enteredAt": {
      "day": "2026-12-28",
      "minute": 1107
     },
     "body": {
      "type": "updateBalance",
      "typed": -2706091
     }
    }
   ],
   "checkDays": [
    {
     "day": "2026-12-30",
     "minute": 5
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #101 P2 C: apple-pay-purchase-counts-at-its-purchase-time",
  "prop": "P2",
  "field": "C",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 101,
   "currency": {
    "code": "USD",
    "digits": 2
   },
   "start": {
    "day": "2028-07-01",
    "minute": 742
   },
   "openingBalance": -54976,
   "goal": 0,
   "pay": [],
   "bills": [],
   "events": [
    {
     "at": {
      "day": "2028-08-27",
      "minute": 726
     },
     "enteredAt": {
      "day": "2028-08-27",
      "minute": 736
     },
     "body": {
      "type": "cardPayment",
      "amount": 21328
     }
    },
    {
     "at": {
      "day": "2028-08-27",
      "minute": 636
     },
     "enteredAt": {
      "day": "2028-08-27",
      "minute": 1180
     },
     "body": {
      "type": "cardSpend",
      "amount": 818,
      "name": "Pharmacy",
      "category": "Health",
      "method": "applePay"
     }
    }
   ],
   "checkDays": [
    {
     "day": "2028-08-31",
     "minute": 5
    }
   ],
   "note": "shrunk"
  }
 },
 {
  "name": "seed 20261216 #1 P3 addThenDelete: deleting-a-balance-brings-back-the-one-before",
  "prop": "P3",
  "field": "addThenDelete",
  "tz": "America/New_York",
  "scenario": {
   "seed": 20261216,
   "index": 1,
   "currency": {
    "code": "JPY",
    "digits": 0
   },
   "start": {
    "day": "2028-03-14",
    "minute": 791
   },
   "openingBalance": 471977,
   "goal": 0,
   "pay": [],
   "bills": [],
   "events": [
    {
     "at": {
      "day": "2028-03-21",
      "minute": 1229
     },
     "enteredAt": {
      "day": "2028-03-21",
      "minute": 1229
     },
     "body": {
      "type": "updateBalance",
      "typed": 447874
     }
    },
    {
     "at": {
      "day": "2028-03-21",
      "minute": 1290
     },
     "enteredAt": {
      "day": "2028-03-21",
      "minute": 1290
     },
     "body": {
      "type": "delete",
      "eventIndex": 0
     }
    }
   ],
   "checkDays": [
    {
     "day": "2028-03-25",
     "minute": 1080
    }
   ],
   "note": "budget=feasible; style=normal; end=2028-03-31; card=no; olderDebt=0; setupAutoItems=in-opening-balance; typos=1; ddDifferent=1"
  }
 }
];

for (const c of CASES) {
  test(c.name, () => {
    const zone = process.env.TZ;
    process.env.TZ = c.tz;
    try {
      const run = PROPERTIES[c.prop](c.scenario, { model, tz: c.tz });
      const failed = run.failures.filter((f) => String(f.field ?? "").split(":")[0] === c.field);
      assert.equal(
        failed.length,
        0,
        failed.map((f) => `${f.moment ? f.moment.day + " minute " + f.moment.minute + ": " : ""}expected ${JSON.stringify(f.expected)} vs actual ${JSON.stringify(f.actual)}: ${f.message}`).join("; ")
      );
    } finally {
      process.env.TZ = zone;
    }
  });
}

// ---------------------------------------------------------------- unit checks of the same fixes

import { importsToLink } from "../src/services/entryQuestions.ts";
import { countedBalances, isAfterBalance } from "../src/services/balanceMoment.ts";
import { monthFigures } from "../src/services/monthSummary.ts";
import { planCorrection } from "../src/services/correction.ts";
import { cardEntry } from "../src/services/creditCard.ts";
import { setIncomeConfirmedFrom } from "../src/services/recurring.ts";

import { setActiveCurrency } from "../src/utils/money.ts";
import { beforeEach } from "node:test";

const at = (day: number, hour: number, minute = 0, month = 11, year = 2026) => new Date(year, month, day, hour, minute).getTime();
// The framework cases above set each scenario's currency; these are in dollars.
beforeEach(() => setActiveCurrency("USD", "en-US"));

test("found: an Apple Pay purchase that exactly one open bill fits is linked to it when it comes (D10)", () => {
  const rent = { id: "rent", type: "expense", name: "Rent", amount: 1200, category: "Rent", frequency: "monthly", startDate: at(1, 12, 0, 10), createdAt: at(1, 12, 0, 10), isActive: true, userId: "u" };
  const imported = { id: "ap1", type: "expense", amount: 1200, description: "Rent", category: "Rent", date: at(1, 12), createdAt: at(1, 13), source: "applePay", unconfirmed: true, userId: "u" };
  const links = importsToLink([imported], [rent]);
  assert.equal(links.length, 1, "linked with no question");
  assert.equal(links[0].fields.recurringTransactionId, "rent");
  assert.equal(links[0].fields.paidFor, "2026-12-01");
  // A second identical import is not linked to the same occurrence.
  const again = { ...imported, id: "ap2", createdAt: at(1, 14) };
  assert.equal(importsToLink([imported, again], [rent]).length, 1);
});

test("found: an entry made before a balance on another phone but arriving after it is asked about (D7, savedAt)", () => {
  const balance = { id: "b", type: "income", amount: 0, isAdjustment: true, date: at(13, 12, 0, 9), createdAt: at(13, 21, 8, 9), savedAt: at(13, 21, 8, 9) };
  const partnerRefund = { id: "r", type: "income", refund: true, amount: 661.2, date: at(13, 12, 0, 9), createdAt: at(13, 8, 55, 9), savedAt: at(15, 10, 26, 9) };
  assert.equal(isAfterBalance(partnerRefund, balance), true, "arrived after the balance, made before it");
  const ownBefore = { ...partnerRefund, savedAt: at(13, 8, 56, 9) };
  assert.equal(isAfterBalance(ownBefore, balance), false, "arrived before the balance: already counted");
  // Cautious reading for money in: already in the balance (absorbed).
  const counted = countedBalances([balance, partnerRefund]);
  const kept = counted.find((tx: any) => tx.id === "b");
  assert.equal(kept.type, "expense");
  assert.equal(kept.amount, 661.2, "the balance absorbs the refund it already held");
});

test("found: deleting the newest balance of a month leaves the one before it counting (no trace)", () => {
  const now = new Date(at(16, 15));
  const spend = { id: "s", type: "expense", amount: 100, date: at(5, 12), createdAt: at(5, 12), userId: "u", description: "x", category: "Food" };
  const first = planCorrection({ transactions: [spend], recurringTransactions: [], goal: 0, now: new Date(at(10, 9)), balance: 500, uid: "u" }).entry!;
  const one = [spend, { ...first, id: "b1" }];
  const second = planCorrection({ transactions: one, recurringTransactions: [], goal: 0, now, balance: 700, uid: "u" }).entry!;
  const two = [...one, { ...second, id: "b2" }];
  assert.equal(monthFigures(two, [], 0, now, 0).left, 700, "the newest balance counts");
  assert.equal(monthFigures(one, [], 0, now, 0).left, 500, "deleted: the one before counts again");
});

test("found: a card payment for a later day changes nothing until its day (README §2.3)", () => {
  setIncomeConfirmedFrom(null);
  const income = { id: "i", type: "income", amount: 2841.47, date: at(1, 12, 0, 4, 2027), createdAt: at(1, 12, 0, 4, 2027), userId: "u", description: "Pay", category: "Salary" };
  const now = new Date(at(20, 18, 0, 4, 2027));
  const later = { ...cardEntry("paid", 331.48, now, "u", new Date(at(23, 12, 0, 4, 2027))), id: "p" };
  const before = monthFigures([income], [], 0, now, 0);
  const after = monthFigures([income, later], [], 0, now, 0);
  assert.equal(after.left, before.left, "Left to spend unchanged before its day");
  assert.equal(after.available, before.available);
});

test("found (MR-28 under D3): with no saving, last month's leftover is rollover, so the typed balance leaves L = 3,800", async () => {
  // The MR-28 regression test expects L 3,000, which reads November's 800 as
  // savings (the rule before D3; it is what a legacy budget still gives, see
  // reconciliation.md). Under README §3/D3 a new budget keeps it as R.
  const { carryOf } = await import("../src/services/savings.ts");
  const { setRolloverFrom } = await import("../src/services/savingsPlan.ts");
  setRolloverFrom(null);
  const NOV = 10;
  const now = new Date(at(10, 15));
  const credit = { id: "c1", type: "expense", amount: 200, paymentType: "credit", date: at(5, 12, 0, NOV), createdAt: at(5, 12, 0, NOV), userId: "u", description: "Shoes", category: "Shopping" };
  const txs = [
    { id: "i1", type: "income", amount: 1000, date: at(1, 12, 0, NOV), createdAt: at(1, 12, 0, NOV), userId: "u", description: "Pay", category: "Salary" },
    credit,
    { id: "i2", type: "income", amount: 3000, date: at(1, 12), createdAt: at(1, 12), userId: "u", description: "Pay", category: "Salary" },
    { ...cardEntry("set", 200, new Date(at(10, 14)), "u"), id: "set" },
  ];
  const carried = carryOf(txs, [], 0, 2026 * 12 + NOV, 2026 * 12 + 11, now);
  const plan = planCorrection({ transactions: txs, recurringTransactions: [], goal: 0, now, balance: 4000, carried, uid: "u" });
  const withBalance = [...txs, ...(plan.entry ? [{ ...plan.entry, id: "bal" }] : [])];
  const figures = monthFigures(withBalance, [], 0, now, carryOf(withBalance, [], 0, 2026 * 12 + NOV, 2026 * 12 + 11, now));
  assert.equal(figures.left, 3800, "L = 3,000 pay + 800 rollover + 200 correction − 200 older card debt");
  assert.equal(figures.card, 200);
});
