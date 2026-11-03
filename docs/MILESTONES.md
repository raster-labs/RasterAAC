# Avaz React reconstruction milestone plan

Updated 3 November 2026 for the requested Node.js backend, Docker deployment, PostgreSQL, passkeys and web security. **Full local milestone implementation is authorized and underway. The application and isolated stack run locally. See [implementation](IMPLEMENTATION.md) and [qualification](QUALIFICATION.md) for code, evidence and remaining gates.**

This plan targets the full known AAC product surface. It separates recovered original behavior, new web design and security qualification. Browser code and downloaded content remain inspectable; privileged behavior and secrets belong on the server.

## Execution order

The dependency order is **M01 → S01 → B01 → B02 → M02**, followed by M03–M16. S01 is security architecture; B01 is Node/PostgreSQL/Docker foundation; B02 is identity and authorization. The original M02–M16 IDs remain stable for feature traceability. There are 20 milestones including M00 setup.

1. Read the latest user instruction, AGENTS.md, planning/project-state.json and the requested milestone.
2. Check prerequisites, evidence and ownership. Complete only necessary reversible local prerequisite work clearly implied by a later start request; do not launch every earlier milestone automatically.
3. Assign bounded files and shared interfaces, implement only when authorized, and obtain independent review for communication/data/security changes.
4. Record actual tests and qualification separately from coding progress. Keep resource and infrastructure blockers visible and continue independent authorized work.
5. Complete a milestone only after its required gates pass. The user explicitly authorized full local implementation. Production deployment remains separate.

planning/milestones.json is the machine-readable register. Update this document and the register together when scope changes.

## Delivery stages

| Stage | Milestones | Outcome |
|---|---|---|
| Planning and evidence | M00, M01 | Scope, source/resources and remaining environment decisions |
| Security and backend first | S01, B01, B02 | Threat model, Docker/Node/PostgreSQL and passkey identity/access boundary |
| React and communication | M02–M07 | UI foundation, local data, grid, speech, keyboard and library |
| Authoring and robust local use | M08–M12 | Editor, settings/access, media, recovery/offline and onboarding |
| Connected product and tools | M13, M14 | Cloud/commercial integration and books/PDF/support |
| Qualification and release | M15, M16 | Feature/security/device acceptance and Docker release operations |

A local communication pilot requires its selected features and recovery gates. It can use an explicitly declared subset of packs; that does not complete full parity. Missing media/corpora are separate dependencies from backend setup. Calendar estimates follow M01/S01 decisions and resource feasibility; no deployment date is implied here.

## Dependencies

```mermaid
flowchart TD
  M00 --> M01
  M01 --> S01
  S01 --> B01
  B01 --> B02
  B02 --> M02
  M02 --> M03
  M03 --> M04
  M04 --> M05
  M05 --> M06
  M06 --> M07
  M04 --> M08
  M05 --> M08
  M07 --> M08
  M05 --> M09
  M06 --> M09
  M08 --> M09
  M08 --> M10
  M09 --> M10
  M03 --> M11
  M08 --> M11
  M09 --> M11
  M10 --> M11
  M09 --> M12
  M11 --> M12
  B02 --> M13
  M11 --> M13
  M12 --> M13
  M10 --> M14
  M11 --> M14
  M12 --> M14
  S01 --> M15
  B01 --> M15
  B02 --> M15
  M06 --> M15
  M07 --> M15
  M08 --> M15
  M09 --> M15
  M10 --> M15
  M11 --> M15
  M12 --> M15
  M13 --> M15
  M14 --> M15
  M15 --> M16
```

Resource recovery can proceed beside security/backend work. M13 integrates connected product behavior using B01/B02; it no longer defers initial backend or identity setup. Provider-dependent M14 work needs its services, while local PDF/print work can proceed independently.

## Milestone steps and acceptance

### M00 Planning workspace and agent setup

Status: **complete**. Entry dependencies: none. Owner: Lead architect.

