# Identity, passkeys and application access

**Identity design and acceptance baseline — 4 November 2026.** Local real Keycloak/virtual-WebAuthn flows are tested. See [implementation](IMPLEMENTATION.md); physical devices and production enrollment/recovery remain open. The selected architecture is Node.js 26 / TypeScript / Fastify 5 BFF and API, PostgreSQL 18, and a separate Keycloak service in Docker. Keycloak is the default mature identity provider; domain permissions remain application-owned. This document complements [SECURITY.md](SECURITY.md) and [DEPLOYMENT.md](DEPLOYMENT.md).

Execution follows **M01 → S01 security design → B01 backend/Docker/PostgreSQL → B02 identity/passkeys/authorization → M02 React → M03–M16**. M13 integrates cloud and commercial behavior. The compatible Keycloak release/image is selected and pinned at B01; OIDC/session-library integration, realm/passkey settings and identity qualification belong to B02. The later user instruction authorizes local implementation and synthetic enrollment qualification. Production enrollment and external sends remain separate operator actions.

## Authority and account boundaries

Keycloak owns identities, credentials, authentication and identity sessions. Node owns the browser session, validated identity context and application authorization. PostgreSQL holds application accounts, communicator profiles, memberships, invitations, permissions and entitlements. Separate identity/application databases and credentials; domain code must not query Keycloak tables.

Link accounts by immutable `(issuer, subject)`, never by email alone. Email verification establishes control of an address, not permission to an existing communicator profile. A local communicator profile need not have an email or online account. A caregiver may manage several profiles; each relationship needs a current grant. Authentication never grants access to all profiles by default.

## Passkey baseline and domain commitment

Enable Keycloak passkeys and the passwordless registration action. Use the **WebAuthn Passwordless Policy**, requiring discoverable credentials and user verification. Keep ordinary WebAuthn second-factor policy distinct. Offer platform and roaming authenticators, with conditional UI plus an explicit sign-in button. Additional 2FA can be skipped by Keycloak's default flow after passkey authentication; record the intended assurance instead of assuming two prompts. [Keycloak passkey configuration](https://www.keycloak.org/docs/latest/server_admin/index.html#passkeys), [default-flow behavior](https://www.keycloak.org/2025/09/passkeys-support-26-4)

Fix the production identity hostname, RP ID and exact permitted origins **before real credential enrollment**. For illustrative hosted login at `https://auth.aac.example`, prefer RP ID `auth.aac.example`: no scheme, path or port. WebAuthn executes at the identity origin, not the React origin. Development/staging have separate identity contexts. Domain changes need a credential-migration plan; wildcard origins are not a deployment shortcut.

