# Android product requirements

Product scope for the light-theme Android app. Check [implementation status](IMPLEMENTATION-STATUS.md) before treating a requirement as verified.

## Identity, setup and control

- Release builds require sign-in on first use. The local-only and demo choices are debug tools. Previously verified users can work offline within the authorization window.
- Support email registration, verification and resend, password login, forgot/reset, Google sign-in, explicit link/unlink, two-factor enrollment, verification, recovery, disable, sessions, revocation, logout and account deletion. Preserve a usable login method. Require identity confirmation and show pending changes before destructive actions. Never treat matching email as permission to merge.
- Setup asks student, salaried or freelance, workspace name, currency, time zone, payday or custom dates, starting accounts and balances, obligations, savings and optional budgets. Suggest INR, Indian grouping and Asia/Kolkata. Permit skipped optional steps and later editing. Keep personal and freelance ledgers separate. Currency changes never relabel historical money.
- Ask for permissions at first use. Explain purpose, data retained and where to revoke. Manual entry must work when the user refuses everything. Distinguish device unlock from server authentication.

## Money and timing

Follow [financial rules](../FINANCIAL-LOGIC.md), [shared implementation](../../packages/finance/src) and [fixtures](../fixtures/finance.json). Port the algorithms and compare serialized outputs before building visualizations.

1. Parse decimal strings into integer minor units, reject excess precision, negative input where direction comes from kind, overflow and currency mismatch. Use checked Long with BigInteger intermediates where needed. Never round via floating point. Keep date-only values in workspace time and timestamps in UTC. Use inclusive start and exclusive end for queries.
2. Derive liquid balance from eligible opening funds and posted ledger movements. Exclude credit limits, speculative income and unconfirmed drafts. Reserve unpaid obligations and protected savings once. Show the components, date boundary, days left and shortfall when negative. Define zero-day handling before division. Recalculate on posting, reversing, midnight, payday, workspace switch and time zone change.
3. Home example on 15 January 2027 uses ₹52,000 income less ₹23,800 spending, leaving ₹28,200. Reserve ₹9,000 bills and ₹5,000 savings. ₹14,200 across 15 days displays ₹946 in the demo at whole-rupee precision. Preserve paise for calculation. The example is illustrative and must never seed real accounts.
4. Affordability takes price, date and source. Compare current and proposed daily allowance, upcoming dips, protected goals and first viable alternative date or explain why none exists within the horizon. Preview changes no records. A separate confirmed entry can post the purchase.
5. Track multiple income sources, expected versus received salary, calendar, payday and custom cycles, allocations, carry-over and explicit rollover. Reserve planned funds without double-booking expenses. Closing presents pending entries, reconciliation differences and a versioned statement. Reopen explicitly with a reason and retain prior versions.

## Ledger and planning

- Support cash, bank, wallet, savings and credit accounts within server enums, opening balance, exclusions, rename, archive, reconciliation and dated adjustment history. Preserve accounts referenced by history. Never confuse UPI or card as a payment method with the account that funds it.
- Support expense, income, own transfer, refund, reimbursement, split, adjustment, lend, borrow and repayment. Link reversals, debts and settlements. Own transfers move equal amounts between distinct compatible accounts. Card repayment reduces outstanding without a second expense. Reject invalid accounts and over-settlement. Editing, deleting and restoring recompute all affected ledgers, budgets and projections together.
- Maintain merchant aliases, category, method, date, tags, notes, receipts, favorites, pins, recent and suggested repeats. Search and combine filters, sort, paginate, inspect revisions and restore eligible deletions. A repeat opens an editable copy with a new identity. Apply previewed user rules only to matching records. Corrections can propose a rule, never silently rewrite history.
- Equal and custom splits must sum exactly including residual paise. Track paid by, personal share, owes versus owed, reimbursements, partial settlements and reminders per person. Show the linked entries before reversing a settlement.
- Weekly, monthly, category and custom budgets show spent, reserved, remaining, pacing, threshold and overshoot. Goals have target, date, priority, protected amount, contributions and milestones. Challenges support no-spend periods and caps with progress, streak, completion and reset. Recompute when transactions change.
- Bills, subscriptions, EMI and recurring income support recurrence, next due date, changes in price, confirm, skip, pause, resume, reschedule and cancel. Retain anchor day through short months. A reminder cannot post an entry. Give each occurrence one identity even after repeated taps.
- Track credit limits, statement and due dates, outstanding, loan principal, rate, term, EMI, interest breakdown, remaining debt and amortization. Separate asset valuation history from cash flow. Net worth equals assets less liabilities without counting the same account twice.
- Calendar groups due, paid and overdue events by local day. Forecast 30, 60 and 90 days, highlight low balances and shortfalls, and compare baseline against income delay, one-time expense and recurring changes. Save, duplicate, delete scenarios and compare dated snapshots. A simulation cannot change the ledger.

## Capture, review and intelligence

- Route manual, text, voice, receipt, notification, share, shortcut, widget and suggested drafts through the same review model. English, Tamil and Tanglish entry supports multiple items. Keep uncertain fields editable and require confirmation. Persist interrupted drafts encrypted. See [device behavior](ARCHITECTURE-PLAN.md).
- Review payment candidates, suspected duplicates, upcoming commitments and uncategorized entries. Evening review summarizes today's spending, unresolved drafts and tomorrow's allowance. Resolve entries independently and allow snooze. Keep pending items after dismissal.
- Import CSV, XLSX and supported PDF statements with account mapping, column and date preview, row errors, duplicate selection, commit summary and batch rollback. Explain unsupported or unreadable files. Export filtered CSV with safe spreadsheet escaping. Portable encrypted backup is a separate operation.
- Explain weekly and monthly changes, category and merchant concentration, unusual transactions, subscription increases, saving rate, emergency runway, debt burden and health score components. Show source entries and date range. Missing history or denominator yields an explanation. Replay a selected month with highlights, comparison and next actions.
- Answer local questions about spending, safe spend, forecasts, affordability, budgets, debts and goals with supporting records, calculation and follow-up suggestions. A proposed transaction, budget or goal goes through review and explicit save. Optional Gemini wording needs per-request consent, a preview of allowed fields, quota/error fallback and a local answer that remains usable offline. Keep exact calculations and all mutations outside the model.
- Include security, data controls, widgets, reminders, import/export, backup, sync and update management as core features. Each must meet its [screen checks](UI-AND-INTERACTIONS.md) and [release tests](ACCEPTANCE.md).
