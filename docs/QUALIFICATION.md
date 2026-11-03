# Local qualification record

The local Docker candidate was qualified on 3 November 2026 at **http://localhost:8089**. Code, image identities, build hashes, runtime versions and summarized results are recorded in [planning/qualification.json](../planning/qualification.json). Full original-app parity and production release remain open.

## Executed evidence

| Check | Result and scope |
|---|---|
| Type checks and production builds | Domain, React and Node API pass; rebuilt Docker edge is healthy |
| Domain tests | 23/23 pass: source IDs, joins, presets, overrides, raw-data round trips, backup checksums and phrase folders |
| Web/data/runtime tests | 53/53 pass: storage revisions, import rejection, media privacy, encrypted archive parsing, editor/navigation, captions, arrangement, prediction and grapheme boundaries |
| API tests with PostgreSQL | 9/9 pass, no skips, using an isolated real PostgreSQL database and signed OIDC fixture; current fingerprint in [API evidence](../apps/api/test-results.json) |
| Browser workflows | 28/28 pass: 14 workflows on desktop Chromium and tablet-sized Chromium, against the Docker build |
| Actual identity server | Keycloak resident virtual-authenticator registration and three assertions, PKCE, CSRF, stale/fresh step-up, cookie rotation, logout and signed backchannel revocation pass |
| Original SQLite import | 62,504 placements, 4,502 pictures, 12 grid presets and 41 settings survive import and reload; final measured inspection 813 ms and persistence 1,289 ms on this computer |
| Original AVRT import | Production module worker, service worker and CSP pass; wrong password/cancel/unmount preserve existing data; preview saves nothing; explicit new-profile activation retains 62,504 placements, 4,502 pictures, 28 phrases, five folders and one recording |
| Encrypted operator recovery | Both databases restored into disposable targets with schema/count checks; nonempty synthetic media verified; manifest/ciphertext tampering, truncation, links and path violations rejected; cleanup passed |
| Dependency advisory audit | `npm audit --omit=dev` reports zero advisories at qualification time |
| Workspace metadata | 20 milestones, 24 evidence hashes, eight project roles, seven skills, 74 features and 19 acceptance gates validated |

`npm test` without `TEST_DATABASE_URL` explicitly skips the PostgreSQL integration group. The separate Docker PostgreSQL run above executes it; the eight API unit groups are not counted twice. The 85 domain/web/API tests are test groups, not a count of assertions.

Browser coverage includes shared picture/text composition, linked Back, stale speech callbacks, caret editing, caregiver access, editor undo and hidden slots, backup rejection/restore, persisted grid settings, offline relaunch, canceled-media upload exclusion, edit double activation, keyboard alternatives, picture predictions, caption forms, Mistake content preservation, alphabetical display, saved books and phrase-folder operations. Speech callbacks and one cloud privacy case are mocked and explicitly labelled; these do not qualify audible playback or a complete connected sharing service.

## Review and privacy

[Independent review](INDEPENDENT-REVIEW.md) found and verified fixes for canceled-media sharing, malformed backup metadata, blocked edit double-click, excessive span work and Mistake deleting sentence content. It separately checked caption forms and phrase persistence. The primary agent reviewed the AVRT parser/worker and confirmed bounded formats, exact media paths, no unknown-password recovery and no writes before checked preview. The source authors' verification is identified separately from independent review.

Original database/archive tests used authorized local evidence only in ephemeral browser contexts. No original vocabulary, recording, password, history, screenshot or trace was bundled or uploaded. The archive test recorded zero POSTs and zero CSP violations. The one included recording is preserved; missing stock assets are not fabricated. Generated development secret values were checked against all 228 candidate Git files with no matches; this bounded hygiene check is not a general secret scan or penetration test.

## Reproduction

Run `npm run typecheck`, `npm run build`, `npm test`, and `npm run test:e2e` from the project root with the Docker stack running. The browser suite defaults to localhost:8089. Run `node tests/auth-passkey.mjs` for synthetic local identity acceptance. See [API instructions](../apps/api/README.md) for isolated database tests and [operations](OPERATIONS.md) for the encrypted restore drill. Private fixture paths/passwords are not part of shared test configuration.

## Limits and remaining gates

Chromium version 156.0.8078.4 was tested. The tablet project emulates an iPad viewport in Chromium; it is not physical iPad/Samsung qualification. ADB reports no attached device. Physical speech timing/output, touch/switch behavior, hardware passkeys, print, Safari and other browsers remain unqualified. Virtual WebAuthn does not qualify real enrollment/recovery or a physical authenticator.

Frozen-panel behavior is not reconstructed: its native setting can migrate stored positions across roots and the supplied snapshot has no frozen records. Original media/corpora, all language/morphology variants, external providers and commercial flows remain in the [implementation register](IMPLEMENTATION.md). Browser code and downloaded data remain inspectable; online authorization and secrets are server-owned.

Production has not been deployed. Stable HTTPS/RP domains, recovery/operators, promoted signed images, capacity/distributed limits, retention/reconciliation/erasure, upgrade/rollback, off-host recovery and ACL restoration require qualification. Local database snapshots are individually consistent, not a coordinated cross-database PITR guarantee. No ASVS certification or independent penetration-test claim is made.
