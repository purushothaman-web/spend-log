# Authentication & Security

## Authentication Flow

- **Access & Refresh Tokens**: Login issues a 15-minute JWT access token (`JWT_SECRET`, sent in `Authorization: Bearer ...`) and a 7-day JWT refresh token (`JWT_REFRESH_SECRET`, stored as SHA-256 hash in `SessionModel` and set as an `HttpOnly`, `SameSite=Strict`, `Secure` in production cookie).
- **Registration & Password Reset**: Uses `crypto.randomBytes(32)` tokens with 24h verification expiry and 1h password-reset expiry. Non-disclosing responses are returned for `/forgot-password` and `/resend-verification`.
- **SMTP Delivery**: Configured via `backend/src/services/mailer.ts` (`MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `MAIL_FROM`). In Vercel production (`api/index.js`), email-sending auth routes return `503` if SMTP is unconfigured to avoid creating unusable unverified accounts.
- **Two-Factor Authentication**: Optional TOTP (`otpauth`) with hashed recovery codes.
- **Google Sign-In**: `POST /api/v1/auth/google` and `/google/link` verify Google ID tokens via `google-auth-library` (`GOOGLE_CLIENT_ID`). Existing email accounts require password sign-in and explicit linking from Security settings.
- **Account Deletion**: `DELETE /api/v1/auth/account` requires matching email confirmation and isolates deletion strictly to `req.userId`.
- **No Platform Admin**: SpendLog has no platform-level `isAdmin` or `superadmin` role; all data access is strictly owner-scoped (`ownerId: req.userId`).

## Security Controls & Known Limitations

- **Headers & Sanitization**: `helmet`, `express-mongo-sanitize`, `xss-clean`, `cors` (explicit origin list, no wildcard credentials), and `Cache-Control: private, no-store` on `/api/*`.
- **Proxy Trust**: `app.set('trust proxy', 1)` enabled for Vercel reverse proxy IP resolution.
- **Rate Limiting Limitation**: `express-rate-limit` uses an in-memory store per serverless instance (resets on cold starts). For strict global rate limiting, add a distributed store (e.g., Redis/Upstash) later.
