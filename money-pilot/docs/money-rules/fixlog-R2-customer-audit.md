# Fix log, round 2: stage customer-audit (2026-12-17)

Task: an independent customer-outcome audit. Simulated customers use Budget Geek exactly as intended for 12, 24 and 36 months (spend exactly Today's amount, receive pay, pay bills, use a card, get refunds, pursue savings goals), against the auditor's own exact integer ledger, with checks C1-C9 every day. Results, root causes and rule questions: [customer-outcomes.md](customer-outcomes.md).

Rules kept: no file under `src/`, and none of `model.ts`, `model2.ts`, `toApp.ts`, `gen.ts`, `properties.ts`, was edited. No model was read while writing the auditor's ledger, which was written from README §2-§5 and §10.3. No expected value of an older test was changed (test-changes.md has no new row). Nothing was committed, added or deployed. No package was installed.

## Files

| File | What |
|---|---|
| `tests/money/customer.ts` | New. Personas (`makePersona`), the simulator with its own ledger and checks C1-C9 (`simulate`), and the report builders (`summarize`, `reportOf`) |
| `tests/customerOutcomes.test.mts` | New. In `npm test`: 4 customers for 40 days (about 2 s), harness crashes fail, failed checks are reported as todo (strict with `CUSTOMER_STRICT=1`). With `CUSTOMER_RUN_DIR`: the checkpointed full run, one process per zone shard. With `CUSTOMER_REPORT`: writes `summary.json` |
| `tests/regressionsCustomers.test.mts` | New. 10 permanent tests from the audit (CUST-1 .. CUST-10): 5 app bugs and model disagreements (todo; failing with `REGRESSION_STRICT=1`), 5 pinned readings and rule outcomes (pass) |
| `tests/money/customers-found/*.json` | New. The 10 shrunk customer histories the tests replay |
| `docs/money-rules/customer-outcomes.md` | New. The report |
| `docs/money-rules/fixlog-R2-customer-audit.md` | This log |

## Harness problems found and fixed during the stage (before the full run)

Each was found in the pilot runs, traced to the auditor's own code, and fixed in `customer.ts` only. None changed an expected rule figure.

1. **D19 answers about an entry made ahead.** For a bill entered ahead for the balance's own day, D19 asks about the entry itself (`entry-<id>`). The simulated customer answered in the template form, so the question stayed open (pilot customers #14, #28: app B 29,296 and 133,050 below the real bank). Fixed: such items are answered by event index.
2. **Graph prediction scored when the day did not go as scheduled.** The graph assumes scheduled pay arrives on its day. A customer who ticked that day's pay late made the check fail (#4). Fixed: the prediction is scored only when every item due that day was entered at its scheduled amount.
3. **A zero-amount bill.** The persona builder could make a bill of 0 (#67). gen.ts's `parseNoise` text for 0 with remainder −5 is "-0.5", which rounds to −1, so the app stored −1 (a 1-unit gap). Fixed: no zero bills. (gen.ts never makes 0 amounts, so this is not a framework failure; noted for the gen stage.)
4. **Month-turn B check.** An entry made ahead for the 1st counts from 00:00 (a dated entry counts for its whole day, §2.2-2.3). The check now adds it with the automatic items.

## Runs

See customer-outcomes.md §2 for seeds, code fingerprint, commands and timings.
