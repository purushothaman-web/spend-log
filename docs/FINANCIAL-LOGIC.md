# Financial Logic

All shared financial calculations live in `packages/finance/src/` (`@spendlog/finance`) and are verified against [fixtures/finance.json](fixtures/finance.json) in `packages/finance/tests/finance.test.ts` and `tests/acceptance/w0-baseline.test.mjs`.

## Core Rules

1. **Exact Minor-Unit Arithmetic**: Monetary values are stored and computed as `BigInt` minor units (e.g., paise for INR, cents for USD) — never IEEE-754 floating-point numbers (`0.10 + 0.20` = `30` minor units).
2. **Currency & Formatting**: Default workspace currency is `INR` with Indian digit grouping (`formatMoneyDisplay`). Changing workspace base currency does not reinterpret historical transaction amounts.
3. **Accounts & Transfers**: Own transfers debit the source account and credit the destination account without inflating income or expense totals.
4. **Splits & Settlements**: Equal and custom splits track friend receivables (`ContactModel`); deleting or editing a split reconciles linked balances. Partial settlements reject over-settlement.
5. **Credit Cards & Loans**: Credit card accounts track outstanding balances separately from liquid accounts. Loan schedules compute monthly amortization (`buildLoanAmortizationSchedule`).
6. **Schedules & Month-End Clamping**: Recurring monthly schedules clamp anchor days to shorter months (e.g., Jan 31 → Feb 28/29 → Mar 31 via `monthlyOccurrenceFromAnchor`). Paused or unconfirmed schedules cannot auto-post.
7. **Cycle Close**: Closing a cycle creates a versioned statement (`CycleCloseModel`) and rejects backdated edits unless explicitly reopened.
8. **Forecasting, Anomalies & Assistant**: Multi-horizon forecasts, MAD anomaly detection (`detectAnomaliesMAD`), financial health score (`computeHealthScore`), and assistant intent classification (`classifyAssistantIntent`) are 100% deterministic.
9. **Import Deduplication & Spreadsheet Safety**: `evaluateImportRows` flags duplicate candidates (`possible_match`) while preserving legitimate equal-amount entries (e.g., two equal transit fares). `escapeSpreadsheetCell` prevents CSV/formula injection on exports.