A documented React reconstruction workspace; application implementation remains unstarted.

1. Create the new sibling repository and keep both Android workspaces intact.
2. Record evidence provenance, feature coverage, backend boundaries and milestone dependencies.
3. Configure project agents, focused skills and a dependency-free setup check.
4. Verify the plans, agent metadata, evidence hashes and absence of application source/dependencies.
5. Extend the planning setup for Node.js, Docker, PostgreSQL, passkey identity and security agents without provisioning or application code.

Exit gate:

- Only planning, reference and working-setup files exist.
- No React scaffold, dependency installation, application code, server, deployment or device mutation occurred.
- Every later milestone is planned and the user can start a named milestone without repeating setup.

External dependencies: None beyond the named entry dependencies.

Parallel work: Assign one writer to shared contracts; use independent review.

### M01 Scope baseline and resource feasibility

Status: **planned**. Entry dependencies: M00. Owner: Lead architect + parity reviewer.

A complete acceptance baseline and an actionable list of content and service dependencies.

1. Walk FEATURE-COVERAGE.md against captured screens, decoded data and native findings; add route/action IDs and unresolved cases.
2. Set the first supported language/vocabulary pack and target browser/device matrix; retain the full product backlog. Start with inspected English India data as a provisional baseline.
3. Inventory missing symbols, audio, prediction corpora and morphology rules; identify recoverable local exports or replacement packs and record provenance.
4. Define original parity versus accepted web adaptations for voices, background tasks, native integrations and disabled hardware features.
5. Confirm the selected Node.js/Docker/PostgreSQL/Keycloak baseline and present remaining hosting, RP-domain, recovery and provider decisions to the user; do not provision services or send external messages.

Exit gate:

- Each required feature has an evidence class, owner, milestone and measurable acceptance case.
- Media/corpus gaps have named owners and a qualification path; placeholders are not counted as parity.
- Browser targets, data boundaries and unresolved user decisions are recorded.
- No untested source feature is declared absent or already reconstructed.

External dependencies: Authorized resources, supported-device decisions and production infrastructure/domain ownership; stack families are now selected.

Parallel work: Resource inventory, source tracing and backend contract planning can proceed independently.

### S01 Security architecture and access contract

Status: **planned**. Entry dependencies: M01. Owner: Lead architect + identity engineer + security reviewer.

A threat model, access model and deployable trust boundaries before backend or React implementation.

1. Define assets and trust boundaries for browser/offline data, Node BFF/API, identity service, PostgreSQL, media, operators and external providers.
2. Adopt the selected Node.js/Docker/PostgreSQL/Keycloak baseline and record supported-version and patching policy.
3. Specify communicator/caregiver/owner/auditor/platform-admin grants, profile ownership and default-deny authorization; map identities by issuer and subject.
4. Define passkey enrollment/recovery, session and step-up policy, production RP ID/origins, offline local access and revocation limitations.
5. Map applicable ASVS 5.0 requirements to project controls and acceptance evidence. Document practical reverse-engineering deterrence without claiming client code or customer-controlled containers can be made unreadable.

Exit gate:

- Threats have control owners and tests covering credential theft, cross-profile access, injection, data loss, abuse and supply-chain compromise.
- No secret, entitlement authority or privileged access decision depends on hidden frontend logic.
- Offline communication, cached-data exposure and delayed revocation are explicit product policies.
- Production domain/RP ID, recovery process, hosting region and key/backup ownership have decisions or named blockers; unknown infrastructure values cannot silently default.

External dependencies: Production hostnames, data region, retention/recovery ownership and target-device passkey support remain to be finalized before deployment/enrollment.

Parallel work: The primary agent assigns bounded files. Security review is independent of implementation; source recovery can continue alongside this stream.

### B01 Node PostgreSQL and Docker foundation

Status: **planned**. Entry dependencies: S01. Owner: Backend engineer + platform engineer + data engineer.

A qualified backend/container foundation before frontend feature development.

