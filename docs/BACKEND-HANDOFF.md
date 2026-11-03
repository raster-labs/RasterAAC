# Backend contract and integration plan

> **Architecture contract.** Node.js 26/Fastify 5, PostgreSQL 18, Docker and Keycloak now run locally. Actual endpoint contracts and test instructions are in [apps/api/README.md](../apps/api/README.md). Commercial/provider contracts and production deployment remain open. [Deployment plan](/Users/pushparaj/projects/avaz-react/docs/DEPLOYMENT.md) owns operational boundaries.

The sequence is **M01 → S01 security design → B01 backend foundation → B02 identity/access → M02 React foundation → M03–M16**. M13 integrates accounts, synchronization, cloud backup and entitlements with the existing foundation. These resources/endpoints describe the proposed product, not recovered Avaz APIs.

## Evidence and responsibilities

Use [curated decoded references](/Users/pushparaj/projects/avaz-react/reference/decoded) and the [source/domain contract](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/proposed-react-data-contract.ts). The source has 62,504 placements, 4,502 picture records, 12 presets and 66 linked-folder pointers. Preserve logical `ZID` separately from `Z_PK`, coordinates beyond the viewport, per-preset records, placement captions and linked context. Empty prediction/morphology tables and missing stock assets remain explicit gaps; a backend does not supply missing corpora or prove parity.

| Responsibility | Planned owner |
|---|---|
| Grid, sentence, local prediction/speech, editing/settings and export | Browser domain state/repositories; no request per card tap |
| Authentication and passkey ceremonies | Keycloak; Node backend-for-frontend (BFF) manages the application session |
| Profile membership and resource permissions | Node domain API, enforced for every protected operation |
| Accounts, profiles, sessions, revisions and outbox | Application PostgreSQL database |
| Realm/client/credential data | Separate Keycloak database; no domain SQL access |
| Cloud media, packs and hosted backups | Private storage adapter, authorized API, optional isolated worker |
| Protected vendor credentials/elected remote speech | Server adapters; no credentials in React |

Browser speech remains device-dependent; qualify local voices with networking disabled. Remote synthesis cannot establish offline parity. Navigation, sentence composition and playback retain independent lifetimes. [Voice discovery](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis/getVoices), [local voice indication](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService).

## Contracts to freeze

| Resource | Required contract |
|---|---|
| Profile snapshot | Namespaced IDs, schema/revision, locale/vocabulary, placements, links, overrides, scoped settings, unresolved references and preserved raw unknown fields |
| Membership | Account/profile identity, role/capabilities, grant/revocation; communicator/caregiver/owner/auditor/platform-admin policy follows IDENTITY.md and S01 review |
| Immutable pack | Version, languages/presets, dependencies/media manifests, hashes, bytes, MIME and permitted-use provenance |
| Media | Opaque ID, hash, MIME/bytes, dimensions/duration, ownership, processing/deletion state; original path only as provenance |
| Changes | Client/mutation IDs, base revision, ordered operations, resulting revision or explicit conflict |
| Backup | Snapshot/schema version, pack dependencies, custom-media manifest, integrity hashes, creation time and restore state |
| Entitlement | Capabilities, expiry, refresh and offline grace behavior |

Candidate APIs cover capabilities/packs, profile snapshots/change feeds, uploads and backups. Account/session routes belong to B02; speech routes exist only if elected. Define pagination, payload/media limits, idempotency, retries, cancellation, capability discovery and typed errors. Provide versioned schemas, synthetic fixtures and negative authorization tests before connecting React adapters.

## Identity, authorization and privacy

Plan OIDC authorization code flow through the Node BFF; validate issuer, audience, state, nonce and redirects and require/qualify PKCE S256. The browser receives an application session cookie with Secure, HttpOnly and appropriate SameSite attributes, plus explicit CSRF protection for state changes. Keep identity tokens server-side. PostgreSQL stores revocable sessions; test expiration, rotation, logout and administrative revocation. Exact settings and passkey recovery policy belong to S01/B02.

Passkey authentication establishes identity, not profile access. Authorize every profile, change, asset, backup and administrative operation on the server. Client capability flags are presentation only. Scope grants explicitly and reject cross-profile identifiers. Use project-owned services; never reuse extracted credentials or original Avaz endpoints.

Expiry/outages leave available local communication usable. Local edits may queue; upload requires current authorization and conflict checks. Revocation cannot instantly erase an offline device's cache: S01 defines shared-device, logout, cache removal and revocation behavior. Distinguish session clearing from local-profile deletion, and preserve device-specific access preferences.

Proposed defaults keep communication history local and cloud history/speech-text logging disabled. Set retention for revisions, media, backups, tombstones, sessions and security logs. Define export/deletion, backup expiry and provider retention; exclude sentence contents, credentials and recordings from routine telemetry.

## Synchronization and acceptance

Commit edits locally before a retryable outbox. Mutation IDs prevent duplicate application; base revisions detect conflicts. Retain the last usable board while resolving concurrent moves, deletion/edit conflicts and link changes. Never silently rearrange motor-planning slots through last-writer replacement. Define tombstone retention and returning offline-client reconciliation.

Stage immutable packs/media, verify hashes/dependencies and activate atomically. Cache by content identity, not expiring URLs. Handle quota failures and provide export/recovery; browser writes do not guarantee persistence. [Storage persistence and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).

S01 freezes trust boundaries and recovery/access policy. B01 qualifies backend operations; B02 qualifies passkeys/sessions and cross-profile denial. M03/M11 prove lossless import/export and failed-restore isolation. M04–M07 prove local communication with requests blocked, including 1,000 activations without lost/duplicate tokens. M13 tests retries, conflicts, expiry/revocation and interrupted transfers. M15 qualifies physical devices/failures; M16 owns release readiness. Placeholders, mocked authentication and callback-only speech tests do not establish acceptance.

Open decisions: hosting/region, domain/RP ID, sharing/recovery/caregiver policy, storage/media limits, KMS/backups, retention, conflict ownership, remote voices, entitlements and availability objectives. Hand back contracts, errors, session/capability rules, synthetic fixtures and measured acceptance evidence. No external message or provisioning is implied.
