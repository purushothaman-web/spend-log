# Database Architecture (`spendlog`)

SpendLog uses MongoDB Atlas (`spendlog-db`, database `spendlog`) via Mongoose 8.

## Collections & Models

- **Legacy / Shared User Model (`backend/models/User.js`)**: User identity, password hash, email verification token/expiry, password reset token/expiry, `totpEnabled`, `totpSecret`, `recoveryCodes`, `googleSub`, onboarding state. (Legacy `Expense.js` and `Income.js` are preserved for `migrateLegacy.ts`.)
- **Core v1 Models (`backend/src/models/v1/index.ts`)**: `WorkspaceModel`, `FinancialAccountModel`, `LedgerTransactionModel` (with `ownerId`, `workspaceId`, `amountMinor` string, `revision`, `idempotencyKey`, `deletedAt`).
- **Auth Models (`backend/src/models/v1/AuthModels.ts`)**: `SessionModel` (hashed refresh tokens, device label, masked IP, expiry) and `AuditEventModel`.
- **Ledger Extras (`backend/src/models/v1/LedgerExtras.ts`)**: `MerchantRuleModel`, `ImportBatchModel`, `ContactModel`, `SettlementModel`, `NetWorthAssetModel`, `ValuationSnapshotModel`, `AttachmentModel` (base64 receipts `<= 2 MB`).
- **Planning Models (`backend/src/models/v1/PlanningModels.ts`)**: `BudgetModel`, `GoalModel`, `RecurringScheduleModel`, `LoanModel`, `ChallengeModel`, `CycleCloseModel`.
- **Intelligence Models (`backend/src/models/v1/IntelligenceModels.ts`)**: `ForecastScenarioModel`, `FrozenForecastModel`, `InboxDismissalModel`, `NotificationPreferenceModel`.
- **Sync Models (`backend/src/models/v1/SyncModels.ts`)**: `SyncOperationModel`, `SyncCursorModel`.

## Migration Scripts (`backend/src/migration/`)

- `migrateLegacy.ts` (`runLegacyMigration`): Safely migrates legacy `Expense`/`Income` records to `LedgerTransactionModel` with `dry-run`, `apply`, idempotent rerun, quarantine, and rollback support.
- `removeAdminFields.ts` (`runRemoveAdminFieldsMigration`): Supports `dry-run` and `apply` to `$unset` obsolete `isAdmin`, `role`, and `isSuperAdmin` fields from `users` without modifying user identities or financial data.