1. When implementation is authorized, establish apps/api as a Node.js 26 LTS TypeScript modular API/BFF using Fastify 5; pin maintained patches and test plugin/runtime compatibility.
2. Create PostgreSQL 18 application and Keycloak database boundaries; separate runtime, migration/owner and backup privileges. Plan profile ownership, migrations, session/outbox/idempotency stores and audit metadata.
3. Create Docker build/deployment definitions for TLS edge, API, identity, database and optional worker, with private networks/volumes, non-root operation and runtime secrets.
4. Add typed request/response contracts, parameterized data access, response field allowlists, errors, limits, health/readiness, logging redaction and graceful shutdown.
5. Verify container build isolation, SBOM/dependency/image/secret scanning, pinned artifacts, restore and upgrade procedures with synthetic data.

Exit gate:

- Node 26/Fastify/plugin combination and Keycloak/PostgreSQL versions are recorded and tested; floating production image tags are rejected.
- Only intended TLS entry points are exposed; database and administration/management endpoints are private.
- Application DB credentials cannot perform privileged DDL, read the identity database, or bypass declared ownership controls.
- Secrets are absent from Git, browser assets, image layers and logs; health endpoints reveal no sensitive state.
- Migration failure, database unavailability, restart, backup/restore and media storage failure preserve recoverable state; single-host Compose is not described as high availability.

External dependencies: Docker-capable host/architecture, TLS/domain configuration, private registry, storage and secret/key delivery choices. No provisioning is authorized by the current setup request.

Parallel work: The primary agent assigns bounded files. Security review is independent of implementation; source recovery can continue alongside this stream.

### B02 Passkey identity and server authorization

Status: **planned**. Entry dependencies: B01. Owner: Identity engineer + backend engineer + independent security reviewer.

A secure-by-design identity boundary and authenticated API foundation before React feature work.

1. Configure a pinned maintained Keycloak release for hosted WebAuthn/passkey sign-in, separate realms/clients per environment and protected administration.
2. Implement confidential Node BFF Authorization Code + PKCE S256, exact callbacks, state/nonce and issuer/audience checks with opaque HttpOnly Secure host-only session cookies. Keep all OAuth tokens and client credentials server-side.
3. Configure required user verification and discoverable credentials, safe enrollment/invites, fresh verification for credential/role changes and a reviewed lost-authenticator recovery path.
4. Implement default-deny role plus profile-membership/object authorization for APIs, uploads, downloads, background jobs and sync; do not use email or browser IDs as authority.
5. Test session rotation/expiry, application and IdP logout/revocation, role changes, CSRF, replay, cross-profile access and physical-device passkey capability; preserve offline AAC boundaries.

Exit gate:

- Registration/authentication/recovery/credential management are tested against the actual IdP; mocks cannot qualify identity.
- Invalid origin/RP, UV, challenge/callback replay, wrong issuer/audience and missing session are rejected at the owning layer.
- Every protected route and object class has allow/deny tests; stale grants and queued sync are reauthorized.
- No access/refresh/ID token is stored in browser localStorage, IndexedDB, URLs or service-worker caches.
- Lost passkey recovery does not silently reduce privileged accounts to email/SMS-only access; supported alternatives work on declared devices.
- Existing local boards remain usable within the declared offline policy while protected cloud/admin actions require valid online authority.

External dependencies: Stable authentication domains/RP IDs, credential recovery and session policies; physical tablet/passkey/security-key qualification. No real user enrollment occurs in planning.

Parallel work: The primary agent assigns bounded files. Security review is independent of implementation; source recovery can continue alongside this stream.

### M02 React TypeScript foundation

Status: **planned**. Entry dependencies: B02. Owner: UI engineer + lead architect.

A reproducible browser application foundation after implementation is authorized.

