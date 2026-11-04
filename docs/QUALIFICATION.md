# Local qualification record

Updated 4 November 2026 for the isolated Docker application at **http://localhost:8089**. This record distinguishes implemented behavior, executed local tests and remaining device/deployment acceptance. Full original-app parity and production release are not claimed.

The final Docker candidate includes the compact-landscape correction and passes all 64 browser cases. Type checks and production builds pass, and all 31 served static files match the local build byte for byte. [planning/qualification.json](../planning/qualification.json) records source hashes, current results, retained prior-candidate evidence and remaining gates.

## Executed evidence

| Check | Result and scope |
|---|---|
| Type checks and production builds | Domain, React and Node API pass for the final candidate; Docker edge/API/identity/database are healthy. All 31 served static files match the local build |
| Domain tests | **32/32 pass**, including source identity/preset preservation, frozen membership/geometry, migration boundaries, lossless transfers and validation |
| Web/data/runtime tests | **64/64 pass**, covering transactional storage and recovery, bounded import, media privacy, navigation/composition, editor behavior, captions, phrase folders and account UI helpers |
| API with real PostgreSQL | **10/10 pass, zero skips**, independently rerun against isolated `avaz_test`; signed OIDC/provider fixtures exercise authorization and failure cases. Current source fingerprint: [API evidence](../apps/api/test-results.json) |
| Stable Docker browser suite | **64/64 pass**, zero failed/flaky/skipped, desktop and tablet-sized Chromium, including two short-landscape cases at 961×433. Final receipt `.local/test-results/browser.json` covers the rebuilt compact-landscape candidate |
| Original passkey acceptance | **Seven checks, three genuine virtual WebAuthn assertions** against Keycloak: PKCE/password-grant denial, enrollment/login, CSRF, fresh step-up/session rotation, logout and signed backchannel revocation. Receipt `.local/auth-e2e-result.json`, 06:34:28 UTC |
| Extended identity lifecycle | **Seven groups, six genuine virtual WebAuthn assertions**: invitation enrollment, second passkey, alternative-removal bypass denial, selective BFF/provider session revocation, durable credential removal/last-key protection, revoke-all and account disable. Receipt `.local/auth-lifecycle-e2e-result.json`, 06:59:16 UTC |
| Fresh realm configuration | **Six groups pass** on a uniquely named disposable Keycloak realm created through supported Admin REST. Includes exact lifecycle/operator role scopes and denied master/live-realm access; realm removal confirmed. This is not fresh Docker startup or new-database migration evidence |
| LAN operator/configuration | **12/12 guard and bootstrap-retirement tests pass independently**; separate Compose exposure/isolation, SMTP capture and isolated Caddy configuration checks pass. [LAN identity evidence](../infra/keycloak/lan-verification.json) and [LAN guide](LAN-DEPLOYMENT.md) retain the precise scope. No LAN deployment or real enrollment performed |
| Original SQLite and backup compatibility | Authorized source import/round trip retains **62,504 placements, 4,502 pictures, 41 settings, 28 phrases and five phrase folders**, with preserved raw data. The source snapshot has no populated frozen rows |
| Original AVRT compatibility | Recorded production worker/service-worker/CSP test preserves the same vocabulary and one included recording. Wrong password/cancellation preserve existing data; preview writes nothing; explicit activation creates a new profile. Prior receipt: `.local/avrt-browser-validation.json` |
| Encrypted local restore drill | **15 application tables and 101 Keycloak tables** restored into new disposable targets with schema/count verification; **one synthetic media file, 131,073 bytes**, matched its hash. Tampering/truncation/path/link negatives and cleanup pass. `aclRestorationQualified=false`; live databases were never restored over |

The 32 domain, 64 web and 10 API results total 106 test groups, not 106 assertions. `npm test` without database configuration explicitly skips the two PostgreSQL integration groups; the separate hardened Docker run executes both. The eight API unit groups are not counted again. Browser and actual-identity results are separate evidence, not additions to that unit/integration total.

Browser coverage includes picture/text composition, linked Back, frozen-folder branch replacement, preserved hidden slots and captions, phrase folders, editor undo, recovery preview/cancel/restore-as-copy, offline relaunch, invitation consent, ownership transfer controls and role-sensitive account actions. Account-UI/browser tests use explicit API fixtures; real PostgreSQL authorization and real Keycloak ceremonies are covered separately. Mock speech completion does not qualify audible playback.

## Implemented identity, frozen panels and recovery

Authentication uses Keycloak resident user-verified passkeys and a confidential PKCE BFF. Current server grants govern profile access. Invitation acceptance binds the intended immutable account, owner transfer requires both parties, and fresh same-account authentication protects sensitive operations. Credential removal revokes BFF access before durable provider work, preserves the last passkey and handles uncertain remote success. Account disable immediately blocks application access and queues identity disable/logout; it is not physical erasure. Operator retry tooling is separately tested with isolated PostgreSQL fixtures.

Frozen-panel membership references existing placements and retains unknown source rows. Preset 40 uses a 4×8 main area plus an eight-slot bottom row; hidden pins retain holes and ordinary coordinates are preserved. Frozen-folder origin context and branch replacement follow recovered source rules. Stable equal-row ordering, row-major migration, suppression rules and pin authoring include deliberate web adaptations. [Frozen source review](FROZEN-SOURCE-REVIEW.md) and [implementation boundary](../packages/domain/FROZEN-PANELS.md) distinguish them from original parity.

