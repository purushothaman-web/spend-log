# SpendLog Roadmap

## Immediate Production Release Steps

1. Commit and push prepared repository to GitHub `main`.
2. Connect existing `spendlog-web` Vercel project to GitHub (`main` production branch).
3. Configure SMTP (`MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `MAIL_FROM`) in Vercel Production environment variables.
4. Run post-deployment functional verification against `https://spendlog-web.vercel.app`.

## Planned Enhancements (Not Started)

- **Google Sign-In UI**: Wire a client-side Google Identity Services button in `client/src/features/auth/AuthPage.tsx` to complement the existing `POST /api/v1/auth/google` backend verifier.
- **Distributed Rate Limiting**: Replace per-instance in-memory `express-rate-limit` with a shared store if high-traffic abuse protection is needed.
- **Optional Gemini Integration**: Keep deterministic `@spendlog/finance` assistant as the zero-cost baseline; add optional opt-in LLM phrasing only if explicitly approved.
- **Native Android App (PLANNED / NOT STARTED)**: Kotlin + Jetpack Compose + Room offline-first client syncing with `/api/v1/sync/*` and distributed as a personal APK via GitHub Releases (see [android/README.md](android/README.md)).