1. Create apps/web with React + TypeScript + Vite after S01/B01/B02 acceptance; pin compatible dependency versions and a lockfile using the selected Node 26 toolchain.
2. Configure type checking, appropriate lint/format rules, unit/component tests and browser test tooling; document exact commands.
3. Establish theme tokens, accessible primitives, responsive shell, error boundaries and feature availability states.
4. Define high-level routes and independent navigation/composition/playback stores; keep sentence state above route changes.
5. Create synthetic fixtures and a browser smoke path; reserve workers and service adapters without fake service success.
6. Integrate the established same-origin BFF session model, browser security policy and capability states; do not invent a second client-side authentication authority.

Exit gate:

- Clean install and production build are reproducible from the lockfile.
- A keyboard-accessible shell loads at the target tablet viewport; no personal data is bundled.
- Type/unit/browser smoke checks run with documented results.
- Shell routes preserve communication state and expose errors accessibly.
- Frontend bundles contain no secrets; UI gates are backed by server authorization and the chosen CSP supports only necessary media/voice features.

External dependencies: None beyond the named entry dependencies.

Parallel work: Assign one writer to shared contracts; use independent review.

### M03 Data contracts import and local persistence

Status: **planned**. Entry dependencies: M02. Owner: Data engineer.

Versioned repositories and a transactional vocabulary importer.

1. Define raw and normalized models for pictures, placements, grid groups, folder context, properties, actions, media and scoped settings.
2. Implement schema/version validation and a worker-based staged import; initially accept the validated decoded database/settings pair. Treat original encrypted AVRT support as a separate M11 compatibility feature.
3. Use ZID joins, preserve Z_PK separately, source strings/nulls/unknown properties and per-preset fields.
4. Build IndexedDB repositories with atomic activation, migration/recovery, profile/locale/vocabulary scopes and explicit concurrency policy.
5. Add a media reference catalog and minimal export/recovery path before relying on browser storage; keep missing asset references visible.
6. Keep local source identity separate from PostgreSQL server ownership. Scope each server-backed record by profile/workspace, use issuer/subject identity mapping and parameterized transactional access.

Exit gate:

- Named fixture yields 22 source tables, 62,504 placements, 4,502 pictures, 12 structural roots and 66 valid pointers.
- All 62,492 nonroot picture/parent references resolve; configured Home 46500 remains distinct from structural root 10008 for grid 40.
- Invalid or interrupted imports leave the previous active vocabulary usable; reimport behavior is deterministic.
- All 41 settings and unknown source properties survive import/export; no private fixture content enters Git.
- Reload, migration failure, quota failure and two-tab write contention have meaningful tests.

External dependencies: Private dataset is used locally only; synthetic fixtures cover CI. Actual assets can arrive later.

Parallel work: Assign one writer to shared contracts; use independent review.

### M04 Picture grid and navigation

Status: **planned**. Entry dependencies: M03. Owner: UI engineer + data engineer.

Stable picture communication layouts and context-correct folder navigation.

1. Render all 12 grid capacities using content coordinates, intentional gaps, captions, color tokens and visibility rules.
2. Implement viewport scrolling/pagination, orientation changes, sidebar, breadcrumbs, Home/Back, Core and Favorites.
3. Resolve ZPOINTER content through a context stack; preserve the displayed link source independently of the target parent.
4. Implement per-folder grids, ordering and frozen-region contracts only to the extent supported by evidence; add sparse fixtures.
5. Connect ordinary activation routing and explicit jump navigation with missing-target/cycle handling; maintain stable slots.

Exit gate:

- Home → DRESS → linked COLORS → Back returns through DRESS.
- Grid 40 rows beyond viewport row 4 remain reachable; hidden items do not silently compact other positions.
- All presets have deterministic geometry; ZLEVEL_ID is never interpreted as depth.
- Repeated navigation and mode changes preserve the sentence strip.
- Jump, pointer, Auto Home and Auto Back are distinct cases; unknown/frozen behavior remains explicitly unqualified.

External dependencies: None beyond the named entry dependencies.

Parallel work: Assign one writer to shared contracts; use independent review.