Local recovery preserves source/media/frozen content through staged backups and recovery revisions; restore-as-copy does not overwrite the current profile. Encrypted operator backups use a separate key and authenticate components before disposable restore. Application and identity dumps are individually consistent snapshots taken at different times, not coordinated PITR or high availability. The successful drill does not establish ACL restoration, off-host recovery or production retention compliance.

## Independent review and privacy

[Independent review](INDEPENDENT-REVIEW.md) records corrected import/media/editor issues and identity concurrency findings. Real PostgreSQL regressions deny a queued destructive request after session revocation, avoid account/FK/session lock cycles, and prevent a failed selective-session retry from permanently blocking login after successful global logout. Independent frozen and account-UI reviews retain their bounded execution receipts; interrupted or failed earlier attempts are not presented as one uninterrupted clean run.

Original database/archive tests used authorized local evidence in ephemeral contexts. Original vocabulary, recordings, passwords and communication histories were not bundled or uploaded. The recorded AVRT run observed zero POSTs and zero CSP violations. Committed fixtures and browser capture artifacts use synthetic content. Missing stock media is reported rather than fabricated. These privacy checks and code reviews are not a penetration test or a general certification.

## Reproduction

Run `npm run typecheck`, `npm run build`, `npm test` and `npm run test:e2e` with the isolated Docker candidate running; the browser suite defaults to localhost:8089. For actual local identity acceptance, run `node tests/auth-passkey.mjs` and `node infra/keycloak/test-lifecycle.mjs` using the isolated synthetic capture service. The latter removes its synthetic identity, application account/jobs and captured invitation while retaining audit metadata.

Run `node --test infra/keycloak/lan-operator.test.mjs infra/keycloak/operator-bootstrap.test.mjs` for LAN identity guard tests. `node infra/keycloak/test-fresh-realm.mjs` is an explicitly mutating local operator test that creates and deletes only its uniquely named disposable realm; it does not launch a LAN installation. See [API instructions](../apps/api/README.md), [operations](OPERATIONS.md), [identity runbook](../infra/keycloak/LIFECYCLE.md) and [LAN deployment](LAN-DEPLOYMENT.md) for bounded commands and protected fixture handling.

## Bounded physical Chrome check

The connected Samsung SM-T295 ran Android 11/API30 and Chrome 155.0.8059.39. The final Docker assets (`index-BwQHPe80.css` and `index-B718x5co.js`) were verified in its dedicated synthetic test tab. At the measured 961×433 CSS viewport and DPR1.33125, the document is also 961×433: sentence controls, paging, navigation and the frozen row fit without page scrolling. The frozen row occupies y377.01–429.00; measured cards remain at least 48.26 pixels tall and navigation targets at least 62.27 pixels tall. Stored main-grid coordinates remain unchanged. Real ADB viewport capture corroborates the DOM bounds.

Synthetic folder/Back navigation, sentence composition, freeze authoring, frozen-folder navigation and reload persistence passed using programmatic pointer input on the actual device. The earlier 817-pixel overflow and interrupted duplicate-notice locator attempt remain recorded separately in [independent review](INDEPENDENT-REVIEW.md). The synthetic profile was removed, original profile/media/snapshot hashes and active/draft state were verified unchanged, and only the test-created USB mappings were removed. Private device evidence is under ignored `.local/device-2026-11-04`; no original vocabulary or native settings were changed.

Chrome reported a secure context, credential APIs and a platform authenticator available. Speech APIs reported nine local voices, including English variants. No physical credential was created or asserted. The layout check was silent. In a later, separately coordinated audio check, one app Speak action played “Hello, this is a speech test.” through the selected installed en_GB voice; actual speech callbacks began and ended without an error. The user confirmed that this phrase was clearly audible. This single attempt does not establish timing across voices, offline speech, manual touch/hold, switch input, printing, Safari or the broader assistive-device matrix. Tablet-sized desktop emulation is separate from this bounded physical result.

## Deployment and remaining gates

The private-LAN setup is prepared for Ubuntu **24.04 LTS** (preferred) or **22.04 LTS** through the documented Docker installation path. It has not been installed or started on the user's LAN server. Select a reserved private IP, stable application/login DNS names, client CA trust, host capacity/firewall policy and named operators before deployment. Public hosting and an external email service are not requirements. Private capture produces short-lived links for deliberate operator handoff; it does not prove ownership of an external mailbox.

Surviving-passkey replacement is implemented. Recovery after losing every caregiver passkey still requires an approved identity-proofing and operator policy; automatic email/SMS reset remains disabled. Host operator/backup/CA-key loss, actual LAN bootstrap retirement and trust on each intended device also require acceptance.

Missing original media and language corpora, native-axis/folder-override variants, specialised original behaviors, external providers and commercial flows remain in the [resource list](REQUIRED-RESOURCES.md) and [implementation register](IMPLEMENTATION.md). Promoted immutable/signed release artifacts, capacity/distributed limits, retention/reconciliation/erasure, upgrade/rollback and off-host restore remain operational gates. Browser code and local data are inspectable; online authorization and secrets are server-owned, and disconnected copies cannot be remotely retracted. No production, full-parity, ASVS-certification or independent penetration-test claim is made.
