# SpendLog Roadmap

## Release follow-up

Verify the deployed API revision against the signed Android candidate, then complete the [release checklist](android/RELEASE.md). Confirm Google sign-in with the release certificate and check Gemini availability in the deployed environment.

## Planned Enhancements (Not Started)

- **Distributed Rate Limiting**: Replace per-instance in-memory `express-rate-limit` with a shared store if high-traffic abuse protection is needed.