### M05 Sentence composition and speech

Status: **planned**. Entry dependencies: M04. Owner: Runtime engineer.

Reliable picture/text composition with independently controlled audio.

1. Implement message tokens, delete/clear, pictures toggle, sentence speak/stop, sharing entry points and configurable auto-clear.
2. Translate source activation into explicit events; distinguish word/category/morphology/editor branches and preserve repeated deliberate taps.
3. Implement caption/custom-text/device-voice/file adapters and centralized cancellation/queue state.
4. Map speech scope codes, voice selection and availability; define missing-media/error behavior as a documented web design choice.
5. Use playback IDs and composition revisions so stale completion callbacks cannot alter a newer sentence.

Exit gate:

- CATEGORY may speak under the selected policy but never appends a normal sentence token.
- Speech invocation, composition updates and navigation remain asynchronous; no invented completion ordering.
- Stop, rapid taps, clear during speech, voice changes and missing audio do not corrupt tokens.
- Audible output and completion behavior are tested on the physical tablet/browser, separately from mocked callbacks.
- Offline claims apply only to qualified local voices and present media.

External dependencies: Exact Priya/vendor voice availability and stock audio are unresolved; provider failure must not disable grid communication.

Parallel work: Assign one writer to shared contracts; use independent review.

### M06 Keyboard prediction and morphology

Status: **planned**. Entry dependencies: M05. Owner: Runtime engineer.

Text communication with qualified language resources and predictable editing.

1. Implement the selected data-driven keyboard layouts, shift/numeric modes, alternatives, alert, undo and picture-mode switching.
2. Keep caret/selection and grapheme-safe editing correct for scripts and composition events; stage additional languages by pack.
3. Implement worker-backed current-word, next-word, phonetic and picture prediction with cancellation/version guards.
4. Reproduce the recovered prefix/Metaphone/context query families; separately establish ranking, deduplication, learning and delay semantics.
5. Implement word forms, custom morphology and ROOT/MORPH behavior using verified rules/fixtures; record unsupported rules honestly.

Exit gate:

- Rapid typing, deletion, caret movement and language changes cannot display stale predictions.
- Retrieved query limit 20 is not assumed to be the visible prediction count.
- Prediction toggles work independently and a missing corpus has an explicit capability state.
- Indic/Unicode editing and expected word forms pass representative fixtures.
- Full prediction/morphology parity stays open until corpus/rules and expected rankings are available.

External dependencies: Prediction corpus, ranking and morphology rules are incomplete in the recovered backup.

Parallel work: Resource acquisition and golden-output collection can start in M01.

### M07 Search phrases and communication history

Status: **planned**. Entry dependencies: M06. Owner: Data engineer + UI engineer.

A usable personal communication library.

1. Implement vocabulary search with path guidance and context-correct navigation to results.
2. Implement saved phrases, folders, favorites/core shortcuts and phrase composition.
3. Implement history behavior with documented retention, clear/export controls and local scope.
4. Verify create/rename/move/delete and persistence of personal library records; use synthetic public fixtures.

Exit gate:

- Search distinguishes identical captions at different placements/paths.
- Saved phrases retain intended token/text/audio semantics after reload and export.
- Favorites and Home resolve through ZID with correct linked context.
- Private phrases/history never appear in routine logs, screenshots or CI artifacts.

External dependencies: None beyond the named entry dependencies.

Parallel work: Assign one writer to shared contracts; use independent review.

### M08 Vocabulary authoring and customization

Status: **planned**. Entry dependencies: M04, M05, M07. Owner: UI engineer + data engineer.

Transactional authoring across cards, folders and linked contexts.

1. Implement edit entry/exit, selection/multiselect, toolbar actions, add word/folder/multiple/in-place, copy/paste, show/hide/delete and undo.
2. Define save/cancel/dirty-state and placement versus shared-picture edit scope before persistence.
3. Implement labels, spoken text, word type/color, image visibility, gender captions, word forms and folder properties.
4. Implement links, duplication and field-specific overrides; distinguish arrangement changes from deliberate Remove Gaps operations.
5. Connect media/action editor contracts and immutable undo records; finalize advanced media/action UI in M10.

