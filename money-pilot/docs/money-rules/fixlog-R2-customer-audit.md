# Fix log, round 2: stage customer-audit (2026-12-17)

Task: an independent customer-outcome audit. Simulated customers use Budget Geek exactly as intended for 12, 24 and 36 months (spend exactly Today's amount, receive pay, pay bills, use a card, get refunds, pursue savings goals), against the auditor's own exact integer ledger, with checks C1-C9 every day. Results, root causes and rule questions: [customer-outcomes.md](customer-outcomes.md).

Rules kept: no file under `src/`, and none of `model.ts`, `model2.ts`, `toApp.ts`, `gen.ts`, `properties.ts`, was edited. No model was read while writing the auditor's ledger, which was written from README §2-§5 and §10.3. No expected value of an older test was changed (test-changes.md has no new row). Nothing was committed, added or deployed. No package was installed.

## Files

| File | What |
|---|---|
| `tests/money/customer.ts` | New. Personas (`makePersona`), the simulator with its own ledger and checks C1-C9 (`simulate`), and the report builders (`summarize`, `reportOf`) |
| `tests/customerOutcomes.test.mts` | New. In `npm test`: 4 customers for 40 days (about 2 s), harness crashes fail, failed checks are reported as todo (strict with `CUSTOMER_STRICT=1`). With `CUSTOMER_RUN_DIR`: the checkpointed full run, one process per zone shard. With `CUSTOMER_REPORT`: writes `summary.json` |
| `tests/regressionsCustomers.test.mts` | New. 12 permanent tests from the audit (CUST-1 .. CUST-12): 6 app bugs and 1 model disagreement (todo; failing with `REGRESSION_STRICT=1`), 5 pinned readings and rule outcomes (pass) |
| `tests/money/customers-found/*.json` | New. The 12 shrunk customer histories the tests replay |
| `docs/money-rules/customer-outcomes.md` | New. The report |
| `docs/money-rules/fixlog-R2-customer-audit.md` | This log |

## Harness problems found and fixed during the stage (before the full run)

Each was found in the pilot runs, traced to the auditor's own code, and fixed in `customer.ts` only. None changed an expected rule figure.

1. **D19 answers about an entry made ahead.** For a bill entered ahead for the balance's own day, D19 asks about the entry itself (`entry-<id>`). The simulated customer answered in the template form, so the question stayed open (pilot customers #14, #28: app B 29,296 and 133,050 below the real bank). Fixed: such items are answered by event index.
2. **Graph prediction scored when the day did not go as scheduled.** The graph assumes scheduled pay arrives on its day. A customer who ticked that day's pay late made the check fail (#4). Fixed: the prediction is scored only when every item due that day was entered at its scheduled amount.
3. **A zero-amount bill.** The persona builder could make a bill of 0 (#67). gen.ts's `parseNoise` text for 0 with remainder −5 is "-0.5", which rounds to −1, so the app stored −1 (a 1-unit gap). Fixed: no zero bills. (gen.ts never makes 0 amounts, so this is not a framework failure; noted for the gen stage.)
4. **Month-turn B check.** An entry made ahead for the 1st counts from 00:00 (a dated entry counts for its whole day, §2.2-2.3). The check now adds it with the automatic items.

## Runs

| Run | Seed | Customers | Result |
|---|---|---|---|
| Main (frozen code `7d9a07b0…`, 19:06-21:14 HST, 10 processes) | 20261217 | 1,200 (500 x 12, 400 x 24, 300 x 36 months; 4 zones) | 803,957 customer-days; 176,814 failed checks, all attributed to 12 causes; 0 harness errors |
| Fresh seed | 20261218 | 100 x 12 months | the same causes, none new, none unexplained |

Details, denominators and every table: customer-outcomes.md §2-§5.

## Item status

| Brief item | Status |
|---|---|
| 1. Simulator with its own ledger; at least 1,200 customers, seeded, checkpointed; every persona feature asked for | done (customer-outcomes.md §1, §3) |
| 2. Daily read of Today / Plan / Card / Savings / graph via the app's functions; spend exactly, zero, over | done |
| 3. C1-C9 with exact denominators, signed errors, over / under | done (§4) |
| 4. Every failure shrunk, saved, permanent test (strict-failing for app bugs) | done: 12 tests, 12 histories; Q2 / Q5 / V1 / H1 documented by customer (§5) |
| 5. customer-outcomes.md | done |

## Checks at the end

- `npx tsc --noEmit`: clean. The tests folder is excluded from the project's tsc; the three new files were type-checked on their own (`tsc --ignoreConfig --strict …`): clean, apart from a pre-existing error in toApp.ts:581 that is not this stage's.
- `npm test`: 1,066 tests, 1,007 pass, 0 fail, 59 todo.
- `node scripts/verify-i18n-consistency.js`: in sync. No new strings, so nothing to translate.
- `REGRESSION_STRICT=1` on `tests/regressionsCustomers.test.mts`: 7 fail (CUST-1, -2, -3, -9, -10, -11, -12), 5 pass.