Keycloak must verify challenge, ceremony type, expected origin, RP ID hash, signature, credential/account binding and required user-verification flags. User presence alone is insufficient. Node must not implement a competing WebAuthn verifier. Synced authenticators may have non-incrementing/zero signature counters; a counter anomaly is a risk signal, not standalone proof of cloning. [WebAuthn verification and counters](https://www.w3.org/TR/webauthn-3/#sctn-verifying-assertion)

The Samsung Android 11 tablet remains unqualified. Google's Android 9+ Chrome support statement does not prove its installed browser, provider, screen lock or accessible enrollment. Test actual registration, authentication, cancellation, UV, recovery and supported security keys. Unsupported devices receive a qualified security-key or other explicitly designed strong route, never an automatic email/SMS-only downgrade. [Google supported environments](https://developers.google.com/identity/passkeys/supported-environments)

## BFF login and session policy

The confidential Node BFF uses OIDC Authorization Code with **PKCE S256**, unpredictable transaction-bound state and nonce. Validate issuer, audience, signature/JWKS, expiry and nonce through a maintained library; bind callbacks to the initiating transaction and consume them once. Restrict redirect and post-logout URLs exactly. Disable implicit and direct password grants. [OAuth security requirements](https://www.rfc-editor.org/rfc/rfc9700.html)

Keep access/refresh tokens and client credentials server-side. React receives an opaque session cookie, never bearer tokens in JavaScript, IndexedDB or localStorage. Use a host-only `__Host-` cookie with Secure, HttpOnly, Path `/`, and an explicit SameSite policy. Prefer Strict for the application session; qualify the OIDC transaction/callback separately. Protect mutations with CSRF defenses and origin checks; rotate session IDs after authentication and privilege changes. PostgreSQL initially stores sessions. [BFF architecture and cookie requirements](https://www.ietf.org/ietf-ftp/rfc/rfc10017.html#section-6.1)

**Proposed S01 defaults:** online sessions expire after 15 minutes idle or 8 hours absolute; privileged administration uses 5 minutes idle and 1 hour absolute. Require recent strong authentication, initially within 5 minutes, for credential changes, recovery, ownership/grant changes and destructive account operations. The application implements and tests the 15-minute idle/8-hour absolute session and 5-minute recent-authentication limits. Separate privileged-operator limits and caregiver/accessibility qualification remain open. Local card taps do not refresh an online session or require authentication.

## Enrollment, credentials and recovery

Define bootstrap explicitly: new accounts follow verified registration or a single-use, expiring invitation bound to its intended recipient. Existing identities require proof before credential addition or account linking. Never attach an existing account merely because a submitted email matches. Administrative bootstrap credentials are temporary, separately controlled and removed after named administrator enrollment.

Require fresh strong authentication for adding/removing passkeys. Encourage two independently recoverable authenticators; two synced copies in one provider are not independent recovery paths. Show credential labels, creation/use information and revocation controls without exposing secrets. Prevent removal of the last working credential until a qualified replacement or recovery route exists. Audit and notify credential/recovery changes.

Keycloak recovery codes normally supplement second-factor authentication; enabling them does not automatically recover a passwordless-only account. [Keycloak recovery behavior](https://www.keycloak.org/docs/latest/server_admin/index.html#_recovery-codes) B02 must prove the complete lost-authenticator flow: surviving strong credential first, otherwise an independently reviewed recovery process with evidence, bounded recovery sessions, notifications and revocation of compromised credentials/sessions. Email can notify or verify contact, but email/SMS alone cannot restore equivalent passkey authority. Do not collect biometrics in application storage.

## Profile permission matrix

These are implemented application roles, separate from Keycloak realm roles. Grants are profile-scoped; platform identity administration is a separate operator boundary.

| Role | Default permission | Excluded unless separately granted |
|---|---|---|
| Communicator | Use assigned board and approved local communication tools | Authoring, grants, account administration, private history export |
| Caregiver | Edit assigned vocabulary/settings and manage permitted media | Ownership transfer, membership administration, unrelated profiles |
| Owner | Manage that profile, memberships, backups/export and lifecycle | Other profiles and identity-platform administration |
| Auditor | Read authorized security metadata and outcomes | Utterance/history contents, recordings, vocabulary mutation |
| Platform administrator | Operate identity/service infrastructure | Automatic application-content access; exceptional access needs an explicit audited procedure |

Enforce current membership, permission, object ownership and lifecycle state on **every API and worker operation**. Cover lists, individual/bulk edits, assets, download URLs, exports, backups and sync. Never trust browser role/profile claims or a coarse token role as object permission. Background jobs carry actor, purpose and resource scope, then reauthorize before execution. Membership removal invalidates relevant authorization caches; pooled database context must not leak between accounts.

## Revocation, offline AAC and qualification

Coordinate local logout, Keycloak logout, refresh-token failure and administrator revocation. Validate backchannel logout signatures, issuer/audience, event and session/subject binding; reject replay and invalidate matching BFF sessions. Define propagation latency and short token lifetimes: offline JWT signature checks alone cannot guarantee immediate revocation. [OIDC backchannel logout](https://openid.net/specs/openid-connect-backchannel-1_0.html), [Keycloak revocation endpoints](https://www.keycloak.org/securing-apps/oidc-layers)

First online enrollment/login needs identity connectivity. Installed local AAC remains usable during expiry/outage under the declared local-access policy. Local unlock is separate from server authentication; passkey login does not itself encrypt browser data. Keycloak `offline_access` concerns delegated tokens, not offline AAC. [Keycloak offline access](https://www.keycloak.org/docs/latest/server_admin/index.html#_offline-access)

On reconnect, bind each outbox item to its originating account/profile and recheck current grants before upload or execution. Retain rejected local changes for recovery; never upload them into a newly signed-in account. Distinguish sign-out from deleting local data. Remote revocation cannot immediately erase or lock disconnected copies; resolve local retention, shared-tablet unlock and offline entitlement policy in S01/M13.

B02 requires real OIDC/passkey, replay/CSRF, recovery, revocation and cross-profile denial evidence. M02/M03 qualify browser storage/session separation; M13 adds queued-job/sync authorization tests; M15 tests physical devices and uninterrupted offline communication. Record actual version/configuration, synthetic fixtures and independent review. Unresolved RP domain, recovery assurance and device support remain visible gates; this plan makes no production-security claim.

## Implemented lifecycle

The user confirmed invitation-only caregiver accounts. Initial enrollment is an operator-created, expiring invitation for a new identity. Profile invitations are a separate, recipient-bound, single-use grant accepted by the intended authenticated account. Existing members can have their role changed; the old member endpoint cannot bypass invitation acceptance to create a new member. Primary ownership transfers require an enabled existing member, an expiring offer and fresh authentication by both parties.

Account controls list application sessions and passkeys, add passkeys through Keycloak's supported required action, retain a final passkey, revoke sessions and disable resolved accounts. Credential deletion and global identity revocation use durable jobs: application sessions end before remote mutation, new logins are blocked while processing, and old in-flight logins cannot reopen access. Provider failures remain pending for operator handling. Total loss of all passkeys remains fail-closed pending a separately approved recovery authority.

The isolated identity realm disables ordinary account-console/API credential-management paths and alternate credential-deletion actions. The BFF holds a dedicated server-side `manage-users` service credential for this realm. That is broad user-lifecycle authority, not a per-user grant; it must be protected as a backend secret. Trusted identity administrators remain able to override credential policy. Details, source references and supported operator commands are in [LIFECYCLE.md](../infra/keycloak/LIFECYCLE.md).
