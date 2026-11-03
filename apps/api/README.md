# AAC API and backend for frontend

Node 26 / Fastify 5 / TypeScript, PostgreSQL and a confidential Keycloak client. This is implementation, not a claim of production security, device passkey qualification, original Avaz service compatibility or complete connected-product parity.

## Run and configuration

Install through the root npm workspace. Build with `npm run build -w @avaz/api`, apply migrations with `npm run migrate -w @avaz/api`, then start with `npm run start -w @avaz/api`. Compiled migration execution is `node apps/api/dist/migrate.js`; retain `apps/api/migrations` beside `dist` in the image. Runtime never creates schema automatically. Migrations use a separate owner connection, a PostgreSQL advisory lock and a hash ledger.

| Variable | Contract |
|---|---|
| `PORT` | 3000 by default |
| `DATABASE_URL`, `MIGRATION_DATABASE_URL` | Separate runtime and migration PostgreSQL connections; `_FILE` variants supported |
| `APP_ORIGIN` | Exact browser origin; local edge example `http://localhost:8089` |
| `OIDC_ISSUER` | Exact public issuer, local example `http://localhost:8180/realms/avaz` |
| `OIDC_INTERNAL_URL` | Optional private transport URL for token/JWKS calls, e.g. `http://keycloak:8080/realms/avaz`; same realm path |
| `OIDC_CLIENT_ID` | `avaz-bff` by default |
| `OIDC_CLIENT_SECRET` | Secret value or `_FILE`; never a frontend variable |
| `SESSION_ENCRYPTION_KEY` | Canonical base64 encoding of 32 random bytes, or `_FILE`; AES-256-GCM protects server token storage |
| `MEDIA_DIR` | Private writable media directory; production `/data/media` |
| `ALLOW_INSECURE_LOCAL` | Explicit `true` permits HTTP public URLs only on localhost/loopback; never a public deployment |
| `SNAPSHOT_MAX_BYTES` | Default 100663296 (96 MiB); configurable up to 134217728; frontend handles 413 |

Production requires HTTPS public origins and pinned identity configuration. Keycloak callback is `${APP_ORIGIN}/auth/callback`; backchannel logout is `/auth/backchannel-logout`, reachable by Keycloak through the configured internal/edge URL. Exact post-logout redirect is `${APP_ORIGIN}/`. Require a qualified passwordless/strong authentication flow: application step-up verifies recent `auth_time` and the same account, not an invented assurance from a password login. No development auth bypass exists.

## Sessions and authorization

`GET /auth/login` starts code + PKCE S256 with a five-minute, one-use database transaction bound to a browser cookie. `?stepUp=true` requests fresh authentication for the current account. ID tokens require pinned issuer/audience, RS256 signature, nonce, expiry and authentication time. The BFF rotates opaque session cookies and stores only their SHA-256 hashes; OAuth tokens remain encrypted server-side with session-bound authenticated encryption. Sessions use 15-minute idle and eight-hour absolute limits; sensitive operations require authentication within five minutes.

`GET /auth/session` returns authentication availability and, when signed in, `{account,csrfToken,expiresAt,authTime}`. Mutations require this CSRF token in `x-csrf-token` and an exact matching `Origin`. `POST /auth/logout` revokes the local session and returns a Keycloak `logoutUrl`; navigate there to finish IdP logout. GET logout is deliberately 405. Signed backchannel logout checks issuer/audience/event/time and records replay identifiers. Refresh-token failure invalidates the session; IdP outages fail protected cloud operations without changing local AAC data.

Application permissions use current PostgreSQL memberships. Owners manage a profile; caregivers read/write vocabulary and media; communicators read communication data with history removed; auditors read redacted audit metadata only. Keycloak role labels do not grant object access. Mutations lock the profile before checking grants in a separate current database read, including grant changes. Profile creation rechecks that its owner remains enabled after acquiring the account lock. API checks must also be used by any future worker; no background worker is currently installed. Migration 002 removes runtime audit update/delete privileges; retention belongs to a separate operator.