Exit gate:

- Single tap selects in edit mode; the source double-tap navigation branch has its own fixture.
- Cancel and failed saves preserve prior data; undo restores IDs, references, positions and media bindings.
- Editing one occurrence does not unintentionally change every shared picture or linked folder.
- Bulk operations and reordered/compacted layouts are explicitly initiated and persist deterministically.
- Sparse overrides, spans and frozen-region cases are tested without treating empty source tables as unsupported.

External dependencies: None beyond the named entry dependencies.

Parallel work: Assign one writer to shared contracts; use independent review.

### M09 Settings profiles and accessible input

Status: **planned**. Entry dependencies: M05, M06, M08. Owner: UI engineer + runtime engineer.

Complete settings behavior and accessible communication controls.

1. Implement all 41 exported settings with source code mappings and separate current snapshot versus fresh-install defaults.
2. Implement discovered voice and touch preferences with locale/global scopes; collect missing current values only when needed.
3. Implement themes, captions, color styles, layout/sidebar options, password edit gate, language/vocabulary selection and local communicator identity.
4. Qualify touch hold/repeat/release feedback, keyboard focus and switch access; treat scanning/eye-gaze as conditional capabilities needing explicit target support.
5. Verify profile isolation; a full multi-profile management UI remains a discovery decision rather than an assumed original behavior.
6. Keep local caregiver edit/unlock affordances distinct from Keycloak authentication and server profile authorization; unavailable online identity must not be represented as a successful server sign-in.

Exit gate:

- Settings round-trip without flattening locale/vocabulary/global scopes or misreading integer codes.
- Stored tts_what_to_speak codes are not confused with internal enum indices.
- One accepted input produces one activation; timing and focus behavior are physically tested.
- Color is not the sole category cue; labels, focus, contrast and non-drag alternatives are usable.
- Unexported preferences and unsupported hardware states remain explicit; no invented defaults are described as recovered.

External dependencies: None beyond the named entry dependencies.

Parallel work: Assign one writer to shared contracts; use independent review.

### M10 Media library and advanced card actions

Status: **planned**. Entry dependencies: M08, M09. Owner: Runtime engineer + UI engineer.

Qualified symbols, recordings, GIFs and action-driven cards.

1. Provision the chosen symbol/audio packs with checksums, locale, availability and provenance; resolve path collisions explicitly.
2. Implement upload/camera/crop/image/GIF workflows and audio recording/upload/playback with format validation and permission states.
3. Complete custom audio versus TTS binding and asset lifecycle for shared references, undo and export.
4. Implement jump action editors and YouTube configuration/player adapters; preserve distinct outer youtube and inner youtubeVideo payloads.
5. Exercise source action priority, invalid targets, offline behavior, interrupted playback and time limits.

Exit gate:

- No basename-only match silently binds the wrong image/audio.
- A coverage report distinguishes present, missing, ambiguous and replacement assets.
- Jump payloads and YouTube times round-trip; accepted jumps suppress automatic return even when later target lookup fails, where confirmed by source.
- File permissions/denial/corruption and upload interruption cannot produce partial card saves.
- Exact media parity remains open while required stock references are missing.
- Uploaded media remains quarantined until validated; image/URL fetchers reject SSRF destinations and downloads enforce ownership/capability policy.

External dependencies: Missing stock assets; camera/microphone browser permissions; any selected search/GIF/YouTube provider terms and API availability.

Parallel work: Media pack preparation starts in M01/M03; M10 is complete integration and qualification.

### M11 Backup restore and offline resilience

Status: **planned**. Entry dependencies: M03, M08, M09, M10. Owner: Data engineer + runtime engineer.

Recoverable offline use and portable vocabulary backups.

