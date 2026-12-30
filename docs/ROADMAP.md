# SpendLog Roadmap

## Release follow-up

Configure Google Sign-In and optional Gemini explanations, then verify both in production.

## Planned Enhancements (Not Started)

- **Distributed Rate Limiting**: Replace per-instance in-memory `express-rate-limit` with a shared store if high-traffic abuse protection is needed.
- **Native Android App (PLANNED / NOT STARTED)**: Kotlin + Jetpack Compose + Room offline-first client syncing with `/api/v1/sync/*` and distributed as a personal APK via GitHub Releases (see [android/README.md](android/README.md)).