## Resource contracts

- `GET/POST /api/profiles`; `GET/PATCH/DELETE /api/profiles/:id`. Creation accepts `{name}`; metadata update and deletion require owner permission. Deletion requires step-up and removes profile data/media. `id` is a server UUID, separate from local vocabulary identifiers.
- `GET /api/profiles/:id/snapshot` returns `{revision,snapshot,updatedAt}`. PUT accepts `{baseRevision,mutationId,snapshot}`. Snapshot is opaque, bounded JSON preserving raw data. The API validates transport/depth/unsafe keys, not AAC schema semantics; the domain adapter validates those before synchronization. A matching retry returns its original revision; reused IDs with different contents/actors fail. Revision conflict returns 409 with `revision`.
- `GET/POST /api/profiles/:id/members`; `DELETE /api/profiles/:id/members/:accountId`. Owner writes require step-up. POST accepts `{accountId,role}` for an existing application account. The primary owner cannot be demoted/removed. Invitations, ownership transfer and email discovery are not implemented.
- `GET/POST /api/profiles/:id/backups`; `GET/DELETE /api/profiles/:id/backups/:backupId`. Owner-only; POST `{label}` captures the current cloud snapshot, not an unpushed local board. Backups retain the profile media set conservatively. Download returns JSON, not a portable ZIP containing blobs.
- `POST /api/media?profileId=UUID` accepts `{mimeType,dataBase64}` up to 8 MiB decoded; returns `{id,profileId,mimeType,size,sha256,url}`. `GET/DELETE /api/media/:id` rechecks profile access. Allowed image/audio headers are inspected; SVG is rejected. This is bounded format/header validation, not full decoding/transcoding or malware qualification. Media deletion rejects active snapshot references or any retained profile backup.
- `GET /api/audit?profileId=UUID` returns the latest 200 ID/event/time records for owners/auditors, with no communication content. `GET /api/account` returns the current application identity. DELETE requires step-up, rejects unresolved owned profiles and disables the application account; the response explicitly says the identity-provider account was not deleted.
- `GET /api/health/live`, `/api/health/ready`, `/api/capabilities`. Readiness verifies database schema availability and private media-directory writability; `identityConfigured` is configuration, not IdP reachability or qualified passkey support. Unconfigured authentication fails closed with 503. Payments, remote speech/search and push notifications report false.

## Verification and remaining operational work

`npm test -w @avaz/api` runs deterministic security/OIDC tests. PostgreSQL tests additionally need `TEST_DATABASE_URL` pointing at an isolated database; set `TEST_MIGRATION_DATABASE_URL` to initialize it. Without that URL integration tests are explicitly skipped. Synthetic fixture sessions are inserted only inside tests, with no HTTP bypass. Run real Keycloak/browser/passkey acceptance separately.

Tests cover cryptographic tampering, callback-token validation, CSRF, cross-profile access, grant revocation, concurrent writes, idempotent retries, media retention and redacted audit. They do not certify production security. Final qualification must cover real realm enrollment/recovery, exact browser cookies, backup/restore, physical tablet input and service failure.

Large snapshot/backup transfers authenticate and authorize before body parsing, allow one concurrent request per API process and apply a 12/minute route limit. Clients retry a `snapshot_busy` 429 with backoff; they must retain the same mutation ID and body. Provision at least 1 GiB memory for a process handling the measured 76 MiB full/raw import and qualify peak usage at deployment. Global ingress limits remain necessary across replicas.

Current limits: account deletion does not delete Keycloak identity; no invitations, owner transfer, full-profile portable cloud archive, payment providers or workers; media headers do not fully decode files. Recordings/backups are private but disk/database at-rest encryption remains infrastructure-owned. Sessions, idempotency and audit data require a defined retention job; media files orphaned by a crash need a reconciliation job. Revocation cannot retract a disconnected local copy. Limits currently include 100 owned profiles, 100 backups per profile and 1 GiB/10,000 media objects per profile; distributed rate limiting and storage budgets require deployment qualification.