1. Define a versioned web backup with manifest, checksums, data, settings scopes and referenced media.
2. Implement export, staged replacement/append/folder import and ID collision policy, plus default-vocabulary restore.
3. If required, implement compatible source AVRT import with verified format/version limits; never assume the original static password provides security for new exports.
4. Implement service-worker caching, offline resource status, storage persistence requests, eviction/quota handling and interrupted-update recovery.
5. Define foreground/scheduled backup behavior within browser lifecycle limits and recovery across schema/app versions.

Exit gate:

- Export → fresh profile → restore preserves geometry, labels, actions, unknown fields, scopes and media semantics.
- Corrupt/truncated/traversal/oversized archives and interrupted restore leave the active dataset intact.
- Offline relaunch works after a qualified install; missing cached resources are reported accurately.
- An update does not activate halfway through communication or destroy vocabulary.
- Background backup is never promised when browser execution cannot guarantee it.
- Protected session/auth responses are never offline-cached; offline data retention, local unlock and delayed revocation limits are documented and tested.

External dependencies: Storage/device limits; source archive compatibility does not require backend. Cloud backup is M13.

Parallel work: Assign one writer to shared contracts; use independent review.

### M12 Onboarding languages and resource provisioning

Status: **planned**. Entry dependencies: M09, M11. Owner: UI engineer + data engineer.

A complete first-run and language-pack lifecycle.

1. Implement intro, communicator role/name/age where required, language/vocabulary/grid/voice selection and consent/support entry points.
2. Support setup resume/cancel, device capability checks and pack download/import progress with atomic activation.
3. Define initial defaults from fresh-install evidence or explicit product decisions; avoid copying one backup as universal defaults.
4. Qualify each selected locale/layout/voice pack, vocabulary gender variant and migration between packs.
5. Enroll passkeys only against the qualified identity flow and final RP ID; treat unsupported devices and recovery as explicit onboarding states.

Exit gate:

- Interrupted first run resumes safely and never deletes an existing usable vocabulary.
- Language changes preserve scoped preferences and intentional layout variants.
- Every shipped pack has a manifest and coverage/compatibility results.
- Account-optional local setup remains usable; account-required behavior is a deliberate product decision.

External dependencies: Selected language packs, resource hosting if elected, and first-run behavior still to observe.

Parallel work: Assign one writer to shared contracts; use independent review.

### M13 Cloud accounts entitlements and product integration

Status: **planned**. Entry dependencies: B02, M11, M12. Owner: Backend engineer + identity engineer + frontend integrator.

Full connected-product workflows built on the earlier qualified Node/PostgreSQL/Keycloak foundation.

1. Finalize remaining cloud, commercial, storage and provider contracts on the selected Node.js/PostgreSQL backend; S01/B01/B02 already own foundational security and identity.
2. Implement project-owned backend product services and frontend adapters against the versioned contract in the authorized workspace; infrastructure operations require their own environment authorization.
3. Extend the established Keycloak/BFF identity flow with account/device management, invitations, export/deletion and the chosen web subscription/license policy; do not replace it with independent ad hoc auth.
4. Integrate cloud backups/sync/sharing and resource catalogs, version conflicts, retries and partial failure recovery.
5. Integrate remote voices/search/notifications only if selected; keep credentials server-side and local communication independent of service outages.

Exit gate:

- Real authorized end-to-end staging flows pass; mock success cannot qualify this milestone.
- Two-device conflicts are detected and preserve local changes; deletion/revocation does not silently erase unsynced vocabulary.
- Auth expiry, offline use, retry duplication, failed payments and partial downloads have explicit behavior.
- Backend and frontend contract versions agree; no Avaz production endpoint or extracted credential is reused.

External dependencies: Hosting/domain/storage/KMS/backup ownership and any commercial/notification/voice providers; technology families are selected, services are not provisioned.

Parallel work: Backend foundation runs before React through B01/B02. Resource and commercial-provider research may proceed in parallel; product integration follows local recovery support.

