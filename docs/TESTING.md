# Testing & Verification

## Verification Commands

| Command | Scope | Database Used |
| :--- | :--- | :--- |
| `npm run lint` | ESLint across `packages/contracts`, `packages/finance`, `backend`, `client` | None |
| `npm run typecheck` | TypeScript `--noEmit` across all 4 packages | None |
| `npm run build` | Compiles `contracts`, `finance`, `backend/dist`, and `client/dist` | None |
| `npm run test:unit` | `@spendlog/finance` (10 tests) + `backend` (5 integration/migration suites) | `mongodb-memory-server` (isolated ephemeral) |
| `npm run verify:deployment` | Validates `vercel.json`, `api/index.js`, package resolution, clean source scan, and serverless handler smoke tests | None |
| `npm run verify:docs` | Validates documentation links, `docs/fixtures/finance.json` vectors, and repo consistency | None |
| `npm run verify:web` | Full 95-case Web + API acceptance suite (`tests/acceptance/*.test.mjs`) | `mongodb-memory-server` (isolated ephemeral) |

## Windows `%TEMP%` Note

`mongodb-memory-server` writes temporary WiredTiger files to `%TEMP%`. Ensure `%TEMP%` has at least ~500 MB free (or set `TEMP`/`TMP` to a drive with sufficient space) when running `npm run test:unit` or `npm run verify:web`.