### M14 Books PDF support and external tools

Status: **planned**. Entry dependencies: M10, M11, M12. Owner: UI engineer + integration owner.

Remaining documented tools and support surfaces.

1. Implement communication-book creation/browsing and readable PDF/export/print flows.
2. Implement platform sharing with clipboard/download alternatives and clear unsupported states.
3. Integrate FAQ/help, contact actions and notification entry points with project-owned destinations.
4. Complete peripheral tools discovered during scope review; explicitly resolve platform-only behavior.

Exit gate:

- Books/print preserve board order, readable captions and page boundaries on representative sizes.
- Share cancel/denial and offline help remain usable.
- Configured external services are actually tested; missing services do not appear connected.
- Every peripheral row in the coverage matrix has a supported result or a recorded product decision.

External dependencies: Notification delivery and some support/provider features may depend on M13; client-only PDF/print does not.

Parallel work: Local books/PDF/help work can proceed while backend services are prepared.

### M15 Whole-product qualification

Status: **planned**. Entry dependencies: S01, B01, B02, M06, M07, M08, M09, M10, M11, M12, M13, M14. Owner: Independent parity reviewer + lead architect.

Evidence-based acceptance across features, devices and failure modes.

1. Run the complete traceable parity matrix on the selected browsers and physical tablet, including sparse synthetic and real local cases.
2. Test accessibility, performance at 62,504-placement scale, input latency, long sessions, memory and rapid interactions.
3. Exercise offline/reconnect, storage loss, two-tab/device conflicts, import/export migrations and update rollback.
4. Review data handling, dependency findings, asset provenance and credentials; exclude private communication content from telemetry.
5. Classify every difference as defect, accepted web adaptation or unsupported product requirement; repair blocking defects and rerun affected checks.
6. Run the mapped security acceptance suite and independent penetration review for identity, per-object access, uploads/SSRF, sessions, database isolation, container/network exposure and supply-chain artifacts.

Exit gate:

- All required feature rows have current reproducible evidence; open required gaps block the corresponding parity claim.
- No P0/P1 communication, data-loss, accessibility or privacy defects remain.
- Browser automation and physical audible/touch checks are both present; emulation alone is insufficient.
- Performance thresholds from ACCEPTANCE.md are measured on agreed devices rather than inferred from desktop success.
- Security findings are triaged against ASVS scope; no unresolved exploitable critical/high issue affecting required release surfaces is hidden by a generic secure claim.

External dependencies: Complete required media/corpora, backend staging, target devices and product decisions. Scope reductions require an explicit recorded decision.

Parallel work: Assign one writer to shared contracts; use independent review.

### M16 Release readiness operations and handover

Status: **planned**. Entry dependencies: M15. Owner: Lead architect + release owner.

A reviewable release package and sustainable maintenance plan.

1. Prepare digest-pinned Docker release artifacts, TLS edge routing, PostgreSQL/Keycloak migration/backup compatibility, secret delivery and tested rollback/recovery instructions.
2. Verify fresh install, upgrade, backup restore and offline re-entry against the release candidate.
3. Document user/caregiver onboarding, recovery, accessibility support and known platform limitations.
4. Provide operational monitoring, resource-update policy, migration compatibility and incident procedures without communication-content logging.
5. Present the validated release candidate; publish only when deployment is authorized for the chosen environment.

Exit gate:

- Release checklist, signed-off scope, versioned artifacts, recovery instructions and ownership are complete.
- A staging rollback and data-preserving upgrade are demonstrated.
- No deferred requirement is hidden by a full-parity label.
- Deployment state is reported separately from code/test completion.
- Signed/provenanced image identities, private admin access, patch ownership and restore evidence match the candidate; no claim of impossible reverse engineering is made.

External dependencies: Chosen hosting/backend environment and release authorization; no deployment is part of the current planning task.

Parallel work: Assign one writer to shared contracts; use independent review.
